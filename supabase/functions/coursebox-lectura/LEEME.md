# Prueba de la API de Coursebox (solo lectura)

La función `coursebox-lectura` consulta Coursebox **sin cambiar nada**: solo hace GET, solo responde a administradores del portal, enmascara correos, muestra como máximo 5 registros por lista y no guarda nada en Supabase.

## 1. Guardar las credenciales (lo haces tú; no las pegues en el chat ni en el código)
Supabase → tu proyecto → **Edge Functions → Secrets** → *Add new secret*:

| Nombre | Valor |
|---|---|
| `COURSEBOX_BASE_URL` | el dominio de tu portal de Coursebox, tal como lo abres en el navegador (p. ej. `https://my.coursebox.ai`), sin `/` al final. |
| `COURSEBOX_EMAIL` | el correo de la cuenta de Coursebox con la que entra la función. |
| `COURSEBOX_PASSWORD` | la contraseña de esa cuenta. |
| `COURSEBOX_API_KEY` | ya no hace falta: Coursebox no la acepta como token (401). Solo se usa si faltan correo y contraseña. |

La función entra a Coursebox con esa cuenta (`/auth/login`), obtiene el token y lo manda en el encabezado `X-Access-Token`. El token solo vive en memoria. **Si cambias la contraseña de esa cuenta en Coursebox, actualiza también `COURSEBOX_PASSWORD`.** Si tu Coursebox entra con el acceso de ASUR (SSO), la cuenta necesita una contraseña propia de Coursebox.

## 2. Desplegar la función
Edge Functions → **Deploy a new function → Via Editor**, nombre `coursebox-lectura`, pega el contenido de `index.ts` y despliega. Si ya existe, ábrela, reemplaza el código y vuelve a desplegar.

## 3. Probar
```
python3 ../herramientas/servidor_local.py
```
Abre http://localhost:8765/_prueba/coursebox.html, inicia sesión con tu cuenta de administrador y pulsa **Listar cursos**. Copia el id de un curso y prueba **Detalle del curso** e **Inscritos del curso**. La respuesta incluye el código HTTP de Coursebox (`status`).

## Si algo sale mal
- **403 «Solo administradores»**: tu perfil no es admin.
- **«Faltan los secrets»**: revisa los nombres del paso 1.
- **«Coursebox no aceptó el correo o la contraseña»**: revisa `COURSEBOX_EMAIL` y `COURSEBOX_PASSWORD` (o la cuenta usa SSO).
- **«no se encontró el token en la respuesta»**: la respuesta trae `campos_respuesta` (solo nombres de campos); pásaselos a quien mantiene la función para ajustarla.
- **404**: la ruta o el host no son los correctos.

Para retirar la prueba: borra la función en Edge Functions y, si quieres, el secret.

## Uso en el portal: Cursos → Comparar con Coursebox
El botón (solo Administrador) llama a esta función con `{ "accion": "catalogo" }`. La función prueba varias formas de listar cursos y usa la que trae más; devuelve solo datos del curso (id, nombre, estado, acceso, inscritos, horas), sin datos de personas.

Estado: `published` + acceso `public` → **Público**; `published` con otro acceso → **Restringido**; sin publicar → **Borrador**.

“Usar dato de Coursebox” y “Agregar al catálogo” solo cambian el catálogo del portal (queda en el historial del curso); **nunca escriben en Coursebox**.
