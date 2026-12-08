# Portal de Gestión de Capacitación · GOLA Cancún

Un solo portal para la capacitación de la Gerencia de Operaciones Lado Aire. Usa el mismo acceso y el mismo Supabase que la app de Horas, que queda como un módulo más.

| Módulo | Qué hace |
|---|---|
| Inicio | Tablero: avance de inscripciones, flujo de aprobación, cursos con más inscritos, pendientes, inscripciones por mes y actividad reciente. |
| Cursos | Catálogo con estado en Coursebox, horas, flujo de aprobación y puestos destinatarios. El estado se lee de Coursebox; la duración se edita en la tabla o en el detalle del curso. |
| Aprobación | Experto envía → Gerente revisa con el checklist (aprueba o devuelve) → Administrador verifica y publica. Registro con búsqueda. |
| Fichas | Lee el PDF que exporta Coursebox o una ficha ya hecha en Word (.docx) y genera el .docx con el formato oficial (`plantillas/ficha_tecnica.docx`). |
| Personas | Usuarios de Coursebox con empresa, puesto, avance y cursos pendientes por su puesto. Grupos de personas para filtrar y enviar correos. |
| Altas | Junta plantillas de empresas, valida y genera el CSV de importación de Coursebox, con contraseña genérica opcional (no se guarda). |
| Correos | Tipos de correo con el diseño de difusión y logos; se copian a Outlook o se descargan como borrador .eml con destinatarios en CCO. |
| Horas | La app de Horas (`horas.html`) embebida con la misma sesión. |
| Configuración | Fuentes de datos (Matriz de Cursos y exporte de usuarios), datos generales, áreas y puestos, valores de fichas, diseño de correos y contactos, usuarios, permisos y respaldo. |

## Puesta en marcha
1. En Supabase → SQL Editor: `supabase/esquema.sql`, `acceso-con-codigo.sql`, `informes.sql` y `portal.sql`, en ese orden.
2. Se publica con GitHub Pages: `index.html` es el portal y `horas.html` la app de Horas.
3. Como administrador, en Configuración → Fuentes de datos carga la Matriz de Cursos y el exporte de usuarios; asigna perfiles y áreas en Configuración → Usuarios.

**Modo demostración:** ya no está disponible en el portal. Solo la versión local sin internet (`herramientas/version_local/crear_version_local.py`) lo enciende al generarse.

**Prueba local:** `python3 ../herramientas/servidor_local.py` y abre http://localhost:8765/ (entra con tu cuenta).

El sitio anterior de Horas quedó respaldado en la etiqueta `horas-antes-del-portal`.

Nunca subas aquí CSV, Excel de personal ni la clave secreta de Supabase. La clave que aparece en las páginas es la publicable, pública por diseño.
