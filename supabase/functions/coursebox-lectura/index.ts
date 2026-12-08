// Edge Function de solo lectura para la API de Coursebox.
// - Solo la puede llamar un usuario con sesión iniciada y perfil "admin" del portal.
// - La ruta libre solo hace GET bajo /api/. Lo único que cambia en Coursebox son las acciones de abajo, siempre con vista previa.
//   Los POST son /auth/login (token de acceso), la acción "cuenta" (prueba de edición de la cuenta propia de la
//   integración) y las acciones "usuario" / "usuarios" (en lote): cambian SOLO "Empresa o Dependencia" y "Puesto"
//   de usuarios buscados por correo. "usuarios" con paso "previa" solo lee.
// - Las credenciales viven en secrets; nunca se devuelven ni se registran. El token solo vive en memoria.
// - Para el Administrador no guarda nada en la base de datos; la ruta libre devuelve una muestra recortada con correos enmascarados.
// - Acciones: "catalogo" (todos los cursos, compacto) y "curso" (descripción, objetivos y temario de un curso para la ficha).
// - Canales (los grupos de Coursebox): "canales" lee los canales con nombre y sus miembros; "canal" agrega o quita personas
//   de UN canal con nombre (nunca canales personales ni de curso). paso "previa" solo lee; "enviar" usa addFollower/removeFollower.
//   Después de leer o cambiar, guarda la lista de canales en gc_cb_foto para que el portal la vea al día.
// - Inscripciones: "inscripcion" inscribe (enrolUser) o da de baja (DELETE Courses/<id>/users) personas de UN curso.
//   paso "previa" solo lee quién ya está inscrito; "enviar" hace el cambio.
// - Datos del curso: "cursoEditar" cambia SOLO nombre, descripción, duración y objetivos de un curso (paso "enviar").
// - Consulta diaria: pg_cron la llama con el encabezado x-cron-clave (= secret CB_CRON_CLAVE). Lee el catálogo y guarda
//   la foto en gc_cb_foto: catálogo (nombres de cursos, estado, horas, inscritos) y canales con sus miembros
//   (id, nombre y correo). gc_cb_foto solo la puede leer el Administrador.
//   No cambia nada en Coursebox ni en el catálogo del portal: el Administrador revisa las diferencias y decide.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   COURSEBOX_BASE_URL  el dominio de tu portal de Coursebox, p. ej. https://my.coursebox.ai (obligatoria)
//   COURSEBOX_EMAIL     correo de la cuenta de Coursebox con la que entra la función
//   COURSEBOX_PASSWORD  contraseña de esa cuenta
//   COURSEBOX_API_KEY   respaldo: solo se usa si no hay correo y contraseña (Coursebox la rechazó como token)
//   CB_CRON_CLAVE       clave de la consulta diaria (la genera supabase/coursebox-diario.sql en el Vault)
// SUPABASE_SERVICE_ROLE_KEY también la pone Supabase; solo se usa para escribir gc_cb_foto en la consulta diaria.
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

let tokenEnMemoria: string | null = null, usuarioEnMemoria: string | null = null, camposLogin: unknown = null;
// cuenta dueña del token en memoria: si cambian los secrets, el token anterior ya no se usa
let correoEnMemoria: string | null = null;
// id del usuario de la integración en la respuesta del login
// deno-lint-ignore no-explicit-any
function sacarUsuario(d: any): string | null {
  if (!d || typeof d !== 'object') return null;
  const c = [d.userId, d.token?.userId, d.data?.userId, d.data?.token?.userId, d.user?.id, d.data?.user?.id, d['token:userId']];
  return c.find(x => typeof x === 'string' && x.length >= 8) ?? null;
}

async function obtenerToken(base: string, email: string, password: string, renovar = false) {
  if (correoEnMemoria !== email) { tokenEnMemoria = null; usuarioEnMemoria = null; }
  if (tokenEnMemoria && !renovar) return { token: tokenEnMemoria };
  const r = await fetch(new URL('/auth/login', base), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email, password }), signal: AbortSignal.timeout(15000),
  });
  const cuerpo = await leer(r);
  const token = r.ok ? sacarToken(cuerpo) : null;
  tokenEnMemoria = token; correoEnMemoria = email; if (r.ok) { usuarioEnMemoria = sacarUsuario(cuerpo); camposLogin = cuerpo && typeof cuerpo === 'object' ? Object.keys(cuerpo) : typeof cuerpo; }
  // Si no se encuentra el token, devuelve solo los NOMBRES de los campos para ajustar sacarToken, sin valores.
  const campos = cuerpo && typeof cuerpo === 'object' ? Object.keys(cuerpo) : typeof cuerpo;
  return { token, status: r.status, campos, respuesta: r.ok ? undefined : recortar(cuerpo) };
}
// por qué no se pudo entrar: distingue contraseña rechazada, demasiados intentos y Coursebox caído
// deno-lint-ignore no-explicit-any
function errorLogin(t: any) {
  const s = t?.status as number | undefined, c = t?.respuesta;
  const det = String(typeof c === 'string' ? c : c?.message ?? c?.error?.message ?? c?.error ?? '').slice(0, 160);
  if (s === 429) return 'Coursebox bloqueó el inicio de sesión de la integración por demasiados intentos (429). Espera unos minutos y vuelve a intentar.';
  if (s && s >= 500) return `Coursebox no respondió al iniciar sesión (error ${s}). Intenta más tarde.`;
  if (s && s < 400) return `Coursebox respondió al inicio de sesión pero sin token (campos: ${Array.isArray(t?.campos) ? t.campos.join(', ') : '—'}).`;
  return `Coursebox no aceptó el correo o la contraseña de la integración (respuesta ${s ?? '—'}${det ? ': ' + det : ''}). Si cambiaste la contraseña de esa cuenta en Coursebox, actualiza el secret COURSEBOX_PASSWORD en Supabase › Edge Functions › Secrets.`;
}

