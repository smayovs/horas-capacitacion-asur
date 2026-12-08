// Cursos (catálogo) y Aprobación (flujo del procedimiento de aprobación y publicación)
import { $, $$, esc, fN, fH, pl, fP, fDate, toast, table, openDrawer, closeDrawer, opts, badge, areaNombre, areaDeCodigo, splitCodigo, xlsxDownload, norm, col, hoy, cargarExcelJS, download, armar, confirmar } from './util.js';
import { S, store, esAdmin, enAlcance, puedeEditarCurso, puedeVer, cursoId, nuevoCurso, resumenCurso, IX, indexar, estadoFila, EST, nombreCompleto, cbCatalogo, cbCursoEditar, flujoNombre, planeado, accionLegible } from './datos.js';
import { rerender } from './m-inicio.js';
import { enCB, abrirInscribir, abrirBaja, editarEnCoursebox } from './m-inscripciones.js';

export const FLUJO = ['Borrador', 'En revisión', 'Devuelto', 'Aprobado', 'Publicado'];
const TONO = { 'Borrador': '', 'En revisión': 'warn', 'Devuelto': 'bad', 'Aprobado': 'info', 'Publicado': 'ok' };
export const flujoBadge = f => badge(flujoNombre(f), TONO[f] || '');
export const ESTADOS = ['Público', 'Restringido', 'Borrador'];
export const CHECKLIST = [
  ['Alineación estratégica', 'El contenido refleja la misión, visión y valores del grupo.'],
  ['Giro del grupo', 'La información es congruente con el giro y la operación del grupo.'],
  ['Precisión del contenido', 'La información técnica y operativa es correcta y está actualizada.'],
  ['Confidencialidad', 'No se incluye información confidencial, sensible o de uso restringido.'],
  ['Calidad y claridad', 'El contenido es claro, completo y adecuado para el público objetivo.'],
  ['Cumplimiento normativo', 'El curso cumple con normativas internas y regulatorias aplicables, cuando corresponda.'],
];
const FLUJO_ACC = /^(Curso registrado|Enviado a revisión|Regresó a desarrollo|Aprobado por|Devuelto con|Publicado en Coursebox)/;
const F = { q: '', area: '', estado: '', flujo: '', tipo: '', vista: 'cb' }; // vista: cb = en Coursebox, plan = planeados
const tieneFicha = c => S.fichas.some(f => f.id === c.id);
export const fichaBadge = c => tieneFicha(c) ? badge('En el portal', 'ok') : c.fichaMatriz ? `<span class="badge info" data-tip="La matriz anterior indica que tiene ficha técnica; falta capturarla en el portal" tabindex="0">Fuera del portal</span>` : badge('Sin ficha', 'warn');
const areasCat = () => [...new Set(S.cursos.map(c => c.area).filter(Boolean))].sort();
// personas cuyo puesto está entre los destinatarios del curso
export const destinatarios = c => (c.puestos || []).length ? S.personas.filter(p => p.puesto && c.puestos.some(x => norm(x) === norm(p.puesto))) : [];

export function cursos(el) {
  const puedeCrear = esAdmin() || ['gerente', 'experto'].includes(S.me.rol);
  const abierto = /^#cursos\/(.+)/.exec(location.hash), cA = abierto && S.cursos.find(x => x.id === decodeURIComponent(abierto[1]));
  if (cA) F.vista = planeado(cA) ? 'plan' : 'cb'; else if (!abierto) F.vista = /[?&]v=planeados/.test(location.hash) ? 'plan' : 'cb';
  const PL = F.vista === 'plan', mios = S.cursos.filter(c => enAlcance(c.area)), nPlan = mios.filter(planeado).length;
  el.innerHTML = `<div class="page-title"><div><h2>Cursos</h2><p class="lead">Catálogo de cursos: estado en Coursebox, avance del flujo de aprobación, a quién van dirigidos y quiénes están inscritos. ${puedeCrear ? 'Cambia las horas directo en la tabla: se guarda al instante y queda en el historial. El estado en Coursebox se lee de Coursebox cada mañana. Pulsa el nombre para ver todo el detalle.' : 'El estado en Coursebox se lee de Coursebox cada mañana. Pulsa un curso para ver su detalle.'}</p></div>
    <div class="actions" style="margin:0">${puedeCrear ? '<button class="btn" id="nuevo">Nuevo curso</button>' : ''}${esAdmin() ? '<button class="btn secondary" id="cbComp">Traer cambios de Coursebox</button><button class="btn secondary" id="cbAct">Enviar horas a Coursebox</button>' : ''}<button class="btn secondary" id="xls">Descargar matriz</button></div></div>
    <div id="sinCat"></div>
    <div class="vista-cur"><div class="seg big" role="group" aria-label="Qué cursos ver"><button type="button" data-vista="cb" aria-pressed="${!PL}">En Coursebox <b>${fN(mios.length - nPlan)}</b></button><button type="button" data-vista="plan" aria-pressed="${PL}">Planeados <b>${fN(nPlan)}</b></button></div>
      <p class="hint">${PL ? 'Cursos del catálogo del portal que aún no existen en Coursebox. Cuando se crean allá, pasan solos a “En Coursebox” con la consulta de cada mañana; desde ahí entran al flujo de aprobación.' : 'Cursos que ya existen en Coursebox: cuentan en Inicio, Aprobación y Fichas técnicas.'}</p></div>
    <div class="toolbar">
      <label class="fld grow"><span class="label">Buscar</span><input type="search" id="q" placeholder="Código o nombre" value="${esc(F.q)}"></label>
      <details class="filtros-mas" id="fmas"><summary>Filtros${[F.area, F.estado, F.flujo, F.tipo].filter(Boolean).length ? ` (${[F.area, F.estado, F.flujo, F.tipo].filter(Boolean).length})` : ''}</summary><div class="filtros-in">
      <label class="fld"><span class="label">Área del curso</span><select id="fa"><option value="">Todas</option>${opts(areasCat().map(a => [a, a + ' · ' + areaNombre(a)]), F.area)}</select></label>
      <label class="fld" ${PL ? 'hidden' : ''}><span class="label">Estado en Coursebox</span><select id="fe"><option value="">Todos</option>${opts(ESTADOS, F.estado)}<option value="activo" ${F.estado === 'activo' ? 'selected' : ''}>Activos (Público o Restringido)</option></select></label>
      <label class="fld" ${PL ? 'hidden' : ''}><span class="label">Etapa de aprobación</span><select id="ff"><option value="">Todas</option>${opts(FLUJO.map(f => [f, flujoNombre(f)]), F.flujo)}</select></label>
      <label class="fld"><span class="label">Tipo</span><select id="ft"><option value="">Todos</option>${opts(['Normativo', 'No Normativo'], F.tipo)}</select></label>
    </div></details><button type="button" class="btn ghost s limpiar-f" id="clrF" hidden>Limpiar filtros</button></div>
    <div class="panel-s"><div id="tabla"></div></div>`;
  if (matchMedia('(min-width:761px)').matches || [F.area, F.estado, F.flujo, F.tipo].some(Boolean)) $('#fmas').open = true;
  const draw = () => {
    const q = norm(F.q); $('#clrF').hidden = ![F.q, F.area, F.tipo, ...(PL ? [] : [F.estado, F.flujo])].some(Boolean);
    const rows = mios.filter(c => planeado(c) === PL && (!q || norm(c.codigo + ' ' + c.nombre).includes(q)) && (!F.area || c.area === F.area)
      && (PL || !F.estado || (F.estado === 'activo' ? c.estado !== 'Borrador' : c.estado === F.estado)) && (PL || !F.flujo || (c.flujo || 'Borrador') === F.flujo) && (!F.tipo || c.tipo === F.tipo))
      .map(c => ({ c, r: resumenCurso(c), d: destinatarios(c).length }));
    const R = puedeCrear;
    table($('#tabla'), rows, [
      { k: 'curso', l: 'Curso', v: x => x.c.codigo + ' ' + x.c.nombre, html: x => `<span class="code">${esc(x.c.codigo)}</span><button class="cname-btn" data-id="${esc(x.c.id)}">${esc(x.c.nombre)}</button>` },
      { k: 'area', l: 'Área y tipo', v: x => x.c.area + (x.c.tipo || ''), html: x => `${esc(x.c.area)}${x.c.tipo ? `<br><small class="muted">${esc(x.c.tipo)}</small>` : ''}` },
      ...(PL ? [] : [{ k: 'estado', l: 'Coursebox', v: x => x.c.estado, html: x => estadoBadge(x.c.estado) },
      { k: 'flujo', l: 'Aprobación', v: x => FLUJO.indexOf(x.c.flujo || 'Borrador'), html: x => flujoBadge(x.c.flujo) + (incongruencia(x.c) ? ' ' + incongruenciaBadge(x.c) : '') }]),
      { k: 'dur', l: 'Horas', num: 1, v: x => x.c.duracion ?? -1, html: x => R && puedeEditarCurso(x.c) ? `<input class="inl num" type="number" min="0" step="0.5" data-dur="${esc(x.c.id)}" value="${x.c.duracion ?? ''}" aria-label="Horas de ${esc(x.c.nombre)}">` : x.c.duracion == null ? '<span class="muted">—</span>' : fN(x.c.duracion) },
      { k: 'ficha', l: 'Ficha', cls: 'opt', v: x => tieneFicha(x.c) ? 2 : x.c.fichaMatriz ? 1 : 0, html: x => fichaBadge(x.c) },
      { k: 'dest', l: 'Puestos destinatarios', num: 1, cls: 'opt', v: x => (x.c.puestos || []).length, html: x => (x.c.puestos || []).length ? `<span data-tip="${esc(esc(resumenDest(x.c)))}" tabindex="0" aria-label="${pl(x.c.puestos.length, 'puesto', 'puestos')}. ${esc(resumenDest(x.c).replace(/\n/g, '. '))}">${fN(x.c.puestos.length)}</span>` : '<span class="muted">—</span>' },
      ...(PL ? [] : [{ k: 'ins', l: 'Inscritos · terminado', num: 1, v: x => x.r.inscritos, html: x => x.r.inscritos ? `${fN(x.r.inscritos)}<br><small class="muted">${fP(x.r.terminados / x.r.inscritos)}</small>` : '<span class="muted">—</span>' }]),
    ], { empty: PL && !nPlan ? 'No hay cursos planeados: todos los del catálogo ya están en Coursebox.' : S.cursos.length ? 'Ningún curso coincide con los filtros.' : (esAdmin() ? 'Aún no hay cursos. Agrégalos con Nuevo curso o con Traer cambios de Coursebox.' : 'Aún no hay cursos. Un administrador debe darlos de alta.'), onClick: e => { const b = e.target.closest('[data-id]'); if (b) abrirCurso(b.dataset.id); } });
  };
  draw();
  el.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.dur) {
      const c = { ...S.cursos.find(x => x.id === t.dataset.dur) }, v = t.value === '' ? null : +t.value;
      if (v != null && (isNaN(v) || v < 0)) { toast('Horas no válidas.', true); t.value = c.duracion ?? ''; return; }
      if (v === c.duracion) return;
      const antes = c.duracion; c.duracion = v;
      if (await guardar(c, `Horas: ${antes ?? '—'} → ${v ?? '—'}`, {}, true)) {
        t.classList.add('saved'); setTimeout(() => t.classList.remove('saved'), 1200);
        toast(`Horas de ${c.codigo || c.nombre}: ${antes ?? '—'} → ${v ?? '—'}.`, false, { label: 'Deshacer', fn: async () => { const d = { ...S.cursos.find(x => x.id === c.id), duracion: antes }; if (await guardar(d, `Horas: ${v ?? '—'} → ${antes ?? '—'} (deshecho)`, {}, true)) { const i = document.querySelector(`[data-dur="${CSS.escape(c.id)}"]`); if (i) i.value = antes ?? ''; } } });
      }
    }
  });
  el.addEventListener('click', async e => {
    const vb = e.target.closest('[data-vista]'); if (vb) { F.vista = vb.dataset.vista; history.replaceState(null, '', F.vista === 'plan' ? '#cursos?v=planeados' : '#cursos'); rerender(); return; }
  });
  const bind = (id, k) => $('#' + id).addEventListener('input', e => { F[k] = e.target.value; draw(); });
  bind('q', 'q'); bind('fa', 'area'); bind('fe', 'estado'); bind('ff', 'flujo'); bind('ft', 'tipo');
  $('#clrF').onclick = () => { Object.assign(F, { q: '', area: '', estado: '', flujo: '', tipo: '' }); rerender(); };
  if ($('#nuevo')) $('#nuevo').onclick = () => abrirCurso(null);
  $('#xls').onclick = exportarMatriz;
  if ($('#cbComp')) $('#cbComp').onclick = () => compararCoursebox();
  if ($('#cbAct')) $('#cbAct').onclick = actualizarCoursebox;
  if (esAdmin() && IX.sinCatalogo.length) {
    $('#sinCat').innerHTML = `<details class="box msg warn"><summary>${IX.sinCatalogo.length} cursos del reporte de Coursebox no están en el catálogo</summary>
      <ul class="list-plain">${IX.sinCatalogo.map((s, i) => `<li><span><span class="code">${esc(s.codigo || 'sin código')}</span>${esc(s.nombre)} · ${fN(s.filas)} inscritos</span><button class="btn secondary s" data-add="${i}">Agregar al catálogo</button></li>`).join('')}</ul></details>`;
    $('#sinCat').onclick = async e => { const b = e.target.closest('[data-add]'); if (!b) return; const s = IX.sinCatalogo[+b.dataset.add];
      // estado, horas e id salen de la consulta diaria; si no aparece ahí, entra como borrador para revisarlo
      const x = (S.fotoCB?.datos?.cursos || []).find(y => { const sp = splitCodigo(y.nombre); return (s.codigo && sp.codigo === s.codigo.toUpperCase()) || norm(sp.nombre) === norm(s.nombre) || norm(y.nombre) === norm(s.nombre); });
      const est = x ? estadoCB(x) : 'Borrador';
      const c = nuevoCurso({ id: cursoId(s.codigo, s.nombre), codigo: s.codigo, nombre: s.nombre, area: areaDeCodigo(s.codigo), estado: est, flujo: est === 'Borrador' ? 'Borrador' : 'Publicado', duracion: s.duracion || numH(x?.horas), ...(x ? { cbId: x.id } : {}) });
      await guardar(c, `Agregado al catálogo desde el reporte de Coursebox${x ? ` (en Coursebox: ${est})` : ' (no apareció en la consulta diaria: revisa su estado)'}`); };
  }
  const m = /#cursos\/(.+)/.exec(location.hash); if (m) { const id = decodeURIComponent(m[1]); if (id === 'nuevo') { if (puedeCrear) abrirCurso(null); } else if (id === 'coursebox') { if (esAdmin()) compararCoursebox(); } else abrirCurso(id); }
}

