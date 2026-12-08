# Sincronización con Google Drive (Bulky 0.4.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Optional "Entrar con Google" in the desktop app that keeps Bulky's data identical across devices through a single file in the user's Drive `appDataFolder`, warning before use when another device has newer data.

**Architecture:** Whole-snapshot sync, newest wins, with prompts (approach A). A pure decision function picks the action from (remote rev/hash, local rev/hash, dirty, local empty). A TypeScript engine runs it against a `DriveApi` interface; the real `DriveApi` calls Tauri commands in Rust that hold the Google tokens (OAuth PKCE + loopback, refresh token in the OS credential store). Tests run the engine against an in-memory `DriveApi`.

**Tech Stack:** Tauri 2, Rust (`ureq`, `keyring`, `sha2`, `base64`, `getrandom`), React 18, TypeScript 5.6, zustand 4 (persisted in IndexedDB), Vitest + jsdom + fake-indexeddb (new dev deps).

**Spec:** `docs/superpowers/specs/2026-12-08-sincronizar-google-drive-design.md`

## Global Constraints

- Cost 0 €; no server of our own.
- Without an account, or without internet, Bulky must behave exactly as today and never stay blocked.
- Google scopes: exactly `openid email https://www.googleapis.com/auth/drive.appdata`.
- Drive files live only in `appDataFolder`: current `bulky-datos.json`; replaced versions `bulky-anterior-<rev>.json`, deleted after 7 days except the newest one.
- File format: `{ app: "Bulky", sync: 1, rev, hash, savedAt, device: { id, name }, appVersion, data }`; `rev`, `hash`, `savedAt`, `deviceName` are also in the file's `appProperties`.
- Synced: `entries`, `collections` (without `image`), `decks`, `saleLists`, `cardColl`, `shareBase`, price profile. Not synced: `covers`, `cardImages`, `Collection.image`, `theme`, `textSize`, `accent`, `lastLang`, `lastCollection`, `ops`, `deviceId`, `lastBatch`.
- Access/refresh tokens never reach JavaScript. Client secret never committed: read at build time from env `BULKY_GOOGLE_SECRET` (GitHub secret) or from the gitignored file `src-tauri/google-secret.txt`.
- All UI text in Spanish through `t()`, translated in `src/i18n/{en,fr,zh}.json` (1-space indent); `node scripts/i18n-check.mjs --missing` must report 0 missing and 0 unused.
- Version 0.4.0 in `package.json`, `package-lock.json` (2 places), `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`; CHANGELOG entry in `src/core/updates.ts`.
- The user makes all git commits. "Checkpoint" steps mean: tests and `node node_modules/typescript/bin/tsc -p .` pass; do **not** commit.
- Never stop the user's dev server on port 5173; browser checks use the `bulky-pruebas` config (port 5175).

## Review Focus

1. **No internet / Google down at startup** → the "Comprobando cambios…" layer disappears within 8 s, the app is usable, `dirty` is kept and the indicator shows "sin subir". Test in Task 4.
2. **Access revoked or refresh token expired** → status `auth` with "Vuelve a entrar con Google", no crash, data untouched; signing in again resumes. Test in Task 4.
3. **Two devices upload at the same moment** → the second upload must not overwrite: the rev is re-read just before writing and the decision is re-run. Test in Task 4.
4. **Drive file from a newer Bulky (`sync` > 1) or unreadable JSON** → never applied; status `error` with "Actualiza Bulky" / "El archivo de Drive no se puede leer". Test in Task 4.
5. **App closed with changes not uploaded** → `sync.dirty` is persisted and those changes are uploaded (or conflict-checked) at next start. Test in Task 2 (persisted) and Task 4 (start with dirty).

---

### Task 1: Test setup and pure sync rules

**Files:**
- Modify: `package.json` (devDependencies `vitest`, `jsdom`, `fake-indexeddb`; script `"test": "vitest run"`)
- Create: `vitest.config.ts` (environment `jsdom`, `setupFiles: ["src/test-setup.ts"]`)
- Create: `src/test-setup.ts` (`import "fake-indexeddb/auto";`)
- Create: `src/core/sync/rules.ts`
- Test: `src/core/sync/rules.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface RemoteMeta { id: string; rev: number; hash: string; savedAt: string; deviceName: string }
  export interface LocalSyncInfo { rev: number | null; hash: string | null; dirty: boolean; empty: boolean; currentHash: string }
  export type Decision = "none" | "adopt" | "upload" | "loadSilently" | "askLoad" | "conflict";
  export function decide(remote: RemoteMeta | null, local: LocalSyncInfo): Decision;
  ```

