use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use serde::{Deserialize, Serialize};
use tauri::Manager;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TasksPathSettings {
    tasks_dir: Option<String>,
}

#[derive(Serialize)]
pub struct SavedTaskAsset {
    filename: String,
    path: String,
    size: u64,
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
    let parent = data_dir.parent().unwrap_or(&data_dir);
    let suite_dir = parent.join("FlowSuite");
    fs::create_dir_all(&suite_dir).map_err(|e| e.to_string())?;
    Ok(suite_dir)
}

fn default_tasks_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = flow_suite_dir(app)?.join("TaskFlow").join("projects");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn read_tasks_dir_from_settings(path: &Path) -> Option<PathBuf> {
    let raw = fs::read_to_string(path).ok()?;
    let settings = serde_json::from_str::<TasksPathSettings>(&raw).ok()?;
    let custom = settings.tasks_dir?;
    let trimmed = custom.trim();
    if trimmed.is_empty() {
        return None;
    }
    Some(PathBuf::from(trimmed))
}

fn ensure_custom_tasks_dir(p: &Path) -> Result<PathBuf, String> {
    if p.exists() {
        return Ok(p.to_path_buf());
    }
    if let Some(root) = p.ancestors().last() {
        if !root.as_os_str().is_empty() && !root.exists() {
            return Err(format!("Tasks directory is unreachable: {}", p.display()));
        }
    }
    fs::create_dir_all(p).map_err(|e| e.to_string())?;
    Ok(p.to_path_buf())
}

pub fn resolve_tasks_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    if let Some(settings_path) = resolve_settings_read_path(app) {
        if let Some(p) = read_tasks_dir_from_settings(&settings_path) {
            return ensure_custom_tasks_dir(&p);
        }
    }
    default_tasks_dir(app)
}

fn resolve_tasks_assets_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let assets_dir = resolve_tasks_dir(app)?.join("assets");
    fs::create_dir_all(&assets_dir).map_err(|e| e.to_string())?;
    let _ = app.asset_protocol_scope().allow_directory(&assets_dir, true);
    Ok(assets_dir)
}

fn sanitize_id(id: &str) -> Result<String, String> {
    let clean: String = id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if clean.is_empty() {
        return Err("Invalid identifier".to_string());
    }
    Ok(clean)
}

fn sanitize_asset_ext(ext: Option<&str>) -> String {
    let clean: String = ext
        .unwrap_or("bin")
        .trim()
        .trim_start_matches('.')
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect();
    if clean.is_empty() {
        "bin".to_string()
    } else {
        clean
    }
}

fn clean_asset_filename(filename: &str) -> Result<String, String> {
    Path::new(filename.trim())
        .file_name()
        .and_then(|n| n.to_str())
        .filter(|n| !n.is_empty() && *n != "." && *n != "..")
        .map(|n| n.to_string())
        .ok_or_else(|| "Invalid asset filename".to_string())
}

#[tauri::command]
pub async fn get_tasks_dir(app: tauri::AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = resolve_tasks_dir(&app)?;
        Ok(dir.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn get_tasks_assets_dir(app: tauri::AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = resolve_tasks_assets_dir(&app)?;
        Ok(dir.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn list_task_projects(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = resolve_tasks_dir(&app)?;
        if !dir.exists() {
            return Ok(Vec::new());
        }
        let mut projects = Vec::new();
        let entries = fs::read_dir(&dir).map_err(|e| e.to_string())?;
        for entry in entries.flatten() {
            let path = entry.path();
            let is_dotfile = path
                .file_name()
                .and_then(|n| n.to_str())
                .map(|n| n.starts_with('.'))
                .unwrap_or(false);
            if !is_dotfile && path.extension().and_then(|e| e.to_str()) == Some("json") {
                if let Ok(raw) = fs::read_to_string(&path) {
                    projects.push(raw);
                }
            }
        }
        Ok(projects)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn save_task_project(
    app: tauri::AppHandle,
    id: String,
    content: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_id = sanitize_id(&id)?;
        let dir = resolve_tasks_dir(&app)?;
        let path = dir.join(format!("{}.json", clean_id));
        fs::write(path, content).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn delete_task_project(app: tauri::AppHandle, id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_id = sanitize_id(&id)?;
        let dir = resolve_tasks_dir(&app)?;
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
pub async fn save_task_asset(
    app: tauri::AppHandle,
    project_id: String,
    task_id: String,
    source_path: Option<String>,
    bytes: Option<Vec<u8>>,
    extension: Option<String>,
) -> Result<SavedTaskAsset, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_pid = sanitize_id(&project_id)?;
        let clean_tid = sanitize_id(&task_id)?;
        let assets_dir = resolve_tasks_assets_dir(&app)?;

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

        let mut filename = format!("{}_{}_{}.{}", clean_pid, clean_tid, stamp, ext);
        let mut dest = assets_dir.join(&filename);
        let mut counter = 1u32;
        while dest.exists() {
            filename = format!("{}_{}_{}_{}.{}", clean_pid, clean_tid, stamp, counter, ext);
            dest = assets_dir.join(&filename);
            counter += 1;
        }

        let size = if let Some(src) = source_path {
            fs::copy(&src, &dest).map_err(|e| e.to_string())?;
            fs::metadata(&dest).map(|m| m.len()).unwrap_or(0)
        } else if let Some(data) = bytes {
            let len = data.len() as u64;
            fs::write(&dest, data).map_err(|e| e.to_string())?;
            len
        } else {
            return Err("No asset source path or bytes provided".to_string());
        };

        Ok(SavedTaskAsset {
            filename,
            path: dest.to_string_lossy().to_string(),
            size,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn open_task_asset(app: tauri::AppHandle, filename: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_name = clean_asset_filename(&filename)?;
        let assets_dir = resolve_tasks_assets_dir(&app)?;
        let target = assets_dir.join(&clean_name);
        if !target.exists() {
            return Err("Attachment file no longer exists on disk.".to_string());
        }

        #[cfg(target_os = "windows")]
        {
            std::process::Command::new("explorer")
                .arg(&target)
                .spawn()
                .map_err(|e| format!("Failed to open attachment: {e}"))?;
        }

        #[cfg(target_os = "macos")]
        {
            std::process::Command::new("open")
                .arg(&target)
                .spawn()
                .map_err(|e| format!("Failed to open attachment: {e}"))?;
        }

        #[cfg(all(unix, not(target_os = "macos")))]
        {
            std::process::Command::new("xdg-open")
                .arg(&target)
                .spawn()
                .map_err(|e| format!("Failed to open attachment: {e}"))?;
        }

        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn delete_task_asset(app: tauri::AppHandle, filename: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_name = clean_asset_filename(&filename)?;
        let assets_dir = resolve_tasks_assets_dir(&app)?;
        let target = assets_dir.join(&clean_name);
        if target.exists() {
            fs::remove_file(&target).map_err(|e| e.to_string())?;
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}
