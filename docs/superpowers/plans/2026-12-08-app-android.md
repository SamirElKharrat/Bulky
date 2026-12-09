# Bulky en Android (0.5.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an Android `.apk` of Bulky with every desktop screen, native Google sign-in, Drive sync with the phase-2 rules, card photos downloaded on first open, and release it from GitHub.

**Architecture:** The same Tauri 2 app is built for Android. Desktop-only Rust pieces are split with `cfg(target_os = "android")`: the keyring session, the loopback sign-in and browser opening. A small local Tauri plugin in Kotlin wraps Google's `AuthorizationClient` and gives Rust an access token; every Drive call stays in `google.rs`. Card photos come from the existing `cards-pack.zip` release asset, unzipped into the app data folder and served through Tauri's asset protocol.

**Tech Stack:** Tauri 2 (Android), Rust (`ureq`, `zip`, `sha2`), Kotlin (`play-services-auth`), React 18 + TypeScript, Vitest + jsdom, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-08-app-android-design.md`. The spec it builds on is `docs/superpowers/specs/2026-12-08-sincronizar-google-drive-design.md`.

## Estado de la ejecución (se actualiza sobre la marcha)

| Tarea | Estado |
|---|---|
| 0. Android y firma | ✅ Hecha. SDK en `%LOCALAPPDATA%\Android\Sdk`, NDK 30.0.16248370, `ANDROID_HOME`/`NDK_HOME` de usuario. Windows necesita el Modo de desarrollador (enlaces simbólicos). |
| 1. Piezas de escritorio | ✅ Hecha y probada en el móvil (enlaces al navegador, «Guardar como»). |
| 2. «Salir» solo en este aparato | ✅ Hecha. |
| 3. Entrar con Google en Android | ✅ Hecha y probada (entra y carga la colección del PC). |
| 4. Fotos al abrir por primera vez | ✅ Hecha y probada (descarga con barra de progreso, funciona en modo avión, reinstalar no las vuelve a bajar). Sin internet y con fotos ya instaladas no avisa de nada. |
| 5. Sincronizar al salir y volver | ✅ Hecha (pruebas automáticas). La prueba real «cambio en el móvil → salgo → aparece en el PC» queda para la tarea 8. |
| 6. Botón atrás | ✅ Hecha antes de tiempo (lo pidió el dueño) y probada. |
| 7. Publicar 0.5.0 | ✅ Hecha. `.apk` firmada compilada en local y probada en el móvil. Trabajo «android» en `release.yml`, botón en la web, versión 0.5.0 y novedades. |
| 8. Prueba completa en el móvil | ⏳ Dueño, con la `.apk` firmada. Añadida: «cambio en el móvil → salgo de la app → aparece en el PC». |

**Revisión final (revisor independiente):** arreglados los 3 importantes: el botón atrás no cerraba los menús ⋮; sin internet el móvil decía «Vuelve a entrar con Google»; una descarga de fotos a medias de un paquete viejo se seguía con uno nuevo. Quedan 7 menores apuntados para después (por ejemplo: recuperar las fotos si la app se cierra justo al cambiarlas, y fijar `ubuntu-24.04` en el trabajo de fotos).

**Cambios respecto al plan (decididos durante la ejecución):**

- **Asset protocol:** activado también en `tauri.conf.json` (escritorio), no solo en Android: `tauri-build` rechaza la feature `protocol-asset` si la configuración base no lo activa. En el PC esa carpeta no existe.
- **`.gitignore`:** `src-tauri/gen` pasa a `src-tauri/gen/schemas`, para que el proyecto de Android (con la firma y el plugin de Kotlin) vaya a git.
- **Botón atrás (tarea 6):** usa `onBackButtonPress` nativo de Tauri (`@tauri-apps/api` ≥ 2.13) en vez de entradas de historial: el WebView de Android se salta las entradas creadas sin tocar la pantalla y sacaba de la app. En la primera pantalla pide **dos pulsaciones** para salir (aviso «Pulsa atrás otra vez para salir», 2 s). Permiso `core:app:allow-exit` en `capabilities/android.json`.
- **`download()`** devuelve `Promise<string | null>` (dónde se guardó), porque el mensaje de la copia lo necesita.
- **Entrar con Google:** sin crate de plugin aparte. `GoogleAuthPlugin.kt` vive en `src-tauri/gen/android/app/…/mobile/` y se registra desde `google.rs` (módulo `android`) con un plugin Tauri mínimo `google-auth`. `play-services-auth` 22.0.0. Dos clientes de Android en Google Cloud (clave de pruebas y clave publicada), apuntados en `docs/google-cloud.md`.
- **Fotos (tarea 4):** el zip publicado (`release.yml`) contiene `cards/` y `data/local-images.json`; el mapa se lee de `<pack>/data/local-images.json`. No hace falta añadir la dirección de releases a `ALLOWED`: la descarga del paquete usa su propio cliente HTTP.
- **Paquete de fotos reproducible:** el trabajo `fotos` de `release.yml` ahora crea el zip con fechas y orden fijos (`touch -d`, `sort`, `zip -X -D`). Si no, la huella cambiaba en cada versión y todos los móviles volverían a bajar 130 MB. La primera versión con este cambio sí cambiará la huella una vez.
- **Sin internet con fotos ya instaladas:** no sale el aviso de error; se siguen usando las que hay.
- **Botón «Descargar» de actualizaciones:** no hacía falta tocar `updates.ts`: ya usa `openExternal` → `open_url`, que en Android abre el navegador.
- **Versiones de Tauri igualadas a 2.12:** `@tauri-apps/cli` 2.1.0 → 2.12.6 y `@tauri-apps/api` → ~2.12.5 (el `tauri` de Rust más nuevo es 2.12.7). Con la 2.1.0 Android veía la app como «1.0»; ahora sale 0.5.0 (código 5000, calculado solo a partir de la versión).
- **Icono de Android:** la rana sobre fondo blanco (antes salía el de ejemplo de Tauri). Solo se cambiaron los iconos de `gen/android/…/res/mipmap-*`.
- **Extras pedidos por el dueño:** Noticias adaptada al móvil y punto de «sin leer» al lado del texto; en pantallas táctiles ningún cuadro de texto se enfoca solo (no salta el teclado); el nombre del aparato ya no se rellena solo al borrarlo (en Android, por defecto «Móvil»).

## Global Constraints

- Zero cost. No Google Play; the `.apk` is published on GitHub Releases.
- Android identifier: `app.bulksort.mobile`, set only in `src-tauri/tauri.android.conf.json`. Never change the desktop `identifier` (`app.bulksort.desktop`).
- Secrets never go in git: the Google client secret (`src-tauri/google-secret.txt`), the signing key (`*.jks`, `*.keystore`) and `src-tauri/gen/android/keystore.properties`.
- Sync rules, file format (`sync: 1`) and loading screen are the phase-2 ones in `src/core/sync/`. Do not fork them per platform.
- «Salir» only forgets the session on the device where it is pressed, on both platforms. Never call Google's revoke endpoint.
- Photos: `https://github.com/SamirElKharrat/Bulky/releases/latest/download/cards-pack.zip` plus `cards-pack.json` (`{version, count, bytes, sha256}`). They are unzipped into `<app data>/cards-pack/` and never bundled in the Android build.
- UI copy in Spanish, with every new `t()` string in `src/i18n/en.json`, `fr.json` and `zh.json`; `node scripts/i18n-check.mjs` must report 0 missing and 0 unused. Edit the JSON files as text: keep LF and their key order.
- Version **0.5.0** in `package.json`, `package-lock.json` (2 places), `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock`, with a CHANGELOG entry in `src/core/updates.ts`.
- The owner makes every commit. Executors never run `git commit`; the "Commit" step of each task means "stop with the tree ready to commit".
- Never stop the owner's dev server on port 5173. Browser checks use the `bulky-pruebas` config on port 5175.

