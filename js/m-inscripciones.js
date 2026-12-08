// Inscripciones y datos de los cursos en Coursebox (solo Administrador): inscribir, dar de baja y editar el curso.
// Siempre con vista previa y confirmación; nada se cambia en Coursebox sin que el Administrador lo apruebe.
import { $, esc, fN, fP, toast, openDrawer, opts, badge, norm, col, isEmail, confirmar } from './util.js';
import { S, IX, estadoFila, EST, nombreCompleto, canalesCB, cbInscripcion, cbCurso, cbCursoEditar, vinculado } from './datos.js';

const pl = (n, s, p) => `${fN(n)} ${n === 1 ? s : p}`;
const persona = e => S.personas.find(p => p.email === e);
const nomDe = e => { const p = persona(e); return p ? nombreCompleto(p) || e : e; };
export const enCB = vinculado; // alias: acciones que necesitan el id de Coursebox
// fila del reporte de avance de esa persona en ese curso (si ya está inscrita)
const filaDe = (c, e) => (IX.porCurso.get(c.id) || []).find(f => (f.e || '').toLowerCase() === e);
// personas de los puestos destinatarios que aún no están inscritas
export function faltanDe(c) {
  const ins = new Set((IX.porCurso.get(c.id) || []).map(f => (f.e || '').toLowerCase()));
  const ps = new Set((c.puestos || []).map(norm));
  return S.personas.filter(p => p.puesto && ps.has(norm(p.puesto)) && !ins.has(p.email));
}

