# Fase 2 — Cuenta de Google y sincronización por Google Drive (Bulky 0.4.0)

Fecha: 2026-12-08 · Estado: borrador para aprobar

## Para qué

El dueño de Bulky quiere tener su colección igual en varios aparatos (primero dos PCs; en las fases 3 y 4, también el móvil Android) sin servidor propio y gratis. Se entra con Google y Bulky guarda los datos en la carpeta oculta de la app en el Drive del usuario (`appDataFolder`), que no ve el resto de archivos ni aparece en su Drive.

Esta fase se hace y se prueba solo en el escritorio (Tauri 2, Windows), entre dos PCs. El móvil solo tendrá que conectarse a lo mismo más adelante.

## Objetivos

- «Entrar con Google» opcional. Sin cuenta, Bulky funciona exactamente como ahora.
- Al abrir Bulky (y al volver a su ventana), si hay conexión y cuenta, mirar Drive **antes de que el usuario haga nada** y avisar si otro aparato tiene cambios más nuevos.
- Subir los cambios solos, a los pocos segundos de hacerlos.
- Sin conexión, la app funciona normal y sube los cambios al volver la conexión.
- Nunca perder datos en silencio: si los dos aparatos cambiaron cosas, preguntar cuál conservar y guardar la otra versión en Drive unos días.

## No objetivos (en esta fase)

- Sincronizar en el móvil (fase 4) ni hacer el inicio de sesión de Android.
- Juntar cambios de dos aparatos automáticamente (opción B, ver Enfoques).
- Sincronizar fotos propias (portadas de expansión, fotos de cartas, imagen de colección) y ajustes de aspecto (tema, color, tamaño de letra).
- Compartir datos entre cuentas distintas.

## Anti-objetivos (sería un fracaso aunque funcione)

- Que unas copias se dupliquen o desaparezcan sin que el usuario lo haya elegido.
- Que Bulky deje de abrirse o se quede bloqueado sin internet o si Google falla.
- Tener que montar o pagar un servidor.
- Que el usuario tenga que volver a entrar con Google cada semana.

## Restricciones

- Coste 0 €. Sin servidor ni base de datos propia.
- App Tauri 2 + React 18 + TypeScript; estado en zustand persistido en IndexedDB (`bulksort-v1`, versión 4).
- La interfaz está en español y traducida (en, fr, zh) con `t()`; todo texto nuevo se traduce (`node scripts/i18n-check.mjs --missing` debe dar 0).
- El usuario hace los commits él mismo.
- Permiso de Google: solo `drive.appdata` (no sensible según Google), más `openid email` para mostrar con qué cuenta has entrado.

## Enfoques considerados

- **A. Copia completa, gana la más reciente, con avisos (ELEGIDO por el usuario).** Cada aparato sube a Drive una copia entera de los datos y carga la de Drive si es más nueva. Al abrir se comprueba Drive antes de usar la app. Si los dos aparatos cambiaron cosas sin sincronizar, se pregunta cuál conservar y la otra se guarda en Drive. Es lo más simple y no puede duplicar copias la primera vez. Pega: en el caso raro de usar dos aparatos sin conexión, hay que elegir una versión (la otra no se pierde, queda guardada).
- **B. Copia completa + sumar las copias de cartas con los apuntes de la fase 1.** Nunca hay que elegir para las cartas, pero es más trabajo y la primera conexión necesita una pregunta especial para no duplicar. Se deja para la fase 4 si en el móvil sin conexión hace falta. Los apuntes se siguen guardando en cada aparato, pero no se suben a Drive en esta fase: hacer B supondrá ampliar el formato del archivo (por eso lleva el número de formato `sync`) y empezar a juntar desde una versión común.
- **Descartados antes:** Wi-Fi + QR (exige estar en la misma red), Supabase/Firebase (servicio de terceros con datos de todos en un sitio, pausas del plan gratis).

## Cómo funciona para el usuario

### Ajustes → «Cuenta y sincronización»
- Sin cuenta: texto corto («Guarda tu colección en tu Google Drive para tenerla igual en otros aparatos. Bulky solo ve su propia carpeta oculta.») y botón **Entrar con Google**.
- Con cuenta: el correo, «Última sincronización: hace 2 min», el nombre de este aparato (editable, por defecto el nombre del PC), **Sincronizar ahora** y **Salir**.
- Salir no borra nada de este aparato ni de Drive.

### Indicador
Junto a «Ajustes», un icono de nube pequeño con el estado: sincronizado · subiendo · cambios sin subir (sin conexión) · error (al pulsarlo abre Ajustes con el motivo). Sin cuenta no se muestra.

