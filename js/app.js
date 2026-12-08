// Portal de Gestión de Capacitación: arranque, acceso, menú por perfil y rutas
import { $, esc, toast, closeDrawer } from './util.js';
import { S, DEMO, DOMAIN, MODULOS, ROLES, puedeVer, esAdmin, initSupabase, cargarTodo, store, enAlcance, planeado } from './datos.js';
import inicio, { sincronizarUsuariosCB } from './m-inicio.js';
import { cursos, aprobacion, vincularCoursebox } from './m-cursos.js';
import fichas from './m-fichas.js';
import personas from './m-personas.js';
import grupos from './m-grupos.js';
import altas from './m-altas.js';
import correos from './m-correos.js';
import config, { SECCIONES } from './m-config.js';
import paginaAyuda from './guias.js';

const VISTAS = { inicio, cursos, aprobacion, fichas, personas, grupos, altas, correos, config, horas: renderHoras, ayuda: el => paginaAyuda(el, esAdmin()) };
let sb = null, tab = 'inicio', gateMode = 'login';

// ---------- Horas: la app de Horas va en un iframe y se maneja desde el menú del portal ----------
const HORAS = [['panorama', 'Panorama'], ['cursos', 'Horas por curso'], ['personas', 'Horas por persona'], ['detalle', 'Detalle'], ['informes', 'Informes'], ['actualizar', 'Subir reporte de avance', 'admin']];
const horasSub = () => { const r = location.hash.slice(1); return r.startsWith('horas/') ? r.slice(6) : 'panorama'; }; // "detalle?q=…"
function renderHoras(el) {
  el.innerHTML = DEMO
    ? `<div class="page-title"><div><h2>Horas de capacitación</h2><p class="lead">En el portal real aquí aparece la app de Horas completa (Panorama, horas por curso y por persona, Detalle, Informes y Actualizar), con la misma sesión. El modo demostración no se conecta a Supabase.</p></div><div class="actions" style="margin:0"><a class="btn" href="horas.html" target="_blank" rel="noopener">Abrir Horas en otra pestaña</a></div></div>`
    : `<nav class="horas-sub" id="horasSub" aria-label="Secciones de Horas"></nav><iframe class="horas-frame" id="horasFrame" src="horas.html?embed=1#${esc(horasSub())}" title="Horas de capacitación"></iframe>`;
  pintarHorasSub();
}
// barra de secciones de Horas: se ve cuando el menú lateral está comprimido (menos de 1280 px)
function pintarHorasSub() {
  const n = $('#horasSub'); if (!n) return; const sub = horasSub().split('?')[0];
  n.innerHTML = HORAS.filter(h => !h[2] || esAdmin()).map(([k, l]) => `<a href="#horas/${k}" ${k === sub ? 'aria-current="page"' : ''}>${esc(l)}</a>`).join('');
  n.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
// la app de Horas avisa cuando cambia de sección o filtros: se refleja en la dirección y en el menú
window.addEventListener('message', e => {
  if (e.origin !== location.origin || typeof e.data?.gcHoras !== 'string' || tab !== 'horas') return;
  const h = '#horas/' + e.data.gcHoras; if (location.hash !== h) history.replaceState(null, '', h);
  renderNav();
});

// ---------- menú lateral ----------
const ICO = {
  inicio: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h5v-6h3v6h5V9.5"/>',
  cursos: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5"/>',
  aprobacion: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>',
  fichas: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  personas: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  grupos: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2.5 19a5.5 5.5 0 0 1 11 0M10.5 19a5.5 5.5 0 0 1 11 0"/>',
  altas: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M19 7v6M16 10h6"/>',
  correos: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>',
  horas: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  config: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  ayuda: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6"/><path d="M12 17.2v.1"/>',
};
const GRUPOS = [['', ['inicio']], ['Catálogo', ['cursos', 'aprobacion', 'fichas']], ['Participantes', ['personas', 'grupos', 'altas']], ['Comunicación', ['correos']], ['Seguimiento', ['horas']]];
const NOMBRE = { grupos: 'Grupos', fichas: 'Fichas técnicas', altas: 'Altas en Coursebox', horas: 'Horas de capacitación', ayuda: 'Ayuda' };
const nom = id => NOMBRE[id] || (MODULOS.find(m => m[0] === id) || [])[1];
// cursos que esperan una acción de quien entró, con el mismo filtro que la página Aprobación (sus áreas, sin planeados)
function pendientesAprob() {
  const toca = { admin: ['En revisión', 'Aprobado'], gerente: ['En revisión'], experto: ['Devuelto'] }[S.me?.rol] || [];
  return S.cursos.filter(c => toca.includes(c.flujo) && enAlcance(c.area) && !planeado(c)).length;
}
function renderNav() {
  const nav = $('#tabs'); if (!S.me) { nav.innerHTML = ''; return; }
  const sub = tab === 'horas' ? horasSub().split('?')[0] : tab === 'config' ? ((/#config\/(\w+)/.exec(location.hash) || [])[1] || 'fuentes') : '';
  const item = id => {
    const cur = id === tab, n = id === 'aprobacion' ? pendientesAprob() : 0;
    const hijos = id === 'horas' ? HORAS.filter(h => !h[2] || esAdmin()).map(([k, l]) => [`horas/${k}`, l, k === sub])
      : id === 'config' ? SECCIONES.map(([k, l]) => [`config/${k}`, l, k === sub]) : [];
    return `<a class="nav-i" href="#${id}" ${cur && !hijos.length ? 'aria-current="page"' : cur ? 'data-cur' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICO[id]}</svg><span class="nav-l">${esc(nom(id))}</span>${n ? `<span class="nav-n" aria-label="${n} pendientes">${n}</span>` : ''}</a>`
      + (cur && hijos.length ? `<div class="nav-sub">${hijos.map(([h, l, on]) => `<a href="#${h}" ${on ? 'aria-current="page"' : ''}>${esc(l)}</a>`).join('')}</div>` : '');
  };
  nav.innerHTML = GRUPOS.map(([g, ids]) => { const v = ids.filter(id => puedeVer(id)); return v.length ? `<div class="nav-g">${g ? `<p class="nav-gt">${g}</p>` : ''}${v.map(item).join('')}</div>` : ''; }).join('')
    + `<div class="nav-g nav-end">${item('ayuda')}${puedeVer('config') ? item('config') : ''}</div>`;
  $('#topCur').textContent = nom(tab) || '';
  if (tab === 'horas') pintarHorasSub();
  // la sub-sección activa queda a la vista dentro del menú
  nav.querySelector('.nav-sub [aria-current]')?.scrollIntoView({ block: 'nearest' });
}
function menu(abrir) {
  document.body.classList.toggle('menu-on', abrir);
  $('#menuBtn').setAttribute('aria-expanded', abrir); $('#menuBtn').setAttribute('aria-label', abrir ? 'Cerrar menú' : 'Abrir menú');
  ['main', '.foot', '.demo-bar'].forEach(q => { const e = document.querySelector(q); if (e) e.inert = !!abrir; });
  if (abrir) ($('#tabs a[aria-current]') || $('#tabs a'))?.focus();
}

export function go(t) { location.hash = t; }
export function render() {
  const locked = !S.me;
  document.body.classList.toggle('locked', locked);
  $('#gate').hidden = !locked; $('#btnLock').hidden = locked || DEMO;
  renderNav();
  $('#whoName').textContent = locked ? '' : (S.me.nombre || S.me.email.split('@')[0]);
  $('#who').textContent = locked ? '' : ROLES[S.me.rol]; $('#who').title = locked ? '' : S.me.email;
  document.body.classList.toggle('view-horas', tab === 'horas' && !locked && !DEMO);
  if (locked) return renderGate();
  const v0 = $('#view'), v = v0.cloneNode(false); v0.replaceWith(v); // vista limpia, sin escuchas previas
  try { VISTAS[tab](v); } catch (e) { console.error(e); v.innerHTML = `<p class="msg bad">Error al mostrar este módulo: ${esc(e.message)}</p>`; }
  if (DEMO) renderDemoBar();
}
function route() {
  if (location.hash === '#usuarios') { location.replace('#config/usuarios'); return; }
  const t = (location.hash.slice(1).split(/[/?]/)[0]) || 'inicio';
  const nuevo = S.me && (t === 'ayuda' || puedeVer(t)) ? t : 'inicio';
  menu(false);
  // dentro de Horas solo cambia la sección del iframe, sin recargarlo
  const fr = $('#horasFrame');
  if (nuevo === 'horas' && tab === 'horas' && fr?.contentWindow) {
    const h = '#' + horasSub(); if (fr.contentWindow.location.hash !== h) fr.contentWindow.location.hash = h;
    renderNav(); return;
  }
  tab = nuevo; closeDrawer(true); render(); window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
window.addEventListener('gc:render', () => render());

// ---------- modo demostración ----------
function renderDemoBar() {
  const b = $('#demoBar'); b.hidden = false;
  b.innerHTML = `<div class="in"><span>Modo demostración: los datos se guardan solo en este navegador.</span>
    <label>Ver como <select id="demoRol">${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${k === S.me.rol ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label>Áreas <input id="demoAreas" value="${esc((S.me.areas || []).join(', '))}" size="10" title="Para Gerente y Experto, p. ej. OPS, SEC"></label>
    <a href="./" style="color:inherit">Salir del modo demostración</a></div>`;
  $('#demoRol').onchange = e => { S.me.rol = e.target.value; localStorage.setItem('gc-demo-me', JSON.stringify(S.me)); cargarTodo().then(route); };
  $('#demoAreas').onchange = e => { S.me.areas = e.target.value.toUpperCase().split(/[,\s]+/).filter(Boolean); localStorage.setItem('gc-demo-me', JSON.stringify(S.me)); render(); };
}

// ---------- acceso ----------
const NET_MSG = 'No se pudo conectar con el servicio de datos. Si pasó más de una semana sin uso, Supabase lo pone en pausa: un administrador debe reactivarlo en su panel (Restore project).';
const authMsg = e => /invalid login|invalid credentials/i.test(e.message) ? 'Correo o contraseña incorrectos. Si es tu primera vez u olvidaste la contraseña, usa “Tengo un código”.' : /rate|too many|seconds/i.test(e.message) ? 'Demasiados intentos. Espera unos minutos.' : e.message;
function renderGate() {
  const msg = gateMode !== 'login' && gateMode !== 'code';
  $('#gateForm').hidden = gateMode !== 'login'; $('#codeForm').hidden = gateMode !== 'code'; $('#gateTabs').hidden = msg; $('#gateMsg').hidden = !msg;
  document.querySelectorAll('.gtab').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === gateMode));
}
function gateError(info) { gateMode = 'msg'; $('#gateMsg').innerHTML = `<p>${info}</p><button class="btn secondary" data-act="gate-back">Volver</button>`; renderGate(); }
async function afterAuth(session) {
  if (!session) { S.me = null; render(); return; }
  const email = (session.user.email || '').toLowerCase();
  const { data: p, error } = await sb.from('perfiles').select('*').eq('email', email).maybeSingle();
  if (error || !p) { S.me = null; await sb.auth.signOut(); gateError(error ? esc(error.message) : `<b>Tu correo ${esc(email)} no tiene acceso.</b> Pide a un administrador que te agregue.`); return; }
  S.me = { ...p, areas: p.areas || [], modulos: p.modulos || {} };
  try { await cargarTodo(); await vincularCoursebox(); await sincronizarUsuariosCB(); }
  catch (e) { toast(/gc_|relation|does not exist/i.test(e.message) ? 'Falta ejecutar supabase/portal.sql en Supabase.' : 'No se pudieron cargar los datos: ' + e.message, true); }
  route();
}
$('#gateForm').addEventListener('submit', async e => {
  e.preventDefault(); const email = $('#gateEmail').value.trim().toLowerCase(), btn = $('#gateBtn'); $('#gateErr').textContent = '';
  if (!email.endsWith(DOMAIN)) { $('#gateErr').textContent = 'Usa tu correo ' + DOMAIN + '.'; return; }
  btn.disabled = true; btn.textContent = 'Entrando…';
  const r = await sb.auth.signInWithPassword({ email, password: $('#gatePw').value }).catch(err => ({ error: err }));
  btn.disabled = false; btn.textContent = 'Entrar';
  if (r.error) { $('#gateErr').textContent = authMsg(r.error); return; }
  $('#gatePw').value = ''; await afterAuth(r.data.session);
});
$('#codeForm').addEventListener('submit', async e => {
  e.preventDefault(); const email = $('#cEmail').value.trim().toLowerCase(), code = $('#cCode').value.trim().toUpperCase(), pass = $('#cPw').value, err = t => { $('#codeErr').textContent = t; };
  err('');
  if (!email.endsWith(DOMAIN)) return err('Usa tu correo ' + DOMAIN + '.');
  if (code.length !== 8) return err('El código tiene 8 caracteres.');
  if (pass.length < 8) return err('La contraseña debe tener al menos 8 caracteres.');
  if (pass !== $('#cPw2').value) return err('Las contraseñas no coinciden.');
  const btn = $('#codeBtn'); btn.disabled = true;
  try {
    const { data: res, error } = await sb.rpc('activar_cuenta', { p_email: email, p_codigo: code, p_contrasena: pass });
    if (error) throw error; if (!res.ok) { btn.disabled = false; return err(res.mensaje); }
    let r;
    if (res.estado === 'nueva') { r = await sb.auth.signUp({ email, password: pass, options: { data: { codigo: code } } }); if (!r.error) await sb.rpc('usar_codigo'); }
    else r = await sb.auth.signInWithPassword({ email, password: pass });
    btn.disabled = false; if (r.error) return err(authMsg(r.error));
    gateMode = 'login'; await afterAuth(r.data.session);
  } catch (x) { btn.disabled = false; err(authMsg(x)); }
});

document.addEventListener('click', async e => {
  const a = e.target.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act;
  if (act === 'gate-tab') { gateMode = a.dataset.k; renderGate(); }
  else if (act === 'gate-back') { gateMode = 'login'; renderGate(); }
  else if (act === 'dr-close') closeDrawer();
  else if (act === 'menu') menu(!document.body.classList.contains('menu-on'));
  else if (act === 'menu-close') menu(false);
  else if (act === 'skip') { const m = $('#contenido'); m.focus(); m.scrollIntoView(); }
  else if (act === 'lock') { if (sb) await sb.auth.signOut(); S.me = null; render(); }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if ($('#drawer').classList.contains('on')) closeDrawer();
  else if (document.body.classList.contains('menu-on')) { menu(false); $('#menuBtn').focus(); }
});

// ---------- arranque ----------
(async () => {
  if (DEMO) {
    let me; try { me = JSON.parse(localStorage.getItem('gc-demo-me')); } catch { }
    S.me = me || { email: 'demo' + DOMAIN, nombre: 'Usuario de demostración', rol: 'admin', areas: ['OPS'], modulos: {} };
    await cargarTodo(); route(); return;
  }
  sb = initSupabase();
  if (!sb) { gateError('No se pudo cargar el componente de acceso. Revisa tu conexión y recarga la página.'); render(); return; }
  let session = null;
  try { ({ data: { session } } = await sb.auth.getSession()); } catch { gateError(NET_MSG); render(); return; }
  if (/access_token|error=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  await afterAuth(session);
  sb.auth.onAuthStateChange((ev, s2) => { if (ev === 'SIGNED_OUT' && S.me) afterAuth(null); });
})();
