// Fichas técnicas: lee el PDF que exporta Coursebox, completa con valores típicos y descarga el Word oficial
import { $, $$, esc, fN, fP, pl, fDate, toast, table, opts, badge, areaNombre, areaDeCodigo, splitCodigo, dropHTML, dropZone, download, norm, hoy, col, confirmar } from './util.js';
import { S, store, enAlcance, puedeEditarCurso, esAdmin, cursoId, nuevoCurso, indexar, general, cbCatalogo, cbCurso, planeado } from './datos.js';
import { rerender } from './m-inicio.js';
import { flujoBadge, cruzar } from './m-cursos.js';
import { guiaHTML } from './guias.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
export const DEFAULTS = { modalidad: 'Virtual', estrategia: 'E-Learning', material: 'LMS', evaluacion: 'Cuestionario en línea', criterios: 'Mínimo 80% de aciertos', recursos: 'Plataforma Virtual', registro: 'Listas de inscripción y constancias emitidas' };
export const EXCLUIR_DEF = ['quiz', 'cuestionario', 'actividad', 'examen', 'evaluación'];
const defaults = () => ({ ...DEFAULTS, ...(S.config.fichaDefaults || {}) });
export const AREA_RESP = { OPS: 'Gerencia de Operaciones Lado Aire', SEC: 'Gerencia de Seguridad', SEI: 'CREI', RH: 'Recursos Humanos', GEN: 'Grupo ASUR' };
export const responsableDef = a => (a === 'OPS' ? general().gerencia : AREA_RESP[a]) || areaNombre(a);
const areaResp = a => (S.config.areas || []).find(x => x.codigo === a)?.responsable || responsableDef(a);
// [campo, etiqueta, clases, opciones]
const GENERAL = [['nombre', 'Nombre del curso', 'full'], ['codigo', 'Código interno'], ['revision', 'Revisión'], ['areaResp', 'Área responsable', 'full'], ['duracion', 'Duración total'], ['modalidad', 'Modalidad', '', ['Virtual', 'Presencial', 'Mixto']], ['perfil', 'Perfil de participantes', 'full ta']];
const METODO = [['estrategia', 'Estrategia didáctica', '', ['E-Learning', 'Expositiva', 'Práctica', 'Mixta']], ['material', 'Material de apoyo'], ['evaluacion', 'Tipo de evaluación', '', ['Cuestionario en línea', 'Examen práctico', 'Sin evaluación']], ['criterios', 'Criterios de aprobación'], ['recursos', 'Recursos y herramientas'], ['registro', 'Registro y control', 'full']];
const REQ = ['nombre', 'codigo', 'revision', 'areaResp', 'duracion', 'modalidad', 'perfil', 'estrategia', 'material', 'evaluacion', 'criterios', 'recursos', 'registro', 'objetivo'];
// qué falta para que la ficha esté completa
export function faltantes(f) {
  const L = Object.fromEntries([...GENERAL, ...METODO, ['objetivo', 'Objetivo general']].map(([k, l]) => [k, l]));
  const out = REQ.filter(k => !String(f[k] || '').trim()).map(k => L[k]);
  if (!(f.objetivos || []).length) out.push('Objetivos particulares'); if (!(f.temario || []).length) out.push('Temario');
  return out;
}
const completo = f => 1 - faltantes(f).length / (REQ.length + 2);
// numeración como en el formato oficial: I. / I.1. / I.1.1.
const ROM = n => { const v = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; let r = ''; for (const [a, s] of v) while (n >= a) { r += s; n -= a; } return r; };
function numerar(tem) { const c = [0, 0, 0, 0]; return tem.map(t => { c[t.l]++; for (let i = t.l + 1; i < 4; i++) c[i] = 0; return (ROM(c[0] || 1) + '.' + c.slice(1, t.l + 1).map(x => x + '.').join('')); }); }