### Al abrir Bulky / al volver a su ventana
1. Si no hay cuenta o no hay conexión: nada, la app se usa normal.
2. Mira la versión de Drive (solo sus metadatos; es rápido).
3. Según el caso:
   - Drive igual que lo último que este aparato cargó o subió, y sin cambios locales → nada.
   - Sin cambios locales y Drive tiene una versión más nueva de otro aparato → **ventana que tapa la app** (no se puede usar detrás): «Hay cambios del *PC de casa* de hace 2 horas». Botón principal **Cargar ahora**. Se carga y desaparece.
   - Cambios locales y Drive no ha cambiado → se suben sin preguntar.
   - Cambios locales **y** Drive cambió desde otro aparato → **ventana de conflicto**: dos tarjetas, «Este aparato» y «*PC de casa*», cada una con fecha, número de copias, colecciones, mazos y listas de venta. Botón en cada una: **Quedarme con esta**. La otra se guarda en Drive como copia anterior (7 días) y se dice dónde recuperarla.
4. Mientras se comprueba, la app se ve pero con una capa «Comprobando cambios…»; si tarda más de 8 s (red lenta) se quita la capa y se sigue en segundo plano; si al terminar resulta que había cambios, sale la ventana igualmente.

### Primera vez que entras en un aparato
- Drive vacío → se sube lo de este aparato.
- Drive con datos y este aparato vacío (sin copias, sin mazos, sin listas) → se carga lo de Drive sin preguntar.
- Drive con datos y este aparato también con datos → la misma ventana de conflicto, con el texto «Ya tienes datos en este aparato y en tu Drive. ¿Cuáles quieres usar?». Nunca se juntan.

### Recuperar una versión anterior
En «Cuenta y sincronización», **Versiones anteriores**: lista de las copias guardadas en Drive (fecha y aparato) con **Recuperar**. Recuperar = cargar esa versión y subirla como la actual (la actual pasa a ser anterior).

## Qué se sincroniza

Se reutiliza la copia de seguridad completa (`src/core/backup.ts`, `makeBackup` / `applyBackup`) sin las partes de cada aparato:

| Se sincroniza | No se sincroniza |
|---|---|
| copias (`entries`), colecciones (sin su imagen), mazos, listas de venta, `cardColl`, perfil de precio, `shareBase` | `covers`, `cardImages`, `Collection.image`, tema, tamaño de letra, color, `lastLang`, `lastCollection`, `ops`, `deviceId`, `lastBatch` |

Al cargar una versión de Drive se sustituyen solo los campos sincronizados; lo que no se sincroniza se queda como estaba en este aparato (la imagen de cada colección se conserva por id). La carga se hace dentro de `withoutOps` para no apuntar como cambio propio lo que llega de fuera, y borra `lastBatch` (no se puede deshacer una carga).

## Diseño técnico

### Archivos en Drive (`appDataFolder`)
- `bulky-datos.json` — la versión actual:
  `{ app: "Bulky", sync: 1, rev, hash, savedAt, device: { id, name }, appVersion, data: <copia sin lo de cada aparato> }`.
  `hash` es una huella (SHA-256) de `data`; también se guarda en las propiedades del archivo de Drive (`appProperties`) para leerla sin descargarlo, junto con `rev`, `savedAt` y el nombre del aparato.
  `rev` es un número que sube de uno en uno con cada subida.
- `bulky-anterior-<rev>.json` — versiones sustituidas. Se borran las de más de 7 días al sincronizar (siempre se conserva al menos la más reciente).
- Tamaño esperado: decenas de KB (sin fotos).

### Estado local nuevo (persistido)
`sync: { account?: { email }, deviceName, rev: number | null /* rev de Drive que este aparato tiene */, hash: string | null, dirty: boolean, lastSyncAt: number | null, lastError?: string }`.
`rev` y `hash` pertenecen a la cuenta: al salir se borran (los datos de la app no), y al entrar se trata como primera vez. Así entrar con otra cuenta nunca se confunde con la anterior.
Sube la versión de persistencia a 5 con migración que añade `sync` vacío.

`dirty` se pone a `true` cuando cambia cualquiera de los campos sincronizados (comparando referencias en un `subscribe`, igual que el vigilante de `ops`), salvo durante una carga desde Drive. El perfil de precio vive en otro almacén (`useProfileStore`, localStorage), así que también se vigila.

La carga desde Drive usa su propia función (no `applyBackup("replace")`, que pisaría tema, color y fotos).

### Reglas al sincronizar
Con `remote` = metadatos de `bulky-datos.json` (o nada). Antes de la tabla: si `remote.hash` es igual a la huella de los datos locales, no hay nada que hacer salvo apuntar `rev`/`hash` y poner `dirty` a `false` (evita la ventana de conflicto cuando los dos lados ya son iguales, por ejemplo al volver a entrar).

| remote | local.rev | dirty | Acción |
|---|---|---|---|
| no existe | — | — | subir (rev 1) |
| rev == local.rev | | no | nada |
| rev == local.rev | | sí | subir (rev+1) |
| rev > local.rev (o local.rev null) | | no | aviso «Cargar ahora» (o cargar sin preguntar si este aparato está vacío) |
| rev > local.rev (o local.rev null) | | sí | ventana de conflicto |