const estadoBadge = (e, pre) => badge((pre ? 'Coursebox: ' : '') + (e || 'Borrador'), e === 'Público' ? 'ok' : e === 'Restringido' ? 'info' : '');
function resumenDest(c) {
  const P = S.config.puestos || [], g = new Map();
  (c.puestos || []).forEach(p => { const k = P.find(x => x.puesto === p)?.grupo || 'Otros'; if (!g.has(k)) g.set(k, []); g.get(k).push(p); });
  return [...g].map(([k, l]) => { const tot = P.filter(x => x.grupo === k).length; return `${k}: ${tot && l.length === tot ? 'todo el grupo' : l.length + ' puesto' + (l.length === 1 ? '' : 's')}`; }).join('\n');
}

// estado en Coursebox y etapa del flujo que no cuadran: activo sin estar Publicado en el flujo, o Publicado y en borrador
export const incongruencia = c => !planeado(c) && ((c.estado && c.estado !== 'Borrador' && (c.flujo || 'Borrador') !== 'Publicado') || (c.flujo === 'Publicado' && (c.estado || 'Borrador') === 'Borrador'));
const incongruenciaBadge = c => `<span class="badge warn" data-tip="${esc(c.flujo === 'Publicado' ? 'El flujo dice Publicado, pero en Coursebox está en Borrador.' : `Ya está ${c.estado} en Coursebox, pero el flujo de aprobación va en ${flujoNombre(c.flujo)}.`)}" tabindex="0">No coincide</span>`;

async function guardar(c, accion, extra = {}, quieto = false) {
  if (accion) c.historial = [...(c.historial || []), { fecha: new Date().toISOString(), por: S.me.email, nombre: S.me.nombre || '', accion, ...extra }];
  try { await store.save('gc_cursos', c); const i = S.cursos.findIndex(x => x.id === c.id); i >= 0 ? S.cursos[i] = c : S.cursos.push(c); indexar(); toast('Curso guardado.'); if (!quieto) rerender(); return true; }
  catch (e) { toast('No se pudo guardar: ' + e.message, true); return false; }
}

