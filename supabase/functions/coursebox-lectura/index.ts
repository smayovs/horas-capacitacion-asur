// Edge Function de PRUEBA, solo lectura, para la API de Coursebox.
// - Solo la puede llamar un usuario con sesión iniciada y perfil "admin" del portal.
// - Solo hace GET a rutas que empiezan con /api/ (nunca PUT/DELETE ni POST de datos): no puede cambiar nada en Coursebox.
//   El único POST es /auth/login, para obtener el token de acceso.
// - Las credenciales viven en secrets; nunca se devuelven ni se registran. El token solo vive en memoria.
// - No guarda nada en la base de datos; devuelve una muestra recortada con correos enmascarados.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   COURSEBOX_BASE_URL  el dominio de tu portal de Coursebox, p. ej. https://my.coursebox.ai (obligatoria)
//   COURSEBOX_EMAIL     correo de la cuenta de Coursebox con la que entra la función
//   COURSEBOX_PASSWORD  contraseña de esa cuenta
//   COURSEBOX_API_KEY   respaldo: solo se usa si no hay correo y contraseña (Coursebox la rechazó como token)
// SUPABASE_URL y SUPABASE_ANON_KEY los pone Supabase solo.

import { createClient } from 'npm:@supabase/supabase-js@2';

const ORIGENES = ['https://smayovs.github.io', 'http://localhost:8765', 'http://127.0.0.1:8765'];
const MUESTRA = 5;

function cors(req: Request) {
  const o = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ORIGENES.includes(o) ? o : ORIGENES[0],
    'Access-Control-Allow-Headers': req.headers.get('access-control-request-headers') || 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function json(req: Request, cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo, null, 2), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });
}

// Enmascara correos, oculta campos sensibles y recorta listas para que la prueba no exponga datos de más.
function recortar(v: unknown, prof = 0): unknown {
  if (typeof v === 'string') return v.replace(/([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+)/g, '$1***@$2');
  if (Array.isArray(v)) {
    const r = v.slice(0, MUESTRA).map(x => recortar(x, prof + 1));
    return v.length > MUESTRA ? { _total: v.length, _muestra: r } : r;
  }
  if (v && typeof v === 'object') {
    if (prof > 6) return '…';
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      if (/pass|token|secret|key|hash|salt/i.test(k)) { o[k] = '[oculto]'; continue; }
      o[k] = recortar(x, prof + 1);
    }
    return o;
  }
  return v;
}

async function leer(r: Response) {
  const texto = await r.text();
  try { return JSON.parse(texto); } catch { return texto.slice(0, 2000); }
}

// La documentación dice que el token viene "en el parámetro token:id"; se aceptan las formas habituales.
// deno-lint-ignore no-explicit-any
function sacarToken(d: any): string | null {
  if (!d || typeof d !== 'object') return null;
  const c = [d['token:id'], d.token?.id, d.data?.token?.id, d.data?.['token:id'], typeof d.token === 'string' ? d.token : null,
    d.accessToken, d.access_token, d.data?.accessToken, d.data?.token, d.id];
  return c.find(x => typeof x === 'string' && x.length >= 16) ?? null;
}

let tokenEnMemoria: string | null = null;

async function obtenerToken(base: string, email: string, password: string, renovar = false) {
  if (tokenEnMemoria && !renovar) return { token: tokenEnMemoria };
  const r = await fetch(new URL('/auth/login', base), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email, password }), signal: AbortSignal.timeout(15000),
  });
  const cuerpo = await leer(r);
  const token = r.ok ? sacarToken(cuerpo) : null;
  tokenEnMemoria = token;
  // Si no se encuentra el token, devuelve solo los NOMBRES de los campos para ajustar sacarToken, sin valores.
  const campos = cuerpo && typeof cuerpo === 'object' ? Object.keys(cuerpo) : typeof cuerpo;
  return { token, status: r.status, campos, respuesta: r.ok ? undefined : recortar(cuerpo) };
}

async function getCoursebox(base: string, ruta: string, token: string) {
  const r = await fetch(new URL(ruta, base), {
    method: 'GET', headers: { Accept: 'application/json', 'X-Access-Token': token }, signal: AbortSignal.timeout(15000),
  });
  return { status: r.status, cuerpo: await leer(r) };
}

