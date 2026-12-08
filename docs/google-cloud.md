# Configurar «Entrar con Google» (una sola vez, gratis)

Para que Bulky pueda guardar tus datos en tu Google Drive hace falta un proyecto de Google Cloud. Solo hay que hacerlo una vez. No cuesta nada y no hace falta poner tarjeta.

## 1. Crear el proyecto

1. Entra en <https://console.cloud.google.com/> con tu cuenta de Google.
2. Arriba, en el selector de proyectos, pulsa **Proyecto nuevo**. Ponle de nombre `Bulky` y pulsa **Crear**.
3. Con el proyecto elegido, ve a **APIs y servicios → Biblioteca**, busca **Google Drive API** y pulsa **Habilitar**.

## 2. Pantalla de consentimiento

Es lo que verá quien pulse «Entrar con Google».

1. Ve a **APIs y servicios → Pantalla de consentimiento de OAuth** (en la consola nueva se llama **Google Auth Platform → Branding / Audience / Data access**).
2. **Tipo de usuario: Externo.** Nombre de la app: `Bulky`. Correo de asistencia: el tuyo.
3. En **Permisos** (*Data access*) añade estos tres y ninguno más:
   - `openid`
   - `.../auth/userinfo.email`
   - `.../auth/drive.appdata`: «Ver y gestionar los datos de configuración propios de la app en tu Google Drive»
4. En **Audience**, pulsa **Publicar app** para pasarla a **En producción**.
   - Con estos permisos, que Google considera no sensibles, no hace falta que Google la revise.
   - Si la dejas en «Prueba», Google cierra la sesión cada 7 días.

## 3. Crear el cliente

1. Ve a **APIs y servicios → Credenciales → Crear credenciales → ID de cliente de OAuth**.
2. **Tipo de aplicación: App de escritorio.** Nombre: `Bulky escritorio`.
3. Google te da dos datos:
   - **ID de cliente**, que acaba en `.apps.googleusercontent.com`;
   - **Secreto del cliente**, que empieza por `GOCSPX-`.

## 4. Dónde va cada cosa

- **ID de cliente:** se escribe en `src-tauri/src/google.rs`, en `GOOGLE_CLIENT_ID`. No es secreto y puede ir en git.
- **Secreto del cliente:** nunca en git. Va en dos sitios:
  - **En tu PC:** crea el archivo `src-tauri/google-secret.txt` con el secreto dentro, solo eso. Ya está en `.gitignore`.
  - **En GitHub:** repositorio → **Settings → Secrets and variables → Actions → New repository secret**. Nombre: `BULKY_GOOGLE_SECRET`. Valor: el secreto. El workflow «Publicar versión» ya lo usa.

Después, reinicia `npm run tauri dev` para que se compile con el secreto.

## Probar

1. Abre Bulky y ve a **Ajustes → Cuenta y sincronización → Entrar con Google**. Se abre el navegador.
2. Elige tu cuenta y acepta. Verás «Ya puedes volver a Bulky».
3. En el otro PC, haz lo mismo con la **misma cuenta**. Como los dos tienen datos, te preguntará cuáles usar.

Si algún día quieres quitarle el acceso a Bulky: <https://myaccount.google.com/permissions> → Bulky → Quitar acceso.
