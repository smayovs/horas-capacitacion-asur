// Estado, acceso a datos (Supabase o modo demostración local) y permisos
import { norm, splitCodigo, areaDeCodigo, parseCSV, cleanNombre, setAreas } from './util.js';

export const SB_URL = 'https://aepiqogklpqkfjicwqlx.supabase.co';
export const SB_KEY = 'sb_publishable_OFn3e7Hc6i7_1m0j7KVPIA_EA9cEIY6';
export const DOMAIN = '@asur.com.mx';
// el modo demostración ya no se ofrece en el portal; solo la versión local (USB) lo enciende al generarse
export const DEMO = false;

// ---------- módulos y permisos ----------
export const MODULOS = [
  ['inicio', 'Inicio'], ['cursos', 'Cursos'], ['aprobacion', 'Aprobación'], ['fichas', 'Fichas técnicas'],
  ['personas', 'Personas'], ['altas', 'Altas en Coursebox'], ['correos', 'Correos'], ['horas', 'Horas de capacitación'], ['config', 'Configuración'],
];
export const ROLES = { admin: 'Administrador', gerente: 'Gerente', experto: 'Experto', consulta: 'Consulta' };
export const PERMISOS_BASE = {
  gerente: ['inicio', 'cursos', 'aprobacion', 'fichas', 'personas', 'altas', 'correos', 'horas'],
  experto: ['inicio', 'cursos', 'aprobacion', 'fichas', 'personas', 'horas'],
  consulta: ['inicio', 'cursos', 'fichas', 'personas', 'horas'],
};
export const S = { me: null, cursos: [], fichas: [], personas: [], altas: [], correos: [], config: {}, reporte: null, perfiles: [] };

export const esAdmin = () => S.me?.rol === 'admin';
// enCoursebox: el curso ya existe en la plataforma (decide En Coursebox vs Planeados en todo el portal). Existe si la
// consulta diaria lo encontró (cbId), si ya tiene inscritos en el reporte, o si su estado o su etapa de aprobación ya avanzaron.
// vinculado: además sabemos su id en Coursebox, así que se puede inscribir, editar o enviar horas desde el portal.
// planeado: aún no existe en Coursebox (backlog del catálogo).
export const enCoursebox = c => !!c.cbId || (c.estado && c.estado !== 'Borrador') || (c.flujo && c.flujo !== 'Borrador') || IX.porCurso.has(c.id);
export const planeado = c => !enCoursebox(c);
export const vinculado = c => !!c?.cbId;
export const permisos = () => ({ ...PERMISOS_BASE, ...(S.config.permisos || {}) });
export function puedeVer(mod, me = S.me) {
  if (!me) return false;
  if (me.rol === 'admin') return true;
  if (mod === 'config') return false; // Configuración (incluye usuarios) es solo del Administrador
  if (mod === 'grupos') return me.rol === 'gerente' && puedeVer('personas', me); // grupos: Administrador y Gerente
  const extra = (me.modulos || {})[mod];
  if (extra === true || extra === false) return extra;
  return (permisos()[me.rol] || []).includes(mod);
}
// alcance: admin y consulta ven todo; gerente y experto, sus áreas
export const enAlcance = area => !S.me || ['admin', 'consulta'].includes(S.me.rol) || (S.me.areas || []).includes(area);
export const puedeEditarCurso = c => esAdmin() || (['gerente', 'experto'].includes(S.me?.rol) && (S.me.areas || []).includes(c.area));

// ---------- almacenamiento ----------
export let sb = null;
const LS = t => 'gc-demo-' + t;
const lsGet = t => { try { return JSON.parse(localStorage.getItem(LS(t)) || '{}'); } catch { return {}; } };
const lsSet = (t, o) => localStorage.setItem(LS(t), JSON.stringify(o));
const CON_AREA = ['gc_cursos', 'gc_fichas'];

