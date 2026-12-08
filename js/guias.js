// Instructivos para cargar datos: se muestran junto a cada carga y todos juntos en Ayuda
import { esc } from './util.js';
import { S, puedeVer } from './datos.js';

const CB = 'capacitacionasur.coursebox.ai';
// k: clave · t: título · archivo: cómo se llama · donde: dónde se sube en el portal · cuando: cada cuánto
// pasos: lista de pasos (HTML permitido, texto propio) · ojo: avisos
export const GUIAS = [
  { k: 'usuarios', t: 'Lista de cuentas de Coursebox', archivo: 'users_AAAA-MM-DD.csv (solo si hace falta)', admin: true,
    donde: '<a href="#config/fuentes">Configuración › Fuentes de datos</a> › Cuentas de Coursebox', cuando: 'Se actualiza sola cada mañana. Súbela solo si falta alguien o la actualización automática falló.',
    pasos: [
      'Normalmente no hay que hacer nada: cada mañana el portal trae de Coursebox las cuentas (nombre y correo; empresa y puesto solo si ya están capturados allá) y agrega a Personas a quien falte.',
      `Si necesitas a alguien antes de la siguiente consulta, entra a <b>${CB}</b> con tu cuenta de administrador.`,
      'Abre la pestaña <b>Usuarios</b> y haz clic en el botón de descarga (la flecha hacia abajo sobre una bandeja).',
      'Se descarga un archivo llamado <code>users_</code> con la fecha, por ejemplo <code>users_2026-12-02.csv</code>. Suéltalo tal cual en la tarjeta <b>Cuentas de Coursebox</b>.',
    ],
    ojo: ['No lo abras ni lo guardes en Excel antes de subirlo: Excel cambia los acentos y los ceros.',
      'Si empresa y puesto vienen vacíos en Coursebox, el portal conserva los que ya capturaste.'] },
  { k: 'reporte', t: 'Reporte de avance de los cursos', archivo: 'all-courses_report_AAAA-MM-DD.csv', admin: true,
    donde: '<a href="#config/fuentes">Configuración › Fuentes de datos</a> › Reporte de avance (o <a href="#horas/actualizar">Horas › Subir reporte de avance</a>)', cuando: 'Cada semana y antes de preparar un informe.',
    pasos: [
      `Entra a <b>${CB}</b> con tu cuenta de administrador.`,
      'Abre la pestaña <b>Informes</b> y haz clic en el botón de descarga (la flecha hacia abajo sobre una bandeja).',
      'Se descarga un archivo llamado <code>all-courses_report_</code> con la fecha.',
      'Suéltalo tal cual en la tarjeta <b>Reporte de avance</b>. El portal te muestra cuántos cursos e inscripciones trae.',
      'Revisa el resumen y pulsa <b>Publicar avance</b>. Desde ese momento todo el portal y Horas usan los datos nuevos.',
    ],
    ojo: ['La consulta diaria solo trae el total de inscritos por curso. Quién está inscrito, su avance, los terminados y las horas salen de este reporte.',
      'La duración de cada curso sale del catálogo del portal (Cursos). Los cursos sin duración cuentan cero horas hasta que se la pongas en Cursos.',
      'No lo abras ni lo guardes en Excel antes de subirlo.',
      'La fecha del nombre del archivo es la que se muestra como “Avance de Coursebox al…”.'] },
  { k: 'fichas', mod: 'fichas', t: 'Fichas técnicas', archivo: 'PDF del curso o ficha en Word (.docx)',
    donde: '<a href="#fichas">Fichas técnicas</a>', cuando: 'Cuando un curso se crea o cambia en Coursebox.',
    pasos: [
      'Lo más rápido (Administrador): en Fichas técnicas usa <b>Crear fichas desde Coursebox</b> para todas las pendientes, o <b>Llenar desde Coursebox</b> dentro de una ficha. No necesitas archivos.',
      'Si prefieres el PDF: en Coursebox abre el curso, expórtalo en PDF y suéltalo en Fichas técnicas. El portal toma nombre, código, objetivos y temario.',
      'Si ya tienes la ficha en Word con el formato oficial, suéltala igual: se guarda directo.',
      'Revisa la ficha, completa lo que falte y dale <b>Guardar ficha</b>.',
    ],
    ojo: ['Las fichas creadas desde Coursebox quedan “Por revisar” hasta que alguien las abre y las guarda.',
      'El perfil de participantes se llena con los puestos de Cursos › Puestos destinatarios: captúralos antes y la ficha sale más completa.'] },
  { k: 'altas', mod: 'altas', t: 'Alta de personal en Coursebox', archivo: 'Plantilla_Alta_Capacitacion_ASUR.xlsx → CSV de importación',
    donde: '<a href="#altas">Altas en Coursebox</a>', cuando: 'Cuando una empresa envía su plantilla.',
    pasos: [
      'Cada empresa llena la plantilla <b>Plantilla_Alta_Capacitacion_ASUR.xlsx</b> (ver el Instructivo de Alta Inicial).',
      'Suelta una o varias plantillas en <b>Altas en Coursebox</b> y corrige lo que marque la columna Validación.',
      'Descarga el <b>CSV de importación</b>.',
      `En <b>${CB}</b>, abre la pestaña <b>Usuarios</b>, elige la opción de importar y sube ese CSV.`,
      'Las personas nuevas aparecen en Personas con la consulta de la mañana siguiente. Si las necesitas antes, el Administrador puede subir la lista de usuarios en Configuración › Fuentes de datos.',
    ],
    ojo: ['No abras el CSV en Excel antes de importarlo.'] },
];

