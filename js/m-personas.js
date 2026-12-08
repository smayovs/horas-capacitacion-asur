// Personas: quién está en Coursebox, de qué empresa y puesto, qué cursos tiene y cuáles le faltan
import { $, $$, esc, fN, fP, pl, fDate, toast, table, openDrawer, closeDrawer, opts, badge, norm, col, xlsxDownload, hoy, dropHTML, dropZone, uid, isEmail, armar, confirmar } from './util.js';
import { S, store, esAdmin, IX, estadoFila, EST, nombreCompleto, esASUR, puedeVer, puedeGrupos, gruposP, gruposTodos, canalesP, canalesCB, guardarGrupo, borrarGrupo, cbUsuarios, DEMO } from './datos.js';
import { flujoCanal } from './m-grupos.js';
import { enCB, abrirInscribir, abrirBaja, inscribirSeleccion } from './m-inscripciones.js';
import { rerender, duplicados, importarUsuarios } from './m-inicio.js';

const F = { q: '', empresa: '', puesto: '', tipo: '', vista: '', grupo: '' };
let SEL = new Set();
const cursoDe = id => S.cursos.find(c => c.id === id);
export const asignados = p => p.puesto ? S.cursos.filter(c => c.estado !== 'Borrador' && (c.puestos || []).some(x => norm(x) === norm(p.puesto))) : [];
function info(p) {
  const ins = IX.porCorreo.get(p.email) || [], ids = new Set(ins.map(x => x.curso));
  const falt = asignados(p).filter(c => !ids.has(c.id));
  return { ins, ter: ins.filter(x => estadoFila(x) === 'T').length, falt };
}