export function abrirCurso(id, pane = 'datos') {
  const c0 = id ? S.cursos.find(c => c.id === id) : nuevoCurso({ area: (S.me.areas || [])[0] || '' });
  if (!c0) return toast('No encontré ese curso.', true);
  const c = JSON.parse(JSON.stringify(c0)), edit = !id || puedeEditarCurso(c), r = resumenCurso(c), dest = destinatarios(c);
  const inscritos = new Set(r.filas.map(f => (f.e || '').toLowerCase())), faltan = dest.filter(p => !inscritos.has(p.email));
  let puestos = [...(S.config.puestos || [])]; const grupos = [...new Set(puestos.map(p => p.grupo))];
  const extraCurso = (c.puestosArea || []).filter(x => !puestos.some(p => p.puesto === x.puesto)); puestos = [...puestos, ...extraCurso];
  const otros = (c.puestos || []).filter(p => !puestos.some(x => x.puesto === p));
  let selP = new Set((c.puestos || []).filter(p => puestos.some(x => x.puesto === p)));
  const dis = edit ? '' : 'disabled';
  let sucio = false;
  const PANES = id ? [['datos', 'Datos'], ['flujo', 'Flujo e historial'], ['inscritos', `Inscritos (${fN(r.inscritos)})`]] : [];
  if (!PANES.some(x => x[0] === pane)) pane = 'datos';
  const tabsHtml = PANES.length ? `<div class="dr-tabs" role="tablist" aria-label="Secciones del curso">${PANES.map(([k, t]) => `<button type="button" role="tab" id="tab-${k}" aria-controls="pane-${k}" aria-selected="${k === pane}" tabindex="${k === pane ? 0 : -1}" data-pane="${k}">${t}</button>`).join('')}</div>` : '';
  const paneAttr = k => PANES.length ? `id="pane-${k}" role="tabpanel" aria-labelledby="tab-${k}" ${k === pane ? '' : 'hidden'}` : '';
  // la dirección conserva el módulo desde el que se abrió (Cursos o Aprobación)
  const base = /^#aprobacion/.test(location.hash) ? 'aprobacion' : 'cursos';
  if (id) history.replaceState(null, '', `#${base}/${encodeURIComponent(id)}`);
  openDrawer(id ? c.nombre : 'Nuevo curso', id ? `${esc(c.codigo)} · ${flujoBadge(c.flujo)} · <b>${fN(r.inscritos)}</b> ${r.inscritos === 1 ? 'inscrito' : 'inscritos'}, <b>${fN(r.terminados)}</b> ${r.terminados === 1 ? 'terminado' : 'terminados'}` : 'Regístralo aquí; queda en Planeados. Luego créalo en Coursebox como borrador y, cuando aparezca en En Coursebox, envíalo a revisión.', `
    ${tabsHtml}<div ${paneAttr('datos')}>
    <form id="fc" class="stack-v">
      <div class="form-grid">
        <label class="fld"><span class="label">Código</span><input id="c-cod" value="${esc(c.codigo)}" placeholder="CUN-OPS-10" ${id && !esAdmin() ? 'disabled' : dis}></label>
        <label class="fld"><span class="label">Revisión</span><input id="c-rev" value="${esc(c.revision || 'Original')}" ${dis}></label>
        <label class="fld full"><span class="label">Nombre del curso</span><input id="c-nom" value="${esc(c.nombre)}" required ${dis}></label>
        <label class="fld"><span class="label">Área del curso</span><select id="c-area" ${dis}>${opts([['', 'Sin área'], ...[...new Set([...areasCat(), ...(S.me.areas || []), 'OPS', 'SEC', 'SEI', 'RH', 'GEN'])].sort().map(a => [a, a + ' · ' + areaNombre(a)])], c.area)}</select></label>
        <label class="fld"><span class="label">Tipo</span><select id="c-tipo" ${dis}>${opts(['Normativo', 'No Normativo'], c.tipo)}</select></label>
        <label class="fld"><span class="label">Duración (horas)</span><span class="stepper"><button type="button" data-step="-0.5" ${dis} aria-label="Media hora menos">−</button><input id="c-dur" type="number" min="0" step="0.5" value="${c.duracion ?? ''}" ${dis}><button type="button" data-step="0.5" ${dis} aria-label="Media hora más">+</button></span><span class="hint">Es la única duración del curso: la usan la ficha técnica, los correos y Horas.${esAdmin() ? ' Para enviarla a Coursebox usa <b>Enviar horas a Coursebox</b>.' : ''}</span></label>
        <div class="fld full"><span class="label">Estado en Coursebox</span><div>${id && !planeado(c) ? estadoBadge(c.estado) : '<span class="muted">Aún no existe en Coursebox</span>'}${incongruencia(c) ? ' ' + incongruenciaBadge(c) : ''}</div>
          <span class="hint">${id ? 'Se lee de Coursebox cada mañana: para cambiarlo, cámbialo en Coursebox.' : 'Queda en Planeados hasta que lo crees en Coursebox; la consulta de cada mañana lo detecta (o pulsa Traer cambios de Coursebox).'}</span></div>
      </div>
      <div class="dest"><div class="dest-h"><span class="label">Puestos destinatarios</span><span class="hint" id="dest-n"></span></div>
        <div class="dest-areas" id="dest-areas"></div>
        ${edit ? `<details class="box" id="dest-add"><summary>Agregar grupo de puestos o puesto${esAdmin() ? '' : ' (solo para este curso)'}</summary>
          <div class="form-grid" style="margin-top:10px"><label class="fld"><span class="label">Grupo de puestos</span><input id="na-g" list="dl-grp" placeholder="Existente o nuevo"><datalist id="dl-grp">${grupos.map(g => `<option value="${esc(g)}">`).join('')}</datalist></label>
          <label class="fld"><span class="label">Puesto(s), separados por coma</span><input id="na-p" placeholder="p. ej. Técnico de Mantenimiento"></label></div>
          <div class="actions"><button class="btn secondary s" type="button" id="na-ok">Agregar y seleccionar</button></div>
          <p class="hint">${esAdmin() ? 'Queda disponible para todos los cursos (Configuración › Áreas y grupos de puestos).' : 'Se guarda en este curso; pide al Administrador que lo agregue al catálogo.'}</p></details>` : ''}
        <label class="fld" style="margin-top:10px"><span class="label">Otros destinatarios (separados por coma)</span><input id="c-otros" value="${esc(otros.join(', '))}" placeholder="p. ej. Todo el personal de la Gerencia" ${dis}></label>
      </div>
      <label class="fld"><span class="label">Notas</span><textarea id="c-notas" ${dis}>${esc(c.notas || '')}</textarea></label>
      ${edit ? `<div class="actions form-foot"><button class="btn" type="submit">${id ? 'Guardar cambios' : 'Registrar curso'}</button><span class="hint" id="c-sucio" aria-live="polite"></span></div>` : ''}
    </form>
    ${id && esAdmin() && !planeado(c0) && !enCB(c0) ? '<p class="hint">Este curso cuenta como En Coursebox, pero aún no se vincula con su curso en la plataforma (se busca por nombre). Pulsa <b>Traer cambios de Coursebox</b>; si el nombre no coincide, iguálalo para poder editarlo e inscribir desde aquí.</p>' : ''}
    ${id && esAdmin() && enCB(c0) ? `<div class="cb-ed"><div><b>En Coursebox</b><span class="hint">Nombre, descripción, duración y objetivos que ven los participantes.</span></div><button class="btn secondary s" type="button" id="c-cbed">Editar en Coursebox</button></div>` : ''}
    ${id && esAdmin() ? `<details class="box zona-del"><summary>Eliminar del catálogo</summary><p class="hint">Quita el curso del catálogo del portal. No cambia nada en Coursebox ni borra las horas ya registradas.</p><div class="actions"><button class="btn danger s" type="button" id="c-del">Eliminar del catálogo</button></div></details>` : ''}
    </div>
    ${id ? `
    <section ${paneAttr('flujo')}><h3 class="sr-only">Flujo de aprobación</h3><ol class="flujo">${FLUJO.filter(f => f !== 'Devuelto' || c.flujo === 'Devuelto').map(f => `<li class="${f === (c.flujo || 'Borrador') ? 'on' : FLUJO.indexOf(f) < FLUJO.indexOf(c.flujo || 'Borrador') && f !== 'Devuelto' ? 'done' : ''}">${flujoNombre(f)}</li>`).join('')}</ol>
      <div class="actions">${accionesFlujo(c)}${puedeVer('fichas') ? `<a class="btn secondary s" href="#fichas/${encodeURIComponent(c.id)}">${tieneFicha(c) ? 'Ver ficha técnica' : 'Crear ficha técnica'}</a>` : ''}${puedeVer('correos') ? `<button class="btn secondary s" data-correo="lanzamiento">Correo de lanzamiento</button>` : ''}</div>
      ${(c.historial || []).length ? `<ul class="hist">${[...c.historial].reverse().map(h => `<li><b>${esc(accionLegible(h.accion))}</b>${h.comentario ? ': ' + esc(h.comentario) : ''}<small>${fDate(h.fecha)} · ${esc(h.nombre || h.por)}</small></li>`).join('')}</ul>` : ''}
    </section>
    <div ${paneAttr('inscritos')}><section><h3 class="sr-only">Inscritos</h3>
      ${esAdmin() && enCB(c0) ? `<div class="actions ins-acc" style="margin-top:0"><button type="button" class="btn secondary s" id="c-insc">Inscribir personas</button>${r.inscritos ? '<button type="button" class="btn ghost s" id="c-baja" disabled>Dar de baja</button><span class="hint" id="c-nsel"></span>' : ''}</div>` : ''}
      ${r.inscritos ? `<div id="t-ins"></div>` : '<p class="hint">Sin inscripciones en el reporte de Coursebox.</p>'}
    </section>
    ${dest.length ? `<section class="sec"><h3>Personas de los puestos destinatarios sin inscribir (${fN(faltan.length)} de ${fN(dest.length)})</h3>
      ${faltan.length ? `<ul class="list-plain">${faltan.slice(0, 60).map(p => `<li><span>${esc(nombreCompleto(p))}<br><small class="muted">${esc(p.puesto)} · ${esc(p.email)}</small></span></li>`).join('')}</ul><div class="actions">${esAdmin() && enCB(c0) ? '<button class="btn s" type="button" id="c-falt">Inscribir a los que faltan</button>' : ''}${puedeVer('correos') ? '<button class="btn secondary s" data-correo="invitacion">Correo de invitación a los que faltan</button>' : ''}</div>` : '<p class="hint">Todas están inscritas.</p>'}</section>` : ''}</div>` : ''}`,
    body => {
      const marcar = () => { if (sucio) return; sucio = true; const s = $('#c-sucio', body); if (s) s.textContent = 'Cambios sin guardar'; };
      const fc = $('#fc', body); fc.addEventListener('input', marcar); fc.addEventListener('change', marcar);
      const tabs = $$('[role=tab]', body), ver = k => { tabs.forEach(t => { const on = t.dataset.pane === k; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; $('#pane-' + t.dataset.pane, body).hidden = !on; }); };
      tabs.forEach((t, i) => { t.onclick = () => ver(t.dataset.pane);
        t.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = tabs[(i + d + tabs.length) % tabs.length]; ver(n.dataset.pane); n.focus(); }; });
      const drawDest = () => {
        const gs = [...new Set(puestos.map(p => p.grupo))];
        $('#dest-areas', body).innerHTML = gs.length ? gs.map(g => { const l = puestos.filter(p => p.grupo === g), n = l.filter(p => selP.has(p.puesto)).length;
          return `<details class="area-b ${n ? 'on' : ''}" ${n && n < l.length ? 'open' : ''}><summary><label class="check" onclick="event.stopPropagation()"><input type="checkbox" data-area="${esc(g)}" ${n === l.length ? 'checked' : ''} ${dis}><b>${esc(g || 'Sin grupo')}</b></label><span class="cnt">${n ? (n === l.length ? 'Todo el grupo' : n + ' de ' + l.length) : l.length + ' puestos'}</span></summary>
            <div class="area-p">${l.map(p => `<label class="check"><input type="checkbox" data-p="${esc(p.puesto)}" ${selP.has(p.puesto) ? 'checked' : ''} ${dis}>${esc(p.puesto)}</label>`).join('')}</div></details>`; }).join('') : '<p class="hint">Aún no hay grupos de puestos: agrégalos abajo.</p>';
        $$('[data-area]', body).forEach(i => { const l = puestos.filter(p => p.grupo === i.dataset.area), n = l.filter(p => selP.has(p.puesto)).length; i.indeterminate = n > 0 && n < l.length; });
        const na = new Set(puestos.filter(p => selP.has(p.puesto)).map(p => p.grupo)).size;
        $('#dest-n', body).textContent = selP.size ? `${selP.size} puesto${selP.size === 1 ? '' : 's'} en ${na} grupo${na === 1 ? '' : 's'}` : 'Ningún puesto seleccionado';
      };
      drawDest();
      body.addEventListener('change', e => {
        const t = e.target;
        if (t.dataset.area != null) { puestos.filter(p => p.grupo === t.dataset.area).forEach(p => t.checked ? selP.add(p.puesto) : selP.delete(p.puesto)); drawDest(); }
        else if (t.dataset.p != null) { t.checked ? selP.add(t.dataset.p) : selP.delete(t.dataset.p); drawDest(); }
      });
      const naOk = $('#na-ok', body); if (naOk) naOk.onclick = async () => {
        const g = $('#na-g', body).value.trim(), ps = $('#na-p', body).value.split(',').map(x => x.trim()).filter(Boolean);
        if (!g || !ps.length) return toast('Escribe el grupo de puestos y al menos un puesto.', true);
        const nuevos = ps.filter(x => !puestos.some(p => norm(p.puesto) === norm(x))).map(x => ({ grupo: g, puesto: x }));
        ps.forEach(x => selP.add(puestos.find(p => norm(p.puesto) === norm(x))?.puesto || x));
        puestos = [...puestos, ...nuevos];
        if (nuevos.length && esAdmin()) { try { await store.setConfig('puestos', [...(S.config.puestos || []), ...nuevos]); toast(`${nuevos.length} puesto${nuevos.length === 1 ? '' : 's'} agregado${nuevos.length === 1 ? '' : 's'} al catálogo.`); } catch (x) { toast(x.message, true); } }
        else if (nuevos.length) c.puestosArea = [...(c.puestosArea || []), ...nuevos];
        $('#na-g', body).value = ''; $('#na-p', body).value = ''; $('#dest-add', body).open = false; drawDest(); marcar();
      };
      body.addEventListener('click', async e => {
        const st = e.target.closest('[data-step]'); if (st) { const i = $('#c-dur', body); i.value = Math.max(0, (+i.value || 0) + +st.dataset.step); marcar(); return; }
      });
      // inscritos: una línea por persona, filtrable por estado
      const selB = new Set(), puedeB = esAdmin() && enCB(c0);
      const nsel = () => { const b = $('#c-baja', body); if (!b) return; b.disabled = !selB.size; b.textContent = selB.size ? `Dar de baja (${fN(selB.size)})` : 'Dar de baja'; $('#c-nsel', body).textContent = selB.size ? '' : 'Marca a las personas en la lista.'; };
      if (r.inscritos) { let fe = '';
        const ORD = { S: 0, P: 1, T: 2 }, lista = [...r.filas].sort((a, b) => ORD[estadoFila(a)] - ORD[estadoFila(b)] || a.p - b.p || col.compare(a.n, b.n));
        const pinta = () => { const l = lista.filter(f => !fe || estadoFila(f) === fe);
          $('#t-ins', body).innerHTML = `<div class="seg" role="group" aria-label="Filtrar inscritos por estado">${[['', 'Todos', r.inscritos], ['T', 'Terminado', r.terminados], ['P', 'En progreso', r.progreso], ['S', 'Sin iniciar', r.sin]].map(([k, t, n]) => `<button type="button" data-fe="${k}" aria-pressed="${fe === k}">${t} <b>${fN(n)}</b></button>`).join('')}</div>
            <ul class="ins-list${puedeB ? ' con-sel' : ''}">${l.slice(0, 400).map(f => { const e = estadoFila(f), em = (f.e || '').toLowerCase(); return `<li>${puedeB ? `<span>${em ? `<input type="checkbox" data-bsel="${esc(em)}" ${selB.has(em) ? 'checked' : ''} aria-label="Seleccionar ${esc(f.n)}">` : ''}</span>` : ''}<span class="in-n">${esc(f.n.replace(/\s+-\s+ASUR$/i, ''))}<small>${esc(f.e)}</small></span><span class="in-e">${badge(EST[e], { T: 'ok', P: 'warn', S: '' }[e])}</span><span class="in-p">${fP(f.p)}</span><span class="in-f">${f.fin ? fDate(f.fin) : ''}</span></li>`; }).join('')}</ul>${l.length > 400 ? `<p class="hint">Se muestran 400 de ${fN(l.length)}.</p>` : ''}`; };
        pinta(); nsel(); $('#t-ins', body).addEventListener('click', e => { const b = e.target.closest('[data-fe]'); if (b) { fe = b.dataset.fe; pinta(); } });
        $('#t-ins', body).addEventListener('change', e => { const x = e.target.closest('[data-bsel]'); if (x) { x.checked ? selB.add(x.dataset.bsel) : selB.delete(x.dataset.bsel); nsel(); } }); }
      const cv = S.cursos.find(x => x.id === c.id) || c0;
      const bI = $('#c-insc', body); if (bI) bI.onclick = () => abrirInscribir(cv);
      const bF = $('#c-falt', body); if (bF) bF.onclick = () => abrirInscribir(cv, faltan.map(p => p.email));
      const bB = $('#c-baja', body); if (bB) bB.onclick = () => abrirBaja(cv, [...selB]);
      const bE = $('#c-cbed', body); if (bE) bE.onclick = () => { if (sucio && !confirm('Hay cambios sin guardar en Datos. ¿Continuar sin guardarlos?')) return; sucio = false; editarEnCoursebox(cv); };
      $('#fc', body).addEventListener('submit', async e => {
        e.preventDefault();
        const cod = $('#c-cod', body).value.trim().toUpperCase(), nom = $('#c-nom', body).value.trim();
        if (!nom) return toast('Falta el nombre.', true);
        c.codigo = cod; c.nombre = nom; c.revision = $('#c-rev', body).value.trim() || 'Original'; c.area = $('#c-area', body).value || areaDeCodigo(cod);
        c.tipo = $('#c-tipo', body).value; const d = $('#c-dur', body).value; c.duracion = d === '' ? null : +d;
        const vivo = id && S.cursos.find(x => x.id === id); if (vivo) { c.estado = vivo.estado; c.flujo = vivo.flujo; c.historial = vivo.historial; c.publicado = vivo.publicado; }
        if (!id) c.estado = 'Borrador';
        c.puestos = [...puestos.filter(p => selP.has(p.puesto)).map(p => p.puesto), ...$('#c-otros', body).value.split(',').map(s => s.trim()).filter(Boolean)];
        if (c.puestosArea) c.puestosArea = c.puestosArea.filter(x => c.puestos.includes(x.puesto));
        c.notas = $('#c-notas', body).value;
        if (!id) { c.id = cursoId(cod, nom); if (S.cursos.some(x => x.id === c.id)) return toast('Ya existe un curso con ese código.', true); if (!esAdmin() && !(S.me.areas || []).includes(c.area)) return toast('Solo puedes crear cursos de tus áreas: ' + (S.me.areas || []).join(', '), true); }
        if ((!id || cod !== (c0.codigo || '').toUpperCase()) && !confirmarCodigo(cod, c.id)) return;
        const cambioDur = id && (c0.duracion ?? null) !== (c.duracion ?? null);
        if (!await guardar(c, id ? (cambioDur ? `Horas: ${c0.duracion ?? '—'} → ${c.duracion ?? '—'}` : null) : 'Curso registrado (en desarrollo)', {}, true)) return;
        sucio = false;
        if (!id) { history.replaceState(null, '', '#cursos/' + encodeURIComponent(c.id)); toast(planeado(c) ? 'Curso registrado en Planeados. Siguiente paso: créalo en Coursebox como borrador.' : 'Curso registrado.'); rerender(); return abrirCurso(c.id); }
        closeDrawer(true); rerender();
      });
      const del = $('#c-del', body); if (del) del.onclick = async () => { if (!armar(del, 'Pulsa otra vez para eliminar')) return; await store.del('gc_cursos', c.id); S.cursos = S.cursos.filter(x => x.id !== c.id); indexar(); closeDrawer(true); rerender(); toast('Curso eliminado del catálogo.'); };
      body.addEventListener('click', e => {
        const b = e.target.closest('[data-flujo]'); if (b) { if (sucio && !confirm('Hay cambios sin guardar en Datos. ¿Continuar sin guardarlos?')) return; sucio = false; const v = S.cursos.find(x => x.id === c.id); return accionFlujo(v ? JSON.parse(JSON.stringify(v)) : c, b.dataset.flujo); }
        const m = e.target.closest('[data-correo]'); if (m) { sessionStorage.setItem('gc-correo-preset', JSON.stringify({ tipo: m.dataset.correo, cursos: [c.id], faltan: m.dataset.correo === 'invitacion' ? faltan.map(p => p.email) : null })); location.hash = 'correos'; }
      });
    }, { guard: () => !sucio || confirm('Hay cambios sin guardar en el curso. ¿Cerrar sin guardar?'),
      onClose: () => { if (location.hash.startsWith(`#${base}/`)) history.replaceState(null, '', '#' + base + (base === 'cursos' && F.vista === 'plan' ? '?v=planeados' : '')); } });
}
// aviso si el código ya lo usa otro curso (p. ej. dos CUN-OPS-7)
function confirmarCodigo(cod, id) {
  if (!cod || /-X+$/.test(cod)) return true; // CUN-OPS-X = código aún por asignar
  const otro = S.cursos.find(x => x.id !== id && (x.codigo || '').toUpperCase() === cod);
  return !otro || confirm(`El código ${cod} ya lo usa “${otro.nombre}”. ¿Guardar de todos modos con el mismo código?`);
}

