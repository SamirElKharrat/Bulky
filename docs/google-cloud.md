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

## 5. Cliente de Android (para la app del móvil)

El móvil no usa el navegador: entra con la ventana de cuentas de Google del propio Android. Para eso Google necesita un cliente **de tipo Android** en el mismo proyecto, que reconoce la app por su nombre de paquete y por la huella de la clave con la que está firmada. No tiene secreto.

Crea **dos** clientes de Android, uno por cada clave (Google solo deja una huella por cliente):

1. En <https://console.cloud.google.com/> → **APIs y servicios → Credenciales → Crear credenciales → ID de cliente de OAuth**.
2. Tipo de aplicación: **Android**.
3. Nombre: `Bulky Android` (y `Bulky Android pruebas` para el segundo).
4. Nombre del paquete: `app.bulksort.mobile`.
5. Huella SHA-1:
   - **Pruebas** (las versiones que instalo desde el PC por cable): `20:6C:08:F1:E1:CF:10:15:2A:14:D9:39:93:7B:18:35:D3:A3:42:C7`. Sale de `%USERPROFILE%\.android\debug.keystore`.
   - **Publicada** (el `.apk` de GitHub): la de tu clave `bulky-android.jks`. Para verla, en PowerShell:

     ```powershell
     & "F:\Android Studio\jbr\bin\keytool.exe" -exportcert -alias bulky -keystore "$env:USERPROFILE\bulky-android.jks" -file "$env:TEMP\bulky.cer"; ((Get-FileHash "$env:TEMP\bulky.cer" -Algorithm SHA1).Hash -split '(..)' | ? { $_ }) -join ':'
     ```

     Te pide la contraseña de la clave y escribe la huella.
6. **Crear**. No hay que copiar nada: el ID de cliente de Android no se escribe en el código.

Los dos clientes tienen que estar en el **mismo proyecto** que el cliente de escritorio, con la misma pantalla de consentimiento y el permiso de Drive.

IDs de los clientes de Android ya creados (solo como referencia, no van en el código):

- `Bulky Android pruebas` (clave de pruebas): `544448937424-1l35i3kksj1er77e2gqgjsn1b54d71ql.apps.googleusercontent.com`
- `Bulky Android` (clave publicada `bulky-android.jks`): `544448937424-vmom5lihrq5jmemhinctkf67q7mhicrs.apps.googleusercontent.com`

## 6. Publicar la app de Android desde GitHub

La `.apk` se firma con `bulky-android.jks`. **Guarda una copia de ese archivo y de su contraseña fuera del PC** (por ejemplo en un gestor de contraseñas). Si se pierde, los móviles no podrán actualizar la app: habría que desinstalarla y crear otro cliente de Android en Google Cloud con la huella nueva.

En GitHub → el repositorio → Settings → Secrets and variables → Actions → New repository secret, crea:

| Nombre | Valor |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | el `.jks` en base64 (ver abajo) |
| `ANDROID_KEYSTORE_PASSWORD` | la contraseña de la clave |
| `ANDROID_KEY_ALIAS` | `bulky` |

Para sacar el base64 en PowerShell (lo copia al portapapeles, no lo pegues en ningún otro sitio):

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("ruta\a\bulky-android.jks")) | Set-Clipboard
```

Para compilar la versión firmada en tu PC, crea `src-tauri/gen/android/keystore.properties` (está en `.gitignore`):

```
keyAlias=bulky
password=…
storeFile=C:/ruta/a/bulky-android.jks
```

y ejecuta `npx tauri android build --apk --target aarch64`.
