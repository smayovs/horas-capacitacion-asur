// Utilidades compartidas del portal
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const col = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
export const fN = n => (+n || 0).toLocaleString('es-MX');
export const fH = n => (+n || 0).toLocaleString('es-MX', { maximumFractionDigits: 1 });
// mismo formato que Horas: un decimal cuando hace falta (23,5 %)
export const fP = p => ((p || 0) * 100).toLocaleString('es-MX', { maximumFractionDigits: 1 }) + '%';
export const pl = (n, a, b) => `${fN(n)} ${n === 1 ? a : b}`;
export const fDate = iso => { if (!iso) return ''; const [d] = String(iso).split('T'); const [y, m, dd] = d.split('-'); return dd ? `${dd}/${m}/${y}` : iso; };
export const hoy = () => new Date().toISOString().slice(0, 10);
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
// sin acentos, minúsculas, espacios simples: para comparar nombres
export const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ@.\- ]+/g, ' ').replace(/\s+/g, ' ').trim();
export const isEmail = e => /^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/i.test(String(e || '').trim());
export const cleanNombre = s => String(s || '').replace(/\s+-\s+ASUR\s*$/i, '').replace(/\s+/g, ' ').trim();

// código de curso: "CUN-OPS-1.1/0 Nombre" → {codigo:'CUN-OPS-1.1', rev:'0', nombre:'Nombre'}
export function splitCodigo(s) {
  s = String(s || '').trim();
  let m = /^([A-Z]{3,4}-[A-Z]{2,4}-(?:\d+(?:\.\d+)*|X+))(?:\/(\d+))?(?:\s+|$)(.*)$/i.exec(s);
  if (m) return { codigo: m[1].toUpperCase(), rev: m[2] || '', nombre: m[3].replace(/\.$/, '').trim() };
  // tolera espacios sueltos: "CUN- OPS 8.1/0 Nombre" → CUN-OPS-8.1
  m = /^([A-Z]{3,4})\s*-\s*([A-Z]{2,4})[\s-]+(\d+(?:\.\d+)*|X+)(?:\/(\d+))?(?:\s+|$)(.*)$/i.exec(s);
  if (m) return { codigo: `${m[1]}-${m[2]}-${m[3]}`.toUpperCase(), rev: m[4] || '', nombre: m[5].replace(/\.$/, '').trim() };
  return { codigo: '', rev: '', nombre: s };
}
export const areaDeCodigo = c => { const m = /^[A-Z]{3,4}-([A-Z]{2,4})-/.exec(c || ''); return m ? m[1] : ''; };
// áreas por código de curso; la Configuración puede renombrarlas o agregar otras (setAreas)
export const AREAS_DEF = { OPS: 'Operaciones Lado Aire', OLT: 'Operaciones Lado Tierra', SEC: 'Seguridad', SEI: 'CREI', MTO: 'Mantenimiento', SMS: 'SMS', HBS: 'HBS', CAL: 'Calidad', RH: 'Recursos Humanos', RRHH: 'Recursos Humanos', FBO: 'FBO', GEN: 'Grupo ASUR' };
export const AREAS = { ...AREAS_DEF };
export function setAreas(list) { Object.keys(AREAS).forEach(k => delete AREAS[k]); Object.assign(AREAS, AREAS_DEF); (list || []).forEach(a => { if (a.codigo) AREAS[a.codigo] = a.nombre || a.codigo; }); }
export const areaNombre = a => AREAS[a] || a || 'Sin área';

