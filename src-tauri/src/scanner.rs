//! Escáner de cartas (solo Android): puente entre la web y ScannerPlugin.kt.
//! La web llama a estos comandos; la cámara y el lector de texto viven en Kotlin.
//! En el PC los comandos existen pero responden con error (la web no los llama fuera de Android).

use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;

#[cfg(target_os = "android")]
static HANDLE: std::sync::OnceLock<tauri::plugin::PluginHandle<tauri::Wry>> = std::sync::OnceLock::new();

#[cfg(target_os = "android")]
pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("scanner")
        .setup(|_app, api| {
            let handle = api.register_android_plugin("app.bulksort.mobile", "ScannerPlugin")?;
            let _ = HANDLE.set(handle);
            Ok(())
        })
        .build()
}

/// Lo que llega de cada foto: las líneas de texto leídas y, si lo hay, dónde está
/// la carta (x, y, w, h en fracciones de la pantalla).
#[derive(Serialize, Deserialize, Clone)]
pub struct Read {
    lines: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    r#box: Option<Box4>,
    /// Fase B: las cartas de ilustración más parecida, con su nota.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    art: Option<Vec<ArtMatch>>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct ArtMatch {
    key: String,
    score: f64,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Box4 {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

#[derive(Serialize, Deserialize)]
pub struct PermissionState {
    state: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StartArgs {
    on_read: Channel<Read>,
}

#[derive(Serialize)]
struct TorchArgs {
    on: bool,
}

#[cfg(not(target_os = "android"))]
fn call<A: Serialize, R: for<'de> Deserialize<'de>>(_cmd: &str, _args: A) -> Result<R, String> {
    Err("El escáner solo está en Android".into())
}

#[cfg(target_os = "android")]
fn call<A: Serialize, R: for<'de> Deserialize<'de>>(cmd: &str, args: A) -> Result<R, String> {
    let handle = HANDLE.get().ok_or("El escáner aún no está listo")?;
    handle.run_mobile_plugin(cmd, args).map_err(|e| match e {
        tauri::plugin::mobile::PluginInvokeError::InvokeRejected(r) => r.message.unwrap_or_else(|| "camera".into()),
        other => other.to_string(),
    })
}

#[tauri::command]
pub async fn scanner_permission() -> Result<PermissionState, String> {
    call("permission", ())
}

#[tauri::command]
pub async fn scanner_request() -> Result<PermissionState, String> {
    call("requestPermission", ())
}

#[tauri::command]
pub async fn scanner_start(on_read: Channel<Read>) -> Result<(), String> {
    call::<_, serde_json::Value>("start", StartArgs { on_read }).map(|_| ())
}

#[tauri::command]
pub async fn scanner_stop() -> Result<(), String> {
    call::<_, serde_json::Value>("stop", ()).map(|_| ())
}

#[tauri::command]
pub async fn scanner_torch(on: bool) -> Result<(), String> {
    call::<_, serde_json::Value>("torch", TorchArgs { on }).map(|_| ())
}

#[tauri::command]
pub async fn scanner_settings() -> Result<(), String> {
    call::<_, serde_json::Value>("openSettings", ()).map(|_| ())
}