export const AUTO = { t: 'Lo que se actualiza solo', pasos: [
  'Cada mañana a las 6:00 el portal consulta el catálogo de Coursebox, borradores incluidos: estado, horas, inscritos y fecha del último cambio de cada curso.',
  'En la misma consulta trae los grupos de Coursebox con sus miembros: se ven en <a href="#grupos">Grupos</a>, en el filtro de Personas y como destinatarios en Correos.',
  'Con eso avisa en Inicio de diferencias con el catálogo, de cursos que cambiaron después de su ficha y pasa a “En Coursebox” los cursos planeados que ya se crearon allá.',
  'También trae la lista de usuarios y agrega a Personas a quien falte. No trae el avance de las personas: ese llega con el reporte de avance.',
] };

// bloque plegable para poner junto a una carga
export function guiaHTML(k, abierta = false) {
  const g = GUIAS.find(x => x.k === k); if (!g) return '';
  return `<details class="guia" ${abierta ? 'open' : ''}><summary>Cómo obtener y cargar este archivo</summary>${cuerpo(g)}</details>`;
}
function cuerpo(g) {
  return `<p class="guia-meta"><span><b>Archivo:</b> ${esc(g.archivo)}</span><span><b>Dónde se carga:</b> ${g.donde}</span><span><b>Cada cuánto:</b> ${esc(g.cuando)}</span></p>
    <ol class="guia-pasos">${g.pasos.map(p => `<li>${p}</li>`).join('')}</ol>
    ${(g.ojo || []).length ? `<ul class="guia-ojo">${g.ojo.map(p => `<li>${p}</li>`).join('')}</ul>` : ''}`;
}

// tareas frecuentes por perfil: [texto, enlace, módulo que hay que poder ver]
const ROL_NOMBRE = { admin: 'Administrador', gerente: 'Gerente', experto: 'Experto', consulta: 'Consulta' };
const DEST = { cursos: 'Cursos', fichas: 'Fichas técnicas', aprobacion: 'Aprobación', inicio: 'Inicio', personas: 'Personas', correos: 'Correos', altas: 'Altas en Coursebox', config: 'Configuración', grupos: 'Grupos', inscripciones: 'Inscripciones', horas: 'Horas de capacitación' };
const irA = h => `Ir a ${DEST[h.slice(1).split('/')[0]] || 'la página'}`;
const TAREAS = {
  experto: [['Registra los cursos nuevos de tus áreas: quedan en Planeados hasta que los crees en Coursebox como borrador.', '#cursos/nuevo', 'cursos'],
    ['Captura la ficha técnica de cada curso (puedes llenarla desde el PDF de Coursebox).', '#fichas', 'fichas'],
    ['Cuando el curso ya está En Coursebox, envíalo a revisión desde su pestaña Flujo e historial.', '#cursos', 'cursos'],
    ['Corrige los cursos que el gerente te devolvió con comentarios.', '#aprobacion', 'aprobacion']],
  gerente: [['Revisa con el checklist los cursos que esperan tu revisión: apruébalos o devuélvelos con comentarios.', '#aprobacion', 'aprobacion'],
    ['Sigue el avance de tus áreas.', '#inicio', 'inicio'],
    ['Consulta quién debe cada curso según su puesto.', '#personas', 'personas'],
    ['Prepara los correos de invitación y recordatorio.', '#correos', 'correos'],
    ['Genera el CSV de alta del personal nuevo.', '#altas', 'altas']],
  admin: [['Sube cada semana el reporte de avance de Coursebox.', '#config/fuentes'],
    ['Publica en Coursebox los cursos aprobados.', '#aprobacion'],
    ['Revisa las diferencias que encuentra la consulta diaria.', '#cursos/coursebox'],
    ['Da de alta usuarios del portal y ajusta permisos.', '#config/usuarios']],
  consulta: [['Consulta el avance general.', '#inicio', 'inicio'],
    ['Revisa las horas por curso y por persona, y descarga informes.', '#horas/informes', 'horas'],
    ['Busca a una persona y sus cursos.', '#personas', 'personas']],
};

