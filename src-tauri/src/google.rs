//! Entrar con Google y leer/escribir en la carpeta oculta de Bulky en Google Drive (appDataFolder).
//!
//! Los tokens de Google se quedan aquí, en Rust: el de acceso en memoria y el de renovación en el
//! Administrador de credenciales del sistema. La parte web solo recibe el correo y los archivos.
//! Un error que empieza por "auth:" significa que hay que volver a entrar con Google.

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

/// Cliente OAuth de Google de tipo "Desktop app" (ver docs/google-cloud.md). Vacío = sin configurar.
pub const GOOGLE_CLIENT_ID: &str = "544448937424-97ne2hi4e4nrlj6k11h70r6p003grbd5.apps.googleusercontent.com";
/// Secreto del cliente: se pone al compilar (variable BULKY_GOOGLE_SECRET o src-tauri/google-secret.txt), nunca en git.
const GOOGLE_SECRET: Option<&str> = option_env!("BULKY_GOOGLE_SECRET");
const SCOPES: &str = "openid email https://www.googleapis.com/auth/drive.appdata";
const KEY_SERVICE: &str = "Bulky";
const KEY_REFRESH: &str = "google-refresh";
const KEY_EMAIL: &str = "google-email";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const DRIVE: &str = "https://www.googleapis.com/drive/v3/files";
const UPLOAD: &str = "https://www.googleapis.com/upload/drive/v3/files";
const FILE_FIELDS: &str = "id,name,appProperties,modifiedTime";

static ACCESS: Mutex<Option<(String, Instant)>> = Mutex::new(None);
/// Se pone a true cuando el usuario cancela la espera de «Entrar con Google».
static CANCEL: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DriveFile {
    id: String,
    name: String,
    app_properties: HashMap<String, String>,
    modified_time: String,
}

/* ---------------- piezas sueltas (con pruebas) ---------------- */

fn random(n: usize) -> String {
    let mut b = vec![0u8; n];
    getrandom::getrandom(&mut b).expect("sin números aleatorios");
    URL_SAFE_NO_PAD.encode(b)
}