## Review Focus

1. **The phone sleeps, or the app is swiped away, mid-upload.** Nothing local is lost: `dirty` stays true and the next open uploads. Pinned by a test in Task 5.
2. **The photo download is cut, or the file is corrupt.** A wrong sha256 never gets unzipped; the app keeps working with internet images and retries later. Pinned by a test in Task 4.
3. **The access token expires while the app is in the background** (after more than an hour). The next sync gets a new one silently; the user only sees "Vuelve a entrar con Google" if Google really needs them. Pinned by a test in Task 3.
4. **The Android back button with a window open.** It closes the window and does not leave the app. Pinned by a test in Task 6.
5. **«Salir» on the phone while the PC is signed in.** The PC keeps syncing. Pinned in Task 2 (no revoke call), and checked manually in Task 8.

---

### Task 0: Prepare Android and the signing key

The owner does steps 1–2 on their PC, because they are big downloads and settings of their own. The executor does the rest.

**Files:**
- Create: `src-tauri/gen/android/` (generated by `tauri android init`)
- Create: `src-tauri/tauri.android.conf.json`
- Modify: `.gitignore`
- Modify: `src-tauri/gen/android/app/build.gradle.kts` (signing)

- [ ] **Step 1 (owner): Install Android Studio.** In SDK Manager, install the Android SDK Platform (latest stable API), Build-Tools, Command-line Tools and the NDK (Side by side). Set the user environment variables `ANDROID_HOME` (`%LOCALAPPDATA%\Android\Sdk`) and `NDK_HOME` (`%ANDROID_HOME%\ndk\<version>`). `JAVA_HOME` already points to JDK 17.
- [ ] **Step 2 (owner): Create the signing key**, once, outside the repo, and keep a copy somewhere safe:
  `keytool -genkeypair -v -keystore %USERPROFILE%\bulky-android.jks -keyalg RSA -keysize 2048 -validity 10000 -alias bulky`
