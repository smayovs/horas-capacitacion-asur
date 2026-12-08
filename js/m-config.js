// Configuración (solo Administrador): fuentes de datos, datos generales, áreas y puestos, fichas, correos, usuarios, permisos y respaldo
import { guiaHTML } from './guias.js';
import { $, $$, esc, fN, fDate, toast, armar, dropHTML, dropZone, readText, download, hoy, AREAS_DEF, setAreas, areaNombre, fileToDataURL, col, norm } from './util.js';
import { S, DEMO, store, general, GENERAL_DEF, prepararReporte, publicarReporte, resumenReporte, textoConciliacion } from './datos.js';
import { rerender, importarUsuarios } from './m-inicio.js';
import { DEFAULTS as FICHA_DEF, EXCLUIR_DEF, responsableDef } from './m-fichas.js';
import { CORREO_DEF, CONTACTOS_DEF, legible } from './m-correos.js';
import usuarios, { permisosUI } from './m-usuarios.js';

export const SECCIONES = [
  ['fuentes', 'Fuentes de datos', 'Reporte de avance y cuentas de Coursebox'],
  ['general', 'General', 'Nombre de la gerencia, plataforma y grupo ASUR'],
  ['catalogo', 'Áreas y grupos de puestos', 'Áreas de los cursos y grupos de puestos a los que van dirigidos'],
  ['fichas', 'Valores de fichas', 'Valores por defecto y temario'],
  ['correos', 'Diseño de correos', 'Logos, colores, pie y contactos'],
  ['usuarios', 'Usuarios', 'Quién entra al portal'],
  ['permisos', 'Permisos', 'Módulos que ve cada perfil'],
  ['respaldo', 'Respaldo', 'Descargar o restaurar los datos'],
];