// ---------- flujo: consultar → confirmar → aplicar ----------
const LOTE = 80;
async function porLotes(paso, c, inscribir, baja, avance) {
  const todo = [...inscribir.map(e => ['i', e]), ...baja.map(e => ['b', e])], out = [];
  for (let i = 0; i < todo.length; i += LOTE) {
    avance?.(i, todo.length);
    const parte = todo.slice(i, i + LOTE);
    out.push(...await cbInscripcion(paso, c.cbId, parte.filter(x => x[0] === 'i').map(x => x[1]), parte.filter(x => x[0] === 'b').map(x => x[1])));
  }
  return out;
}
export async function flujoInscripcion(c, inscribir, baja, o, btn, alTerminar) {
  if (!inscribir.length && !baja.length) return;
  if (btn) btn.disabled = true;
  let res;
  try { res = await porLotes('previa', c, inscribir, baja, (i, n) => { o.innerHTML = `<p class="msg">Consultando Coursebox… ${fN(Math.min(i + LOTE, n))} de ${fN(n)}.</p>`; }); }
  catch (x) { o.innerHTML = `<p class="msg bad">${esc(x.message)}</p>`; if (btn) btn.disabled = false; return; }
  if (btn) btn.disabled = false;
  const va = res.filter(r => r.cambia), alta = va.filter(r => r.op === 'inscribir'), bj = va.filter(r => r.op === 'baja');
  const ya = res.filter(r => r.encontrado && !r.cambia), nof = res.filter(r => !r.encontrado);
  // bajas con avance: piden una confirmación aparte
  const conAvance = bj.map(r => ({ r, f: filaDe(c, r.email) })).filter(x => x.f && estadoFila(x.f) !== 'S');
  o.innerHTML = `<p class="msg ${nof.length || conAvance.length ? 'warn' : 'ok'}">${alta.length ? `<b>${pl(alta.length, 'persona se inscribe', 'personas se inscriben')}</b>` : ''}${alta.length && bj.length ? ' · ' : ''}${bj.length ? `<b>${pl(bj.length, 'persona se da de baja', 'personas se dan de baja')}</b>` : ''}${!va.length ? '<b>No hay nada que cambiar</b>' : ''}${ya.length ? ` · ${pl(ya.length, 'ya estaba así', 'ya estaban así')}` : ''}${nof.length ? ` · ${pl(nof.length, 'correo no existe', 'correos no existen')} en Coursebox` : ''}.</p>
    ${conAvance.length ? `<div class="msg bad"><p style="margin:0 0 8px"><b>${pl(conAvance.length, 'persona ya tiene avance', 'personas ya tienen avance')} en este curso.</b> ${conAvance.length === 1 ? 'Al darla' : 'Al darlas'} de baja, Coursebox puede borrar su avance y sus horas de este curso dejarán de contar en los informes desde el siguiente reporte.</p>
      <ul class="list-plain">${conAvance.map(({ r, f }) => `<li><span>${esc(nomDe(r.email))}<br><small class="muted">${esc(r.email)}</small></span>${badge(EST[estadoFila(f)] + ' ' + fP(f.p), estadoFila(f) === 'T' ? 'ok' : 'warn')}</li>`).join('')}</ul>
      <label class="check" style="margin-top:8px"><input type="checkbox" id="i-ok-av"> Entiendo y quiero ${conAvance.length === 1 ? 'darla' : 'darlas'} de baja de todos modos</label></div>` : ''}
    ${nof.length ? `<details class="box"><summary>No encontrados en Coursebox (${fN(nof.length)})</summary><p class="hint">Primero hay que darlos de alta en Coursebox (Altas). ${nof.map(r => esc(r.email)).join(', ')}</p></details>` : ''}
    ${va.length ? `<div class="actions"><button type="button" class="btn${bj.length ? ' danger' : ''}" id="i-env">Aplicar ${pl(va.length, 'cambio', 'cambios')} en Coursebox</button></div>` : ''}`;
  const env = $('#i-env', o); if (!env) return;
  env.onclick = async () => {
    const okAv = $('#i-ok-av', o); if (okAv && !okAv.checked) return toast('Marca la casilla de las personas con avance o quítalas de la lista.', true);
    if (!await confirmar(`En Coursebox, curso “${c.nombre}”: ${alta.length ? `se inscriben ${alta.length}` : ''}${alta.length && bj.length ? ' y ' : ''}${bj.length ? `se dan de baja ${bj.length}` : ''} ${va.length === 1 ? 'persona' : 'personas'}. Coursebox puede avisarles por correo. ¿Continuar?`, 'Aplicar en Coursebox')) return;
    env.disabled = true;
    let fin;
    try { fin = await porLotes('enviar', c, alta.map(r => r.email), bj.map(r => r.email), (i, n) => { o.innerHTML = `<p class="msg">Aplicando en Coursebox… ${fN(Math.min(i + LOTE, n))} de ${fN(n)}.</p>`; }); }
    catch (x) { o.innerHTML = `<p class="msg bad">Se interrumpió: ${esc(x.message.replace(/\.+$/, ''))}. Vuelve a revisar para ver qué quedó pendiente.</p>`; return; }
    const ok = fin.filter(r => r.enviado), mal = fin.filter(r => r.cambia && !r.enviado);
    const okI = ok.filter(r => r.op === 'inscribir').length, okB = ok.filter(r => r.op === 'baja').length;
    o.innerHTML = `<p class="msg ${mal.length ? 'warn' : 'ok'}"><b>${[okI ? pl(okI, 'persona inscrita', 'personas inscritas') : '', okB ? pl(okB, 'persona dada de baja', 'personas dadas de baja') : ''].filter(Boolean).join(' y ') || 'Sin cambios'}</b> en Coursebox.${mal.length ? ` ${pl(mal.length, 'cambio no se pudo aplicar', 'cambios no se pudieron aplicar')}.` : ''}</p>
      ${mal.length ? `<ul class="list-plain">${mal.map(r => `<li><span>${esc(r.email)}<br><small class="muted">${esc(r.error || '')}</small></span></li>`).join('')}</ul>` : ''}
      <p class="hint">Los inscritos y el avance del portal se actualizan con el siguiente reporte de Coursebox (Configuración › Fuentes de datos o Horas › Subir reporte de avance).</p>`;
    toast(`“${c.nombre}”: ${[okI ? pl(okI, 'inscrita', 'inscritas') : '', okB ? pl(okB, 'baja', 'bajas') : ''].filter(Boolean).join(' y ') || 'sin cambios'}${mal.length ? ` · ${fN(mal.length)} con error` : ''}.`, !!mal.length);
    alTerminar?.(ok, mal);
  };
}