// ---------- flujo ----------
// acción directa en la tarjeta de Aprobación, según la etapa y el perfil
function accionTarjeta(c) {
  const f = c.flujo || 'Borrador', rol = S.me.rol, mia = puedeEditarCurso(c), b = (k, t, cls = 'secondary') => `<button class="btn ${cls} s" data-ap="${k}" data-id="${esc(c.id)}">${t}</button>`;
  if (f === 'En revisión' && (rol === 'admin' || rol === 'gerente' && mia)) return b('revisar', 'Revisar', '');
  if (f === 'Aprobado' && rol === 'admin') return b('publicar', 'Publicar', 'ok');
  if (['Borrador', 'Devuelto'].includes(f) && mia) return b('flujo', f === 'Devuelto' ? 'Ver comentarios' : 'Enviar a revisión');
  return '';
}
function accionesFlujo(c) {
  const f = c.flujo || 'Borrador', rol = S.me.rol, mia = puedeEditarCurso(c), b = (k, t, cls = 'secondary') => `<button class="btn ${cls} s" data-flujo="${k}">${t}</button>`;
  const out = [];
  if (planeado(c)) return '<p class="hint" style="margin:0">Primero créalo en Coursebox como borrador. Cuando la consulta lo detecte, pasa a En Coursebox y aquí podrás enviarlo a revisión.</p>';
  if (mia && ['Borrador', 'Devuelto'].includes(f)) out.push(b('enviar', 'Enviar a revisión', ''));
  if ((rol === 'gerente' && mia || rol === 'admin') && f === 'En revisión') out.push(b('revisar', 'Revisar con checklist', ''));
  if (rol === 'admin' && f === 'Aprobado') out.push(b('publicar', 'Publicar', 'ok'));
  if (rol === 'admin' && f === 'Publicado') out.push(b('reabrir', 'Nueva revisión (regresar a desarrollo)'));
  return out.join('');
}
async function accionFlujo(c, k) {
  if (k === 'enviar') {
    if (!S.fichas.some(f => f.id === c.id) && !await confirmar('Este curso aún no tiene ficha técnica, que el procedimiento pide al Experto. ¿Enviarlo a revisión de todos modos?', 'Enviar sin ficha')) return;
    c.flujo = 'En revisión'; if (await guardar(c, 'Enviado a revisión del gerente')) ofrecerCorreo(c, 'revision');
  } else if (k === 'revisar') revisar(c);
  else if (k === 'publicar') publicar(c);
  else if (k === 'reabrir') { c.flujo = 'Borrador'; await guardar(c, 'Regresó a desarrollo para una nueva revisión'); abrirCurso(c.id, 'flujo'); }
}
function ofrecerCorreo(c, tipo) {
  abrirCurso(c.id, 'flujo');
  if (!puedeVer('correos')) { // sin módulo de Correos: aviso sencillo desde su propio programa de correo
    const asunto = { revision: 'Curso para revisión', aprobado: 'Aprobación de publicación', devuelto: 'Curso devuelto con comentarios', publicado: 'Curso publicado' }[tipo] + `: ${c.codigo} ${c.nombre}`;
    const cuerpo = `Te informo que el curso ${c.codigo} ${c.nombre} quedó en estado "${c.flujo}" en el portal de capacitación.`;
    const m = document.createElement('p'); m.className = 'msg ok';
    m.innerHTML = `Listo. <a href="mailto:?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}">Avisar por correo</a> a quien corresponda.`;
    $('#dr-body').prepend(m); return;
  }
  const t = { revision: 'Avisa al gerente que el curso está listo para revisión.', aprobado: 'Notifica al equipo de administración del portal que el curso está aprobado.', devuelto: 'Envía la retroalimentación al Experto.', publicado: 'Avisa que el curso ya está publicado.' }[tipo];
  const box = document.createElement('div'); box.className = 'msg ok';
  box.innerHTML = `${esc(t)} <button class="btn s" style="margin-left:8px">Generar correo</button>`;
  box.querySelector('button').onclick = () => { sessionStorage.setItem('gc-correo-preset', JSON.stringify({ tipo: 'flujo-' + tipo, cursos: [c.id] })); location.hash = 'correos'; };
  $('#dr-body').prepend(box);
}
function revisar(c) {
  openDrawer('Revisión gerencial', `${esc(c.codigo)} · ${esc(c.nombre)}`, `
    <p class="lead">Valida cada criterio del checklist del procedimiento. Para aprobar deben cumplirse todos; si no, devuelve el curso al Experto con retroalimentación específica.</p>
    <ul class="list-plain checklist">${CHECKLIST.map(([t, d], i) => `<li><label class="check"><input type="checkbox" data-i="${i}"><span><b>${t}</b><br><small class="muted">${d}</small></span></label></li>`).join('')}</ul>
    <label class="fld sec"><span class="label">Comentarios (obligatorios para devolver)</span><textarea id="rv-com"></textarea></label>
    <div class="actions"><button class="btn ok" id="rv-ok" disabled>Aprobar</button><button class="btn danger" id="rv-no">Devolver al Experto</button><button class="btn ghost" id="rv-back">Cancelar</button></div>`, body => {
    const ch = $$('input[type=checkbox]', body), ok = $('#rv-ok', body);
    body.addEventListener('change', () => ok.disabled = !ch.every(x => x.checked));
    $('#rv-back', body).onclick = () => abrirCurso(c.id, 'flujo');
    ok.onclick = async () => { c.flujo = 'Aprobado'; if (await guardar(c, 'Aprobado por el gerente', { comentario: $('#rv-com', body).value.trim(), checklist: ch.map(x => x.checked) })) ofrecerCorreo(c, 'aprobado'); };
    $('#rv-no', body).onclick = async () => { const com = $('#rv-com', body).value.trim(); if (!com) { toast('Escribe la retroalimentación para el Experto.', true); $('#rv-com', body).focus(); return; }
      c.flujo = 'Devuelto'; if (await guardar(c, 'Devuelto con retroalimentación', { comentario: com, checklist: ch.map(x => x.checked) })) ofrecerCorreo(c, 'devuelto'); };
  });
}
function publicar(c) {
  const ap = [...(c.historial || [])].reverse().find(h => h.accion.startsWith('Aprobado'));
  openDrawer('Publicar curso', `${esc(c.codigo)} · ${esc(c.nombre)}`, `
    <p class="msg ${ap ? 'ok' : 'warn'}">${ap ? `Aprobado por ${esc(ap.nombre || ap.por)} el ${fDate(ap.fecha)}.` : 'No hay registro de aprobación del gerente. El procedimiento solo permite publicar cursos con aprobación formal.'}</p>
    <label class="check"><input type="checkbox" id="pb-tec"> Hice la verificación técnica final en Coursebox (contenido, evaluaciones, configuración).</label>
    <p class="hint sec">Hazlo ${c.tipo === 'Normativo' ? '<b>Restringido</b> (es Normativo)' : '<b>Público</b> o <b>Restringido</b>'} en Coursebox. El estado del portal se actualiza solo con la consulta de cada mañana.</p>
    <div class="actions"><button class="btn ok" id="pb-ok" disabled>Marcar como publicado</button><button class="btn ghost" id="pb-back">Cancelar</button></div>`, body => {
    $('#pb-tec', body).onchange = e => $('#pb-ok', body).disabled = !e.target.checked || !ap;
    $('#pb-back', body).onclick = () => abrirCurso(c.id);
    $('#pb-ok', body).onclick = async () => { c.flujo = 'Publicado'; c.publicado = hoy(); if (await guardar(c, 'Publicado en Coursebox')) ofrecerCorreo(c, 'publicado'); };
  });
}