- [ ] **Step 3:** `rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android`
- [ ] **Step 4:** Add `*.jks`, `*.keystore` and `src-tauri/gen/android/keystore.properties` to `.gitignore`.
- [ ] **Step 5:** Create `src-tauri/tauri.android.conf.json` with `identifier: "app.bulksort.mobile"`, `build.beforeBuildCommand: "npm run build:android"`, and `app.security.assetProtocol: { "enable": true, "scope": ["$APPDATA/cards-pack/**"] }`. Add the `protocol-asset` feature to `tauri` in `Cargo.toml`.
- [ ] **Step 6:** `npx tauri android init`. Expected: `src-tauri/gen/android/` exists and no error.
- [ ] **Step 7:** In `gen/android/app/build.gradle.kts`, add a `release` signing config that reads `keystore.properties` (`storeFile`, `password`, `keyAlias`). This is the Tauri "Android code signing" pattern. Write `keystore.properties` pointing at the owner's `.jks`.
- [ ] **Step 8:** `npx tauri android dev` with the owner's phone connected over USB, with USB debugging on. Expected: Bulky opens on the phone with the desktop data screen. There is no data yet; that is normal.
- [ ] **Step 9:** `git status` shows no `.jks` and no `keystore.properties`. Commit point: "Android: proyecto generado y firma".

### Task 1: Split the desktop-only pieces by platform

**Files:**
- Create: `src/core/platform.ts`, `src/core/platform.test.ts`
- Modify: `src/core/news.ts:24`, `src/core/prices.ts:121`, `src/core/updates.ts:72`, `src/core/sync/engine.ts:26`, `src/ui/SyncSection.tsx:7` (use `platform.ts`)
- Modify: `src/core/exporters.ts:29` (`download`)
- Modify: `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs` (`open_browser`, `save_file`, plugins)
- Modify: `src-tauri/capabilities/default.json`

**Interfaces:**
- Produces: `isTauri(): boolean` and `isAndroid(): boolean` in `src/core/platform.ts`. `isAndroid` = `isTauri() && /Android/i.test(navigator.userAgent)`.
- Produces: `download(filename, content, type): Promise<void>`. In Tauri it calls `invoke("save_file", { name, content })`; in the browser it keeps the `<a download>` path. Callers already ignore the return value, so making it async is safe; `await` it where a message follows.
- Produces (Rust): `open_browser(app: &AppHandle, url: &str)`, implemented with `tauri-plugin-opener` on every platform. `save_file` accepts any extension and writes with `tauri-plugin-fs`, so that it also works with Android `content://` paths.

- [ ] **Step 1: Write the failing tests** in `platform.test.ts`:
  - `isAndroid()` is false without `__TAURI_INTERNALS__`.
  - It is false in Tauri on Windows (userAgent `Windows NT`).
  - It is true in Tauri with userAgent `Linux; Android 14`.
  - `download()` in Tauri calls `invoke("save_file", { name: "a.csv", content: "x" })`. Mock `@tauri-apps/api/core` with `vi.mock`.
