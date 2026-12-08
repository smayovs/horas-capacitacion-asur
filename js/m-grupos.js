// Grupos: los canales de Coursebox (grupos de la plataforma) y los grupos propios del portal
import { $, esc, fN, toast, table, openDrawer, opts, badge, norm, col, isEmail, confirmar } from './util.js';
import { S, esAdmin, puedeVer, puedeGrupos, gruposP, canalesCB, cbCanales, cbCanal, nombreCompleto } from './datos.js';
import { rerender } from './m-inicio.js';
import { abrirGrupo } from './m-personas.js';

const fHora = iso => iso ? new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '';
const persona = e => S.personas.find(p => p.email === e);
const nomDe = (e, n) => { const p = persona(e); return p ? nombreCompleto(p) || e : n || e; };

export default function grupos(el) {
  const admin = esAdmin(), cs = canalesCB(), d = S.fotoCB?.datos || {};
  el.innerHTML = `<div class="page-title"><div><h2>Grupos</h2><p class="lead">${admin ? 'Los <b>grupos de Coursebox</b> son los de la plataforma: aquí ves quién está en cada uno y agregas o quitas personas. Se actualizan solos cada mañana. ' : ''}Los <b>grupos del portal</b> son listas propias para filtrar y enviar correos; no existen en Coursebox.</p></div></div>
    ${admin ? `<section class="panel-s"><div class="card-h"><h2>Grupos de Coursebox</h2><button class="btn secondary s" id="c-act">Traer de Coursebox ahora</button></div>
      <p class="hint" id="c-est">${d.canalesConsultado ? `Última consulta: ${esc(fHora(d.canalesConsultado))}` : ''}${d.canalesError ? ` <span class="err-t">La última consulta de grupos de Coursebox falló: ${esc(d.canalesError)}</span>` : ''}</p>
      ${cs.length ? '<div id="c-tabla"></div>' : `<p class="msg">Todavía no hay grupos de Coursebox guardados. Pulsa <b>Traer de Coursebox ahora</b>; después se actualizan solos con la consulta de cada mañana.</p>`}</section>` : ''}
    ${puedeGrupos() ? `<section class="panel-s" style="margin-top:20px"><div class="card-h"><h2>Grupos del portal</h2><button class="btn secondary s" id="g-new">Nuevo grupo</button></div>
      <p class="hint">Listas para filtrar en Personas y para enviar correos. También puedes crearlas desde Personas seleccionando a varias.</p>
      <div class="g-chips">${gruposP().map(g => `<button class="g-chip" data-g="${esc(g.id)}"><b>${esc(g.nombre)}</b><span>${fN((g.miembros || []).length)}</span></button>`).join('') || '<p class="hint" style="margin:0">Aún no hay grupos del portal.</p>'}</div></section>` : ''}`;
  if (cs.length) {
    const emails = new Set(S.personas.map(p => p.email));
    table($('#c-tabla', el), cs, [
      { k: 'nombre', l: 'Grupo', html: c => `<button class="cname-btn" data-c="${esc(c.id)}">${esc(c.nombre)}</button>${c.descripcion ? `<span class="code">${esc(c.descripcion)}</span>` : ''}` },
      { k: 'total', l: 'Miembros', num: 1, v: c => c.miembros.length, html: c => fN(c.miembros.length) },
      { k: 'portal', l: 'En Personas', num: 1, v: c => c.miembros.filter(m => emails.has(m.email)).length, html: c => fN(c.miembros.filter(m => emails.has(m.email)).length) },
      { k: 'acceso', l: 'Acceso', v: c => c.publico, html: c => c.publico ? badge('Público', 'ok') : badge('Privado') },
    ], { sort: 'nombre', onClick: e => { const b = e.target.closest('[data-c]'); if (b) abrirCanal(b.dataset.c); } });
  }
  const act = $('#c-act', el); if (act) act.onclick = async () => {
    act.disabled = true; $('#c-est', el).textContent = 'Consultando Coursebox… puede tardar un minuto.';
    try { const l = await cbCanales(); toast(`${fN(l.length)} grupos de Coursebox al día.`); rerender(); }
    catch (x) { $('#c-est', el).innerHTML = `<span class="err-t">${esc(x.message)}</span>`; act.disabled = false; }
  };
  el.addEventListener('click', e => {
    if (e.target.closest('#g-new')) abrirGrupo(null);
    const g = e.target.closest('[data-g]'); if (g) abrirGrupo(g.dataset.g);
  });
  const m = /[?&]c=([\w-]+)/.exec(location.hash); if (m && cs.some(c => c.id === m[1])) abrirCanal(m[1]);
}