// ---------- catálogo compacto (sin datos personales) ----------
// findCourses no está documentado más allá de {"my":true}, que solo trae los cursos de la cuenta y por páginas.
// La función descubre sola: 1) qué filtro trae más cursos, 2) si acepta un tamaño de página, 3) cómo pedir la página siguiente.
const VARIANTES: Record<string, unknown>[] = [{ my: false }, {}, { all: true }, { my: true }];
const TAMANOS = ['limit', 'pageSize', 'perPage', 'size', 'take', 'count'];
const PAGINAS: [string, 'pagina' | 'salto', number][] = [['page', 'pagina', 2], ['page', 'pagina', 1], ['pageNumber', 'pagina', 2], ['pageNumber', 'pagina', 1], ['skip', 'salto', 0], ['offset', 'salto', 0], ['start', 'salto', 0]];
const MAX_PAGINAS = 150;

// deno-lint-ignore no-explicit-any
function listaCursos(d: any): any[] | null {
  if (Array.isArray(d)) return d;
  if (Array.isArray(d?.courses)) return d.courses;
  if (Array.isArray(d?.data?.courses)) return d.data.courses;
  if (Array.isArray(d?.data)) return d.data;
  return null;
}
// números sueltos de la respuesta (total, count, pages…): ayudan a ver si hay más páginas
// deno-lint-ignore no-explicit-any
const numeros = (d: any) => d && typeof d === 'object' && !Array.isArray(d)
  ? Object.fromEntries(Object.entries(d).filter(([, v]) => typeof v === 'number' || typeof v === 'boolean')) : undefined;

// deno-lint-ignore no-explicit-any
const compacto = (c: any) => ({
  id: c.id, nombre: String(c.name ?? '').trim(),
  publicado: c.visibleStatus, acceso: c.joinStatus, oculto: !!c.isHidden, eliminado: !!c.isDeleted,
  inscritos: typeof c.learnersCount === 'number' ? c.learnersCount : null,
  horas: c.duration && (c.duration.hours != null || c.duration.mins != null) ? (+c.duration.hours || 0) + (+c.duration.mins || 0) / 60 : null,
  creado: c.createdAt ?? null, actualizado: c.updatedAt ?? null,
});