- [ ] **Step 2:** `npx vitest run src/core/platform.test.ts`. Expected: FAIL, "Cannot find module './platform'".
- [ ] **Step 3: Implement.** Write `platform.ts`, replace the four local `isTauri` copies, and make `download` async with the Tauri branch.
- [ ] **Step 4: Rust.**
  - Move `keyring` to `[target.'cfg(not(target_os = "android"))'.dependencies]`, and put the keyring functions in `google.rs` behind the same `cfg`.
  - Add `tauri-plugin-opener = "2"` and `tauri-plugin-fs = "2"` and register both.
  - `open_url` and `sign_in` use the opener. Delete the `rundll32` / `open` / `xdg-open` code.
  - `save_file` sets its filter from the name's extension, writes through `app.fs()`, and returns `Some(name)` when it cannot show a path.
  - Add `"opener:default"` and `"fs:default"` to the capability.
- [ ] **Step 5:** Run `npm test`, `cargo test --manifest-path src-tauri/Cargo.toml` and `npx tauri android build --apk --debug --target aarch64`. Expected: all pass; the Android build compiles.
- [ ] **Step 6:** On the phone (`npx tauri android dev`):
  - Settings → «Hacer copia de seguridad» opens Android's "save as" and writes the file.
  - The collection's CSV export does the same.
  - «Novedades» → «Ver en GitHub» opens the browser.
- [ ] **Step 7:** Commit point: "Android: piezas de escritorio separadas por plataforma".

### Task 2: «Salir» only forgets this device

**Files:**
- Modify: `src-tauri/src/google.rs` (`google_sign_out`)
- Modify: `src/ui/SyncSection.tsx`, `web/privacidad.html`, `src/i18n/*.json`

**Interfaces:**
- Produces: `google_sign_out()`. Desktop forgets `KEY_REFRESH`, `KEY_EMAIL` and `ACCESS`. Android forgets `ACCESS`. There is no HTTP request.

- [ ] **Step 1: Write the failing test:** Rust `salir_no_llama_a_google`.
  - Extract `fn sign_out_requests() -> Vec<&'static str>`, the list of URLs `google_sign_out` will call.
  - Assert that it is empty.
  - Today it would contain the revoke URL.
- [ ] **Step 2:** `cargo test salir`. Expected: FAIL, missing function, or a non-empty list once it exists.
- [ ] **Step 3: Implement.** Delete the revoke call.
- [ ] **Step 4: Copy.**
  - Under «Salir» in SyncSection, add the hint «Solo en este aparato. Para quitarle el permiso a Bulky en todos: myaccount.google.com/permissions».
  - Make the same change in the «Borrar tus datos» list of `web/privacidad.html` and in its English summary.
  - Add translations.
- [ ] **Step 5:** `cargo test`, `npm test`, `node scripts/i18n-check.mjs`. Expected: pass, 0/0.
- [ ] **Step 6:** Commit point: "Salir solo desconecta este aparato".

### Task 3: Native Google sign-in on Android

**Files:**
- Create: `src-tauri/plugins/google-android/` (a local Tauri plugin: `Cargo.toml`, `src/lib.rs`, `src/mobile.rs`, `android/` with `build.gradle.kts` and `GoogleAuthPlugin.kt`, `permissions/`)
- Modify: `src-tauri/Cargo.toml` (path dependency, `cfg(target_os = "android")`)
- Modify: `src-tauri/src/google.rs`, `src-tauri/src/lib.rs`, `src-tauri/capabilities/default.json`
- Modify: `docs/google-cloud.md` (new section "Cliente de Android")

**Interfaces:**
- Produces (Kotlin → Rust): the plugin command `authorize { interactive: bool } -> { accessToken: String, scopes: [String] }`.
  - It uses `Identity.getAuthorizationClient(activity).authorize(...)` with `openid`, `email` and `https://www.googleapis.com/auth/drive.appdata`.
  - With `interactive = true` it launches the `PendingIntent` when `hasResolution()`.
  - With `false` it rejects with `"auth:needs-consent"` instead.
  - Depends on `com.google.android.gms:play-services-auth` (latest).
