// Correos: arma correos con el diseño de difusión para copiarlos a Outlook o descargarlos como .eml (destinatarios en CCO)
import { $, $$, esc, fN, fP, fDate, toast, opts, badge, norm, col, download, isEmail, hoy } from './util.js';
import { S, store, esAdmin, enAlcance, IX, estadoFila, resumenCurso, nombreCompleto, ROLES, general, gruposTodos, planeado } from './datos.js';
import { destinatarios } from './m-cursos.js';

// diseño (Configuración → Correos puede cambiar logos, colores y pie)
export const CORREO_DEF = { navy: '#0C2A5B', teal: '#31A3A9', tealL: '#66CDD3', bg: '#E8F7F8', pie: '',
  logos: [{ src: 'plantillas/logos/gola.png', alt: 'GOLA', alto: 28 }, { src: 'plantillas/logos/cancun-asur.png', alt: 'Cancún · ASUR', alto: 40 }] };
let C = {}, URL_CB = '';
// contraste WCAG: el acento se oscurece lo necesario para leerse (4.5:1) como texto o como fondo del botón
const lum = h => { const n = parseInt(String(h).replace('#', '').replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3'), 16); return [16, 8, 0].map(k => (n >> k & 255) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0); };
export const contraste = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export function legible(color, fondo = '#ffffff', min = 4.5) {
  if (!/^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(color || '')) return color;
  let n = parseInt(color.replace('#', '').replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3'), 16), rgb = [n >> 16 & 255, n >> 8 & 255, n & 255], hex = '#' + color.replace('#', '');
  for (let i = 0; i < 40 && contraste(hex, fondo) < min; i++) { rgb = rgb.map(v => Math.round(v * 0.94)); hex = '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join(''); }
  return hex;
}
const disenio = () => { C = { ink: '#1f2a37', muted: '#5b6778', ...CORREO_DEF, ...(S.config.correo || {}) }; C.tealT = legible(C.teal, C.bg); URL_CB = general().urlCoursebox; };
// src de cada logo según el destino: vista previa, copiar a Outlook (URL pública o data:) o .eml (cid:)
let logoModo = 'prev';
const dataCache = new Map();
async function aData(src) {
  if (src.startsWith('data:')) return src; if (dataCache.has(src)) return dataCache.get(src);
  const b = await (await fetch(src)).blob(); const d = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); dataCache.set(src, d); return d;
}
function logoSrc(l, i) {
  if (logoModo === 'eml') return 'cid:logo' + i + '@portal';
  if (logoModo === 'copy') return l.src.startsWith('data:') ? l.src : location.protocol === 'https:' ? new URL(l.src, location.href).href : (dataCache.get(l.src) || l.src);
  return l.src;
}
export const CONTACTOS_DEF = []; // se configuran en Configuración → Correos (se guardan en Supabase)

// tipo: [título, descripción, fuente de destinatarios por defecto, bloques]
export const TIPOS = {
  lanzamiento: ['Lanzamiento de cursos', 'Anuncia cursos nuevos disponibles en la plataforma.', 'puestos', { cursos: 1, pasos: 1, boton: 1, contactos: 1 }],
  invitacion: ['Invitación a cursos pendientes', 'A quienes les corresponde un curso por su puesto y no están inscritos.', 'puestos', { cursos: 1, pasos: 1, boton: 1, contactos: 1 }],
  bienvenida: ['Bienvenida y acceso', 'Tras el alta en Coursebox: cómo entrar por primera vez.', 'alta', { pasos: 1, boton: 1, contactos: 1 }],
  recordatorio: ['Recordatorio de curso pendiente', 'A inscritos que no han iniciado o no han terminado.', 'estado', { cursos: 1, boton: 1, contactos: 1 }],
  periodico: ['Recapacitación periódica', 'A quienes terminaron un curso que vence y debe repetirse.', 'vence', { cursos: 1, boton: 1, contactos: 1 }],
  felicitacion: ['Felicitación por concluir', 'Reconoce a quienes terminaron un curso.', 'terminaron', { cursos: 1, contactos: 0 }],
  resumen: ['Resumen de avance para gerentes', 'Tabla de inscritos y terminados por curso de un área.', 'manual', { tabla: 1 }],
  solicitud: ['Solicitud de alta a empresas', 'Pide a las empresas su plantilla de personal; adjunta plantilla e instructivo.', 'manual', { contactos: 1 }],
  'flujo-revision': ['Curso enviado a revisión', 'Del Experto al Gerente: el curso está listo para revisarse.', 'manual', { cursos: 1, boton: 1 }],
  'flujo-devuelto': ['Curso devuelto con comentarios', 'Del Gerente al Experto, con la retroalimentación.', 'manual', { cursos: 1 }],
  'flujo-aprobado': ['Aprobación de curso', 'Del Gerente al equipo de administración del portal: aprueba la publicación.', 'manual', { cursos: 1 }],
  'flujo-publicado': ['Curso publicado', 'Del equipo de administración: el curso ya está disponible.', 'manual', { cursos: 1, boton: 1 }],
  experto: ['Designación de Experto Aprobado', 'Notifica permisos para crear y editar cursos del área.', 'manual', { pasos: 0, boton: 1, contactos: 1 }],
  aviso: ['Aviso general de la plataforma', 'Mantenimiento, cambios o avisos con el diseño institucional.', 'todas', { boton: 1, contactos: 1 }],
};
const FAMILIAS = [['Para participantes', ['lanzamiento', 'invitacion', 'bienvenida', 'recordatorio', 'periodico', 'felicitacion']],
  ['Flujo de aprobación', ['flujo-revision', 'flujo-devuelto', 'flujo-aprobado', 'flujo-publicado']],
  ['Gestión', ['resumen', 'solicitud', 'experto', 'aviso']]];
const FUENTES = [['grupo', 'Un grupo de personas'], ['puestos', 'Personas de los puestos destinatarios, sin inscribir'], ['estado', 'Inscritos en los cursos, según su estado'], ['terminaron', 'Quienes terminaron los cursos'], ['vence', 'Quienes terminaron hace más de la vigencia'], ['alta', 'Personas de un lote de alta'], ['empresa', 'Por empresa o grupo'], ['todas', 'Todas las personas'], ['manual', 'Solo los correos que escriba']];

let E = null; // estado del editor
const ultimoFlujo = (c, pref) => [...(c?.historial || [])].reverse().find(h => h.accion.startsWith(pref));

function textos(tipo, cs) {
  const n = cs.length, uno = cs[0], lista = cs.map(c => c.nombre).join(', ');
  const cursoTxt = n === 1 ? `el curso «${uno.nombre}»` : n ? `${n} cursos` : 'el curso';
  const t = {
    lanzamiento: { asunto: n === 1 ? `Nuevo curso disponible: ${uno.nombre}` : n ? `${n} nuevos cursos disponibles en la plataforma de capacitación` : 'Nuevos cursos disponibles en la plataforma de capacitación', kicker: 'Nuevos cursos', titulo: n === 1 ? 'Nuevo curso disponible.' : 'Nuevos cursos disponibles.', intro: `Me da gusto compartirte que, a partir de hoy, está${n === 1 ? '' : 'n'} disponible${n === 1 ? '' : 's'} en nuestra plataforma de capacitación ${n === 1 ? 'un nuevo curso' : n ? n + ' nuevos cursos' : 'nuevos cursos'}.\n\nEstos cursos fueron diseñados para que todos compartamos una misma base de conocimiento sobre nuestra organización, nuestro aeropuerto y nuestra operación. Te invito a cursarlos.`, cierre: 'Agradezco de antemano tu participación y tu compromiso con nuestro desarrollo como equipo.' },
    invitacion: { asunto: 'Tienes cursos pendientes en la plataforma de capacitación', kicker: 'Capacitación', titulo: 'Cursos que te corresponden.', intro: 'De acuerdo con tu puesto, los siguientes cursos forman parte de tu capacitación y aún no apareces inscrito. Ingresa a la plataforma, búscalos en tu catálogo e inscríbete.', cierre: 'Gracias por mantener tu capacitación al día.' },
    bienvenida: { asunto: 'Tu acceso a la Plataforma de Capacitación ASUR', kicker: 'Bienvenida', titulo: 'Ya tienes acceso a la plataforma.', intro: 'Tu cuenta en la Plataforma de Capacitación ASUR ya está activa. Desde ahí podrás tomar los cursos asignados a tu puesto, consultar tu avance y descargar tus constancias.\n\nLa primera vez entra con tu correo y selecciona «Envíame un enlace», o usa la contraseña temporal que te compartió tu responsable y cámbiala en tu perfil.', cierre: 'Te damos la bienvenida.' },
    recordatorio: { asunto: n === 1 ? `Recordatorio: ${uno.nombre}` : 'Recordatorio: tienes cursos por concluir', kicker: 'Recordatorio', titulo: n === 1 ? 'Tu curso está pendiente.' : 'Tus cursos están pendientes.', intro: `Te recordamos que tienes pendiente concluir ${cursoTxt} en la plataforma de capacitación. Te pedimos completarlo a la brevedad.`, cierre: 'Gracias por tu compromiso.' },
    periodico: { asunto: n === 1 ? `Recapacitación periódica: ${uno.nombre}` : 'Recapacitación periódica pendiente', kicker: 'Recapacitación periódica', titulo: 'Es momento de actualizar tu capacitación.', intro: `La vigencia de ${cursoTxt} está por concluir o ya concluyó. Para mantener tu capacitación vigente, toma el curso periódico correspondiente en la plataforma.`, cierre: 'Gracias por mantener tu capacitación al día.' },
    felicitacion: { asunto: n === 1 ? `¡Felicidades por concluir ${uno.nombre}!` : '¡Felicidades por concluir tu capacitación!', kicker: 'Reconocimiento', titulo: '¡Felicidades!', intro: `Queremos reconocerte por haber concluido ${cursoTxt}. Tu constancia está disponible en la plataforma, en tu perfil.`, cierre: 'Gracias por tu compromiso con nuestro desarrollo como equipo.' },
    resumen: { asunto: `Avance de capacitación · ${fDate(hoy())}`, kicker: 'Resumen de avance', titulo: 'Avance de capacitación de tu equipo.', intro: `Te comparto el avance de capacitación al ${fDate(S.reporte?.fecha || hoy())}, con base en el reporte de la plataforma.`, cierre: 'Quedo atento a cualquier duda.' },
    solicitud: { asunto: 'Alta de personal en la Plataforma de Capacitación ASUR', kicker: 'Alta de personal', titulo: 'Registro de su personal en la plataforma.', intro: 'Como parte de la capacitación de la comunidad aeroportuaria, les solicitamos registrar a todo su personal vigente en la Plataforma de Capacitación ASUR.\n\nAdjunto encontrarán la plantilla de importación y el instructivo. Les pedimos llenar una fila por persona, con un correo propio para cada colaborador, y responder a este correo con el archivo.', cierre: 'Agradecemos su colaboración.' },
    'flujo-revision': { asunto: `Curso para revisión: ${uno?.codigo || ''} ${uno?.nombre || ''}`.trim(), kicker: 'Aprobación de cursos', titulo: 'Curso listo para tu revisión.', intro: `Te informo que concluí el desarrollo de ${cursoTxt} y queda en estado de revisión en la plataforma. Te pido revisarlo conforme al checklist de aprobación (alineación estratégica, giro del grupo, precisión, confidencialidad, calidad y cumplimiento normativo).`, cierre: 'Quedo atento a tus comentarios.' },
    'flujo-devuelto': { asunto: `Curso devuelto con comentarios: ${uno?.codigo || ''} ${uno?.nombre || ''}`.trim(), kicker: 'Aprobación de cursos', titulo: 'El curso requiere ajustes.', intro: `Revisé ${cursoTxt} y requiere los siguientes ajustes antes de su aprobación:\n\n${ultimoFlujo(uno, 'Devuelto')?.comentario || '(escribe aquí la retroalimentación)'}\n\nUna vez atendidos, envíalo nuevamente a revisión.`, cierre: 'Gracias.' },
    'flujo-aprobado': { asunto: `Aprobación de publicación: ${uno?.codigo || ''} ${uno?.nombre || ''}`.trim(), kicker: 'Aprobación de cursos', titulo: 'Curso aprobado para publicación.', intro: `Por este medio notifico formalmente que revisé ${cursoTxt} conforme al checklist del procedimiento y apruebo su publicación en el portal de capacitación.${ultimoFlujo(uno, 'Aprobado')?.comentario ? '\n\nComentarios: ' + ultimoFlujo(uno, 'Aprobado').comentario : ''}`, cierre: 'Saludos.' },
    'flujo-publicado': { asunto: `Curso publicado: ${uno?.codigo || ''} ${uno?.nombre || ''}`.trim(), kicker: 'Aprobación de cursos', titulo: 'El curso ya está publicado.', intro: `Te informo que ${cursoTxt} ya está publicado en la plataforma de capacitación${uno?.estado === 'Restringido' ? ' con acceso restringido a los grupos asignados' : ''}.`, cierre: 'Gracias por tu trabajo.' },
    experto: { asunto: 'Designación como Experto Aprobado en la plataforma de capacitación', kicker: 'Plataforma de capacitación', titulo: 'Ya eres Experto Aprobado.', intro: 'Tu gerencia te designó como Experto Aprobado de tu área. Ya tienes permisos para crear y editar cursos en desarrollo, elaborar su ficha técnica y enviarlos a revisión de tu gerente.\n\nRecuerda que la publicación la realiza el equipo de administración del portal, una vez que tu gerente aprueba el curso.', cierre: 'Bienvenido al equipo de creación de contenidos.' },
    aviso: { asunto: 'Aviso de la plataforma de capacitación', kicker: 'Aviso', titulo: 'Aviso importante.', intro: 'Escribe aquí el aviso.', cierre: 'Gracias por tu comprensión.' },
  }[tipo];
  return { saludo: tipo === 'solicitud' ? 'Estimados:' : 'Hola:', boton: 'Ingresa a la plataforma →', ...t };
}

// ---------- HTML del correo (tablas y estilos en línea para Outlook) ----------
function htmlCorreo() {
  disenio();
  const b = E.bloques, cs = E.cursos.map(id => S.cursos.find(c => c.id === id)).filter(Boolean), contactos = S.config.contactos || CONTACTOS_DEF;
  const p = t => esc(t).split(/\n{2,}/).map(x => `<p style="margin:0 0 14px;font:15px/1.6 Arial,Helvetica,sans-serif;color:${C.ink}">${x.replace(/\n/g, '<br>')}</p>`).join('');
  const h = t => `<tr><td style="padding:24px 32px 8px"><p style="margin:0;font:bold 12px/1.4 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:${C.tealT}">${esc(t)}</p></td></tr>`;
  const logos = C.logos || [];
  let x = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;max-width:640px;margin:0 auto;border-collapse:collapse">
  <tr><td style="background:${C.navy};padding:${logos.length ? 22 : 32}px 32px 28px">${logos.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${logos.map((l, i) => `<td align="${logos.length === 1 ? 'left' : i === 0 ? 'left' : i === logos.length - 1 ? 'right' : 'center'}" style="vertical-align:middle"><img src="${esc(logoSrc(l, i))}" alt="${esc(l.alt)}" height="${+l.alto || 32}" style="display:block;height:${+l.alto || 32}px;width:auto;border:0"></td>`).join('')}</tr></table><div style="height:24px;line-height:24px;font-size:0">&nbsp;</div>` : ''}<p style="margin:0 0 10px;font:bold 12px/1.4 Arial,Helvetica,sans-serif;letter-spacing:3px;text-transform:uppercase;color:${C.tealL}">${esc(E.t.kicker)}</p><p style="margin:0;font:bold 28px/1.2 Arial,Helvetica,sans-serif;color:#ffffff">${esc(E.t.titulo)}</p></td></tr>
  <tr><td style="padding:28px 32px 4px">${p(E.t.saludo)}${p(E.t.intro)}</td></tr>`;
  if (b.cursos && cs.length) x += h(cs.length === 1 ? 'Curso' : 'Cursos') + `<tr><td style="padding:4px 32px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${cs.map((c, i) => `<tr><td width="52" style="padding:12px 0;border-bottom:1px solid #dfe7ef;font:bold 22px/1 Arial,Helvetica,sans-serif;color:${C.tealT};vertical-align:top">${String(i + 1).padStart(2, '0')}</td><td style="padding:12px 0;border-bottom:1px solid #dfe7ef;font:bold 15px/1.4 Arial,Helvetica,sans-serif;color:${C.navy}">${esc(c.nombre)}${E.detalles ? `<br><span style="font:12px/1.5 Arial,Helvetica,sans-serif;color:${C.muted}">${[c.codigo, c.duracion ? c.duracion + (c.duracion === 1 ? ' hora' : ' horas') : '', c.tipo].filter(Boolean).map(esc).join(' · ')}</span>` : ''}</td></tr>`).join('')}</table></td></tr>`;
  if (b.tabla) {
    const rows = cs.length ? cs : S.cursos.filter(c => enAlcance(c.area) && (!E.area || c.area === E.area) && resumenCurso(c).inscritos);
    x += h('Avance por curso') + `<tr><td style="padding:4px 32px 8px"><table role="presentation" width="100%" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font:13px/1.4 Arial,Helvetica,sans-serif;color:${C.ink}"><tr style="background:${C.bg}"><th align="left">Curso</th><th align="right">Inscritos</th><th align="right">Terminados</th><th align="right">%</th></tr>${rows.map(c => { const r = resumenCurso(c); return `<tr><td style="border-bottom:1px solid #dfe7ef">${esc(c.codigo + ' ' + c.nombre)}</td><td align="right" style="border-bottom:1px solid #dfe7ef">${r.inscritos}</td><td align="right" style="border-bottom:1px solid #dfe7ef">${r.terminados}</td><td align="right" style="border-bottom:1px solid #dfe7ef">${r.inscritos ? fP(r.terminados / r.inscritos) : '—'}</td></tr>`; }).join('')}</table></td></tr>`;
  }
  if (b.pasos) x += h('Cómo ingresar') + `<tr><td style="padding:4px 32px 8px"><table role="presentation" cellpadding="0" cellspacing="0">${[`Ingresa a <a href="${URL_CB}" style="color:${C.tealT}">capacitacionasur.coursebox.ai</a>`, 'Inicia sesión con tu correo y contraseña, o pide un enlace de acceso', 'Encuentra los cursos en tu catálogo y comienza a cursarlos'].map((s, i) => `<tr><td width="36" style="padding:6px 0;vertical-align:top"><span style="display:inline-block;width:24px;height:24px;border-radius:12px;background:${C.navy};color:#fff;font:bold 13px/24px Arial,Helvetica,sans-serif;text-align:center">${i + 1}</span></td><td style="padding:8px 0;font:15px/1.5 Arial,Helvetica,sans-serif;color:${C.ink}">${s}</td></tr>`).join('')}</table></td></tr>`;
  if (E.pwTemporal && E.tipo === 'bienvenida') x += `<tr><td style="padding:8px 32px"><p style="margin:0;padding:12px 16px;background:${C.bg};font:15px/1.5 Arial,Helvetica,sans-serif;color:${C.ink}">Contraseña temporal: <b>${esc(E.pwTemporal)}</b><br><span style="font-size:13px;color:${C.muted}">Cámbiala en tu perfil la primera vez que entres.</span></p></td></tr>`;
  if (b.boton) x += `<tr><td style="padding:16px 32px 8px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${C.tealT};border-radius:4px"><a href="${URL_CB}" style="display:inline-block;padding:12px 24px;font:bold 15px/1.2 Arial,Helvetica,sans-serif;color:#ffffff;text-decoration:none">${esc(E.t.boton)}</a></td></tr></table></td></tr>`;
  if (b.contactos && contactos.length) x += `<tr><td style="padding:20px 32px 4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:${C.bg};padding:16px 20px"><p style="margin:0 0 6px;font:bold 14px/1.4 Arial,Helvetica,sans-serif;color:${C.navy}">¿Dudas o problemas de acceso?</p><p style="margin:0;font:14px/1.6 Arial,Helvetica,sans-serif;color:${C.ink}">Contacta a tu jefe directo o envía un correo a:<br>${contactos.map(c => `${esc(c.nombre)} · <a href="mailto:${esc(c.email)}" style="color:${C.tealT}">${esc(c.email)}</a>`).join('<br>')}</p></td></tr></table></td></tr>`;
  x += `<tr><td style="padding:20px 32px 28px">${p(E.t.cierre)}</td></tr>
  <tr><td style="background:${C.navy};padding:14px 32px;font:12px/1.5 Arial,Helvetica,sans-serif;color:${C.tealL}">${esc(C.pie || general().gerencia + ' · ' + general().aeropuerto)}</td></tr></table>`;
  return x;
}

// ---------- destinatarios ----------
function destinos() {
  const cs = E.cursos.map(id => S.cursos.find(c => c.id === id)).filter(Boolean); let set = new Map();
  const addP = p => { if (p?.email) set.set(p.email.toLowerCase(), nombreCompleto(p) || p.email); };
  const filasDe = c => IX.porCurso.get(c.id) || [];
  if (E.fuente === 'puestos') cs.forEach(c => { const ins = new Set(filasDe(c).map(f => (f.e || '').toLowerCase())); destinatarios(c).filter(p => !ins.has(p.email)).forEach(addP); });
  if (E.fuente === 'estado') cs.forEach(c => filasDe(c).filter(f => E.estados.includes(estadoFila(f))).forEach(f => f.e && set.set(f.e.toLowerCase(), f.n)));
  if (E.fuente === 'terminaron') cs.forEach(c => filasDe(c).filter(f => estadoFila(f) === 'T' && (!E.desde || (f.fin || '') >= E.desde)).forEach(f => f.e && set.set(f.e.toLowerCase(), f.n)));
  if (E.fuente === 'vence') { const lim = new Date(); lim.setMonth(lim.getMonth() - (+E.vigencia || 12) + 1); const l = lim.toISOString().slice(0, 10); cs.forEach(c => filasDe(c).filter(f => estadoFila(f) === 'T' && f.fin && f.fin <= l).forEach(f => f.e && set.set(f.e.toLowerCase(), f.n))); }
  if (E.fuente === 'alta') { const lt = S.altas.find(a => a.id === E.lote); (lt?.filas || []).forEach(f => set.set(f.email, `${f.nombre} ${f.apellidos}`)); }
  if (E.fuente === 'empresa') S.personas.filter(p => E.empresas.includes(p.empresa) || E.empresas.includes('grupo:' + p.grupo)).forEach(addP);
  if (E.fuente === 'todas') S.personas.forEach(addP);
  if (E.fuente === 'grupo') gruposTodos().filter(g => E.grupos.includes(g.id)).forEach(g => (g.miembros || []).forEach(e => { const p = S.personas.find(x => x.email === e); p ? addP(p) : set.set(e, e); }));
  if (E.faltan) E.faltan.forEach(e => set.set(e, (S.personas.find(p => p.email === e) && nombreCompleto(S.personas.find(p => p.email === e))) || e));
  E.extra.split(/[\s,;]+/).filter(isEmail).forEach(e => set.set(e.toLowerCase(), e));
  E.quitar.forEach(e => set.delete(e));
  if (E.soloASUR) set = new Map([...set].filter(([e]) => /@asur\.com\.mx$/.test(e)));
  return [...set].map(([email, nombre]) => ({ email, nombre: String(nombre).replace(/\s+-\s+ASUR$/i, '') })).sort((a, b) => col.compare(a.nombre, b.nombre));
}

export default async function correos(el) {
  let pre = null; try { pre = JSON.parse(sessionStorage.getItem('gc-correo-preset') || 'null'); } catch { } sessionStorage.removeItem('gc-correo-preset');
  const guardados = Object.fromEntries(S.correos.map(c => [c.id, c]));
  const nuevo = (tipo, cursos = [], faltan = null, pg = null) => {
    const cs = cursos.map(id => S.cursos.find(c => c.id === id)).filter(Boolean), g = guardados['tipo:' + tipo];
    const t = { ...textos(tipo, cs), ...(g?.textos || {}) }; if (cs.length) { const a = textos(tipo, cs); t.asunto = a.asunto; if (/flujo-/.test(tipo)) t.intro = a.intro; }
    E = { tipo, cursos, t, bloques: { ...TIPOS[tipo][3] }, fuente: pg ? 'grupo' : faltan ? 'manual' : TIPOS[tipo][2], faltan, estados: ['S', 'P'], desde: '', vigencia: 12, lote: '', empresas: [], extra: '', quitar: [], soloASUR: false, detalles: true, grupos: pg || [], area: (S.me.areas || [])[0] || '', pwTemporal: '' };
  };
  if (pre && TIPOS[pre.tipo]) nuevo(pre.tipo, pre.cursos || [], pre.faltan, pre.grupos); else if (!E) nuevo('lanzamiento');
  disenio(); (C.logos || []).forEach(l => aData(l.src).catch(() => { })); // listos para copiar a Outlook

  // los planeados aún no existen en Coursebox: no se ofrecen (salvo que ya vengan elegidos)
  const cursosSel = [...S.cursos].filter(c => (enAlcance(c.area) || S.me.rol === 'admin') && (!planeado(c) || (E?.cursos || []).includes(c.id))).sort((a, b) => (a.estado === 'Borrador') - (b.estado === 'Borrador') || col.compare(a.codigo + a.nombre, b.codigo + b.nombre));
  const empresas = [...new Set(S.personas.map(p => p.empresa).filter(Boolean))].sort(col.compare), gruposEmp = [...new Set(S.personas.map(p => p.grupo).filter(Boolean))].sort(col.compare);
  el.innerHTML = `<div class="page-title"><div><h2>Correos</h2><p class="lead">Elige el tipo de correo, los cursos y a quién va dirigido. El portal arma el correo con el diseño institucional; cópialo a Outlook o descárgalo como borrador (.eml) con los destinatarios en CCO.</p></div></div>
    ${FAMILIAS.map(([f, ks], i) => { const id = 'tf-' + norm(f).replace(/\W+/g, '-'), lista = `<div class="tipo-list" role="group" aria-labelledby="${id}">${ks.filter(k => TIPOS[k]).map(k => { const [t, d] = TIPOS[k]; return `<button class="tipo" data-tipo="${k}" aria-pressed="${k === E.tipo}"><b>${t}</b><span>${d}</span></button>`; }).join('')}</div>`;
      // los de participantes siempre a la vista; flujo y gestión plegados (los del flujo suelen llegar ya elegidos desde Cursos)
      return i === 0 ? `<div class="tipo-fam"><h3 class="tipo-fh" id="${id}">${f}</h3>${lista}</div>` : `<details class="tipo-fam" ${ks.includes(E.tipo) ? 'open' : ''}><summary class="tipo-fh" id="${id}">${f} <small class="muted">(${ks.filter(k => TIPOS[k]).length})</small></summary>${lista}</details>`; }).join('')}
    <div class="mail-wrap">
      <section class="panel-s stack-v" id="ed"></section>
      <section class="stack-v"><div class="panel-s">
        <div class="actions" style="margin:0"><button class="btn" id="copiar">Copiar correo para Outlook</button><button class="btn secondary" id="eml">Descargar borrador .eml</button><button class="btn secondary" id="cdest">Copiar destinatarios</button></div>
        <p class="hint" id="resumen"></p><div id="avisos" class="stack-v" style="gap:8px"></div></div>
        <div class="mail-prev"><p class="hint" style="margin:0 0 8px"><b>Asunto:</b> <span id="pv-asunto"></span></p><div class="frame" id="pv"></div></div></section>
    </div>`;

  const ed = $('#ed');
  const drawEd = () => {
    const T = TIPOS[E.tipo];
    ed.innerHTML = `<h2>${esc(T[0])}</h2>
      <label class="fld"><span class="label">Asunto</span><input data-t="asunto" value="${esc(E.t.asunto)}"></label>
      <div class="form-grid"><label class="fld"><span class="label">Encabezado pequeño</span><input data-t="kicker" value="${esc(E.t.kicker)}"></label><label class="fld"><span class="label">Título</span><input data-t="titulo" value="${esc(E.t.titulo)}"></label></div>
      <label class="fld"><span class="label">Saludo</span><input data-t="saludo" value="${esc(E.t.saludo)}"></label>
      <label class="fld"><span class="label">Mensaje</span><textarea data-t="intro" style="min-height:160px">${esc(E.t.intro)}</textarea><span class="hint">Deja una línea en blanco entre párrafos.</span></label>
      <label class="fld"><span class="label">Cierre</span><textarea data-t="cierre" style="min-height:60px">${esc(E.t.cierre)}</textarea></label>
      ${esAdmin() ? '<div class="actions" style="margin:0"><button class="btn secondary s" type="button" id="guardarT">Usar estos textos siempre para este tipo</button></div>' : ''}
      <div><span class="label">Incluir</span><div class="tags" style="margin-top:6px">${[['cursos', 'Lista de cursos'], ['tabla', 'Tabla de avance'], ['pasos', 'Pasos para ingresar'], ['boton', 'Botón a la plataforma'], ['contactos', 'Contactos']].map(([k, l]) => `<label class="check"><input type="checkbox" data-b="${k}" ${E.bloques[k] ? 'checked' : ''}>${l}</label>`).join('')}
        <label class="check"><input type="checkbox" id="det" ${E.detalles ? 'checked' : ''}>Código y duración de cada curso</label></div></div>
      ${E.tipo === 'bienvenida' ? `<label class="fld"><span class="label">Contraseña temporal (opcional)</span><input id="pwt" value="${esc(E.pwTemporal)}" autocomplete="off"><span class="hint">Solo si diste de alta con contraseña genérica. Un correo con contraseña puede reenviarse: considera mejor indicar «Envíame un enlace».</span></label>` : ''}
      ${E.bloques.cursos || E.bloques.tabla || ['estado', 'terminaron', 'vence', 'puestos'].includes(E.fuente) ? `<details class="box" open><summary>Cursos (${E.cursos.length})</summary><div class="chk-grid" style="margin-top:8px">${cursosSel.map(c => `<label class="check"><input type="checkbox" data-c="${esc(c.id)}" ${E.cursos.includes(c.id) ? 'checked' : ''}><span>${esc(c.nombre)}<br><small class="muted">${esc(c.codigo)} · ${esc(c.estado)}</small></span></label>`).join('')}</div></details>` : ''}
      ${E.tipo === 'resumen' ? `<label class="fld"><span class="label">Área (si no eliges cursos)</span><select id="area">${opts([['', 'Todas'], ...[...new Set(S.cursos.map(c => c.area).filter(Boolean))].sort()], E.area)}</select></label>` : ''}
      <details class="box" open><summary>Destinatarios</summary><div class="stack-v" style="margin-top:10px;gap:12px">
        <label class="fld"><span class="label">Tomar de</span><select id="fuente">${opts(FUENTES, E.fuente)}</select></label>
        ${E.fuente === 'estado' ? `<div class="tags">${[['T', 'Terminado'], ['P', 'En progreso'], ['S', 'Sin iniciar']].map(([k, l]) => `<label class="check"><input type="checkbox" data-e="${k}" ${E.estados.includes(k) ? 'checked' : ''}>${l}</label>`).join('')}</div>` : ''}
        ${E.fuente === 'terminaron' ? `<label class="fld"><span class="label">Que terminaron desde</span><input type="date" id="desde" value="${E.desde}"></label>` : ''}
        ${E.fuente === 'vence' ? `<label class="fld"><span class="label">Vigencia del curso (meses)</span><input type="number" id="vig" min="1" value="${E.vigencia}"><span class="hint">Incluye a quienes terminaron hace más de ${E.vigencia - 1} meses (avisa un mes antes).</span></label>` : ''}
        ${E.fuente === 'alta' ? `<label class="fld"><span class="label">Lote de alta</span><select id="lote">${opts([['', 'Elige un lote'], ...[...S.altas].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '')).map(l => [l.id, `${l.titulo} · ${(l.filas || []).length} personas · ${fDate(l.fecha)}`])], E.lote)}</select></label>` : ''}
        ${E.fuente === 'grupo' ? (gruposTodos().length ? `<div class="chk-grid">${gruposTodos().map(g => `<label class="check"><input type="checkbox" data-grp="${esc(g.id)}" ${E.grupos.includes(g.id) ? 'checked' : ''}><span>${esc(g.nombre)}<br><small class="muted">${fN((g.miembros || []).length)} personas</small></span></label>`).join('')}</div>` : '<p class="hint">Aún no hay grupos. Créalos en <a href="#grupos">Grupos</a>.</p>') : ''}
        ${E.fuente === 'empresa' ? `<div class="chk-grid">${gruposEmp.length ? '<span class="grp">Grupos de Coursebox (por empresa)</span>' + gruposEmp.map(g => `<label class="check"><input type="checkbox" data-emp="grupo:${esc(g)}" ${E.empresas.includes('grupo:' + g) ? 'checked' : ''}>${esc(g)}</label>`).join('') : ''}<span class="grp">Empresas</span>${empresas.map(g => `<label class="check"><input type="checkbox" data-emp="${esc(g)}" ${E.empresas.includes(g) ? 'checked' : ''}>${esc(g)}</label>`).join('') || '<span class="hint">Ninguna persona tiene empresa capturada.</span>'}</div>` : ''}
        <label class="check"><input type="checkbox" id="soloasur" ${E.soloASUR ? 'checked' : ''}> Solo correos @asur.com.mx (omite cuentas personales duplicadas)</label>
        <label class="fld"><span class="label">Agregar correos</span><textarea id="extra" style="min-height:60px" placeholder="correo1@asur.com.mx; correo2@empresa.com">${esc(E.extra)}</textarea></label>
        <div id="lista-dest"></div></div></details>`;
  };
  const preview = () => {
    const html = htmlCorreo(), d = destinos();
    $('#pv').innerHTML = html; $('#pv-asunto').textContent = E.t.asunto;
    $('#resumen').innerHTML = d.length ? `${pl2(d.length)} en CCO.${d.length > 450 ? ' Outlook suele limitar a ~500 destinatarios por correo: el .eml se divide en varios.' : ''}` : 'Sin destinatarios todavía: elige a quién va dirigido para descargar el borrador o copiar los correos. Puedes copiar el texto del correo de todos modos.';
    $('#eml').disabled = $('#cdest').disabled = !d.length;
    const falta = faltas();
    $('#avisos').innerHTML = falta.map(f => `<p class="msg ${f.bloquea && intento ? 'bad' : 'warn'}" ${f.bloquea && intento ? 'role="alert"' : ''}>${f.bloquea ? '<b>Antes de copiar:</b> ' : ''}${f.t}</p>`).join('');
    const ld = $('#lista-dest'); if (ld) ld.innerHTML = d.length ? `<p class="hint">${fN(d.length)} destinatarios. Pulsa ✕ para quitar.</p><div class="tags" style="max-height:200px;overflow:auto">${d.slice(0, 400).map(x => `<span class="tag" title="${esc(x.email)}">${esc(x.nombre || x.email)} <button class="linkbtn" data-q="${esc(x.email)}" aria-label="Quitar ${esc(x.email)}">✕</button></span>`).join('')}</div>` : '<p class="hint">Sin destinatarios todavía.</p>';
    return { html, d };
  };
  const pl2 = n => n === 1 ? '1 destinatario' : fN(n) + ' destinatarios';
  // lo que falta para que el correo salga completo
  let intento = false; // ya intentó copiar o descargar con algo pendiente
  const bloqueado = () => { if (!faltas().some(f => f.bloquea)) return false; intento = true; preview(); $('#avisos .bad')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return true; };
  const faltas = () => {
    const out = [], nC = E.cursos.filter(id => S.cursos.some(c => c.id === id)).length;
    if (E.bloques.cursos && !nC && !E.bloques.tabla) out.push({ bloquea: true, t: 'Marca al menos un curso: el correo incluye la lista de cursos y ahora saldría vacía.' });
    if (E.bloques.contactos && !(S.config.contactos || CONTACTOS_DEF).length) out.push({ t: `No hay contactos configurados, así que el bloque “¿Dudas o problemas de acceso?” no se incluye.${esAdmin() ? ' <a href="#config/correos">Agrégalos en Configuración › Correos</a>.' : ' Pide al Administrador que los agregue.'}` });
    if (/escribe aquí/i.test(E.t.intro)) out.push({ bloquea: true, t: 'El mensaje todavía tiene el texto de ejemplo “Escribe aquí…”.' });
    return out;
  };
  const full = () => { drawEd(); preview(); $$('.tipo', el).forEach(b => b.setAttribute('aria-pressed', b.dataset.tipo === E.tipo)); };
  full();

  el.addEventListener('click', async e => {
    const tp = e.target.closest('[data-tipo]'); if (tp) { nuevo(tp.dataset.tipo, E.cursos); full(); return; }
    const q = e.target.closest('[data-q]'); if (q) { E.quitar.push(q.dataset.q); preview(); return; }
    if (e.target.closest('#copiar')) { if (bloqueado()) return; logoModo = 'copy'; await Promise.all((C.logos || []).map(l => aData(l.src).catch(() => { }))); const h = htmlCorreo(); logoModo = 'prev'; return copiar(h); }
    if (e.target.closest('#eml')) { if (bloqueado()) return; logoModo = 'eml'; const h = htmlCorreo(); logoModo = 'prev'; return eml({ html: h, d: destinos() }); }
    if (e.target.closest('#cdest')) { const d = destinos(); await navigator.clipboard.writeText(d.map(x => x.email).join('; ')); toast(`${fN(d.length)} correos copiados (separados por “;”). Pégalos en CCO.`); return; }
    if (e.target.closest('#guardarT')) { try { const r = { id: 'tipo:' + E.tipo, tipo: E.tipo, textos: { kicker: E.t.kicker, titulo: E.t.titulo, saludo: E.t.saludo, intro: E.t.intro, cierre: E.t.cierre } }; await store.save('gc_correos', r); S.correos = [...S.correos.filter(x => x.id !== r.id), r]; toast('Textos guardados: se usarán por defecto para este tipo.'); } catch (x) { toast('No se pudo guardar: ' + x.message, true); } }
  });
  ed.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.t) E.t[t.dataset.t] = t.value;
    else if (t.dataset.b) { E.bloques[t.dataset.b] = t.checked; drawEd(); }
    else if (t.dataset.c) { E.cursos = t.checked ? [...E.cursos, t.dataset.c] : E.cursos.filter(x => x !== t.dataset.c); const cs = E.cursos.map(id => S.cursos.find(c => c.id === id)).filter(Boolean); const a = textos(E.tipo, cs); E.t.asunto = a.asunto; if (!guardados['tipo:' + E.tipo]) { E.t.intro = a.intro; E.t.titulo = a.titulo; } drawEd(); }
    else if (t.dataset.e) E.estados = t.checked ? [...E.estados, t.dataset.e] : E.estados.filter(x => x !== t.dataset.e);
    else if (t.dataset.grp) E.grupos = t.checked ? [...E.grupos, t.dataset.grp] : E.grupos.filter(x => x !== t.dataset.grp);
    else if (t.dataset.emp) E.empresas = t.checked ? [...E.empresas, t.dataset.emp] : E.empresas.filter(x => x !== t.dataset.emp);
    else if (t.id === 'fuente') { E.fuente = t.value; E.faltan = null; E.quitar = []; drawEd(); }
    else if (t.id === 'det') E.detalles = t.checked;
    else if (t.id === 'desde') E.desde = t.value;
    else if (t.id === 'vig') E.vigencia = +t.value || 12;
    else if (t.id === 'lote') E.lote = t.value;
    else if (t.id === 'extra') E.extra = t.value;
    else if (t.id === 'soloasur') E.soloASUR = t.checked;
    else if (t.id === 'area') E.area = t.value;
    else if (t.id === 'pwt') E.pwTemporal = t.value;
    clearTimeout(preview.t); preview.t = setTimeout(preview, 250);
  });
}