- [ ] **Step 1: Install dev deps** — `npm i -D vitest@^2.1 jsdom@^25 fake-indexeddb@^6` (vitest 2.x works with the existing vite 5.4). Add the config, setup file and `test` script.

- [ ] **Step 2: Write the failing tests** (`rules.test.ts`), one `it` per row, with `R = (rev, hash="h2") => ({ id: "f", rev, hash, savedAt: "", deviceName: "PC" })` and `L = (p) => ({ rev: 3, hash: "h1", dirty: false, empty: false, currentHash: "h1", ...p })`:
  - `decide(null, L({}))` → `"upload"`
  - `decide(R(5, "h1"), L({ rev: 3, dirty: true }))` → `"adopt"` (remote hash equals `currentHash`, beats every other rule)
  - `decide(R(3), L({ hash: "h2", currentHash: "h2" }))` → `"adopt"`
  - `decide(R(3, "h9"), L({}))` → `"none"`
  - `decide(R(3, "h9"), L({ dirty: true, currentHash: "hx" }))` → `"upload"`
  - `decide(R(4), L({}))` → `"askLoad"`
  - `decide(R(4), L({ empty: true }))` → `"loadSilently"`
  - `decide(R(4), L({ dirty: true, currentHash: "hx" }))` → `"conflict"`
  - `decide(R(2), L({}))` → `"askLoad"` (remote rev lower than local is treated as "different", e.g. after restoring an old version elsewhere)
  - first time: `decide(R(1), L({ rev: null, hash: null }))` → `"conflict"`; `decide(R(1), L({ rev: null, hash: null, empty: true }))` → `"loadSilently"`

- [ ] **Step 3: Run** `npx vitest run src/core/sync/rules.test.ts` — Expected: FAIL (module not found).

- [ ] **Step 4: Implement `decide`** in `src/core/sync/rules.ts`. Order: no remote → upload; `remote.hash === local.currentHash` → adopt; `local.rev === remote.rev` → dirty ? upload : none; otherwise (different or null rev) → empty ? loadSilently : (dirty || local.rev === null) ? conflict : askLoad.

- [ ] **Step 5: Run** `npm test` — Expected: all PASS.

- [ ] **Step 6: Checkpoint** (tests + tsc pass; the user commits).

---

### Task 2: Synced snapshot, hash and persisted sync state

**Files:**
- Create: `src/core/sync/snapshot.ts`
- Modify: `src/core/store.ts` (new `sync` field and actions, persist `version: 5`, migration `version < 5`)
- Test: `src/core/sync/snapshot.test.ts`

**Interfaces:**
- Consumes: `useStore`, `withoutOps`, `DEFAULT_COLLECTION` from `store.ts`; `useProfileStore` from `prices.ts`.
- Produces:
  ```ts
  // snapshot.ts
  export interface SyncData { entries: Record<string, number>; collections: Omit<Collection, "image">[]; decks: Deck[];
    saleLists: SaleList[]; cardColl: Record<string, string>; shareBase: string; priceProfile: PriceProfile }
  export interface SyncFile { app: "Bulky"; sync: 1; rev: number; hash: string; savedAt: string;
    device: { id: string; name: string }; appVersion: string; data: SyncData }
  export const SYNC_FORMAT = 1;
  export function makeSyncData(): SyncData;
  export function applySyncData(d: SyncData): void;        // inside withoutOps; keeps local images/appearance; lastBatch = null
  export async function syncHash(d: SyncData): Promise<string>; // SHA-256 hex of stableStringify(d)
  export function stableStringify(v: unknown): string;       // JSON with object keys sorted, arrays in order
  export function isEmptyLocal(d: SyncData): boolean;        // no copies > 0, no decks, no sale lists
  export function summarize(d: SyncData): { copies: number; collections: number; decks: number; saleLists: number };
  // store.ts
  export interface SyncState { email: string | null; deviceName: string; rev: number | null; hash: string | null;
    dirty: boolean; lastSyncAt: number | null; lastError: string | null }
  // State gains: sync: SyncState; setSync: (p: Partial<SyncState>) => void
  ```

