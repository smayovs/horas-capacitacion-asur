# Prueba de la API de Coursebox (solo lectura)

La función `coursebox-lectura` consulta Coursebox **sin cambiar nada**: solo hace GET, solo responde a administradores del portal, enmascara correos, muestra como máximo 5 registros por lista y no guarda nada en Supabase.

La clave sale de Coursebox (como Super Admin): **Settings → Integrations → Open API → API Key**. Si la regeneras con *Reset API Key*, la anterior deja de servir.

## 1. Guardar la clave (lo haces tú; no la pegues en el chat ni en el código)
Supabase → tu proyecto → **Edge Functions → Secrets** → *Add new secret*:

| Nombre | Valor |
|---|---|
| `COURSEBOX_API_KEY` | la clave de Coursebox |
| `COURSEBOX_BASE_URL` | el dominio de tu portal de Coursebox, tal como lo abres en el navegador (p. ej. `https://my.coursebox.ai`), sin `/` al final. |
| `COURSEBOX_AUTH` | *opcional*. Déjalo vacío: la función prueba primero `x-access-token` (el encabezado que documenta Coursebox) y luego otras formas. Cuando sepas cuál funciona, ponla aquí. |

## 2. Desplegar la función
Edge Functions → **Deploy a new function → Via Editor**, nombre `coursebox-lectura`, pega el contenido de `index.ts` y despliega.

## 3. Probar
```
python3 ../herramientas/servidor_local.py
```
Abre http://localhost:8765/_prueba/coursebox.html, inicia sesión con tu cuenta de administrador y pulsa **Listar cursos**. Copia el id de un curso y prueba **Detalle del curso** e **Inscritos del curso**. La respuesta dice qué forma de autenticación funcionó (`forma`) y el código HTTP de cada intento.

## Si algo sale mal
- **403 «Solo administradores»**: tu perfil no es admin.
- **«Faltan los secrets»**: revisa los nombres del paso 1.
- **401 en todos los intentos**: Coursebox no acepta la clave directamente como token. Su documentación también ofrece entrar con correo y contraseña (`/auth/login`) para obtener un token; eso requeriría guardar una contraseña de Coursebox como secret, así que conviene preguntar antes a soporte (support@coursebox.ai) si la API Key se puede usar sola.
- **404**: la ruta o el host no son los correctos.

Para retirar la prueba: borra la función en Edge Functions y, si quieres, el secret.