export const store = {
  async list(t) {
    if (DEMO) return Object.values(lsGet(t));
    const cols = 'id,datos,actualizado,actualizado_por' + (CON_AREA.includes(t) ? ',area' : '');
    const out = []; let from = 0;
    for (;;) { // de 1000 en 1000
      const { data, error } = await sb.from(t).select(cols).range(from, from + 999);
      if (error) throw error;
      data.forEach(r => out.push({ ...r.datos, id: r.id, area: r.area ?? r.datos.area, _upd: r.actualizado, _por: r.actualizado_por }));
      if (data.length < 1000) break; from += 1000;
    }
    return out;
  },
  async save(t, obj) {
    const { _upd, _por, ...datos } = obj;
    if (DEMO) { const o = lsGet(t); o[obj.id] = { ...datos, _upd: new Date().toISOString(), _por: S.me.email }; lsSet(t, o); return o[obj.id]; }
    const row = { id: obj.id, datos }; if (CON_AREA.includes(t)) row.area = obj.area || '';
    const { error } = await sb.from(t).upsert(row); if (error) throw error;
    return obj;
  },
  async saveMany(t, list) {
    if (DEMO) { const o = lsGet(t); list.forEach(x => { const { _upd, _por, ...d } = x; o[x.id] = { ...d, _upd: new Date().toISOString(), _por: S.me.email }; }); lsSet(t, o); return; }
    for (let i = 0; i < list.length; i += 500) {
      const rows = list.slice(i, i + 500).map(x => { const { _upd, _por, ...datos } = x; const r = { id: x.id, datos }; if (CON_AREA.includes(t)) r.area = x.area || ''; return r; });
      const { error } = await sb.from(t).upsert(rows); if (error) throw error;
    }
  },
  async del(t, id) {
    if (DEMO) { const o = lsGet(t); delete o[id]; lsSet(t, o); return; }
    const { error } = await sb.from(t).delete().eq('id', id); if (error) throw error;
  },
  async getConfig() {
    if (DEMO) return lsGet('gc_config');
    const { data, error } = await sb.from('gc_config').select('clave,valor'); if (error) throw error;
    return Object.fromEntries(data.map(r => [r.clave, r.valor]));
  },
  async setConfig(clave, valor) {
    S.config[clave] = valor;
    if (DEMO) { const o = lsGet('gc_config'); o[clave] = valor; lsSet('gc_config', o); return; }
    const { error } = await sb.from('gc_config').upsert({ clave, valor }); if (error) throw error;
  },
  async getReporte() {
    if (DEMO) { try { return JSON.parse(localStorage.getItem('gc-demo-reporte') || 'null'); } catch { return null; } }
    const { data, error } = await sb.from('reporte').select('datos,generado').eq('id', 1).maybeSingle();
    if (error) throw error; return data ? data.datos : null;
  },
  async getFotoCB() {
    if (DEMO) return null;
    const { data, error } = await sb.from('gc_cb_foto').select('datos,consultado,intento,error').eq('id', 1).maybeSingle();
    if (error) throw error; return data;
  },
  async setReporteDemo(datos) { localStorage.setItem('gc-demo-reporte', JSON.stringify(datos)); },
  async perfiles() {
    if (DEMO) { const o = lsGet('perfiles'); return Object.values(o); }
    const { data, error } = await sb.from('perfiles').select('email,nombre,rol,areas,modulos,creado,creado_por,codigo,codigo_vence').order('rol').order('email');
    if (error) throw error; return data;
  },
  async savePerfil(p, nuevo) {
    if (DEMO) { const o = lsGet('perfiles'); o[p.email] = { ...o[p.email], ...p }; lsSet('perfiles', o); return; }
    const { codigo, codigo_vence, creado, ...row } = p;
    const q = nuevo ? sb.from('perfiles').insert({ ...row, creado_por: S.me.email }) : sb.from('perfiles').update(row).eq('email', p.email);
    const { error } = await q; if (error) throw error;
  },
  async delPerfil(email) {
    if (DEMO) { const o = lsGet('perfiles'); delete o[email]; lsSet('perfiles', o); return; }
    const { error } = await sb.from('perfiles').delete().eq('email', email); if (error) throw error;
  },
  async nuevoCodigo(email) {
    if (DEMO) return 'DEMO2345';
    const { data, error } = await sb.rpc('nuevo_codigo', { p_email: email }); if (error) throw error; return data;
  },
};