const FF = { q: '' };
export default function fichas(el) {
  const m = /#fichas\/(.+)/.exec(location.hash);
  if (m) return editor(el, decodeURIComponent(m[1]));
  // los cursos planeados (aún no en Coursebox) no cuentan como pendientes de ficha; si ya tienen una, sí se listan
  const cs = S.cursos.filter(c => enAlcance(c.area) && (!planeado(c) || S.fichas.some(f => f.id === c.id)));
  const puede = esAdmin() || ['gerente', 'experto'].includes(S.me.rol);
  const conF = cs.filter(c => S.fichas.some(f => f.id === c.id)), comp = conF.filter(c => !faltantes(S.fichas.find(f => f.id === c.id)).length);
  const sinF = cs.filter(c => !S.fichas.some(f => f.id === c.id) && puedeEditarCurso(c)), DES = desactualizadas(), nRev = conF.filter(c => S.fichas.find(f => f.id === c.id).porRevisar).length;
  el.innerHTML = `<div class="page-title"><div><h2>Fichas técnicas</h2><p class="lead">${esAdmin() ? 'Lo más rápido: <b>Crear fichas desde Coursebox</b> llena objetivos y temario sin archivos. También puedes subir ' : 'Sube '}el PDF que exporta Coursebox (el portal toma nombre, código, objetivos y temario y propone el resto) o una ficha ya hecha en Word (.docx) con el formato oficial.</p></div>
    <div class="actions" style="margin:0">${esAdmin() && sinF.length ? `<button class="btn" id="cbLote">Crear ${pl(sinF.length, 'ficha', 'fichas')} desde Coursebox</button>` : ''}${conF.length ? '<button class="btn secondary" id="zip">Descargar todas (.zip)</button>' : ''}</div></div>
    <div id="cbProg" role="status" aria-live="polite"></div>
    ${nRev || DES.size ? `<p class="msg warn">${[nRev && `<a href="#fichas?f=rev">${pl(nRev, 'ficha creada', 'fichas creadas')} desde Coursebox ${nRev === 1 ? 'está' : 'están'} por revisar</a>`, DES.size && `<a href="#fichas?f=des">${pl(DES.size, 'curso cambió', 'cursos cambiaron')} en Coursebox después de hacer su ficha</a>`].filter(Boolean).join(' · ')}.</p>` : ''}
    <div class="tiles">
      <div class="tile"><span class="v">${fN(conF.length)}<small> / ${fN(cs.length)}</small></span><span class="k">Cursos con ficha</span><span class="s">${cs.length ? fP(conF.length / cs.length) : '—'} del catálogo</span></div>
      <div class="tile ${conF.length - comp.length ? 'warn' : ''}"><span class="v">${fN(comp.length)}</span><span class="k">Fichas completas</span><span class="s">${conF.length - comp.length ? fN(conF.length - comp.length) + ' con campos por llenar' : 'Sin campos vacíos'}</span></div>
      <div class="tile ${cs.length - conF.length ? 'warn' : ''}"><span class="v">${fN(cs.length - conF.length)}</span><span class="k">Pendientes</span><span class="s">${fN(cs.filter(c => c.estado !== 'Borrador' && !S.fichas.some(f => f.id === c.id)).length)} ya activos en Coursebox (Público o Restringido)</span></div>
    </div>
    ${puede ? `<div>${dropHTML('Subir PDF de Coursebox o fichas en Word', 'Arrastra uno o varios archivos .pdf o .docx. Cada uno se asocia a su curso por código o nombre; si no existe, se registra en desarrollo. Las fichas en Word se guardan directo.', '.pdf,.docx', true)}${guiaHTML('fichas')}</div>` : ''}
    ${ultimo ? resumenImport() : ''}${ultimoCB ? resumenCB() : ''}
    <div class="toolbar"><label class="fld grow"><span class="label">Buscar</span><input type="search" id="q" placeholder="Código o nombre" value="${esc(FF.q)}"></label>
      <label class="fld"><span class="label">Mostrar</span><select id="fs">${opts([['', 'Todos'], ['no', 'Sin ficha'], ['mat', 'Fuera del portal (falta capturarla)'], ['inc', 'Ficha incompleta'], ['si', 'Ficha completa'], ['rev', 'Por revisar (creada desde Coursebox)'], ['des', 'Cambió en Coursebox después de la ficha']], (/[?&]f=(\w+)/.exec(location.hash) || [])[1] || '')}</select></label><button type="button" class="btn ghost s limpiar-f" id="clrF" hidden>Limpiar filtros</button></div>
    <div class="panel-s"><div id="tabla"></div></div>`;
  const draw = () => {
    FF.q = $('#q').value; const q = norm(FF.q), f = $('#fs').value; $('#clrF').hidden = !(FF.q || f);
    const rows = cs.map(c => { const fi = S.fichas.find(x => x.id === c.id); return { c, f: fi, p: fi ? completo(fi) : -1 }; })
      .filter(x => (!q || norm(x.c.codigo + ' ' + x.c.nombre).includes(q)) && (!f || (f === 'no' ? !x.f && !x.c.fichaMatriz : f === 'mat' ? !x.f && x.c.fichaMatriz : f === 'si' ? x.p === 1 : f === 'rev' ? x.f?.porRevisar : f === 'des' ? DES.has(x.c.id) : x.f && x.p < 1)));
    table($('#tabla'), rows, [
      { k: 'c', l: 'Curso', v: x => x.c.codigo + ' ' + x.c.nombre, html: x => `<span class="code">${esc(x.c.codigo)}</span><a class="cname-btn" href="#fichas/${encodeURIComponent(x.c.id)}">${esc(x.c.nombre)}</a>` },
      { k: 'a', l: 'Área del curso', v: x => x.c.area, html: x => esc(x.c.area) },
      { k: 'flujo', l: 'Aprobación', v: x => x.c.flujo, html: x => flujoBadge(x.c.flujo) },
      { k: 'p', l: 'Ficha', v: x => x.p, html: x => !x.f ? (x.c.fichaMatriz ? `<span class="badge warn" data-tip="La matriz anterior indicaba que este curso tiene ficha técnica, pero aún no se captura en el portal" tabindex="0" aria-label="Ficha fuera del portal: la matriz anterior indicaba que tiene ficha, pero aún no se captura en el portal">Fuera del portal</span>` : badge('Pendiente', 'warn')) : x.p === 1 ? badge('Completa', 'ok') : `<span class="minibar" data-tip="${esc(esc('Falta: ' + faltantes(x.f).join(', ')))}" tabindex="0" role="img" aria-label="${esc(`Ficha al ${fP(x.p)}. Falta: ${faltantes(x.f).join(', ')}`)}"><span style="width:${(x.p * 100).toFixed(0)}%"></span></span><small>${fP(x.p)}</small>` },
      { k: 'rev', l: 'Por revisar', v: x => x.f?.porRevisar ? 0 : DES.has(x.c.id) ? 1 : 2, html: x => [x.f?.porRevisar && badge('Por revisar', 'info'), DES.has(x.c.id) && `<span class="badge warn" data-tip="${esc(esc('Cambió en Coursebox el ' + fDate(DES.get(x.c.id))))}" tabindex="0">Cambió en Coursebox</span>`].filter(Boolean).join(' ') },
      { k: 'upd', l: 'Actualizada', v: x => x.f?._upd || x.f?.fecha || '', html: x => x.f ? fDate(x.f._upd || x.f.fecha) : '' },
      { k: 'd', l: '', html: x => x.f ? `<button class="btn secondary s" data-doc="${esc(x.c.id)}">Word</button>` : puede && puedeEditarCurso(x.c) ? `<a class="btn ghost s" href="#fichas/${encodeURIComponent(x.c.id)}">Crear</a>` : '' },
    ], { sort: 'p', onClick: e => { const b = e.target.closest('[data-doc]'); if (b) generarDocx(S.fichas.find(x => x.id === b.dataset.doc)); } });
  };
  draw(); $('#q').oninput = draw; $('#fs').onchange = draw;
  $('#clrF').onclick = () => { $('#q').value = ''; $('#fs').value = ''; if (/[?&]f=/.test(location.hash)) history.replaceState(null, '', '#fichas'); draw(); };
  const dz = el.querySelector('.drop'); if (dz) dropZone(dz, '.pdf,.docx', subirVarios);
  const ci = $('#imp-x'); if (ci) ci.onclick = () => { ultimo = null; rerender(); };
  const cx = $('#cbres-x'); if (cx) cx.onclick = () => { ultimoCB = null; rerender(); };
  const z = $('#zip'); if (z) z.onclick = () => zipTodas(conF.map(c => S.fichas.find(f => f.id === c.id)));
  const lt = $('#cbLote'); if (lt) lt.onclick = () => crearDesdeCoursebox(sinF, lt);
}

// ---------- fichas en lote desde Coursebox: quedan "Por revisar" hasta que alguien las abra y guarde ----------
let ultimoCB = null;
async function crearDesdeCoursebox(lista, btn) {
  if (!await confirmar(`Se crearán ${pl(lista.length, 'ficha', 'fichas')} con lo que hay en Coursebox (objetivos y temario) y los valores por defecto. Quedarán marcadas “Por revisar” hasta que el Experto o el Gerente las abra y las guarde. Nada cambia en Coursebox. ¿Continuar?`, 'Crear fichas')) return;
  btn.disabled = true; const prog = $('#cbProg'), res = [];
  if (!catCB && S.fotoCB?.datos?.ok) catCB = S.fotoCB.datos; // la foto de la mañana evita volver a leer el catálogo
  for (const [i, c] of lista.entries()) {
    prog.innerHTML = `<p class="msg">Creando fichas desde Coursebox: ${fN(i + 1)} de ${fN(lista.length)} · <b>${esc(c.codigo || c.nombre)}</b></p>`;
    try {
      const x = await extraerCoursebox(c), b = base(c);
      const o = { ...b, nombre: x.nombre || b.nombre, codigo: x.codigo || b.codigo, revision: x.revision || b.revision, objetivo: x.objetivo || x.descripcion || '',
        objetivos: x.objetivos, temario: x.temario, id: c.id, area: c.area, fuente: 'Coursebox', fecha: hoy(), porRevisar: true, cbId: x.cbId, cbVersion: x.actualizado || null };
      if (S.fichas.some(f => f.id === c.id)) throw new Error('ya tenía ficha; no se reemplazó.');
      await store.save('gc_fichas', o); S.fichas.push(o);
      res.push({ ok: true, id: c.id, codigo: o.codigo, nombre: o.nombre, nObj: o.objetivos.length, nTem: o.temario.length, falta: faltantes(o), avisos: x.avisos });
    } catch (e) { console.error(e); res.push({ ok: false, codigo: c.codigo, nombre: c.nombre, error: e.message }); }
  }
  ultimoCB = res; indexar(); rerender();
  const ok = res.filter(r => r.ok).length; toast(`${pl(ok, 'ficha creada', 'fichas creadas')} desde Coursebox${ok < res.length ? ` · ${fN(res.length - ok)} sin crear` : ''}.`, ok < res.length);
}
function resumenCB() {
  const u = ultimoCB, ok = u.filter(r => r.ok);
  return `<div class="msg ${u.some(r => !r.ok) ? 'warn' : 'ok'} imp-res"><div class="row-b"><b>${pl(ok.length, 'ficha creada', 'fichas creadas')} desde Coursebox · por revisar</b><button class="linkbtn" id="cbres-x">Ocultar</button></div>
    <ul>${u.map(r => `<li><span class="code">${esc(r.codigo)}</span> ${r.ok ? `<a href="#fichas/${encodeURIComponent(r.id)}">${esc(r.nombre)}</a> · ${pl(r.nObj, 'objetivo', 'objetivos')}, ${pl(r.nTem, 'tema', 'temas')}${r.falta.length ? ' · falta: ' + esc(r.falta.join(', ')) : ''}${r.avisos?.length ? ` · <span data-tip="${esc(esc(r.avisos.join(' ')))}" tabindex="0" class="warn-t">${pl(r.avisos.length, 'aviso', 'avisos')}</span>` : ''}` : `${esc(r.nombre)}: ${esc(r.error)}`}</li>`).join('')}</ul></div>`;
}
// fichas cuyo curso cambió en Coursebox después de hacerlas o revisarlas (según la foto de la mañana): id del curso → fecha del cambio
export function desactualizadas() {
  const out = new Map(); if (!S.fotoCB?.datos?.ok) return out;
  for (const { c, x } of cruzar(S.fotoCB.datos).pares) {
    const f = S.fichas.find(y => y.id === c.id); if (!f || !x.actualizado) continue;
    const ref = f.cbVersion || f._upd || f.fecha; if (ref && new Date(x.actualizado) > new Date(ref)) out.set(c.id, x.actualizado);
  }
  return out;
}
const versionCB = c => S.fotoCB?.datos?.ok ? cruzar(S.fotoCB.datos).pares.find(p => p.c.id === c.id)?.x.actualizado || null : null;