// ---------- vista Aprobación ----------
export function aprobacion(el) {
  const cs = S.cursos.filter(c => enAlcance(c.area) && !planeado(c));
  // solo movimientos del flujo; horas, estado y sincronizaciones quedan en el historial de cada curso
  const reg = cs.flatMap(c => (c.historial || []).filter(h => FLUJO_ACC.test(h.accion || '')).map(h => ({ ...h, curso: c }))).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const DESC = { 'Borrador': 'El Experto lo desarrolla', 'En revisión': 'Espera revisión del Gerente', 'Devuelto': 'Con comentarios del Gerente', 'Aprobado': 'Listo para publicar', 'Publicado': 'Publicado según el flujo' };
  el.innerHTML = `<div class="page-title"><div><h2>Aprobación y publicación</h2><p class="lead">El Experto desarrolla el curso y lo envía a revisión; el Gerente lo revisa con el checklist y lo aprueba o lo devuelve; el Administrador hace la verificación técnica y lo publica.</p></div>
    <div class="actions" style="margin:0"><button class="btn secondary" id="xreg">Descargar registro</button></div></div>
    <ol class="lanes" aria-label="Etapas del flujo">${FLUJO.map(f => { const n = cs.filter(c => (c.flujo || 'Borrador') === f).length; return `<li><button type="button" class="lane ${TONO[f]} ${n ? '' : 'zero'}" data-f="${f}"><span class="v">${fN(n)}</span><span class="k">${flujoNombre(f)}</span><span class="d">${DESC[f]}</span></button></li>`; }).join('')}</ol>
    ${cs.filter(incongruencia).length ? `<p class="msg warn">${pl(cs.filter(incongruencia).length, 'curso no coincide', 'cursos no coinciden')} con su estado en Coursebox (por ejemplo, Publicado en el flujo y Borrador allá). <button type="button" class="linkbtn" data-f="__inc">Verlos</button></p>` : ''}
    <div class="ap-grid">
      <section class="panel-s"><div class="card-h"><h2 id="lt">En revisión</h2><span class="hint" id="ln"></span></div><div id="lista"></div></section>
      <section class="panel-s"><div class="card-h"><h2>Registro de aprobaciones</h2><span class="hint">${fN(reg.length)} movimientos</span></div>
        <label class="fld" style="margin:10px 0 4px"><span class="vh">Buscar en el registro</span><input type="search" id="rq" placeholder="Buscar curso, acción o persona"></label>
        <ul class="timeline" id="reg"></ul><p class="more" id="regmas"></p></section>
    </div>`;
  let sel = cs.some(c => c.flujo === 'En revisión') ? 'En revisión' : 'Borrador', lim = 25;
  const draw = () => {
    $('#lt').textContent = sel === '__inc' ? 'No coinciden con Coursebox' : flujoNombre(sel);
    const l = cs.filter(c => sel === '__inc' ? incongruencia(c) : (c.flujo || 'Borrador') === sel).sort((a, b) => col.compare(a.codigo, b.codigo));
    $('#ln').textContent = l.length === 1 ? '1 curso' : fN(l.length) + ' cursos';
    $('#lista').innerHTML = l.length ? `<ul class="ap-list">${l.map(c => { const u = [...(c.historial || [])].pop(); return `<li><div class="ap-main"><span class="code">${esc(c.codigo)}</span><button class="cname-btn" data-id="${esc(c.id)}">${esc(c.nombre)}</button>${u ? `<small class="muted">${esc(u.accion)} · ${fDate(u.fecha)}</small>` : ''}</div>
      <div class="ap-side"><div class="ap-badges">${fichaBadge(c)}${estadoBadge(c.estado, true)}${incongruencia(c) ? incongruenciaBadge(c) : ''}</div>${accionTarjeta(c)}</div></li>`; }).join('')}</ul>` : `<p class="empty">${sel === '__inc' ? 'Todos los cursos coinciden con Coursebox.' : `No hay cursos en “${esc(flujoNombre(sel))}”.`}</p>`;
    $$('.lane', el).forEach(k => k.setAttribute('aria-pressed', k.dataset.f === sel));
  };
  const drawReg = () => {
    const q = norm($('#rq').value), l = reg.filter(h => !q || norm(`${h.accion} ${h.comentario || ''} ${h.curso.codigo} ${h.curso.nombre} ${h.nombre || h.por}`).includes(q));
    $('#reg').innerHTML = l.slice(0, lim).map(h => `<li class="${/devuelto/i.test(h.accion) ? 'bad' : /aprobado|publicado/i.test(h.accion) ? 'ok' : ''}"><div class="tl-h"><b>${esc(h.accion)}</b><small>${fDate(h.fecha)}</small></div>
      <button class="cname-btn" data-id="${esc(h.curso.id)}"><span class="code" style="display:inline">${esc(h.curso.codigo)}</span> ${esc(h.curso.nombre)}</button>
      ${h.comentario ? `<p class="tl-c">${esc(h.comentario)}</p>` : ''}<small class="muted">${esc(h.nombre || h.por)}</small></li>`).join('') || '<li class="muted">Sin movimientos.</li>';
    $('#regmas').innerHTML = l.length > lim ? `<button class="btn secondary s" id="mas">Mostrar más (${fN(l.length - lim)})</button>` : '';
  };
  draw(); drawReg();
  $('#rq').oninput = () => { lim = 25; drawReg(); };
  el.addEventListener('click', e => {
    const k = e.target.closest('[data-f]'); if (k) { sel = k.dataset.f; draw(); }
    const ac = e.target.closest('[data-ap]'); if (ac) { const c = S.cursos.find(x => x.id === ac.dataset.id); if (!c) return; history.replaceState(null, '', '#aprobacion/' + encodeURIComponent(c.id));
      if (ac.dataset.ap === 'revisar') return revisar(JSON.parse(JSON.stringify(c))); if (ac.dataset.ap === 'publicar') return publicar(JSON.parse(JSON.stringify(c))); return abrirCurso(c.id, 'flujo'); }
    const b = e.target.closest('[data-id]'); if (b) abrirCurso(b.dataset.id);
    if (e.target.closest('#mas')) { lim += 50; drawReg(); }
  });
  const m = /#aprobacion\/(.+)/.exec(location.hash); if (m) abrirCurso(decodeURIComponent(m[1]), 'flujo');
  $('#xreg').onclick = () => xlsxDownload('Registro_aprobaciones.xlsx', { Registro: [['Fecha', 'Código', 'Curso', 'Área', 'Acción', 'Comentario', 'Por', ...CHECKLIST.map(x => x[0])], ...reg.map(h => [fDate(h.fecha), h.curso.codigo, h.curso.nombre, h.curso.area, h.accion, h.comentario || '', h.nombre || h.por, ...(h.checklist || []).map(v => v ? 'Sí' : 'No')])] });
}