export function initSupabase() {
  if (DEMO || typeof supabase === 'undefined') return null;
  sb = supabase.createClient(SB_URL, SB_KEY, { auth: { flowType: 'implicit', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true } });
  return sb;
}

export async function cargarTodo() {
  const [cursos, fichas, personas, config, reporte] = await Promise.all([
    store.list('gc_cursos'), store.list('gc_fichas'), store.list('gc_personas'), store.getConfig(), store.getReporte().catch(() => null)]);
  Object.assign(S, { cursos, fichas, personas, config, reporte });
  S.altas = puedeVer('altas') ? await store.list('gc_altas').catch(() => []) : [];
  // gc_correos guarda textos de correos y grupos de personas; lo leen Administrador y Gerente
  S.correos = ['admin', 'gerente'].includes(S.me?.rol) ? await store.list('gc_correos').catch(() => []) : [];
  // foto diaria del catálogo de Coursebox (la toma pg_cron; solo la lee el Administrador)
  S.fotoCB = esAdmin() ? await store.getFotoCB().catch(() => null) : null;
  setAreas(S.config.areas);
  indexar();
}

// ---------- Coursebox: catálogo por la API (función coursebox-lectura, solo lectura, solo admin) ----------
export async function cbCatalogo() {
  if (DEMO) return demoCatalogo();
  const { data, error } = await sb.functions.invoke('coursebox-lectura', { body: { accion: 'catalogo' } });
  if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch { /* sin cuerpo */ } throw new Error(m); }
  if (!data?.ok) throw new Error(data?.error || 'Coursebox no devolvió el catálogo.');
  return data;
}
// empresa y puesto en Coursebox, en lote (máx. 80 por llamada): paso "previa" solo lee; "enviar" cambia solo esos dos campos
export async function cbUsuarios(paso, cambios) {
  const { data, error } = await sb.functions.invoke('coursebox-lectura', { body: { accion: 'usuarios', paso, cambios } });
  if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch { /* sin cuerpo */ } throw new Error(m); }
  if (!data?.ok) throw new Error(data?.error || 'Coursebox no respondió.');
  return data.resultados;
}
// detalle de un curso de Coursebox (descripción, objetivos, temario) para la ficha técnica
export async function cbCurso(id) {
  if (DEMO) return { ok: true, id, nombre: 'Curso de demostración', horas: 2, habilidades: ['Seguridad'],
    descripcion: '<p><b>Objetivo general del curso:</b></p><p>Capacitar al personal en el uso seguro del equipo.</p>',
    objetivosTitulo: 'Objetivos del curso', objetivosHtml: '<ul><li>Identificar los riesgos de la operación.</li><li>Aplicar el procedimiento de seguridad.</li><li>Reportar anomalías.</li></ul>',
    temario: [{ l: 0, t: 'Introducción' }, { l: 1, t: 'Conceptos básicos' }, { l: 0, t: 'Operación segura' }, { l: 1, t: 'Cuestionario final' }] };
  const { data, error } = await sb.functions.invoke('coursebox-lectura', { body: { accion: 'curso', id } });
  if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch { /* sin cuerpo */ } throw new Error(m); }
  if (!data?.ok) throw new Error(data?.error || 'Coursebox no devolvió el curso.');
  return data;
}
// demostración: el catálogo local con algunas diferencias, para ver cómo se muestra
function demoCatalogo() {
  const cs = S.cursos.slice(0, 12).map((c, i) => ({ id: 'demo-' + i, nombre: `${c.codigo ? c.codigo + '/0 ' : ''}${c.nombre}`,
    publicado: i === 1 ? 'draft' : 'published', acceso: i === 2 ? 'private' : 'public', oculto: false, eliminado: false,
    inscritos: 10 + i * 7, horas: i === 3 ? (+c.duracion || 0) + 1 : c.duracion, creado: null, actualizado: null }));
  cs.push({ id: 'demo-nuevo', nombre: 'CUN-OPS-99/0 Curso que solo existe en Coursebox', publicado: 'published', acceso: 'public', oculto: false, eliminado: false, inscritos: 4, horas: 2 });
  return { ok: true, variante: '{"my":false}', total: cs.length, cursos: cs, consultado: new Date().toISOString() };
}