// curso del catálogo para lo leído; si no existe se registra en borrador
async function cursoPara(x, origen) {
  const c = buscarCurso(x); if (c) return { c, nuevo: false };
  const nc = nuevoCurso({ id: cursoId(x.codigo, x.nombre), codigo: x.codigo, nombre: x.nombre, area: areaDeCodigo(x.codigo) || (S.me.areas || [])[0] || '' });
  if (!esAdmin() && !(S.me.areas || []).includes(nc.area)) throw new Error(`“${x.nombre}” no está en el catálogo y no es de tus áreas.`);
  nc.historial = [{ fecha: new Date().toISOString(), por: S.me.email, nombre: S.me.nombre || '', accion: 'Registrado desde ' + origen }];
  await store.save('gc_cursos', nc); S.cursos.push(nc); return { c: nc, nuevo: true };
}
let ultimo = null; // resultado de la última carga de fichas en Word
function resumenImport() {
  const u = ultimo, ok = u.filter(r => r.ok);
  return `<div class="msg ${u.some(r => !r.ok) ? 'warn' : 'ok'} imp-res"><div class="row-b"><b>${fN(ok.length)} ${ok.length === 1 ? 'ficha cargada' : 'fichas cargadas'} desde Word</b><button class="linkbtn" id="imp-x">Ocultar</button></div>
    <ul>${u.map(r => `<li>${r.ok ? `<span class="code">${esc(r.codigo)}</span> <a href="#fichas/${encodeURIComponent(r.id)}">${esc(r.nombre)}</a> · ${fN(r.nObj)} objetivos, ${fN(r.nTem)} temas${r.nuevo ? ' · <b>curso nuevo en borrador</b>' : ''}${r.reemplazo ? ' · reemplazó la ficha anterior' : ''}${r.falta.length ? ' · falta: ' + esc(r.falta.join(', ')) : ''}${r.dur ? ` · <span data-tip="${esc(esc(r.dur))}" tabindex="0" class="warn-t">duración distinta al catálogo</span>` : ''}` : `<b>${esc(r.archivo)}</b>: ${esc(r.error)}`}</li>`).join('')}</ul></div>`;
}
async function subirVarios(files) {
  const docs = files.filter(f => /\.docx$/i.test(f.name));
  if (docs.length) await subirWord(docs);
  const pdfs = files.filter(f => /\.pdf$/i.test(f.name)); if (!pdfs.length) { if (!docs.length) toast('Elige archivos .pdf o .docx.', true); return; }
  const leidos = [];
  for (const f of pdfs) {
    try {
      toast('Leyendo ' + f.name + '…');
      const x = await extraerPDF(f); const { c, nuevo } = await cursoPara(x, 'el PDF de Coursebox'), id = c.id;
      sessionStorage.setItem('gc-ficha-pdf-' + id, JSON.stringify(x)); leidos.push({ id, x, nuevo, prev: S.fichas.some(z => z.id === id) });
    } catch (e) { console.error(e); toast(f.name + ': ' + e.message, true); }
  }
  indexar();
  if (leidos.length === 1) { location.hash = 'fichas/' + encodeURIComponent(leidos[0].id); return; }
  if (leidos.length) { sessionStorage.setItem('gc-fichas-cola', JSON.stringify(leidos.map(l => l.id))); location.hash = 'fichas/' + encodeURIComponent(leidos[0].id); toast(`${leidos.length} PDF leídos. Revisa y guarda cada ficha; usa “Siguiente” para avanzar.`); }
}
// fichas ya hechas en Word: se leen y se guardan directo
async function subirWord(docs) {
  const leidas = [], res = [];
  for (const f of docs) {
    try { toast('Leyendo ' + f.name + '…'); const x = await extraerDocx(f); if (!x.nombre && !x.codigo) throw new Error('no parece una ficha técnica (no encontré nombre ni código).'); leidas.push(x); }
    catch (e) { console.error(e); res.push({ ok: false, archivo: f.name, error: e.message }); }
  }
  // archivos repetidos (mismo código o nombre): se queda el último
  const unicas = [...new Map(leidas.map(x => [x.codigo || norm(x.nombre), x])).values()];
  const rep = unicas.length < leidas.length ? leidas.length - unicas.length : 0;
  const existen = unicas.filter(x => { const c = buscarCurso(x); return c && S.fichas.some(z => z.id === c.id); });
  if (existen.length && !await confirmar(`${existen.length === 1 ? 'Ya hay ficha' : 'Ya hay fichas'} en el portal para: ${existen.map(x => x.codigo || x.nombre).join(', ')}.\n¿Reemplazar${existen.length === 1 ? "la" : "las"} con ${existen.length === 1 ? "la" : "las"} de Word?`, 'Reemplazar')) {
    existen.forEach(x => res.push({ ok: false, archivo: x.archivo, error: 'ya tenía ficha; no se reemplazó.' }));
    unicas.splice(0, unicas.length, ...unicas.filter(x => !existen.includes(x)));
  }
  for (const x of unicas) {
    try {
      const { c, nuevo } = await cursoPara(x, 'una ficha técnica en Word');
      if (!puedeEditarCurso(c)) throw new Error('no puedes editar ese curso.');
      const prev = S.fichas.find(z => z.id === c.id);
      const { archivo, avisos, ...campos } = x;
      const o = { ...base(c), ...Object.fromEntries(Object.entries(campos).filter(([, v]) => Array.isArray(v) ? v.length : String(v || '').trim())), id: c.id, area: c.area, fuente: archivo, fecha: hoy() };
      await store.save('gc_fichas', o); prev ? S.fichas[S.fichas.indexOf(prev)] = o : S.fichas.push(o);
      const hc = parseFloat(String(o.duracion).replace(',', '.'));
      res.push({ ok: true, id: c.id, codigo: o.codigo, nombre: o.nombre, nObj: o.objetivos.length, nTem: o.temario.length, nuevo, reemplazo: !!prev, falta: faltantes(o),
        dur: c.duracion != null && hc && hc !== +c.duracion ? `La ficha decía ${o.duracion}; se usa la duración del catálogo (${c.duracion} h). Si la correcta es la de la ficha, cámbiala en Cursos.` : '' });
    } catch (e) { console.error(e); res.push({ ok: false, archivo: x.archivo, error: e.message }); }
  }
  if (rep) toast(`${rep} ${rep === 1 ? 'archivo repetido se omitió' : 'archivos repetidos se omitieron'}.`);
  indexar(); ultimo = res; location.hash = 'fichas'; rerender();
}