export default function personas(el) {
  // enlaces profundos: #personas?g=grupo · ?p=- (sin puesto) · ?v=dup (más de una cuenta)
  const qh = new URLSearchParams(location.hash.split('?')[1] || '');
  if ([...qh.keys()].length) { if (qh.has('g')) F.grupo = qh.get('g'); if (qh.has('p')) F.puesto = qh.get('p'); if (qh.has('v')) F.vista = qh.get('v'); history.replaceState(null, '', '#personas'); }
  const dupIds = new Set(duplicados().flat().map(p => p.id));
  const empresas = [...new Set(S.personas.map(p => p.empresa).filter(Boolean))].sort(col.compare);
  const puestos = [...new Set(S.personas.map(p => p.puesto).filter(Boolean))].sort(col.compare);
  if (!empresas.length) F.empresa = ''; if (!puestos.length) F.puesto = ''; // sin control a la vista no hay filtro
  const nDup = duplicados().length;
  el.innerHTML = `<div class="page-title"><div><h2>Personas</h2><p class="lead">Cuentas de Coursebox (participantes) con su empresa y puesto, sus cursos y los que les faltan según los puestos destinatarios de cada curso. Pulsa un nombre para ver el detalle.</p></div>
    <div class="actions" style="margin:0">${esAdmin() && !DEMO ? '<button class="btn" id="lote">Asignación de empresas o dependencias</button>' : ''}<button class="btn secondary" id="xls">Descargar Excel</button></div></div>
    ${!S.personas.some(p => p.empresa || p.puesto) && S.personas.length ? '<p class="msg warn">Coursebox entrega la empresa y el puesto vacíos, así que esas columnas no se muestran todavía. Se llenan con las altas que generes en el portal, editando a cada persona o con <b>Asignación de empresas o dependencias</b>, que además las envía a Coursebox. Con el puesto capturado, el portal sabe qué cursos le faltan.</p>' : ''}
    <div class="toolbar">
      <label class="fld grow"><span class="label">Buscar</span><input type="search" id="q" placeholder="Nombre o correo" value="${esc(F.q)}"></label>
      ${empresas.length ? `<label class="fld"><span class="label">Empresa</span><select id="fe"><option value="">Todas</option>${opts(empresas, F.empresa)}<option value="-" ${F.empresa === '-' ? 'selected' : ''}>Sin empresa</option></select></label>` : ''}
      ${puestos.length ? `<label class="fld"><span class="label">Puesto</span><select id="fp"><option value="">Todos</option>${opts(puestos, F.puesto)}<option value="-" ${F.puesto === '-' ? 'selected' : ''}>Sin puesto</option></select></label>` : ''}
      <label class="fld"><span class="label">Correo</span><select id="ft">${opts([['', 'Todos'], ['asur', '@asur.com.mx'], ['ext', 'Otros dominios']], F.tipo)}</select></label>
      ${puedeGrupos() && gruposTodos().length ? `<label class="fld"><span class="label">Grupo</span><select id="fg"><option value="">Todos</option>${optsGrupos(F.grupo)}</select></label>` : ''}
      <label class="fld"><span class="label">Mostrar</span><select id="fv">${opts([['', 'Todas'], ['dup', `Con más de una cuenta (${nDup} personas, ${dupIds.size} cuentas)`], ...(puestos.length ? [['falt', 'Con cursos por inscribir']] : []), ['sin', 'Sin cursos']], F.vista)}</select></label>
      <button type="button" class="btn ghost s limpiar-f" id="clrF" hidden>Limpiar filtros</button>
    </div>
    <div class="panel-s"><div class="sel-bar"><p class="hint" id="cuenta"></p>${puedeGrupos() ? `<div class="bulk" id="selbar" hidden><b id="nsel"></b>
      <button class="btn secondary s" id="sel-all">Seleccionar las ${'<span id="nfil"></span>'} del filtro</button>
      <label class="fld"><span class="vh">Grupo</span><select id="sel-g"><option value="">Agregar a grupo…</option>${optsGrupos('')}<option value="+">+ Nuevo grupo del portal con la selección</option></select></label>
      ${F.grupo ? `<button class="btn ghost s" id="sel-out">${F.grupo.startsWith('cb:') ? 'Quitar del grupo de Coursebox' : 'Quitar del grupo'}</button>` : ''}${esAdmin() && !DEMO ? '<button class="btn secondary s" id="sel-emp">Asignar empresa</button><button class="btn secondary s" id="sel-ins">Inscribir o dar de baja</button>' : ''}<button class="btn ghost s" id="sel-clr">Quitar selección</button></div>` : ''}</div><div id="tabla"></div></div>`;
  let rows = [];
  const draw = () => {
    const q = norm(F.q); $('#clrF').hidden = ![F.q, F.empresa, F.puesto, F.tipo, F.vista, F.grupo].some(Boolean);
    rows = S.personas.filter(p => (!q || norm(nombreCompleto(p) + ' ' + p.email).includes(q)) && (!F.empresa || (F.empresa === '-' ? !p.empresa : p.empresa === F.empresa))
      && (!F.puesto || (F.puesto === '-' ? !p.puesto : p.puesto === F.puesto)) && (!F.tipo || (F.tipo === 'asur') === esASUR(p)))
      .map(p => ({ p, ...info(p) }))
      .filter(x => !F.vista || (F.vista === 'dup' ? dupIds.has(x.p.id) : F.vista === 'falt' ? x.falt.length : !x.ins.length))
      .filter(x => !F.grupo || (gruposTodos().find(g => g.id === F.grupo)?.miembros || []).includes(x.p.email));
    $('#cuenta').textContent = `${fN(rows.length)} de ${fN(S.personas.length)} personas`;
    selbar();
    table($('#tabla'), rows, [
      ...(puedeGrupos() ? [{ k: 'sel', l: '', html: x => `<input type="checkbox" class="rowsel" data-sel="${esc(x.p.id)}" ${SEL.has(x.p.id) ? 'checked' : ''} aria-label="Seleccionar ${esc(nombreCompleto(x.p) || x.p.email)}">` }] : []),
      { k: 'n', l: 'Persona', v: x => nombreCompleto(x.p), html: x => `<button class="cname-btn" data-id="${esc(x.p.id)}">${esc(nombreCompleto(x.p) || x.p.email)}</button><span class="code">${esc(x.p.email)}</span>${dupIds.has(x.p.id) ? ' ' + badge('Otra cuenta', 'warn') : ''}` },
      ...(empresas.length ? [{ k: 'empresa', l: 'Empresa', v: x => x.p.empresa, html: x => esc(x.p.empresa) || '<span class="muted">—</span>' }] : []),
      ...(puestos.length ? [{ k: 'puesto', l: 'Puesto', v: x => x.p.puesto, html: x => esc(x.p.puesto) || '<span class="muted">—</span>' }] : []),
      { k: 'ins', l: 'Inscripciones', num: 1, v: x => x.ins.length, html: x => fN(x.ins.length) },
      { k: 'ter', l: 'Terminadas', num: 1, v: x => x.ter, html: x => fN(x.ter) },
      ...(puestos.length ? [{ k: 'falt', l: 'Por inscribir', num: 1, v: x => x.falt.length, html: x => x.falt.length ? badge(fN(x.falt.length), 'warn') : '0' }] : []),
      ...(puedeGrupos() && gruposTodos().length ? [{ k: 'g', l: 'Grupos', v: x => gruposDe(x.p).length, html: x => gruposDe(x.p).map(g => `<span class="tag">${esc(g.nombre)}</span>`).join(' ') }] : []),
    ], { sort: 'n', onClick: e => { const b = e.target.closest('[data-id]'); if (b) abrirPersona(b.dataset.id); } });
  };
  function selbar() {
    const b = $('#selbar'); if (!b) return; b.hidden = !SEL.size && !rows.length; $('#nsel').textContent = SEL.size ? `${fN(SEL.size)} seleccionadas` : '';
    $('#nfil').textContent = fN(rows.length); $('#sel-all').hidden = !rows.length || rows.every(x => SEL.has(x.p.id));
    $$('#sel-g, #sel-out, #sel-clr, #sel-emp, #sel-ins', el).forEach(x => x.closest('label,button').hidden = !SEL.size);
  }
  draw();
  el.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.sel) { t.checked ? SEL.add(t.dataset.sel) : SEL.delete(t.dataset.sel); selbar(); }
    if (t.id === 'sel-g' && t.value) {
      const emails = [...SEL]; let g;
      if (t.value.startsWith('cb:')) { const c = canalesCB().find(x => 'cb:' + x.id === t.value); t.value = ''; if (c) canalDesdeSeleccion(c, S.personas.filter(p => SEL.has(p.id)), 'agregar'); return; }
      if (t.value === '+') { const n = 'Grupo nuevo ' + (gruposP().length + 1); g = { id: 'grupo:' + uid(), nombre: n, miembros: [], creado: hoy(), por: S.me.email }; }
      else g = { ...gruposP().find(x => x.id === t.value) };
      const antes = (g.miembros || []).length; g.miembros = [...new Set([...(g.miembros || []), ...emails])];
      const esNuevo = t.value === '+';
      try { await guardarGrupo(g); SEL = new Set(); rerender(); if (esNuevo) { abrirGrupo(g.id); document.getElementById('g-n')?.select(); toast(`Grupo creado con ${pl(g.miembros.length, "persona", "personas")}. Ponle nombre y pulsa Guardar grupo.`); } else toast(`${fN(g.miembros.length - antes)} personas agregadas a “${g.nombre}”.`); } catch (x) { toast('No se pudo guardar: ' + x.message, true); }
    }
  });
  el.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('#sel-all')) { rows.forEach(x => SEL.add(x.p.id)); draw(); }
    if (t.closest('#sel-clr')) { SEL = new Set(); draw(); }
    if (t.closest('#sel-emp')) asignarEmpresa(S.personas.filter(p => SEL.has(p.id)));
    if (t.closest('#sel-ins')) inscribirSeleccion(S.personas.filter(p => SEL.has(p.id)));
    if (t.closest('#sel-out') && F.grupo.startsWith('cb:')) { const c = canalesCB().find(x => 'cb:' + x.id === F.grupo); if (c) canalDesdeSeleccion(c, S.personas.filter(p => SEL.has(p.id)), 'quitar'); return; }
    if (t.closest('#sel-out')) { const g = { ...gruposP().find(x => x.id === F.grupo) }; g.miembros = (g.miembros || []).filter(m => !SEL.has(m)); try { await guardarGrupo(g); toast('Quitadas del grupo.'); SEL = new Set(); rerender(); } catch (x) { toast(x.message, true); } }
  });
  if (F.grupo && puedeGrupos()) { const g = gruposTodos().find(x => x.id === F.grupo); if (g) { const h = document.createElement('div'); h.className = 'msg g-sel'; h.innerHTML = `${g.cb ? 'Grupo de Coursebox' : 'Grupo del portal'} <b>${esc(g.nombre)}</b>${g.descripcion ? ' · ' + esc(g.descripcion) : ''} · ${fN((g.miembros || []).length)} personas <span class="actions" style="margin:0;display:inline-flex">${g.cb ? `<a class="btn secondary s" href="#grupos?c=${esc(g.cbId)}">Gestionar grupo</a>` : `<button class="btn secondary s" data-ged="${esc(g.id)}">Editar grupo</button>`}${puedeVer('correos') ? `<button class="btn secondary s" data-gmail="${esc(g.id)}">Correo al grupo</button>` : ''}</span>`; $('.toolbar', el).before(h);
    h.onclick = ev => { if (ev.target.closest('[data-ged]')) abrirGrupo(g.id); if (ev.target.closest('[data-gmail]')) { sessionStorage.setItem('gc-correo-preset', JSON.stringify({ tipo: 'aviso', cursos: [], grupos: [g.id] })); location.hash = 'correos'; } }; } }
  const bind = (id, k) => $('#' + id)?.addEventListener('input', e => { F[k] = e.target.value; draw(); });
  $('#clrF').onclick = () => { Object.assign(F, { q: '', empresa: '', puesto: '', tipo: '', vista: '', grupo: '' }); rerender(); };
  bind('q', 'q'); bind('fe', 'empresa'); bind('fp', 'puesto'); bind('ft', 'tipo'); bind('fv', 'vista'); if ($('#fg')) $('#fg').addEventListener('input', e => { F.grupo = e.target.value; rerender(); });
  if ($('#lote')) $('#lote').onclick = loteEmpresa;
  $('#xls').onclick = () => xlsxDownload('Personas_' + hoy() + '.xlsx', { Personas: [['Nombre(s)', 'Apellido(s)', 'Correo', 'Empresa', 'Puesto', 'Grupo de Coursebox (por empresa)', 'Área de la persona', 'No. TIA', 'Inscripciones', 'Terminadas', 'Cursos por inscribir', 'Grupos del portal'],
    ...rows.map(x => [x.p.nombre, x.p.apellidos, x.p.email, x.p.empresa, x.p.puesto, x.p.grupo, x.p.area, x.p.tia, x.ins.length, x.ter, x.falt.map(c => c.codigo || c.nombre).join(', '), gruposDe(x.p).map(g => g.nombre).join(', ')])] });
}