// si Coursebox responde 429 (demasiadas solicitudes), espera y reintenta hasta dos veces
async function getCoursebox(base: string, ruta: string, token: string) {
  for (let i = 0; ; i++) {
    const r = await fetch(new URL(ruta, base), {
      method: 'GET', headers: { Accept: 'application/json', 'X-Access-Token': token }, signal: AbortSignal.timeout(15000),
    });
    if (r.status === 429 && i < 2) { await r.body?.cancel(); await new Promise(ok => setTimeout(ok, 4000 * (i + 1))); continue; }
    return { status: r.status, cuerpo: await leer(r) };
  }
}

// escritura en Coursebox (POST/DELETE) con el token de la integración; reintenta si responde 429
async function escribirCoursebox(base: string, metodo: 'POST' | 'DELETE', ruta: string, cuerpo?: unknown) {
  for (let i = 0; ; i++) {
    const r = await fetch(new URL(ruta, base), {
      method: metodo, headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Access-Token': tokenEnMemoria! },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo), signal: AbortSignal.timeout(15000) });
    if (r.status === 429 && i < 2) { await r.body?.cancel(); await new Promise(ok => setTimeout(ok, 4000 * (i + 1))); continue; }
    // deno-lint-ignore no-explicit-any
    const c: any = await leer(r);
    return { ok: r.ok, status: r.status, cuerpo: c, error: r.ok ? undefined : (c?.error?.message || `Coursebox respondió ${r.status}`) };
  }
}

// ---------- catálogo compacto (sin datos personales) ----------
// findCourses no está documentado más allá de {"my":true}, que solo trae los cursos de la cuenta y por páginas.
// La función descubre sola: 1) qué filtro trae más cursos, 2) si acepta un tamaño de página, 3) cómo pedir la página siguiente.
// includeDrafts trae también los borradores (cursos que el Experto aún arma en Coursebox); con all:true llegan todos en una sola respuesta
const VARIANTES: Record<string, unknown>[] = [{ all: true, includeDrafts: true }, { my: false, includeDrafts: true }, { all: true }, { my: false }, {}, { my: true }];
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
  try { return json(req, await catalogoDatos(base, email, password, clave)); }
  catch (e) { return json(req, { ok: false, error: `No se pudo conectar con Coursebox: ${(e as Error).message}` }, 502); }
}

async function catalogoDatos(base: string, email?: string, password?: string, clave?: string) {
  {
    let token = clave ?? '';
    if (email && password) {
      const t = await obtenerToken(base, email, password);
      if (!t.token) return { ok: false, paso: 'login', status: t.status, error: errorLogin(t) };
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
    if (!primera) return { ok: false, pruebas, error: 'Coursebox no devolvió la lista de cursos' };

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
    return { ok: true, variante: JSON.stringify(filtro), paginacion, pruebas, total: cursos.length, cursos, consultado: new Date().toISOString() };
  }
}

// ---------- prueba de edición: SOLO la cuenta de la integración ----------
// paso "leer": perfil propio (campos personalizados incluidos) · paso "escribir": updateMainAttributes sobre la cuenta propia
// El id del usuario nunca viene de la petición: sale del login de la integración.
async function cuentaPropia(req: Request, base: string, email: string, password: string, paso: string, attrs: unknown) {
  try {
    const t = await obtenerToken(base, email, password, true);
    if (!t.token) return json(req, { ok: false, paso: 'login', error: errorLogin(t) });
    let uid = usuarioEnMemoria;
    if (!uid) { // respaldo: buscar la cuenta propia entre los inscritos de los cursos
      const cat = await catalogoDatos(base, email, password);
      // deno-lint-ignore no-explicit-any
      for (const c of (cat as any).cursos || []) {
        const r = await getCoursebox(base, `/api/Courses/${c.id}/allLearners`, t.token);
        // deno-lint-ignore no-explicit-any
        const l: any[] = Array.isArray(r.cuerpo) ? r.cuerpo : (r.cuerpo as any)?.learners || (r.cuerpo as any)?.data || [];
        const yo = l.find(x => String(x?.email || '').toLowerCase() === email.toLowerCase()); if (yo?.id) { uid = yo.id; break; }
      }
    }
    if (!uid) return json(req, { ok: false, error: 'No encontré el id de la cuenta de la integración', camposLogin });
    const leerYo = async () => getCoursebox(base, '/api/WineUsers/' + encodeURIComponent(uid!), tokenEnMemoria!);
    // deno-lint-ignore no-explicit-any
    const resumen = (d: any) => d && typeof d === 'object' ? { campos: Object.keys(d), customFields: d.customFields ?? null, profile: d.profile ?? null, userInfo: d.userInfo ?? null, headline: d.headline ?? null } : d;
    if (paso === 'escribir') {
      if (!attrs || typeof attrs !== 'object' || Array.isArray(attrs)) return json(req, { error: 'Faltan los atributos a cambiar' }, 400);
      const r = await fetch(new URL('/api/WineUsers/updateMainAttributes?id=' + encodeURIComponent(uid), base), {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Access-Token': tokenEnMemoria! },
        body: JSON.stringify(attrs), signal: AbortSignal.timeout(15000) });
      const cuerpo = await leer(r), despues = await leerYo();
      return json(req, { ok: r.ok, status: r.status, respuesta: recortar(cuerpo), despues: { status: despues.status, ...resumen(despues.cuerpo) } });
    }
    // leer: perfil propio y posibles definiciones de campos personalizados
    const yo = await leerYo(), defs: Record<string, number> = {};
    for (const ruta of ['/api/CustomFields', '/api/WineUsers/customFields', '/api/Organizations/customFields', '/api/Settings/customFields'])
      defs[ruta] = (await getCoursebox(base, ruta, tokenEnMemoria!)).status;
    return json(req, { ok: yo.status < 400, uid, status: yo.status, yo: resumen(yo.cuerpo), definiciones: defs, camposLogin });
  } catch (e) {
    return json(req, { ok: false, error: `No se pudo conectar con Coursebox: ${(e as Error).message}` }, 502);
  }
}

// ---------- empresa y puesto de un usuario (campos personalizados de Coursebox) ----------
// Solo esos dos campos; nada más del perfil. El usuario se busca por correo entre los inscritos de los cursos.
const CAMPOS_CB: Record<string, { fieldId: string; fieldName: string }> = {
  empresa: { fieldId: 'id_ZUWIG3QQ', fieldName: 'Empresa o Dependencia' },
  puesto: { fieldId: 'id_DA3P2URG', fieldName: 'Puesto' },
};
// deno-lint-ignore no-explicit-any
async function buscarUsuario(base: string, token: string, cursos: any[], correo: string) {
  for (const c of cursos) {
    const r = await getCoursebox(base, `/api/Courses/${c.id}/allLearners`, token);
    // deno-lint-ignore no-explicit-any
    const l: any[] = Array.isArray(r.cuerpo) ? r.cuerpo : (r.cuerpo as any)?.learners || (r.cuerpo as any)?.data || [];
    const u = l.find(x => String(x?.email || '').toLowerCase() === correo);
    if (u?.id) return { u, curso: c.id as string };
  }
  return null;
}
// índice correo → usuario de Coursebox. search_people (lo usa la pestaña Personas de Coursebox) trae a todos los usuarios,
// también a los que no están inscritos en ningún curso; si falla, se buscan entre los inscritos de los cursos.
// deno-lint-ignore no-explicit-any
async function indiceUsuarios(base: string, email: string, password: string): Promise<Map<string, any>> {
  // deno-lint-ignore no-explicit-any
  const idx = new Map<string, any>();
  // deno-lint-ignore no-explicit-any
  const poner = (u: any) => {
    const e = String(u?.email || '').toLowerCase(); if (!e || !u?.id || idx.has(e)) return;
    let cf = u.customFields; if (typeof cf === 'string') { try { cf = JSON.parse(cf); } catch { cf = []; } }
    idx.set(e, { ...u, customFields: Array.isArray(cf) ? cf : [] });
  };
  const LARGO = 500;
  for (let start = 0; start < 20000; start += LARGO) {
    const r = await getCoursebox(base, '/api/WineUsers/search_people?params=' + encodeURIComponent(JSON.stringify({ all: true, orderBy: 'createdAt', order: 'ASC', start, length: LARGO })), tokenEnMemoria!);
    // deno-lint-ignore no-explicit-any
    const l: any[] = r.status < 400 && Array.isArray((r.cuerpo as any)?.users) ? (r.cuerpo as any).users : [];
    const antes = idx.size; l.forEach(poner);
    if (l.length < LARGO || idx.size === antes) break;
  }
  if (idx.size) return idx;
  const cat = await catalogoDatos(base, email, password);
  // deno-lint-ignore no-explicit-any
  for (const c of (cat as any).cursos || []) {
    const r = await getCoursebox(base, `/api/Courses/${c.id}/allLearners`, tokenEnMemoria!);
    // deno-lint-ignore no-explicit-any
    const l: any[] = Array.isArray(r.cuerpo) ? r.cuerpo : (r.cuerpo as any)?.learners || (r.cuerpo as any)?.data || [];
    l.forEach(poner);
  }
  return idx;
}

// usuario de Coursebox → lo que necesita Personas (sin ids ni datos de la cuenta)
// deno-lint-ignore no-explicit-any
const usuarioCompacto = (u: any) => {
  const cf = (n: string) => String((Array.isArray(u.customFields) ? u.customFields : []).find((f: any) => String(f?.fieldName || '').trim().toLowerCase() === n)?.fieldValue ?? '').trim();
  let nombre = String(u.firstName ?? u.firstname ?? u.first_name ?? '').trim(), apellidos = String(u.lastName ?? u.lastname ?? u.last_name ?? '').trim();
  if (!nombre && !apellidos) { const p = String(u.name ?? u.fullName ?? '').trim().split(/\s+/); nombre = p.shift() || ''; apellidos = p.join(' '); }
  return { email: String(u.email).toLowerCase(), nombre, apellidos, empresa: cf('empresa o dependencia'), puesto: cf('puesto') };
};
// deno-lint-ignore no-explicit-any
const soloCampos = (cf: any) => (Array.isArray(cf) ? cf : []).map((f: any) => ({ fieldName: f?.fieldName, fieldValue: f?.fieldValue }));

async function editarUsuario(req: Request, base: string, email: string, password: string, b: Record<string, unknown>) {
  const correo = String(b.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 120) return json(req, { error: 'Correo no válido' }, 400);
  const nuevos: Record<string, string> = {};
  for (const k of Object.keys(CAMPOS_CB)) if (typeof b[k] === 'string') nuevos[k] = String(b[k]).trim().slice(0, 120);
  const soloLeer = b.paso === 'leer';
  if (!soloLeer && !Object.keys(nuevos).length) return json(req, { error: 'Indica empresa o puesto' }, 400);
  try {
    const t = await obtenerToken(base, email, password, true);
    if (!t.token) return json(req, { ok: false, paso: 'login', error: errorLogin(t) });
    const cat = await catalogoDatos(base, email, password);
    // deno-lint-ignore no-explicit-any
    const cursos = (cat as any).cursos || [];
    const h = await buscarUsuario(base, tokenEnMemoria!, cursos, correo);
    if (!h) return json(req, { ok: false, error: 'No encontré ese correo entre los inscritos de los cursos de Coursebox' });
    const antes = soloCampos(h.u.customFields);
    if (soloLeer) return json(req, { ok: true, antes });
    // se conservan los demás campos personalizados y se cambian solo empresa y/o puesto
    // deno-lint-ignore no-explicit-any
    const actual: any[] = Array.isArray(h.u.customFields) ? h.u.customFields : [];
    const lista = Object.values(CAMPOS_CB).map(d => ({ ...d, fieldValue: actual.find(f => f?.fieldId === d.fieldId)?.fieldValue ?? '' }));
    for (const [k, v] of Object.entries(nuevos)) lista.find(f => f.fieldId === CAMPOS_CB[k].fieldId)!.fieldValue = v;
    const otros = actual.filter(f => !Object.values(CAMPOS_CB).some(d => d.fieldId === f?.fieldId));
    const r = await fetch(new URL('/api/WineUsers/updateMainAttributes?id=' + encodeURIComponent(h.u.id), base), {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Access-Token': tokenEnMemoria! },
      body: JSON.stringify({ attributes: { customFields: [...otros, ...lista] } }), signal: AbortSignal.timeout(15000) });
    const cuerpo = await leer(r);
    const h2 = await buscarUsuario(base, tokenEnMemoria!, cursos.filter((c: { id: string }) => c.id === h.curso), correo);
    // deno-lint-ignore no-explicit-any
    const err = r.ok ? undefined : ((cuerpo as any)?.error?.message || `Coursebox respondió ${r.status}`);
    return json(req, { ok: r.ok, status: r.status, error: err, antes, despues: h2 ? soloCampos(h2.u.customFields) : null });
  } catch (e) {
    return json(req, { ok: false, error: `No se pudo conectar con Coursebox: ${(e as Error).message}` }, 502);
  }
}

// ---------- empresa y puesto en lote ----------
// cuerpo: { paso: 'previa' | 'enviar', cambios: [{ email, empresa?, puesto? }] } (máx. 80 por llamada)
// previa: valores actuales en Coursebox · enviar: cambia solo lo que viene y es distinto de lo actual
const MAX_LOTE = 80;
async function usuariosLote(req: Request, base: string, email: string, password: string, b: Record<string, unknown>) {
  const enviar = b.paso === 'enviar';
  const lista = Array.isArray(b.cambios) ? b.cambios.slice(0, MAX_LOTE) : [];
  // deno-lint-ignore no-explicit-any
  const cambios = lista.map((x: any) => ({ email: String(x?.email || '').trim().toLowerCase(),
    empresa: typeof x?.empresa === 'string' ? x.empresa.trim().slice(0, 120) : undefined,
    puesto: typeof x?.puesto === 'string' ? x.puesto.trim().slice(0, 120) : undefined }))
    .filter(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email));
  if (!cambios.length) return json(req, { error: 'No hay correos válidos' }, 400);
  try {
    const t = await obtenerToken(base, email, password, true);
    if (!t.token) return json(req, { ok: false, paso: 'login', error: errorLogin(t) });
    const idx = await indiceUsuarios(base, email, password);
    // deno-lint-ignore no-explicit-any
    const valor = (u: any, k: string) => (Array.isArray(u?.customFields) ? u.customFields : []).find((f: any) => f?.fieldId === CAMPOS_CB[k].fieldId)?.fieldValue ?? '';
    // deno-lint-ignore no-explicit-any
    const viejos = (u: any) => (Array.isArray(u?.customFields) ? u.customFields : [])
      .filter((f: any) => !Object.values(CAMPOS_CB).some(d => d.fieldId === f?.fieldId) && String(f?.fieldValue || '').trim())
      .map((f: any) => ({ fieldName: f.fieldName, fieldValue: f.fieldValue }));
    const out = [];
    for (const x of cambios) {
      const u = idx.get(x.email);
      if (!u) { out.push({ email: x.email, encontrado: false }); continue; }
      const antes = { empresa: valor(u, 'empresa'), puesto: valor(u, 'puesto') };
      const nuevo = { empresa: x.empresa ?? antes.empresa, puesto: x.puesto ?? antes.puesto };
      const cambia = nuevo.empresa !== antes.empresa || nuevo.puesto !== antes.puesto;
      if (!enviar || !cambia) { out.push({ email: x.email, encontrado: true, antes, cambia, viejos: viejos(u), enviado: false }); continue; }
      // deno-lint-ignore no-explicit-any
      const actual: any[] = Array.isArray(u.customFields) ? u.customFields : [];
      const otros = actual.filter(f => !Object.values(CAMPOS_CB).some(d => d.fieldId === f?.fieldId));
      const campos = [...otros, { ...CAMPOS_CB.empresa, fieldValue: nuevo.empresa }, { ...CAMPOS_CB.puesto, fieldValue: nuevo.puesto }];
      const r = await fetch(new URL('/api/WineUsers/updateMainAttributes?id=' + encodeURIComponent(u.id), base), {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Access-Token': tokenEnMemoria! },
        body: JSON.stringify({ attributes: { customFields: campos } }), signal: AbortSignal.timeout(15000) });
      // deno-lint-ignore no-explicit-any
      const cuerpo: any = await leer(r);
      out.push({ email: x.email, encontrado: true, antes, cambia, enviado: r.ok, error: r.ok ? undefined : (cuerpo?.error?.message || `Coursebox respondió ${r.status}`) });
    }
    return json(req, { ok: true, resultados: out });
  } catch (e) {
    return json(req, { ok: false, error: `No se pudo conectar con Coursebox: ${(e as Error).message}` }, 502);
  }
}

// ---------- canales (grupos de Coursebox) ----------
// Solo canales con nombre: no los personales ("… 's posts"), ni los de curso o actividad.
// deno-lint-ignore no-explicit-any
const esGrupo = (c: any) => c && !c.isMain && !c.courseId && !c.activityId && String(c.name || '').trim() && c.name !== 'Activity Posts';
// soloId: lee los miembros únicamente de ese canal (para cambiar uno sin pedir los 20 a Coursebox)
async function canalesDatos(base: string, email?: string, password?: string, clave?: string, soloId?: string) {
  let token = clave ?? '';
  if (email && password) { const t = await obtenerToken(base, email, password); if (!t.token) return { ok: false, error: errorLogin(t) }; token = t.token; }
  const ruta = '/api/Channels/find_channels?pageOptions=' + encodeURIComponent(JSON.stringify({ isAdmin: true, all: true }));
  let r = await getCoursebox(base, ruta, token);
  if (r.status === 401 && email && password) { const t = await obtenerToken(base, email, password, true); if (t.token) { token = t.token; r = await getCoursebox(base, ruta, token); } }
  // deno-lint-ignore no-explicit-any
  const lista: any[] = r.status < 400 && Array.isArray((r.cuerpo as any)?.channels) ? (r.cuerpo as any).channels : [];
  if (r.status >= 400) return { ok: false, error: `Coursebox respondió ${r.status} al pedir los canales` };
  const canales = [];
  for (const c of lista.filter(esGrupo).filter(c => !soloId || c.id === soloId)) {
    const f = await getCoursebox(base, `/api/Channels/${encodeURIComponent(c.id)}/followers`, token);
    // deno-lint-ignore no-explicit-any
    const ms: any[] = f.status < 400 && Array.isArray(f.cuerpo) ? f.cuerpo : [];
    canales.push({
      id: c.id, nombre: String(c.name).trim(), descripcion: String(c.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300),
      publico: !!c.isPublic, acceso: c.joinStatus ?? null, creado: c.createdAt ?? null, total: typeof c.followersCount === 'number' ? c.followersCount : ms.length,
      miembrosOk: f.status < 400,
      miembros: ms.filter(m => m?.id).map(m => ({ id: m.id, email: String(m.email || '').toLowerCase(), nombre: String(m.fullName || '').trim() })),
    });
  }
  canales.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return { ok: true, canales, consultado: new Date().toISOString() };
}
// guarda los canales dentro de la foto diaria (sin tocar el catálogo); con soloUno, reemplaza solo ese canal
// deno-lint-ignore no-explicit-any
async function guardarCanales(d: any, soloUno = false) {
  const url = Deno.env.get('SUPABASE_URL'), llave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !llave || !d?.ok) return;
  const admin = createClient(url, llave, { auth: { persistSession: false } });
  const { data } = await admin.from('gc_cb_foto').select('datos').eq('id', 1).maybeSingle();
  const prev = data?.datos || {};
  // deno-lint-ignore no-explicit-any
  const canales = soloUno ? [...(prev.canales || []).filter((c: any) => !d.canales.some((n: any) => n.id === c.id)), ...d.canales].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) : d.canales;
  const datos = soloUno ? { ...prev, canales } : { ...prev, canales, canalesConsultado: d.consultado, canalesError: null };
  await admin.from('gc_cb_foto').upsert({ id: 1, datos });
}
async function canalesLeer(req: Request, base: string, email?: string, password?: string, clave?: string) {
  try { const d = await canalesDatos(base, email, password, clave); if (d.ok) await guardarCanales(d); return json(req, d); }
  catch (e) { return json(req, { ok: false, error: `No se pudo conectar con Coursebox: ${(e as Error).message}` }, 502); }
}
// agrega o quita personas de UN canal. cuerpo: { paso: 'previa' | 'enviar', canal: id, agregar: [correos], quitar: [correos] }
const MAX_CANAL = 200;
async function canalCambiar(req: Request, base: string, email: string, password: string, b: Record<string, unknown>) {
  const enviar = b.paso === 'enviar', canalId = String(b.canal || '');
  const limpiar = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map(x => String(x || '').trim().toLowerCase()).filter(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x) && x.length <= 120))];
  const agregar = limpiar(b.agregar), quitar = limpiar(b.quitar).filter(x => !agregar.includes(x));
  if (!/^[A-Za-z0-9-]{8,64}$/.test(canalId)) return json(req, { error: 'Canal no válido' }, 400);
  if (!agregar.length && !quitar.length) return json(req, { error: 'No hay correos válidos' }, 400);
  if (agregar.length + quitar.length > MAX_CANAL) return json(req, { error: `Máximo ${MAX_CANAL} personas por llamada` }, 400);
  try {
    const d = await canalesDatos(base, email, password, undefined, canalId);
    if (!d.ok) return json(req, d);
    // deno-lint-ignore no-explicit-any
    const canal = (d as any).canales.find((c: any) => c.id === canalId);
    if (!canal) return json(req, { ok: false, error: 'Ese canal no existe en Coursebox o no es un grupo con nombre' });
    // deno-lint-ignore no-explicit-any
    const dentro = new Set(canal.miembros.map((m: any) => m.id));
    const idx = await indiceUsuarios(base, email, password);
    const out = [];
    for (const [op, lista] of [['agregar', agregar], ['quitar', quitar]] as const) {
      for (const correo of lista) {
        const u = idx.get(correo);
        if (!u) { out.push({ email: correo, op, encontrado: false }); continue; }
        const cambia = op === 'agregar' ? !dentro.has(u.id) : dentro.has(u.id);
        if (!enviar || !cambia) { out.push({ email: correo, op, encontrado: true, cambia, enviado: false }); continue; }
        const r = await fetch(new URL(op === 'agregar' ? '/api/Channels/addFollower' : '/api/Channels/removeFollower', base), {
          method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Access-Token': tokenEnMemoria! },
          body: JSON.stringify({ channelId: canalId, userId: u.id }), signal: AbortSignal.timeout(15000) });
        // deno-lint-ignore no-explicit-any
        const cuerpo: any = await leer(r);
        out.push({ email: correo, op, encontrado: true, cambia, enviado: r.ok, error: r.ok ? undefined : (cuerpo?.error?.message || `Coursebox respondió ${r.status}`) });
      }
    }
    // al enviar, vuelve a leer los canales para que la foto quede igual que Coursebox
    let actualizado;
    if (enviar && out.some(x => x.enviado)) { const d2 = await canalesDatos(base, email, password, undefined, canalId); if (d2.ok) { await guardarCanales(d2, true); actualizado = (d2 as { canales: unknown[] }).canales[0]; } }
    return json(req, { ok: true, canal: { id: canal.id, nombre: canal.nombre }, resultados: out, actualizado });
  } catch (e) {
    return json(req, { ok: false, error: `No se pudo conectar con Coursebox: ${(e as Error).message}` }, 502);
  }
}