// ---------- lectura de una ficha en Word (formato oficial) ----------
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const ETQ = { 'nombre del curso': 'nombre', 'codigo interno': 'codigo', 'revision': 'revision', 'area responsable': 'areaResp', 'duracion total': 'duracion', 'modalidad': 'modalidad', 'perfil de participantes': 'perfil',
  'estrategia didactica': 'estrategia', 'material de apoyo': 'material', 'tipo de evaluacion': 'evaluacion', 'criterios de aprobacion': 'criterios', 'recursos y herramientas': 'recursos', 'registro y control': 'registro' };
export async function extraerDocx(file) {
  if (!window.JSZip) throw new Error('No se cargó el componente para leer Word.');
  const zip = await JSZip.loadAsync(await file.arrayBuffer()), dx = zip.file('word/document.xml');
  if (!dx) throw new Error('el archivo no es un Word válido.');
  const doc = new DOMParser().parseFromString(await dx.async('string'), 'application/xml');
  const ps = [...doc.getElementsByTagNameNS(W, 'p')].map(p => {
    let t = ''; for (const n of p.getElementsByTagNameNS(W, '*')) { if (n.localName === 't') t += n.textContent; else if (n.localName === 'tab') t += ' '; else if (n.localName === 'br') t += ' '; }
    const il = p.getElementsByTagNameNS(W, 'ilvl')[0], np = p.getElementsByTagNameNS(W, 'numPr')[0];
    return { t: t.replace(/\s+/g, ' ').trim(), l: np ? +(il?.getAttributeNS(W, 'val') ?? il?.getAttribute('w:val') ?? 0) : null };
  }).filter(p => p.t);
  const x = { archivo: file.name, objetivo: '', objetivos: [], temario: [], avisos: [] };
  let modo = '', campo = '';
  const limpiar = s => s.replace(/^[•●○▪■◦·\-–—*]\s*/, '').trim();
  const NUM = /^((?:\d+|[IVXL]+)(?:\.\d+)*)(?:\.(?=\s|$|\p{Lu})|(?=\s)|(?<=\d)(?=\p{L}))\s*(.+)$/u;
  for (const p of ps) {
    const n = norm(p.t).replace(/:$/, '').trim();
    if (/^instructivo de llenado/.test(n)) break;
    if (['informacion general', 'metodologia', 'objetivos'].includes(n)) { modo = ''; campo = ''; continue; }
    if (n === 'objetivo general') { modo = 'og'; campo = ''; continue; }
    if (n === 'objetivos particulares' || n === 'objetivos especificos') { modo = 'op'; campo = ''; continue; }
    if (n === 'temario' || n === 'contenido tematico') { modo = 'tem'; campo = ''; continue; }
    const k = Object.keys(ETQ).find(e => n === e || n.startsWith(e + ':'));
    if (k && !modo) { campo = ETQ[k]; const resto = p.t.slice(p.t.indexOf(':') + 1).trim(); if (n !== k && resto) { x[campo] = resto; campo = ''; } continue; }
    if (campo) { x[campo] = x[campo] ? x[campo] + ' ' + p.t : p.t; continue; }
    if (modo === 'og') x.objetivo = (x.objetivo + ' ' + p.t).trim();
    else if (modo === 'op') { const t = limpiar(p.t); if (t && !/:$/.test(t)) x.objetivos.push(t.replace(/^\d+[.)]\s*/, '')); }
    else if (modo === 'tem') {
      let l, t = limpiar(p.t); const m = p.l == null && NUM.exec(t);
      if (p.l != null) l = p.l; else if (m) { l = m[1].split('.').filter(Boolean).length - 1; t = m[2]; } else if (x.temario.length && /^[a-záéíóúñ(]/.test(t)) { x.temario[x.temario.length - 1].t += ' ' + t; continue; } else l = x.temario.length ? x.temario[x.temario.length - 1].l : 0;
      if (t) x.temario.push({ l, t: t.trim() });
    }
  }
  // niveles sin huecos: empieza en 0 y cada tema baja a lo más un nivel; máximo 3 niveles
  const min = Math.min(...x.temario.map(t => t.l)); x.temario.forEach((t, i) => { t.l = Math.min(t.l - min, i ? Math.min(2, x.temario[i - 1].l + 1) : 0); });
  if (x.codigo) { const sp = splitCodigo(x.codigo); x.codigo = (sp.codigo || x.codigo).toUpperCase().replace(/\s+/g, ''); }
  if (!x.revision || /^0$/.test(x.revision)) x.revision = 'Original';
  return x;
}

const buscarCurso = x => S.cursos.find(c => x.codigo && !/-X+$/.test(x.codigo) && c.codigo === x.codigo) || S.cursos.find(c => norm(c.nombre) === norm(x.nombre));

// la duración de la ficha siempre es la del catálogo (Cursos), cuando el curso la tiene
const durTexto = c => c?.duracion != null && c.duracion !== '' ? `${String(c.duracion).replace('.', ',')} ${+c.duracion === 1 ? 'hora' : 'horas'}` : '';
const conDurCatalogo = f => { const c = S.cursos.find(x => x.id === f?.id); return durTexto(c) ? { ...f, duracion: durTexto(c) } : f; };
function base(c) {
  const P = S.config.puestos || [], g = new Map();
  (c.puestos || []).forEach(p => { const k = P.find(x => x.puesto === p)?.grupo; if (!g.has(k)) g.set(k, []); g.get(k).push(p); });
  const sug = (c.puestos || []).length ? 'Personal que ocupa los puestos de ' + (c.puestos.length > 10 ? [...g.keys()].filter(Boolean).map(k => 'el área de ' + k).join(', ') : c.puestos.join(', ')) + '.' : '';
  return { id: c.id, area: c.area, nombre: c.nombre, codigo: c.codigo, revision: c.revision || 'Original', areaResp: areaResp(c.area), duracion: durTexto(c), perfil: sug, ...defaults(), objetivo: '', objetivos: [], temario: [] };
}

