fn main() {
    // Secreto del cliente de Google: de la variable BULKY_GOOGLE_SECRET (GitHub Actions)
    // o del archivo google-secret.txt (en tu PC, fuera de git). Sin él, entrar con Google no funcionará.
    println!("cargo:rerun-if-env-changed=BULKY_GOOGLE_SECRET");
    println!("cargo:rerun-if-changed=google-secret.txt");
    if std::env::var("BULKY_GOOGLE_SECRET").map(|s| s.trim().is_empty()).unwrap_or(true) {
        if let Ok(s) = std::fs::read_to_string("google-secret.txt") {
            let s = s.trim();
            if !s.is_empty() {
                println!("cargo:rustc-env=BULKY_GOOGLE_SECRET={s}");
            }
        }
    }
    tauri_build::build()
}