// ---------- Matriz de Cursos con formato (la genera el portal; ya no se vuelve a cargar) ----------
const ARGB = h => 'FF' + h.replace('#', '').toUpperCase();
const GRUPO_COL = ['#d6e8f7', '#d4f0ee', '#fdebc8', '#e6dcf5', '#dcefd6', '#f9d9d4', '#e1e6ec'];
async function exportarMatriz() {
  const btn = $('#xls'); if (btn) btn.disabled = true;
  try { await cargarExcelJS(); } catch (e) { toast(e.message + '. Se descarga sin formato.', true); if (btn) btn.disabled = false; return exportarSimple(); }
  const puestos = S.config.puestos || [];
  const cs = S.cursos.filter(c => enAlcance(c.area)).sort((a, b) => planeado(a) - planeado(b) || col.compare(a.codigo + a.nombre, b.codigo + b.nombre));
  const INFO = [['Cursos', 62], ['Tipo', 14], ['Estado', 13], ['En Coursebox', 13], ['Etapa de aprobación', 16], ['Duración (Hrs)', 10], ['Ficha Técnica', 9], ['Inscritos', 10], ['Terminados', 11]];
  const nI = INFO.length, nT = nI + puestos.length;
  const wb = new ExcelJS.Workbook(); wb.creator = 'Portal de Gestión de Capacitación'; wb.created = new Date();
  const ws = wb.addWorksheet('Matriz', { views: [{ state: 'frozen', xSplit: 1, ySplit: 4 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  ws.columns = [...INFO.map(([, w]) => ({ width: w })), ...puestos.map(() => ({ width: 5.5 }))];
  const NAVY = ARGB('#02305e'), AZUL = ARGB('#02458d'), LINEA = { style: 'thin', color: { argb: ARGB('#c9d3df') } };
  const borde = { top: LINEA, left: LINEA, bottom: LINEA, right: LINEA };
  const relleno = h => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: h.length === 8 ? h : ARGB(h) } });
  // 1-2: título
  ws.mergeCells(1, 1, 1, nT); ws.mergeCells(2, 1, 2, nT);
  Object.assign(ws.getCell(1, 1), { value: 'Matriz de Cursos · Gestión de Capacitación GOLA Cancún', font: { bold: true, size: 15, color: { argb: 'FFFFFFFF' } }, fill: relleno(NAVY), alignment: { vertical: 'middle', indent: 1 } });
  const nPl = cs.filter(planeado).length;
  Object.assign(ws.getCell(2, 1), { value: `Generada el ${new Date().toLocaleDateString('es-MX', { dateStyle: 'long' })} · ${cs.length - nPl} cursos en Coursebox y ${nPl} planeados · X = el curso va dirigido a ese puesto`, font: { italic: true, size: 10, color: { argb: ARGB('#d2e2f4') } }, fill: relleno(AZUL), alignment: { vertical: 'middle', indent: 1 } });
  ws.getRow(1).height = 30; ws.getRow(2).height = 20;
  // 3: grupos de puestos (combinados) · 4: encabezados
  const colorG = new Map(); [...new Set(puestos.map(p => p.grupo))].forEach((g, i) => colorG.set(g, GRUPO_COL[i % GRUPO_COL.length]));
  ws.mergeCells(3, 1, 3, nI); Object.assign(ws.getCell(3, 1), { value: 'Datos del curso', font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: relleno(AZUL), alignment: { horizontal: 'center', vertical: 'middle' } });
  for (let j = 0; j < puestos.length;) {
    let k = j; while (k + 1 < puestos.length && puestos[k + 1].grupo === puestos[j].grupo) k++;
    if (k > j) ws.mergeCells(3, nI + 1 + j, 3, nI + 1 + k);
    Object.assign(ws.getCell(3, nI + 1 + j), { value: puestos[j].grupo || 'Sin grupo', font: { bold: true, size: 9, color: { argb: NAVY } }, fill: relleno(colorG.get(puestos[j].grupo)), alignment: { horizontal: 'center', vertical: 'middle', wrapText: true }, border: borde });
    j = k + 1;
  }
  ws.getRow(3).height = 32;
  const h = ws.getRow(4); h.height = 150;
  INFO.forEach(([t], i) => Object.assign(h.getCell(i + 1), { value: t, font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: relleno(NAVY), alignment: { horizontal: 'center', vertical: 'middle', wrapText: true }, border: borde }));
  puestos.forEach((p, i) => Object.assign(h.getCell(nI + 1 + i), { value: p.puesto, font: { bold: true, size: 9, color: { argb: NAVY } }, fill: relleno(colorG.get(p.grupo)), alignment: { horizontal: 'center', vertical: 'bottom', textRotation: 90, wrapText: true }, border: borde }));
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: nT } };
  // datos
  const EST = { 'Público': '#d9f2e6', 'Restringido': '#dbe8fb', 'Borrador': '#eceff3' };
  cs.forEach((c, i) => {
    const r = resumenCurso(c), pl0 = planeado(c), fila = ws.getRow(5 + i);
    fila.values = [`${c.codigo} ${c.nombre}`.trim(), c.tipo || '', c.estado || '', pl0 ? 'Planeado' : 'Sí', flujoNombre(c.flujo), c.duracion ?? '', tieneFicha(c) ? 'Si' : 'No', pl0 ? '' : r.inscritos, pl0 ? '' : r.terminados, ...puestos.map(p => (c.puestos || []).includes(p.puesto) ? 'X' : '')];
    const banda = i % 2 ? '#f6f8fb' : '#ffffff';
    for (let k = 1; k <= nT; k++) {
      const cel = fila.getCell(k); cel.border = borde; cel.font = { size: 10, color: { argb: ARGB('#1f2a37') } };
      cel.alignment = { vertical: 'middle', horizontal: k === 1 ? 'left' : 'center', wrapText: k === 1 };
      cel.fill = relleno(banda);
    }
    fila.getCell(3).fill = relleno(EST[c.estado] || banda);
    if (pl0) { fila.getCell(4).fill = relleno('#fdebc8'); fila.getCell(4).font = { size: 10, bold: true, color: { argb: ARGB('#7a4a00') } }; }
    fila.getCell(7).font = { size: 10, bold: true, color: { argb: ARGB(tieneFicha(c) ? '#00695f' : '#9a5b00') } };
    puestos.forEach((p, j) => { if ((c.puestos || []).includes(p.puesto)) { const cel = fila.getCell(nI + 1 + j); cel.fill = relleno(colorG.get(p.grupo)); cel.font = { size: 10, bold: true, color: { argb: NAVY } }; } });
  });
  const buf = await wb.xlsx.writeBuffer();
  download('Matriz_de_Cursos_' + hoy() + '.xlsx', buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  if (btn) btn.disabled = false;
}
// respaldo sin formato, por si no carga ExcelJS
function exportarSimple() {
  const puestos = S.config.puestos || [];
  const cs = S.cursos.filter(c => enAlcance(c.area)).sort((a, b) => col.compare(a.codigo + a.nombre, b.codigo + b.nombre));
  xlsxDownload('Matriz_de_Cursos_' + hoy() + '.xlsx', { Matriz: [
    ['', '', '', '', '', '', '', '', '', ...puestos.map(p => p.grupo)],
    ['Cursos', 'Tipo', 'Estado', 'En Coursebox', 'Etapa de aprobación', 'Duración (Hrs)', 'Ficha Técnica', 'Inscritos', 'Terminados', ...puestos.map(p => p.puesto)],
    ...cs.map(c => { const r = resumenCurso(c); return [`${c.codigo} ${c.nombre}`.trim(), c.tipo, c.estado, planeado(c) ? 'Planeado' : 'Sí', flujoNombre(c.flujo), c.duracion ?? '', tieneFicha(c) ? 'Si' : 'No', r.inscritos, r.terminados, ...puestos.map(p => (c.puestos || []).includes(p.puesto) ? 'X' : '')]; })] });
}

