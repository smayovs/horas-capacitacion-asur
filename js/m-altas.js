// Altas Coursebox: junta plantillas de empresas, valida y genera el CSV de importación (uno por grupo)
import { guiaHTML } from './guias.js';
import { $, $$, esc, fN, pl, fDate, toast, opts, badge, norm, col, isEmail, toCSV, download, uid, hoy, dropHTML, dropZone, cleanNombre } from './util.js';
import { S, store, esAdmin, personaDesdeFila, nombreCompleto, general } from './datos.js';
import { rerender } from './m-inicio.js';

const CB_HEAD = ['Firstname', 'Lastname', 'Email', 'Headline', 'Password (optional)', 'Confirm (optional)', 'Send (optional)', 'acceptedTerms (optional)'];
const LS_OPC = 'gc-altas-opciones', LS_PW = 'gc-altas-pw';
let lote = null; // {id, filas:[{nombre,apellidos,email,puesto,area,tia,empresa}], fuentes:[]}
const opc = () => ({ headline: 'puesto-empresa', pwModo: 'ninguna', confirm: 'yes', send: 'yes', terms: 'yes', porGrupo: true, bom: false, recordar: false, ...JSON.parse(localStorage.getItem(LS_OPC) || '{}') });
let O = null, PW = '';

// ---------- catálogo de empresas → grupo de Coursebox ----------
let EMP_DEF = null;
async function empresas() {
  if (S.config.empresas?.length) return S.config.empresas;
  if (!EMP_DEF) EMP_DEF = await fetch('plantillas/empresas.json').then(r => r.json()).catch(() => []);
  return EMP_DEF;
}
// coincide con el nombre completo o con una de sus variantes ("Volaris / Volaris Costa Rica", "AFAC – Agencia…")
const grupoDe = (emp, cat) => { const n = norm(emp); if (!n) return ''; const parts = x => String(x.empresa).split(/\s*[\/–]\s*|\s+-\s+/).map(norm);
  const hit = cat.find(x => norm(x.empresa) === n) || cat.find(x => parts(x).includes(n)) || cat.find(x => norm(x.empresa).startsWith(n + ' ')); return hit ? hit.grupo : ''; };
const GRUPO_ASUR = () => general().grupoASUR; // se ajusta en Configuración → General