- Produces (Rust): on Android, `access_token()` calls `authorize(false)` when the cached token is missing or within 60 s of expiry. Assume 55 minutes of life: `AuthorizationResult` does not report expiry.
- Produces (Rust): on Android, `google_sign_in` calls `authorize(true)`, then gets the email from `GET https://openidconnect.googleapis.com/v1/userinfo` with the token. Returns the email, the same contract as desktop.
- Produces (Rust): on Android, `google_account()` returns `None`. The email lives in the store, as it already does.
- Consumes: the `retry_expired` and `api()` that already exist. A 401 empties `ACCESS`, so the retry asks Kotlin again.

- [ ] **Step 1: Write the failing tests** (Rust, platform-independent):
  - `email_de_userinfo`: `email_from_userinfo(r#"{"sub":"1","email":"a@b.c","email_verified":true}"#) == Some("a@b.c")`, and `None` for `{}`.
  - `token_caducado_pide_otro`: `needs_new_token(Some(now + 30 s), now) == true`, `needs_new_token(Some(now + 10 min), now) == false` and `needs_new_token(None, now) == true`. Also use `needs_new_token` in the desktop `access_token()`.
- [ ] **Step 2:** `cargo test userinfo caducado`. Expected: FAIL, missing functions.
- [ ] **Step 3: Implement** the two functions and the Android branches. Register the plugin only on Android.
- [ ] **Step 4:** `cargo test` and `npx tauri android build --apk --debug --target aarch64`. Expected: pass and it compiles.
- [ ] **Step 5 (owner):** Create the **Android** client in Google Cloud following the new section of `docs/google-cloud.md`:
  - package `app.bulksort.mobile`;
  - SHA-1 from `keytool -list -v -keystore %USERPROFILE%\bulky-android.jks -alias bulky`;
  - and also the debug SHA-1 from `%USERPROFILE%\.android\debug.keystore`, alias `androiddebugkey`, password `android`, so it works with `tauri android dev`.
- [ ] **Step 6:** On the phone: Settings → «Entrar con Google». Expected:
  - Google's account sheet appears.
  - After accepting, the email shows in Settings.
  - The loading screen appears and the PC's collection loads, or the conflict prompt shows if the phone already has data.
- [ ] **Step 7:** Commit point: "Android: entrar con Google nativo".

### Task 4: Card photos downloaded on first open

**Files:**
- Create: `src-tauri/src/cards_pack.rs`
- Create: `src/core/cardsPack.ts`, `src/core/cardsPack.test.ts`
- Create: `src/ui/CardsPackBanner.tsx`
- Create: `scripts/build-android.mjs`
- Modify: `package.json` (script `build:android`), `src-tauri/Cargo.toml` (`zip = "2"`), `src-tauri/src/lib.rs`
- Modify: `src/core/catalog.ts:34` (local image map), `src/App.tsx` (banner), `src/styles.css`, `src/i18n/*.json`

**Interfaces:**
- Produces (Rust): `cards_pack_status(app) -> { installed: Option<String>, dir: String }`. `installed` is the sha256 of the installed pack.
- Produces (Rust): `cards_pack_install(app, on_progress: Channel<{ done: u64, total: u64 }>) -> Result<String, String>`.
  - It downloads `cards-pack.json`; if its sha256 equals `installed`, it returns at once.
  - Otherwise it downloads the zip into `cards-pack.zip.part`, resuming with `Range` when the `.part` exists.
  - It checks the sha256 and, if it fails, deletes the `.part` and returns `Err("Las fotos se han descargado mal; se volverá a intentar.")`.
  - It unzips into `cards-pack.new/`, renames it to `cards-pack/` (the old one is deleted after), and writes `cards-pack/sha256.txt`.
  - Add `"https://github.com/SamirElKharrat/Bulky/releases/"` to `ALLOWED`.
- Produces (TS): `localImageMap(raw: Record<string,string>, dir: string, toUrl: (p: string) => string): Record<string,string>`. It maps `"/cards/X.webp"` to `toUrl(dir + "/cards/X.webp")`.
- Produces (TS): `useCardsPack` (zustand), `{ state: "idle" | "downloading" | "ready" | "error", done, total, error }`, and `ensureCardsPack()`. That function runs on Android at startup, after the catalog loads; it does nothing on desktop or web.
- Consumes: `isAndroid()` from Task 1.