- [ ] **Step 1: Write the failing tests** (`snapshot.test.ts`), seeding the store with `useStore.setState(...)`:
  - `makeSyncData()` has no `covers`/`cardImages`/`theme` keys and its collections have no `image` key.
  - `applySyncData(x)` replaces entries/decks/saleLists/collections but keeps the local `theme`, `covers`, `cardImages`, and the local `image` of a collection with the same id; `lastBatch` becomes `null`; `ops` length is unchanged.
  - `await syncHash(a) === await syncHash(b)` when `b` has the same entries inserted in a different key order; differs when one copy count changes.
  - `isEmptyLocal` is true for a fresh store and false with one copy, one deck or one sale list.
  - persisted state: after `useStore.getState().setSync({ dirty: true })` and `await useStore.persist.rehydrate()`, `sync.dirty` is still `true` (Review Focus 5).
  - migration: `useStore.persist.getOptions().migrate!({ entries: {} }, 4)` returns an object whose `sync` equals `{ email: null, deviceName: "", rev: null, hash: null, dirty: false, lastSyncAt: null, lastError: null }`.

- [ ] **Step 2: Run** `npx vitest run src/core/sync/snapshot.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement** the store changes (default `sync` as in the migration test; bump `version` to 5) and `snapshot.ts`. `syncHash` uses `crypto.subtle.digest("SHA-256", ...)`. `applySyncData` also calls `useProfileStore.getState().setProfile(d.priceProfile)` and leaves `lastCollection` valid (fall back to `DEFAULT_COLLECTION` or the first collection, as `applyBackup` does).

- [ ] **Step 4: Run** `npm test` — Expected: all PASS.

- [ ] **Step 5: Checkpoint.**

---

### Task 3: Rust — Google sign-in and Drive commands

**Files:**
- Create: `src-tauri/src/google.rs`
- Create: `src-tauri/build.rs` changes (or modify if present) to export `BULKY_GOOGLE_SECRET` from env or `src-tauri/google-secret.txt`
- Modify: `src-tauri/Cargo.toml` (`keyring = { version = "3", features = ["windows-native", "apple-native"] }`, `sha2`, `base64`, `getrandom`)
- Modify: `src-tauri/src/lib.rs` (register commands; reuse `open_url`'s browser opening as a plain fn)
- Modify: `.gitignore` (`src-tauri/google-secret.txt`)
- Test: `#[cfg(test)] mod tests` in `google.rs`

**Interfaces:**
- Produces (Tauri commands, all `async`, errors as `String`; an error starting with `"auth:"` means the user must sign in again):
  ```rust
  #[derive(Serialize)] struct DriveFile { id: String, name: String, app_properties: HashMap<String, String>, modified_time: String }
  google_sign_in() -> Result<String, String>          // returns email
  google_sign_out() -> Result<(), String>             // revokes + deletes refresh token
  google_account() -> Result<Option<String>, String>  // email if a refresh token is stored
  device_name() -> String                             // COMPUTERNAME / hostname
  drive_find(name: String) -> Result<Option<DriveFile>, String>
  drive_list(prefix: String) -> Result<Vec<DriveFile>, String>
  drive_read(id: String) -> Result<String, String>
  drive_write(id: Option<String>, name: String, content: String, props: HashMap<String, String>) -> Result<DriveFile, String>
  drive_copy(id: String, name: String) -> Result<DriveFile, String>
  drive_delete(id: String) -> Result<(), String>
  ```
- Constants: `GOOGLE_CLIENT_ID: &str = ""` (filled when the user provides it; empty → `google_sign_in` returns `"Falta configurar Google en esta versión."`), `GOOGLE_SECRET: Option<&str> = option_env!("BULKY_GOOGLE_SECRET")`, keyring service `"Bulky"`, user `"google-refresh"` (and `"google-email"`).

- [ ] **Step 1: Write the failing Rust tests:**
  - `pkce_challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") == "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"` (RFC 7636 appendix B).
  - `parse_redirect("GET /?state=abc&code=4%2F0Ab HTTP/1.1", "abc") == Ok("4/0Ab")`; wrong state → `Err`; `"GET /?error=access_denied&state=abc ..."` → `Err` containing `access_denied`.
  - `multipart_body("{\"name\":\"x\"}", "hola", "B")` equals the exact `multipart/related` body with boundary `B` (metadata part `application/json; charset=UTF-8`, media part `application/json`).
  - `email_from_id_token(<header>.<base64url payload {"email":"a@b.c"}>.<sig>) == Some("a@b.c")`.

