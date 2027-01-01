//! Finds installed desktop apps, and asks blocked ones to quit the same way
//! their own Quit command does, so they can still offer to save work.

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
pub struct App {
    /// Bundle id on macOS, file name on Windows.
    pub id: String,
    pub name: String,
}

/// Apps to choose from, by name, without this one.
pub fn installed() -> Vec<App> {
    let mut apps = platform::installed();
    apps.sort_by_key(|app| app.name.to_lowercase());
    apps.dedup_by(|a, b| a.id == b.id);
    apps
}

/// Asks an app to quit. Returns whether it was running.
pub use platform::close;

#[cfg(target_os = "macos")]
mod platform {
    use super::App;
    use objc2_app_kit::NSRunningApplication;
    use objc2_foundation::{NSBundle, NSString};
    use std::{fs, path::Path};

    pub fn installed() -> Vec<App> {
        let mut apps = vec![];
        let home = dirs::home_dir().unwrap_or_default().join("Applications");
        for root in [
            Path::new("/Applications"),
            Path::new("/System/Applications"),
            &home,
        ] {
            // One level down covers folders such as Utilities.
            collect(root, 1, &mut apps);
        }
        apps
    }

    fn collect(folder: &Path, depth: u32, apps: &mut Vec<App>) {
        for path in fs::read_dir(folder)
            .into_iter()
            .flatten()
            .flatten()
            .map(|e| e.path())
        {
            if path.extension().is_some_and(|e| e == "app") {
                let bundle = NSBundle::bundleWithPath(&NSString::from_str(&path.to_string_lossy()));
                let id = bundle
                    .and_then(|b| b.bundleIdentifier())
                    .map(|id| id.to_string());
                if let (Some(id), Some(name)) = (id, path.file_stem())
                    && id != "com.killdistract.app"
                {
                    apps.push(App {
                        id,
                        name: name.to_string_lossy().into_owned(),
                    });
                }
            } else if depth > 0 && path.is_dir() {
                collect(&path, depth - 1, apps);
            }
        }
    }

    pub fn close(bundle_id: &str) -> bool {
        let id = NSString::from_str(bundle_id);
        let running = NSRunningApplication::runningApplicationsWithBundleIdentifier(&id);
        for app in &running {
            app.terminate();
        }
        !running.is_empty()
    }
}

#[cfg(windows)]
mod platform {
    use super::App;
    use std::{os::windows::process::CommandExt, process::Command};

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    /// Start menu shortcuts give readable names and the program behind them.
    const LIST_SHORTCUTS: &str = r#"
        [Console]::OutputEncoding = [Text.Encoding]::UTF8
        $shell = New-Object -ComObject WScript.Shell
        $menus = "$env:ProgramData\Microsoft\Windows\Start Menu", "$env:APPDATA\Microsoft\Windows\Start Menu"
        $apps = Get-ChildItem $menus -Recurse -Filter *.lnk -ErrorAction SilentlyContinue | ForEach-Object {
            $target = $shell.CreateShortcut($_.FullName).TargetPath
            if ($target -like '*.exe') { @{ id = [IO.Path]::GetFileName($target); name = $_.BaseName } }
        }
        ConvertTo-Json @($apps) -Compress"#;

    /// Shared hosts and parts of Windows itself: closing these would hit far
    /// more than the app someone picked.
    const NOT_APPS: [&str; 10] = [
        "explorer.exe",
        "cmd.exe",
        "powershell.exe",
        "pwsh.exe",
        "rundll32.exe",
        "msiexec.exe",
        "control.exe",
        "mmc.exe",
        "update.exe",
        "killdistract.exe",
    ];

    pub fn installed() -> Vec<App> {
        let output = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", LIST_SHORTCUTS])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
        let mut apps: Vec<App> = output
            .ok()
            .and_then(|o| serde_json::from_slice(&o.stdout).ok())
            .unwrap_or_default();
        apps.retain(|app| {
            let id = app.id.to_lowercase();
            !NOT_APPS.contains(&id.as_str()) && !id.contains("unins")
        });
        apps
    }

    pub fn close(executable: &str) -> bool {
        let running = is_running(executable);
        if running {
            let _ = Command::new("taskkill")
                .args(["/IM", executable])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
        }
        running
    }

    fn is_running(executable: &str) -> bool {
        use windows_sys::Win32::{
            Foundation::{CloseHandle, INVALID_HANDLE_VALUE},
            System::Diagnostics::ToolHelp::{
                CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
                TH32CS_SNAPPROCESS,
            },
        };
        // SAFETY: the entry outlives both calls and has its size set as they
        // require, and the snapshot is checked before use and closed once.
        unsafe {
            let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snapshot == INVALID_HANDLE_VALUE {
                return false;
            }
            let mut entry: PROCESSENTRY32W = std::mem::zeroed();
            entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
            let mut found = false;
            let mut more = Process32FirstW(snapshot, &mut entry) != 0;
            while more && !found {
                let length = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(0);
                let name = String::from_utf16_lossy(&entry.szExeFile[..length]);
                found = name.eq_ignore_ascii_case(executable);
                more = Process32NextW(snapshot, &mut entry) != 0;
            }
            CloseHandle(snapshot);
            found
        }
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
mod platform {
    pub fn installed() -> Vec<super::App> {
        vec![]
    }
    pub fn close(_app: &str) -> bool {
        false
    }
}
