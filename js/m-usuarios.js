// Usuarios y permisos: perfiles, áreas, módulos por perfil y excepciones por persona
import { $, $$, esc, fN, fDate, toast, openDrawer, closeDrawer, opts, badge, isEmail, col, areaNombre } from './util.js';
import { S, store, MODULOS, ROLES, PERMISOS_BASE, permisos, DOMAIN } from './datos.js';
import { rerender } from './m-inicio.js';

const MODS = MODULOS.filter(([id]) => id !== 'config');
const AREAS_OPC = () => [...new Set([...S.cursos.map(c => c.area).filter(Boolean), ...(S.config.areas || []).map(a => a.codigo), 'OPS', 'SEC', 'SEI', 'RH', 'GEN'])].filter(Boolean).sort();

export default async function usuarios(el) {
  el.innerHTML = '<p class="lead">Cargando usuarios…</p>';
  try { S.perfiles = await store.perfiles(); } catch (e) { el.innerHTML = `<p class="msg bad">No se pudo cargar la lista: ${esc(e.message)}</p>`; return; }
  if (!S.perfiles.length && S.me) S.perfiles = [{ ...S.me }];
  el.innerHTML = `<div class="sec-head"><div><h2>Usuarios del portal</h2><p class="lead">Quién entra, con qué perfil y qué áreas. Gerentes y Expertos solo ven y editan los cursos de sus áreas. La primera vez, cada persona activa su acceso con un código que generas aquí.</p></div>
    <button class="btn" id="nuevo">Agregar usuario</button></div>
    <div id="t-u"></div>`;
  const lista = [...S.perfiles].sort((a, b) => Object.keys(ROLES).indexOf(a.rol) - Object.keys(ROLES).indexOf(b.rol) || col.compare(a.email, b.email));
  $('#t-u', el).innerHTML = `<div class="tw"><table><thead><tr><th>Persona</th><th>Perfil</th><th>Áreas</th><th>Excepciones</th><th>Acceso</th></tr></thead><tbody>${lista.map(u => `<tr>
    <td class="first"><button class="cname-btn" data-u="${esc(u.email)}">${esc(u.nombre || u.email)}</button><span class="code">${esc(u.email)}</span></td>
    <td>${badge(ROLES[u.rol] || u.rol, u.rol === 'admin' ? 'field' : u.rol === 'gerente' ? 'info' : '')}</td>
    <td>${(u.areas || []).map(a => `<span class="tag" title="${esc(areaNombre(a))}">${esc(a)}</span>`).join(' ') || '<span class="muted">—</span>'}</td>
    <td>${Object.entries(u.modulos || {}).filter(([m]) => MODULOS.some(x => x[0] === m)).map(([m, v]) => `<span class="tag">${v ? '+' : '−'} ${esc(MODULOS.find(x => x[0] === m)[1])}</span>`).join(' ') || '<span class="muted">—</span>'}</td>
    <td>${u.codigo && new Date(u.codigo_vence) > new Date() ? badge('Código ' + u.codigo + ' · vence ' + fDate(u.codigo_vence), 'warn') : ''}</td></tr>`).join('')}</tbody></table></div>`;
  el.addEventListener('click', e => {
    const u = e.target.closest('[data-u]'); if (u) return editar(S.perfiles.find(x => x.email === u.dataset.u));
    if (e.target.closest('#nuevo')) return editar(null);
  });
}

// matriz de módulos por perfil (se muestra en Configuración)
export function permisosUI(el) {
  const P = permisos();
  el.innerHTML = `<div class="sec-head"><div><h2>Módulos por perfil</h2><p class="lead">Lo que ve cada perfil por defecto. El Administrador ve todo y es el único que entra a Configuración. Puedes hacer excepciones por persona en Usuarios.</p></div></div>
    <div class="tw"><table class="perm"><thead><tr><th>Módulo</th>${['gerente', 'experto', 'consulta'].map(r => `<th>${ROLES[r]}</th>`).join('')}</tr></thead><tbody>
    ${MODS.map(([id, l]) => `<tr><td>${l}</td>${['gerente', 'experto', 'consulta'].map(r => `<td><input type="checkbox" data-r="${r}" data-m="${id}" ${(P[r] || []).includes(id) ? 'checked' : ''} ${id === 'inicio' ? 'disabled' : ''} aria-label="${l} para ${ROLES[r]}"></td>`).join('')}</tr>`).join('')}
    </tbody></table></div>
    <div class="actions"><button class="btn" id="g-perm">Guardar permisos</button><button class="btn ghost" id="r-perm">Restaurar valores sugeridos</button></div>`;
  el.addEventListener('click', async e => {
    if (e.target.closest('#g-perm')) {
      const o = { gerente: [], experto: [], consulta: [] }; $$('[data-r]', el).forEach(i => { if (i.checked || i.dataset.m === 'inicio') o[i.dataset.r].push(i.dataset.m); });
      try { await store.setConfig('permisos', o); toast('Permisos guardados.'); } catch (x) { toast('No se pudo guardar: ' + x.message, true); }
    }
    if (e.target.closest('#r-perm')) { try { await store.setConfig('permisos', PERMISOS_BASE); toast('Se restauraron los permisos sugeridos.'); rerender(); } catch (x) { toast(x.message, true); } }
  });
}

