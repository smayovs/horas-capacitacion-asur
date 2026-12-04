// Personas: quién está en Coursebox, de qué empresa y puesto, qué cursos tiene y cuáles le faltan
import { $, $$, esc, fN, fP, fDate, toast, table, openDrawer, closeDrawer, opts, badge, norm, col, xlsxDownload, hoy, dropHTML, dropZone, uid, isEmail } from './util.js';
import { S, store, esAdmin, IX, estadoFila, EST, nombreCompleto, esASUR, puedeVer, puedeGrupos, gruposP, guardarGrupo, borrarGrupo } from './datos.js';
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
  const dupIds = new Set(duplicados().flat().map(p => p.id));
  const empresas = [...new Set(S.personas.map(p => p.empresa).filter(Boolean))].sort(col.compare);
  const puestos = [...new Set(S.personas.map(p => p.puesto).filter(Boolean))].sort(col.compare);
  const nDup = duplicados().length;
  el.innerHTML = `<div class="page-title"><div><h2>Personas</h2><p class="lead">Usuarios de la plataforma con su empresa y puesto, sus cursos y los que les faltan según los puestos destinatarios de cada curso. Pulsa un nombre para ver el detalle.</p></div>
    <div class="actions" style="margin:0"><button class="btn secondary" id="xls">Descargar Excel</button></div></div>
    ${puedeGrupos() ? `<section class="grupos"><div class="card-h"><h3>Grupos</h3><span class="hint">Listas de personas para filtrar y enviar correos. Selecciona personas en la tabla y agrégalas a un grupo.</span><button class="btn secondary s" id="g-new">Nuevo grupo</button></div>
      <div class="g-chips" id="gchips"></div></section>` : ''}
    ${!S.personas.some(p => p.empresa || p.puesto) && S.personas.length ? '<p class="msg warn">Coursebox exporta la empresa y el puesto vacíos, así que esas columnas no se muestran todavía. Se llenan con las altas que generes en el portal o editando a cada persona. Con el puesto capturado, el portal sabe qué cursos le faltan.</p>' : ''}
    <div class="toolbar">
      <label class="fld grow"><span class="label">Buscar</span><input type="search" id="q" placeholder="Nombre o correo" value="${esc(F.q)}"></label>
      ${empresas.length ? `<label class="fld"><span class="label">Empresa</span><select id="fe"><option value="">Todas</option>${opts(empresas, F.empresa)}<option value="-" ${F.empresa === '-' ? 'selected' : ''}>Sin empresa</option></select></label>` : ''}
      ${puestos.length ? `<label class="fld"><span class="label">Puesto</span><select id="fp"><option value="">Todos</option>${opts(puestos, F.puesto)}<option value="-" ${F.puesto === '-' ? 'selected' : ''}>Sin puesto</option></select></label>` : ''}
      <label class="fld"><span class="label">Correo</span><select id="ft">${opts([['', 'Todos'], ['asur', '@asur.com.mx'], ['ext', 'Otros dominios']], F.tipo)}</select></label>
      ${puedeGrupos() ? `<label class="fld"><span class="label">Grupo</span><select id="fg"><option value="">Todos</option>${opts(gruposP().map(g => [g.id, g.nombre]), F.grupo)}</select></label>` : ''}
      <label class="fld"><span class="label">Mostrar</span><select id="fv">${opts([['', 'Todas'], ['dup', `Con más de una cuenta (${nDup} personas, ${dupIds.size} cuentas)`], ...(puestos.length ? [['falt', 'Con cursos por inscribir']] : []), ['sin', 'Sin cursos']], F.vista)}</select></label>
    </div>
    <div class="panel-s"><div class="sel-bar"><p class="hint" id="cuenta"></p>${puedeGrupos() ? `<div class="bulk" id="selbar" hidden><b id="nsel"></b>
      <button class="btn secondary s" id="sel-all">Seleccionar las ${'<span id="nfil"></span>'} del filtro</button>
      <label class="fld"><span class="vh">Grupo</span><select id="sel-g"><option value="">Agregar a grupo…</option>${opts(gruposP().map(g => [g.id, g.nombre]))}<option value="+">+ Nuevo grupo con la selección</option></select></label>
      ${F.grupo ? '<button class="btn ghost s" id="sel-out">Quitar del grupo</button>' : ''}<button class="btn ghost s" id="sel-clr">Limpiar</button></div>` : ''}</div><div id="tabla"></div></div>`;
  let rows = [];
  const draw = () => {
    const q = norm(F.q);
    rows = S.personas.filter(p => (!q || norm(nombreCompleto(p) + ' ' + p.email).includes(q)) && (!F.empresa || (F.empresa === '-' ? !p.empresa : p.empresa === F.empresa))
      && (!F.puesto || (F.puesto === '-' ? !p.puesto : p.puesto === F.puesto)) && (!F.tipo || (F.tipo === 'asur') === esASUR(p)))
      .map(p => ({ p, ...info(p) }))
      .filter(x => !F.vista || (F.vista === 'dup' ? dupIds.has(x.p.id) : F.vista === 'falt' ? x.falt.length : !x.ins.length))
      .filter(x => !F.grupo || (gruposP().find(g => g.id === F.grupo)?.miembros || []).includes(x.p.email));
    $('#cuenta').textContent = `${fN(rows.length)} de ${fN(S.personas.length)} personas`;
    selbar();
    table($('#tabla'), rows, [
      ...(puedeGrupos() ? [{ k: 'sel', l: '', html: x => `<input type="checkbox" class="rowsel" data-sel="${esc(x.p.id)}" ${SEL.has(x.p.id) ? 'checked' : ''} aria-label="Seleccionar ${esc(nombreCompleto(x.p) || x.p.email)}">` }] : []),
      { k: 'n', l: 'Persona', v: x => nombreCompleto(x.p), html: x => `<button class="cname-btn" data-id="${esc(x.p.id)}">${esc(nombreCompleto(x.p) || x.p.email)}</button><span class="code">${esc(x.p.email)}</span>${dupIds.has(x.p.id) ? ' ' + badge('Otra cuenta', 'warn') : ''}` },
      ...(empresas.length ? [{ k: 'empresa', l: 'Empresa', v: x => x.p.empresa, html: x => esc(x.p.empresa) || '<span class="muted">—</span>' }] : []),
      ...(puestos.length ? [{ k: 'puesto', l: 'Puesto', v: x => x.p.puesto, html: x => esc(x.p.puesto) || '<span class="muted">—</span>' }] : []),
      { k: 'ins', l: 'Cursos', num: 1, v: x => x.ins.length, html: x => fN(x.ins.length) },
      { k: 'ter', l: 'Terminados', num: 1, v: x => x.ter, html: x => fN(x.ter) },
      ...(puestos.length ? [{ k: 'falt', l: 'Por inscribir', num: 1, v: x => x.falt.length, html: x => x.falt.length ? badge(fN(x.falt.length), 'warn') : '0' }] : []),
      ...(puedeGrupos() && gruposP().length ? [{ k: 'g', l: 'Grupos', v: x => gruposDe(x.p).length, html: x => gruposDe(x.p).map(g => `<span class="tag">${esc(g.nombre)}</span>`).join(' ') }] : []),
    ], { sort: 'n', onClick: e => { const b = e.target.closest('[data-id]'); if (b) abrirPersona(b.dataset.id); } });
  };
  const chips = () => { const c = $('#gchips'); if (!c) return; c.innerHTML = gruposP().map(g => `<button class="g-chip" data-gf="${esc(g.id)}" aria-pressed="${F.grupo === g.id}"><b>${esc(g.nombre)}</b><span>${fN((g.miembros || []).length)}</span></button>`).join('') || '<p class="hint" style="margin:0">Aún no hay grupos. Crea uno, p. ej. “Supervisores de turno” o “Nuevo ingreso diciembre”.</p>'; };
  function selbar() {
    const b = $('#selbar'); if (!b) return; b.hidden = !SEL.size && !rows.length; $('#nsel').textContent = SEL.size ? `${fN(SEL.size)} seleccionadas` : '';
    $('#nfil').textContent = fN(rows.length); $('#sel-all').hidden = !rows.length || rows.every(x => SEL.has(x.p.id));
    $$('#sel-g, #sel-out, #sel-clr', el).forEach(x => x.closest('label,button').hidden = !SEL.size);
  }
  chips(); draw();
  el.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.sel) { t.checked ? SEL.add(t.dataset.sel) : SEL.delete(t.dataset.sel); selbar(); }
    if (t.id === 'sel-g' && t.value) {
      const emails = [...SEL]; let g;
      if (t.value === '+') { const n = prompt('Nombre del grupo nuevo:'); if (!n?.trim()) { t.value = ''; return; } g = { id: 'grupo:' + uid(), nombre: n.trim(), miembros: [], creado: hoy(), por: S.me.email }; }
      else g = { ...gruposP().find(x => x.id === t.value) };
      const antes = (g.miembros || []).length; g.miembros = [...new Set([...(g.miembros || []), ...emails])];
      try { await guardarGrupo(g); toast(`${fN(g.miembros.length - antes)} personas agregadas a “${g.nombre}”.`); SEL = new Set(); rerender(); } catch (x) { toast('No se pudo guardar: ' + x.message, true); }
    }
  });
  el.addEventListener('click', async e => {
    const t = e.target;
    const gf = t.closest('[data-gf]'); if (gf) { F.grupo = F.grupo === gf.dataset.gf ? '' : gf.dataset.gf; rerender(); return; }
    if (t.closest('#g-new')) return abrirGrupo(null);
    if (t.closest('#sel-all')) { rows.forEach(x => SEL.add(x.p.id)); draw(); }
    if (t.closest('#sel-clr')) { SEL = new Set(); draw(); }
    if (t.closest('#sel-out')) { const g = { ...gruposP().find(x => x.id === F.grupo) }; g.miembros = (g.miembros || []).filter(m => !SEL.has(m)); try { await guardarGrupo(g); toast('Quitadas del grupo.'); SEL = new Set(); rerender(); } catch (x) { toast(x.message, true); } }
  });
  if (F.grupo && puedeGrupos()) { const g = gruposP().find(x => x.id === F.grupo); if (g) { const h = document.createElement('div'); h.className = 'msg g-sel'; h.innerHTML = `Grupo <b>${esc(g.nombre)}</b>${g.descripcion ? ' · ' + esc(g.descripcion) : ''} · ${fN((g.miembros || []).length)} personas <span class="actions" style="margin:0;display:inline-flex"><button class="btn secondary s" data-ged="${esc(g.id)}">Editar grupo</button>${puedeVer('correos') ? `<button class="btn secondary s" data-gmail="${esc(g.id)}">Correo al grupo</button>` : ''}</span>`; $('.toolbar', el).before(h);
    h.onclick = ev => { if (ev.target.closest('[data-ged]')) abrirGrupo(g.id); if (ev.target.closest('[data-gmail]')) { sessionStorage.setItem('gc-correo-preset', JSON.stringify({ tipo: 'aviso', cursos: [], grupos: [g.id] })); location.hash = 'correos'; } }; } }
  const bind = (id, k) => $('#' + id)?.addEventListener('input', e => { F[k] = e.target.value; draw(); });
  bind('q', 'q'); bind('fe', 'empresa'); bind('fp', 'puesto'); bind('ft', 'tipo'); bind('fv', 'vista'); if ($('#fg')) $('#fg').addEventListener('input', e => { F.grupo = e.target.value; rerender(); });
  $('#xls').onclick = () => xlsxDownload('Personas_' + hoy() + '.xlsx', { Personas: [['Nombre(s)', 'Apellido(s)', 'Correo', 'Empresa', 'Puesto', 'Grupo empresarial', 'Área de la persona', 'No. TIA', 'Cursos', 'Terminados', 'Cursos por inscribir', 'Grupos del portal'],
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
    <section class="sec"><h3>Cursos (${fN(ins.length)})</h3>${ins.length ? `<ul class="list-plain">${ins.map(x => { const c = cursoDe(x.curso), e = estadoFila(x); return `<li><span>${esc(c ? (c.codigo + ' ' + c.nombre) : x.curso.replace(/^rep:/, ''))}<br><small class="muted">Inscrito ${fDate(x.i)}${x.fin ? ' · terminó ' + fDate(x.fin) : ''}</small></span>${badge(EST[e] + (e === 'P' ? ' ' + fP(x.p) : ''), { T: 'ok', P: 'warn', S: '' }[e])}</li>`; }).join('')}</ul>` : '<p class="hint">Sin inscripciones en el reporte de Coursebox.</p>'}</section>
    <section class="sec"><h3>Le corresponden por su puesto y no está inscrito (${fN(falt.length)})</h3>${!p.puesto ? '<p class="hint">Captura el puesto para saber qué cursos le corresponden.</p>' : falt.length ? `<ul class="list-plain">${falt.map(c => `<li><span>${esc(c.codigo + ' ' + c.nombre)}</span>${badge(c.tipo === 'Normativo' ? 'Normativo' : 'No normativo', c.tipo === 'Normativo' ? 'bad' : '')}</li>`).join('')}</ul>${puedeVer('correos') ? '<div class="actions"><button class="btn secondary s" id="p-mail">Correo de invitación</button></div>' : ''}` : '<p class="hint">Está inscrito en todos los cursos de su puesto.</p>'}</section>`,
    body => {
      body.addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) abrirPersona(b.dataset.id); });
      const m = $('#p-mail', body); if (m) m.onclick = () => { sessionStorage.setItem('gc-correo-preset', JSON.stringify({ tipo: 'invitacion', cursos: falt.map(c => c.id), faltan: [p.email] })); location.hash = 'correos'; };
      $('#fp', body).addEventListener('submit', async e => {
        e.preventDefault();
        const n = { ...p, nombre: $('#p-n', body).value.trim(), apellidos: $('#p-a', body).value.trim(), empresa: $('#p-e', body).value.trim(), puesto: $('#p-p', body).value.trim(), area: $('#p-ar', body).value.trim(), tia: $('#p-t', body).value.trim() };
        const g = (S.config.empresas || []).find(x => norm(x.empresa) === norm(n.empresa)); if (g) n.grupo = g.grupo;
        try { await store.save('gc_personas', n); Object.assign(p, n); toast('Guardado.'); closeDrawer(); rerender(); } catch (x) { toast('No se pudo guardar: ' + x.message, true); }
      });
    });
}

const gruposDe = p => puedeGrupos() ? gruposP().filter(g => (g.miembros || []).includes(p.email)) : [];

// crear o editar un grupo de personas
function abrirGrupo(id) {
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
    const d = $('#g-del', body); if (d) d.onclick = async () => { if (!d.classList.contains('armed')) { d.classList.add('armed'); d.textContent = 'Pulsa otra vez para eliminar'; return; } try { await borrarGrupo(g.id); if (F.grupo === g.id) F.grupo = ''; toast('Grupo eliminado.'); closeDrawer(); rerender(); } catch (x) { toast(x.message, true); } };
  });
}