// ---------- CSV ----------
export function parseCSV(t) {
  if (t.charCodeAt(0) === 0xFEFF) t = t.slice(1);
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); f = ''; rows.push(row); row = []; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const csvCell = v => { v = v == null ? '' : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
export const toCSV = rows => rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
// lee texto detectando si viene en UTF-8 o en Windows-1252 (Excel en español)
export async function readText(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { return new TextDecoder('windows-1252').decode(buf); }
}

// ---------- descargas ----------
export function download(name, data, type = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
// carga una librería externa una sola vez, con su huella de integridad
const cargados = new Map();
export function cargarScript(src, integrity) {
  if (!cargados.has(src)) cargados.set(src, new Promise((ok, mal) => {
    const s = document.createElement('script'); s.src = src; s.integrity = integrity; s.crossOrigin = 'anonymous';
    s.onload = ok; s.onerror = () => { cargados.delete(src); mal(new Error('No se pudo cargar ' + src.split('/').pop())); }; document.head.appendChild(s);
  }));
  return cargados.get(src);
}
// ExcelJS: Excel con formato (colores, bordes, celdas combinadas)
export const cargarExcelJS = () => cargarScript('https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js', 'sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz');
export function xlsxDownload(name, sheets) { // sheets: {Nombre: [[...],[...]]}
  if (!window.XLSX) return toast('No se cargó el componente de Excel.', true);
  const wb = XLSX.utils.book_new();
  for (const [n, aoa] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), n.slice(0, 31));
  XLSX.writeFile(wb, name);
}

// ---------- avisos ----------
// accion opcional: { label: 'Deshacer', fn } muestra un botón dentro del aviso (y lo deja más tiempo)
// confirmación en línea para acciones destructivas: el primer clic arma el botón, el segundo confirma; se desarma a los 5 s
export function armar(btn, texto) {
  if (btn.classList.contains('armed')) { clearTimeout(btn._armT); return true; }
  const orig = btn.textContent; btn.classList.add('armed'); btn.textContent = texto;
  btn._armT = setTimeout(() => { btn.classList.remove('armed'); btn.textContent = orig; }, 5000);
  return false;
}
// confirmación en línea para escrituras externas: aparece junto al botón, con la lista y un verbo concreto; Esc cancela
export function confirmar(texto, verbo = 'Continuar', anchor = document.activeElement) {
  return new Promise(res => {
    document.querySelectorAll('.confirma').forEach(x => x.remove());
    const box = document.createElement('div'); box.className = 'msg warn confirma'; box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-label', verbo);
    box.innerHTML = `<p>${esc(texto).replace(/\n/g, '<br>')}</p><div class="actions"><button type="button" class="btn" data-si>${esc(verbo)}</button><button type="button" class="btn ghost" data-no>Cancelar</button></div>`;
    const dr = document.querySelector('#drawer.on #dr-body'), ref = anchor && anchor !== document.body && anchor.closest?.('.actions, .bulk, .sel-bar, form, .drop');
    if (ref && (!dr || dr.contains(ref))) ref.after(box); else if (dr) dr.prepend(box); else (document.querySelector('#view') || document.body).prepend(box);
    const fin = v => { box.remove(); if (anchor?.isConnected) anchor.focus?.(); res(v); };
    box.querySelector('[data-si]').onclick = () => fin(true); box.querySelector('[data-no]').onclick = () => fin(false);
    box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); fin(false); } });
    box.querySelector('[data-si]').focus(); box.scrollIntoView({ block: 'nearest' });
  });
}
// la rueda del ratón no cambia campos numéricos (horas) sin querer (F9)
document.addEventListener('wheel', e => { if (e.target.matches?.('input[type=number]') && e.target === document.activeElement) e.target.blur(); }, { passive: true });
export function toast(t, bad, accion) {
  const el = $('#toast'); el.textContent = t; el.className = 'toast show' + (bad ? ' bad' : '') + (accion ? ' act' : '');
  el.setAttribute('role', bad ? 'alert' : 'status');
  if (bad && /^No se pudo/.test(t) && !/inténtalo|vuelve a/i.test(t)) el.textContent = t.replace(/\.?$/, '. Revisa la conexión e inténtalo de nuevo.');
  if (bad && !accion) accion = { label: 'Cerrar', fn: () => { } };
  if (accion) { const b = document.createElement('button'); b.type = 'button'; b.textContent = accion.label; b.onclick = () => { el.className = 'toast'; accion.fn(); }; el.append(' ', b); }
  clearTimeout(toast.t); if (!bad) toast.t = setTimeout(() => el.className = 'toast', accion ? 8000 : 4500); // los errores esperan a que los cierres
}

// ---------- panel lateral ----------
let drFrom = null, drGuard = null, drClose = null;
const FONDO = () => ['main', '.side', '.top', '.foot', '.demo-bar'].map(q => document.querySelector(q)).filter(Boolean);
// opt.guard(): false impide cerrar (p. ej. cambios sin guardar); opt.onClose(): al cerrar
export function openDrawer(title, sub, html, onReady, opt = {}) {
  if (!$('#drawer').classList.contains('on')) drFrom = document.activeElement;
  drGuard = opt.guard || null; drClose = opt.onClose || null;
  $('#dr-title').textContent = title; $('#dr-sub').innerHTML = sub || '';
  const b0 = $('#dr-body'), b = b0.cloneNode(false); b0.replaceWith(b); // cuerpo limpio, sin escuchas de la vez anterior
  b.innerHTML = html;
  $('#scrim').classList.add('on'); $('#drawer').classList.add('on'); $('#drawer').inert = false; $('#drawer').setAttribute('aria-hidden', 'false'); $('#drawer').setAttribute('aria-modal', 'true');
  FONDO().forEach(e => e.inert = true);
  $('#dr-title').focus();
  if (onReady) onReady(b);
}
export function closeDrawer(forzar = false) {
  if (!$('#drawer').classList.contains('on')) return true;
  if (!forzar && drGuard && !drGuard()) return false;
  $('#scrim').classList.remove('on'); $('#drawer').classList.remove('on'); $('#drawer').inert = true; $('#drawer').setAttribute('aria-hidden', 'true');
  FONDO().forEach(e => e.inert = false);
  const cb = drClose; drGuard = drClose = null; if (cb) cb();
  if (drFrom && drFrom.isConnected) drFrom.focus();
  return true;
}