/// Reto PKCE (S256) a partir del verificador.
pub(crate) fn pkce_challenge(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

fn enc(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn dec(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'+' => out.push(b' '),
            b'%' if i + 2 < b.len() => {
                match std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()).ok_or(()) {
                    Ok(v) => { out.push(v); i += 2; }
                    Err(_) => out.push(b'%'),
                }
            }
            c => out.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn query_params(line: &str) -> HashMap<String, String> {
    let path = line.split_whitespace().nth(1).unwrap_or("");
    let query = path.split_once('?').map(|x| x.1).unwrap_or("");
    query.split('&').filter_map(|kv| kv.split_once('=')).map(|(k, v)| (dec(k), dec(v))).collect()
}

/// El state de una petición que llega a la app (None si no lo trae, p. ej. /favicon.ico).
pub(crate) fn redirect_state(line: &str) -> Option<String> {
    query_params(line).remove("state")
}

/// Lee la primera línea de la petición con la que Google vuelve a la app y saca el código.
pub(crate) fn parse_redirect(line: &str, state: &str) -> Result<String, String> {
    if line.split_whitespace().nth(1).is_none() {
        return Err("respuesta de Google no válida".into());
    }
    let params = query_params(line);
    if params.get("state").map(String::as_str) != Some(state) {
        return Err("respuesta de Google no válida (state)".into());
    }
    if let Some(e) = params.get("error") {
        return Err(format!("Google no dio permiso: {e}"));
    }
    params.get("code").cloned().ok_or_else(|| "Google no devolvió el código".into())
}

/// Texto corto de un error de Google (su "message"), en vez de todo el JSON.
pub(crate) fn google_message(body: &str) -> String {
    let v: serde_json::Value = serde_json::from_str(body).unwrap_or(serde_json::Value::Null);
    let msg = v["error"]["message"].as_str().or(v["error_description"].as_str()).or(v["error"].as_str()).unwrap_or(body.trim());
    if msg.chars().count() > 200 { format!("{}…", msg.chars().take(200).collect::<String>()) } else { msg.to_string() }
}

/// Comillas y barras escapadas para las búsquedas de Drive (q=name = '...').
pub(crate) fn q_escape(s: &str) -> String {
    s.replace('\\', "\\\\").replace('\'', "\\'")
}

/// Repite una vez si Google dijo 401: el acceso de 1 h caducó y la segunda vez se pide uno nuevo.
pub(crate) fn retry_expired<T>(mut f: impl FnMut() -> Result<T, String>) -> Result<T, String> {
    match f() {
        Err(e) if e.starts_with("auth:401") => f(),
        r => r,
    }
}

/// Cuerpo multipart/related para subir a Drive los datos del archivo y su contenido a la vez.
pub(crate) fn multipart_body(meta: &str, content: &str, boundary: &str) -> String {
    format!(
        "--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta}\r\n--{boundary}\r\nContent-Type: application/json\r\n\r\n{content}\r\n--{boundary}--"
    )
}

/// Correo de la cuenta, leído del id_token que devuelve Google (sin comprobar la firma: viene directo de Google por HTTPS).
pub(crate) fn email_from_id_token(token: &str) -> Option<String> {
    let payload = token.split('.').nth(1)?;
    let bytes = URL_SAFE_NO_PAD.decode(payload.trim_end_matches('=')).ok()?;
    let v: serde_json::Value = serde_json::from_slice(&bytes).ok()?;
    v.get("email")?.as_str().map(String::from)
}

/* ---------------- credenciales guardadas ---------------- */

// Escritorio: el almacén de contraseñas del sistema. En Android la sesión la guarda
// el propio Google (ver la entrada con Google de Android), así que aquí no se guarda nada.
#[cfg(not(target_os = "android"))]
fn key(user: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEY_SERVICE, user).map_err(|e| e.to_string())
}
#[cfg(not(target_os = "android"))]
fn load(user: &str) -> Option<String> {
    key(user).ok()?.get_password().ok()
}
#[cfg(not(target_os = "android"))]
fn save(user: &str, v: &str) -> Result<(), String> {
    key(user)?.set_password(v).map_err(|e| format!("No se pudo guardar la sesión: {e}"))
}
#[cfg(not(target_os = "android"))]
fn forget(user: &str) {
    if let Ok(k) = key(user) {
        let _ = k.delete_credential();
    }
}
#[cfg(target_os = "android")]
fn load(_user: &str) -> Option<String> {
    None
}
#[cfg(target_os = "android")]
fn save(_user: &str, _v: &str) -> Result<(), String> {
    Ok(())
}
#[cfg(target_os = "android")]
fn forget(_user: &str) {}

/* ---------------- HTTP ---------------- */

fn http_err(e: ureq::Error) -> String {
    match e {
        ureq::Error::Status(code, r) => {
            let body = r.into_string().unwrap_or_default();
            if code == 401 || body.contains("invalid_grant") {
                *ACCESS.lock().unwrap() = None;
                format!("auth:{code} {body}")
            } else {
                format!("Google respondió {code}: {}", google_message(&body))
            }
        }
        ureq::Error::Transport(t) => format!("network: {t}"),
    }
}

/// Cliente HTTP con tiempos máximos: si la red se queda colgada, la sincronización falla en vez de quedarse esperando para siempre.
fn http() -> &'static ureq::Agent {
    static AGENT: OnceLock<ureq::Agent> = OnceLock::new();
    AGENT.get_or_init(|| ureq::AgentBuilder::new().timeout_connect(Duration::from_secs(10)).timeout(Duration::from_secs(60)).build())
}

fn json(r: ureq::Response) -> Result<serde_json::Value, String> {
    let s = r.into_string().map_err(|e| e.to_string())?;
    serde_json::from_str(&s).map_err(|e| e.to_string())
}

fn token_request(params: &[(&str, &str)]) -> Result<serde_json::Value, String> {
    let mut p: Vec<(&str, &str)> = params.to_vec();
    p.push(("client_id", GOOGLE_CLIENT_ID));
    if let Some(s) = GOOGLE_SECRET {
        p.push(("client_secret", s));
    }
    json(http().post(TOKEN_URL).send_form(&p).map_err(http_err)?)
}