export default function config(el) {
  const sec = (/#config\/(\w+)/.exec(location.hash) || [])[1] || 'fuentes';
  el.innerHTML = `<div class="page-title"><div><h2>Configuración</h2><p class="lead">Ajusta el portal: de dónde salen los datos, catálogos, valores por defecto, diseño de los correos, usuarios y permisos.</p></div></div>
    <div class="cfg"><section class="panel-s cfg-body" id="cfg"></section></div>`;
  const body = $('#cfg', el);
  ({ fuentes, general: generalUI, catalogo, fichas: fichasUI, correos: correosUI, usuarios, permisos: permisosUI, respaldo }[sec] || fuentes)(body);
  // en Configuración nada se guarda solo: al editar, junto a cada botón Guardar aparece el aviso
  const sucio = e => { if (e.target.closest('.drop, [type=search], .no-sucio') || !e.target.matches('input, select, textarea')) return;
    $$('.actions', body).forEach(a => { if ([...a.querySelectorAll('button')].some(b => /^Guardar/.test(b.textContent.trim())) && !a.querySelector('.sucio')) a.insertAdjacentHTML('beforeend', '<span class="hint sucio" role="status">Cambios sin guardar</span>'); }); };
  body.addEventListener('input', sucio); body.addEventListener('change', sucio);
}

const guardar = async (clave, valor, msg = 'Cambios guardados.') => {
  try { await store.setConfig(clave, valor); toast(msg); document.querySelectorAll('.sucio').forEach(x => x.remove()); return true; } catch (e) { toast('No se pudo guardar: ' + e.message, true); return false; }
};
// regresa a los valores originales y ofrece Deshacer con los que había
async function restaurar(claves, msg) {
  const antes = claves.map(([k]) => [k, S.config[k]]);
  for (const [k, v] of claves) if (!await guardar(k, v, msg)) return;
  rerender();
  if (antes.some(([, v]) => v != null)) toast(msg, false, { label: 'Deshacer', fn: async () => { for (const [k, v] of antes) if (v != null) await guardar(k, v, 'Valores anteriores recuperados.'); rerender(); } });
}
const head = (t, d, extra = '') => `<div class="sec-head"><div><h3>${t}</h3>${d ? `<p class="lead">${d}</p>` : ''}</div>${extra}</div>`;

// ---------- fuentes de datos ----------
// La Matriz de Cursos ya no se carga: el catálogo lo lleva el portal (Cursos › Descargar matriz la genera).
function fuentes(el) {
  const F = S.config.fuentes || {};
  const meta = (k, hay) => F[k] ? `Última carga ${fDate(F[k].fecha)}${F[k].archivo ? ' · ' + esc(F[k].archivo) : ''}${F[k].por ? ' · ' + esc(F[k].por) : ''}` : hay ? 'Cargado; la fecha de la carga no quedó registrada' : 'Sin cargar todavía';
  const R = S.reporte, RT = resumenReporte();
  el.innerHTML = `${head('Fuentes de datos', 'Cada mañana el portal consulta Coursebox: agrega a Personas a quien falte y compara el catálogo (las diferencias no se aplican solas: se revisan en <a href="#cursos/coursebox">Cursos › Traer cambios de Coursebox</a>). El avance de los cursos llega con el reporte que subes aquí. El catálogo de cursos lo lleva el portal: la matriz se descarga en <a href="#cursos">Cursos › Descargar matriz</a>. Todos los instructivos juntos están en <a href="#ayuda">Ayuda</a>.')}
    <div class="fuentes">
      <div class="fuente"><div class="f-top"><h4>Reporte de avance</h4><span class="badge ${R ? 'ok' : 'warn'}">${R ? fN(RT.cursos) + ' cursos' : 'Sin publicar'}</span></div>
        <p class="hint">${R ? `Datos al ${fDate(R.fecha || R.generado)} · ${esc(textoConciliacion())}. Inicio y Horas cuentan las ${fN(RT.ins)}.` : 'Aún no hay reporte'}<br>${F.reporte ? meta('reporte') : R?.reporte ? 'Última carga: ' + esc(R.reporte) : 'Sin cargar todavía'}</p>
        ${dropHTML('Reporte de avance de Coursebox (.csv)', 'El reporte “all-courses” de Coursebox. Inscritos, avance, terminados y horas de todo el portal salen de aquí.', '.csv')}
        <div id="rep-prev" role="status" aria-live="polite"></div>
        <p class="hint">También se puede subir en <a href="#horas/actualizar">Horas › Subir reporte de avance</a>; es el mismo reporte.</p>${guiaHTML('reporte')}</div>
      <div class="fuente"><div class="f-top"><h4>Cuentas de Coursebox</h4><span class="badge ${S.personas.length ? 'ok' : 'warn'}">${S.personas.length ? fN(S.personas.length) + ' personas' : 'Vacío'}</span></div>
        <p class="hint">${S.fotoCB?.datos?.usuariosConsultado ? `Datos al ${fDate(S.fotoCB.datos.usuariosConsultado)} · consulta automática` : 'Aún sin consulta automática'}<br>${meta('usuarios', S.personas.length)}</p>
        <p class="hint">Se actualiza automáticamente cada mañana desde Coursebox. Sube la lista aquí solo si falta alguien o la actualización automática no funcionó.</p>
        ${dropHTML('Lista de usuarios de Coursebox (.csv)', 'Firstname, Lastname, Email, Empresa o Dependencia, Puesto. Si vienen vacíos, se conservan empresa y puesto ya capturados.', '.csv')}${guiaHTML('usuarios')}</div>
    </div>`;
  const d = el.querySelectorAll('.drop');
  dropZone(d[0], '.csv', fs => revisarReporte(fs[0], $('#rep-prev', el)));
  dropZone(d[1], '.csv', fs => importarUsuarios(fs[0]));
}
// lee el reporte, muestra qué trae y lo publica al confirmar
async function revisarReporte(f, out) {
  let P; try { P = prepararReporte(await readText(f), f.name); } catch (e) { out.innerHTML = `<p class="msg bad">${esc(e.message)}</p>`; return; }
  const r = P.resumen, sd = r.sinDuracion;
  out.innerHTML = `<div class="msg"><p style="margin:0"><b>${esc(f.name)}</b> · datos al ${fDate(P.datos.fecha)}</p>
      <ul class="list-plain" style="margin:8px 0">
        <li>${fN(r.cursos)} cursos y ${fN(r.inscripciones)} inscripciones${r.nuevos ? ` · ${fN(r.nuevos)} ${r.nuevos === 1 ? 'curso nuevo' : 'cursos nuevos'}` : ''}</li>
        ${r.repetidas ? `<li>${fN(r.repetidas)} ${r.repetidas === 1 ? 'fila repetida' : 'filas repetidas'} (un curso viene más de una vez en el archivo) se cuentan una sola vez</li>` : ''}
        ${r.conservados ? `<li>${fN(r.conservados)} ${r.conservados === 1 ? 'curso del reporte anterior no viene en este archivo y se conserva' : 'cursos del reporte anterior no vienen en este archivo y se conservan'}</li>` : ''}
        ${sd.length ? `<li><b>${fN(sd.length)} sin duración:</b> sus horas contarán como cero hasta que les pongas duración en <a href="#cursos">Cursos</a> (si no están en el catálogo, en <a href="#horas/actualizar">Horas › Subir reporte de avance</a>). <small class="muted">${esc(sd.slice(0, 6).join(' · '))}${sd.length > 6 ? '…' : ''}</small></li>` : ''}
      </ul>
      <div class="actions" style="margin:0"><button class="btn" id="rep-pub">Publicar avance</button><button class="btn ghost" id="rep-no">Cancelar</button></div></div>`;
  out.querySelector('#rep-no').onclick = () => { out.innerHTML = ''; };
  out.querySelector('#rep-pub').onclick = async e => {
    e.target.disabled = true; e.target.textContent = 'Publicando…';
    try { await publicarReporte(P.datos); await marcarFuente('reporte', f.name); toast(`Avance publicado: datos al ${fDate(P.datos.fecha)}. Todo el portal y Horas ya lo ven.`); rerender(); }
    catch (x) { out.insertAdjacentHTML('beforeend', `<p class="msg bad">No se pudo publicar: ${esc(x.message)}</p>`); e.target.disabled = false; e.target.textContent = 'Publicar avance'; }
  };
}
export async function marcarFuente(k, archivo, por) {
  const F = { ...(S.config.fuentes || {}), [k]: { fecha: new Date().toISOString(), archivo, por: por || S.me?.nombre || S.me?.email || '' } };
  try { await store.setConfig('fuentes', F); } catch { }
}

// ---------- general ----------
function generalUI(el) {
  const g = general();
  const campos = [['gerencia', 'Nombre de la gerencia', 'Aparece en el pie de los correos y en las fichas.'], ['aeropuerto', 'Aeropuerto', 'Pie de los correos.'], ['urlCoursebox', 'Dirección de la plataforma Coursebox', 'Botón “Ingresa a la plataforma” de los correos.'], ['grupoASUR', 'Grupo de Coursebox para personal ASUR', 'Columna Headline del CSV de altas para cuentas @asur.com.mx. Debe llamarse igual que el grupo en Coursebox.']];
  el.innerHTML = `${head('General', 'Datos que usa el portal en correos, fichas y altas.')}
    <form id="fg" class="form-grid">${campos.map(([k, l, h]) => `<label class="fld full"><span class="label">${l}</span><input data-k="${k}" value="${esc(g[k])}" placeholder="${esc(GENERAL_DEF[k])}"><span class="hint">${h}</span></label>`).join('')}
      <div class="actions full"><button class="btn">Guardar</button><button class="btn ghost" type="button" id="rest">Restaurar valores originales</button></div></form>`;
  $('#fg', el).onsubmit = async e => { e.preventDefault(); const o = {}; $$('[data-k]', el).forEach(i => o[i.dataset.k] = i.value.trim() || GENERAL_DEF[i.dataset.k]); await guardar('general', o); };
  $('#rest', el).onclick = () => restaurar([['general', { ...GENERAL_DEF }]], 'Valores originales restaurados.');
}

// ---------- áreas y puestos ----------
function catalogo(el) {
  const enUso = a => S.cursos.filter(c => c.area === a).length;
  const codigos = [...new Set([...Object.keys(AREAS_DEF), ...S.cursos.map(c => c.area).filter(Boolean)])];
  let areas = (S.config.areas || []).length ? S.config.areas.map(a => ({ ...a })) : codigos.filter(c => c !== 'RRHH').map(c => ({ codigo: c, nombre: AREAS_DEF[c] || c, responsable: '' }));
  codigos.forEach(c => { if (c !== 'RRHH' && !areas.some(a => a.codigo === c)) areas.push({ codigo: c, nombre: AREAS_DEF[c] || c, responsable: '' }); });
  let P = (S.config.puestos || []).map(p => ({ ...p }));
  const usoPuesto = p => S.cursos.filter(c => (c.puestos || []).includes(p)).length;
  el.innerHTML = `${head('Áreas de los cursos', 'El área se toma del código del curso (CUN-<b>OPS</b>-1). El área responsable aparece en la ficha técnica.')}
    <div class="tw"><table class="edit-t"><thead><tr><th>Código</th><th>Nombre</th><th>Área responsable (ficha técnica)</th><th class="num">Cursos <small class="muted">(con planeados)</small></th><th></th></tr></thead><tbody id="ta"></tbody></table></div>
    <div class="actions"><button class="btn secondary s" id="add-a">Agregar área</button><button class="btn" id="save-a">Guardar áreas</button></div>
    <div class="sec">${head('Grupos de puestos destinatarios', 'Son las columnas de la Matriz de Cursos que genera el portal: cada grupo reúne puestos. Aquí eliges a quién puede ir dirigido un curso.', '<button class="btn secondary" id="add-g">Agregar grupo de puestos</button>')}
      <div id="tg" class="grp-cards"></div>
      <div class="actions"><button class="btn" id="save-p">Guardar puestos</button></div></div>`;
  const drawA = () => { $('#ta', el).innerHTML = areas.map((a, i) => `<tr data-i="${i}"><td><input data-f="codigo" value="${esc(a.codigo)}" size="6" maxlength="6" aria-label="Código"></td><td><input data-f="nombre" value="${esc(a.nombre)}" aria-label="Nombre"></td><td><input data-f="responsable" value="${esc(a.responsable || '')}" placeholder="${esc(responsableDef(a.codigo))}" aria-label="Área responsable de ${esc(a.codigo || 'esta área')}"></td><td class="num">${fN(enUso(a.codigo))}</td><td><button class="linkbtn" data-del-a="${i}" aria-label="Quitar ${esc(a.codigo)}" ${enUso(a.codigo) ? 'disabled title="Tiene cursos"' : ''}>Quitar</button></td></tr>`).join(''); };
  const grupos = () => [...new Set(P.map(p => p.grupo))];
  const drawP = () => {
    $('#tg', el).innerHTML = grupos().map(g => `<div class="grp-card" data-g="${esc(g)}"><div class="gc-head"><input class="gc-name" data-ren="${esc(g)}" value="${esc(g)}" aria-label="Nombre del grupo de puestos" placeholder="Nombre del grupo"><button class="linkbtn" data-del-g="${esc(g)}">Quitar grupo</button></div>
      <div class="tags">${P.filter(p => p.grupo === g).map(p => `<span class="tag">${esc(p.puesto)}${usoPuesto(p.puesto) ? ` <small class="muted">· ${usoPuesto(p.puesto)}</small>` : ''} <button class="linkbtn" data-del-p="${esc(p.puesto)}" aria-label="Quitar ${esc(p.puesto)}">✕</button></span>`).join('') || '<span class="hint">Sin puestos</span>'}</div>
      <form class="pw-row" data-addp="${esc(g)}"><label class="fld"><span class="vh">Nuevo puesto</span><input placeholder="Agregar puesto…"></label><button class="btn secondary s">Agregar</button></form></div>`).join('') || '<p class="empty">Sin grupos de puestos. Agrega un grupo.</p>';
  };
  drawA(); drawP();
  el.addEventListener('input', e => { const tr = e.target.closest('tr[data-i]'); if (tr && e.target.dataset.f) areas[+tr.dataset.i][e.target.dataset.f] = e.target.dataset.f === 'codigo' ? e.target.value.toUpperCase().trim() : e.target.value; });
  el.addEventListener('change', e => { const r = e.target.dataset.ren; if (r == null) return; const n = e.target.value.trim(); if (!n) { e.target.value = r; return; } P.forEach(p => { if (p.grupo === r) p.grupo = n; }); drawP(); });
  el.addEventListener('submit', e => {
    const f = e.target.closest('[data-addp]'); if (!f) return; e.preventDefault();
    const v = f.querySelector('input').value.trim(); if (!v) return;
    if (P.some(p => norm(p.puesto) === norm(v))) return toast('Ese puesto ya existe.', true);
    P.push({ grupo: f.dataset.addp, puesto: v }); P = P.filter(p => p.puesto !== ''); drawP(); el.querySelector(`[data-addp="${CSS.escape(f.dataset.addp)}"] input`)?.focus();
  });
  el.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('#add-a')) { areas.push({ codigo: '', nombre: '', responsable: '' }); drawA(); $$('#ta tr:last-child input', el)[0].focus(); }
    else if (t.dataset.delA != null) { const i = +t.dataset.delA, [a] = areas.splice(i, 1); drawA(); toast(`Área ${a.codigo || ''} quitada. Pulsa Guardar áreas para confirmarlo.`, false, { label: 'Deshacer', fn: () => { areas.splice(i, 0, a); drawA(); } }); }
    else if (t.closest('#save-a')) {
      const ok = areas.filter(a => a.codigo && a.nombre); if (new Set(ok.map(a => a.codigo)).size !== ok.length) return toast('Hay códigos de área repetidos.', true);
      if (await guardar('areas', ok, 'Áreas guardadas.')) { setAreas(ok); areas = ok; drawA(); }
    }
    else if (t.closest('#add-g')) { let n = 'Nuevo grupo', k = 2; while (grupos().includes(n)) n = 'Nuevo grupo ' + k++; P.push({ grupo: n, puesto: '' }); drawP(); el.querySelector(`[data-ren="${CSS.escape(n)}"]`).select(); }
    else if (t.dataset.delG != null) { const g = t.dataset.delG, n = P.filter(p => p.grupo === g && p.puesto).length; const antes = P.map(p => ({ ...p })); P = P.filter(p => p.grupo !== g); drawP(); toast(`Grupo “${g}” quitado${n ? ` con sus ${n} puestos (los cursos que ya los tengan los conservan)` : ''}. Pulsa Guardar puestos para confirmarlo.`, false, { label: 'Deshacer', fn: () => { P = antes; drawP(); } }); }
    else if (t.dataset.delP != null) { const antes = P.map(p => ({ ...p })), q = t.dataset.delP; P = P.filter(p => p.puesto !== q); drawP(); toast(`Puesto “${q}” quitado. Pulsa Guardar puestos para confirmarlo.`, false, { label: 'Deshacer', fn: () => { P = antes; drawP(); } }); }
    else if (t.closest('#save-p')) { if (await guardar('puestos', P.filter(p => p.puesto), 'Puestos guardados.')) P = S.config.puestos.map(p => ({ ...p })); }
  });
}