// ---------- cursos: id estable ----------
export function cursoId(codigo, nombre) {
  if (codigo && !/-X+$/i.test(codigo)) return codigo.toUpperCase();
  return (codigo || 'SIN') + '-' + norm(nombre).replace(/[^a-z0-9]+/g, '-').slice(0, 50);
}
export const nuevoCurso = (o = {}) => ({ codigo: '', nombre: '', area: '', tipo: 'No Normativo', estado: 'Borrador', flujo: 'Borrador', duracion: null, revision: 'Original', puestos: [], historial: [], ...o });

// ---------- reporte de Coursebox (mismo formato que Horas) ----------
// índice: por curso del catálogo → filas del reporte; por correo → inscripciones
export const IX = { porCurso: new Map(), porCorreo: new Map(), sinCatalogo: [] };
export function indexar() {
  IX.porCurso = new Map(); IX.porCorreo = new Map(); IX.sinCatalogo = [];
  const porCod = new Map(S.cursos.map(c => [c.codigo, c])), porNom = new Map(S.cursos.map(c => [norm(c.nombre), c]));
  const vistos = new Map();
  for (const rc of S.reporte?.cursos || []) {
    const sp = splitCodigo(rc.nombre);
    const c = (sp.codigo && !/-X+$/.test(sp.codigo) && porCod.get(sp.codigo)) || porNom.get(norm(sp.nombre)) || porNom.get(norm(rc.nombre));
    const key = c ? c.id : 'rep:' + norm(rc.nombre);
    if (!c) IX.sinCatalogo.push({ ...sp, nombreReporte: rc.nombre, filas: rc.filas.length, duracion: rc.duracion });
    // el mismo curso puede venir dos veces en el reporte: se unen sin duplicar personas
    const m = vistos.get(key) || new Map(); vistos.set(key, m);
    rc.filas.forEach(f => { const k = (f.e || f.n).toLowerCase(); const prev = m.get(k); if (!prev || (f.p || 0) > (prev.p || 0)) m.set(k, f); });
  }
  for (const [key, m] of vistos) {
    const filas = [...m.values()]; IX.porCurso.set(key, filas);
    filas.forEach(f => { const e = (f.e || '').toLowerCase(); if (!e) return; if (!IX.porCorreo.has(e)) IX.porCorreo.set(e, []); IX.porCorreo.get(e).push({ curso: key, ...f }); });
  }
}
// totales del reporte calculados igual que Horas: un curso que viene dos veces cuenta una sola vez por persona
export function resumenReporte(rep = S.reporte) {
  const m = new Map();
  for (const c of rep?.cursos || []) { const k = c.id || norm(c.nombre); if (!m.has(k)) m.set(k, new Map()); const x = m.get(k); (c.filas || []).forEach(f => { const e = (f.e || f.n).toLowerCase(); if (!x.has(e)) x.set(e, f); }); }
  let ins = 0, ter = 0, pro = 0; const personas = new Set();
  for (const x of m.values()) for (const [e, f] of x) { ins++; personas.add(e); const s = estadoFila(f); if (s === 'T') ter++; else if (s === 'P') pro++; }
  const bruto = (rep?.cursos || []).reduce((a, c) => a + (c.filas || []).length, 0);
  return { cursos: m.size, ins, ter, pro, personas: personas.size, repetidas: bruto - ins };
}
// cómo se reparten las inscripciones del reporte: cursos del catálogo + cursos que no están en él
export function conciliacion() {
  const RT = resumenReporte(), cat = S.cursos.map(c => resumenCurso(c).inscritos).filter(Boolean);
  const insCat = cat.reduce((a, n) => a + n, 0);
  return { ...RT, insCat, cursosCat: cat.length, insFuera: Math.max(0, RT.ins - insCat), cursosFuera: IX.sinCatalogo.length };
}
export const textoConciliacion = (k = conciliacion()) => k.insFuera
  ? `${k.ins.toLocaleString('es-MX')} inscripciones en ${k.cursos} cursos del reporte = ${k.insCat.toLocaleString('es-MX')} en ${k.cursosCat} cursos del catálogo + ${k.insFuera.toLocaleString('es-MX')} en ${k.cursosFuera} ${k.cursosFuera === 1 ? 'curso que no está' : 'cursos que no están'} en él`
  : `${k.ins.toLocaleString('es-MX')} inscripciones en ${k.cursos} cursos del reporte, todos en el catálogo`;
