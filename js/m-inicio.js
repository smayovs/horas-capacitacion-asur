// Inicio: tablero con el estado de la capacitación (los archivos se cargan en Configuración → Fuentes de datos)
import { $, esc, fN, fP, toast, readText, splitCodigo, areaDeCodigo, norm, pl, fDate, areaNombre, col } from './util.js';
import { avisoCoursebox } from './m-cursos.js';
import { desactualizadas } from './m-fichas.js';
import { S, DEMO, store, esAdmin, enAlcance, puedeVer, cursoId, nuevoCurso, resumenCurso, resumenReporte, IX, indexar, personaDesdeFila, estadoFila, flujoNombre, planeado, textoConciliacion, accionLegible } from './datos.js';

export const rerender = () => window.dispatchEvent(new Event('gc:render'));
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const FLUJO = ['Borrador', 'En revisión', 'Devuelto', 'Aprobado', 'Publicado'];
let serieMes = 'i'; // i = inscripciones, fin = cursos terminados

export default function inicio(el) {
  // Inicio cuenta solo cursos que ya existen en Coursebox; los planeados van aparte
  const mios = S.cursos.filter(c => enAlcance(c.area)), cs = mios.filter(c => !planeado(c)), nPlan = mios.length - cs.length, rol = S.me.rol;
  const R = new Map(cs.map(c => [c.id, resumenCurso(c)]));
  const sum = k => cs.reduce((a, c) => a + R.get(c.id)[k], 0);
  const ins = sum('inscritos'), ter = sum('terminados'), pro = sum('progreso'), sin = ins - ter - pro;
  const pub = cs.filter(c => c.estado === 'Público').length, res = cs.filter(c => c.estado === 'Restringido').length, bor = cs.length - pub - res;
  const sinFicha = cs.filter(c => !S.fichas.some(f => f.id === c.id));
  const by = k => cs.filter(c => (c.flujo || 'Borrador') === k).length;
  const dup = duplicados();
  const fechaRep = S.reporte ? fDate(S.reporte.fecha || S.reporte.generado) : '';
  const nDup = dup.reduce((a, g) => a + g.length, 0);
  // alcance: Administrador y Consulta ven toda la Gerencia (mismas cifras que Horas); Gerente y Experto, sus áreas
  const global = rol === 'admin' || rol === 'consulta' || !(S.me.areas || []).length;
  const alcance = global ? 'Toda la capacitación de la Gerencia' : 'Cursos de tus áreas: ' + S.me.areas.join(', ');
  const RT = resumenReporte(), heroIns = global ? RT.ins : ins, heroTer = global ? RT.ter : ter, fuera = Math.max(0, RT.ins - ins);
  // la tarjeta de avance usa los mismos totales que la cifra grande (toda la Gerencia o tus áreas)
  const aIns = global ? RT.ins : ins, aTer = global ? RT.ter : ter, aPro = global ? RT.pro : pro, aSin = aIns - aTer - aPro;

  // pendientes
  const pend = [];
  if (by('En revisión') && puedeVer('aprobacion')) pend.push([pl(by('En revisión'), 'curso espera', 'cursos esperan') + ' revisión del gerente', '#aprobacion', rol === 'gerente' || rol === 'admin' ? 'Revisar' : 'Ver', 'warn']);
  if (by('Aprobado') && esAdmin()) pend.push([pl(by('Aprobado'), 'curso aprobado', 'cursos aprobados') + ' por publicar', '#aprobacion', 'Publicar', 'info']);
  if (by('Devuelto') && puedeVer('aprobacion')) pend.push([pl(by('Devuelto'), 'curso devuelto', 'cursos devueltos') + ' con comentarios', '#aprobacion', rol === 'experto' ? 'Corregir' : 'Ver', 'bad']);
  const fueraP = sinFicha.filter(c => c.fichaMatriz).length, sinNada = sinFicha.length - fueraP;
  if (sinNada && puedeVer('fichas')) pend.push([pl(sinNada, 'curso', 'cursos') + ' sin ficha técnica', '#fichas?f=no', rol === 'consulta' ? 'Ver' : 'Crear fichas', '']);
  if (fueraP && puedeVer('fichas')) pend.push([pl(fueraP, 'ficha está', 'fichas están') + ' fuera del portal y falta capturarlas', '#fichas?f=mat', rol === 'consulta' ? 'Ver' : 'Capturar', '']);
  if (IX.sinCatalogo.length && esAdmin()) pend.push([pl(IX.sinCatalogo.length, 'curso del reporte no está', 'cursos del reporte no están') + ' en el catálogo', '#cursos/coursebox', 'Revisar', '']);
  if (dup.length && puedeVer('personas')) pend.push([pl(dup.length, 'persona tiene', 'personas tienen') + ` más de una cuenta (${fN(nDup)} cuentas en total)`, '#personas?v=dup', 'Ver', '']);
  // consulta diaria a Coursebox: diferencias listas para revisar (no se aplican solas)
  const cb = esAdmin() ? avisoCoursebox() : null;
  if (cb?.n) pend.push([`Coursebox: ${[cb.dif && pl(cb.dif, 'curso con diferencias', 'cursos con diferencias') + ' de estado u horas', cb.solo && pl(cb.solo, 'curso nuevo', 'cursos nuevos') + ' que no está en el catálogo'].filter(Boolean).join(' y ')}`, '#cursos/coursebox', 'Revisar', 'info']);
  if (cb && (cb.error || cb.viejo)) pend.push([cb.error ? `La consulta diaria a Coursebox falló: ${esc(cb.error)}` : 'La consulta diaria a Coursebox no ha corrido en más de dos días', '#cursos/coursebox', 'Ver', 'warn']);
  if (puedeVer('fichas')) { const nr = S.fichas.filter(f => f.porRevisar && enAlcance(f.area)).length; if (nr) pend.push([pl(nr, 'ficha creada', 'fichas creadas') + ' desde Coursebox por revisar', '#fichas?f=rev', 'Revisar', '']); }
  const des = esAdmin() ? desactualizadas().size : 0;
  if (des) pend.push([pl(des, 'curso cambió', 'cursos cambiaron') + ' en Coursebox después de hacer su ficha técnica', '#fichas?f=des', 'Ver', 'warn']);
  const porAsignar = cs.filter(c => /-X+$/i.test(c.codigo || '')).length;
  if (porAsignar && esAdmin()) pend.push([pl(porAsignar, 'curso tiene', 'cursos tienen') + ' el código por asignar (terminan en X)', '#cursos', 'Ver', '']);
  const sinPuesto = S.personas.filter(p => !p.puesto).length;
  if (sinPuesto && sinPuesto < S.personas.length && esAdmin()) pend.push([pl(sinPuesto, 'persona no tiene', 'personas no tienen') + ' puesto capturado', '#personas?p=-', 'Completar', '']);

  // actividad reciente (flujo de aprobación)
  const act = cs.flatMap(c => (c.historial || []).map(h => ({ ...h, c }))).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 6);
  // top cursos por inscritos
  const top = cs.filter(c => R.get(c.id).inscritos).sort((a, b) => R.get(b.id).inscritos - R.get(a.id).inscritos).slice(0, 8);
  const maxTop = Math.max(1, ...top.map(c => R.get(c.id).inscritos));
  // por área
  const areas = [...new Set(cs.map(c => c.area || '—'))].map(a => { const l = cs.filter(c => (c.area || '—') === a); const i = l.reduce((s, c) => s + R.get(c.id).inscritos, 0), t = l.reduce((s, c) => s + R.get(c.id).terminados, 0); return { a, n: l.length, act: l.filter(c => c.estado !== 'Borrador').length, i, t }; }).sort((x, y) => y.i - x.i || col.compare(x.a, y.a));

  const vacio = !S.cursos.length;
  el.innerHTML = `
  <section class="hero">
    <div class="hero-txt"><h2>${global ? 'Capacitación de la Gerencia' : 'Tus áreas: ' + esc(S.me.areas.join(', '))}</h2><p>${fechaRep ? `Avance de Coursebox al <b>${fechaRep}</b>.` : 'Aún no hay reporte de avance.'}</p></div>
    <div class="hero-big"><span class="v">${heroIns ? fP(heroTer / heroIns) : '—'}</span><span class="k">${heroIns ? `${fN(heroTer)} de ${fN(heroIns)} inscripciones terminadas${global ? '' : ` · toda la Gerencia: ${fP(RT.ins ? RT.ter / RT.ins : 0)}`}` : 'Sin inscripciones todavía'}</span>
      ${heroIns ? `<span class="centerline" aria-hidden="true"><b style="width:${(heroTer / heroIns * 100).toFixed(1)}%"></b></span>` : ''}</div>
    <div class="hero-acts">
      ${puedeVer('cursos') && (esAdmin() || ['gerente', 'experto'].includes(rol)) ? '<a class="btn taxi" href="#cursos/nuevo">Nuevo curso</a>' : ''}
      ${puedeVer('fichas') && rol !== 'consulta' ? '<a class="btn ghost-l" href="#fichas">Subir ficha técnica</a>' : ''}
      ${puedeVer('correos') ? '<a class="btn ghost-l" href="#correos">Generar correo</a>' : ''}
      ${esAdmin() ? '<a class="btn ghost-l" href="#config/fuentes">Subir reporte de avance</a>' : ''}
    </div>
    <ul class="hero-stats">
      ${stat(fN(cs.length), 'cursos en Coursebox', `${fN(pub + res)} activos · ${fN(bor)} borrador${nPlan ? ` · ${fN(nPlan)} planeados aparte` : ''}`, '#cursos')}
      ${stat(fN(S.personas.length), 'cuentas en Coursebox' + (global ? '' : ' (toda la Gerencia)'), S.personas.length ? `${fN(RT.personas)} con al menos una inscripción` : 'Llegan con la consulta de cada mañana', puedeVer('personas') ? '#personas' : '')}
      ${puedeVer('fichas') ? stat(fN(cs.length - sinFicha.length), 'fichas en el portal', sinFicha.length ? [fueraP && `${fN(fueraP)} fuera del portal`, sinNada && `${fN(sinNada)} sin ficha`].filter(Boolean).join(' · ') : 'Todas listas', '#fichas') : ''}
    </ul>
  </section>
  ${vacio ? `<div class="empty-card"><h3>Aún no hay cursos en el portal</h3><p>${esAdmin() ? 'Agrega los cursos con Nuevo curso o tráelos con Cursos › Traer cambios de Coursebox, y sube el reporte de avance en Fuentes de datos.' : 'Un administrador debe dar de alta los cursos.'}</p>${esAdmin() ? '<a class="btn" href="#config/fuentes">Ir a Fuentes de datos</a>' : ''}</div>` : ''}
  <div class="dash">
    <section class="card span2 card-pend"><div class="card-h"><h3>${rol === 'consulta' ? 'Situación' : 'Pendientes'}</h3></div>
      ${pend.length ? `<ul class="todo">${pend.map(([t, h, b, tone]) => `<li class="${tone}"><span>${t}</span><a class="btn secondary s" href="${h}">${b}</a></li>`).join('')}</ul>` : '<p class="ok-note">Nada pendiente. Todo al día.</p>'}</section>
    <section class="card"><div class="card-h"><h3>Flujo de aprobación</h3>${puedeVer('aprobacion') ? '<a href="#aprobacion" class="hint">Ver todo</a>' : ''}</div>
      <ol class="pipe">${FLUJO.map(f => `<li class="${f === 'Devuelto' && by(f) ? 'bad' : f === 'En revisión' && by(f) ? 'warn' : ''}"><span class="n">${fN(by(f))}</span><span class="l">${flujoNombre(f)}</span></li>`).join('')}</ol></section>
    <section class="card span2"><div class="card-h"><h3>Avance de las inscripciones</h3><span class="hint">${global ? esc(textoConciliacion()) : `${fN(ins)} inscripciones en cursos de tus áreas`}</span></div>
      ${aIns ? `${stack([[aTer, 'T', 'Terminado'], [aPro, 'P', 'En progreso'], [aSin, 'S', 'Sin iniciar']], aIns, true)}
      <div class="legend">${[['T', 'Terminado', aTer], ['P', 'En progreso', aPro], ['S', 'Sin iniciar', aSin]].map(([k, l, n]) => `<span><i class="sw st-${k}"></i>${l} <b>${fN(n)}</b> <small class="muted">${fP(n / aIns)}</small></span>`).join('')}</div>
      <div class="por-tipo"><h4>Por tipo de curso${global && fuera ? ` <small class="muted">(sin las ${fN(fuera)} de cursos que no están en el catálogo: no tienen tipo)</small>` : ''}</h4>${['Normativo', 'No Normativo'].map(t => { const l = cs.filter(c => (c.tipo || 'No Normativo') === t), g = k => l.reduce((a, c) => a + R.get(c.id)[k], 0), i = g('inscritos'), tt = g('terminados'), pp = g('progreso');
        return `<div class="pt"><div class="pt-h"><b>${t}</b><span>${i ? `${fN(i)} inscripciones · <b>${fP(tt / i)}</b> terminadas` : 'Sin inscripciones'}</span></div>${i ? stack([[tt, 'T', 'Terminado'], [pp, 'P', 'En progreso'], [i - tt - pp, 'S', 'Sin iniciar']], i, false, t) : ''}</div>`; }).join('')}</div>` : '<p class="empty">Sin datos del reporte de Coursebox.</p>'}</section>
    <section class="card"><div class="card-h"><h3>Cambios recientes en los cursos</h3></div>
      ${act.length ? `<ul class="feed">${act.map(h => `<li><span class="dot"></span><div><b>${esc(accionLegible(h.accion))}</b><a href="#cursos/${encodeURIComponent(h.c.id)}">${esc(h.c.codigo || h.c.nombre)}</a><small>${fDate(h.fecha)} · ${esc(h.nombre || h.por)}</small></div></li>`).join('')}</ul>` : '<p class="empty">Sin movimientos recientes en los cursos.</p>'}</section>
    <section class="card span3"><div class="card-h"><h3>${serieMes === 'i' ? 'Inscripciones' : 'Inscripciones terminadas'} por mes</h3>
      <div class="seg" role="group" aria-label="Serie"><button data-serie="i" aria-pressed="${serieMes === 'i'}">Inscripciones</button><button data-serie="fin" aria-pressed="${serieMes === 'fin'}">Terminadas</button></div></div>
      ${columnas(cs)}</section>
    <section class="card span3"><div class="card-h"><h3>Cursos con más inscritos</h3><a href="#cursos" class="hint">Ver catálogo</a></div>
      ${top.length ? `<ul class="hbars">${top.map(c => { const r = R.get(c.id); return `<li><a class="hb-name" href="#cursos/${encodeURIComponent(c.id)}" title="${esc(c.codigo + ' ' + c.nombre)}"><span class="code">${esc(c.codigo)}</span>${esc(c.nombre)}</a>
        <div class="hb-bar" style="width:${(r.inscritos / maxTop * 100).toFixed(1)}%">${stack([[r.terminados, 'T', 'Terminado'], [r.progreso, 'P', 'En progreso'], [r.sin, 'S', 'Sin iniciar']], r.inscritos, false, c.nombre)}</div>
        <span class="hb-v"><b>${fN(r.inscritos)}</b> <small class="muted">${fP(r.terminados / r.inscritos)} term.</small></span></li>`; }).join('')}</ul>
        <div class="legend">${[['T', 'Terminado'], ['P', 'En progreso'], ['S', 'Sin iniciar']].map(([k, l]) => `<span><i class="sw st-${k}"></i>${l}</span>`).join('')}</div>` : '<p class="empty">Sin inscripciones en el reporte.</p>'}</section>
    ${areas.length > 1 ? `<section class="card span3"><div class="card-h"><h3>Por área del curso</h3></div>
      ${areas.length ? `<div class="tw"><table><thead><tr><th>Área del curso</th><th class="num">Cursos</th><th class="num">Activos</th><th class="num">Inscripciones</th><th>Terminado</th></tr></thead><tbody>${areas.map(a => `<tr><td class="first" data-l="Área del curso"><b>${esc(a.a)}</b> <span class="muted">${esc(areaNombre(a.a))}</span></td><td class="num" data-l="Cursos">${fN(a.n)}</td><td class="num" data-l="Activos">${fN(a.act)}</td><td class="num" data-l="Inscripciones">${fN(a.i)}</td>
        <td data-l="Terminado"><div class="minibar" ${a.i ? `data-tip="<b>${esc(esc(a.a))}</b>\n${fN(a.t)} de ${fN(a.i)} terminadas" role="img" aria-label="${esc(a.a)}: ${fN(a.t)} de ${fN(a.i)} inscripciones terminadas"` : ''}><span style="width:${a.i ? (a.t / a.i * 100).toFixed(1) : 0}%"></span></div><small>${a.i ? fP(a.t / a.i) : '—'}</small></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Sin cursos.</p>'}</section>` : ''}
  </div>`;
  el.addEventListener('click', e => { const b = e.target.closest('[data-serie]'); if (b) { serieMes = b.dataset.serie; rerender(); } });
}

const pct = (a, b) => b ? fP(a / b) : '—';
const ICON = {
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5"/>',
  play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l6-3.5z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
};
// cifra compacta dentro de la banda azul: número, qué es y su desglose
function stat(v, k, sub, href) {
  const tag = href ? 'a' : 'div';
  return `<li><${tag} class="hstat" ${href ? `href="${href}"` : ''}><b>${v}</b><span>${k}</span><small>${sub}</small></${tag}></li>`;
}
function tile(v, k, sub, href, ic, tone = '') {
  const tag = href ? 'a' : 'div';
  return `<${tag} class="tile ${tone}" ${href ? `href="${href}"` : ''}><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON[ic]}</svg><span class="v">${v}</span><span class="k">${k}</span><span class="s">${sub}</span></${tag}>`;
}
// barra apilada Terminado / En progreso / Sin iniciar (con globo por segmento)
function stack(parts, total, big, titulo = '') {
  return `<div class="stack ${big ? 'big' : ''}">${parts.filter(([n]) => n > 0).map(([n, k, l]) => `<span class="st-${k}" style="flex:${n}" data-tip="${titulo ? "<b>" + esc(esc(titulo)) + "</b>\n" : ""}${l}: <b>${fN(n)}</b> (${fP(n / total)})" role="img" aria-label="${esc(titulo ? titulo + ', ' : '')}${l}: ${fN(n)} (${fP(n / total)})">${big && n / total > 0.08 ? fP(n / total) : ''}</span>`).join('')}</div>`;
}
// columnas por mes (últimos 12 meses)
function columnas(cs) {
  const filas = cs.flatMap(c => IX.porCurso.get(c.id) || []);
  const d = new Date(); d.setDate(1); const meses = [];
  for (let i = 11; i >= 0; i--) { const m = new Date(d.getFullYear(), d.getMonth() - i, 1); meses.push({ k: m.toISOString().slice(0, 7), l: MESES[m.getMonth()], y: m.getFullYear(), n: 0 }); }
  const ix = new Map(meses.map(m => [m.k, m]));
  filas.forEach(f => { const v = serieMes === 'i' ? f.i : (estadoFila(f) === 'T' ? f.fin : ''); const m = v && ix.get(v.slice(0, 7)); if (m) m.n++; });
  const max = Math.max(...meses.map(m => m.n));
  if (!max) return '<p class="empty">Sin registros en los últimos 12 meses.</p>';
  const tope = Math.ceil(max / 10) * 10 || 10, ticks = [0, tope / 2, tope]; // múltiplo de 10: la marca de en medio siempre es entera
  const lbl = serieMes === 'i' ? 'inscripciones' : 'cursos terminados';
  return `<div class="mcols" role="img" aria-label="${esc(lbl)} por mes, últimos 12 meses">
    <div class="mcols-y">${ticks.slice().reverse().map(t => `<span>${fN(t)}</span>`).join('')}</div>
    <div class="mcols-plot">${ticks.map(t => `<i class="gl" style="bottom:calc(22px + ${(t / tope).toFixed(4)} * (100% - 42px))"></i>`).join('')}
      ${meses.map(m => `<div class="mcol" data-tip="<b>${m.l} ${m.y}</b>\n${fN(m.n)} ${lbl}" role="img" aria-label="${m.l} ${m.y}: ${fN(m.n)} ${lbl}"><span class="mbar" style="height:${(m.n / tope * 100).toFixed(1)}%">${m.n === max ? `<em>${fN(m.n)}</em>` : ''}</span><small>${m.l}</small></div>`).join('')}</div></div>
    <details class="tbl-view"><summary>Ver como tabla</summary><table><thead><tr><th>Mes</th><th class="num">${lbl[0].toUpperCase() + lbl.slice(1)}</th></tr></thead><tbody>${meses.map(m => `<tr><td>${m.l} ${m.y}</td><td class="num">${fN(m.n)}</td></tr>`).join('')}</tbody></table></details>`;
}

// personas con más de una cuenta (mismo nombre normalizado)
export function duplicados() {
  const m = new Map();
  S.personas.forEach(p => { const k = norm(p.nombre + ' ' + p.apellidos).split(' ').slice(0, 3).join(' '); if (!m.has(k)) m.set(k, []); m.get(k).push(p); });
  return [...m.values()].filter(a => a.length > 1);
}

// ---------- Matriz de Cursos ----------
export async function importarMatriz(file) {
  if (!file) return;
  try {
    const wb = XLSX.read(await file.arrayBuffer()); const ws = wb.Sheets[wb.SheetNames[0]];
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
    const hi = aoa.findIndex(r => r && r.some(v => String(v || '').trim() === 'Cursos'));
    if (hi < 0) throw new Error('No encontré la columna “Cursos” en la primera hoja.');
    const h = aoa[hi].map(v => String(v ?? '').trim()), g = (aoa[hi - 1] || []).map(v => String(v ?? '').trim());
    const iC = h.indexOf('Cursos'), iT = h.indexOf('Tipo'), iE = h.indexOf('Estado'), iD = h.findIndex(x => /^Duraci/.test(x)), iF = h.findIndex(x => /^Ficha/.test(x));
    // columnas informativas de la matriz que descarga el portal: no son puestos
    const INFO = /^(en coursebox|etapa de aprobaci|inscritos|terminados)/i;
    const first = Math.max(iC, iT, iE, iD, iF, ...h.map((x, j) => INFO.test(x) ? j : -1)) + 1;
    const puestos = []; let grupo = '';
    for (let j = first; j < h.length; j++) { if (g[j]) grupo = g[j]; if (h[j]) puestos.push({ grupo, puesto: h[j], j }); }
    const existentes = new Map(S.cursos.map(c => [c.id, c])); const nuevos = []; let n = 0, upd = 0;
    for (const r of aoa.slice(hi + 1)) {
      const txt = String(r?.[iC] ?? '').trim(); if (!txt) continue;
      const sp = splitCodigo(txt), id = cursoId(sp.codigo, sp.nombre), prev = existentes.get(id);
      const estado = String(r[iE] || 'Borrador').trim();
      const c = { ...(prev || nuevoCurso({ flujo: estado === 'Borrador' ? 'Borrador' : 'Publicado' })), id, codigo: sp.codigo, nombre: sp.nombre || txt, area: areaDeCodigo(sp.codigo),
        tipo: String(r[iT] || 'No Normativo').trim(), estado, duracion: r[iD] == null || r[iD] === '' ? null : +r[iD],
        puestos: puestos.filter(p => String(r[p.j] || '').trim()).map(p => p.puesto), fichaMatriz: /^s/i.test(String(r[iF] || '')) };
      if (prev && prev.flujo && prev.flujo !== 'Borrador' && prev.flujo !== 'Publicado') c.flujo = prev.flujo;
      if (prev && estado !== 'Borrador' && prev.flujo === 'Borrador') c.flujo = 'Publicado';
      prev ? upd++ : n++; nuevos.push(c);
    }
    await store.saveMany('gc_cursos', nuevos);
    // puestos de la matriz + los que se agregaron en el portal y no vienen en el archivo
    const deMatriz = puestos.map(({ grupo, puesto }) => ({ grupo, puesto }));
    const extra = (S.config.puestos || []).filter(p => !deMatriz.some(x => norm(x.puesto) === norm(p.puesto)));
    await store.setConfig('puestos', [...deMatriz, ...extra]);
    const { marcarFuente } = await import('./m-config.js'); await marcarFuente('matriz', file.name);
    S.cursos = await store.list('gc_cursos'); indexar();
    toast(`Catálogo actualizado: ${n} cursos nuevos, ${upd} actualizados, ${puestos.length} puestos.`); rerender();
  } catch (e) { console.error(e); toast('No se pudo leer la matriz: ' + e.message, true); }
}

// ---------- Usuarios de Coursebox ----------
export async function importarUsuarios(file) {
  if (!file) return;
  try {
    const { parseCSV } = await import('./util.js');
    const rows = parseCSV(await readText(file)).filter(r => r.some(x => x.trim()));
    const h = rows[0].map(x => x.trim().toLowerCase()); const ix = n => h.findIndex(x => x.startsWith(n));
    const iF = ix('firstname'), iL = ix('lastname'), iE = ix('email'), iEm = ix('empresa'), iP = ix('puesto');
    if (iE < 0) throw new Error('El archivo no tiene columna Email.');
    const prev = new Map(S.personas.map(p => [p.id, p])); const out = []; let n = 0;
    for (const r of rows.slice(1)) {
      const email = (r[iE] || '').trim().toLowerCase(); if (!email) continue;
      const p0 = prev.get(email);
      const p = personaDesdeFila({ email, nombre: r[iF], apellidos: r[iL], empresa: (r[iEm] || '').trim() || p0?.empresa, puesto: (r[iP] || '').trim() || p0?.puesto, grupo: p0?.grupo, area: p0?.area, tia: p0?.tia, origen: 'Coursebox', alta: p0?.alta });
      if (!p0) n++; out.push({ ...p0, ...p, enCoursebox: true });
    }
    await store.saveMany('gc_personas', out);
    S.personas = await store.list('gc_personas');
    const { marcarFuente } = await import('./m-config.js'); await marcarFuente('usuarios', file.name);
    toast(`Usuarios importados: ${out.length} (${n} nuevos).`); rerender();
  } catch (e) { console.error(e); toast('No se pudo leer el archivo: ' + e.message, true); }
}

// lista de usuarios de la consulta diaria de Coursebox → Personas (solo Administrador, al entrar)
// Agrega a quien falte y actualiza nombre; empresa y puesto vacíos en Coursebox no borran lo capturado en el portal.
export async function sincronizarUsuariosCB() {
  const d = S.fotoCB?.datos; if (!esAdmin() || !Array.isArray(d?.usuarios) || !d.usuarios.length) return;
  const F = S.config.fuentes?.usuarios; if (F?.fecha && d.usuariosConsultado && F.fecha >= d.usuariosConsultado) return;
  const prev = new Map(S.personas.map(p => [p.id, p])), out = []; let n = 0;
  for (const u of d.usuarios) {
    const email = String(u.email || '').trim().toLowerCase(); if (!email) continue;
    const p0 = prev.get(email);
    const p = { ...p0, ...personaDesdeFila({ email, nombre: u.nombre || p0?.nombre, apellidos: u.apellidos || p0?.apellidos, empresa: u.empresa || p0?.empresa, puesto: u.puesto || p0?.puesto, grupo: p0?.grupo, area: p0?.area, tia: p0?.tia, origen: p0?.origen || 'Coursebox', alta: p0?.alta }), enCoursebox: true };
    const igual = p0 && ['nombre', 'apellidos', 'empresa', 'puesto'].every(k => (p0[k] || '') === (p[k] || '')) && p0.enCoursebox;
    if (!igual) { if (!p0) n++; out.push(p); }
  }
  try {
    if (out.length) { await store.saveMany('gc_personas', out); S.personas = await store.list('gc_personas'); }
    const { marcarFuente } = await import('./m-config.js'); await marcarFuente('usuarios', 'Consulta automática de Coursebox', 'Coursebox');
    if (n) toast(`${pl(n, 'persona nueva', 'personas nuevas')} de Coursebox en Personas.`);
  } catch (e) { console.warn('No se pudo actualizar Personas con Coursebox', e); }
}
