use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use serde::{Deserialize, Serialize};
use tauri::Manager;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NotesPathSettings {
    notes_dir: Option<String>,
}

#[derive(Serialize)]
pub struct SuiteRecents {
    wordflow: serde_json::Value,
    boardflow: serde_json::Value,
}

fn install_settings_dir() -> Option<PathBuf> {
    if cfg!(debug_assertions) {
        if let Some(project_root) = Path::new(env!("CARGO_MANIFEST_DIR")).parent() {
            return Some(project_root.to_path_buf());
        }
    }
    let exe = std::env::current_exe().ok()?;
    Some(exe.parent()?.to_path_buf())
}

fn resolve_settings_read_path(app: &tauri::AppHandle) -> Option<PathBuf> {
    if let Some(install_dir) = install_settings_dir() {
        let candidate = install_dir.join("settings.json");
        if candidate.exists() {
            return Some(candidate);
        }
    }
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join("settings.json"))
}

fn flow_suite_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let parent = data_dir
        .parent()
        .ok_or_else(|| "Could not resolve Application Support directory".to_string())?;
    let suite_dir = parent.join("FlowSuite");
    fs::create_dir_all(&suite_dir).map_err(|e| e.to_string())?;
    Ok(suite_dir)
}

fn default_notes_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = flow_suite_dir(app)?.join("NoteFlow").join("notes");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn read_notes_dir_from_settings(path: &Path) -> Option<PathBuf> {
    let raw = fs::read_to_string(path).ok()?;
    let settings = serde_json::from_str::<NotesPathSettings>(&raw).ok()?;
    let custom = settings.notes_dir?;
    let trimmed = custom.trim();
    if trimmed.is_empty() {
        return None;
    }
    Some(PathBuf::from(trimmed))
}

fn find_sibling_noteflow_settings(app: &tauri::AppHandle) -> Option<PathBuf> {
    if cfg!(debug_assertions) {
        if let Some(root) = Path::new(env!("CARGO_MANIFEST_DIR")).parent() {
            if let Some(projects_dir) = root.parent() {
                let candidate = projects_dir.join("NoteFlow").join("settings.json");
                if candidate.exists() {
                    return Some(candidate);
                }
            }
        }
    }
    if let Ok(config_dir) = app.path().app_config_dir() {
        if let Some(parent) = config_dir.parent() {
            let candidate = parent.join("com.noteflow.app").join("settings.json");
            if candidate.exists() {
                return Some(candidate);
            }
        }
    }
    None
}

fn ensure_custom_notes_dir(p: &Path) -> Result<PathBuf, String> {
    if p.exists() {
        return Ok(p.to_path_buf());
    }
    if let Some(root) = p.ancestors().last() {
        if !root.as_os_str().is_empty() && !root.exists() {
            return Err(format!("Notes directory is unreachable: {}", p.display()));
        }
    }
    fs::create_dir_all(p).map_err(|e| e.to_string())?;
    Ok(p.to_path_buf())
}

pub fn resolve_notes_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    if let Some(settings_path) = resolve_settings_read_path(app) {
        if let Some(p) = read_notes_dir_from_settings(&settings_path) {
            return ensure_custom_notes_dir(&p);
        }
    }
    if let Some(sibling_path) = find_sibling_noteflow_settings(app) {
        if let Some(p) = read_notes_dir_from_settings(&sibling_path) {
            return ensure_custom_notes_dir(&p);
        }
    }
    default_notes_dir(app)
}

fn sanitize_note_id(id: &str) -> Result<String, String> {
    let clean: String = id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if clean.is_empty() {
        return Err("Invalid note id".to_string());
    }
    Ok(clean)
}

#[derive(Serialize)]
pub struct SavedNoteAsset {
    filename: String,
    path: String,
}

fn resolve_notes_assets_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let assets_dir = resolve_notes_dir(app)?.join("assets");
    fs::create_dir_all(&assets_dir).map_err(|e| e.to_string())?;
    let _ = app.asset_protocol_scope().allow_directory(&assets_dir, true);
    Ok(assets_dir)
}

fn sanitize_asset_ext(ext: Option<&str>) -> String {
    let clean: String = ext
        .unwrap_or("png")
        .trim()
        .trim_start_matches('.')
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect();
    if clean.is_empty() {
        "png".to_string()
    } else {
        clean
    }
}