// ---------- comparar el catálogo con Coursebox (API, solo lectura en Coursebox; los cambios se guardan solo en el portal) ----------
// Estado: published + acceso public → Público; published con otro acceso → Restringido; sin publicar → Borrador.
const estadoCB = x => x.publicado !== 'published' ? 'Borrador' : x.acceso === 'public' ? 'Público' : 'Restringido';
const numH = v => v === '' || v == null || isNaN(+v) ? null : +v;
// si Coursebox no trae horas no se marca diferencia (no se borra el dato del portal)
const mismasHoras = (a, b) => { a = numH(a); b = numH(b); return b == null || (a != null && Math.abs(a - b) < 0.01); };
let CB = null; // última consulta
// al entrar el Administrador: los cursos que la foto diaria encontró en Coursebox quedan vinculados (cbId);
// así un curso planeado pasa solo a "En Coursebox" para todos los perfiles
export async function vincularCoursebox() {
  if (!esAdmin() || !S.fotoCB?.datos?.ok) return;
  const ahora = new Date().toISOString(), out = [];
  for (const { c, x } of cruzar(S.fotoCB.datos).pares) {
    const est = estadoCB(x);
    if (c.cbId && c.estado === est) continue;
    const n = { ...c, cbId: x.id };
    if (c.estado !== est) { n.estado = est; n.historial = [...(c.historial || []), { fecha: ahora, por: 'Consulta diaria', nombre: 'Coursebox', accion: `Estado en Coursebox: ${c.estado || 'Borrador'} → ${est}` }]; }
    if (!c.cbId && planeado(c)) n.historial = [...(n.historial || []), { fecha: ahora, por: 'Consulta diaria', nombre: 'Coursebox', accion: `Pasó de planeado a En Coursebox: ya existe en Coursebox${estadoCB(x) === 'Borrador' ? ' como borrador' : ''}` }];
    out.push(n);
  }
  if (!out.length) return;
  try { await store.saveMany('gc_cursos', out); out.forEach(n => { const i = S.cursos.findIndex(y => y.id === n.id); S.cursos[i] = n; }); indexar(); }
  catch (e) { console.warn('No se pudieron vincular cursos con Coursebox', e); }
}
// resumen de la foto diaria para Inicio: diferencias por revisar, fecha y error de la última consulta
export function avisoCoursebox() {
  const f = S.fotoCB; if (!f) return null;
  const R = f.datos?.ok ? cruzar(f.datos) : null;
  return { n: R ? R.dif.length + R.soloCB.length : 0, dif: R?.dif.length || 0, solo: R?.soloCB.length || 0,
    consultado: f.consultado, error: f.error, viejo: !f.consultado || Date.now() - new Date(f.consultado) > 2.5 * 864e5 };
}

export function cruzar(cb) {
  const porCod = new Map(S.cursos.filter(c => c.codigo).map(c => [c.codigo.toUpperCase(), c])), porNom = new Map(S.cursos.map(c => [norm(c.nombre), c]));
  const porCb = new Map(S.cursos.filter(c => c.cbId).map(c => [c.cbId, c]));
  const usados = new Set(), pares = [], soloCB = [];
  for (const x of cb.cursos) {
    const sp = splitCodigo(x.nombre);
    const c = porCb.get(x.id) || (sp.codigo && !/-X+$/.test(sp.codigo) && porCod.get(sp.codigo)) || porNom.get(norm(sp.nombre)) || porNom.get(norm(x.nombre));
    const cx = { ...x, codigo: sp.codigo, nombreCorto: sp.nombre || x.nombre, estado: estadoCB(x) };
    if (c && !usados.has(c.id)) { usados.add(c.id); pares.push({ c, x: cx, difEstado: c.estado !== cx.estado, difHoras: !mismasHoras(c.duracion, cx.horas) }); }
    else soloCB.push(cx);
  }
  const soloCat = S.cursos.filter(c => !usados.has(c.id));
  return { pares, dif: pares.filter(p => p.difEstado || p.difHoras), iguales: pares.filter(p => !p.difEstado && !p.difHoras), soloCB, soloCatActivos: soloCat.filter(c => c.estado !== 'Borrador'), soloCatBorrador: soloCat.filter(c => c.estado === 'Borrador') };
}

// con foto diaria se abre al instante; "Consultar ahora" pide el catálogo en vivo
async function compararCoursebox(foto = true) {
  if (foto && S.fotoCB?.datos?.ok) { CB = { ...S.fotoCB.datos, deFoto: true }; pintarComparacion(); return; }
  openDrawer('Traer cambios de Coursebox', 'Consultando Coursebox…', '<p class="muted">Leyendo el catálogo de Coursebox. Puede tardar unos segundos.</p>');
  try { CB = await cbCatalogo(); } catch (e) {
    $('#dr-sub').textContent = 'No se pudo consultar';
    $('#dr-body').innerHTML = `<p class="msg bad">${esc(e.message)}</p><p class="hint">La consulta usa la función <code>coursebox-lectura</code> de Supabase con la cuenta de Coursebox guardada en sus secrets.</p>`; return;
  }
  pintarComparacion();
}

function pintarComparacion() {
  const R = cruzar(CB), parcial = CB.variante === '{"my":true}';
  const hEst = (a, b) => `${estadoBadge(a)} · ${estadoBadge(b)}`;
  const hHoras = (a, b) => `${a == null || a === '' ? '—' : fH(a)} h · ${b == null ? '—' : fH(b) + ' h'}`;
  openDrawer('Traer cambios de Coursebox', `${pl(CB.total, 'curso', 'cursos')} en Coursebox${CB.paginacion && CB.paginacion !== 'una sola página' ? ' (' + esc(CB.paginacion) + ')' : ''} · consultado ${new Date(CB.consultado).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}`, `
    ${CB.deFoto ? `<div class="msg" style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span>Consulta automática de cada mañana.${S.fotoCB.error ? ` <b>La última falló</b> (${esc(new Date(S.fotoCB.intento).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }))}): ${esc(S.fotoCB.error)}` : ''}</span><button class="btn secondary s" id="cbAhora">Consultar Coursebox ahora</button></div>` : ''}
    ${parcial ? '<p class="msg warn">Coursebox solo devolvió los cursos en los que participa la cuenta de la integración. Los cursos “solo en el catálogo” pueden existir en Coursebox de todos modos.</p>' : ''}
    ${!parcial && CB.paginacion === 'una sola página' && CB.total > 0 && CB.total % 10 === 0 ? `<p class="msg warn">Coursebox devolvió exactamente ${fN(CB.total)} cursos y no aceptó pedir más páginas: puede que falten cursos. Los “solo en el catálogo” podrían existir allá.</p>` : ''}
    <p class="msg">${pl(R.iguales.length, 'curso coincide', 'cursos coinciden')} · <b>${pl(R.dif.length, 'con diferencias', 'con diferencias')}</b> · ${pl(R.soloCB.length, 'solo en Coursebox', 'solo en Coursebox')} · ${pl(R.soloCatActivos.length, 'activo solo en el catálogo', 'activos solo en el catálogo')}</p>
    <p class="hint">Aquí los datos van de Coursebox al portal: “Traer al portal” actualiza el catálogo del portal y lo deja en el historial del curso. Nada de esto cambia Coursebox; para llevar horas del portal a Coursebox usa <b>Enviar horas a Coursebox</b>.</p>
    <div class="sec"><h3>Diferencias</h3>${R.dif.length > 1 ? '<div class="actions" style="margin:0 0 10px"><button class="btn secondary s" id="cbTodas">Traer todas al portal</button></div>' : ''}<div id="cbDif"></div></div>
    <div class="sec"><h3>Solo en Coursebox</h3><div id="cbSolo"></div></div>
    <div class="sec"><h3>Activos solo en el catálogo</h3><p class="hint">Marcados como Público o Restringido en el portal, pero no se encontraron en Coursebox${R.soloCatBorrador.length ? ` (además hay ${pl(R.soloCatBorrador.length, 'borrador', 'borradores')}, lo normal es que aún no existan allá)` : ''}.</p><div id="cbCat"></div></div>
    <div class="sec"><h3>Coinciden</h3><details class="box"><summary>${pl(R.iguales.length, 'curso', 'cursos')} con el mismo estado y horas</summary><div id="cbIg"></div></details></div>`, b => {
    table($('#cbDif', b), R.dif, [
      { k: 'nom', l: 'Curso', v: p => p.c.codigo || p.c.nombre, html: p => `<span class="code">${esc(p.c.codigo)}</span>${esc(p.c.nombre)}` },
      { k: 'est', l: 'Estado: en el portal · en Coursebox', v: p => p.difEstado ? 0 : 1, html: p => p.difEstado ? hEst(p.c.estado, p.x.estado) : '<span class="muted">igual</span>' },
      { k: 'hrs', l: 'Horas: en el portal · en Coursebox', v: p => p.difHoras ? 0 : 1, html: p => p.difHoras ? hHoras(p.c.duracion, p.x.horas) : '<span class="muted">igual</span>' },
      { k: 'ins', l: 'Inscritos', num: true, v: p => p.x.inscritos ?? -1, html: p => p.x.inscritos == null ? '—' : fN(p.x.inscritos) },
      { k: 'acc', l: '', html: p => `<button class="btn secondary s" data-usar="${esc(p.c.id)}">Traer al portal</button>` },
    ], { empty: 'Sin diferencias de estado ni horas.' });
    table($('#cbSolo', b), R.soloCB, [
      { k: 'nom', l: 'Curso en Coursebox', v: x => x.nombre, html: x => `<span class="code">${esc(x.codigo || 'sin código')}</span>${esc(x.nombreCorto)}` },
      { k: 'est', l: 'Estado', v: x => x.estado, html: x => estadoBadge(x.estado) },
      { k: 'hrs', l: 'Horas', num: true, v: x => x.horas ?? -1, html: x => x.horas == null ? '—' : fH(x.horas) },
      { k: 'ins', l: 'Inscritos', num: true, v: x => x.inscritos ?? -1, html: x => x.inscritos == null ? '—' : fN(x.inscritos) },
      { k: 'acc', l: '', html: x => `<button class="btn secondary s" data-agregar="${esc(x.id)}">Agregar al catálogo</button>` },
    ], { empty: 'Todos los cursos de Coursebox están en el catálogo.' });
    table($('#cbCat', b), R.soloCatActivos, [
      { k: 'nom', l: 'Curso del catálogo', v: c => c.codigo || c.nombre, html: c => `<span class="code">${esc(c.codigo)}</span>${esc(c.nombre)}` },
      { k: 'est', l: 'Estado en el portal', v: c => c.estado, html: c => estadoBadge(c.estado) },
    ], { empty: 'Ninguno.' });
    table($('#cbIg', b), R.iguales, [
      { k: 'nom', l: 'Curso', v: p => p.c.codigo || p.c.nombre, html: p => `<span class="code">${esc(p.c.codigo)}</span>${esc(p.c.nombre)}` },
      { k: 'est', l: 'Estado', v: p => p.c.estado, html: p => estadoBadge(p.c.estado) },
      { k: 'ins', l: 'Inscritos en Coursebox', num: true, v: p => p.x.inscritos ?? -1, html: p => p.x.inscritos == null ? '—' : fN(p.x.inscritos) },
    ]);
    if ($('#cbAhora', b)) $('#cbAhora', b).onclick = () => compararCoursebox(false);
    b.addEventListener('click', async e => {
      const u = e.target.closest('[data-usar]'), ag = e.target.closest('[data-agregar]'), todas = e.target.closest('#cbTodas');
      if (u) { u.disabled = true; await usarCoursebox(R.dif.filter(p => p.c.id === u.dataset.usar)); }
      else if (todas) { if (!await confirmar(`¿Actualizar ${pl(R.dif.length, 'curso', 'cursos')} del catálogo con el estado y las horas de Coursebox? Queda en el historial de cada curso.`, 'Traer todas al portal')) return; todas.disabled = true; await usarCoursebox(R.dif); }
      else if (ag) { ag.disabled = true; const x = R.soloCB.find(y => y.id === ag.dataset.agregar);
        const c = nuevoCurso({ id: cursoId(x.codigo, x.nombreCorto), codigo: x.codigo, nombre: x.nombreCorto, area: areaDeCodigo(x.codigo), estado: x.estado, flujo: x.estado === 'Borrador' ? 'Borrador' : 'Publicado', duracion: x.horas, cbId: x.id });
        if (S.cursos.some(y => y.id === c.id)) { toast('Ya hay un curso con ese código en el catálogo.', true); ag.disabled = false; return; }
        if (await guardar(c, 'Agregado al catálogo desde Coursebox', {}, true)) pintarComparacion(); else ag.disabled = false; }
    });
  }, { onClose: () => { if (location.hash === '#cursos/coursebox') history.replaceState(null, '', '#cursos'); } });
}