export function abrirPersona(id) {
  const p = S.personas.find(x => x.id === id); if (!p) return;
  const { ins, ter, falt } = info(p), otras = duplicados().find(a => a.some(x => x.id === id))?.filter(x => x.id !== id) || [];
  const dis = esAdmin() ? '' : 'disabled';
  const puestos = [...new Set([...(S.config.puestos || []).map(x => x.puesto), ...S.personas.map(x => x.puesto).filter(Boolean)])].sort(col.compare);
  const empresas = [...new Set([...(S.config.empresas || []).map(x => x.empresa), ...S.personas.map(x => x.empresa).filter(Boolean)])].sort(col.compare);
  openDrawer(nombreCompleto(p) || p.email, `${esc(p.email)} · <b>${fN(ins.length)}</b> cursos, <b>${fN(ter)}</b> terminados`, `
    ${otras.length ? `<p class="msg warn">Parece tener otra cuenta: ${otras.map(o => `<button class="cname-btn" data-id="${esc(o.id)}">${esc(o.email)}</button>`).join(', ')}. Las horas se cuentan por separado en cada cuenta.</p>` : ''}
    <form id="fp" class="form-grid">
      <label class="fld"><span class="label">Nombre(s)</span><input id="p-n" value="${esc(p.nombre)}" ${dis}></label>
      <label class="fld"><span class="label">Apellido(s)</span><input id="p-a" value="${esc(p.apellidos)}" ${dis}></label>
      <label class="fld"><span class="label">Empresa o dependencia</span><input id="p-e" list="dl-emp" value="${esc(p.empresa)}" ${dis}><datalist id="dl-emp">${empresas.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
      <label class="fld"><span class="label">Puesto</span><input id="p-p" list="dl-pue" value="${esc(p.puesto)}" ${dis}><datalist id="dl-pue">${puestos.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
      <label class="fld"><span class="label">Área de la persona</span><input id="p-ar" value="${esc(p.area)}" ${dis}></label>
      <label class="fld"><span class="label">No. de TIA</span><input id="p-t" value="${esc(p.tia)}" ${dis}></label>
      ${esAdmin() ? '<div class="actions full"><button class="btn" type="submit">Guardar</button></div>' : ''}
    </form>
    <section class="sec"><h3>Cursos (${fN(ins.length)})</h3>${ins.length ? `<ul class="list-plain">${ins.map(x => { const c = cursoDe(x.curso), e = estadoFila(x); return `<li><span>${esc(c ? (c.codigo + ' ' + c.nombre) : x.curso.replace(/^rep:/, ''))}<br><small class="muted">Inscrito ${fDate(x.i)}${x.fin ? ' · terminó ' + fDate(x.fin) : ''}</small></span><span class="li-acc">${badge(EST[e] + (e === 'P' ? ' ' + fP(x.p) : ''), { T: 'ok', P: 'warn', S: '' }[e])}${esAdmin() && enCB(c) ? `<button type="button" class="linkbtn" data-baja="${esc(c.id)}">Dar de baja</button>` : ''}</span></li>`; }).join('')}</ul>` : '<p class="hint">Sin inscripciones en el reporte de Coursebox.</p>'}</section>
    <section class="sec"><h3>Le corresponden por su puesto y no está inscrito (${fN(falt.length)})</h3>${!p.puesto ? '<p class="hint">Captura el puesto para saber qué cursos le corresponden.</p>' : falt.length ? `<ul class="list-plain">${falt.map(c => `<li><span>${esc(c.codigo + ' ' + c.nombre)}</span><span class="li-acc">${badge(c.tipo === 'Normativo' ? 'Normativo' : 'No normativo', c.tipo === 'Normativo' ? 'info' : '')}${esAdmin() && enCB(c) ? `<button type="button" class="linkbtn" data-insc="${esc(c.id)}">Inscribir</button>` : ''}</span></li>`).join('')}</ul>${puedeVer('correos') ? '<div class="actions"><button class="btn secondary s" id="p-mail">Correo de invitación</button></div>' : ''}` : '<p class="hint">Está inscrito en todos los cursos de su puesto.</p>'}</section>`,
    body => {
      body.addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) abrirPersona(b.dataset.id);
        const bj = e.target.closest('[data-baja]'); if (bj) abrirBaja(cursoDe(bj.dataset.baja), [p.email]);
        const ic = e.target.closest('[data-insc]'); if (ic) abrirInscribir(cursoDe(ic.dataset.insc), [p.email]); });
      const m = $('#p-mail', body); if (m) m.onclick = () => { sessionStorage.setItem('gc-correo-preset', JSON.stringify({ tipo: 'invitacion', cursos: falt.map(c => c.id), faltan: [p.email] })); location.hash = 'correos'; };
      $('#fp', body).addEventListener('submit', async e => {
        e.preventDefault();
        const n = { ...p, nombre: $('#p-n', body).value.trim(), apellidos: $('#p-a', body).value.trim(), empresa: $('#p-e', body).value.trim(), puesto: $('#p-p', body).value.trim(), area: $('#p-ar', body).value.trim(), tia: $('#p-t', body).value.trim() };
        const g = (S.config.empresas || []).find(x => norm(x.empresa) === norm(n.empresa)); if (g) n.grupo = g.grupo;
        try { await store.save('gc_personas', n); Object.assign(p, n); toast('Guardado.'); closeDrawer(); rerender(); } catch (x) { toast('No se pudo guardar: ' + x.message, true); }
      });
    });
}

