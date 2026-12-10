mod cards_pack;
mod google;
mod scanner;

/// Webs de las que la app puede descargar datos. Cualquier otra dirección se rechaza.
const ALLOWED: &[&str] = &[
    "https://downloads.s3.cardmarket.com/productCatalog/",
    "https://riftbound.leagueoflegends.com/",
    "https://playriftbound.com/",
    "https://api.github.com/repos/",
];

fn download(url: String) -> Result<String, String> {
    if !ALLOWED.iter().any(|p| url.starts_with(p)) {
        return Err("dirección no permitida".into());
    }
    let res = ureq::get(&url)
        .set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Bulky/0.1")
        .call()
        .map_err(|e| e.to_string())?;
    res.into_string().map_err(|e| e.to_string())
}

/// Descarga los archivos públicos de Cardmarket (price guide y lista de productos de Riftbound).
/// Se hace desde Rust porque el navegador de la app no puede pedirlos directamente (CORS).
#[tauri::command]
async fn fetch_cardmarket(kind: String) -> Result<String, String> {
    let url = match kind.as_str() {
        "products" => "https://downloads.s3.cardmarket.com/productCatalog/productList/products_singles_22.json",
        "prices" => "https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_22.json",
        _ => return Err("tipo de archivo desconocido".into()),
    };
    let url = url.to_string();
    tauri::async_runtime::spawn_blocking(move || download(url)).await.map_err(|e| e.to_string())?
}

/// Descarga una página o feed de noticias de las webs permitidas.
#[tauri::command]
async fn fetch_url(url: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || download(url)).await.map_err(|e| e.to_string())?
}

/// Solo se abren enlaces https sin espacios ni comillas.
fn valid_link(url: &str) -> Result<(), String> {
    if !url.starts_with("https://") || url.chars().any(|c| c.is_whitespace() || c == '"') {
        return Err("enlace no válido".into());
    }
    Ok(())
}

/// Abre un enlace https en el navegador del sistema (PC y Android).
pub(crate) fn open_browser(app: &tauri::AppHandle, url: &str) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    valid_link(url)?;
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    open_browser(&app, &url)
}

/// Tipo de archivo para el diálogo «Guardar como», según la extensión del nombre.
fn save_filter(name: &str) -> (&'static str, &'static str) {
    match name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).as_deref() {
        Some("json") => ("Copia de Bulky", "json"),
        Some("csv") => ("CSV", "csv"),
        Some("txt") => ("Texto", "txt"),
        _ => ("Archivo", "*"),
    }
}

/// Abre «Guardar como» (Windows, Mac, Linux o Android) y guarda el texto donde elija el usuario.
/// Devuelve dónde se guardó (en Android, que no da rutas, el nombre), o nada si cancela.
#[tauri::command]
async fn save_file(app: tauri::AppHandle, name: String, content: String) -> Result<Option<String>, String> {
    use std::io::Write;
    use tauri_plugin_dialog::DialogExt;
    use tauri_plugin_fs::{FsExt, OpenOptions};
    let (label, ext) = save_filter(&name);
    let mut dialog = app.dialog().file().set_title("Guardar").set_file_name(&name);
    if ext != "*" {
        dialog = dialog.add_filter(label, &[ext]);
    }
    let Some(file) = dialog.blocking_save_file() else { return Ok(None) };
    let shown = file.clone().into_path().map(|p| p.display().to_string()).unwrap_or_else(|_| name.clone());
    let mut opts = OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    let mut out = app.fs().open(file, opts).map_err(|e| e.to_string())?;
    out.write_all(content.as_bytes()).map_err(|e| e.to_string())?;
    Ok(Some(shown))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init());
    #[cfg(target_os = "android")]
    let builder = builder.plugin(google::android::plugin()).plugin(scanner::plugin());
    // Actualizar desde Ajustes (solo escritorio; en Android se instala la .apk nueva)
    #[cfg(not(target_os = "android"))]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build()).plugin(tauri_plugin_process::init());
    builder
        .invoke_handler(tauri::generate_handler![
            fetch_cardmarket, fetch_url, open_url, save_file,
            google::google_sign_in,
            google::google_sign_in_cancel, google::google_sign_out, google::google_account, google::device_name,
            google::drive_find, google::drive_list, google::drive_read, google::drive_write, google::drive_copy, google::drive_delete,
            cards_pack::cards_pack_status, cards_pack::cards_pack_install,
            scanner::scanner_permission, scanner::scanner_request, scanner::scanner_start, scanner::scanner_stop,
            scanner::scanner_torch, scanner::scanner_settings
        ])
        .run(tauri::generate_context!())
        .expect("error al arrancar Bulky");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solo_abre_enlaces_https_limpios() {
        assert!(valid_link("https://riftbound.leagueoflegends.com/es-es/news/").is_ok());
        assert!(valid_link("http://ejemplo.com").is_err());
        assert!(valid_link("file:///C:/Windows").is_err());
        assert!(valid_link("https://a.com/x y").is_err());
        assert!(valid_link("https://a.com/\"x").is_err());
    }

    #[test]
    fn el_filtro_de_guardar_sale_de_la_extension() {
        assert_eq!(save_filter("bulky-copia.json"), ("Copia de Bulky", "json"));
        assert_eq!(save_filter("coleccion-2026.csv"), ("CSV", "csv"));
        assert_eq!(save_filter("Mi mazo.txt"), ("Texto", "txt"));
        assert_eq!(save_filter("raro"), ("Archivo", "*"));
    }
}