async function catalogo(req: Request, base: string, email?: string, password?: string, clave?: string) {
  try {
    let token = clave ?? '';
    if (email && password) {
      const t = await obtenerToken(base, email, password);
      if (!t.token) return json(req, { ok: false, paso: 'login', status: t.status, error: 'Coursebox no aceptó el correo o la contraseña' });
      token = t.token;
    }
    const pruebas: unknown[] = [];
    // deno-lint-ignore no-explicit-any
    const pedir = async (po: Record<string, unknown>, anotar = true): Promise<any[] | null> => {
      const ruta = '/api/Courses/findCourses?pageOptions=' + encodeURIComponent(JSON.stringify(po));
      let r = await getCoursebox(base, ruta, token);
      if (r.status === 401 && email && password) {
        const t = await obtenerToken(base, email, password, true);
        if (t.token) { token = t.token; r = await getCoursebox(base, ruta, token); }
      }
      const lista = r.status < 400 ? listaCursos(r.cuerpo) : null;
      if (anotar) pruebas.push({ pageOptions: po, status: r.status, cursos: lista ? lista.length : null, numeros: numeros(r.cuerpo) });
      return lista;
    };
    // deno-lint-ignore no-explicit-any
    const ids = (l: any[]) => l.map(c => c?.id).filter(Boolean);

    // 1) filtro que trae más cursos
    // deno-lint-ignore no-explicit-any
    let filtro: Record<string, unknown> = {}, primera: any[] | null = null;
    for (const v of VARIANTES) { const l = await pedir(v); if (l && (!primera || l.length > primera.length)) { primera = l; filtro = v; } }
    if (!primera) return json(req, { ok: false, pruebas, error: 'Coursebox no devolvió la lista de cursos' });

    // 2) ¿acepta un tamaño de página más grande?
    let tamano: Record<string, unknown> = {}, paginacion = 'una sola página';
    for (const k of TAMANOS) {
      const l = await pedir({ ...filtro, [k]: 500 });
      if (l && l.length > primera.length) { primera = l; tamano = { [k]: 500 }; paginacion = `tamaño de página con "${k}"`; break; }
    }

    // 3) ¿cómo se pide la página siguiente? (se reconoce porque trae cursos que no estaban en la primera)
    const vistos = new Map<string, unknown>(); primera.forEach(c => c?.id && vistos.set(c.id, c));
    if (primera.length > 0) {
      for (const [k, modo, ini] of PAGINAS) {
        const valor = modo === 'salto' ? primera.length : ini;
        const l = await pedir({ ...filtro, ...tamano, [k]: valor });
        if (!l || !ids(l).some(id => !vistos.has(id))) continue;
        // encontrado: recorre las páginas hasta que no lleguen cursos nuevos
        paginacion = `páginas con "${k}"${Object.keys(tamano).length ? ' y ' + paginacion : ''}`;
        let pagina = l, v = valor, n = 1;
        while (pagina && n < MAX_PAGINAS) {
          const nuevos = pagina.filter(c => c?.id && !vistos.has(c.id));
          if (!nuevos.length) break;
          nuevos.forEach(c => vistos.set(c.id, c));
          v = modo === 'salto' ? vistos.size : v + 1; n++;
          pagina = await pedir({ ...filtro, ...tamano, [k]: v }, false);
        }
        pruebas.push({ paginas_leidas: n + 1 });
        break;
      }
    }
    const cursos = [...vistos.values()].map(compacto).filter(c => c.id && !c.eliminado);
    return json(req, { ok: true, variante: JSON.stringify(filtro), paginacion, pruebas, total: cursos.length, cursos, consultado: new Date().toISOString() });
  } catch (e) {
    return json(req, { ok: false, error: `No se pudo conectar con Coursebox: ${(e as Error).message}` }, 502);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Método no permitido' }, 405);

  // 1) Solo administradores del portal
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json(req, { error: 'Falta iniciar sesión' }, 401);
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: u, error: eu } = await sb.auth.getUser(auth.slice(7));
  if (eu || !u?.user) return json(req, { error: 'Sesión no válida' }, 401);
  const { data: rol } = await sb.rpc('mi_rol');
  if (rol !== 'admin') return json(req, { error: 'Solo administradores' }, 403);

  // 2) Configuración
  const base = Deno.env.get('COURSEBOX_BASE_URL');
  const email = Deno.env.get('COURSEBOX_EMAIL');
  const password = Deno.env.get('COURSEBOX_PASSWORD');
  const clave = Deno.env.get('COURSEBOX_API_KEY');
  if (!base) return json(req, { error: 'Falta el secret COURSEBOX_BASE_URL' }, 500);
  if (!(email && password) && !clave) return json(req, { error: 'Faltan los secrets COURSEBOX_EMAIL y COURSEBOX_PASSWORD' }, 500);

  // 3) Ruta: solo GET bajo /api/ (por defecto, listar cursos). accion "catalogo" devuelve el catálogo compacto.
  let ruta = '/api/Courses/findCourses?pageOptions=' + encodeURIComponent('{"my":true}'), accion = '';
  try { const b = await req.json(); if (typeof b?.ruta === 'string' && b.ruta) ruta = b.ruta; if (b?.accion === 'catalogo') accion = 'catalogo'; } catch { /* sin cuerpo */ }
  if (!/^\/api\/[A-Za-z0-9_\-\/]+(\?.*)?$/.test(ruta) || ruta.includes('..')) return json(req, { error: 'Ruta no permitida: debe empezar con /api/' }, 400);
  if (accion === 'catalogo') return await catalogo(req, base, email, password, clave);

  try {
    // 4) Token: con correo y contraseña si existen; si no, la API Key como respaldo
    let modo = 'cuenta', token: string | null;
    if (email && password) {
      const t = await obtenerToken(base, email, password);
      if (!t.token) return json(req, { ok: false, paso: 'login', status: t.status, campos_respuesta: t.campos, respuesta: t.respuesta,
        error: t.status && t.status >= 400 ? 'Coursebox no aceptó el correo o la contraseña' : 'Coursebox respondió al login, pero no se encontró el token en la respuesta' });
      token = t.token;
    } else { modo = 'api-key'; token = clave!; }

    // 5) Consulta de solo lectura; si el token caducó, entra de nuevo una vez
    let r = await getCoursebox(base, ruta, token);
    if (r.status === 401 && modo === 'cuenta') {
      const t = await obtenerToken(base, email!, password!, true);
      if (t.token) r = await getCoursebox(base, ruta, t.token);
    }
    return json(req, { ok: r.status < 400, ruta, modo, status: r.status, datos: recortar(r.cuerpo) });
  } catch (e) {
    return json(req, { ok: false, ruta, error: `No se pudo conectar con Coursebox: ${(e as Error).message}` }, 502);
  }
});