fn remember_access(v: &serde_json::Value) -> Result<String, String> {
    let token = v["access_token"].as_str().ok_or("Google no devolvió el acceso")?.to_string();
    let secs = v["expires_in"].as_u64().unwrap_or(3600);
    *ACCESS.lock().unwrap() = Some((token.clone(), Instant::now() + Duration::from_secs(secs)));
    Ok(token)
}

/// Hace falta un token nuevo si no hay ninguno o le queda menos de un minuto.
fn needs_new_token(until: Option<Instant>, now: Instant) -> bool {
    until.map_or(true, |u| u <= now + Duration::from_secs(60))
}

/// Correo de la respuesta de https://openidconnect.googleapis.com/v1/userinfo (solo Android).
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
fn email_from_userinfo(body: &str) -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(body).ok()?;
    v.get("email")?.as_str().map(String::from)
}

fn access_token() -> Result<String, String> {
    if let Some((t, until)) = ACCESS.lock().unwrap().clone() {
        if !needs_new_token(Some(until), Instant::now()) {
            return Ok(t);
        }
    }
    #[cfg(target_os = "android")]
    {
        android::authorize(false)
    }
    #[cfg(not(target_os = "android"))]
    {
        let refresh = load(KEY_REFRESH).ok_or("auth:sin sesión")?;
        remember_access(&token_request(&[("grant_type", "refresh_token"), ("refresh_token", &refresh)])?)
    }
}

/* ---------------- Android: la ventana de cuentas de Google del propio móvil ---------------- */

/// En Android no se usa el navegador: Google Play Services (AuthorizationClient) da el token
/// directamente y recuerda el permiso. Lo hace GoogleAuthPlugin.kt (src-tauri/gen/android).
#[cfg(target_os = "android")]
pub mod android {
    use super::*;
    use tauri::plugin::{Builder, PluginHandle, TauriPlugin};

    static HANDLE: OnceLock<PluginHandle<tauri::Wry>> = OnceLock::new();
    /// Google no dice cuánto dura el token; suele ser una hora.
    const LIFE: Duration = Duration::from_secs(55 * 60);

    #[derive(Serialize)]
    struct Args {
        interactive: bool,
    }
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Authorized {
        access_token: String,
    }

    pub fn plugin() -> TauriPlugin<tauri::Wry> {
        Builder::new("google-auth")
            .setup(|_app, api| {
                let handle = api.register_android_plugin("app.bulksort.mobile", "GoogleAuthPlugin")?;
                let _ = HANDLE.set(handle);
                Ok(())
            })
            .build()
    }

    /// Pide un token a Google. Con `interactive` puede enseñar la ventana de cuentas; sin él,
    /// si Google necesita que el usuario acepte, devuelve "auth:…" (= volver a entrar).
    pub fn authorize(interactive: bool) -> Result<String, String> {
        let handle = HANDLE.get().ok_or("Google aún no está listo")?;
        let r: Authorized = handle.run_mobile_plugin("authorize", Args { interactive }).map_err(|e| match e {
            tauri::plugin::mobile::PluginInvokeError::InvokeRejected(r) => r.message.unwrap_or_else(|| "auth:".into()),
            other => other.to_string(),
        })?;
        *ACCESS.lock().unwrap() = Some((r.access_token.clone(), Instant::now() + LIFE));
        Ok(r.access_token)
    }
}

fn api(method: &str, url: &str, body: Option<(&str, String)>) -> Result<ureq::Response, String> {
    retry_expired(|| {
        let req = http().request(method, url).set("Authorization", &format!("Bearer {}", access_token()?));
        match &body {
            Some((ct, b)) => req.set("Content-Type", ct).send_string(b),
            None => req.call(),
        }
        .map_err(http_err)
    })
}

fn to_file(v: &serde_json::Value) -> DriveFile {
    DriveFile {
        id: v["id"].as_str().unwrap_or_default().into(),
        name: v["name"].as_str().unwrap_or_default().into(),
        app_properties: v["appProperties"]
            .as_object()
            .map(|o| o.iter().map(|(k, x)| (k.clone(), x.as_str().unwrap_or_default().to_string())).collect())
            .unwrap_or_default(),
        modified_time: v["modifiedTime"].as_str().unwrap_or_default().into(),
    }
}

