use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

/// Focus a running Flow Suite app window or launch it (installed binary or dev server).
pub fn focus_or_launch_app(
    app_name: &str,
    bin_name: &str,
    dev_dir_name: &str,
) -> Result<String, String> {
    #[cfg(target_os = "macos")]
    {
        let focus_script = format!(
            "tell application \"System Events\" to set frontmost of every process whose name is \"{}\" or name is \"{}\" to true",
            app_name, bin_name
        );
        if let Ok(out) = Command::new("osascript").arg("-e").arg(&focus_script).output() {
            if out.status.success() {
                let running = Command::new("pgrep")
                    .args(["-xi", app_name])
                    .output()
                    .map(|p| p.status.success())
                    .unwrap_or(false)
                    || Command::new("pgrep")
                        .args(["-xi", bin_name])
                        .output()
                        .map(|p| p.status.success())
                        .unwrap_or(false);
                if running {
                    return Ok("focused".to_string());
                }
            }
        }
        if let Ok(out) = Command::new("open").arg("-a").arg(app_name).output() {
            if out.status.success() {
                return Ok("launched".to_string());
            }
        }
        if cfg!(debug_assertions) {
            if let Some(root) = Path::new(env!("CARGO_MANIFEST_DIR"))
                .parent()
                .and_then(|p| p.parent())
            {
                let sibling = root.join(dev_dir_name);
                if sibling.exists() {
                    let cmd = format!(
                        "cd '{}' && nohup npm run tauri dev >/tmp/{}-dev.log 2>&1 &",
                        sibling.display(),
                        dev_dir_name.to_lowercase()
                    );
                    if Command::new("sh").arg("-c").arg(&cmd).spawn().is_ok() {
                        return Ok("launched-dev".to_string());
                    }
                }
            }
        }
        return Err(format!("{app_name} is not installed or running"));
    }

    #[cfg(target_os = "windows")]
    {
        if focus_windows_app(app_name, bin_name) {
            return Ok("focused".to_string());
        }

        if let Some(exe_path) = find_windows_exe(app_name, bin_name) {
            Command::new(&exe_path)
                .spawn()
                .map_err(|err| format!("Failed to launch {app_name}: {err}"))?;
            return Ok("launched".to_string());
        }

        if cfg!(debug_assertions) {
            if let Some(root) = Path::new(env!("CARGO_MANIFEST_DIR"))
                .parent()
                .and_then(|p| p.parent())
            {
                let sibling = root.join(dev_dir_name);
                if sibling.exists() {
                    Command::new("cmd")
                        .args(["/C", "npm", "run", "tauri", "dev"])
                        .current_dir(&sibling)
                        .creation_flags(CREATE_NO_WINDOW)
                        .spawn()
                        .map_err(|err| format!("Failed to launch {app_name} dev server: {err}"))?;
                    return Ok("launched-dev".to_string());
                }
            }
        }

        return Err(format!("{app_name} is not installed or running"));
    }

    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        let _ = (app_name, bin_name, dev_dir_name);
        Err(format!(
            "Cross-app launching is not supported on this OS for {app_name}"
        ))
    }
}

#[cfg(target_os = "windows")]
fn focus_windows_app(app_name: &str, bin_name: &str) -> bool {
    let ps_script = format!(
        "$names = @('{bin_name}', '{app_name}'); \
         $proc = Get-Process -ErrorAction SilentlyContinue | Where-Object {{ $names -contains $_.ProcessName -and $_.MainWindowHandle -ne 0 }} | Select-Object -First 1; \
         if (-not $proc) {{ exit 1 }}; \
         Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class WinFocus {{ [DllImport(\"user32.dll\")] public static extern bool IsIconic(IntPtr hWnd); [DllImport(\"user32.dll\")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow); [DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(IntPtr hWnd); }}' -ErrorAction SilentlyContinue; \
         if ([WinFocus]::IsIconic($proc.MainWindowHandle)) {{ [WinFocus]::ShowWindow($proc.MainWindowHandle, 9) | Out-Null }}; \
         [WinFocus]::SetForegroundWindow($proc.MainWindowHandle) | Out-Null; \
         exit 0"
    );
    Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            &ps_script,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map(|out| out.status.success())
        .unwrap_or(false)
}

#[cfg(target_os = "windows")]
fn find_windows_exe(app_name: &str, bin_name: &str) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Ok(current_exe) = std::env::current_exe() {
        if let Some(dir) = current_exe.parent() {
            candidates.push(dir.join(format!("{bin_name}.exe")));
            candidates.push(dir.join(format!("{app_name}.exe")));
            if let Some(parent) = dir.parent() {
                candidates.push(parent.join(app_name).join(format!("{bin_name}.exe")));
                candidates.push(parent.join(app_name).join(format!("{app_name}.exe")));
            }
        }
    }

    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let base = PathBuf::from(local_app_data).join("Programs").join(app_name);
        candidates.push(base.join(format!("{bin_name}.exe")));
        candidates.push(base.join(format!("{app_name}.exe")));
    }

    if let Ok(program_files) = std::env::var("ProgramFiles") {
        let base = PathBuf::from(program_files).join(app_name);
        candidates.push(base.join(format!("{bin_name}.exe")));
        candidates.push(base.join(format!("{app_name}.exe")));
    }

    candidates.into_iter().find(|p| p.is_file())
}