// ---------- un canal: miembros, agregar y quitar ----------
export function abrirCanal(id) {
  const c = canalesCB().find(x => x.id === id); if (!c) return;
  const dentro = new Set(c.miembros.map(m => m.email)), agregar = new Set(), quitar = new Set();
  const empresas = [...new Set(S.personas.map(p => p.empresa).filter(Boolean))].sort(col.compare);
  const puestos = [...new Set(S.personas.map(p => p.puesto).filter(Boolean))].sort(col.compare);
  openDrawer(c.nombre, `${fN(c.miembros.length)} ${c.miembros.length === 1 ? 'miembro' : 'miembros'} · ${c.publico ? 'público' : 'privado'} · grupo de Coursebox`, `
    ${c.descripcion ? `<p class="hint">${esc(c.descripcion)}</p>` : ''}
    <div class="actions" style="margin-top:0"><a class="btn secondary s" href="#personas?g=cb:${esc(c.id)}">Ver en Personas</a>${puedeVer('correos') ? '<button type="button" class="btn secondary s" id="k-mail">Correo al grupo</button>' : ''}</div>
    <section class="sec"><h3>Agregar personas</h3>
      <div class="pw-row"><label class="fld grow"><span class="vh">Buscar persona</span><input id="k-q" list="dl-k" placeholder="Nombre o correo" autocomplete="off"></label><button type="button" class="btn secondary s" id="k-add">Agregar</button></div>
      <datalist id="dl-k">${S.personas.filter(p => !dentro.has(p.email)).map(p => `<option value="${esc(p.email)}">${esc(nombreCompleto(p))}</option>`).join('')}</datalist>
      <div class="pw-row" style="margin-top:8px">
        ${empresas.length ? `<label class="fld"><span class="vh">Empresa</span><select id="k-emp"><option value="">Todas las de una empresa…</option>${opts(empresas)}</select></label>` : ''}
        ${puestos.length ? `<label class="fld"><span class="vh">Puesto</span><select id="k-pue"><option value="">Todas las de un puesto…</option>${opts(puestos)}</select></label>` : ''}</div>
      <details class="box"><summary>Pegar varios correos</summary><textarea id="k-paste" style="min-height:70px;margin-top:8px" placeholder="correo1@asur.com.mx; correo2@empresa.com"></textarea><div class="actions" style="margin-top:8px"><button type="button" class="btn secondary s" id="k-pp">Agregar correos</button></div></details>
    </section>
    <section class="sec" id="k-pend" hidden><h3>Cambios por aplicar</h3><ul class="list-plain" id="k-pl"></ul>
      <div class="actions"><button type="button" class="btn" id="k-rev">Revisar en Coursebox</button><button type="button" class="btn ghost s" id="k-clr">Descartar cambios</button></div>
      <div id="k-res" role="status" aria-live="polite"></div></section>
    <section class="sec"><h3 id="k-cnt"></h3><label class="fld"><span class="vh">Buscar miembro</span><input id="k-f" type="search" placeholder="Buscar miembro"></label><ul class="list-plain" id="k-mem"></ul></section>`, body => {
    const pinta = () => {
      const q = norm($('#k-f', body).value);
      $('#k-cnt', body).textContent = `Miembros (${fN(c.miembros.length)})`;
      const ms = c.miembros.filter(m => !q || norm(nomDe(m.email, m.nombre) + ' ' + m.email).includes(q)).sort((a, b) => col.compare(nomDe(a.email, a.nombre), nomDe(b.email, b.nombre)));
      $('#k-mem', body).innerHTML = ms.slice(0, 400).map(m => `<li${quitar.has(m.email) ? ' class="tachado"' : ''}><span>${esc(nomDe(m.email, m.nombre))}<br><small class="muted">${esc(m.email || 'sin correo')}${m.email && !persona(m.email) ? ' · no está en Personas' : ''}</small></span>${m.email ? `<button type="button" class="linkbtn" data-q="${esc(m.email)}">${quitar.has(m.email) ? 'Deshacer' : 'Quitar'}</button>` : ''}</li>`).join('') || '<li class="hint">Sin miembros.</li>';
      const pend = [...[...agregar].map(e => ['+', e]), ...[...quitar].map(e => ['−', e])];
      $('#k-pend', body).hidden = !pend.length;
      $('#k-pl', body).innerHTML = pend.map(([s, e]) => `<li><span>${s === '+' ? badge('Agregar', 'ok') : badge('Quitar', 'warn')} ${esc(nomDe(e))}<br><small class="muted">${esc(e)}</small></span><button type="button" class="linkbtn" data-u="${esc(e)}">Deshacer</button></li>`).join('');
      $('#k-res', body).innerHTML = '';
    };
    const sumar = lista => { let n = 0; for (const e0 of lista) { const e = String(e0 || '').trim().toLowerCase(); if (!isEmail(e)) continue; if (dentro.has(e)) { if (quitar.delete(e)) n++; continue; } if (!agregar.has(e)) { agregar.add(e); n++; } } pinta(); return n; };
    pinta();
    $('#k-f', body).oninput = pinta;
    $('#k-add', body).onclick = () => { const q = $('#k-q', body).value.trim(); const p = S.personas.find(x => x.email === q.toLowerCase()) || S.personas.find(x => norm(nombreCompleto(x)) === norm(q)); if (!sumar([p ? p.email : q])) return toast(dentro.has((p?.email || q).toLowerCase()) ? 'Ya está en el grupo.' : 'Elige una persona de la lista o escribe un correo.', true); $('#k-q', body).value = ''; };
    $('#k-q', body).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#k-add', body).click(); } };
    const porCampo = (sel, k) => { const s = $(sel, body); if (s) s.onchange = () => { if (!s.value) return; const n = sumar(S.personas.filter(p => p[k] === s.value).map(p => p.email)); toast(`${fN(n)} ${n === 1 ? 'persona' : 'personas'} de ${s.value} por agregar.`); s.value = ''; }; };
    porCampo('#k-emp', 'empresa'); porCampo('#k-pue', 'puesto');
    $('#k-pp', body).onclick = () => { const n = sumar($('#k-paste', body).value.split(/[\s,;]+/)); $('#k-paste', body).value = ''; toast(`${fN(n)} correos por agregar.`); };
    $('#k-clr', body).onclick = () => { agregar.clear(); quitar.clear(); pinta(); };
    const mail = $('#k-mail', body); if (mail) mail.onclick = () => { sessionStorage.setItem('gc-correo-preset', JSON.stringify({ tipo: 'aviso', cursos: [], grupos: ['cb:' + c.id] })); location.hash = 'correos'; };
    body.addEventListener('click', e => {
      const q = e.target.closest('[data-q]'); if (q) { quitar.has(q.dataset.q) ? quitar.delete(q.dataset.q) : quitar.add(q.dataset.q); pinta(); }
      const u = e.target.closest('[data-u]'); if (u) { agregar.delete(u.dataset.u); quitar.delete(u.dataset.u); pinta(); }
    });
    $('#k-rev', body).onclick = () => flujoCanal(c, [...agregar], [...quitar], $('#k-res', body), $('#k-rev', body), () => abrirCanal(c.id));
  });
}

