// Edge Function de PRUEBA, solo lectura, para la API de Coursebox.
// - Solo la puede llamar un usuario con sesión iniciada y perfil "admin" del portal.
// - Solo hace GET a rutas que empiezan con /api/ (nunca POST/PUT/DELETE): no puede cambiar nada en Coursebox.
// - La clave vive en el secret COURSEBOX_API_KEY; nunca se devuelve ni se registra.
// - No guarda nada en la base de datos; devuelve una muestra recortada con correos enmascarados.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   COURSEBOX_API_KEY   la clave de Coursebox (obligatoria)
//   COURSEBOX_BASE_URL  el dominio de tu portal de Coursebox, p. ej. https://my.coursebox.ai (obligatoria)
//   COURSEBOX_AUTH      opcional: forma de enviar la clave (x-access-token | raw | bearer | x-api-key | query).
//                       La documentación de Coursebox usa el encabezado X-Access-Token; las demás son respaldo.
// SUPABASE_URL y SUPABASE_ANON_KEY los pone Supabase solo.

import { createClient } from 'npm:@supabase/supabase-js@2';

const ORIGENES = ['https://smayovs.github.io', 'http://localhost:8765', 'http://127.0.0.1:8765'];
const FORMAS = ['x-access-token', 'raw', 'bearer', 'x-api-key', 'query'] as const;
type Forma = typeof FORMAS[number];
const MUESTRA = 5;

function cors(req: Request) {
  const o = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ORIGENES.includes(o) ? o : ORIGENES[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function json(req: Request, cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo, null, 2), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });
}

// Enmascara correos y recorta listas para que la prueba no exponga datos de más.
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
      if (/pass|token|secret|key/i.test(k)) { o[k] = '[oculto]'; continue; }
      o[k] = recortar(x, prof + 1);
    }
    return o;
  }
  return v;
}

async function getCoursebox(base: string, ruta: string, clave: string, forma: Forma) {
  const url = new URL(ruta, base);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (forma === 'x-access-token') headers['X-Access-Token'] = clave;
  if (forma === 'raw') headers.Authorization = clave;
  if (forma === 'bearer') headers.Authorization = `Bearer ${clave}`;
  if (forma === 'x-api-key') headers['x-api-key'] = clave;
  if (forma === 'query') url.searchParams.set('access_token', clave);
  const r = await fetch(url, { method: 'GET', headers, signal: AbortSignal.timeout(15000) });
  const texto = await r.text();
  let cuerpo: unknown = texto.slice(0, 2000);
  try { cuerpo = JSON.parse(texto); } catch { /* no es JSON */ }
  return { status: r.status, cuerpo };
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
  const clave = Deno.env.get('COURSEBOX_API_KEY');
  const base = Deno.env.get('COURSEBOX_BASE_URL');
  if (!clave || !base) return json(req, { error: 'Faltan los secrets COURSEBOX_API_KEY y/o COURSEBOX_BASE_URL' }, 500);
  const fija = Deno.env.get('COURSEBOX_AUTH') as Forma | undefined;

  // 3) Ruta: solo GET bajo /api/ (por defecto, listar cursos)
  let ruta = '/api/Courses/findCourses?pageOptions=' + encodeURIComponent('{"my":true}');
  try { const b = await req.json(); if (typeof b?.ruta === 'string' && b.ruta) ruta = b.ruta; } catch { /* sin cuerpo */ }
  if (!/^\/api\/[A-Za-z0-9_\-\/]+(\?.*)?$/.test(ruta) || ruta.includes('..')) return json(req, { error: 'Ruta no permitida: debe empezar con /api/' }, 400);

  // 4) Llamada de solo lectura; si no se sabe la forma de autenticación, prueba las conocidas y se queda con la primera que funcione
  const intentos: { forma: Forma; status: number }[] = [];
  for (const forma of fija && FORMAS.includes(fija) ? [fija] : FORMAS) {
    try {
      const r = await getCoursebox(base, ruta, clave, forma);
      intentos.push({ forma, status: r.status });
      if (r.status < 400) return json(req, { ok: true, ruta, forma, intentos, datos: recortar(r.cuerpo) });
      if (r.status !== 401 && r.status !== 403) return json(req, { ok: false, ruta, forma, intentos, respuesta: recortar(r.cuerpo) });
    } catch (e) {
      return json(req, { ok: false, ruta, intentos, error: `No se pudo conectar con Coursebox: ${(e as Error).message}` }, 502);
    }
  }
  return json(req, { ok: false, ruta, intentos, error: 'Coursebox rechazó la clave en todas las formas probadas' });
});
