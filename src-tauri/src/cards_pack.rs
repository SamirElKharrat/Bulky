//! Fotos de las cartas en Android: se descargan del último release de GitHub la primera vez.
//!
//! cards-pack.json dice qué paquete hay publicado (con su huella sha256); cards-pack.zip lleva
//! `cards/*.webp` y `data/local-images.json`. Se descarga a `cards-pack.zip.part` (si se corta,
//! se sigue donde iba), se comprueba la huella y se descomprime en `<datos de la app>/cards-pack/`.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::Manager;

/// En las versiones de prueba se puede cambiar al compilar (BULKY_CARDS_PACK_BASE).
const BASE: &str = match option_env!("BULKY_CARDS_PACK_BASE") {
    Some(b) => b,
    None => "https://github.com/SamirElKharrat/Bulky/releases/latest/download/",
};
const BAD_PACK: &str = "Las fotos se han descargado mal; se volverá a intentar.";

#[derive(Serialize)]
pub struct PackStatus {
    installed: Option<String>,
    dir: String,
}

#[derive(Serialize, Clone)]
pub struct Progress {
    done: u64,
    total: u64,
}

#[derive(Deserialize)]
struct Meta {
    sha256: String,
    bytes: u64,
}

fn data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let d = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

fn installed(dir: &Path) -> Option<String> {
    std::fs::read_to_string(dir.join("cards-pack").join("sha256.txt")).ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

fn sha256_file(path: &Path) -> Result<String, String> {
    let mut f = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = f.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(format!("{:x}", h.finalize()))
}

/// Comprueba la huella del paquete descargado y lo descomprime en `dest`.
/// Si la huella no coincide, borra la descarga y no toca nada más.
fn verify_and_unzip(part: &Path, sha: &str, dest: &Path) -> Result<(), String> {
    if !sha256_file(part)?.eq_ignore_ascii_case(sha) {
        let _ = std::fs::remove_file(part);
        return Err(BAD_PACK.into());
    }
    let _ = std::fs::remove_dir_all(dest);
    let mut zip = zip::ZipArchive::new(std::fs::File::open(part).map_err(|e| e.to_string())?).map_err(|_| {
        let _ = std::fs::remove_file(part);
        BAD_PACK.to_string()
    })?;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| e.to_string())?;
        // enclosed_name evita rutas que salgan de la carpeta ("../")
        let Some(rel) = entry.enclosed_name() else { continue };
        let out = dest.join(rel);
        if entry.is_dir() {
            std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        if let Some(parent) = out.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut f = std::fs::File::create(&out).map_err(|e| e.to_string())?;
        std::io::copy(&mut entry, &mut f).map_err(|e| e.to_string())?;
    }
    std::fs::write(dest.join("sha256.txt"), sha).map_err(|e| e.to_string())?;
    let _ = std::fs::remove_file(part);
    Ok(())
}