- [ ] **Step 2: Run** `cargo test --manifest-path src-tauri/Cargo.toml` — Expected: FAIL (functions missing).

- [ ] **Step 3: Implement `google.rs`.**
  - Sign-in: bind `TcpListener` on `127.0.0.1:0`; random 32-byte verifier and 16-byte state (base64url, no padding); open `https://accounts.google.com/o/oauth2/v2/auth?client_id&redirect_uri=http://127.0.0.1:<port>&response_type=code&scope=<scopes>&code_challenge&code_challenge_method=S256&state&access_type=offline&prompt=consent`; accept one connection with a 5-minute timeout; answer with a small HTML page "Ya puedes volver a Bulky / You can go back to Bulky"; exchange at `https://oauth2.googleapis.com/token` (send `client_secret` when `GOOGLE_SECRET` is `Some`); store refresh token and email in keyring.
  - Access token cached in a `Mutex<Option<(String, Instant)>>`, refreshed with the refresh token 60 s before expiry; HTTP 400 `invalid_grant` or 401 → `"auth:..."`.
  - Drive calls against `https://www.googleapis.com/drive/v3/files` with `spaces=appDataFolder`, `fields=files(id,name,appProperties,modifiedTime)`; write = multipart upload (`POST .../upload/drive/v3/files?uploadType=multipart` with `parents:["appDataFolder"]`, or `PATCH .../files/{id}?uploadType=multipart`); copy = `POST files/{id}/copy` with `{name, parents:["appDataFolder"]}`; delete = `DELETE files/{id}`; sign-out revokes at `https://oauth2.googleapis.com/revoke`.
  - Google URLs are used only inside `google.rs` (do not add them to `ALLOWED` in `lib.rs`).

- [ ] **Step 4: Run** `cargo test --manifest-path src-tauri/Cargo.toml` and `cargo check --manifest-path src-tauri/Cargo.toml` — Expected: PASS / no errors.

- [ ] **Step 5: Checkpoint.**

---

### Task 4: Sync engine

**Files:**
- Create: `src/core/sync/drive.ts` (`DriveApi`, `tauriDrive`, `memoryDrive`)
- Create: `src/core/sync/engine.ts`
- Test: `src/core/sync/engine.test.ts`

**Interfaces:**
- Consumes: `decide`, `RemoteMeta` (Task 1); `makeSyncData`, `applySyncData`, `syncHash`, `isEmptyLocal`, `summarize`, `SyncFile`, `SYNC_FORMAT` (Task 2); Rust commands (Task 3) via `invoke` in `tauriDrive`.
- Produces:
  ```ts
  // drive.ts
  export interface DriveApi {
    meta(): Promise<RemoteMeta | null>;                       // bulky-datos.json
    read(id: string): Promise<string>;
    write(id: string | null, file: SyncFile): Promise<RemoteMeta>;
    copyToOld(id: string, rev: number): Promise<void>;        // bulky-anterior-<rev>.json
    listOld(): Promise<{ id: string; rev: number; savedAt: string; deviceName: string }[]>;
    remove(id: string): Promise<void>;
  }
  export const tauriDrive: DriveApi;
  export function memoryDrive(opts?: { failWith?: string }): DriveApi & { files: Map<string, { name: string; content: string; props: Record<string, string> }> };
  // engine.ts
  export type SyncStatus = "off" | "checking" | "ok" | "uploading" | "pending" | "error" | "auth";
  export type SyncPrompt =
    | { kind: "load"; remote: RemoteMeta }
    | { kind: "conflict"; first: boolean; local: ReturnType<typeof summarize> & { savedAt: number }; remote: ReturnType<typeof summarize> & RemoteMeta };
  export const useSync: UseBoundStore<StoreApi<{ status: SyncStatus; prompt: SyncPrompt | null; blocking: boolean; error: string | null }>>;
  export function setDriveApi(api: DriveApi): void;              // tests inject memoryDrive
  export async function syncNow(reason: "open" | "focus" | "change" | "manual" | "close"): Promise<void>;
  export async function resolvePrompt(choice: "remote" | "local"): Promise<void>;
  export async function restoreOld(id: string): Promise<void>;
  export function startSync(): () => void;                     // watchers + timers; returns cleanup
  export function markDirtyWatcher(): () => void;              // sets sync.dirty on synced-field changes (store + useProfileStore), not during applySyncData or hydration
  ```