// ---------- inscribir personas a un curso: faltan por puesto, canal, empresa, puesto, búsqueda o correos ----------
export function abrirInscribir(c, preset = []) {
  const ins = new Set((IX.porCurso.get(c.id) || []).map(f => (f.e || '').toLowerCase()));
  const lista = new Set(preset.filter(e => !ins.has(e))), falt = faltanDe(c);
  const empresas = [...new Set(S.personas.map(p => p.empresa).filter(Boolean))].sort(col.compare);
  const puestos = [...new Set(S.personas.map(p => p.puesto).filter(Boolean))].sort(col.compare);
  const cs = canalesCB();
  openDrawer(`Inscribir en “${c.nombre}”`, 'Inscripción directa en Coursebox · primero se revisa, luego se confirma', `
    <section class="sec" style="margin-top:0"><h3>¿A quién?</h3>
      ${falt.length ? `<div class="actions" style="margin-top:0"><button type="button" class="btn secondary s" id="i-falt">Los ${fN(falt.length)} que faltan según su puesto</button></div>` : ''}
      <div class="pw-row"><label class="fld grow"><span class="vh">Buscar persona</span><input id="i-q" list="dl-i" placeholder="Nombre o correo" autocomplete="off"></label><button type="button" class="btn secondary s" id="i-add">Agregar</button></div>
      <datalist id="dl-i">${S.personas.filter(p => !ins.has(p.email)).map(p => `<option value="${esc(p.email)}">${esc(nombreCompleto(p))}</option>`).join('')}</datalist>
      <div class="pw-row" style="margin-top:8px">
        ${cs.length ? `<label class="fld"><span class="vh">Grupo de Coursebox</span><select id="i-can"><option value="">Todo un grupo de Coursebox…</option>${opts(cs.map(x => [x.id, `${x.nombre} (${x.miembros.length})`]))}</select></label>` : ''}
        ${empresas.length ? `<label class="fld"><span class="vh">Empresa</span><select id="i-emp"><option value="">Toda una empresa…</option>${opts(empresas)}</select></label>` : ''}
        ${puestos.length ? `<label class="fld"><span class="vh">Puesto</span><select id="i-pue"><option value="">Todo un puesto…</option>${opts(puestos)}</select></label>` : ''}</div>
      <details class="box"><summary>Pegar varios correos</summary><textarea id="i-paste" style="min-height:70px;margin-top:8px" placeholder="correo1@asur.com.mx; correo2@empresa.com"></textarea><div class="actions" style="margin-top:8px"><button type="button" class="btn secondary s" id="i-pp">Agregar correos</button></div></details>
    </section>
    <section class="sec"><h3 id="i-cnt"></h3><ul class="list-plain" id="i-l"></ul>
      <div class="actions"><button type="button" class="btn" id="i-rev">Revisar en Coursebox</button><button type="button" class="btn ghost s" id="i-clr">Quitar todas</button></div>
      <div id="i-res" role="status" aria-live="polite"></div></section>`, body => {
    const pinta = () => {
      $('#i-cnt', body).textContent = `Por inscribir (${fN(lista.size)})`;
      $('#i-l', body).innerHTML = [...lista].sort((a, b) => col.compare(nomDe(a), nomDe(b))).slice(0, 300).map(e => `<li><span>${esc(nomDe(e))}<br><small class="muted">${esc(e)}${persona(e)?.puesto ? ' · ' + esc(persona(e).puesto) : ''}</small></span><button type="button" class="linkbtn" data-x="${esc(e)}">Quitar</button></li>`).join('') + (lista.size > 300 ? `<li class="hint">Y ${fN(lista.size - 300)} más.</li>` : '') || '<li class="hint">Nadie todavía.</li>';
      $('#i-rev', body).disabled = !lista.size; $('#i-res', body).innerHTML = '';
    };
    const sumar = es => { let n = 0; for (const e0 of es) { const e = String(e0 || '').trim().toLowerCase(); if (!isEmail(e) || ins.has(e) || lista.has(e)) continue; lista.add(e); n++; } pinta(); return n; };
    pinta();
    const f = $('#i-falt', body); if (f) f.onclick = () => { const n = sumar(falt.map(p => p.email)); toast(`${pl(n, 'persona agregada', 'personas agregadas')} a la lista.`); };
    $('#i-add', body).onclick = () => { const q = $('#i-q', body).value.trim(); const p = S.personas.find(x => x.email === q.toLowerCase()) || S.personas.find(x => norm(nombreCompleto(x)) === norm(q)); if (!sumar([p ? p.email : q])) return toast(ins.has((p?.email || q).toLowerCase()) ? 'Ya está inscrita.' : 'Elige una persona de la lista o escribe un correo.', true); $('#i-q', body).value = ''; };
    $('#i-q', body).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#i-add', body).click(); } };
    const sel = (id, fn) => { const s = $(id, body); if (s) s.onchange = () => { if (!s.value) return; const n = sumar(fn(s.value)); toast(`${pl(n, 'persona agregada', 'personas agregadas')} a la lista.`); s.value = ''; }; };
    sel('#i-can', v => (cs.find(x => x.id === v)?.miembros || []).map(m => m.email));
    sel('#i-emp', v => S.personas.filter(p => p.empresa === v).map(p => p.email));
    sel('#i-pue', v => S.personas.filter(p => p.puesto === v).map(p => p.email));
    $('#i-pp', body).onclick = () => { const n = sumar($('#i-paste', body).value.split(/[\s,;]+/)); $('#i-paste', body).value = ''; toast(`${pl(n, 'correo agregado', 'correos agregados')}.`); };
    $('#i-clr', body).onclick = () => { const antes = new Set(lista); lista.clear(); pinta(); if (antes.size) toast(`${antes.size} quitadas de la lista.`, false, { label: 'Deshacer', fn: () => { antes.forEach(x => lista.add(x)); pinta(); } }); };
    body.addEventListener('click', e => { const x = e.target.closest('[data-x]'); if (x) { lista.delete(x.dataset.x); pinta(); } });
    $('#i-rev', body).onclick = () => flujoInscripcion(c, [...lista], [], $('#i-res', body), $('#i-rev', body), null);
  });
}