// ---------- inscripciones: inscribir o dar de baja personas de UN curso ----------
// cuerpo: { paso: 'previa' | 'enviar', curso: id, inscribir: [correos], baja: [correos] } (máx. 80 por llamada)
const MAX_INSC = 80;
const idValido = (x: string) => /^[A-Za-z0-9-]{8,64}$/.test(x);
async function inscripcion(req: Request, base: string, email: string, password: string, b: Record<string, unknown>) {
  const enviar = b.paso === 'enviar', curso = String(b.curso || '');
  const limpiar = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map(x => String(x || '').trim().toLowerCase()).filter(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x) && x.length <= 120))];
  const alta = limpiar(b.inscribir), baja = limpiar(b.baja).filter(x => !alta.includes(x));
  if (!idValido(curso)) return json(req, { error: 'Curso no válido' }, 400);
  if (!alta.length && !baja.length) return json(req, { error: 'No hay correos válidos' }, 400);
  if (alta.length + baja.length > MAX_INSC) return json(req, { error: `Máximo ${MAX_INSC} personas por llamada` }, 400);
  try {
    const t = await obtenerToken(base, email, password, true);
    if (!t.token) return json(req, { ok: false, paso: 'login', error: errorLogin(t) });
    const c = await getCoursebox(base, '/api/Courses/findCourse?id=' + encodeURIComponent(curso), tokenEnMemoria!);
    // deno-lint-ignore no-explicit-any
    const cc: any = (c.cuerpo as any)?.course ?? (c.cuerpo as any)?.data ?? c.cuerpo;
    if (c.status >= 400 || !cc?.id) return json(req, { ok: false, error: 'Ese curso no existe en Coursebox' });
    const l = await getCoursebox(base, `/api/Courses/${encodeURIComponent(curso)}/allLearners`, tokenEnMemoria!);
    if (l.status >= 400) return json(req, { ok: false, error: `Coursebox respondió ${l.status} al pedir los inscritos` });
    // deno-lint-ignore no-explicit-any
    const ls: any[] = Array.isArray(l.cuerpo) ? l.cuerpo : (l.cuerpo as any)?.learners || (l.cuerpo as any)?.data || [];
    const dentro = new Set(ls.map(x => x?.id).filter(Boolean));
    const idx = await indiceUsuarios(base, email, password);
    const out = [];
    for (const [op, lista] of [['inscribir', alta], ['baja', baja]] as const) {
      for (const correo of lista) {
        const u = idx.get(correo);
        if (!u) { out.push({ email: correo, op, encontrado: false }); continue; }
        const cambia = op === 'inscribir' ? !dentro.has(u.id) : dentro.has(u.id);
        if (!enviar || !cambia) { out.push({ email: correo, op, encontrado: true, cambia, enviado: false }); continue; }
        const r = op === 'inscribir'
          ? await escribirCoursebox(base, 'POST', `/api/Courses/${encodeURIComponent(curso)}/enrolUser`, { id: curso, userId: u.id })
          : await escribirCoursebox(base, 'DELETE', `/api/Courses/${encodeURIComponent(curso)}/users?userId=${encodeURIComponent(u.id)}&userid=${encodeURIComponent(u.id)}`);
        out.push({ email: correo, op, encontrado: true, cambia, enviado: r.ok, error: r.error });
      }
    }
    return json(req, { ok: true, curso: { id: cc.id, nombre: String(cc.name ?? '').trim() }, resultados: out });
  } catch (e) {
    return json(req, { ok: false, error: `No se pudo conectar con Coursebox: ${(e as Error).message}` }, 502);
  }
}