// ---------- tabla ordenable ----------
// cols: [{k, l, num, html:(row)=>string, v:(row)=>valor para ordenar}]
export function table(el, rows, cols, opt = {}) {
  const iFirst = Math.max(0, cols.findIndex(x => x.k !== 'sel'));
  const st = el._sort || (el._sort = { k: opt.sort || cols[iFirst].k, d: opt.dir || 'asc' });
  const c = cols.find(x => x.k === st.k) || cols[0];
  const val = r => c.v ? c.v(r) : r[c.k];
  const sorted = [...rows].sort((a, b) => { const x = val(a), y = val(b); const r = typeof x === 'number' && typeof y === 'number' ? x - y : col.compare(String(x ?? ''), String(y ?? '')); return st.d === 'asc' ? r : -r; });
  const lim = el._lim || (el._lim = 150);
  const vis = sorted.slice(0, lim);
  el.innerHTML = rows.length ? `<div class="tw"><table><thead><tr>${cols.map(x => x.k === 'sel' ? '<th class="selc"><span class="vh">Seleccionar</span></th>' : `<th class="${x.num ? 'num' : ''}" aria-sort="${x.k === st.k ? (st.d === 'asc' ? 'ascending' : 'descending') : 'none'}"><button class="sort" data-k="${x.k}">${esc(x.l)}${x.k === st.k ? `<span class="arr">${st.d === 'asc' ? '↑' : '↓'}</span>` : ''}</button></th>`).join('')}</tr></thead>
    <tbody>${vis.map((r, i) => `<tr ${opt.rowAttr ? opt.rowAttr(r, i) : ''}>${cols.map((x, j) => `<td class="${j === iFirst ? 'first ' : ''}${x.k === 'sel' ? 'selc ' : ''}${x.num ? 'num' : ''} ${x.cls || ''}" data-l="${esc(x.l)}">${x.html ? x.html(r) : esc(r[x.k] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${sorted.length > lim ? `<p class="more"><button class="btn secondary s" data-more>Mostrar ${fN(Math.min(300, sorted.length - lim))} más de ${fN(sorted.length - lim)}</button></p>` : ''}`
    : `<p class="empty">${opt.empty || 'Sin registros.'}</p>`;
  el.onclick = e => {
    const s = e.target.closest('.sort'); if (s) { st.d = st.k === s.dataset.k && st.d === 'asc' ? 'desc' : 'asc'; st.k = s.dataset.k; table(el, rows, cols, opt); return; }
    if (e.target.closest('[data-more]')) { el._lim += 300; table(el, rows, cols, opt); return; }
    if (opt.onClick) opt.onClick(e);
  };
}

// lee un archivo arrastrado o elegido
export function dropZone(el, accept, onFiles) {
  const inp = el.querySelector('input[type=file]');
  el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('over'); });
  el.addEventListener('dragleave', () => el.classList.remove('over'));
  el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('over'); onFiles([...e.dataTransfer.files]); });
  inp.addEventListener('change', () => { onFiles([...inp.files]); inp.value = ''; });
}
export const dropHTML = (titulo, detalle, accept, multiple) => `<label class="drop"><svg class="drop-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg><strong>${esc(titulo)}</strong><span>${esc(detalle)}</span><span class="drop-btn" aria-hidden="true">${multiple ? 'Elegir archivos' : 'Elegir archivo'}</span><input type="file" accept="${accept}" ${multiple ? 'multiple' : ''} class="vh"></label>`;

export const badge = (t, tone) => `<span class="badge ${tone || ''}">${esc(t)}</span>`;
export const opts = (list, sel) => list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(sel ?? '') ? 'selected' : ''}>${esc(l)}</option>`; }).join('');

// ---------- globo de ayuda para gráficas (hover y foco) ----------
// cualquier elemento con data-tip="texto" (admite <b>, saltos con \n) muestra el globo
let tipEl = null;
function tipShow(t, x, y) {
  if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'gtip'; tipEl.setAttribute('role', 'tooltip'); document.body.appendChild(tipEl); }
  tipEl.innerHTML = t.split('\n').map(l => `<span>${l}</span>`).join(''); tipEl.hidden = false;
  const r = tipEl.getBoundingClientRect(), W = innerWidth;
  tipEl.style.left = Math.max(8, Math.min(W - r.width - 8, x - r.width / 2)) + 'px';
  tipEl.style.top = (y - r.height - 12 < 8 ? y + 18 : y - r.height - 12) + 'px';
}
const tipHide = () => { if (tipEl) tipEl.hidden = true; };
document.addEventListener('pointermove', e => { const t = e.target.closest?.('[data-tip]'); t ? tipShow(t.dataset.tip, e.clientX, e.clientY) : tipHide(); });
document.addEventListener('focusin', e => { const t = e.target.closest?.('[data-tip]'); if (t) { const r = t.getBoundingClientRect(); tipShow(t.dataset.tip, r.left + r.width / 2, r.top); } });
document.addEventListener('focusout', tipHide);
document.addEventListener('scroll', tipHide, true);
// imagen → data URL (para logos)
export const fileToDataURL = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