// copia estado y horas de Coursebox al catálogo del portal (no toca Coursebox)
async function usarCoursebox(lista) {
  const ahora = new Date().toISOString();
  const out = lista.map(({ c: c0, x, difEstado, difHoras }) => {
    const c = JSON.parse(JSON.stringify(c0)), cambios = [];
    if (difEstado) { cambios.push(`estado ${c.estado} → ${x.estado}`); c.estado = x.estado;
      if (x.estado === 'Borrador' && c.flujo === 'Publicado') c.flujo = 'Borrador';
      if (x.estado !== 'Borrador' && c.flujo !== 'Publicado') { c.flujo = 'Publicado'; c.publicado = c.publicado || hoy(); } }
    if (difHoras) { cambios.push(`horas ${c.duracion ?? '—'} → ${x.horas == null ? '—' : fH(x.horas)}`); c.duracion = x.horas; }
    c.cbId = x.id;
    c.historial = [...(c.historial || []), { fecha: ahora, por: S.me.email, nombre: S.me.nombre || '', accion: 'Sincronizado con Coursebox: ' + cambios.join(', ') }];
    return c;
  });
  try {
    await store.saveMany('gc_cursos', out);
    out.forEach(c => { const i = S.cursos.findIndex(y => y.id === c.id); S.cursos[i] = c; }); indexar();
    toast(out.length === 1 ? `${out[0].codigo || out[0].nombre}: actualizado con Coursebox.` : `${out.length} cursos actualizados con Coursebox.`);
    rerender(); pintarComparacion();
  } catch (e) { toast('No se pudo guardar: ' + e.message, true); }
}

// ---------- Enviar horas a Coursebox: lleva a Coursebox las horas que se cambiaron en el portal ----------
// Solo la duración: el estado (Público/Restringido/Borrador) no se puede cambiar con la API que usa el portal.
// Nombre, descripción y objetivos se cambian curso por curso en el detalle del curso › Editar en Coursebox.
async function actualizarCoursebox() {
  openDrawer('Enviar horas a Coursebox', 'Consultando Coursebox…', '<p class="muted">Leyendo las horas de los cursos en Coursebox. Puede tardar unos segundos.</p>');
  let cb; try { cb = await cbCatalogo(); } catch (e) {
    $('#dr-sub').textContent = 'No se pudo consultar';
    $('#dr-body').innerHTML = `<p class="msg bad">${esc(e.message)}</p><p class="hint">Sin conexión con Coursebox no se puede enviar nada. La función <code>coursebox-lectura</code> de Supabase entra con la cuenta guardada en sus secrets.</p>`; return;
  }
  const lista = cruzar(cb).pares.filter(p => { const a = numH(p.c.duracion), b = numH(p.x.horas); return a != null && (b == null || Math.abs(a - b) >= 0.01); });
  const sel = new Set(lista.map(p => p.c.id));
  openDrawer('Enviar horas a Coursebox', `${pl(lista.length, 'curso tiene', 'cursos tienen')} horas distintas en el portal`, `
    <p class="hint">Envía a Coursebox la duración que tiene cada curso en el portal. Los participantes la ven de inmediato y queda en el historial del curso. El estado (Público, Restringido, Borrador) se cambia en Coursebox; nombre, descripción y objetivos, en el detalle de cada curso › <b>Editar en Coursebox</b>.</p>
    <div id="ac-t"></div>
    ${lista.length ? '<div class="actions"><button class="btn" id="ac-ok">Enviar a Coursebox</button></div>' : ''}
    <div id="ac-res" role="status" aria-live="polite"></div>`, b => {
    const draw = () => table($('#ac-t', b), lista, [
      { k: 'sel', l: '', html: p => `<input type="checkbox" data-ac="${esc(p.c.id)}" ${sel.has(p.c.id) ? 'checked' : ''} aria-label="Enviar ${esc(p.c.nombre)}">` },
      { k: 'nom', l: 'Curso', v: p => p.c.codigo || p.c.nombre, html: p => `<span class="code">${esc(p.c.codigo)}</span>${esc(p.c.nombre)}` },
      { k: 'h', l: 'Horas: en el portal · en Coursebox', html: p => `<b>${fH(p.c.duracion)} h</b> · ${p.x.horas == null ? '—' : fH(p.x.horas) + ' h'}` },
    ], { empty: 'Las horas del portal y de Coursebox ya coinciden: no hay nada que enviar.' });
    draw();
    const ok = $('#ac-ok', b); if (!ok) return;
    const cuenta = () => { ok.textContent = sel.size ? `Enviar ${pl(sel.size, 'curso', 'cursos')} a Coursebox` : 'Elige al menos un curso'; ok.disabled = !sel.size; };
    cuenta();
    b.addEventListener('change', e => { const id = e.target.dataset.ac; if (id == null) return; e.target.checked ? sel.add(id) : sel.delete(id); cuenta(); });
    ok.onclick = async () => {
      const env = lista.filter(p => sel.has(p.c.id));
      if (!await confirmar(`Se cambiará la duración de ${pl(env.length, 'curso', 'cursos')} en Coursebox. Los participantes lo verán de inmediato. ¿Continuar?`, 'Enviar horas a Coursebox')) return;
      ok.disabled = true; const out = $('#ac-res', b), bien = [], mal = [];
      for (const [i, p] of env.entries()) {
        out.innerHTML = `<p class="msg">Enviando ${i + 1} de ${env.length}: ${esc(p.c.codigo || p.c.nombre)}…</p>`;
        try {
          const r = await cbCursoEditar(p.x.id, { horas: +p.c.duracion });
          const err = r.pasos.find(x => !x.ok); if (err) throw new Error(err.error || 'Coursebox no guardó el cambio.');
          bien.push({ p, h: r.despues?.horas ?? +p.c.duracion });
        } catch (e) { mal.push({ p, e: e.message }); if (/contraseña|inicio de sesión|429/i.test(e.message)) break; }
      }
      // historial y foto al día para que Inicio y Comparar no sigan marcando diferencia
      const ahora = new Date().toISOString();
      const cs = bien.map(({ p, h }) => ({ ...JSON.parse(JSON.stringify(S.cursos.find(c => c.id === p.c.id))), cbId: p.x.id, historial: [...(p.c.historial || []), { fecha: ahora, por: S.me.email, nombre: S.me.nombre || '', accion: `Horas enviadas a Coursebox: ${p.x.horas == null ? '—' : fH(p.x.horas)} → ${fH(h)}` }] }));
      if (cs.length) { try { await store.saveMany('gc_cursos', cs); cs.forEach(c => { const i = S.cursos.findIndex(y => y.id === c.id); S.cursos[i] = c; }); } catch (e) { console.warn(e); } }
      const fc = S.fotoCB?.datos?.cursos; if (fc) bien.forEach(({ p, h }) => { const x = fc.find(y => y.id === p.x.id); if (x) x.horas = h; });
      const faltan = env.length - bien.length - mal.length;
      out.innerHTML = `${bien.length ? `<p class="msg ok">${pl(bien.length, 'curso actualizado', 'cursos actualizados')} en Coursebox.</p>` : ''}
        ${mal.length ? `<div class="msg bad"><p style="margin:0">No se pudo actualizar:</p><ul class="list-plain">${mal.map(({ p, e }) => `<li>${esc(p.c.codigo || p.c.nombre)}: ${esc(e)}</li>`).join('')}</ul>${faltan ? `<p style="margin:6px 0 0">Se detuvo el envío; ${pl(faltan, 'curso quedó', 'cursos quedaron')} sin enviar.</p>` : ''}</div>` : ''}`;
      if (bien.length) { toast(`${pl(bien.length, 'curso actualizado', 'cursos actualizados')} en Coursebox.`); bien.forEach(({ p }) => { sel.delete(p.c.id); lista.splice(lista.indexOf(p), 1); }); draw(); cuenta(); }
      else ok.disabled = !sel.size;
    };
  });
}