// página de Ayuda: lo que toca por perfil y los instructivos juntos
export default function ayuda(el, admin) {
  const rol = S.me?.rol || 'consulta', gs = GUIAS.filter(g => admin || (!g.admin && rol !== 'consulta' && (!g.mod || puedeVer(g.mod)))), tareas = (TAREAS[rol] || TAREAS.consulta).filter(t => !t[2] || puedeVer(t[2]));
  el.innerHTML = `<div class="page-title"><div><h2>Ayuda</h2><p class="lead">Lo que te toca hacer en el portal y cómo se alimenta. Cada carga de archivo tiene además su instructivo junto al botón.</p></div></div>
    <section class="panel-s guia-sec"><h2>Lo que te toca como ${esc(ROL_NOMBRE[rol] || rol)}</h2><ol class="guia-pasos">${tareas.map(t => `<li>${t[0]} <a href="${t[1]}">${irA(t[1])}</a></li>`).join('')}</ol></section>
    ${admin ? `<div class="panel-s"><h2>Resumen</h2><div class="tw"><table class="guia-res"><thead><tr><th>Dato</th><th>Archivo</th><th>Dónde se carga</th><th>Cada cuánto</th></tr></thead><tbody>
      ${GUIAS.map(g => `<tr><td class="first" data-l="Dato"><a href="#ayuda/${g.k}">${esc(g.t)}</a></td><td data-l="Archivo">${esc(g.archivo)}</td><td data-l="Dónde se carga">${g.donde}</td><td data-l="Cada cuánto">${esc(g.cuando)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${gs.map(g => `<section class="panel-s guia-sec" id="g-${g.k}"><h2>${esc(g.t)}</h2>${cuerpo(g)}</section>`).join('')}
    <section class="panel-s guia-sec"><h2>Cursos en Coursebox y cursos planeados</h2><ol class="guia-pasos">
      <li><b>En Coursebox:</b> cursos que ya existen en la plataforma. Son los que cuentan en Inicio, Aprobación y Fichas técnicas.</li>
      <li><b>Planeados:</b> cursos del catálogo que todavía no se crean en Coursebox, ni siquiera como borrador (el backlog). Se ven en <a href="#cursos?v=planeados">Cursos › Planeados</a>.</li>
      <li><b>Orden para un curso nuevo:</b> 1) regístralo en <a href="#cursos/nuevo">Cursos › Nuevo curso</a> (queda en Planeados); 2) el Experto lo crea en Coursebox como borrador; 3) la consulta de la mañana lo detecta y pasa solo a “En Coursebox”; 4) ahí se envía a revisión, se aprueba y se publica.</li></ol></section>
    ${admin ? `<section class="panel-s guia-sec"><h2>${esc(AUTO.t)}</h2><ol class="guia-pasos">${AUTO.pasos.map(p => `<li>${p}</li>`).join('')}</ol></section>` : ''}`;
  const m = /#ayuda\/(\w+)/.exec(location.hash); if (m) el.querySelector('#g-' + m[1])?.scrollIntoView({ block: 'start' });
}