function editar(u) {
  const nuevo = !u; u = u || { email: '', nombre: '', rol: 'consulta', areas: [], modulos: {} };
  const P = permisos();
  openDrawer(nuevo ? 'Agregar usuario' : (u.nombre || u.email), nuevo ? 'Solo correos ' + DOMAIN + '. Después genera su código de activación.' : esc(u.email), `
    <form id="fu" class="stack-v">
      <div class="form-grid">
        <label class="fld full"><span class="label">Correo</span><input id="u-e" type="email" value="${esc(u.email)}" ${nuevo ? '' : 'disabled'} required placeholder="nombre${DOMAIN}"></label>
        <label class="fld full"><span class="label">Nombre</span><input id="u-n" value="${esc(u.nombre || '')}"></label>
        <label class="fld"><span class="label">Perfil</span><select id="u-r">${opts(Object.entries(ROLES), u.rol)}</select></label>
      </div>
      <div><span class="label">Áreas (Gerente y Experto)</span><div class="tags" style="margin-top:6px">${AREAS_OPC().map(a => `<label class="check"><input type="checkbox" data-a="${a}" ${(u.areas || []).includes(a) ? 'checked' : ''}>${a} · ${esc(areaNombre(a))}</label>`).join('')}</div>
        <label class="fld" style="margin-top:8px"><span class="label">Otras áreas (códigos separados por coma)</span><input id="u-ao" value="${esc((u.areas || []).filter(a => !AREAS_OPC().includes(a)).join(', '))}"></label></div>
      <div id="u-mods"></div>
      <div class="actions"><button class="btn" type="submit">Guardar</button>${!nuevo ? '<button class="btn secondary" type="button" id="u-cod">Generar código de activación</button><button class="btn danger" type="button" id="u-del">Quitar acceso</button>' : ''}</div>
      <p class="msg" id="u-msg" hidden></p>
    </form>`, body => {
    const mods = () => {
      const r = $('#u-r', body).value;
      $('#u-mods', body).innerHTML = r === 'admin' ? '<p class="hint">El Administrador ve todos los módulos.</p>' : `<span class="label">Módulos que ve</span><table class="perm" style="margin-top:6px"><thead><tr><th>Módulo</th><th>Según perfil</th><th>Siempre</th><th>Nunca</th></tr></thead><tbody>
        ${MODS.filter(([id]) => id !== 'inicio').map(([id, l]) => { const v = (u.modulos || {})[id]; return `<tr><td>${l} <small class="muted">(${(P[r] || []).includes(id) ? 'sí' : 'no'} por perfil)</small></td>${[['', v !== true && v !== false], ['1', v === true], ['0', v === false]].map(([val, on]) => `<td><input type="radio" name="m-${id}" value="${val}" ${on ? 'checked' : ''}></td>`).join('')}</tr>`; }).join('')}</tbody></table>`;
    };
    mods(); $('#u-r', body).onchange = mods;
    $('#fu', body).addEventListener('submit', async e => {
      e.preventDefault();
      const email = $('#u-e', body).value.trim().toLowerCase();
      if (nuevo && (!isEmail(email) || !email.endsWith(DOMAIN))) return toast('Usa un correo ' + DOMAIN + '.', true);
      if (nuevo && S.perfiles.some(x => x.email === email)) return toast('Ese correo ya tiene acceso.', true);
      const areas = [...$$('[data-a]:checked', body).map(i => i.dataset.a), ...$('#u-ao', body).value.toUpperCase().split(/[,\s]+/).filter(Boolean)];
      const modulos = {}; MODS.forEach(([id]) => { const r = body.querySelector(`input[name="m-${id}"]:checked`); if (r && r.value !== '') modulos[id] = r.value === '1'; });
      const rol = $('#u-r', body).value;
      if (['gerente', 'experto'].includes(rol) && !areas.length) return toast('Asigna al menos un área al Gerente o Experto.', true);
      try { await store.savePerfil({ email, nombre: $('#u-n', body).value.trim(), rol, areas: [...new Set(areas)], modulos: rol === 'admin' ? {} : modulos }, nuevo); toast(nuevo ? 'Usuario agregado. Genera su código de activación.' : 'Usuario actualizado.'); closeDrawer(); rerender(); }
      catch (x) { toast(/check|constraint/i.test(x.message) ? 'La base aún no acepta ese perfil: ejecuta supabase/portal.sql.' : 'No se pudo guardar: ' + x.message, true); }
    });
    const cod = $('#u-cod', body); if (cod) cod.onclick = async () => { try { const c = await store.nuevoCodigo(u.email); const m = $('#u-msg', body); m.hidden = false; m.className = 'msg ok'; m.innerHTML = `Código de activación: <b style="font-size:1.25rem;letter-spacing:.1em">${esc(c)}</b><br>Vale 7 días. Compártelo con ${esc(u.nombre || u.email)}: entra al portal, elige “Tengo un código” y crea su contraseña.`; } catch (x) { toast(x.message, true); } };
    const del = $('#u-del', body); if (del) del.onclick = async () => { if (!del.classList.contains('armed')) { del.classList.add('armed'); del.textContent = 'Pulsa otra vez para quitar el acceso'; return; } try { await store.delPerfil(u.email); toast('Acceso retirado.'); closeDrawer(); rerender(); } catch (x) { toast(x.message, true); } };
  });
}