/// Más recientes primero; si hay más de una página, se pide la siguiente.
fn list_url(q: &str, page_token: Option<&str>) -> String {
    let mut u = format!(
        "{DRIVE}?spaces=appDataFolder&pageSize=100&orderBy={}&q={}&fields={}",
        enc("modifiedTime desc"), enc(q), enc(&format!("nextPageToken,files({FILE_FIELDS})"))
    );
    if let Some(t) = page_token {
        u.push_str(&format!("&pageToken={}", enc(t)));
    }
    u
}

fn list(q: &str) -> Result<Vec<DriveFile>, String> {
    let mut out = Vec::new();
    let mut token: Option<String> = None;
    for _ in 0..20 {
        let v = json(api("GET", &list_url(q, token.as_deref()), None)?)?;
        out.extend(v["files"].as_array().map(|a| a.iter().map(to_file).collect::<Vec<_>>()).unwrap_or_default());
        token = v["nextPageToken"].as_str().map(String::from);
        if token.is_none() {
            break;
        }
    }
    Ok(out)
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

/* ---------------- entrar y salir ---------------- */

const DONE_PAGE: &str = "<!doctype html><meta charset=utf-8><title>Bulky</title><body style=\"font-family:system-ui;text-align:center;padding:60px\"><h2>Ya puedes volver a Bulky</h2><p>You can go back to Bulky.</p></body>";

#[cfg(target_os = "android")]
fn sign_in(_app: &tauri::AppHandle) -> Result<String, String> {
    let token = android::authorize(true)?;
    let body = http()
        .get("https://openidconnect.googleapis.com/v1/userinfo")
        .set("Authorization", &format!("Bearer {token}"))
        .call()
        .map_err(http_err)?
        .into_string()
        .map_err(|e| e.to_string())?;
    email_from_userinfo(&body).ok_or_else(|| "Google no devolvió el correo".into())
}

#[cfg(not(target_os = "android"))]
fn sign_in(app: &tauri::AppHandle) -> Result<String, String> {
    if GOOGLE_CLIENT_ID.is_empty() {
        return Err("Falta configurar Google en esta versión.".into());
    }
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let redirect = format!("http://127.0.0.1:{}", listener.local_addr().map_err(|e| e.to_string())?.port());
    let verifier = random(32);
    let state = random(16);
    let url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope={}&code_challenge={}&code_challenge_method=S256&state={}&access_type=offline&prompt=consent",
        enc(GOOGLE_CLIENT_ID), enc(&redirect), enc(SCOPES), pkce_challenge(&verifier), state
    );
    crate::open_browser(app, &url)?;

    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    CANCEL.store(false, Ordering::SeqCst);
    let until = Instant::now() + Duration::from_secs(300);
    let code = loop {
        if CANCEL.load(Ordering::SeqCst) {
            return Err("cancel".into());
        }
        if Instant::now() > until {
            return Err("Se acabó el tiempo para entrar con Google.".into());
        }
        match listener.accept() {
            Ok((mut stream, _)) => {
                let _ = stream.set_nonblocking(false);
                let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                let mut buf = [0u8; 8192];
                let n = stream.read(&mut buf).unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]);
                let line = req.lines().next().unwrap_or("");
                if redirect_state(line).as_deref() != Some(state.as_str()) {
                    // Otras peticiones (favicon…, o de otro programa): se ignoran y se sigue esperando
                    let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                    continue;
                }
                let _ = stream.write_all(
                    format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{DONE_PAGE}", DONE_PAGE.len()).as_bytes(),
                );
                break parse_redirect(line, &state)?;
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(200)),
            Err(e) => return Err(e.to_string()),
        }
    };

    let v = token_request(&[("grant_type", "authorization_code"), ("code", &code), ("redirect_uri", &redirect), ("code_verifier", &verifier)])?;
    let refresh = v["refresh_token"].as_str().ok_or("Google no devolvió la sesión")?;
    let email = v["id_token"].as_str().and_then(email_from_id_token).ok_or("Google no devolvió el correo")?;
    remember_access(&v)?;
    save(KEY_REFRESH, refresh)?;
    save(KEY_EMAIL, &email)?;
    Ok(email)
}

#[tauri::command]
pub async fn google_sign_in(app: tauri::AppHandle) -> Result<String, String> {
    blocking(move || sign_in(&app)).await
}