export const estadoFila = f => (f.r === 'completed' || f.p >= 0.999) ? 'T' : (f.r === 'in_progress' || f.p > 0) ? 'P' : 'S';
export const EST = { T: 'Terminado', P: 'En progreso', S: 'Sin iniciar' };
// etapa del flujo: el valor guardado sigue siendo 'Borrador'; en pantalla se llama "En desarrollo" para no confundirla con el estado Borrador de Coursebox
export const flujoNombre = f => !f || f === 'Borrador' ? 'En desarrollo' : f;
export const accionLegible = a => String(a || '').replace(/^Horas: (.+?) → (.+?)( \(deshecho\))?$/, (m, x, y, d) => `Duración: ${x === '—' ? 'sin dato' : x + ' h'} → ${y === '—' ? 'sin dato' : y + ' h'}${d ? ' (deshecho)' : ''}`);
export function resumenCurso(c) {
  const f = IX.porCurso.get(c.id) || []; const t = f.filter(x => estadoFila(x) === 'T').length, p = f.filter(x => estadoFila(x) === 'P').length;
  return { inscritos: f.length, terminados: t, progreso: p, sin: f.length - t - p, filas: f };
}

// parser del reporte all-courses: mismo formato que guarda Horas (id, módulos, exámenes y filas), para publicarlo desde el portal
function pct(x) { x = String(x || '').replace('%', '').replace(/ /g, '').trim(); const n = parseFloat(x.replace(',', '.')); return isNaN(n) ? null : n / 100; }
function insISO(s) { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec((s || '').trim()); if (!m) return ''; const p = n => String(n).padStart(2, '0'); return `${m[3]}-${p(m[2])}-${p(m[1])}T${p(m[4] || 0)}:${m[5] || '00'}`; }
// el id de cada curso se calcula igual que en Horas para que las duraciones capturadas allá se conserven
function hid(s) { s = s.trim().toLowerCase(); let a = 2166136261, b = 5381; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a ^= c; a = Math.imul(a, 16777619); b = Math.imul(b, 33) ^ c; } return 'c' + (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36); }
function parseCursoRep(rows) {
  const meta = {}; let hi = -1;
  for (let i = 0; i < rows.length; i++) { const k = (rows[i][0] || '').trim().toLowerCase(), c = rows[i].map(x => x.trim());
    if (c.includes('Enrolled by Channels') || (c.includes('Result') && (c.includes('Completion') || c.includes('Grade')))) { hi = i; break; }
    meta[k] = (rows[i][1] || '').trim(); }
  const nombre = meta['learning name']; if (!nombre) throw new Error('Un bloque del reporte no trae el nombre del curso.');
  if (hi < 0) throw new Error(`No se encontró el encabezado de columnas del curso “${nombre}”.`);
  const h = rows[hi].map(c => c.trim()), ix = (n, d) => { const j = h.indexOf(n); return j < 0 ? d : j; };
  const iCh = ix('Enrolled by Channels', 4), iE = ix('Enrolled at', 6), iR = ix('Result', 7), iC = h.indexOf('Completion'), iG = h.indexOf('Grade'), iFin = h.indexOf('Course completion date');
  const qStart = []; h.forEach((x, j) => { if (/^Quiz \d+\s*:/i.test(x)) qStart.push(j); });
  const first = Math.max(iC, iG, iR) + 1, modEnd = qStart.length ? qStart[0] : (iFin > 0 ? iFin : h.length);
  const modIdx = []; for (let j = first; j < modEnd; j++) if (h[j]) modIdx.push(j);
  const quizzes = qStart.map((s, k) => { const end = k + 1 < qStart.length ? qStart[k + 1] : (iFin > 0 ? iFin : h.length), f = n => { for (let j = s + 1; j < end; j++) if (h[j] === n) return j; return -1; };
    const ans = []; let iRes = -1; for (let j = s + 1; j < end; j++) { if (/^Answer \d+/i.test(h[j])) ans.push(j); if (h[j] === 'Result') iRes = j; }
    return { titulo: h[s].replace(/^Quiz (\d+)\s*:\s*/i, 'Examen $1: '), s, t: f('Attempts'), res: iRes, ans }; });
  const cm = v => /^complete/i.test((v || '').trim()) ? 'C' : /^incomplete/i.test((v || '').trim()) ? 'I' : '-';
  const ca = v => { v = (v || '').trim().toLowerCase(); return !v ? '-' : v === 'correct' ? 'C' : 'I'; };
  const filas = [], vistos = new Set();
  for (let i = hi + 1; i < rows.length; i++) { const r = rows[i], n = (r[1] || '').trim(), e = (r[3] || '').trim(); if (!n) continue;
    const key = (e || n).toLowerCase(); if (vistos.has(key)) continue; vistos.add(key);
    const res = (r[iR] || '').trim(), m = modIdx.map(j => cm(r[j])).join('');
    let p = iC >= 0 ? pct(r[iC]) : null;
    if (p == null) { const tot = m.replace(/-/g, '').length; p = tot ? (m.split('C').length - 1) / tot : 0; } // cursos calificados por "Grade": avance por módulos
    if (res === 'completed') p = 1;
    const x = { n, e, r: res, p: Math.max(0, Math.min(1, p)), i: insISO(r[iE]) };
    const ch = (r[iCh] || '').trim(); if (ch) x.ch = ch;
    if (iG >= 0) { const g = pct(r[iG]); if (g != null) x.g = g; }
    if (modIdx.length) x.m = m;
    if (iFin >= 0) { const d = insISO(r[iFin]); if (d) x.fin = d; }
    if (quizzes.length) x.z = quizzes.map(q => { const t = parseInt(r[q.t], 10), v = (r[q.res] || '').trim().toLowerCase();
      return [t > 0 ? pct(r[q.s]) : null, isNaN(t) ? 0 : t, /^no/.test(v) ? 0 : /^s[ií]/.test(v) ? 1 : null, q.ans.map(j => ca(r[j])).join('')]; });
    filas.push(x); }
  return { id: hid(nombre), nombre, metodo: meta['grading method'] || '', minimo: meta['pass grade'] || '', creador: meta['creator'] || '',
    modulos: modIdx.map(j => h[j]), quizzes: quizzes.map(q => ({ titulo: q.titulo, preguntas: q.ans.length })), filas };
}
export function parseReporte(text) {
  const rows = parseCSV(text), starts = [];
  rows.forEach((r, i) => { if (/^learning name$/i.test((r[0] || '').trim())) starts.push(i); });
  if (!starts.length) throw new Error('No parece un reporte de Coursebox: no se encontró ninguna fila “Learning Name”.');
  return { generado: new Date().toISOString(), cursos: starts.map((s, k) => parseCursoRep(rows.slice(s, k + 1 < starts.length ? starts[k + 1] : rows.length))) };
}

