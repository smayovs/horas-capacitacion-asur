// Instructivos para cargar datos: se muestran junto a cada carga y todos juntos en Ayuda
import { esc } from './util.js';

const CB = 'capacitacionasur.coursebox.ai';
// k: clave · t: título · archivo: cómo se llama · donde: dónde se sube en el portal · cuando: cada cuánto
// pasos: lista de pasos (HTML permitido, texto propio) · ojo: avisos
export const GUIAS = [
  { k: 'matriz', t: 'Matriz de Cursos', archivo: 'Matriz de Cursos.xlsx', admin: true,
    donde: '<a href="#config/fuentes">Configuración › Fuentes de datos</a> › Matriz de Cursos', cuando: 'Cuando planees cursos nuevos o cambies a quién van dirigidos.',
    pasos: [
      'Es un archivo de la Gerencia, no se descarga de Coursebox. Para partir de lo que ya tiene el portal, usa <b>Cursos › Descargar matriz</b>.',
      'Una fila por curso: código, nombre, estado, tipo, duración y una <b>X</b> en cada puesto al que va dirigido.',
      'Los cursos que aún no existen en Coursebox entran como <b>Planeados</b>. Cuando se crean en Coursebox, la consulta de cada mañana los pasa solos a <b>En Coursebox</b>.',
      'Guarda el archivo como .xlsx y suéltalo en la tarjeta <b>Matriz de Cursos</b>.',
    ],
    ojo: ['No se pierden el flujo de aprobación, las notas ni el historial de los cursos que ya estaban.'] },
  { k: 'usuarios', t: 'Lista de usuarios de Coursebox', archivo: 'users_AAAA-MM-DD.csv', admin: true,
    donde: '<a href="#config/fuentes">Configuración › Fuentes de datos</a> › Usuarios de Coursebox', cuando: 'Después de cada alta de personal y antes de enviar correos.',
    pasos: [
      `Entra a <b>${CB}</b> con tu cuenta de administrador.`,
      'Abre la pestaña <b>Usuarios</b> y haz clic en el botón de descarga (la flecha hacia abajo sobre una bandeja).',
      'Se descarga un archivo llamado <code>users_</code> con la fecha, por ejemplo <code>users_2026-12-02.csv</code>.',
      'Suéltalo tal cual en la tarjeta <b>Usuarios de Coursebox</b>.',
    ],
    ojo: ['No lo abras ni lo guardes en Excel antes de subirlo: Excel cambia los acentos y los ceros.',
      'Debe traer las columnas Firstname, Lastname, Email, Empresa o Dependencia y Puesto. Si empresa y puesto vienen vacíos, el portal conserva los que ya capturaste.'] },
  { k: 'reporte', t: 'Reporte de avance de los cursos', archivo: 'all-courses_report_AAAA-MM-DD.csv', admin: true,
    donde: '<a href="#horas/actualizar">Horas › Actualizar</a>', cuando: 'Cada semana y antes de preparar un informe.',
    pasos: [
      `Entra a <b>${CB}</b> con tu cuenta de administrador.`,
      'Abre la pestaña <b>Informes</b> y haz clic en el botón de descarga (la flecha hacia abajo sobre una bandeja).',
      'Se descarga un archivo llamado <code>all-courses_report_</code> con la fecha.',
      'En el portal ve a <b>Horas › Actualizar</b>, súbelo y publícalo.',
    ],
    ojo: ['Inscritos, avance, terminados y horas de todo el portal salen de este reporte: la API de Coursebox no los entrega.',
      'La fecha del nombre del archivo es la que se muestra como “Avance de Coursebox al…”.'] },
  { k: 'fichas', t: 'Fichas técnicas', archivo: 'PDF del curso o ficha en Word (.docx)',
    donde: '<a href="#fichas">Fichas técnicas</a>', cuando: 'Cuando un curso se crea o cambia en Coursebox.',
    pasos: [
      'Lo más rápido (Administrador): en Fichas técnicas usa <b>Crear fichas desde Coursebox</b> para todas las pendientes, o <b>Llenar desde Coursebox</b> dentro de una ficha. No necesitas archivos.',
      'Si prefieres el PDF: en Coursebox abre el curso, expórtalo en PDF y suéltalo en Fichas técnicas. El portal toma nombre, código, objetivos y temario.',
      'Si ya tienes la ficha en Word con el formato oficial, suéltala igual: se guarda directo.',
      'Revisa la ficha, completa lo que falte y dale <b>Guardar ficha</b>.',
    ],
    ojo: ['Las fichas creadas desde Coursebox quedan “Por revisar” hasta que alguien las abre y las guarda.',
      'El perfil de participantes se llena con los puestos de Cursos › Dirigido a: captúralos antes y la ficha sale más completa.'] },
  { k: 'altas', t: 'Alta de personal en Coursebox', archivo: 'Plantilla_Alta_Capacitacion_ASUR.xlsx → CSV de importación',
    donde: '<a href="#altas">Altas en Coursebox</a>', cuando: 'Cuando una empresa envía su plantilla.',
    pasos: [
      'Cada empresa llena la plantilla <b>Plantilla_Alta_Capacitacion_ASUR.xlsx</b> (ver el Instructivo de Alta Inicial).',
      'Suelta una o varias plantillas en <b>Altas en Coursebox</b> y corrige lo que marque la columna Validación.',
      'Descarga el <b>CSV de importación</b>.',
      `En <b>${CB}</b>, abre la pestaña <b>Usuarios</b>, elige la opción de importar y sube ese CSV.`,
      'Al terminar, exporta la lista de usuarios y súbela en Fuentes de datos para que el portal tenga a las personas nuevas.',
    ],
    ojo: ['No abras el CSV en Excel antes de importarlo.'] },
];