// ---------- dar de baja: confirmación propia ----------
export function abrirBaja(c, emails) {
  openDrawer(`Dar de baja de “${c.nombre}”`, `${pl(emails.length, 'persona', 'personas')} · en Coursebox`, `
    <p class="hint">Se quitan del curso en Coursebox. Primero se revisa quién está inscrito; no se aplica nada hasta que confirmes.</p>
    <ul class="list-plain">${emails.map(e => { const f = filaDe(c, e); return `<li><span>${esc(nomDe(e))}<br><small class="muted">${esc(e)}</small></span>${f ? badge(EST[estadoFila(f)] + (estadoFila(f) === 'P' ? ' ' + fP(f.p) : ''), { T: 'ok', P: 'warn', S: '' }[estadoFila(f)]) : ''}</li>`; }).join('')}</ul>
    <div id="b-res" role="status" aria-live="polite"></div>`, body => {
    flujoInscripcion(c, [], emails, $('#b-res', body), null, null);
  });
}

// ---------- elegir curso para las personas seleccionadas (Personas) ----------
export function inscribirSeleccion(lista) {
  const cs = S.cursos.filter(enCB).sort((a, b) => col.compare(a.codigo + a.nombre, b.codigo + b.nombre));
  openDrawer('Inscribir o dar de baja', `${pl(lista.length, 'persona seleccionada', 'personas seleccionadas')} · en Coursebox`, `
    <form id="is" class="stack-v">
      <label class="fld"><span class="label">Curso</span><select id="is-c" required><option value="">Elige un curso de Coursebox…</option>${opts(cs.map(c => [c.id, `${c.codigo ? c.codigo + ' · ' : ''}${c.nombre}`]))}</select></label>
      <div class="seg" role="radiogroup" aria-label="Qué hacer"><button type="button" role="radio" data-op="inscribir" aria-checked="true">Inscribir</button><button type="button" role="radio" data-op="baja" aria-checked="false">Dar de baja</button></div>
      <div class="actions"><button class="btn" id="is-ok">Revisar en Coursebox</button></div>
      <div id="is-res" role="status" aria-live="polite"></div>
      <details class="box"><summary>Personas seleccionadas</summary><ul class="list-plain">${lista.map(p => `<li><span>${esc(nombreCompleto(p) || p.email)}<br><small class="muted">${esc(p.email)}</small></span></li>`).join('')}</ul></details>
    </form>`, body => {
    let op = 'inscribir';
    body.addEventListener('click', e => { const b = e.target.closest('[data-op]'); if (!b) return; op = b.dataset.op; body.querySelectorAll('[data-op]').forEach(x => x.setAttribute('aria-checked', x === b)); $('#is-res', body).innerHTML = ''; });
    $('#is', body).onsubmit = e => {
      e.preventDefault(); const c = cs.find(x => x.id === $('#is-c', body).value); if (!c) return toast('Elige el curso.', true);
      const es = lista.map(p => p.email);
      flujoInscripcion(c, op === 'inscribir' ? es : [], op === 'baja' ? es : [], $('#is-res', body), $('#is-ok', body), null);
    };
  });
}