// prepara el reporte para publicarlo como lo hace Horas › Subir reporte:
// la duración sale del catálogo del portal (si el curso no está en él, se conserva la del reporte anterior); conserva los cursos que ya no vienen en el archivo
export function prepararReporte(text, archivo) {
  const nuevo = parseReporte(text), prev = new Map((S.reporte?.cursos || []).map(c => [c.id, c]));
  const porCod = new Map(S.cursos.filter(c => c.codigo).map(c => [c.codigo.toUpperCase(), c])), porNom = new Map(S.cursos.map(c => [norm(c.nombre), c]));
  const delCatalogo = n => { const sp = splitCodigo(n); const c = (sp.codigo && !/-X+$/.test(sp.codigo) && porCod.get(sp.codigo.toUpperCase())) || porNom.get(norm(sp.nombre)) || porNom.get(norm(n)); return c?.duracion ?? ''; };
  const cursos = nuevo.cursos.map(c => { const ex = prev.get(c.id); const dc = delCatalogo(c.nombre), d = dc !== '' && dc != null ? dc : ex && ex.duracion !== '' && ex.duracion != null ? ex.duracion : ''; return { ...c, duracion: d === '' || d == null ? '' : +d, nuevo: !ex }; });
  const ids = new Set(cursos.map(c => c.id)), quedan = (S.reporte?.cursos || []).filter(c => !ids.has(c.id));
  const m = /(\d{4}-\d{2}-\d{2})/.exec(archivo || '');
  const datos = { generado: nuevo.generado, fecha: m ? m[1] : nuevo.generado.slice(0, 10), reporte: archivo || 'reporte de Coursebox', cursos: [...cursos.map(({ nuevo: _n, ...c }) => c), ...quedan] };
  const rr = resumenReporte({ cursos });
  return { datos, resumen: { cursos: rr.cursos, nuevos: new Set(cursos.filter(c => c.nuevo).map(c => c.id)).size, sinDuracion: [...new Set(cursos.filter(c => c.duracion === '').map(c => c.nombre))], inscripciones: rr.ins, repetidas: rr.repetidas, conservados: quedan.length } };
}
// publica el reporte para todo el portal (misma tabla que Horas › Subir reporte › Publicar)
export async function publicarReporte(datos) {
  if (DEMO) { await store.setReporteDemo(datos); }
  else {
    const { error } = await sb.from('reporte').upsert({ id: 1, datos, generado: datos.generado, actualizado: new Date().toISOString(), actualizado_por: S.me.email });
    if (error) throw error;
  }
  S.reporte = datos; indexar();
}