export const AUTO = { t: 'Lo que se actualiza solo', pasos: [
  'Cada mañana a las 6:00 el portal consulta el catálogo de Coursebox, borradores incluidos: estado, horas, inscritos y fecha del último cambio de cada curso.',
  'En la misma consulta trae los canales de Coursebox (los grupos) con sus miembros: se ven en <a href="#grupos">Grupos</a>, en el filtro de Personas y como destinatarios en Correos.',
  'Con eso avisa en Inicio de diferencias con el catálogo, de cursos que cambiaron después de su ficha y pasa a “En Coursebox” los cursos planeados que ya se crearon allá.',
  'No trae el avance de las personas ni la lista de usuarios: esos siguen llegando con los archivos de arriba.',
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

// página de Ayuda: todos los instructivos juntos
export default function ayuda(el, admin) {
  const gs = GUIAS.filter(g => admin || !g.admin);
  el.innerHTML = `<div class="page-title"><div><h2>Ayuda</h2><p class="lead">Cómo se alimenta el portal: qué archivos se cargan, de dónde salen y cada cuánto. Cada carga tiene además su instructivo junto al botón.</p></div></div>
    ${admin ? `<div class="panel-s"><h2>Resumen</h2><div class="tw"><table class="guia-res"><thead><tr><th>Dato</th><th>Archivo</th><th>Dónde se carga</th><th>Cada cuánto</th></tr></thead><tbody>
      ${GUIAS.map(g => `<tr><td><a href="#ayuda/${g.k}">${esc(g.t)}</a></td><td>${esc(g.archivo)}</td><td>${g.donde}</td><td>${esc(g.cuando)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${gs.map(g => `<section class="panel-s guia-sec" id="g-${g.k}"><h2>${esc(g.t)}</h2>${cuerpo(g)}</section>`).join('')}
    <section class="panel-s guia-sec"><h2>Cursos en Coursebox y cursos planeados</h2><ol class="guia-pasos">
      <li><b>En Coursebox:</b> cursos que ya existen en la plataforma. Son los que cuentan en Inicio, Aprobación y Fichas técnicas.</li>
      <li><b>Planeados:</b> cursos de la Matriz que todavía no se crean en Coursebox, ni siquiera como borrador (el backlog). Se ven en <a href="#cursos?v=planeados">Cursos › Planeados</a>.</li>
      <li>Cuando el Experto crea el curso en Coursebox, la consulta de la mañana lo detecta y el curso pasa solo a “En Coursebox”, donde sigue el flujo de aprobación.</li></ol></section>
    ${admin ? `<section class="panel-s guia-sec"><h2>${esc(AUTO.t)}</h2><ol class="guia-pasos">${AUTO.pasos.map(p => `<li>${p}</li>`).join('')}</ol></section>` : ''}`;
  const m = /#ayuda\/(\w+)/.exec(location.hash); if (m) el.querySelector('#g-' + m[1])?.scrollIntoView({ block: 'start' });
}