#[tauri::command]
pub async fn get_notes_dir(app: tauri::AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = resolve_notes_dir(&app)?;
        Ok(dir.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn get_notes_assets_dir(app: tauri::AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = resolve_notes_assets_dir(&app)?;
        Ok(dir.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn save_note_asset(
    app: tauri::AppHandle,
    note_id: String,
    source_path: Option<String>,
    bytes: Option<Vec<u8>>,
    extension: Option<String>,
) -> Result<SavedNoteAsset, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_id = sanitize_note_id(&note_id)?;
        let assets_dir = resolve_notes_assets_dir(&app)?;

        let inferred_ext = extension.as_deref().or_else(|| {
            source_path
                .as_deref()
                .and_then(|p| Path::new(p).extension().and_then(|e| e.to_str()))
        });
        let ext = sanitize_asset_ext(inferred_ext);
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);

        let mut filename = format!("{}_{}.{}", clean_id, stamp, ext);
        let mut dest = assets_dir.join(&filename);
        let mut counter = 1u32;
        while dest.exists() {
            filename = format!("{}_{}_{}.{}", clean_id, stamp, counter, ext);
            dest = assets_dir.join(&filename);
            counter += 1;
        }

        if let Some(src) = source_path {
            fs::copy(&src, &dest).map_err(|e| e.to_string())?;
        } else if let Some(data) = bytes {
            fs::write(&dest, data).map_err(|e| e.to_string())?;
        } else {
            return Err("No asset source path or bytes provided".to_string());
        }

        Ok(SavedNoteAsset {
            filename,
            path: dest.to_string_lossy().to_string(),
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn open_note_asset(app: tauri::AppHandle, filename: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_name = Path::new(filename.trim())
            .file_name()
            .and_then(|n| n.to_str())
            .filter(|n| !n.is_empty())
            .ok_or_else(|| "Invalid asset filename".to_string())?
            .to_string();

        let assets_dir = resolve_notes_assets_dir(&app)?;
        let target = assets_dir.join(&clean_name);
        if !target.exists() {
            return Err("Image file no longer exists on disk.".to_string());
        }

        #[cfg(target_os = "windows")]
        {
            std::process::Command::new("explorer")
                .arg(&target)
                .spawn()
                .map_err(|e| format!("Failed to open image: {e}"))?;
        }

        #[cfg(target_os = "macos")]
        {
            std::process::Command::new("open")
                .arg(&target)
                .spawn()
                .map_err(|e| format!("Failed to open image: {e}"))?;
        }

        #[cfg(all(unix, not(target_os = "macos")))]
        {
            std::process::Command::new("xdg-open")
                .arg(&target)
                .spawn()
                .map_err(|e| format!("Failed to open image: {e}"))?;
        }

        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn list_notes(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = resolve_notes_dir(&app)?;
        if !dir.exists() {
            return Ok(Vec::new());
        }
        let mut notes = Vec::new();
        let entries = fs::read_dir(&dir).map_err(|e| e.to_string())?;
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("json") {
                if let Ok(raw) = fs::read_to_string(&path) {
                    notes.push(raw);
                }
            }
        }
        Ok(notes)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn save_note(app: tauri::AppHandle, id: String, content: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_id = sanitize_note_id(&id)?;
        let dir = resolve_notes_dir(&app)?;
        let path = dir.join(format!("{}.json", clean_id));
        fs::write(path, content).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn delete_note(app: tauri::AppHandle, id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_id = sanitize_note_id(&id)?;
        let dir = resolve_notes_dir(&app)?;
        let path = dir.join(format!("{}.json", clean_id));
        if path.exists() {
            fs::remove_file(path).map_err(|e| e.to_string())?;
        }
        let assets_dir = dir.join("assets");
        if assets_dir.exists() {
            let prefix = format!("{}_", clean_id);
            if let Ok(entries) = fs::read_dir(&assets_dir) {
                for entry in entries.flatten() {
                    if let Some(name) = entry.file_name().to_str() {
                        if name.starts_with(&prefix) {
                            let _ = fs::remove_file(entry.path());
                        }
                    }
                }
            }
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn read_suite_recents(app: tauri::AppHandle) -> Result<SuiteRecents, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let suite_dir = flow_suite_dir(&app)?;
        let read_json = |name: &str| -> serde_json::Value {
            let p = suite_dir.join(name);
            fs::read_to_string(p)
                .ok()
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_else(|| serde_json::Value::Array(vec![]))
        };
        Ok(SuiteRecents {
            wordflow: read_json("recents-wordflow.json"),
            boardflow: read_json("recents-boardflow.json"),
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn read_notebooks_meta(app: tauri::AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = resolve_notes_dir(&app)?;
        let path = dir.join(".notebooks.json");
        if !path.exists() {
            return Ok(String::new());
        }
        fs::read_to_string(path).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn write_notebooks_meta(app: tauri::AppHandle, content: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = resolve_notes_dir(&app)?;
        let path = dir.join(".notebooks.json");
        fs::write(path, content).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}