- [ ] **Step 1: Write the failing tests.**
  - TS `localImageMap`: `{ "OGN-001": "/cards/OGN-001.webp" }` with dir `"C:/d/cards-pack"` and `toUrl = (p) => "asset://" + p` gives `{ "OGN-001": "asset://C:/d/cards-pack/cards/OGN-001.webp" }`.
  - TS `ensureCardsPack`: with an installed sha equal to the remote one, the mocked invoke is called only for `cards_pack_status` / `cards_pack_install` and the state ends `ready`; with an error, the state is `error` and the message is kept.
  - Rust `paquete_con_huella_mala_no_se_abre`: a small zip built in the test with a wrong sha256 is not unzipped and the `.part` is deleted. Use a helper `fn verify_and_unzip(part: &Path, sha: &str, dest: &Path) -> Result<(), String>`.
  - Rust `paquete_bueno_se_abre`: the right sha gives `dest/cards/a.webp` and `dest/sha256.txt`.
- [ ] **Step 2:** `npx vitest run src/core/cardsPack.test.ts` and `cargo test paquete`. Expected: FAIL, missing modules or functions.
- [ ] **Step 3: Implement** the Rust and TS pieces.
  - `catalog.ts`: on Android with the pack installed, read `local-images.json` from the pack with `convertFileSrc` and pass it through `localImageMap`. If it is not installed, use `{}`; the Riot CDN images then show, as today when a photo is missing.
  - `scripts/build-android.mjs`: run `vite build`, delete `dist/cards/` and write `dist/data/local-images.json` as `{}`.
- [ ] **Step 4: Banner.**
  - While `downloading`: a fixed strip above the tab bar, «Descargando fotos de las cartas… {pct}%», with a progress bar.
  - On `error`: «No se pudieron descargar las fotos.» with «Reintentar».
  - On `ready`: hidden. When it finishes, the catalog reloads its image map without restarting.
- [ ] **Step 5:** Run `npm test`, `cargo test`, `node scripts/i18n-check.mjs` and `npm run build:android`. Expected: pass, and `dist/` has no `cards/`.
- [ ] **Step 6:** On the phone:
  - First open: the banner shows its progress and the photos appear afterwards.
  - Airplane mode, then reopen: the photos are still there.
  - Reinstalling the same `.apk` does not download them again.
- [ ] **Step 7:** Commit point: "Android: fotos de las cartas al abrir por primera vez".

### Task 5: Sync when leaving and returning to the app

**Files:**
- Modify: `src/core/sync/engine.ts` (`startSync`)
- Modify: `src/core/sync/engine.test.ts`

**Interfaces:**
- Produces:
  - `document` `visibilitychange` → `hidden`, signed in and `dirty`: `syncNow("close")`.
  - `visibilitychange` → `visible`: the same 30 s throttled `"focus"` path.
  - The Tauri `onCloseRequested` handler stays desktop-only (`!isAndroid()`).

- [ ] **Step 1: Write the failing tests.**
  - `al pasar a segundo plano con cambios, los sube`:
    - Call `startSync()`. Use local data with `dirty: true` and the same rev and hash as Drive.
    - Set `document.visibilityState` to `"hidden"` with `Object.defineProperty` and dispatch `visibilitychange`.
    - Await `syncNow`'s promise (expose it from the handler, or flush with `await vi.waitFor`).
    - Expect Drive `rev` + 1 and `dirty: false`.
  - `si se corta al pasar a segundo plano, no se pierde nada`:
    - Same set-up, with Drive `write` throwing `"network: x"`.
    - Expect `dirty: true` and the local entries unchanged.
  - `al volver a la app, comprueba Drive`:
    - Set `visible` after 31 s using `vi.setSystemTime`.
    - Expect a `meta()` call.
- [ ] **Step 2:** `npx vitest run src/core/sync/engine.test.ts`. Expected: 3 FAIL.
- [ ] **Step 3: Implement.** Remove the listener in the function `startSync` returns.
- [ ] **Step 4:** `npm test`. Expected: all pass.
- [ ] **Step 5:** Commit point: "Sincronización al salir y volver a la app".

### Task 6: Android back button

**Files:**
- Create: `src/core/back.ts`, `src/core/back.test.ts`
- Modify: `src/App.tsx` (`go`, view history)