// ---------- reglas de la contraseña (instructivo de Creación de Cuenta) ----------
export const REGLAS_PW = [['12 caracteres o más', p => p.length >= 12], ['Una mayúscula', p => /[A-ZÑ]/.test(p)], ['Una minúscula', p => /[a-zñ]/.test(p)], ['Un número', p => /\d/.test(p)], ['Un carácter especial (! # $ % &)', p => /[^A-Za-z0-9ÑñÁÉÍÓÚáéíóú\s]/.test(p)], ['Sin espacios ni comas', p => p.length > 0 && !/[\s,;"]/.test(p)]];
export const pwValida = p => REGLAS_PW.every(([, f]) => f(p));
export function generarPw() {
  const U = 'ABCDEFGHJKLMNPQRSTUVWXYZ', L = 'abcdefghijkmnpqrstuvwxyz', D = '23456789', X = '!#$%&', all = U + L + D + X;
  const r = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }, pick = s => s[r(s.length)];
  const c = [pick(U), pick(L), pick(D), pick(X), ...Array.from({ length: 10 }, () => pick(all))];
  for (let i = c.length - 1; i > 0; i--) { const j = r(i + 1);[c[i], c[j]] = [c[j], c[i]]; }
  return c.join('');
}

export default async function altas(el) {
  O = O || opc(); localStorage.removeItem(LS_PW); PW = PW || (O.recordar ? sessionStorage.getItem(LS_PW) || '' : ''); // solo mientras esté abierta esta pestaña (antes se guardaba en texto plano sin caducar)
  const cat = await empresas();
  const lotes = [...S.altas].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  el.innerHTML = `<div class="page-title"><div><h2>Altas en Coursebox</h2><p class="lead">${esAdmin() ? 'Junta las plantillas que envían las empresas o captura altas individuales, revisa la validación y descarga el CSV con el formato exacto de importación de Coursebox, un archivo por grupo.' : 'Prepara la lista de personas a dar de alta y envíala como solicitud al equipo de administración del portal.'}</p></div>
    <div class="actions" style="margin:0"><a class="btn secondary" href="plantillas/Plantilla_Alta_Capacitacion_ASUR.xlsx" download>Plantilla para empresas</a></div></div>
    <div class="grid2" style="margin-top:20px">
      <section class="panel-s"><h2>1. Agregar personas</h2>
        <div class="stack-v" style="margin-top:12px">
          ${dropHTML('Plantillas de empresas (.xlsx)', 'Plantilla_Alta_Capacitacion_ASUR llenas; puedes soltar varias a la vez.', '.xlsx', true)}${guiaHTML('altas')}
          <details class="box"><summary>Pegar desde Excel</summary>
            <p class="hint">Columnas en este orden: Nombre(s) · Apellido(s) · Correo · Puesto · Área (opcional) · Empresa (opcional).</p>
            <label class="fld"><span class="label">Empresa para las filas sin empresa</span><input id="pe-emp" list="dl-emp" placeholder="p. ej. Aeropuerto de Cancún (ASUR)"></label>
            <label class="fld"><span class="label">Filas copiadas de Excel</span><textarea id="pe-txt" class="mono" style="min-height:120px" placeholder="Pega aquí las filas"></textarea></label>
            <div class="actions"><button class="btn secondary s" id="pe-add">Agregar filas</button></div></details>
          <details class="box"><summary>Alta individual</summary>
            <form id="ind" class="form-grid" style="margin-top:12px">
              <label class="fld"><span class="label">Nombre(s) *</span><input name="nombre" required></label>
              <label class="fld"><span class="label">Apellido(s) *</span><input name="apellidos" required></label>
              <label class="fld full"><span class="label">Correo *</span><input name="email" type="email" required></label>
              <label class="fld"><span class="label">Puesto *</span><input name="puesto" list="dl-pue" required></label>
              <label class="fld"><span class="label">Empresa *</span><input name="empresa" list="dl-emp" required></label>
              <div class="actions full"><button class="btn secondary s" type="submit">Agregar</button></div></form></details>
          <datalist id="dl-emp">${cat.map(x => `<option value="${esc(x.empresa)}">`).join('')}<option value="Aeropuerto de Cancún (ASUR)"></datalist>
          <datalist id="dl-pue">${[...new Set((S.config.puestos || []).map(p => p.puesto))].map(p => `<option value="${esc(p)}">`).join('')}</datalist>
        </div></section>
      <section class="panel-s"><h2>2. Opciones del archivo</h2>
        <div class="form-grid" style="margin-top:12px">
          <label class="fld full"><span class="label">Contraseña</span><select id="o-pwm">${opts([['ninguna', 'Sin contraseña (cada quien entra con enlace o la crea)'], ['generica', 'Contraseña genérica para todos']], O.pwModo)}</select></label>
          <div class="full" id="pw-box" ${O.pwModo === 'generica' ? '' : 'hidden'}>
            <div class="pw-row"><label class="fld"><span class="label">Contraseña genérica</span><input id="o-pw" type="password" autocomplete="off" spellcheck="false" value="${esc(PW)}"></label><button class="btn ghost" type="button" id="o-ver" aria-pressed="false">Mostrar</button><button class="btn secondary" type="button" id="o-gen">Generar</button></div>
            <ul class="pw-rules" id="pw-rules"></ul>
            <label class="check"><input type="checkbox" id="o-rec" ${O.recordar ? 'checked' : ''}> Recordarla mientras esta pestaña esté abierta (no se guarda en el portal)</label>
            <p class="hint">Se escribe en la columna “Password (optional)”. Pide en el correo de bienvenida que la cambien al primer ingreso.</p>
          </div>
          <label class="check full"><input type="checkbox" id="o-grupo" ${O.porGrupo ? 'checked' : ''}> Un archivo por grupo de Coursebox</label>
        </div>
        <details class="box" style="margin-top:16px"><summary>Opciones avanzadas del archivo</summary>
        <p class="hint">Valores de las columnas técnicas del CSV de Coursebox. Los predeterminados funcionan; cámbialos solo si Coursebox lo pide.</p>
        <div class="form-grid" style="margin-top:12px">
          <label class="fld"><span class="label">Confirmar la cuenta (Confirm)</span><select id="o-conf">${opts([['yes', 'Sí (como hasta ahora)'], ['pw', 'Repetir la contraseña'], ['', 'Dejar vacía']], O.confirm)}</select></label>
          <label class="fld"><span class="label">Texto bajo el nombre (Headline)</span><select id="o-head">${opts([['puesto-empresa', 'Puesto | Empresa'], ['puesto', 'Solo el puesto'], ['', 'Dejar vacío']], O.headline)}</select></label>
          <label class="fld"><span class="label">Coursebox envía su correo de acceso (Send)</span><select id="o-send">${opts([['yes', 'Sí'], ['no', 'No'], ['', 'Dejar vacía']], O.send)}</select></label>
          <label class="fld"><span class="label">Términos aceptados (acceptedTerms)</span><select id="o-terms">${opts([['yes', 'Sí'], ['', 'Dejar vacía']], O.terms)}</select></label>
        </div>
        <p class="hint">Los CSV salen en UTF-8: así Coursebox respeta los acentos y la ñ (los archivos guardados desde Excel en otra codificación producen nombres como “Mart�nez”).</p>
        <details class="box"><summary>¿Qué hace la columna Confirm?</summary><p class="hint">No está documentada. Si con “Sí” la cuenta queda confirmada sin verificar el correo, déjalo así; si Coursebox la usa para confirmar la contraseña, elige “Repetir la contraseña”. Prueba primero con un CSV de una sola persona.</p></details></details>
      </section>
    </div>
    <section class="panel-s sec" id="lote"></section>
    <section class="panel-s sec"><h2>Lotes anteriores</h2>${lotes.length ? `<ul class="list-plain">${lotes.map(l => `<li><span><b>${esc(l.titulo || 'Lote')}</b> · ${fN((l.filas || []).length)} personas · ${fDate(l.fecha)}<br><small class="muted">${esc(l.creado_nombre || l._por || '')} · ${esc((l.fuentes || []).join(', '))}</small></span>
      <span class="actions" style="margin:0">${badge(l.estado, l.estado === 'Importado' ? 'ok' : l.estado === 'Solicitado' ? 'warn' : 'info')}<button class="btn secondary s" data-abrir="${esc(l.id)}">Abrir</button>${esAdmin() && l.estado !== 'Importado' ? `<button class="btn s" data-imp="${esc(l.id)}">Marcar importado</button>` : ''}</span></li>`).join('')}</ul>` : '<p class="hint">Aún no hay lotes.</p>'}</section>`;

  const reglas = () => { const p = $('#o-pw').value; $('#pw-rules').innerHTML = REGLAS_PW.map(([t, f]) => `<li class="${f(p) ? 'ok' : ''}">${t}</li>`).join(''); };
  const saveO = () => { localStorage.setItem(LS_OPC, JSON.stringify(O)); if (O.recordar && PW) sessionStorage.setItem(LS_PW, PW); else sessionStorage.removeItem(LS_PW); };
  reglas();
  $('#o-pwm').onchange = e => { O.pwModo = e.target.value; $('#pw-box').hidden = O.pwModo !== 'generica'; saveO(); drawLote(); };
  $('#o-pw').oninput = e => { PW = e.target.value; reglas(); saveO(); drawLote(); };
  $('#o-ver').onclick = e => { const i = $('#o-pw'), ver = i.type === 'password'; i.type = ver ? 'text' : 'password'; e.target.textContent = ver ? 'Ocultar' : 'Mostrar'; e.target.setAttribute('aria-pressed', ver); };
  $('#o-gen').onclick = () => { PW = generarPw(); $('#o-pw').value = PW; reglas(); saveO(); drawLote(); };
  $('#o-rec').onchange = e => { O.recordar = e.target.checked; saveO(); };
  [['o-conf', 'confirm'], ['o-head', 'headline'], ['o-send', 'send'], ['o-terms', 'terms']].forEach(([id, k]) => $('#' + id).onchange = e => { O[k] = e.target.value; saveO(); drawLote(); });
  $('#o-grupo').onchange = e => { O.porGrupo = e.target.checked; saveO(); drawLote(); };

  const add = (filas, fuente) => { lote = lote || { id: uid(), filas: [], fuentes: [] }; lote.filas.push(...filas); if (fuente && !lote.fuentes.includes(fuente)) lote.fuentes.push(fuente); drawLote(); toast(`${fN(filas.length)} filas agregadas.`); };
  dropZone(el.querySelector('.drop'), '.xlsx', async fs => { for (const f of fs) { try { const r = await leerPlantilla(f); add(r.filas, f.name); if (esAdmin() && r.catalogo.length > (S.config.empresas || []).length) await store.setConfig('empresas', r.catalogo); } catch (e) { toast(f.name + ': ' + e.message, true); } } });
  $('#pe-add').onclick = () => {
    const emp = $('#pe-emp').value.trim();
    const filas = $('#pe-txt').value.split(/\r?\n/).filter(l => l.trim()).map(l => l.split('\t').map(s => s.trim())).filter(c => !/^nombre/i.test(c[0]))
      .map(c => ({ nombre: c[0] || '', apellidos: c[1] || '', email: (c[2] || '').toLowerCase(), puesto: c[3] || '', area: c[4] || '', empresa: c[5] || emp }));
    if (!filas.length) return toast('No hay filas para agregar.', true);
    add(filas, 'Pegado'); $('#pe-txt').value = '';
  };
  $('#ind').addEventListener('submit', e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); d.email = d.email.trim().toLowerCase(); add([d], 'Individual'); e.target.reset(); });
  el.addEventListener('click', async e => {
    const a = e.target.closest('[data-abrir]'); if (a) { const l = S.altas.find(x => x.id === a.dataset.abrir); lote = JSON.parse(JSON.stringify(l)); drawLote(); $('#lote').scrollIntoView({ behavior: 'smooth' }); return; }
    const im = e.target.closest('[data-imp]'); if (im) await marcarImportado(S.altas.find(x => x.id === im.dataset.imp));
  });

  async function drawLote() {
    const box = $('#lote'); if (!lote || !lote.filas.length) { box.innerHTML = '<h2>3. Revisar y generar</h2><p class="hint">Agrega personas con alguna de las opciones de arriba.</p>'; return; }
    const v = validar(lote.filas, cat), err = v.filter(x => x.err.length).length, warn = v.filter(x => !x.err.length && x.warn.length).length;
    const grupos = [...new Set(v.filter(x => !x.err.length).map(x => x.grupo || 'Por definir'))].sort(col.compare);
    const pwMal = O.pwModo === 'generica' && !pwValida(PW);
    box.innerHTML = `<div class="page-title" style="padding:0"><div><h2>3. Revisar y generar</h2><p class="lead">${pl(v.length, 'fila', 'filas')} · <b>${fN(v.length - err)}</b> ${v.length - err === 1 ? 'lista' : 'listas'} · ${err ? `<span style="color:var(--bad-fg)">${pl(err, 'fila con error', 'filas con error')} (no se incluyen; corrígelas en la tabla)</span>` : 'sin errores'}${warn ? ` · ${fN(warn)} con aviso` : ''} · Grupos: ${grupos.map(esc).join(', ') || '—'}</p></div>
      <div class="actions" style="margin:0">${esAdmin() ? `<button class="btn" id="gen" ${pwMal || err === v.length ? 'disabled' : ''}>Descargar CSV${O.porGrupo && grupos.length > 1 ? ` (${grupos.length})` : ''}</button>` : `<button class="btn" id="sol">Enviar solicitud de alta</button>`}<button class="btn ghost" id="limpiar">Quitar todas las filas</button></div></div>
      ${pwMal ? '<p class="msg bad">La contraseña genérica no cumple los requisitos de Coursebox.</p>' : ''}
      <label class="fld" style="max-width:420px;margin-top:12px"><span class="label">Nombre del lote</span><input id="l-tit" value="${esc(lote.titulo || (lote.fuentes.join(', ').slice(0, 60) || 'Lote ' + hoy()))}"></label>
      <div class="tw alta-t" style="margin-top:12px"><table><thead><tr><th>#</th><th>Validación</th><th>Nombre(s)</th><th>Apellido(s)</th><th>Correo</th><th>Puesto</th><th>Empresa</th><th>Grupo</th><th><span class="vh">Quitar</span></th></tr></thead><tbody>
      ${v.map((x, i) => `<tr class="${x.err.length ? 'err-row' : x.warn.length ? 'warn-row' : ''}"><td>${i + 1}</td><td id="val-${i}" class="val ${x.err.length ? 'bad' : x.warn.length ? 'warn' : 'ok'}">${x.err.length ? x.err.map(esc).join('<br>') : x.warn.length ? x.warn.map(esc).join('<br>') : 'Lista'}</td>${['nombre', 'apellidos', 'email', 'puesto', 'empresa'].map(k => `<td><input data-i="${i}" data-k="${k}" value="${esc(x.f[k])}" ${k === 'empresa' ? 'list="dl-emp"' : k === 'puesto' ? 'list="dl-pue"' : ''} aria-label="${{ nombre: 'Nombre(s)', apellidos: 'Apellido(s)', email: 'Correo', puesto: 'Puesto', empresa: 'Empresa' }[k]} de la fila ${i + 1}" ${x.err.length || x.warn.length ? `aria-describedby="val-${i}"` : ''} ${x.err.length ? 'aria-invalid="true"' : ''} style="min-width:${k === 'email' ? 220 : 130}px"></td>`).join('')}
        <td>${esc(x.grupo || 'Por definir')}</td><td><button class="btn ghost s" data-rm="${i}" aria-label="Quitar la fila ${i + 1}">✕</button></td></tr>`).join('')}
      </tbody></table></div>`;
    box.oninput = e => { const i = e.target.dataset.i; if (i == null) { if (e.target.id === 'l-tit') lote.titulo = e.target.value; return; } lote.filas[+i][e.target.dataset.k] = e.target.value; clearTimeout(drawLote.t); drawLote.t = setTimeout(() => { const f = document.activeElement; const sel = f?.dataset?.i != null ? `[data-i="${f.dataset.i}"][data-k="${f.dataset.k}"]` : null; drawLote().then(() => { if (sel) { const n = $(sel); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } } }); }, 700); };
    box.onclick = async e => {
      const rm = e.target.closest('[data-rm]'); if (rm) { const i = +rm.dataset.rm, [f] = lote.filas.splice(i, 1); drawLote(); toast('Fila quitada.', false, { label: 'Deshacer', fn: () => { lote.filas.splice(i, 0, f); drawLote(); } }); return; }
      if (e.target.closest('#limpiar')) { const antes = lote; lote = null; drawLote(); toast(`Filas quitadas (${pl(antes.filas.length, 'fila', 'filas')}).`, false, { label: 'Deshacer', fn: () => { lote = antes; drawLote(); } }); return; }
      if (e.target.closest('#gen')) await generar(v.filter(x => !x.err.length));
      if (e.target.closest('#sol')) await guardarLote('Solicitado', v.filter(x => !x.err.length));
    };
  }
  await drawLote();
}