- [ ] **Step 1: Write the failing tests** (`engine.test.ts`, `setDriveApi(memoryDrive())`, store seeded with `sync.email = "a@b.c"`):
  - empty Drive → `syncNow("open")` writes `bulky-datos.json` with `rev 1`, and local `sync.rev === 1`, `dirty === false`.
  - Drive has data, local empty → after `syncNow("open")` local entries equal Drive's, no prompt.
  - Drive has data, local has different data, `sync.rev === null` → `prompt.kind === "conflict"`, `first === true`, `blocking === true`.
  - Drive rev 4, local rev 3, not dirty → `prompt.kind === "load"`; `resolvePrompt("remote")` applies it, `sync.rev === 4`, prompt cleared.
  - conflict + `resolvePrompt("local")` → Drive has `bulky-anterior-4.json` with the previous content and `bulky-datos.json` at rev 5 with local data.
  - dirty with same rev → uploads rev+1; same hash on both sides → no prompt, `dirty` false (adopt).
  - race (Review Focus 3): drive whose `meta()` returns rev 3 first and rev 4 on the second call → no write happens; ends with `prompt.kind === "conflict"`.
  - offline (Review Focus 1): `memoryDrive({ failWith: "network" })` → `status === "pending"`, `blocking === false`, `sync.dirty` unchanged, `sync.lastError` set.
  - auth (Review Focus 2): `failWith: "auth:invalid_grant"` → `status === "auth"`, data unchanged.
  - newer format / bad JSON (Review Focus 4): Drive file with `sync: 2` → `status === "error"`, `error === t("Este archivo lo guardó una versión más nueva de Bulky. Actualiza Bulky.")`, local unchanged; content `"{"` → `error === t("El archivo de Drive no se puede leer.")`.
  - start with `sync.dirty === true` and Drive unchanged (Review Focus 5) → uploads on `syncNow("open")`.
  - pruning: old files with `savedAt` 8 days ago and 1 day ago, plus one 10 days ago → after a successful sync only the 1-day one remains; if all are older than 7 days, the newest is kept.
  - `markDirtyWatcher`: changing `decks` sets `dirty`; `applySyncData` does not; changing `theme` does not.
  - `restoreOld(id)` of `bulky-anterior-2.json` while Drive is at rev 4 → local data equals version 2, Drive `bulky-datos.json` is rev 5 with that data, and `bulky-anterior-4.json` exists.