function editor(el, id) {
  const c = S.cursos.find(x => x.id === id); if (!c) { el.innerHTML = '<p class="msg bad">No encontré ese curso. <a href="#fichas">Volver</a></p>'; return; }
  const prev = S.fichas.find(x => x.id === id); let pdf = null;
  try { pdf = JSON.parse(sessionStorage.getItem('gc-ficha-pdf-' + id) || 'null'); } catch { }
  let cola = []; try { cola = JSON.parse(sessionStorage.getItem('gc-fichas-cola') || '[]'); } catch { }
  const sig = cola[cola.indexOf(id) + 1];
  const f = { ...base(c), ...(prev || {}) };
  const cambioCB = desactualizadas().get(id);
  if (pdf) { // lo del PDF manda en nombre, código, revisión, objetivos y temario
    if (pdf.archivo === 'Coursebox') Object.assign(f, { cbId: pdf.cbId, cbVersion: pdf.actualizado || null });
    Object.assign(f, { nombre: pdf.nombre || f.nombre, codigo: pdf.codigo || f.codigo, revision: prev?.revision || pdf.revision || f.revision, objetivo: pdf.objetivo || f.objetivo || pdf.descripcion, objetivos: pdf.objetivos.length ? pdf.objetivos : f.objetivos, temario: pdf.temario.length ? pdf.temario : f.temario, fuente: pdf.archivo });
  }
  if (durTexto(c)) f.duracion = durTexto(c);
  const edit = puedeEditarCurso(c), dis = edit ? '' : 'disabled';
  let objs = [...(f.objetivos || [])], tem = (f.temario || []).map(t => ({ ...t })), sucio = !!pdf;
  const campo = ([k, l, cls = '', list]) => k === 'duracion' && durTexto(c) ? `<label class="fld"><span class="label">${l}</span><input data-k="duracion" value="${esc(f.duracion)}" readonly><span class="hint">Sale de la duración del curso en <a href="#cursos/${encodeURIComponent(c.id)}">Cursos</a>.</span></label>` : `<label class="fld ${cls.includes('full') ? 'full' : ''}"><span class="label">${l}</span>${cls.includes('ta') ? `<textarea data-k="${k}" ${dis}>${esc(f[k])}</textarea>` : `<input data-k="${k}" value="${esc(f[k])}" ${list ? `list="dl-${k}"` : ''} ${dis}>${list ? `<datalist id="dl-${k}">${list.map(o => `<option value="${o}">`).join('')}</datalist>` : ''}`}</label>`;
  el.innerHTML = `<div class="page-title"><div><p><a href="#fichas">← Fichas técnicas</a>${cola.length > 1 ? ` · ${cola.indexOf(id) + 1} de ${cola.length} PDF leídos` : ''}</p><h2>${esc(c.nombre)}</h2><p class="lead"><span class="code" style="display:inline">${esc(c.codigo)}</span> · ${flujoBadge(c.flujo)} · <span id="estado-f">${prev ? 'guardada el ' + fDate(prev._upd || prev.fecha) : 'sin guardar'}</span></p></div>
    <div class="actions" style="margin:0">${edit ? '<button class="btn" id="save">Guardar ficha</button>' : ''}<button class="btn secondary" id="doc">Descargar Word</button>${sig ? `<a class="btn ghost" href="#fichas/${encodeURIComponent(sig)}" id="sig">Siguiente PDF →</a>` : ''}</div></div>
    ${pdf ? `<p class="msg ok">Datos tomados de <b>${esc(pdf.archivo)}</b>: ${fN(pdf.objetivos.length)} objetivos particulares y ${fN(pdf.temario.length)} temas${pdf.quitados ? ` (se omitieron ${pdf.quitados} cuestionarios o actividades)` : ''}. Revisa y guarda.${pdf.avisos.length ? '<br>' + pdf.avisos.map(esc).join('<br>') : ''}</p>` : ''}
    ${prev?.porRevisar && !pdf ? `<p class="msg">Ficha creada automáticamente desde Coursebox el ${fDate(prev.fecha)}. Revísala y dale <b>Guardar ficha</b> para marcarla como revisada.</p>` : ''}
    ${cambioCB && !pdf ? `<p class="msg warn">Este curso cambió en Coursebox el ${fDate(cambioCB)}, después de esta ficha. ${esAdmin() ? 'Usa <b>Llenar desde Coursebox</b> para traer lo nuevo, o' : 'Si'} dale <b>Guardar ficha</b> si sigue vigente.</p>` : ''}
    <div class="ficha-meter" id="meter"></div>
    <div class="ficha-wrap">
      <div class="stack-v">
        <section class="panel-s"><div class="card-h"><h2>1. Información general</h2>${edit ? `<span class="actions" style="margin:0">${esAdmin() ? '<button type="button" class="btn ghost s" id="desdeCB">Llenar desde Coursebox</button>' : ''}<label class="btn ghost s">${pdf || prev ? 'Volver a leer un PDF' : 'Llenar desde PDF'}<input type="file" accept=".pdf" class="vh" id="repdf"></label></span>` : ''}</div>
          <div class="form-grid">${GENERAL.map(campo).join('')}</div>
          <p class="hint">El perfil se sugiere con los puestos a los que va dirigido el curso (Cursos › Puestos destinatarios).</p></section>
        <section class="panel-s"><h2>2. Metodología y evaluación</h2><div class="form-grid" style="margin-top:12px">${METODO.map(campo).join('')}</div>
          <p class="hint">Valores por defecto en Configuración → Fichas técnicas.</p></section>
        <section class="panel-s"><h2>3. Objetivos</h2>
          <label class="fld" style="margin-top:12px"><span class="label">Objetivo general</span><textarea data-k="objetivo" ${dis}>${esc(f.objetivo)}</textarea></label>
          <div class="sec" style="margin-top:16px"><span class="label">Objetivos particulares</span><ol class="ed-list" id="objs"></ol>${edit ? '<button class="btn secondary s" id="add-o">Agregar objetivo</button>' : ''}</div></section>
        <section class="panel-s"><div class="card-h"><h2>4. Temario</h2>${edit ? '<div class="seg" role="group" aria-label="Modo de edición"><button data-modo="lista" aria-pressed="true">Lista</button><button data-modo="texto" aria-pressed="false">Texto</button></div>' : ''}</div>
          <p class="hint">${edit ? '<kbd>Tab</kbd> / <kbd>Mayús+Tab</kbd> cambian el nivel · <kbd>Enter</kbd> agrega un tema debajo · <kbd>Alt+↑↓</kbd> mueve el tema.' : ''}</p>
          <ol class="ed-list tem" id="tem"></ol><textarea id="tem-txt" class="mono" hidden style="min-height:320px"></textarea>
          ${edit ? '<button class="btn secondary s" id="add-t">Agregar tema</button>' : ''}</section>
      </div>
      <aside class="ficha-prev"><div class="fp-h"><b>Vista previa</b><span class="hint">Formato oficial</span></div><div id="prev" class="fp-doc"></div></aside>
    </div>`;

  const leer = () => {
    const o = { ...f }; $$('[data-k]', el).forEach(i => o[i.dataset.k] = i.value.trim());
    o.objetivos = objs.map(s => s.trim()).filter(Boolean); o.temario = tem.filter(t => t.t.trim()).map(t => ({ l: t.l, t: t.t.trim() }));
    o.fecha = hoy(); return o;
  };
  const marca = () => { sucio = true; $('#estado-f').innerHTML = '<b style="color:var(--warn-fg)">Cambios sin guardar</b>'; };
  const meter = () => { const o = leer(), fl = faltantes(o), p = completo(o); $('#meter').innerHTML = `<div class="minibar big"><span style="width:${(p * 100).toFixed(0)}%"></span></div><span>${fl.length ? `<b>${fP(p)}</b> completa · falta: ${esc(fl.join(', '))}` : '<b>Ficha completa</b>'}</span>`; };
  const vista = () => {
    const o = leer(), nums = numerar(o.temario), row = (l, v) => `<tr><th>${l}</th><td>${v ? esc(v) : '<i class="fp-vacio">Por llenar</i>'}</td></tr>`;
    $('#prev').innerHTML = `<div class="fp-title">FICHA TÉCNICA DEL CURSO</div>
      <table class="fp-t"><tr class="fp-sec"><td colspan="2">1. Información general</td></tr>${row('Nombre del curso', o.nombre)}${row('Código interno', o.codigo)}${row('Revisión', o.revision)}${row('Área responsable', o.areaResp)}${row('Duración total', o.duracion)}${row('Modalidad', o.modalidad)}${row('Perfil de participantes', o.perfil)}
      <tr class="fp-sec"><td colspan="2">2. Metodología</td></tr>${row('Estrategia didáctica', o.estrategia)}${row('Material de apoyo', o.material)}${row('Tipo de evaluación', o.evaluacion)}${row('Criterios de aprobación', o.criterios)}${row('Recursos y herramientas', o.recursos)}${row('Registro y control', o.registro)}<tr class="fp-sec"><td colspan="2">3. Objetivos</td></tr>${row('Objetivo general', o.objetivo)}<tr><th>Objetivos particulares</th><td>${o.objetivos.length ? `<ul>${o.objetivos.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<i class="fp-vacio">Por llenar</i>'}</td></tr>
      <tr class="fp-sec"><td colspan="2">4. Temario</td></tr><tr><td colspan="2">${o.temario.length ? o.temario.map((t, i) => `<div class="fp-tm l${t.l}"><span>${nums[i]}</span> ${esc(t.t)}</div>`).join('') : '<i class="fp-vacio">Por llenar</i>'}</td></tr>
      </table>`;
  };
  const refresco = () => { clearTimeout(refresco.t); refresco.t = setTimeout(() => { vista(); meter(); }, 150); };
  // listas editables
  const drawObjs = () => { $('#objs').innerHTML = objs.map((o, i) => `<li><textarea rows="1" data-o="${i}" ${dis} aria-label="Objetivo ${i + 1}">${esc(o)}</textarea>${edit ? `<button class="linkbtn" data-qo="${i}" aria-label="Quitar objetivo ${i + 1}">✕</button>` : ''}</li>`).join('') || '<li class="hint">Sin objetivos particulares.</li>'; autoAlto(); };
  const drawTem = (foco) => {
    const nums = numerar(tem);
    $('#tem').innerHTML = tem.map((t, i) => `<li class="l${t.l}"><span class="n">${nums[i]}</span><input data-t="${i}" value="${esc(t.t)}" ${dis} aria-label="Tema ${nums[i]}">${edit ? `<span class="tbtn"><button data-lv="-1" data-i="${i}" aria-label="Subir nivel" ${t.l ? '' : 'disabled'}>←</button><button data-lv="1" data-i="${i}" aria-label="Bajar nivel" ${t.l < 2 && i && t.l <= tem[i - 1].l ? '' : 'disabled'}>→</button><button data-qt="${i}" aria-label="Quitar tema">✕</button></span>` : ''}</li>`).join('') || '<li class="hint">Sin temas.</li>';
    if (foco != null) { const x = $(`[data-t="${foco}"]`); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }
  };
  const autoAlto = () => $$('#objs textarea').forEach(t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; });
  drawObjs(); drawTem(); vista(); meter();

  el.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.o != null) { objs[+t.dataset.o] = t.value; autoAlto(); }
    else if (t.dataset.t != null) tem[+t.dataset.t].t = t.value;
    else if (t.id === 'tem-txt') tem = t.value.split('\n').filter(s => s.trim()).map(s => ({ l: Math.min(2, Math.floor(s.match(/^ */)[0].length / 2)), t: s.trim().replace(/^([IVX]+\.)?(\d+\.)*\s*/, '') }));
    else if (!t.dataset.k) return;
    marca(); refresco();
  });
  el.addEventListener('keydown', e => {
    const t = e.target;
    if (t.dataset.o != null && e.key === 'Enter') { e.preventDefault(); const i = +t.dataset.o; objs.splice(i + 1, 0, ''); drawObjs(); $(`[data-o="${i + 1}"]`).focus(); marca(); }
    if (t.dataset.t == null) return;
    const i = +t.dataset.t;
    if (e.key === 'Tab') { e.preventDefault(); const d = e.shiftKey ? -1 : 1; nivel(i, d); }
    else if (e.key === 'Enter') { e.preventDefault(); tem.splice(i + 1, 0, { l: tem[i].l, t: '' }); marca(); drawTem(i + 1); refresco(); }
    else if (e.key === 'Backspace' && !t.value && tem.length > 1) { e.preventDefault(); tem.splice(i, 1); marca(); drawTem(Math.max(0, i - 1)); refresco(); }
    else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); const j = e.key === 'ArrowUp' ? i - 1 : i + 1; if (j < 0 || j >= tem.length) return; [tem[i], tem[j]] = [tem[j], tem[i]]; if (j === 0) tem[0].l = 0; marca(); drawTem(j); refresco(); }
  });
  const nivel = (i, d) => { const l = tem[i].l + d, max = i ? Math.min(2, tem[i - 1].l + 1) : 0; if (l < 0 || l > max) return; tem[i].l = l; marca(); drawTem(i); refresco(); };
  el.addEventListener('click', async e => {
    const t = e.target.closest('button,[data-modo]'); if (!t) return;
    if (t.dataset.qo != null) { objs.splice(+t.dataset.qo, 1); drawObjs(); marca(); refresco(); }
    else if (t.id === 'add-o') { objs.push(''); drawObjs(); $(`[data-o="${objs.length - 1}"]`).focus(); }
    else if (t.dataset.lv) nivel(+t.dataset.i, +t.dataset.lv);
    else if (t.dataset.qt != null) { tem.splice(+t.dataset.qt, 1); marca(); drawTem(); refresco(); }
    else if (t.id === 'add-t') { tem.push({ l: tem.length ? tem[tem.length - 1].l : 0, t: '' }); drawTem(tem.length - 1); }
    else if (t.dataset.modo) {
      const txt = t.dataset.modo === 'texto'; $$('[data-modo]', el).forEach(b => b.setAttribute('aria-pressed', b === t));
      $('#tem').hidden = txt; $('#tem-txt').hidden = !txt; $('#add-t').hidden = txt;
      if (txt) $('#tem-txt').value = tem.map(x => '  '.repeat(x.l) + x.t).join('\n'); else drawTem();
    }
  });
  if ($('#save')) $('#save').onclick = async () => {
    const o = leer(); if (!o.nombre) return toast('Falta el nombre.', true);
    // guardar = revisada; y queda al día con la versión de Coursebox de la foto
    delete o.porRevisar; const v = versionCB(c); if (v && (!o.cbVersion || v > o.cbVersion)) o.cbVersion = v;
    try {
      await store.save('gc_fichas', o); const i = S.fichas.findIndex(x => x.id === o.id); i >= 0 ? S.fichas[i] = o : S.fichas.push(o);
      sessionStorage.removeItem('gc-ficha-pdf-' + id); sucio = false;
      const fl = faltantes(o); toast(fl.length ? 'Ficha guardada. Aún falta: ' + fl.join(', ') + '.' : 'Ficha guardada y completa.');
      if (sig) location.hash = 'fichas/' + encodeURIComponent(sig); else { if (cola.length) sessionStorage.removeItem('gc-fichas-cola'); rerender(); }
    } catch (e) { toast('No se pudo guardar: ' + e.message, true); }
  };
  $('#doc').onclick = () => { const o = leer(), fl = faltantes(o); if (fl.length && !confirm('A la ficha le falta: ' + fl.join(', ') + '. ¿Descargar el Word de todos modos?')) return; generarDocx(o); };
  const cb = $('#desdeCB'); if (cb) cb.onclick = async () => {
    cb.disabled = true; const t0 = cb.textContent; cb.textContent = 'Consultando Coursebox…';
    try { const x = await extraerCoursebox(c); sessionStorage.setItem('gc-ficha-pdf-' + id, JSON.stringify(x)); rerender(); }
    catch (er) { toast(er.message, true); cb.disabled = false; cb.textContent = t0; }
  };
  const rp = $('#repdf'); if (rp) rp.onchange = async () => { const fl = rp.files[0]; rp.value = ''; if (!fl) return; try { const x = await extraerPDF(fl); sessionStorage.setItem('gc-ficha-pdf-' + id, JSON.stringify(x)); rerender(); } catch (er) { toast(er.message, true); } };
  // aviso al salir con cambios sin guardar
  const aqui = '#fichas/' + encodeURIComponent(id);
  const salir = e => { if (!sucio || !edit) return; if (confirm('Hay cambios sin guardar en la ficha. ¿Salir de todos modos?')) { sucio = false; return; } e.stopImmediatePropagation(); history.replaceState(null, '', aqui); };
  window.removeEventListener('hashchange', window._fichaSalir, true); window._fichaSalir = e => { if (location.hash !== aqui && decodeURIComponent(location.hash) !== '#fichas/' + id) salir(e); };
  window.addEventListener('hashchange', window._fichaSalir, true);
  window.onbeforeunload = () => sucio && edit ? true : undefined;
}

async function zipTodas(lista) {
  if (!window.JSZip) return toast('No se cargó el componente para crear archivos .zip.', true);
  toast(`Generando ${lista.length} fichas…`);
  const z = new JSZip();
  for (const f of lista) { const b = await generarDocx(f, true); if (b) z.file(nombreDoc(f), b); }
  download('Fichas_tecnicas_' + hoy() + '.zip', await z.generateAsync({ type: 'blob', compression: 'DEFLATE' }));
}
const nombreDoc = f => `${f.codigo || 'Curso'} ${f.nombre}`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + '.docx';

// ---------- lectura del PDF de Coursebox ----------
let pdfjs = null;
async function lineasPDF(file, maxPag = 25) {
  if (!pdfjs) { pdfjs = await import(PDFJS + 'pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs'; }
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const out = [];
  for (let p = 1; p <= Math.min(doc.numPages, maxPag); p++) {
    const tc = await (await doc.getPage(p)).getTextContent(); const rows = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue; const y = it.transform[5], x = it.transform[4], h = Math.abs(it.transform[3]) || it.height;
      let r = rows.find(r => Math.abs(r.y - y) < Math.max(2, h * 0.35)); if (!r) { r = { y, items: [], h: 0 }; rows.push(r); }
      r.items.push({ x, s: it.str }); r.h = Math.max(r.h, h);
    }
    rows.sort((a, b) => b.y - a.y).forEach(r => { r.items.sort((a, b) => a.x - b.x); out.push({ p, h: r.h, t: r.items.map(i => i.s).join(' ').replace(/\s+/g, ' ').trim() }); });
    // se detiene cuando el índice ya terminó (una numeración se repite: empieza el contenido)
    const iT = out.findIndex(l => /^Table of Contents$/i.test(l.t));
    if (iT >= 0) { const seen = new Set(); if (out.slice(iT + 1).some(l => { const m = /^(\d+(?:\.\d+)*)\.\s/.exec(l.t); if (!m) return false; if (seen.has(m[1])) return true; seen.add(m[1]); return false; })) break; }
  }
  return out;
}
const finFrase = s => /[.:;!?]$/.test(s);
function unirRenglones(ls) { // une renglones partidos por el ancho de página
  const out = []; for (const s of ls) { const prev = out[out.length - 1]; if (prev && !finFrase(prev) && (/^[a-záéíóúñ(,]/.test(s) || prev.length > 70)) out[out.length - 1] += ' ' + s; else out.push(s); } return out;
}
export async function extraerPDF(file) {
  const L = await lineasPDF(file), T = L.map(l => l.t), avisos = [];
  const p1 = L.filter(l => l.p === 1);
  const sp = splitCodigo(p1[0]?.t || '');
  const hMax = Math.max(...p1.map(l => l.h));
  let i = 0; const tit = [];
  if (sp.nombre) tit.push(sp.nombre);
  for (i = 1; i < p1.length && p1[i].h >= hMax * 0.9; i++) tit.push(p1[i].t);
  const nombre = tit.join(' ').replace(/\s+/g, ' ').trim() || file.name.replace(/_[0-9a-f-]{20,}.*$/i, '');
  const descL = []; for (; i < p1.length; i++) { const t = p1[i].t; if (/^Created by|^Course Objectives$|^\d+$/i.test(t) || t.length < 4) { if (/Course Objectives/i.test(t)) break; continue; } descL.push(t); }
  const descripcion = descL.join(' ').replace(/\s+/g, ' ').trim();
  // objetivos
  const iObj = T.findIndex(t => /^Course Objectives$/i.test(t)), iSk = T.findIndex((t, k) => k > iObj && /^(Skills and Knowledge|Table of Contents)$/i.test(t));
  let objetivo = '', objetivos = [];
  if (iObj >= 0) {
    const blk = T.slice(iObj + 1, iSk > 0 ? iSk : iObj + 40).filter(t => !/^\d+$/.test(t));
    const iG = blk.findIndex(t => /^Objetivo general/i.test(t)), iE = blk.findIndex(t => /^Objetivos (espec[ií]ficos|particulares)/i.test(t));
    if (iG >= 0) { objetivo = blk.slice(iG + 1, iE > 0 ? iE : undefined).join(' ').replace(/\s+/g, ' ').trim(); objetivos = iE > 0 ? blk.slice(iE + 1) : []; }
    else if (iE > 0) { objetivo = blk.slice(0, iE).join(' ').replace(/\s+/g, ' ').trim(); objetivos = blk.slice(iE + 1); }
    else objetivos = iE === 0 ? blk.slice(1) : blk;
    objetivos = unirRenglones(objetivos.filter(t => !/^(Al finalizar|Al t[eé]rmino).*:$/i.test(t)));
  } else avisos.push('No encontré la sección “Course Objectives”.');
  if (!objetivo) avisos.push('El PDF no trae objetivo general: se propone la descripción del curso; ajústala.');
  // temario desde el índice
  const iToc = T.findIndex(t => /^Table of Contents$/i.test(t)), temario = [], vistos = new Set();
  if (iToc >= 0) {
    for (const t of T.slice(iToc + 1)) {
      const m = /^(\d+(?:\.\d+)*)\.\s+(.+)$/.exec(t);
      if (m) { if (vistos.has(m[1])) break; vistos.add(m[1]); temario.push({ n: m[1], l: m[1].split('.').length - 1, t: m[2].trim() }); }
      else if (/^\d+$/.test(t) || /^Table of Contents$/i.test(t)) continue;
      else if (temario.length && /^[a-záéíóúñ(]/.test(t)) temario[temario.length - 1].t += ' ' + t;
      else if (temario.length) break;
    }
  } else avisos.push('No encontré el índice (“Table of Contents”).');
  const tem = filtrarTemario(temario);
  return { archivo: file.name, codigo: sp.codigo, revision: sp.rev === '0' || !sp.rev ? 'Original' : sp.rev, nombre, descripcion, objetivo, objetivos, temario: tem, quitados: temario.length - tem.length, avisos };
}
// quita cuestionarios y actividades (palabras de Configuración); al quitar un tema se van sus subtemas y los niveles se compactan
function filtrarTemario(temario) {
  const exc = (S.config.fichaExcluir || EXCLUIR_DEF).map(w => norm(w)).filter(Boolean);
  const quitar = x => exc.some(w => new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(norm(x.t)));
  const tem = []; let corte = -1;
  for (const x of temario) { if (corte >= 0 && x.l > corte) continue; corte = -1; if (quitar(x)) { corte = x.l; continue; } tem.push({ l: x.l, t: x.t }); }
  tem.forEach((x, i) => { const max = i ? Math.min(2, tem[i - 1].l + 1) : 0; x.l = Math.min(x.l, max); });
  return tem;
}

// ---------- ficha desde Coursebox (API): mismo formato que lo leído del PDF ----------
const limpio = t => String(t || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const textoHTML = h => limpio(new DOMParser().parseFromString(`<div>${h || ''}</div>`, 'text/html').body.textContent);
// renglones de un HTML: cada párrafo, título o elemento de lista por separado
function renglones(h) {
  const d = new DOMParser().parseFromString(`<div>${h || ''}</div>`, 'text/html').body;
  const bloques = [...d.querySelectorAll('li, p, h1, h2, h3, h4, h5, h6, div')].filter(e => !e.querySelector('li, p, h1, h2, h3, h4, h5, h6, div'));
  return (bloques.length ? bloques : [d]).map(e => ({ t: limpio(e.textContent), li: e.tagName === 'LI' })).filter(x => x.t);
}
const ES_GEN = /^objetivo general/i, ES_ESP = /^objetivos? (espec[ií]ficos?|particulares?)/i, ES_INTRO = /^(al finalizar|al t[eé]rmino|al concluir).*:$/i;
let catCB = null; // catálogo de Coursebox de esta sesión, para encontrar el id del curso
export async function extraerCoursebox(c) {
  let cbId = c.cbId;
  if (!cbId) {
    catCB = catCB || await cbCatalogo();
    const x = catCB.cursos.find(y => { const sp = splitCodigo(y.nombre); return (c.codigo && sp.codigo === c.codigo.toUpperCase()) || norm(sp.nombre) === norm(c.nombre) || norm(y.nombre) === norm(c.nombre); });
    if (!x) throw new Error(`No encontré “${c.codigo || c.nombre}” en Coursebox. Revisa que el código o el nombre coincidan.`);
    cbId = x.id;
  }
  return fichaDeCoursebox(await cbCurso(cbId), c, cbId);
}
// convierte la respuesta de Coursebox en los mismos datos que se leen del PDF
export function fichaDeCoursebox(d, c, cbId) {
  const avisos = [], sp = splitCodigo(d.nombre);
  // objetivo general: después de “Objetivo general” en la descripción o en los objetivos
  let objetivo = '', objetivos = [];
  for (const h of [d.descripcion, d.objetivosHtml]) {
    if (objetivo) break;
    const rs = renglones(h), i = rs.findIndex(r => ES_GEN.test(r.t)); if (i < 0) continue;
    const resto = rs[i].t.replace(/^objetivo general( del curso)?\s*:?\s*/i, '');
    const sig = []; for (const r of rs.slice(i + 1)) { if (ES_ESP.test(r.t) || r.li) break; sig.push(r.t); }
    objetivo = limpio([resto, ...sig].join(' '));
  }
  // objetivos particulares: la lista de los objetivos del curso (o, si no hay lista, sus párrafos después de “Objetivos específicos”)
  const ro = renglones(d.objetivosHtml), lis = ro.filter(r => r.li).map(r => r.t);
  if (lis.length) objetivos = lis;
  else { const i = ro.findIndex(r => ES_ESP.test(r.t)); objetivos = (i >= 0 ? ro.slice(i + 1) : ro.filter(r => !ES_GEN.test(r.t))).map(r => r.t); }
  objetivos = objetivos.filter(t => !ES_INTRO.test(t) && !ES_GEN.test(t) && !ES_ESP.test(t) && t !== objetivo);
  const descripcion = textoHTML(d.descripcion);
  if (!objetivo) { objetivo = descripcion; avisos.push('Coursebox no trae un “Objetivo general” marcado: se propone la descripción del curso; ajústala.'); }
  if (d.objetivosTitulo && !/objetiv/i.test(d.objetivosTitulo)) avisos.push(`En Coursebox la sección de objetivos se llama “${d.objetivosTitulo}”: revisa que sean objetivos.`);
  const temario = filtrarTemario(d.temario || []);
  if (!(d.temario || []).length) avisos.push('Coursebox no entregó el temario por la API: súbelo desde el PDF o captúralo.');
  return { archivo: 'Coursebox', codigo: sp.codigo || c.codigo, revision: sp.rev && sp.rev !== '0' ? sp.rev : 'Original', nombre: sp.nombre || d.nombre, descripcion, objetivo, objetivos, temario, quitados: (d.temario || []).length - temario.length, avisos, cbId, actualizado: d.actualizado || null };
}

// ---------- Word con el formato oficial ----------
const xesc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export async function generarDocx(f, soloBlob = false) {
  if (!f) return;
  f = conDurCatalogo(f);
  if (!window.JSZip) return toast('No se cargó el componente para crear Word.', true);
  try {
    const zip = await JSZip.loadAsync(await (await fetch('plantillas/ficha_tecnica.docx')).arrayBuffer());
    let xml = await zip.file('word/document.xml').async('string');
    xml = xml.replace(/\{\{(\w+)\}\}/g, (_, k) => xesc(k === 'area' ? f.areaResp : f[k])); // {{area}} = área responsable
    const lista = (key, items) => {
      const models = {}; xml.replace(new RegExp(`<!--${key}:(\\d)-->(.*?)<!--/${key}-->`, 'gs'), (_, lv, p) => { models[lv] = p; return ''; });
      const mk = (t, l) => { const lv = String(Math.min(l, 2)); let p = models[lv] || models['0']; if (l > 2) p = p.replace(/<w:ilvl w:val="\d"\/>/, `<w:ilvl w:val="${l}"/>`); return p.replace('@@TEXTO@@', xesc(t)); };
      const body = items.length ? items.map(x => mk(x.t, x.l)).join('') : '<w:p/>';
      let first = true;
      xml = xml.replace(new RegExp(`<!--${key}:\\d-->.*?<!--/${key}-->`, 'gs'), () => { if (first) { first = false; return body; } return ''; });
    };
    lista('OBJETIVOS', (f.objetivos || []).map(t => ({ t, l: 0 })));
    lista('TEMARIO', f.temario || []);
    zip.file('word/document.xml', xml);
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    if (soloBlob) return blob;
    download(nombreDoc(f), blob);
  } catch (e) { console.error(e); toast('No se pudo generar el Word: ' + e.message, true); }
}