// ---------- fichas ----------
function fichasUI(el) {
  const d = { ...FICHA_DEF, ...(S.config.fichaDefaults || {}) };
  const L = { modalidad: 'Modalidad', estrategia: 'Estrategia didáctica', material: 'Material de apoyo', evaluacion: 'Tipo de evaluación', criterios: 'Criterios de aprobación', recursos: 'Recursos y herramientas', registro: 'Registro y control' };
  el.innerHTML = `${head('Fichas técnicas', 'Valores con los que se precarga cada ficha nueva. Siempre se pueden cambiar en cada ficha.')}
    <form id="ff" class="stack-v"><div class="form-grid">${Object.entries(L).map(([k, l]) => `<label class="fld"><span class="label">${l}</span><input data-k="${k}" value="${esc(d[k])}"></label>`).join('')}</div>
      <label class="fld"><span class="label">Temas que se quitan del temario al leer el PDF</span><input id="exc" value="${esc((S.config.fichaExcluir || EXCLUIR_DEF).join(', '))}"><span class="hint">Palabras separadas por coma. Un tema del índice de Coursebox que contenga alguna se omite (cuestionarios, actividades…).</span></label>
      <div class="actions"><button class="btn">Guardar</button><button class="btn ghost" type="button" id="rest">Restaurar valores originales</button></div></form>`;
  $('#ff', el).onsubmit = async e => {
    e.preventDefault(); const o = {}; $$('[data-k]', el).forEach(i => o[i.dataset.k] = i.value.trim());
    await guardar('fichaDefaults', o); await store.setConfig('fichaExcluir', $('#exc', el).value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
  };
  $('#rest', el).onclick = () => restaurar([['fichaExcluir', [...EXCLUIR_DEF]], ['fichaDefaults', { ...FICHA_DEF }]], 'Valores originales restaurados.');
}

// ---------- correos ----------
function correosUI(el) {
  const c = { ...CORREO_DEF, ...(S.config.correo || {}) }; let logos = (c.logos || CORREO_DEF.logos).map(l => ({ ...l }));
  const contactos = S.config.contactos || CONTACTOS_DEF;
  const COL = [['navy', 'Encabezado y pie'], ['teal', 'Botón y acentos'], ['tealL', 'Texto pequeño del encabezado'], ['bg', 'Recuadros de fondo']];
  el.innerHTML = `${head('Diseño de los correos', 'Se aplica a todos los correos que arma el portal.')}
    <div class="sec"><h4>Logos del encabezado</h4><p class="hint">Van sobre el fondo del encabezado: usa versiones en blanco (PNG con fondo transparente), de izquierda a derecha.</p>
      <div class="logos" id="lg"></div>
      <div class="actions"><label class="btn secondary s">Agregar logo<input type="file" accept="image/png,image/jpeg,image/gif" class="vh" id="up"></label><button class="btn ghost s" id="lg-def">Usar logos originales</button></div></div>
    <div class="sec"><h4>Colores</h4><div class="form-grid">${COL.map(([k, l]) => `<label class="fld"><span class="label">${l}</span><span class="color-row"><input type="color" data-c="${k}" value="${esc(c[k])}"><input data-ct="${k}" value="${esc(c[k])}" size="8" aria-label="${l} (hexadecimal)"></span></label>`).join('')}</div><p class="hint" id="cnote" aria-live="polite"></p></div>
    <div class="sec"><h4>Pie del correo</h4><label class="fld"><span class="vh">Pie</span><input id="pie" value="${esc(c.pie)}" placeholder="${esc(general().gerencia + ' · ' + general().aeropuerto)}"></label><p class="hint">Vacío = gerencia y aeropuerto de la sección General.</p></div>
    <div class="sec"><h4>Contactos para dudas</h4><p class="hint">Aparecen en el recuadro “¿Dudas o problemas de acceso?”. Uno por renglón: Nombre · correo.</p>
      <textarea id="ctc" style="min-height:80px" aria-label="Contactos para dudas, uno por renglón: Nombre · correo">${esc(contactos.map(x => `${x.nombre} · ${x.email}`).join('\n'))}</textarea></div>
    <div class="actions"><button class="btn" id="save">Guardar</button><button class="btn ghost" id="rest">Restaurar diseño original</button></div>
    <div class="sec"><h4>Vista previa del encabezado</h4><div class="mail-prev"><div class="frame" id="pv"></div></div></div>`;
  const pv = () => {
    const col = k => $(`[data-ct="${k}"]`, el).value;
    $('#pv', el).innerHTML = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td style="background:${esc(col('navy'))};padding:20px 32px 28px"><table role="presentation" width="100%"><tr>${logos.map((l, i) => `<td align="${i === 0 ? 'left' : 'right'}" style="vertical-align:middle"><img src="${esc(l.src)}" alt="${esc(l.alt)}" height="${+l.alto || 32}" style="height:${+l.alto || 32}px;width:auto"></td>`).join('')}</tr></table><div style="height:24px"></div><p style="margin:0 0 10px;font:bold 12px/1.4 Arial,sans-serif;letter-spacing:3px;text-transform:uppercase;color:${esc(col('tealL'))}">Nuevos cursos</p><p style="margin:0;font:bold 28px/1.2 Arial,sans-serif;color:#fff">Nuevo curso disponible.</p></td></tr>
      <tr><td style="padding:20px 32px"><span style="display:inline-block;background:${esc(legible(col('teal'), col('bg')))};color:#fff;padding:10px 20px;font:bold 14px Arial,sans-serif">Ingresa a la plataforma →</span></td></tr>
      <tr><td style="background:${esc(col('navy'))};padding:14px 32px;font:12px/1.5 Arial,sans-serif;color:${esc(col('tealL'))}">${esc($('#pie', el).value || general().gerencia + ' · ' + general().aeropuerto)}</td></tr></table>`;
    const t = col('teal'), tl = legible(t, col('bg'));
    $('#cnote', el).textContent = tl.toLowerCase() !== t.toLowerCase() ? `El color de acento no se lee bien sobre blanco; en los correos se usa una versión más oscura (${tl}) para el botón, los títulos y los enlaces.` : '';
  };
  const drawL = () => { $('#lg', el).innerHTML = logos.map((l, i) => `<div class="logo-it"><div class="logo-bg" style="background:${esc($('[data-ct="navy"]', el).value)}"><img src="${esc(l.src)}" alt="${esc(l.alt)}" style="height:${+l.alto || 32}px"></div>
      <label class="fld"><span class="label">Alto (px)</span><input type="number" min="16" max="80" data-alto="${i}" value="${+l.alto || 32}"></label>
      <label class="fld"><span class="label">Texto alterno</span><input data-alt="${i}" value="${esc(l.alt)}"></label>
      <div class="tags">${i > 0 ? `<button class="linkbtn" data-izq="${i}">← Mover</button>` : ''}<button class="linkbtn" data-qlogo="${i}">Quitar</button></div></div>`).join('') || '<p class="hint">Sin logos.</p>'; pv(); };
  drawL();
  el.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.c) { $(`[data-ct="${t.dataset.c}"]`, el).value = t.value; drawL(); }
    else if (t.dataset.ct && /^#[0-9a-f]{6}$/i.test(t.value)) { $(`[data-c="${t.dataset.ct}"]`, el).value = t.value; drawL(); }
    else if (t.dataset.alto) { logos[+t.dataset.alto].alto = +t.value; t.closest('.logo-it').querySelector('img').style.height = (+t.value || 32) + 'px'; pv(); }
    else if (t.dataset.alt) logos[+t.dataset.alt].alt = t.value;
    else if (t.id === 'pie') pv();
  });
  $('#up', el).onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > 150 * 1024) return toast('El logo pesa más de 150 KB: redúcelo (unos 200 px de ancho bastan).', true);
    logos.push({ src: await fileToDataURL(f), alt: f.name.replace(/\.\w+$/, ''), alto: 32 }); drawL();
  };
  el.addEventListener('click', async e => {
    const t = e.target;
    if (t.dataset.qlogo != null) { logos.splice(+t.dataset.qlogo, 1); drawL(); }
    else if (t.dataset.izq != null) { const i = +t.dataset.izq; [logos[i - 1], logos[i]] = [logos[i], logos[i - 1]]; drawL(); }
    else if (t.closest('#lg-def')) { logos = CORREO_DEF.logos.map(l => ({ ...l })); drawL(); }
    else if (t.closest('#save')) {
      const o = { logos, pie: $('#pie', el).value.trim() }; COL.forEach(([k]) => o[k] = $(`[data-ct="${k}"]`, el).value);
      const ctc = $('#ctc', el).value.split('\n').map(l => { const m = /^(.*?)[\s·,;|-]+([^\s·,;|]+@[^\s]+)\s*$/.exec(l.trim()); return m ? { nombre: m[1].trim(), email: m[2].trim() } : null; }).filter(Boolean);
      await store.setConfig('contactos', ctc); await guardar('correo', o, 'Diseño de correos guardado.');
    }
    else if (t.closest('#rest')) restaurar([['correo', { ...CORREO_DEF }]], 'Diseño original restaurado.');
  });
}

// ---------- respaldo ----------
function respaldo(el) {
  el.innerHTML = `${head('Respaldo', 'Descarga en un archivo los cursos, fichas, personas, grupos del portal, lotes de altas y la configuración. No incluye el avance (se recupera subiendo el reporte de Coursebox) ni los usuarios del portal.')}
    <div class="actions"><button class="btn" id="dl">Descargar respaldo (.json)</button></div>
    <div class="sec"><h4>Restaurar</h4><p class="hint">Carga un respaldo: agrega o reemplaza cursos, fichas, personas y la configuración con los del archivo. No borra lo que no venga en él.</p>
      ${dropHTML('Archivo de respaldo (.json)', 'Generado con “Descargar respaldo”.', '.json')}<div id="rest-out"></div></div>
    ${DEMO ? `<div class="sec"><h4>Modo demostración</h4><p class="hint">Borra todos los datos guardados en este navegador.</p><div class="actions"><button class="btn danger" id="clr">Borrar datos de demostración</button></div></div>` : ''}`;
  $('#dl', el).onclick = () => {
    const sin = ({ _upd, _por, ...x }) => x;
    download(`Respaldo_portal_capacitacion_${hoy()}.json`, JSON.stringify({ generado: new Date().toISOString(), por: S.me.email, cursos: S.cursos.map(sin), fichas: S.fichas.map(sin), personas: S.personas.map(sin), correos: S.correos.map(sin), altas: (S.altas || []).map(sin), config: S.config }, null, 1), 'application/json');
  };
  dropZone(el.querySelector('.drop'), '.json', async fs => {
    try {
      const d = JSON.parse(await readText(fs[0])); if (!d.cursos && !d.config) throw new Error('No parece un respaldo del portal.');
      const out = $('#rest-out', el), n = k => fN((d[k] || []).length);
      out.innerHTML = `<div class="msg warn" role="status"><b>${esc(fs[0].name)}</b>${d.generado ? ` · del ${fDate(d.generado)}` : ''}: ${n('cursos')} cursos, ${n('fichas')} fichas, ${n('personas')} personas, ${n('correos')} grupos, ${n('altas')} lotes de altas${d.config ? ' y la configuración' : ''}. Reemplaza los que tengan el mismo identificador; no borra lo demás.
        <div class="actions"><button class="btn" type="button" id="rest-ok">Restaurar respaldo</button><button class="btn ghost" type="button" id="rest-no">Cancelar</button></div></div>`;
      $('#rest-no', out).onclick = () => { out.innerHTML = ''; };
      $('#rest-ok', out).onclick = async e => {
        e.target.disabled = true; e.target.textContent = 'Restaurando…';
        try {
          for (const [t, l] of [['gc_cursos', d.cursos], ['gc_fichas', d.fichas], ['gc_personas', d.personas], ['gc_correos', d.correos], ['gc_altas', d.altas]]) if (l?.length) await store.saveMany(t, l);
          for (const [k, v] of Object.entries(d.config || {})) await store.setConfig(k, v);
          const { cargarTodo } = await import('./datos.js'); await cargarTodo(); toast('Respaldo restaurado.'); rerender();
        } catch (err) { toast('No se pudo restaurar: ' + err.message, true); e.target.disabled = false; e.target.textContent = 'Restaurar respaldo'; }
      };
    } catch (e) { toast('No se pudo leer el respaldo: ' + e.message, true); }
  });
  const clr = $('#clr', el); if (clr) clr.onclick = () => { if (!armar(clr, 'Pulsa otra vez para borrar')) return; Object.keys(localStorage).filter(k => k.startsWith('gc-demo-') && k !== 'gc-demo-me').forEach(k => localStorage.removeItem(k)); location.reload(); };
}