// ---------- datos del curso: SOLO nombre, descripción, duración y objetivos ----------
// cuerpo: { curso: id, cambios: { nombre?, descripcion?, horas?, objetivosTitulo?, objetivosHtml? } }
async function cursoEditar(req: Request, base: string, email: string, password: string, b: Record<string, unknown>) {
  const curso = String(b.curso || '');
  // deno-lint-ignore no-explicit-any
  const k: any = b.cambios && typeof b.cambios === 'object' ? b.cambios : {};
  if (!idValido(curso)) return json(req, { error: 'Curso no válido' }, 400);
  const texto = (v: unknown, max: number) => typeof v === 'string' ? v.trim().slice(0, max) : undefined;
  const nombre = texto(k.nombre, 200), descripcion = texto(k.descripcion, 20000), oT = texto(k.objetivosTitulo, 200), oH = texto(k.objetivosHtml, 20000);
  const horas = typeof k.horas === 'number' && isFinite(k.horas) && k.horas >= 0 && k.horas <= 500 ? k.horas : undefined;
  if (nombre === '') return json(req, { error: 'El nombre no puede quedar vacío' }, 400);
  if ([nombre, descripcion, oT, oH, horas].every(x => x === undefined)) return json(req, { error: 'No hay cambios' }, 400);
  // quita lo que pueda ejecutar código: el texto viene del portal, pero se publica a todos los participantes
  const limpio = (h: string) => h.replace(/<\s*(script|style|iframe|object|embed)[\s\S]*?<\s*\/\s*\1\s*>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/javascript:/gi, '');
  try {
    let t = await obtenerToken(base, email, password);
    if (!t.token) return json(req, { ok: false, paso: 'login', error: errorLogin(t) });
    const ruta = '/api/Courses/findCourse?id=' + encodeURIComponent(curso);
    let a = await getCoursebox(base, ruta, tokenEnMemoria!);
    if (a.status === 401) { // token vencido: entra de nuevo una sola vez
      t = await obtenerToken(base, email, password, true);
      if (!t.token) return json(req, { ok: false, paso: 'login', error: errorLogin(t) });
      a = await getCoursebox(base, ruta, tokenEnMemoria!);
    }
    // deno-lint-ignore no-explicit-any
    const c: any = (a.cuerpo as any)?.course ?? (a.cuerpo as any)?.data ?? a.cuerpo;
    if (a.status >= 400 || !c?.id) return json(req, { ok: false, error: 'Ese curso no existe en Coursebox' });
    const pasos: { que: string; ok: boolean; error?: string }[] = [];
    const attrs: Record<string, unknown> = { id: curso };
    if (nombre !== undefined) attrs.name = nombre;
    if (descripcion !== undefined) attrs.description = limpio(descripcion);
    if (horas !== undefined) attrs.duration = { ...(c.duration && typeof c.duration === 'object' ? c.duration : {}), hours: Math.floor(horas), mins: Math.round((horas % 1) * 60) };
    if (Object.keys(attrs).length > 1) {
      const r = await escribirCoursebox(base, 'POST', '/api/Courses/updateAttributes', { attributes: attrs });
      pasos.push({ que: 'datos generales', ok: r.ok, error: r.error });
    }
    if (oT !== undefined || oH !== undefined) {
      const prev = c.about?.advantages && typeof c.about.advantages === 'object' ? c.about.advantages : {};
      const r = await escribirCoursebox(base, 'POST', '/api/Courses/update-about-advantages', { id: curso, advantages: { ...prev, ...(oT !== undefined ? { title: oT } : {}), ...(oH !== undefined ? { description: limpio(oH) } : {}) } });
      pasos.push({ que: 'objetivos', ok: r.ok, error: r.error });
    }
    const d = await getCoursebox(base, ruta, tokenEnMemoria!);
    // deno-lint-ignore no-explicit-any
    const n: any = (d.cuerpo as any)?.course ?? (d.cuerpo as any)?.data ?? d.cuerpo;
    const resumen = (x: any) => ({ nombre: String(x?.name ?? '').trim(), descripcion: x?.description ?? '', objetivosTitulo: x?.about?.advantages?.title ?? '', objetivosHtml: x?.about?.advantages?.description ?? '',
      horas: x?.duration && (x.duration.hours != null || x.duration.mins != null) ? (+x.duration.hours || 0) + (+x.duration.mins || 0) / 60 : null, actualizado: x?.updatedAt ?? null });
    return json(req, { ok: pasos.every(p => p.ok), pasos, antes: resumen(c), despues: d.status < 400 ? resumen(n) : null, error: pasos.find(p => !p.ok)?.error });
  } catch (e) {
    return json(req, { ok: false, error: `No se pudo conectar con Coursebox: ${(e as Error).message}` }, 502);
  }
}