/// Deja de esperar a Google (el usuario cerró el navegador o se arrepintió).
#[tauri::command]
pub fn google_sign_in_cancel() {
    CANCEL.store(true, Ordering::SeqCst);
}

/// Direcciones de Google a las que llama «Salir»: ninguna. Salir solo olvida la sesión
/// en este aparato; revocar el permiso desconectaría también los demás (el PC, el móvil…).
fn sign_out_requests() -> Vec<&'static str> {
    vec![]
}

#[tauri::command]
pub async fn google_sign_out() -> Result<(), String> {
    blocking(|| {
        debug_assert!(sign_out_requests().is_empty());
        forget(KEY_REFRESH);
        forget(KEY_EMAIL);
        *ACCESS.lock().unwrap() = None;
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn google_account() -> Result<Option<String>, String> {
    blocking(|| Ok(load(KEY_REFRESH).and(load(KEY_EMAIL)))).await
}

/// Nombre de este equipo, para que el otro aparato diga de dónde vienen los cambios.
#[tauri::command]
pub fn device_name() -> String {
    std::env::var("COMPUTERNAME").or_else(|_| std::env::var("HOSTNAME")).unwrap_or_else(|_| "PC".into())
}

/* ---------------- Drive ---------------- */

#[tauri::command]
pub async fn drive_find(name: String) -> Result<Option<DriveFile>, String> {
    blocking(move || Ok(list(&format!("name = '{}' and trashed = false", q_escape(&name)))?.into_iter().find(|f| f.name == name))).await
}

#[tauri::command]
pub async fn drive_list(prefix: String) -> Result<Vec<DriveFile>, String> {
    blocking(move || {
        Ok(list(&format!("name contains '{}' and trashed = false", q_escape(&prefix)))?.into_iter().filter(|f| f.name.starts_with(&prefix)).collect())
    })
    .await
}

#[tauri::command]
pub async fn drive_read(id: String) -> Result<String, String> {
    blocking(move || api("GET", &format!("{DRIVE}/{}?alt=media", enc(&id)), None)?.into_string().map_err(|e| e.to_string())).await
}

#[tauri::command]
pub async fn drive_write(id: Option<String>, name: String, content: String, props: HashMap<String, String>) -> Result<DriveFile, String> {
    blocking(move || {
        let boundary = format!("bulky{}", random(12).replace(['-', '_'], "x"));
        let ct = format!("multipart/related; boundary={boundary}");
        let fields = enc(FILE_FIELDS);
        let (method, url, meta) = match &id {
            None => ("POST", format!("{UPLOAD}?uploadType=multipart&fields={fields}"),
                     serde_json::json!({ "name": name, "parents": ["appDataFolder"], "appProperties": props })),
            Some(id) => ("PATCH", format!("{UPLOAD}/{}?uploadType=multipart&fields={fields}", enc(id)),
                         serde_json::json!({ "name": name, "appProperties": props })),
        };
        let body = multipart_body(&meta.to_string(), &content, &boundary);
        Ok(to_file(&json(api(method, &url, Some((&ct, body)))?)?))
    })
    .await
}

#[tauri::command]
pub async fn drive_copy(id: String, name: String, replaced_at: String) -> Result<DriveFile, String> {
    blocking(move || {
        let orig = json(api("GET", &format!("{DRIVE}/{}?fields=appProperties", enc(&id)), None)?)?;
        // replacedAt: desde cuándo es una versión anterior (los 7 días cuentan desde ahí)
        let mut props = orig["appProperties"].as_object().cloned().unwrap_or_default();
        props.insert("replacedAt".into(), serde_json::Value::String(replaced_at));
        let body = serde_json::json!({ "name": name, "parents": ["appDataFolder"], "appProperties": props });
        let url = format!("{DRIVE}/{}/copy?fields={}", enc(&id), enc(FILE_FIELDS));
        Ok(to_file(&json(api("POST", &url, Some(("application/json", body.to_string())))?)?))
    })
    .await
}

#[tauri::command]
pub async fn drive_delete(id: String) -> Result<(), String> {
    blocking(move || api("DELETE", &format!("{DRIVE}/{}", enc(&id)), None).map(|_| ())).await
}

#[cfg(test)]
mod tests {
    #[test]
    fn email_de_userinfo() {
        assert_eq!(email_from_userinfo(r#"{"sub":"1","email":"a@b.c","email_verified":true}"#).as_deref(), Some("a@b.c"));
        assert_eq!(email_from_userinfo("{}"), None);
        assert_eq!(email_from_userinfo("no es json"), None);
    }

    #[test]
    fn token_caducado_pide_otro() {
        let now = Instant::now();
        assert!(needs_new_token(Some(now + Duration::from_secs(30)), now));
        assert!(!needs_new_token(Some(now + Duration::from_secs(600)), now));
        assert!(needs_new_token(None, now));
    }

    #[test]
    fn salir_no_llama_a_google() {
        // «Salir» solo olvida la sesión en este aparato: los demás siguen sincronizando.
        assert!(sign_out_requests().is_empty());
    }

    use super::*;

    #[test]
    fn error_de_google_corto() {
        let body = r#"{ "error": { "code": 403, "message": "Request had insufficient authentication scopes.", "errors": [] } }"#;
        assert_eq!(google_message(body), "Request had insufficient authentication scopes.");
        assert_eq!(google_message(r#"{"error":"invalid_grant","error_description":"Bad Request"}"#), "Bad Request");
        assert_eq!(google_message("<html>bad gateway</html>"), "<html>bad gateway</html>");
        assert!(google_message(&"x".repeat(500)).chars().count() <= 201);
    }

    #[test]
    fn comillas_y_barras_en_busquedas() {
        assert_eq!(q_escape(r"a\b'c"), r"a\\b\'c");
    }

    #[test]
    fn solo_atiende_su_vuelta() {
        assert_eq!(redirect_state("GET /?state=abc&code=x HTTP/1.1").as_deref(), Some("abc"));
        assert_eq!(redirect_state("GET /favicon.ico HTTP/1.1"), None);
    }

    #[test]
    fn reintenta_una_vez_si_caduco_el_acceso() {
        let mut n = 0;
        assert_eq!(retry_expired(|| { n += 1; if n == 1 { Err("auth:401 x".to_string()) } else { Ok(5) } }), Ok(5));
        assert_eq!(n, 2);
        let mut m = 0;
        assert!(retry_expired::<i32>(|| { m += 1; Err("auth:401 x".into()) }).is_err());
        assert_eq!(m, 2);
        let mut k = 0;
        assert!(retry_expired::<i32>(|| { k += 1; Err("auth:400 invalid_grant".into()) }).is_err());
        assert_eq!(k, 1);
    }

    #[test]
    fn lista_ordenada_y_por_paginas() {
        let u = list_url("name = 'x'", None);
        assert!(u.contains("orderBy=modifiedTime%20desc"), "{u}");
        assert!(u.contains("nextPageToken"), "{u}");
        assert!(!u.contains("pageToken=abc"));
        assert!(list_url("q", Some("abc")).contains("&pageToken=abc"));
    }

    #[test]
    fn pkce_de_la_rfc_7636() {
        assert_eq!(pkce_challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    }

    #[test]
    fn lee_la_vuelta_de_google() {
        assert_eq!(parse_redirect("GET /?state=abc&code=4%2F0Ab HTTP/1.1", "abc"), Ok("4/0Ab".to_string()));
        assert!(parse_redirect("GET /?state=otro&code=x HTTP/1.1", "abc").is_err());
        let e = parse_redirect("GET /?error=access_denied&state=abc HTTP/1.1", "abc").unwrap_err();
        assert!(e.contains("access_denied"));
    }

    #[test]
    fn cuerpo_multipart() {
        assert_eq!(
            multipart_body("{\"name\":\"x\"}", "hola", "B"),
            "--B\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{\"name\":\"x\"}\r\n--B\r\nContent-Type: application/json\r\n\r\nhola\r\n--B--"
        );
    }

    #[test]
    fn correo_del_id_token() {
        use base64::Engine;
        let payload = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode("{\"email\":\"a@b.c\"}");
        assert_eq!(email_from_id_token(&format!("h.{payload}.s")), Some("a@b.c".to_string()));
        assert_eq!(email_from_id_token("basura"), None);
    }
}
