# Control de horas de capacitación · GOLA Cancún

Consulta de horas de capacitación a partir del reporte de todos los cursos de Coursebox.

- **Entrar:** correo @asur.com.mx y contraseña. La primera vez (o si olvidas la contraseña), un administrador te genera un código en Usuarios y lo usas en “Tengo un código” para crear tu contraseña. No se envían correos.
- **Actualizar (administradores):** pestaña Actualizar → sube el CSV `all-courses_report_*.csv` → revisa las duraciones → Publicar. Funciona desde cualquier equipo; no hace falta GitHub.
- **Usuarios (administradores):** agrega o quita correos y elige el perfil Consulta o Administrador. Siempre queda al menos un administrador.

Los datos y los usuarios viven en Supabase (proyecto `aepiqogklpqkfjicwqlx`). El esquema y los permisos están en `supabase/esquema.sql` y `supabase/acceso-con-codigo.sql` (ejecutar en ese orden); la clave que aparece en la página es la publicable, pública por diseño. Nunca subas aquí el CSV, el Excel ni la clave secreta.