Subir: justo antes se vuelve a leer `rev` de Drive; si cambió desde la comprobación, no se sube y se vuelve a aplicar la tabla. Si se sustituye una versión, primero se copia como `bulky-anterior-<rev>.json`.

Cuándo: al arrancar (tras cargar IndexedDB), al volver el foco a la ventana (como mucho cada 30 s), 5 s después del último cambio, al pulsar «Sincronizar ahora» y, si da tiempo, al cerrar. Sin conexión o con error, se reintenta en la siguiente ocasión; el error se guarda en `lastError` para el indicador.

### Inicio de sesión con Google (escritorio)
- Cliente OAuth de Google de tipo **«Desktop app»**, con PKCE y redirección a `http://127.0.0.1:<puerto libre>` (método recomendado por Google para Windows/macOS/Linux; `client_secret` es opcional con PKCE).
- Todo en Rust, en un módulo nuevo `src-tauri/src/google.rs`:
  - `google_sign_in`: abre un puerto local, abre el navegador del sistema (como `open_url`) con la URL de Google, espera la redirección (máx. 5 min), cambia el código por tokens con `ureq`, guarda el *refresh token* en el **Administrador de credenciales de Windows** (crate `keyring`) y devuelve el correo.
  - `google_sign_out`: revoca el token y lo borra.
  - `google_account`: correo si hay sesión.
  - `drive_meta`, `drive_download`, `drive_upload`, `drive_list_old`, `drive_delete`: llamadas a la API de Drive v3 sobre `appDataFolder`. El token de acceso nunca sale de Rust.
- La página que ve el usuario en el navegador al terminar dice «Ya puedes volver a Bulky» (en su idioma, o al menos en español e inglés).
- El *client ID* va en el código. Aunque la documentación de Google dice que `client_secret` es opcional con PKCE, en la práctica los clientes «Desktop app» suelen exigirlo, así que se planifica como necesario: se pasa en tiempo de compilación con una variable de entorno (`BULKY_GOOGLE_SECRET`; secreto de GitHub Actions en `release.yml` y archivo local fuera de git), nunca escrito en el repositorio. Google considera que este secreto no es confidencial en apps de escritorio; se mantiene fuera de git para que no lo marquen los avisos de secretos.
- Hasta que el usuario cree el proyecto de Google Cloud y pase el *client ID* y el secreto, el inicio de sesión y Drive no se pueden probar de verdad; la lógica de sincronización se construye y prueba antes con un Drive simulado.
- Las direcciones de Google se añaden a lo permitido en Rust solo para estos comandos (no a `fetch_url`).

### En la vista web de pruebas (Vite sin Tauri)
No hay sincronización: la sección de Ajustes dice que solo está en la app.

### Lo que tiene que hacer el usuario (una vez, gratis)
1. Crear un proyecto en Google Cloud, activar la API de Google Drive.
2. Pantalla de consentimiento: tipo externo, nombre Bulky, permisos `drive.appdata`, `openid`, `email`.
3. **Publicarla («En producción»)**: con solo permisos no sensibles no hace falta revisión de Google. Si se queda en «Prueba», Google caduca la sesión cada 7 días.
4. Crear un cliente OAuth «Desktop app» y pasar el *client ID* y el *client secret*.

## Versión
0.4.0 en los mismos archivos que la 0.3.0 (`package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`) y entrada en `CHANGELOG` (`src/core/updates.ts`) traducida.

## Pruebas
- Lógica de la tabla de reglas como función pura con pruebas (sin Google).
- Prueba manual entre dos PCs (o dos instalaciones con distinta carpeta de datos): primera conexión en los cuatro casos, aviso al abrir, subida tras cambiar, conflicto sin conexión, recuperar versión anterior, salir y volver a entrar, arrancar sin internet.

## Decisiones que he tomado yo (revisables)
- No sincronizar fotos propias ni aspecto, por tamaño y porque son de cada aparato.
- Ventana que tapa la app al haber cambios, con un tiempo máximo de 8 s para no bloquear con red lenta.
- Comprobar también al volver a la ventana, no solo al abrir.
- Guardar versiones anteriores 7 días.
- Indicador de nube junto a Ajustes.
- Refresh token en el Administrador de credenciales de Windows.
- Huella de los datos para no preguntar cuando los dos lados ya son iguales.
- Al salir de la cuenta se olvida la versión de Drive; los datos se quedan.
- Los apuntes no se suben a Drive en esta fase.
- El secreto de Google se trata como necesario y va fuera de git.

## Lo que queda para quien lo construya
Textos exactos y su traducción, diseño visual de las ventanas siguiendo el estilo actual, nombre por defecto del aparato, manejo de errores concretos de Google/Drive y cómo detectar que se cierra la app en Tauri.
