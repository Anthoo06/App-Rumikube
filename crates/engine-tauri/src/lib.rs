//! Moteur natif pour l'application Tauri (PC, Android, iOS).
//!
//! Dans `src-tauri` : `tauri::Builder::default().plugin(tauri_plugin_rumikube::init())`,
//! et la permission `rumikube:default` dans les capacités de la fenêtre.

use tauri::{Runtime, plugin::TauriPlugin};

/// Exécuté hors du fil d'affichage.
#[tauri::command]
async fn call(request: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || rumikube_api::call(&request))
        .await
        .map_err(|error| error.to_string())
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("rumikube").invoke_handler(tauri::generate_handler![call]).build()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn native_command_answers() {
        let request = r#"{"method":"checkSet","params":{"tiles":[34,36,38]}}"#.to_string();
        let answer = tauri::async_runtime::block_on(call(request)).unwrap();
        assert!(answer.contains(r#""points":18"#), "{answer}");
    }
}