// ---------- empresa y puesto en lote: completar en el portal y enviar a Coursebox ----------
const grupoDe = e => (S.config.empresas || []).find(x => norm(x.empresa) === norm(e))?.grupo;
async function guardarPersonas(lista, que) {
  if (!lista.length) return toast('No hay cambios que guardar.', true);
  try {
    await store.saveMany('gc_personas', lista);
    lista.forEach(n => { const i = S.personas.findIndex(x => x.id === n.id); if (i >= 0) S.personas[i] = n; });
    toast(`${fN(lista.length)} ${lista.length === 1 ? 'persona actualizada' : 'personas actualizadas'} en el portal${que ? ': ' + que : ''}.`);
    rerender(); loteEmpresa();
  } catch (x) { toast('No se pudo guardar: ' + x.message, true); }
}
// Excel con columnas Correo, Empresa (o dependencia) y Puesto; las celdas vacías no borran nada
async function leerExcelEmpresas(file) {
  const wb = XLSX.read(await file.arrayBuffer()), ws = wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }).map(r => r.map(c => String(c ?? '').trim()));
  const hi = aoa.findIndex(r => r.some(c => /^(correo|email|e-mail)/i.test(c)));
  if (hi < 0) throw new Error('No encontré la columna “Correo” en la primera hoja.');
  const h = aoa[hi], iC = h.findIndex(c => /^(correo|email|e-mail)/i.test(c)), iE = h.findIndex(c => /empresa|dependencia/i.test(c)), iP = h.findIndex(c => /^puesto/i.test(c));
  if (iE < 0 && iP < 0) throw new Error('El archivo necesita una columna “Empresa” o “Puesto”.');
  const ok = [], fuera = [], malas = []; let total = 0;
  for (const r of aoa.slice(hi + 1)) {
    if (!r.some(Boolean)) continue; total++;
    const e = (r[iC] || '').toLowerCase(), empresa = iE >= 0 ? r[iE] : '', puesto = iP >= 0 ? r[iP] : '';
    if (!isEmail(e)) { malas.push(r[iC] || '(vacío)'); continue; }
    const p = S.personas.find(x => x.email === e);
    if (!p) { fuera.push(e); continue; }
    if ((empresa && empresa !== p.empresa) || (puesto && puesto !== p.puesto)) ok.push({ p, empresa, puesto });
  }
  return { ok, fuera, malas, total };
}
// plantilla con las personas del portal para llenar empresa y puesto
function plantillaEmpresas() {
  const l = [...S.personas].sort((a, b) => (!!a.empresa - !!b.empresa) || col.compare(nombreCompleto(a), nombreCompleto(b)));
  xlsxDownload('Empresas_y_puestos_' + hoy() + '.xlsx', { Personas: [['Correo', 'Nombre', 'Empresa o dependencia', 'Puesto'], ...l.map(p => [p.email, nombreCompleto(p), p.empresa || '', p.puesto || ''])] });
}

