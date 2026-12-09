# Actualizaciones

## PC (Windows y Mac): botón «Actualizar» en Ajustes

La app del PC se actualiza sola desde Ajustes → Acerca de → «Actualizar». Descarga la versión nueva de la Release de GitHub, **comprueba que está firmada con nuestra clave** (si alguien la cambiara, no se instala), la instala y reinicia Bulky.

Cómo funciona:

- Al publicar, GitHub Actions firma los instaladores y sube a la Release `latest.json` y los archivos `.sig`.
- La app consulta `https://github.com/SamirElKharrat/Bulky/releases/latest/download/latest.json`.
- La clave **pública** va en `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`). La **privada** solo está en tu PC y en los secretos de GitHub.

Funciona a partir de la primera versión que lo trae: quien tenga una versión anterior tiene que instalar esa a mano una vez.

### Crear la clave (una sola vez)

En PowerShell, dentro de la carpeta del proyecto:

```powershell
npx tauri signer generate -w "$env:USERPROFILE\.tauri\bulky-updater.key"
```

Pide una contraseña: invéntala y guárdala en tu gestor de contraseñas. Crea dos archivos:

- `bulky-updater.key` → clave privada. **No la subas a git ni la compartas.** Guarda una copia fuera del PC: si se pierde, las apps instaladas no aceptarán actualizaciones firmadas con otra clave y habrá que reinstalar a mano.
- `bulky-updater.key.pub` → clave pública (va en `tauri.conf.json`).

### Secretos en GitHub

Settings → Secrets and variables → Actions → New repository secret:

| Nombre | Valor |
|---|---|
| `TAURI_SIGNING_PRIVATE_KEY` | el contenido entero de `bulky-updater.key` |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | la contraseña que pusiste |

Para copiar la clave al portapapeles:

```powershell
Get-Content "$env:USERPROFILE\.tauri\bulky-updater.key" -Raw | Set-Clipboard
```

### Compilar el PC en local

Como los instaladores se firman, `npx tauri build` necesita la clave. En la misma ventana de PowerShell:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content "$env:USERPROFILE\.tauri\bulky-updater.key" -Raw
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "…"
npx tauri build
```

## Android

No hay instalación automática fuera de Google Play: Android siempre pide confirmar. En Ajustes, «Descargar» baja directamente la `.apk` de la versión nueva; al abrirla se instala encima y se conservan la colección, la sesión y las fotos (porque todas las versiones van firmadas con `bulky-android.jks`, ver `docs/google-cloud.md`).