**Interfaces:**
- Produces: `installBackButton(opts: { goBack: () => boolean })`. It returns an uninstall function. Call it only when `isAndroid()`.
  - It pushes one sentinel `history.pushState` entry.
  - On `popstate`:
    - If `.overlay`, `.mcard` or an open menu exists, it sends a `keydown` `Escape` to `document.activeElement ?? document.body` (bubbling) and pushes the sentinel again. Every window already closes on Escape.
    - Otherwise, if `goBack()` returns true, it pushes the sentinel again.
    - Otherwise it does nothing, so Android leaves the app.
- Consumes: App keeps a stack of previous `View`s in `go()`; `goBack()` pops it.

- [ ] **Step 1: Write the failing tests** (jsdom):
  - `atrás con una ventana abierta la cierra`: add `<div class="overlay">` with a keydown listener; dispatch `popstate`. Expect one Escape and `history.length` not going down.
  - `atrás sin ventanas vuelve a la pantalla anterior`: `goBack` mocked to return true. Expect it called.
  - `atrás en la primera pantalla deja salir`: `goBack` returns false. Expect no new `pushState`.
- [ ] **Step 2:** `npx vitest run src/core/back.test.ts`. Expected: FAIL, missing module.
- [ ] **Step 3: Implement** `back.ts` and the view stack in App.
- [ ] **Step 4:** Run `npm test`. On the phone, check:
  - Back with Settings open closes it.
  - Back from Mazos goes to the previous screen.
  - Back on Inicio leaves the app.
- [ ] **Step 5:** Commit point: "Android: botón atrás".

### Task 7: Publish 0.5.0

**Files:**
- Modify: `.github/workflows/release.yml` (new `android` job)
- Modify: `web/index.html` («Descargar para Android» button and the "fuentes desconocidas" line)
- Modify: `docs/google-cloud.md` (keep a copy of the key; the GitHub secrets)
- Modify: the version files from Global Constraints and `src/core/updates.ts` (CHANGELOG `0.5.0`)
- Modify: `src/core/updates.ts`: on Android, «Descargar» opens the release page with the opener (same `url`)

**Interfaces:**
- Consumes the GitHub secrets the owner creates:
  - `ANDROID_KEYSTORE_BASE64` (the `.jks` in base64);
  - `ANDROID_KEYSTORE_PASSWORD`;
  - `ANDROID_KEY_ALIAS` (`bulky`);
  - the existing `BULKY_GOOGLE_SECRET`.

- [ ] **Step 1: The Android job** on `ubuntu-latest`, `needs: compilar`:
  - `actions/checkout@v7`, `actions/setup-node@v7`, `actions/setup-java` (temurin 17), `android-actions/setup-android`, the NDK, and the Rust target `aarch64-linux-android`.
  - `npm ci`.
  - Decode the keystore and write `keystore.properties`.
  - `npx tauri android build --apk --target aarch64`.
  - Rename the result to `Bulky_<version>_android.apk`.
  - `gh release upload "v<version>"`.
  - Rename and upload in the same `run` block.
- [ ] **Step 2: Copy.**
  - CHANGELOG `0.5.0`:
    - `N("Bulky en Android: tu colección en el móvil")`
    - `N("Entra con Google en el móvil y sincroniza con el PC")`
    - `N("Fotos de las cartas sin internet")`
    - `N("Salir solo desconecta ese aparato")`
  - The web button and line.
  - Translations.
- [ ] **Step 3:** Run `npm test`, `cargo test`, `node scripts/i18n-check.mjs`, `npm run build`, `npm run build:web` and `npx tauri android build --apk --target aarch64` (signed). Expected: all pass, and the `.apk` is signed (`apksigner verify` passes).
- [ ] **Step 4:** Commit point: "0.5.0: Bulky en Android".

### Task 8: Test on a real phone (owner, with the signed `.apk`)

- [ ] Run the 7 checks under «Cómo se prueba» in the spec, in order. Note any failure as a new issue before release.

---

## Execution notes

- Tasks 0 and 3 have owner steps (Android Studio, the key, the Google Cloud Android client). The executor stops there and asks; they are external setup, not code.
- Tasks 1 → 6 depend on Task 0. Tasks 2, 4, 5 and 6 are independent of each other once Task 1 is done. Task 3 depends on Task 2 (sign-out shape). Task 7 is last.