async function copiar(html) {
  if (location.protocol !== 'https:' && (C.logos || []).length) toast('Nota: copiando desde una dirección local, Outlook puede no mostrar los logos. Usa el .eml o el portal publicado.');
  const doc = `<html><body>${html}</body></html>`;
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([doc], { type: 'text/html' }), 'text/plain': new Blob([$('#pv').innerText], { type: 'text/plain' }) })]); }
  catch { const r = document.createRange(); r.selectNodeContents($('#pv')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand('copy'); s.removeAllRanges(); }
  toast('Correo copiado. En Outlook crea un mensaje nuevo y pega (⌘V / Ctrl+V).');
}

// .eml: Outlook lo abre como borrador (X-Unsent). Los destinatarios van en CCO; más de 450 se dividen en varios archivos.
function b64utf8(str) { const bytes = new TextEncoder().encode(str); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin).replace(/.{76}/g, '$&\r\n'); }
async function adjuntos() {
  if (E.tipo !== 'solicitud') return [];
  const files = [['plantillas/Plantilla_Alta_Capacitacion_ASUR.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], ['plantillas/Instructivo_Alta_Inicial.pdf', 'application/pdf']];
  const out = [];
  for (const [u, t] of files) { try { const buf = new Uint8Array(await (await fetch(u)).arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000)); out.push({ name: u.split('/').pop(), type: t, data: btoa(bin).replace(/.{76}/g, '$&\r\n') }); } catch { } }
  return out;
}
async function imagenes() { // logos como partes en línea (cid) del .eml
  const out = [];
  for (const [i, l] of (C.logos || []).entries()) { try { const d = await aData(l.src), m = /^data:([^;]+);base64,(.*)$/.exec(d); if (m) out.push({ cid: 'logo' + i + '@portal', type: m[1], name: 'logo' + i + '.' + (m[1].split('/')[1] || 'png'), data: m[2].replace(/.{76}/g, '$&\r\n') }); } catch { } }
  return out;
}
async function eml({ html, d }) {
  const att = await adjuntos(), img = await imagenes(), partes = [];
  for (let i = 0; i < Math.max(1, d.length); i += 450) partes.push(d.slice(i, i + 450));
  const subj = '=?UTF-8?B?' + b64utf8(E.t.asunto).replace(/\r\n/g, '') + '?=';
  const body = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#eef2f6">${html}</body></html>`;
  partes.forEach((grp, k) => {
    const bd = 'gc' + Math.random().toString(36).slice(2);
    let m = `X-Unsent: 1\r\nTo: \r\n${grp.length ? 'Bcc: ' + grp.map(x => x.email).join(', ') + '\r\n' : ''}Subject: ${subj}\r\nMIME-Version: 1.0\r\n`;
    const htmlPart = `Content-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64utf8(body)}\r\n`;
    // multipart/related: HTML + logos en línea
    const rel = () => img.length ? `Content-Type: multipart/related; boundary="r${bd}"\r\n\r\n--r${bd}\r\n${htmlPart}${img.map(a => `--r${bd}\r\nContent-Type: ${a.type}; name="${a.name}"\r\nContent-ID: <${a.cid}>\r\nContent-Disposition: inline; filename="${a.name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${a.data}\r\n`).join('')}--r${bd}--\r\n` : htmlPart;
    if (att.length) {
      m += `Content-Type: multipart/mixed; boundary="${bd}"\r\n\r\n--${bd}\r\n${rel()}`;
      att.forEach(a => { m += `--${bd}\r\nContent-Type: ${a.type}; name="${a.name}"\r\nContent-Disposition: attachment; filename="${a.name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${a.data}\r\n`; });
      m += `--${bd}--\r\n`;
    } else m += rel();
    setTimeout(() => download(`${E.t.asunto.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 70)}${partes.length > 1 ? ` (${k + 1} de ${partes.length})` : ''}.eml`, m, 'message/rfc822'), k * 400);
  });
  toast(partes.length > 1 ? `Se descargaron ${partes.length} borradores (hasta 450 destinatarios cada uno).` : 'Borrador descargado: ábrelo con Outlook y pulsa Enviar.');
}
