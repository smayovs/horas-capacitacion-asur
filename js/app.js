// Portal de Gestión de Capacitación: arranque, acceso, menú por perfil y rutas
import { $, esc, toast, closeDrawer } from './util.js';
import { S, DEMO, DOMAIN, MODULOS, ROLES, puedeVer, initSupabase, cargarTodo, store } from './datos.js';
import inicio from './m-inicio.js';
import { cursos, aprobacion } from './m-cursos.js';
import fichas from './m-fichas.js';
import personas from './m-personas.js';
import altas from './m-altas.js';
import correos from './m-correos.js';
import config from './m-config.js';

const VISTAS = { inicio, cursos, aprobacion, fichas, personas, altas, correos, config, horas: renderHoras };
let sb = null, tab = 'inicio', gateMode = 'login';

function renderHoras(el) {
  el.innerHTML = DEMO
    ? `<div class="page-title"><div><h2>Horas de capacitación</h2><p class="lead">En el portal real aquí aparece la app de Horas completa (Panorama, Cursos, Personas, Detalle, Informes y Actualizar), con la misma sesión. El modo demostración no se conecta a Supabase.</p></div></div><p><a class="btn" href="horas.html" target="_blank" rel="noopener">Abrir Horas en otra pestaña</a></p>`
    : `<iframe class="horas-frame" src="horas.html?embed=1" title="Horas de capacitación"></iframe>`;
}

const visibles = () => MODULOS.filter(([id]) => puedeVer(id));
export function go(t) { location.hash = t; }
export function render() {
  const locked = !S.me;
  document.body.classList.toggle('locked', locked);
  $('#gate').hidden = !locked; $('#btnLock').hidden = locked || DEMO;
  $('#tabs').innerHTML = locked ? '' : visibles().map(([id, l]) => `<a href="#${id}" ${id === tab ? 'aria-current="page"' : ''}>${l}</a>`).join('');
  $('#who').textContent = locked ? '' : ROLES[S.me.rol]; $('#who').title = locked ? '' : (S.me.nombre || '') + ' · ' + S.me.email;
  document.body.classList.toggle('view-horas', tab === 'horas' && !locked);
  if (locked) return renderGate();
  const v0 = $('#view'), v = v0.cloneNode(false); v0.replaceWith(v); // vista limpia, sin escuchas previas
  try { VISTAS[tab](v); } catch (e) { console.error(e); v.innerHTML = `<p class="msg bad">Error al mostrar este módulo: ${esc(e.message)}</p>`; }
  if (DEMO) renderDemoBar();
}
function route() {
  if (location.hash === '#usuarios') { location.replace('#config/usuarios'); return; }
  const t = (location.hash.slice(1).split('/')[0]) || 'inicio';
  tab = S.me && puedeVer(t) ? t : 'inicio';
  closeDrawer(); render(); window.scrollTo(0, 0);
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
  try { await cargarTodo(); }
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
  else if (act === 'lock') { if (sb) await sb.auth.signOut(); S.me = null; render(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#drawer').classList.contains('on')) closeDrawer(); });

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