function loteEmpresa() {
  const sinEmp = S.personas.filter(p => !p.empresa), asurSin = sinEmp.filter(esASUR), conDatos = S.personas.filter(p => p.empresa || p.puesto);
  const empresas = [...new Set([...(S.config.empresas || []).map(x => x.empresa), ...S.personas.map(x => x.empresa).filter(Boolean)])].sort(col.compare);
  openDrawer('Asignación de empresas o dependencias', `${fN(S.personas.length - sinEmp.length)} de ${fN(S.personas.length)} personas con empresa · ${fN(S.personas.filter(p => p.puesto).length)} con puesto`, `
    <section class="sec"><h3>1. Completar en el portal</h3>
      ${asurSin.length ? `<div class="pw-row"><label class="fld grow"><span class="label">Empresa para las ${fN(asurSin.length)} cuentas @asur.com.mx sin empresa</span><input id="l-asur" value="ASUR" list="dl-emp2"></label><button type="button" class="btn secondary s" id="l-asur-ok">Ponerla</button></div><datalist id="dl-emp2">${empresas.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : '<p class="hint">Todas las cuentas @asur.com.mx ya tienen empresa.</p>'}
      <div class="sec" style="margin-top:14px"><span class="label">Subir un Excel</span>
        <p class="hint">Con las columnas <b>Correo</b>, <b>Empresa o dependencia</b> y <b>Puesto</b>. Las celdas vacías no borran lo que ya hay. <button type="button" class="linkbtn" id="l-plant">Descargar plantilla con las personas del portal</button></p>
        ${dropHTML('Excel de empresas y puestos (.xlsx)', 'Primera hoja; el encabezado puede estar en cualquier fila.', '.xlsx,.xls,.csv')}
        <div id="l-pres" role="status"></div></div></section>
    <section class="sec"><h3>2. Enviar a Coursebox</h3>
      <p class="hint">${fN(conDatos.length)} ${conDatos.length === 1 ? 'persona tiene' : 'personas tienen'} empresa o puesto en el portal. Primero se consulta Coursebox para ver qué cambiaría; no se envía nada hasta que confirmes. Solo se cambian “Empresa o Dependencia” y “Puesto”, nunca otros datos del perfil.</p>
      ${conDatos.length ? '<div class="actions"><button type="button" class="btn" id="l-prev">Ver qué cambia en Coursebox</button></div>' : ''}
      <div id="l-res" role="status" aria-live="polite"></div></section>`, body => {
    const a = $('#l-asur-ok', body); if (a) a.onclick = () => {
      const v = $('#l-asur', body).value.trim(); if (!v) return toast('Escribe la empresa.', true);
      guardarPersonas(asurSin.map(p => ({ ...p, empresa: v, grupo: grupoDe(v) || p.grupo })), 'empresa ' + v);
    };
    $('#l-plant', body).onclick = plantillaEmpresas;
    dropZone(body.querySelector('.drop'), '.xlsx,.xls,.csv', async fs => {
      const o = $('#l-pres', body); let r;
      try { r = await leerExcelEmpresas(fs[0]); } catch (x) { o.innerHTML = `<p class="msg bad">${esc(x.message)}</p>`; return; }
      o.innerHTML = `<p class="msg ${r.fuera.length || r.malas.length ? 'warn' : 'ok'}">${fN(r.ok.length)} ${r.ok.length === 1 ? 'persona cambia' : 'personas cambian'}${r.fuera.length ? ` · ${fN(r.fuera.length)} ${r.fuera.length === 1 ? 'correo no está' : 'correos no están'} en Personas` : ''}${r.malas.length ? ` · ${fN(r.malas.length)} ${r.malas.length === 1 ? 'fila' : 'filas'} sin correo válido` : ''} (${fN(r.total)} ${r.total === 1 ? 'fila leída' : 'filas leídas'} de ${esc(fs[0].name)}).</p>
        ${r.ok.length ? `<ul class="list-plain">${r.ok.slice(0, 60).map(x => `<li><span>${esc(nombreCompleto(x.p) || x.p.email)}<br><small class="muted">${x.empresa ? `Empresa: ${esc(x.p.empresa || '—')} → <b>${esc(x.empresa)}</b>` : ''}${x.empresa && x.puesto ? ' · ' : ''}${x.puesto ? `Puesto: ${esc(x.p.puesto || '—')} → <b>${esc(x.puesto)}</b>` : ''}</small></span></li>`).join('')}</ul>${r.ok.length > 60 ? `<p class="hint">Y ${fN(r.ok.length - 60)} más.</p>` : ''}<div class="actions"><button type="button" class="btn s" id="l-pg">Guardar ${fN(r.ok.length)} en el portal</button></div>` : ''}
        ${r.fuera.length ? `<details class="box"><summary>Correos que no están en Personas</summary><p class="hint">${r.fuera.map(esc).join(', ')}</p></details>` : ''}`;
      const g = $('#l-pg', o); if (g) g.onclick = () => guardarPersonas(r.ok.map(x => ({ ...x.p, empresa: x.empresa || x.p.empresa, puesto: x.puesto || x.p.puesto, grupo: grupoDe(x.empresa) || x.p.grupo })), 'Excel ' + fs[0].name);
    });
    const pv = $('#l-prev', body); if (pv) pv.onclick = () => previaCoursebox(conDatos, $('#l-res', body), pv);
  });
}

// asignar una empresa a las personas seleccionadas; opcionalmente se publica en Coursebox
function asignarEmpresa(lista) {
  if (!lista.length) return;
  const empresas = [...new Set([...(S.config.empresas || []).map(x => x.empresa), ...S.personas.map(x => x.empresa).filter(Boolean)])].sort(col.compare);
  const comun = new Set(lista.map(p => p.empresa || '')).size === 1 ? lista[0].empresa || '' : '';
  openDrawer('Asignar empresa', `${fN(lista.length)} ${lista.length === 1 ? 'persona seleccionada' : 'personas seleccionadas'}`, `
    <form id="ae" class="stack-v">
      <label class="fld"><span class="label">Empresa o dependencia</span><input id="ae-e" value="${esc(comun)}" list="dl-ae" required autocomplete="off"><datalist id="dl-ae">${empresas.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
      <label class="check"><input type="checkbox" id="ae-cb" checked> Publicarla también en Coursebox (“Empresa o Dependencia”)</label>
      <div class="actions"><button class="btn" id="ae-ok">Asignar</button></div>
      <div id="ae-res" role="status" aria-live="polite"></div>
      <details class="box"><summary>Personas seleccionadas</summary><ul class="list-plain">${lista.map(p => `<li><span>${esc(nombreCompleto(p) || p.email)}<br><small class="muted">${esc(p.email)}${p.empresa ? ' · ' + esc(p.empresa) : ''}</small></span></li>`).join('')}</ul></details>
    </form>`, body => {
    $('#ae', body).onsubmit = async e => {
      e.preventDefault();
      const v = $('#ae-e', body).value.trim(), cb = $('#ae-cb', body).checked, o = $('#ae-res', body), b = $('#ae-ok', body);
      if (!v) return toast('Escribe la empresa.', true);
      if (cb && !await confirmar(`Se asignará “${v}” a ${fN(lista.length)} ${lista.length === 1 ? 'persona' : 'personas'} en el portal y en Coursebox. En Coursebox solo cambian la empresa y, si ya lo tienen capturado, el puesto. ¿Continuar?`, 'Asignar en Coursebox')) return;
      b.disabled = true;
      const nuevos = lista.map(p => ({ ...p, empresa: v, grupo: grupoDe(v) || p.grupo }));
      try {
        await store.saveMany('gc_personas', nuevos);
        nuevos.forEach(n => { const i = S.personas.findIndex(x => x.id === n.id); if (i >= 0) S.personas[i] = n; });
      } catch (x) { o.innerHTML = `<p class="msg bad">No se pudo guardar en el portal: ${esc(x.message)}</p>`; b.disabled = false; return; }
      if (!cb) { toast(`Empresa asignada a ${fN(nuevos.length)} ${nuevos.length === 1 ? 'persona' : 'personas'} en el portal.`); SEL = new Set(); closeDrawer(); rerender(); return; }
      let fin;
      try { fin = await enLotes('enviar', nuevos, (i, n) => { o.innerHTML = `<p class="msg">Guardado en el portal. Publicando en Coursebox… ${fN(Math.min(i + LOTE, n))} de ${fN(n)}.</p>`; }); }
      catch (x) { o.innerHTML = `<p class="msg bad">Quedó guardado en el portal, pero no se pudo publicar en Coursebox: ${esc(x.message.replace(/\.+$/, ""))}. Puedes reintentarlo desde “Asignación de empresas o dependencias”.</p>`; SEL = new Set(); rerender(); return; }
      const ok = fin.filter(r => r.enviado), igual = fin.filter(r => r.encontrado && !r.cambia), nof = fin.filter(r => !r.encontrado), mal = fin.filter(r => r.encontrado && r.cambia && !r.enviado);
      o.innerHTML = `<p class="msg ${nof.length || mal.length ? 'warn' : 'ok'}">Guardado en el portal. En Coursebox: <b>${fN(ok.length)} ${ok.length === 1 ? 'actualizada' : 'actualizadas'}</b>${igual.length ? ` · ${fN(igual.length)} ya la ${igual.length === 1 ? 'tenía' : 'tenían'}` : ''}${nof.length ? ` · ${fN(nof.length)} no ${nof.length === 1 ? 'se encontró' : 'se encontraron'}` : ''}${mal.length ? ` · ${fN(mal.length)} con error` : ''}.</p>
        ${nof.length ? `<p class="hint">No encontrados (no están inscritos en ningún curso de Coursebox): ${nof.map(r => esc(r.email)).join(', ')}</p>` : ''}
        ${mal.length ? `<ul class="list-plain">${mal.map(r => `<li><span>${esc(r.email)}<br><small class="muted">${esc(r.error || '')}</small></span></li>`).join('')}</ul>` : ''}`;
      toast(`Empresa asignada: ${fN(ok.length)} ${ok.length === 1 ? 'persona actualizada' : 'personas actualizadas'} en Coursebox.`, !!(nof.length || mal.length));
      SEL = new Set(); rerender();
    };
  });
}

// consulta Coursebox en lotes de 80 y muestra qué cambiaría; luego envía solo lo que cambia
const LOTE = 80;
async function enLotes(paso, lista, avance) {
  const out = [];
  for (let i = 0; i < lista.length; i += LOTE) {
    avance(i, lista.length);
    const parte = lista.slice(i, i + LOTE).map(p => ({ email: p.email, ...(p.empresa ? { empresa: p.empresa } : {}), ...(p.puesto ? { puesto: p.puesto } : {}) }));
    out.push(...await cbUsuarios(paso, parte));
  }
  return out;
}
async function previaCoursebox(lista, o, btn) {
  btn.disabled = true;
  let res;
  try { res = await enLotes('previa', lista, (i, n) => { o.innerHTML = `<p class="msg">Consultando Coursebox… ${fN(Math.min(i + LOTE, n))} de ${fN(n)} personas. Puede tardar un minuto.</p>`; }); }
  catch (x) { o.innerHTML = `<p class="msg bad">${esc(x.message)}</p>`; btn.disabled = false; return; }
  btn.disabled = false;
  const por = new Map(lista.map(p => [p.email, p])), cambian = res.filter(r => r.cambia), iguales = res.filter(r => r.encontrado && !r.cambia), nof = res.filter(r => !r.encontrado);
  const conViejos = cambian.filter(r => (r.viejos || []).length);
  const fila = r => { const p = por.get(r.email), v = (a, b) => a === b ? esc(b || '—') : `${esc(a || '—')} → <b>${esc(b)}</b>`;
    return `<li><span>${esc(nombreCompleto(p) || r.email)}<br><small class="muted">Empresa: ${v(r.antes.empresa, p.empresa || r.antes.empresa)} · Puesto: ${v(r.antes.puesto, p.puesto || r.antes.puesto)}${(r.viejos || []).length ? ` · <span class="warn-t">se borrará el campo anterior ${r.viejos.map(f => esc(f.fieldName + ': ' + f.fieldValue)).join(', ')}</span>` : ''}</small></span></li>`; };
  o.innerHTML = `<p class="msg ${nof.length ? 'warn' : 'ok'}"><b>${fN(cambian.length)} ${cambian.length === 1 ? 'cambia' : 'cambian'}</b> · ${fN(iguales.length)} ya ${iguales.length === 1 ? 'está igual' : 'están iguales'}${nof.length ? ` · ${fN(nof.length)} no ${nof.length === 1 ? 'se encontró' : 'se encontraron'} en Coursebox` : ''}.</p>
    ${conViejos.length ? `<p class="msg warn">${fN(conViejos.length)} ${conViejos.length === 1 ? 'persona tiene' : 'personas tienen'} datos en un campo que Coursebox ya no usa; al actualizar, Coursebox lo borra. Si ese dato sirve, cópialo antes a la empresa o al puesto en el portal.</p>` : ''}
    ${cambian.length ? `<ul class="list-plain">${cambian.slice(0, 200).map(fila).join('')}</ul>${cambian.length > 200 ? `<p class="hint">Y ${fN(cambian.length - 200)} más.</p>` : ''}
      <div class="actions"><button type="button" class="btn" id="l-env">Enviar ${fN(cambian.length)} ${cambian.length === 1 ? 'cambio' : 'cambios'} a Coursebox</button></div>` : ''}
    ${nof.length ? `<details class="box"><summary>No encontrados en Coursebox (${fN(nof.length)})</summary><p class="hint">Coursebox no deja leer usuarios directamente: se buscan entre los inscritos de los cursos, así que no aparece quien no está inscrito en ninguno. ${nof.map(r => esc(r.email)).join(', ')}</p></details>` : ''}`;
  const env = $('#l-env', o); if (env) env.onclick = async () => {
    if (!await confirmar(`Se cambiarán empresa y/o puesto de ${fN(cambian.length)} ${cambian.length === 1 ? 'persona' : 'personas'} en Coursebox. Solo esos dos campos. ¿Continuar?`, 'Cambiar en Coursebox')) return;
    env.disabled = true; const sel = cambian.map(r => por.get(r.email));
    let fin;
    try { fin = await enLotes('enviar', sel, (i, n) => { o.innerHTML = `<p class="msg">Enviando a Coursebox… ${fN(Math.min(i + LOTE, n))} de ${fN(n)} personas.</p>`; }); }
    catch (x) { o.innerHTML = `<p class="msg bad">Se interrumpió el envío: ${esc(x.message.replace(/\.+$/, ""))}. Vuelve a consultar para ver qué quedó pendiente.</p>`; return; }
    const ok = fin.filter(r => r.enviado), mal = fin.filter(r => r.encontrado && r.cambia && !r.enviado);
    o.innerHTML = `<p class="msg ${mal.length ? 'warn' : 'ok'}"><b>${fN(ok.length)} ${ok.length === 1 ? 'persona actualizada' : 'personas actualizadas'} en Coursebox.</b>${mal.length ? ` ${fN(mal.length)} no se pudieron actualizar.` : ''}</p>
      ${mal.length ? `<ul class="list-plain">${mal.map(r => `<li><span>${esc(r.email)}<br><small class="muted">${esc(r.error || '')}</small></span></li>`).join('')}</ul>` : ''}
      <p class="hint">Para confirmarlo, revisa a la persona en Coursebox (pestaña Usuarios): Empresa o Dependencia y Puesto ya deben venir llenos. El portal lo verá con la consulta de mañana.</p>`;
    toast(`${fN(ok.length)} personas actualizadas en Coursebox.`, !!mal.length);
  };
}

const gruposDe = p => puedeGrupos() ? gruposTodos().filter(g => (g.miembros || []).includes(p.email)) : [];
// opciones de grupo: canales de Coursebox (Administrador) y grupos del portal
function optsGrupos(sel) {
  const cb = esAdmin() ? canalesP() : [], pg = gruposP();
  return (cb.length ? `<optgroup label="Grupos de Coursebox">${opts(cb.map(g => [g.id, g.nombre]), sel)}</optgroup>` : '')
    + (pg.length ? (cb.length ? `<optgroup label="Grupos del portal">${opts(pg.map(g => [g.id, g.nombre]), sel)}</optgroup>` : opts(pg.map(g => [g.id, g.nombre]), sel)) : '');
}
// agregar o quitar a las seleccionadas de un canal de Coursebox (con vista previa y confirmación)
function canalDesdeSeleccion(c, lista, op) {
  const ag = op === 'agregar';
  openDrawer(`${ag ? 'Agregar a' : 'Quitar de'} “${c.nombre}”`, `${fN(lista.length)} ${lista.length === 1 ? 'persona seleccionada' : 'personas seleccionadas'} · grupo de Coursebox`, `
    <p class="hint">${ag ? 'Se agregan al grupo en Coursebox.' : 'Se quitan del grupo en Coursebox.'} Primero se consulta qué cambia; no se aplica nada hasta que confirmes.</p>
    <div class="actions"><button type="button" class="btn" id="cs-rev">Revisar en Coursebox</button></div>
    <div id="cs-res" role="status" aria-live="polite"></div>
    <details class="box"><summary>Personas seleccionadas</summary><ul class="list-plain">${lista.map(p => `<li><span>${esc(nombreCompleto(p) || p.email)}<br><small class="muted">${esc(p.email)}</small></span></li>`).join('')}</ul></details>`, body => {
    const b = $('#cs-rev', body), emails = lista.map(p => p.email);
    b.onclick = () => flujoCanal(c, ag ? emails : [], ag ? [] : emails, $('#cs-res', body), b, () => { SEL = new Set(); });
    b.click();
  });
}

// crear o editar un grupo de personas
export function abrirGrupo(id) {
  const g0 = id ? gruposP().find(x => x.id === id) : null, g = g0 ? { ...g0, miembros: [...(g0.miembros || [])] } : { id: 'grupo:' + uid(), nombre: '', descripcion: '', miembros: [], creado: hoy(), por: S.me.email };
  const nom = e => { const p = S.personas.find(x => x.email === e); return p ? nombreCompleto(p) || e : e; };
  openDrawer(g0 ? g0.nombre : 'Nuevo grupo', g0 ? `${fN(g.miembros.length)} personas · creado ${fDate(g.creado)}` : 'Una lista de personas para filtrar y para enviarles correos.', `
    <form id="fgr" class="stack-v">
      <label class="fld"><span class="label">Nombre</span><input id="g-n" value="${esc(g.nombre)}" required placeholder="p. ej. Supervisores de turno"></label>
      <label class="fld"><span class="label">Descripción (opcional)</span><input id="g-d" value="${esc(g.descripcion || '')}"></label>
      <div><span class="label">Agregar personas</span>
        <div class="pw-row" style="margin-top:6px"><label class="fld"><span class="vh">Buscar persona</span><input id="g-q" list="dl-per" placeholder="Nombre o correo"></label><button class="btn secondary s" type="button" id="g-add">Agregar</button></div>
        <datalist id="dl-per">${S.personas.slice(0, 2000).map(p => `<option value="${esc(p.email)}">${esc(nombreCompleto(p))}</option>`).join('')}</datalist>
        <details class="box"><summary>Pegar varios correos</summary><textarea id="g-paste" style="min-height:70px;margin-top:8px" placeholder="correo1@asur.com.mx; correo2@empresa.com"></textarea><div class="actions" style="margin-top:8px"><button class="btn secondary s" type="button" id="g-pp">Agregar correos</button></div></details></div>
      <div><span class="label" id="g-cnt"></span><ul class="list-plain g-mem" id="g-mem"></ul></div>
      <div class="actions"><button class="btn">Guardar grupo</button>${g0 ? '<button class="btn danger" type="button" id="g-del">Eliminar grupo</button>' : ''}</div>
    </form>`, body => {
    const draw = () => { $('#g-cnt', body).textContent = `Integrantes (${fN(g.miembros.length)})`; $('#g-mem', body).innerHTML = g.miembros.map(e => `<li><span>${esc(nom(e))}<br><small class="muted">${esc(e)}</small></span><button type="button" class="linkbtn" data-rm="${esc(e)}" aria-label="Quitar ${esc(e)}">Quitar</button></li>`).join('') || '<li class="hint">Sin integrantes todavía.</li>'; };
    draw();
    const add = v => { const e = v.trim().toLowerCase(); if (!isEmail(e)) return false; if (!g.miembros.includes(e)) g.miembros.push(e); return true; };
    $('#g-add', body).onclick = () => { const q = $('#g-q', body).value; const p = S.personas.find(x => x.email === q.trim().toLowerCase()) || S.personas.find(x => norm(nombreCompleto(x)) === norm(q)); if (!add(p ? p.email : q)) return toast('Elige una persona de la lista o escribe un correo.', true); $('#g-q', body).value = ''; draw(); };
    $('#g-q', body).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#g-add', body).click(); } };
    $('#g-pp', body).onclick = () => { const n = $('#g-paste', body).value.split(/[\s,;]+/).filter(add).length; $('#g-paste', body).value = ''; toast(`${n} correos agregados.`); draw(); };
    body.addEventListener('click', e => { const r = e.target.closest('[data-rm]'); if (r) { g.miembros = g.miembros.filter(x => x !== r.dataset.rm); draw(); } });
    $('#fgr', body).onsubmit = async e => {
      e.preventDefault(); g.nombre = $('#g-n', body).value.trim(); g.descripcion = $('#g-d', body).value.trim(); if (!g.nombre) return toast('Ponle nombre al grupo.', true);
      try { await guardarGrupo(g); toast('Grupo guardado.'); F.grupo = g.id; closeDrawer(); rerender(); } catch (x) { toast('No se pudo guardar: ' + x.message, true); }
    };
    const d = $('#g-del', body); if (d) d.onclick = async () => { if (!armar(d, 'Pulsa otra vez para eliminar')) return; try { await borrarGrupo(g.id); if (F.grupo === g.id) F.grupo = ''; toast('Grupo eliminado.'); closeDrawer(); rerender(); } catch (x) { toast(x.message, true); } };
  });
}
