use std::collections::HashSet;
use std::process::Command;
use font_kit::source::SystemSource;

#[tauri::command]
pub fn get_system_fonts() -> Result<Vec<String>, String> {
    let families = SystemSource::new()
        .all_families()
        .map_err(|err| format!("Failed to enumerate system fonts: {err}"))?;

    let mut seen = HashSet::new();
    let mut fonts: Vec<String> = families
        .into_iter()
        .map(|name| name.trim().to_string())
        .filter(|name| !name.is_empty() && !name.starts_with('@') && !name.starts_with('.'))
        .filter(|name| seen.insert(name.clone()))
        .collect();

    fonts.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()).then_with(|| a.cmp(b)));
    Ok(fonts)
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    let lower = trimmed.to_ascii_lowercase();
    if !(lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("mailto:")) {
        return Err("Unsupported URL scheme. Only http, https, and mailto links are allowed.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", trimmed])
            .spawn()
            .map_err(|err| format!("Failed to open URL: {err}"))?;
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(|err| format!("Failed to open URL: {err}"))?;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map_err(|err| format!("Failed to open URL: {err}"))?;
    }

    Ok(())
}

#[tauri::command]
pub fn print_document(window: tauri::WebviewWindow) -> Result<(), String> {
    window
        .print()
        .map_err(|err| format!("Failed to open print dialog: {err}"))
}