// ---------- agregar o quitar en Coursebox: primero se consulta, luego se confirma ----------
const LOTE = 200;
async function porLotes(paso, canal, agregar, quitar, avance) {
  const todo = [...agregar.map(e => ['a', e]), ...quitar.map(e => ['q', e])], out = [];
  for (let i = 0; i < todo.length; i += LOTE) {
    avance?.(i, todo.length);
    const parte = todo.slice(i, i + LOTE);
    out.push(...await cbCanal(paso, canal, parte.filter(x => x[0] === 'a').map(x => x[1]), parte.filter(x => x[0] === 'q').map(x => x[1])));
  }
  return out;
}
const pl = (n, s, p) => `${fN(n)} ${n === 1 ? s : p}`;
export async function flujoCanal(c, agregar, quitar, o, btn, alTerminar) {
  if (!agregar.length && !quitar.length) return;
  if (btn) btn.disabled = true;
  let res;
  try { res = await porLotes('previa', c.id, agregar, quitar, (i, n) => { o.innerHTML = `<p class="msg">Consultando Coursebox… ${fN(Math.min(i + LOTE, n))} de ${fN(n)}.</p>`; }); }
  catch (x) { o.innerHTML = `<p class="msg bad">${esc(x.message)}</p>`; if (btn) btn.disabled = false; return; }
  if (btn) btn.disabled = false;
  const va = res.filter(r => r.cambia), a = va.filter(r => r.op === 'agregar'), q = va.filter(r => r.op === 'quitar');
  const ya = res.filter(r => r.encontrado && !r.cambia), nof = res.filter(r => !r.encontrado);
  o.innerHTML = `<p class="msg ${nof.length ? 'warn' : 'ok'}">${a.length ? `<b>${pl(a.length, 'persona se agrega', 'personas se agregan')}</b>` : ''}${a.length && q.length ? ' · ' : ''}${q.length ? `<b>${pl(q.length, 'persona se quita', 'personas se quitan')}</b>` : ''}${!va.length ? '<b>No hay nada que cambiar</b>' : ''}${ya.length ? ` · ${pl(ya.length, 'ya estaba así', 'ya estaban así')}` : ''}${nof.length ? ` · ${pl(nof.length, 'correo no existe', 'correos no existen')} en Coursebox` : ''}.</p>
    ${nof.length ? `<details class="box"><summary>No encontrados en Coursebox (${fN(nof.length)})</summary><p class="hint">Primero hay que darlos de alta en Coursebox (Altas). ${nof.map(r => esc(r.email)).join(', ')}</p></details>` : ''}
    ${va.length ? `<div class="actions"><button type="button" class="btn" id="k-env">Aplicar ${pl(va.length, 'cambio', 'cambios')} en “${esc(c.nombre)}”</button></div>` : ''}`;
  const env = $('#k-env', o); if (!env) return;
  env.onclick = async () => {
    if (!await confirmar(`En Coursebox, grupo “${c.nombre}”: ${a.length ? `se agregan ${a.length}` : ''}${a.length && q.length ? ' y ' : ''}${q.length ? `se quitan ${q.length}` : ''} ${va.length === 1 ? 'persona' : 'personas'}. Coursebox puede avisarles según la configuración del grupo. ¿Continuar?`, 'Aplicar en Coursebox')) return;
    env.disabled = true;
    let fin;
    try { fin = await porLotes('enviar', c.id, a.map(r => r.email), q.map(r => r.email), (i, n) => { o.innerHTML = `<p class="msg">Aplicando en Coursebox… ${fN(Math.min(i + LOTE, n))} de ${fN(n)}.</p>`; }); }
    catch (x) { o.innerHTML = `<p class="msg bad">Se interrumpió: ${esc(x.message.replace(/\.+$/, ''))}. Vuelve a revisar para ver qué quedó pendiente.</p>`; return; }
    const ok = fin.filter(r => r.enviado), mal = fin.filter(r => r.cambia && !r.enviado);
    const okA = ok.filter(r => r.op === 'agregar').length, okQ = ok.filter(r => r.op === 'quitar').length;
    toast(`“${c.nombre}”: ${[okA ? pl(okA, 'agregada', 'agregadas') : '', okQ ? pl(okQ, 'quitada', 'quitadas') : ''].filter(Boolean).join(' y ') || 'sin cambios'}${mal.length ? ` · ${fN(mal.length)} con error` : ''}.`, !!mal.length);
    rerender();
    if (alTerminar) alTerminar(mal);
    if (mal.length) { const r = $('#k-res') || o; r.innerHTML = `<p class="msg warn">${pl(mal.length, 'cambio no se pudo aplicar', 'cambios no se pudieron aplicar')}:</p><ul class="list-plain">${mal.map(r => `<li><span>${esc(r.email)}<br><small class="muted">${esc(r.error || '')}</small></span></li>`).join('')}</ul>`; }
  };
}