/// Un trozo descargado solo se sigue si es del mismo paquete (misma huella); si no, se empieza de cero.
fn prepare_part(part: &Path, sha: &str) -> Result<(), String> {
    let marker = part.with_extension("part.sha");
    if std::fs::read_to_string(&marker).ok().as_deref() != Some(sha) {
        let _ = std::fs::remove_file(part);
        std::fs::write(&marker, sha).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new().timeout_connect(Duration::from_secs(15)).timeout_read(Duration::from_secs(60)).build()
}

/// Descarga el zip en `part`, siguiendo donde se quedó si ya hay un trozo.
fn download(url: &str, part: &Path, total: u64, progress: &Channel<Progress>) -> Result<(), String> {
    let have = std::fs::metadata(part).map(|m| m.len()).unwrap_or(0);
    if have >= total && total > 0 {
        return Ok(());
    }
    let mut req = agent().get(url);
    if have > 0 {
        req = req.set("Range", &format!("bytes={have}-"));
    }
    let res = match req.call() {
        // El trozo no encaja con el archivo del servidor: se borra para empezar de cero la próxima vez
        Err(ureq::Error::Status(416, _)) => {
            let _ = std::fs::remove_file(part);
            return Err(BAD_PACK.into());
        }
        r => r.map_err(|e| format!("No se pudieron descargar las fotos: {e}"))?,
    };
    let resumed = res.status() == 206;
    let mut out = std::fs::OpenOptions::new()
        .create(true)
        .write(true)
        .append(resumed)
        .truncate(!resumed)
        .open(part)
        .map_err(|e| e.to_string())?;
    let mut done = if resumed { have } else { 0 };
    let mut body = res.into_reader();
    let mut buf = vec![0u8; 1 << 16];
    let mut last = 0u64;
    loop {
        let n = body.read(&mut buf).map_err(|e| format!("Se cortó la descarga de las fotos: {e}"))?;
        if n == 0 {
            break;
        }
        out.write_all(&buf[..n]).map_err(|e| e.to_string())?;
        done += n as u64;
        if done - last >= 512 * 1024 {
            last = done;
            let _ = progress.send(Progress { done, total });
        }
    }
    let _ = progress.send(Progress { done, total });
    Ok(())
}

#[tauri::command]
pub fn cards_pack_status(app: tauri::AppHandle) -> Result<PackStatus, String> {
    let dir = data_dir(&app)?;
    Ok(PackStatus { installed: installed(&dir), dir: dir.join("cards-pack").to_string_lossy().replace('\\', "/") })
}

/// Instala o actualiza las fotos. Devuelve la huella del paquete instalado.
#[tauri::command]
pub async fn cards_pack_install(app: tauri::AppHandle, on_progress: Channel<Progress>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = data_dir(&app)?;
        let meta: Meta = serde_json::from_str(
            &agent().get(&format!("{BASE}cards-pack.json")).call().map_err(|e| format!("No se pudo comprobar las fotos: {e}"))?.into_string().map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;
        if installed(&dir).as_deref() == Some(meta.sha256.as_str()) {
            return Ok(meta.sha256);
        }
        let part = dir.join("cards-pack.zip.part");
        prepare_part(&part, &meta.sha256)?;
        download(&format!("{BASE}cards-pack.zip"), &part, meta.bytes, &on_progress)?;
        let new = dir.join("cards-pack.new");
        verify_and_unzip(&part, &meta.sha256, &new)?;
        let _ = std::fs::remove_file(part.with_extension("part.sha"));
        let live = dir.join("cards-pack");
        let old = dir.join("cards-pack.old");
        let _ = std::fs::remove_dir_all(&old);
        if live.exists() {
            std::fs::rename(&live, &old).map_err(|e| e.to_string())?;
        }
        std::fs::rename(&new, &live).map_err(|e| e.to_string())?;
        let _ = std::fs::remove_dir_all(&old);
        Ok(meta.sha256)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use sha2::{Digest, Sha256};
    use std::io::Write;

    fn small_zip(path: &Path) -> String {
        let f = std::fs::File::create(path).unwrap();
        let mut z = zip::ZipWriter::new(f);
        let opts = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        z.start_file("cards/a.webp", opts).unwrap();
        z.write_all(b"foto").unwrap();
        z.start_file("data/local-images.json", opts).unwrap();
        z.write_all(br#"{"A":"/cards/a.webp"}"#).unwrap();
        z.finish().unwrap();
        format!("{:x}", Sha256::digest(std::fs::read(path).unwrap()))
    }

    #[test]
    fn paquete_con_huella_mala_no_se_abre() {
        let dir = tempfile::tempdir().unwrap();
        let part = dir.path().join("cards-pack.zip.part");
        small_zip(&part);
        let dest = dir.path().join("cards-pack.new");
        assert!(verify_and_unzip(&part, "0000", &dest).is_err());
        assert!(!dest.exists());
        assert!(!part.exists());
    }

    #[test]
    fn un_trozo_de_otro_paquete_se_descarta() {
        let dir = tempfile::tempdir().unwrap();
        let part = dir.path().join("cards-pack.zip.part");
        std::fs::write(&part, b"trozo viejo").unwrap();
        std::fs::write(part.with_extension("part.sha"), "viejo").unwrap();
        prepare_part(&part, "nuevo").unwrap();
        assert!(!part.exists());
        assert_eq!(std::fs::read_to_string(part.with_extension("part.sha")).unwrap(), "nuevo");
    }

    #[test]
    fn un_trozo_del_mismo_paquete_se_sigue() {
        let dir = tempfile::tempdir().unwrap();
        let part = dir.path().join("cards-pack.zip.part");
        std::fs::write(&part, b"trozo").unwrap();
        std::fs::write(part.with_extension("part.sha"), "abc").unwrap();
        prepare_part(&part, "abc").unwrap();
        assert_eq!(std::fs::read(&part).unwrap(), b"trozo");
    }

    #[test]
    fn paquete_bueno_se_abre() {
        let dir = tempfile::tempdir().unwrap();
        let part = dir.path().join("cards-pack.zip.part");
        let sha = small_zip(&part);
        let dest = dir.path().join("cards-pack.new");
        verify_and_unzip(&part, &sha, &dest).unwrap();
        assert_eq!(std::fs::read(dest.join("cards/a.webp")).unwrap(), b"foto");
        assert_eq!(std::fs::read_to_string(dest.join("sha256.txt")).unwrap(), sha);
        assert!(dest.join("data/local-images.json").exists());
    }
}