- [ ] **Step 2: Run** `npx vitest run src/core/sync/engine.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement.** `syncNow` flow: if no `sync.email` or not in Tauri (and no injected api) → `status "off"`; one run at a time (a second call while running is queued once); `meta()` → `decide()`; for `upload`: re-read `meta()` and re-decide if its rev/hash changed, copy the replaced file to old (when one exists), write `rev + 1` with `deviceId`/`deviceName`, store rev/hash, `dirty false`, `lastSyncAt`; `loadSilently` applies directly; `askLoad`/`conflict` set the prompt with `blocking = true`. On `"open"`, `blocking` is also true while checking, and a timer sets it false after 8 s if no prompt was raised. Errors: message starting `"auth:"` → `auth`; others → `pending` when `dirty`, else `error`. Prune old files after every successful run. `startSync`: run `"open"` after hydration, `"focus"` on window focus (at most every 30 s), `"change"` 5 s after the last dirty change, `"close"` best effort when the Tauri window is closing (max 3 s).

- [ ] **Step 4: Run** `npm test` — Expected: all PASS.

- [ ] **Step 5: Checkpoint.**

---

### Task 5: UI — settings section, prompts and cloud indicator

**Files:**
- Create: `src/ui/SyncSection.tsx` (section in `SettingsPanel`, after "Tus datos")
- Create: `src/ui/SyncPrompt.tsx` (blocking overlay: "Comprobando cambios…", load prompt, conflict prompt)
- Create: `src/ui/SyncBadge.tsx` (cloud icon next to the Ajustes button; hidden when `status === "off"`)
- Modify: `src/ui/SettingsPanel.tsx`, `src/App.tsx` (mount `SyncPrompt`, `SyncBadge`, call `startSync()` once)
- Modify: `src/styles.css`, `src/i18n/{en,fr,zh}.json`

**Interfaces:**
- Consumes: `useSync`, `syncNow`, `resolvePrompt`, `restoreOld`, `tauriDrive.listOld` (Task 4); `google_sign_in`, `google_sign_out`, `device_name` (Task 3); `useStore` `sync`/`setSync` (Task 2).

- [ ] **Step 1: Build `SyncSection`.**
  - Without an account: "Guarda tu colección en tu Google Drive para tenerla igual en otros aparatos. Bulky solo ve su propia carpeta oculta." plus the **Entrar con Google** button.
  - With an account: the email, "Última sincronización: {when}", the device name field (default from `device_name()`), **Sincronizar ahora**, **Versiones anteriores** (list with date, device and **Recuperar**) and **Salir**.
  - **Salir** calls `google_sign_out` and `setSync({ email: null, rev: null, hash: null, lastError: null })`; it never touches data.
  - Outside Tauri, show only "La sincronización solo está en la app de escritorio."

- [ ] **Step 2: Build `SyncPrompt`** (covers the whole app, and nothing behind it can be clicked).
  - Checking: "Comprobando cambios…".
  - Load: "Hay cambios del {device} de {when}" with the **Cargar ahora** button.
  - Conflict: two cards, "Este aparato" and the remote device. Each shows its date, copies, collections, decks and sale lists, and a **Quedarme con esta** button.
  - On first conflict, the title is "Ya tienes datos en este aparato y en tu Drive. ¿Cuáles quieres usar?".
  - Below the cards: "La otra versión se guarda en tu Drive 7 días (Ajustes → Cuenta y sincronización → Versiones anteriores)."
  - Must work at 393 px width as a bottom sheet, like the other phone dialogs.

- [ ] **Step 3: Build `SyncBadge`.**
  - Icons and tooltips for `ok`, `uploading`/`checking`, `pending` ("Cambios sin subir"), `error` and `auth` ("Vuelve a entrar con Google").
  - Clicking it opens Ajustes.

- [ ] **Step 4: Translate and check.**
  - Add every new string to en/fr/zh.
  - `node scripts/i18n-check.mjs --missing` must report 0 missing and 0 unused.
  - `npm run build` must pass.

- [ ] **Step 5: Check in the browser.**
  - Start `bulky-pruebas` and use `setDriveApi(memoryDrive())` from the console.
  - Check that the section, the load prompt, the conflict prompt and the badge render on desktop and at 393×851.
  - Clean the test IndexedDB key `bulksort-v1` and stop the server afterwards.

- [ ] **Step 6: Checkpoint.**

---

### Task 6: Release wiring and version 0.4.0

**Files:**
- Modify: `.github/workflows/release.yml` (tauri-action step `env: BULKY_GOOGLE_SECRET: ${{ secrets.BULKY_GOOGLE_SECRET }}`)
- Modify: version files listed in Global Constraints; `src/core/updates.ts` CHANGELOG `0.4.0` with items `N("Entra con Google y ten tu colección igual en varios ordenadores")`, `N("Aviso al abrir si otro aparato tiene cambios")`, `N("Versiones anteriores guardadas 7 días en tu Drive")`, translated.
- Create: `docs/google-cloud.md` — the user's one-time steps from the spec ("Lo que tiene que hacer el usuario"), including publishing the consent screen "En producción" and where to put the client ID (`GOOGLE_CLIENT_ID` in `google.rs`) and the secret (GitHub secret `BULKY_GOOGLE_SECRET` + local `src-tauri/google-secret.txt`).

- [ ] **Step 1: Make the changes.**
- [ ] **Step 2: Verify.**
  - `npm test` passes.
  - `cargo test --manifest-path src-tauri/Cargo.toml` passes.
  - `npm run build` passes.
  - `node scripts/i18n-check.mjs --missing` reports 0.
  - `grep -rn "0.3.0" package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml` returns nothing.
- [ ] **Step 3: Checkpoint.** Tell the user the end-to-end test between two PCs needs the Google Cloud project (see `docs/google-cloud.md`).