// ---------- personas ----------
export function personaDesdeFila(o) {
  const email = String(o.email || '').trim().toLowerCase();
  return { id: email, email, nombre: cleanNombre(o.nombre), apellidos: cleanNombre(o.apellidos), empresa: o.empresa || '', puesto: o.puesto || '', grupo: o.grupo || '', area: o.area || '', tia: o.tia || '', origen: o.origen || '', alta: o.alta || '' };
}
export const nombreCompleto = p => `${p.nombre || ''} ${p.apellidos || ''}`.trim();
export const esASUR = p => /@asur\.com\.mx$/i.test(p.email || '');

// ---------- configuración general (con valores por defecto) ----------
export const GENERAL_DEF = { gerencia: 'Gerencia de Operaciones Lado Aire', aeropuerto: 'Aeropuerto Internacional de Cancún', urlCoursebox: 'https://capacitacionasur.coursebox.ai', grupoASUR: 'ASUR' };
export const general = () => ({ ...GENERAL_DEF, ...(S.config.general || {}) });

// ---------- grupos de personas (listas guardadas en gc_correos con id "grupo:…") ----------
export const puedeGrupos = () => ['admin', 'gerente'].includes(S.me?.rol);
export const gruposP = () => S.correos.filter(c => String(c.id).startsWith('grupo:')).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
export async function guardarGrupo(g) { await store.save('gc_correos', g); S.correos = [...S.correos.filter(x => x.id !== g.id), g]; }
export async function borrarGrupo(id) { await store.del('gc_correos', id); S.correos = S.correos.filter(x => x.id !== id); }