// ---------- editar nombre, descripción, duración y objetivos en Coursebox ----------
// HTML de Coursebox → texto (DOMParser no ejecuta nada del documento)
const aTexto = h => { const t = new DOMParser().parseFromString(String(h || '').replace(/<\/(p|li|h\d|div)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n'), 'text/html').body.textContent || ''; return t.split('\n').map(s => s.trim()).filter(Boolean).join('\n'); };
const aParrafos = t => t.split('\n').map(s => s.trim()).filter(Boolean).map(s => `<p>${esc(s)}</p>`).join('');
const aLista = t => { const l = t.split('\n').map(s => s.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean); return l.length ? `<ul>${l.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''; };
export async function editarEnCoursebox(c) {
  openDrawer(`Editar en Coursebox`, esc(c.nombre), '<p class="msg">Leyendo el curso en Coursebox…</p>', () => {});
  let d; try { d = await cbCurso(c.cbId); if (!d?.ok) throw new Error(d?.error || 'Coursebox no devolvió el curso.'); }
  catch (x) { $('#dr-body').innerHTML = `<p class="msg bad">${esc(x.message)}</p>`; return; }
  const f = S.fichas.find(x => x.id === c.id);
  const ini = { nombre: d.nombre, horas: d.horas, descripcion: aTexto(d.descripcion), objetivosTitulo: d.objetivosTitulo || '', objetivos: aTexto(d.objetivosHtml) };
  openDrawer('Editar en Coursebox', `${esc(d.nombre)} · lo que cambies lo ven los participantes`, `
    <form id="ec" class="stack-v">
      <p class="hint">Solo se envía lo que cambies. Al cambiar la descripción o los objetivos se pierde el formato (negritas, colores) que tengan en Coursebox.</p>
      <label class="fld"><span class="label">Nombre en Coursebox</span><input id="ec-n" value="${esc(ini.nombre)}" required maxlength="200"></label>
      <label class="fld"><span class="label">Duración (horas)</span><input id="ec-h" type="number" min="0" max="500" step="0.25" value="${ini.horas ?? ''}">${c.duracion != null && c.duracion !== ini.horas ? `<span class="hint">En el portal: ${esc(String(c.duracion))} h. <button type="button" class="linkbtn" id="ec-hp">Usar la del portal</button></span>` : ''}</label>
      <label class="fld"><span class="label">Descripción</span><textarea id="ec-d" style="min-height:120px">${esc(ini.descripcion)}</textarea>${f?.descripcion ? '<span class="hint"><button type="button" class="linkbtn" id="ec-dp">Usar la de la ficha técnica</button></span>' : ''}</label>
      <label class="fld"><span class="label">Título de los objetivos</span><input id="ec-ot" value="${esc(ini.objetivosTitulo)}" maxlength="200" placeholder="Objetivos del curso"></label>
      <label class="fld"><span class="label">Objetivos (uno por renglón)</span><textarea id="ec-o" style="min-height:120px">${esc(ini.objetivos)}</textarea>${(f?.objetivos || []).length ? '<span class="hint"><button type="button" class="linkbtn" id="ec-op">Usar los de la ficha técnica</button></span>' : ''}</label>
      <div class="actions"><button class="btn" id="ec-ok">Guardar en Coursebox</button></div>
      <div id="ec-res" role="status" aria-live="polite"></div>
    </form>`, body => {
    const hp = $('#ec-hp', body); if (hp) hp.onclick = () => { $('#ec-h', body).value = c.duracion; };
    const dp = $('#ec-dp', body); if (dp) dp.onclick = () => { $('#ec-d', body).value = f.descripcion; };
    const op = $('#ec-op', body); if (op) op.onclick = () => { $('#ec-o', body).value = f.objetivos.join('\n'); };
    $('#ec', body).onsubmit = async e => {
      e.preventDefault();
      const v = { nombre: $('#ec-n', body).value.trim(), horas: $('#ec-h', body).value === '' ? null : +$('#ec-h', body).value, descripcion: $('#ec-d', body).value.trim(), objetivosTitulo: $('#ec-ot', body).value.trim(), objetivos: $('#ec-o', body).value.trim() };
      if (!v.nombre) return toast('El nombre no puede quedar vacío.', true);
      const cambios = {}, lista = [];
      if (v.nombre !== ini.nombre) { cambios.nombre = v.nombre; lista.push('nombre'); }
      if (v.horas != null && v.horas !== ini.horas) { cambios.horas = v.horas; lista.push('duración'); }
      if (v.descripcion !== ini.descripcion) { cambios.descripcion = aParrafos(v.descripcion); lista.push('descripción'); }
      if (v.objetivosTitulo !== ini.objetivosTitulo) { cambios.objetivosTitulo = v.objetivosTitulo; lista.push('título de los objetivos'); }
      if (v.objetivos !== ini.objetivos) { cambios.objetivosHtml = aLista(v.objetivos); lista.push('objetivos'); }
      if (!lista.length) return toast('No cambiaste nada.', true);
      if (!await confirmar(`Se cambiará en Coursebox: ${lista.join(', ')} de “${ini.nombre}”. Los participantes lo verán de inmediato. ¿Continuar?`, 'Guardar en Coursebox')) return;
      const b = $('#ec-ok', body), o = $('#ec-res', body); b.disabled = true; o.innerHTML = '<p class="msg">Guardando en Coursebox…</p>';
      try {
        const r = await cbCursoEditar(c.cbId, cambios);
        const mal = r.pasos.filter(p => !p.ok);
        o.innerHTML = mal.length ? `<p class="msg bad">No se pudo guardar ${mal.map(p => esc(p.que)).join(' ni ')}: ${esc(mal[0].error || '')}</p>` : `<p class="msg ok">Guardado en Coursebox${r.despues ? `: “${esc(r.despues.nombre)}”, ${r.despues.horas ?? '—'} h` : ''}.</p>`;
        if (!mal.length) { toast('Curso actualizado en Coursebox.'); Object.assign(ini, { ...v, horas: v.horas ?? ini.horas }); }
      } catch (x) { o.innerHTML = `<p class="msg bad">${esc(x.message)}</p>`; }
      b.disabled = false;
    };
  });
}