// ---------- consulta diaria (pg_cron): guarda la foto del catálogo en gc_cb_foto ----------
function mismaClave(a: string, b: string) { // comparación en tiempo constante
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length; for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

async function fotoDiaria(req: Request, base: string, email?: string, password?: string, clave?: string) {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const ahora = new Date().toISOString();
  // deno-lint-ignore no-explicit-any
  let d: any;
  try { d = await catalogoDatos(base, email, password, clave); }
  catch (e) { d = { ok: false, error: `No se pudo conectar con Coursebox: ${(e as Error).message}` }; }
  // canales y sus miembros; si fallan, se conservan los de la foto anterior
  // deno-lint-ignore no-explicit-any
  let k: any;
  try { k = await canalesDatos(base, email, password, clave); } catch (e) { k = { ok: false, error: (e as Error).message }; }
  // lista de usuarios (nombre, correo, empresa y puesto) para que el portal mantenga Personas al día sin subir el CSV
  // deno-lint-ignore no-explicit-any
  let us: any = null, errUs: string | null = null;
  if (email && password) {
    try { const idx = await indiceUsuarios(base, email, password); if (idx.size) us = [...idx.values()].map(usuarioCompacto); else errUs = 'Coursebox no devolvió usuarios'; }
    catch (e) { errUs = (e as Error).message; }
  }
  // deno-lint-ignore no-explicit-any
  const prev: any = (await admin.from('gc_cb_foto').select('datos').eq('id', 1).maybeSingle()).data?.datos || {};
  const usuarios = us ? { usuarios: us, usuariosConsultado: ahora, usuariosError: null }
    : { usuarios: prev.usuarios, usuariosConsultado: prev.usuariosConsultado, usuariosError: errUs ? errUs.slice(0, 300) : prev.usuariosError ?? null };
  const canales = k.ok ? { canales: k.canales, canalesConsultado: k.consultado, canalesError: null }
    : { canales: prev.canales, canalesConsultado: prev.canalesConsultado, canalesError: String(k.error || 'Error desconocido').slice(0, 300) };
  // si falla, se conserva la última foto buena y solo se anota el error
  const fila = d.ok ? { id: 1, datos: { ...d, pruebas: undefined, ...canales, ...usuarios }, consultado: d.consultado, intento: ahora, error: null }
    : { id: 1, datos: { ...prev, ...canales, ...usuarios }, intento: ahora, error: String(d.error || 'Error desconocido').slice(0, 300) };
  const { error } = await admin.from('gc_cb_foto').upsert(fila);
  if (error) return json(req, { ok: false, error: 'No se pudo guardar la foto: ' + error.message }, 500);
  return json(req, { ok: !!d.ok, total: d.total ?? null, canales: k.ok ? k.canales.length : null, usuarios: us ? us.length : null, errorUsuarios: errUs ?? undefined, error: d.ok ? undefined : fila.error, errorCanales: k.ok ? undefined : canales.canalesError });
}

// ---------- detalle de un curso para la ficha técnica (sin datos personales) ----------
const CLAVES_TEMARIO = /^(sections?|modules?|chapters?|lessons?|activities|contents?|curriculum|units?|topics?|children|items|pages)$/i;
// busca el temario en la respuesta sin conocer su forma: listas de objetos con título o nombre, anidadas hasta 3 niveles
// deno-lint-ignore no-explicit-any
function buscarTemario(c: any): { l: number; t: string }[] {
  const out: { l: number; t: string }[] = [];
  // deno-lint-ignore no-explicit-any
  const lista = (o: any): any[] | null => {
    if (!o || typeof o !== 'object') return null;
    for (const [k, v] of Object.entries(o)) if (CLAVES_TEMARIO.test(k) && Array.isArray(v) && v.some(x => x && typeof x === 'object' && (x.title || x.name))) return v;
    return null;
  };
  // deno-lint-ignore no-explicit-any
  const recorrer = (arr: any[], l: number) => {
    for (const x of arr) {
      const t = String(x?.title ?? x?.name ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (!t || x?.isDeleted) continue;
      out.push({ l: Math.min(l, 2), t });
      const hijos = lista(x); if (hijos && l < 3) recorrer(hijos, l + 1);
    }
  };
  const raiz = lista(c); if (raiz) recorrer(raiz, 0);
  return out;
}

async function detalleCurso(req: Request, base: string, id: string, email?: string, password?: string, clave?: string) {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) return json(req, { error: 'id de curso no válido' }, 400);
  try {
    let token = clave ?? '';
    // deno-lint-ignore no-explicit-any
    let ult: any = null;
    const entrar = async (renovar = false) => {
      if (!(email && password)) return !!token;
      const t = await obtenerToken(base, email, password, renovar); ult = t; if (t.token) token = t.token; return !!t.token;
    };
    if (!(await entrar())) return json(req, { ok: false, paso: 'login', error: errorLogin(ult) });
    const ruta = '/api/Courses/findCourse?id=' + encodeURIComponent(id);
    let r = await getCoursebox(base, ruta, token);
    if (r.status === 401 && (await entrar(true))) r = await getCoursebox(base, ruta, token);
    if (r.status >= 400) return json(req, { ok: false, status: r.status, error: `Coursebox respondió ${r.status} al pedir el curso` });
    // deno-lint-ignore no-explicit-any
    const d: any = r.cuerpo, c = d?.course ?? d?.data?.course ?? d?.data ?? d;
    if (!c || typeof c !== 'object' || !c.id) return json(req, { ok: false, error: 'Coursebox no devolvió el curso', campos: d && typeof d === 'object' ? Object.keys(d) : typeof d });
    const habilidades = Array.isArray(c.about?.skills) ? c.about.skills.filter((x: unknown) => typeof x === 'string') : [];
    return json(req, {
      ok: true, id: c.id, nombre: String(c.name ?? '').trim(), descripcion: c.description ?? '',
      objetivosTitulo: c.about?.advantages?.title ?? '', objetivosHtml: c.about?.advantages?.description ?? '', habilidades,
      horas: c.duration && (c.duration.hours != null || c.duration.mins != null) ? (+c.duration.hours || 0) + (+c.duration.mins || 0) / 60 : null,
      idioma: c.language ?? '', calificacion: c.gradingMethod ?? '', actualizado: c.updatedAt ?? null,
      temario: buscarTemario(c), campos: Object.keys(c),
    });
  } catch (e) {
    return json(req, { ok: false, error: `No se pudo conectar con Coursebox: ${(e as Error).message}` }, 502);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Método no permitido' }, 405);

  // 0) Consulta diaria programada: entra con la clave de pg_cron, no con sesión
  const claveCron = req.headers.get('x-cron-clave');
  if (claveCron !== null) {
    const esperada = Deno.env.get('CB_CRON_CLAVE') ?? '';
    if (esperada.length < 32 || !mismaClave(claveCron, esperada)) return json(req, { error: 'Clave no válida' }, 401);
    const b0 = Deno.env.get('COURSEBOX_BASE_URL');
    if (!b0) return json(req, { error: 'Falta el secret COURSEBOX_BASE_URL' }, 500);
    return await fotoDiaria(req, b0, Deno.env.get('COURSEBOX_EMAIL'), Deno.env.get('COURSEBOX_PASSWORD'), Deno.env.get('COURSEBOX_API_KEY'));
  }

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
  let ruta = '/api/Courses/findCourses?pageOptions=' + encodeURIComponent('{"my":true}'), accion = '', idCurso = '', paso = 'leer';
  let attrs: unknown = null, cuerpoPeticion: Record<string, unknown> = {};
  try {
    const b = await req.json(); if (b && typeof b === 'object') cuerpoPeticion = b; if (typeof b?.ruta === 'string' && b.ruta) ruta = b.ruta;
    if (['catalogo', 'curso', 'cuenta', 'usuario', 'usuarios', 'canales', 'canal', 'inscripcion', 'cursoEditar'].includes(b?.accion)) accion = b.accion; if (typeof b?.id === 'string') idCurso = b.id;
    if (b?.paso === 'escribir') paso = 'escribir'; attrs = b?.attrs ?? null;
  } catch { /* sin cuerpo */ }
  if (accion === 'cuenta') {
    if (!(email && password)) return json(req, { error: 'La prueba necesita COURSEBOX_EMAIL y COURSEBOX_PASSWORD' }, 500);
    return await cuentaPropia(req, base, email, password, paso, attrs);
  }
  if (accion === 'usuario') {
    if (!(email && password)) return json(req, { error: 'Esta acción necesita COURSEBOX_EMAIL y COURSEBOX_PASSWORD' }, 500);
    return await editarUsuario(req, base, email, password, cuerpoPeticion);
  }
  if (accion === 'usuarios') {
    if (!(email && password)) return json(req, { error: 'Esta acción necesita COURSEBOX_EMAIL y COURSEBOX_PASSWORD' }, 500);
    return await usuariosLote(req, base, email, password, cuerpoPeticion);
  }
  if (accion === 'canales') return await canalesLeer(req, base, email, password, clave);
  if (accion === 'inscripcion' || accion === 'cursoEditar') {
    if (!(email && password)) return json(req, { error: 'Esta acción necesita COURSEBOX_EMAIL y COURSEBOX_PASSWORD' }, 500);
    return accion === 'inscripcion' ? await inscripcion(req, base, email, password, cuerpoPeticion) : await cursoEditar(req, base, email, password, cuerpoPeticion);
  }
  if (accion === 'canal') {
    if (!(email && password)) return json(req, { error: 'Esta acción necesita COURSEBOX_EMAIL y COURSEBOX_PASSWORD' }, 500);
    return await canalCambiar(req, base, email, password, cuerpoPeticion);
  }
  if (!/^\/api\/[A-Za-z0-9_\-\/]+(\?.*)?$/.test(ruta) || ruta.includes('..')) return json(req, { error: 'Ruta no permitida: debe empezar con /api/' }, 400);
  if (accion === 'catalogo') return await catalogo(req, base, email, password, clave);
  if (accion === 'curso') return await detalleCurso(req, base, idCurso, email, password, clave);

  try {
    // 4) Token: con correo y contraseña si existen; si no, la API Key como respaldo
    let modo = 'cuenta', token: string | null;
    if (email && password) {
      const t = await obtenerToken(base, email, password);
      if (!t.token) return json(req, { ok: false, paso: 'login', status: t.status, campos_respuesta: t.campos, respuesta: t.respuesta,
        error: errorLogin(t) });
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