// ---------- lectura de la plantilla de empresas ----------
async function leerPlantilla(file) {
  const wb = XLSX.read(await file.arrayBuffer());
  const ws = wb.Sheets['Registro'] || wb.Sheets[wb.SheetNames.find(n => /registro/i.test(n)) || wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  let empresa = ''; const hi = aoa.findIndex(r => r.some(v => /^Correo electr/i.test(String(v))));
  aoa.forEach(r => { const j = r.findIndex(v => /^Empresa\s*\*?$/i.test(String(v).trim())); if (j >= 0 && !empresa) empresa = String(r.slice(j + 1).find(v => String(v).trim()) || '').trim(); });
  if (hi < 0) throw new Error('No parece la plantilla de alta (no encontré la columna “Correo electrónico”).');
  const h = aoa[hi].map(v => String(v).trim().toLowerCase()), ix = p => h.findIndex(x => x.startsWith(p));
  const iN = ix('nombre'), iA = ix('apellido'), iE = ix('correo'), iP = ix('puesto'), iAr = ix('área') >= 0 ? ix('área') : ix('area'), iT = ix('no. de tia');
  const filas = aoa.slice(hi + 1).filter(r => [iN, iA, iE].some(j => String(r[j] || '').trim()))
    .map(r => ({ nombre: String(r[iN] || '').trim(), apellidos: String(r[iA] || '').trim(), email: String(r[iE] || '').trim().toLowerCase(), puesto: String(r[iP] || '').trim(), area: iAr >= 0 ? String(r[iAr] || '').trim() : '', tia: iT >= 0 ? String(r[iT] || '').trim() : '', empresa }));
  const cs = wb.Sheets['Catálogo'] || wb.Sheets['Catalogo'];
  const catalogo = cs ? XLSX.utils.sheet_to_json(cs, { header: 1, defval: '' }).slice(1).filter(r => r[0]).map(r => ({ empresa: String(r[0]).trim(), grupo: String(r[1]).trim() })) : [];
  if (!filas.length) throw new Error('La plantilla no trae personas.');
  return { filas, empresa, catalogo };
}

// ---------- validación ----------
function validar(filas, cat) {
  const cuenta = new Map(); filas.forEach(f => { const e = (f.email || '').trim().toLowerCase(); cuenta.set(e, (cuenta.get(e) || 0) + 1); });
  const existentes = new Map(S.personas.map(p => [p.email, p]));
  const nombres = new Map(S.personas.map(p => [norm(p.nombre + ' ' + p.apellidos), p]));
  return filas.map(f => {
    const err = [], warn = [], e = (f.email || '').trim().toLowerCase();
    if (!String(f.nombre || '').trim()) err.push('Falta nombre');
    if (!String(f.apellidos || '').trim()) err.push('Faltan apellidos');
    if (!e) err.push('Falta correo'); else if (!isEmail(e)) err.push('Correo inválido');
    if (!String(f.puesto || '').trim()) err.push('Falta puesto');
    if (e && cuenta.get(e) > 1) err.push('Correo repetido en el lote');
    if (existentes.has(e)) warn.push('Ya tiene cuenta en Coursebox');
    else { const o = nombres.get(norm(f.nombre + ' ' + f.apellidos)); if (o) warn.push('Mismo nombre que ' + o.email); }
    const asur = /@asur\.com\.mx$/.test(e) || /asur|aeropuerto de canc/i.test(f.empresa || '');
    const grupo = asur && !f.empresa ? GRUPO_ASUR() : grupoDe(f.empresa, cat) || (asur ? GRUPO_ASUR() : '');
    if (!f.empresa && !asur) warn.push('Sin empresa');
    else if (!grupo) warn.push('Empresa fuera del catálogo: grupo por definir');
    return { f: { ...f, email: e, nombre: cleanNombre(f.nombre), apellidos: cleanNombre(f.apellidos) }, err, warn, grupo };
  });
}

// ---------- CSV ----------
function filaCSV(x) {
  const f = x.f, pw = O.pwModo === 'generica' ? PW : '';
  const head = O.headline === 'puesto-empresa' ? [f.puesto, f.empresa].filter(Boolean).join(' | ') : O.headline === 'puesto' ? f.puesto : '';
  return [f.nombre, f.apellidos, f.email, head, pw, O.confirm === 'pw' ? pw : O.confirm, O.send, O.terms];
}
async function generar(listas) {
  if (O.pwModo === 'generica' && !pwValida(PW)) return toast('La contraseña no cumple los requisitos.', true);
  const porG = O.porGrupo ? listas.reduce((a, x) => { const g = x.grupo || 'Por definir'; (a[g] = a[g] || []).push(x); return a; }, {}) : { Todos: listas };
  const fecha = hoy();
  Object.entries(porG).forEach(([g, xs], k) => setTimeout(() => download(`Coursebox_alta_${g.replace(/[^\wÁÉÍÓÚáéíóúÑñ]+/g, '_')}_${fecha}.csv`, (O.bom ? '﻿' : '') + toCSV([CB_HEAD, ...xs.map(filaCSV)]), 'text/csv;charset=utf-8'), k * 400));
  await guardarLote('Generado', listas);
  toast(`CSV generado: ${fN(listas.length)} personas en ${Object.keys(porG).length} archivo(s). Cuando lo importes en Coursebox, marca el lote como importado.`);
}
async function guardarLote(estado, listas) {
  lote.titulo = $('#l-tit')?.value || lote.titulo;
  const l = { id: lote.id, titulo: lote.titulo, fecha: lote.fecha || new Date().toISOString(), estado, fuentes: lote.fuentes, creado_nombre: lote.creado_nombre || S.me.nombre || S.me.email,
    // sin contraseñas: solo datos de las personas
    filas: listas.map(x => ({ ...x.f, grupo: x.grupo })), opciones: { headline: O.headline, conContrasena: O.pwModo === 'generica', confirm: O.confirm === 'pw' ? 'contraseña' : O.confirm, send: O.send } };
  try { await store.save('gc_altas', l); const i = S.altas.findIndex(x => x.id === l.id); i >= 0 ? S.altas[i] = l : S.altas.push(l); if (estado === 'Solicitado') { toast('Solicitud enviada al equipo de administración del portal.'); lote = null; } rerender(); }
  catch (e) { toast('No se pudo guardar el lote: ' + e.message, true); }
}
async function marcarImportado(l) {
  if (!l) return;
  const prev = new Map(S.personas.map(p => [p.id, p]));
  const ps = l.filas.map(f => ({ ...(prev.get(f.email) || {}), ...personaDesdeFila({ ...f, origen: 'Alta portal', alta: hoy() }), enCoursebox: true }));
  try { await store.saveMany('gc_personas', ps); l.estado = 'Importado'; l.importado = hoy(); await store.save('gc_altas', l); S.personas = await store.list('gc_personas'); toast(`${fN(ps.length)} personas agregadas a Personas con su empresa y puesto.`); rerender(); }
  catch (e) { toast('No se pudo actualizar: ' + e.message, true); }
}