// ---------- canales de Coursebox (los grupos de la plataforma) ----------
// Llegan en la foto diaria (gc_cb_foto, solo Administrador) y se refrescan al consultar o cambiar desde el portal.
export const canalesCB = () => (S.fotoCB?.datos?.canales || []);
export const canalesP = () => canalesCB().map(c => ({ id: 'cb:' + c.id, cbId: c.id, cb: true, nombre: c.nombre, descripcion: c.descripcion, miembros: c.miembros.map(m => m.email).filter(Boolean), total: c.total }));
// todos los grupos que se pueden usar para filtrar y enviar correos: canales de Coursebox y grupos del portal
export const gruposTodos = () => [...(esAdmin() ? canalesP() : []), ...gruposP()];
function ponerCanales(canales, consultado) {
  if (!Array.isArray(canales)) return;
  S.fotoCB = { ...(S.fotoCB || {}), datos: { ...(S.fotoCB?.datos || {}), canales, canalesConsultado: consultado || new Date().toISOString(), canalesError: null } };
}
async function invocarCB(body, porDefecto) {
  const { data, error } = await sb.functions.invoke('coursebox-lectura', { body });
  if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch { /* sin cuerpo */ } throw new Error(m); }
  if (!data?.ok) throw new Error(data?.error || porDefecto);
  return data;
}
// lee los canales y sus miembros ahora mismo
export async function cbCanales() {
  const d = await invocarCB({ accion: 'canales' }, 'Coursebox no devolvió los canales.');
  ponerCanales(d.canales, d.consultado); return d.canales;
}
// agrega o quita personas de un canal (máx. 200 por llamada): paso "previa" solo lee; "enviar" hace el cambio
export async function cbCanal(paso, canal, agregar = [], quitar = []) {
  const d = await invocarCB({ accion: 'canal', paso, canal, agregar, quitar }, 'Coursebox no respondió.');
  if (d.actualizado) { // la función devuelve solo el canal que cambió
    const o = S.fotoCB?.datos || {};
    S.fotoCB = { ...(S.fotoCB || {}), datos: { ...o, canales: [...(o.canales || []).filter(c => c.id !== d.actualizado.id), d.actualizado].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) } };
  } else if (d.canales) ponerCanales(d.canales);
  return d.resultados;
}
// inscribir o dar de baja personas de un curso de Coursebox (máx. 80 por llamada): "previa" solo lee; "enviar" hace el cambio
export async function cbInscripcion(paso, curso, inscribir = [], baja = []) {
  return (await invocarCB({ accion: 'inscripcion', paso, curso, inscribir, baja }, 'Coursebox no respondió.')).resultados;
}
// cambia nombre, descripción, duración u objetivos de un curso en Coursebox
export async function cbCursoEditar(curso, cambios) {
  const { data, error } = await sb.functions.invoke('coursebox-lectura', { body: { accion: 'cursoEditar', curso, cambios } });
  if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch { /* sin cuerpo */ } throw new Error(m); }
  if (!data?.pasos) throw new Error(data?.error || 'Coursebox no respondió.');
  return data;
}
