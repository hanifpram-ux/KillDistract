//! Finds installed desktop apps, and asks blocked ones to quit the same way
//! their own Quit command does, so they can still offer to save work.

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
pub struct App {
    /// Bundle id on macOS, file name on Windows, name of the menu entry on Linux.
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
                    && id != "com.antdist.app"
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
        "antdist.exe",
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

#[cfg(target_os = "linux")]
mod platform {
    use super::App;
    use std::{
        collections::HashMap,
        env, fs,
        os::unix::fs::MetadataExt,
        path::{Path, PathBuf},
    };

    /// Folders with `.desktop` files, one for each app in the menu.
    fn menus() -> Vec<PathBuf> {
        let data = dirs::data_dir().unwrap_or_default();
        let shared = env::var("XDG_DATA_DIRS").unwrap_or_default();
        let mut roots = vec![data.clone(), data.join("flatpak/exports/share")];
        roots.extend(env::split_paths(&shared).filter(|p| p.is_absolute()));
        roots.extend(
            [
                "/usr/local/share",
                "/usr/share",
                "/var/lib/flatpak/exports/share",
                "/var/lib/snapd/desktop",
            ]
            .map(PathBuf::from),
        );
        roots.iter().map(|root| root.join("applications")).collect()
    }

    /// What a `.desktop` file says, as far as it matters here.
    #[derive(Debug, Default, PartialEq)]
    pub(super) struct Entry {
        pub name: String,
        /// The command line, without the placeholders for files.
        pub exec: Vec<String>,
        pub listed: bool,
    }

    pub(super) fn parse(text: &str) -> Entry {
        let values: HashMap<&str, &str> = text
            .lines()
            .skip_while(|line| line.trim() != "[Desktop Entry]")
            .skip(1)
            .take_while(|line| !line.starts_with('['))
            .filter_map(|line| line.split_once('='))
            .map(|(key, value)| (key.trim(), value.trim()))
            .collect();
        let value = |key| values.get(key).copied().unwrap_or_default();
        Entry {
            name: value("Name").into(),
            exec: words(value("Exec")),
            listed: value("Type") == "Application"
                && value("NoDisplay") != "true"
                && value("Hidden") != "true",
        }
    }

    fn words(line: &str) -> Vec<String> {
        let mut words = vec![];
        let mut word = String::new();
        let mut quoted = false;
        let mut letters = line.chars();
        while let Some(letter) = letters.next() {
            match letter {
                '"' => quoted = !quoted,
                '\\' if quoted => word.extend(letters.next()),
                ' ' if !quoted => words.push(std::mem::take(&mut word)),
                _ => word.push(letter),
            }
        }
        words.push(word);
        words.retain(|w| !w.is_empty() && !(w.len() == 2 && w.starts_with('%')));
        words
    }

    pub fn installed() -> Vec<App> {
        let mut apps: Vec<App> = vec![];
        for path in menus()
            .iter()
            .filter_map(|menu| fs::read_dir(menu).ok())
            .flatten()
            .flatten()
            .map(|file| file.path())
        {
            if path.extension().is_none_or(|e| e != "desktop") {
                continue;
            }
            let Some(id) = path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            // The first folder wins, as it does in the menu itself.
            if id.eq_ignore_ascii_case("antdist") || apps.iter().any(|app| app.id == id) {
                continue;
            }
            let entry = parse(&fs::read_to_string(&path).unwrap_or_default());
            if entry.listed && !entry.name.is_empty() && !entry.exec.is_empty() {
                apps.push(App {
                    id: id.into(),
                    name: entry.name,
                });
            }
        }
        apps
    }

    /// How to recognise the processes of one app.
    #[derive(Debug, Default, PartialEq)]
    pub(super) struct Traits {
        /// Its name as the desktop puts it in the process group.
        pub unit: String,
        /// The program's own name.
        pub program: Option<String>,
        /// A folder that holds nothing but this app.
        pub folder: Option<PathBuf>,
    }

    /// Programs that run others. Their own name says nothing about the app.
    const RUNNERS: [&str; 12] = [
        "sh", "bash", "env", "python", "python3", "perl", "java", "gjs", "node", "electron",
        "wine", "flatpak",
    ];

    pub(super) fn traits(id: &str, exec: &[String], resolve: impl Fn(&str) -> PathBuf) -> Traits {
        let unit = id.replace('-', "\\x2d");
        // Skip `env NAME=value` in front of the program.
        let program = exec
            .iter()
            .find(|word| !word.contains('=') && !word.ends_with("/env") && *word != "env");
        let nameless = Traits {
            unit,
            ..Traits::default()
        };
        let Some(program) = program else {
            return nameless;
        };
        let name = program.rsplit('/').next().unwrap_or(program);
        // A game's entry starts Steam; closing Steam for it would go too far.
        if RUNNERS.contains(&name) || exec.iter().any(|word| word.starts_with("steam://")) {
            return nameless;
        }
        let real = resolve(program);
        let folder = match real.strip_prefix("/snap/bin") {
            Ok(snap) => Some(Path::new("/snap").join(snap)),
            Err(_) => own_folder(&real),
        };
        Traits {
            program: Some(name.into()),
            folder,
            ..nameless
        }
    }

    /// Such as /opt/google/chrome, or /usr/share/code for /usr/share/code/bin/code.
    fn own_folder(program: &Path) -> Option<PathBuf> {
        let mut folder = program.parent()?;
        if folder.ends_with("bin") {
            folder = folder.parent()?;
        }
        let deep = folder.components().count() > 2;
        let parent = folder.parent()?;
        let under = |roots: &[&str]| roots.iter().any(|root| parent == Path::new(root));
        (deep && !under(&["/usr", "/usr/local"]) || under(&["/opt"])).then(|| folder.into())
    }

    /// Follows links from the name in the menu to the real file.
    fn resolve(program: &str) -> PathBuf {
        let path = if program.starts_with('/') {
            PathBuf::from(program)
        } else {
            env::var_os("PATH")
                .iter()
                .flat_map(env::split_paths)
                .map(|folder| folder.join(program))
                .find(|path| path.exists())
                .unwrap_or_default()
        };
        // Every snap links to the same program.
        if path.starts_with("/snap/bin") {
            return path;
        }
        path.canonicalize().unwrap_or(path)
    }

    #[derive(Debug, Default)]
    pub(super) struct Process {
        pub id: i32,
        pub parent: i32,
        pub program: PathBuf,
        /// The name the system shows, at most 15 bytes.
        pub short_name: String,
        /// The name it was started under.
        pub called: String,
        pub group: String,
    }

    impl Process {
        /// `None` for one that has ended, or is someone else's.
        fn read(folder: &Path, user: u32) -> Option<Self> {
            let id = folder.file_name()?.to_str()?.parse().ok()?;
            if fs::metadata(folder).ok()?.uid() != user {
                return None;
            }
            let text = |name| fs::read_to_string(folder.join(name)).unwrap_or_default();
            // After the name, which may hold spaces and brackets itself.
            let stat = text("stat");
            let parent = stat
                .rsplit_once(')')?
                .1
                .split_whitespace()
                .nth(1)?
                .parse()
                .ok()?;
            let command = fs::read(folder.join("cmdline")).unwrap_or_default();
            let command = command.split(|&byte| byte == 0).next().unwrap_or_default();
            let called = String::from_utf8_lossy(command);
            Some(Self {
                id,
                parent,
                program: fs::read_link(folder.join("exe")).unwrap_or_default(),
                short_name: text("comm").trim().into(),
                called: called.rsplit('/').next().unwrap_or_default().into(),
                group: text("cgroup"),
            })
        }

        pub(super) fn belongs_to(&self, app: &Traits) -> bool {
            // GNOME and KDE start each app in a group such as
            // app-gnome-org.telegram.desktop-1234.scope.
            let in_group = self.group.lines().any(|line| {
                let unit = line.rsplit('/').next().unwrap_or_default();
                unit.strip_prefix("app-").is_some_and(|rest| {
                    [&app.unit, &app.unit.replace("\\x2d", "-")]
                        .iter()
                        .any(|name| {
                            rest.split_once(name.as_str())
                                .is_some_and(|(before, after)| {
                                    (before.is_empty() || before.ends_with('-'))
                                        && after.starts_with(['-', '@', '.'])
                                })
                        })
                })
            });
            let named = app.program.as_ref().is_some_and(|name| {
                let short = name.get(..15).unwrap_or(name);
                self.called == *name || self.short_name == short
            });
            let in_folder = app
                .folder
                .as_ref()
                .is_some_and(|folder| self.program.starts_with(folder));
            in_group || named || in_folder
        }
    }

    pub fn close(id: &str) -> bool {
        let entry = menus()
            .iter()
            .find_map(|menu| fs::read_to_string(menu.join(format!("{id}.desktop"))).ok())
            .map(|text| parse(&text));
        // Not installed, so it cannot be running.
        let Some(entry) = entry else {
            return false;
        };
        let app = traits(id, &entry.exec, resolve);
        // SAFETY: takes nothing and cannot fail.
        let user = unsafe { libc::getuid() };
        let processes: Vec<Process> = fs::read_dir("/proc")
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|folder| Process::read(&folder.path(), user))
            .filter(|process| process.belongs_to(&app))
            .collect();
        for process in &processes {
            // The first process of an app ends its own helpers.
            if !processes.iter().any(|other| other.id == process.parent) {
                // SAFETY: only sends a signal to a process of the same user.
                unsafe { libc::kill(process.id, libc::SIGTERM) };
            }
        }
        !processes.is_empty()
    }
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::platform::*;
    use std::path::PathBuf;

    fn app(id: &str, exec: &str, real: &str) -> Traits {
        let entry = parse(&format!("[Desktop Entry]\nExec={exec}\n"));
        traits(id, &entry.exec, |_| PathBuf::from(real))
    }

    #[test]
    fn a_menu_entry_is_read() {
        let entry = parse(
            "# comment\n[Desktop Entry]\nType=Application\nName=My App\nName[id]=Aplikasi\n\
             Exec=\"/opt/My App/run\" --new %U\n[Desktop Action x]\nName=Other\nNoDisplay=true\n",
        );
        assert_eq!(entry.name, "My App");
        assert_eq!(entry.exec, ["/opt/My App/run", "--new"]);
        assert!(entry.listed);
        assert!(!parse("[Desktop Entry]\nType=Application\nNoDisplay=true\n").listed);
    }

    #[test]
    fn an_app_is_known_by_its_own_folder_but_never_by_a_shared_one() {
        let folder = |exec, real| app("x", exec, real).folder;
        assert_eq!(
            folder(
                "/usr/bin/google-chrome-stable %U",
                "/opt/google/chrome/google-chrome"
            ),
            Some("/opt/google/chrome".into())
        );
        assert_eq!(
            folder("code %F", "/usr/share/code/bin/code"),
            Some("/usr/share/code".into())
        );
        assert_eq!(
            folder("env A=b /snap/bin/discord %U", "/snap/bin/discord"),
            Some("/snap/discord".into())
        );
        for shared in [
            "/usr/bin/gedit",
            "/usr/games/chess",
            "/usr/local/bin/x",
            "/bin/x",
        ] {
            assert_eq!(folder(shared, shared), None, "{shared}");
        }
    }

    #[test]
    fn running_an_app_through_another_program_does_not_name_that_program() {
        for exec in [
            "python3 /usr/share/foo/foo.py",
            "steam steam://rungameid/4",
            "flatpak run org.x.Y",
        ] {
            let app = app("x", exec, "/usr/bin/python3");
            assert_eq!((app.program, app.folder), (None, None), "{exec}");
        }
    }

    #[test]
    fn a_process_is_matched_by_group_name_or_folder() {
        let telegram = app(
            "org.telegram.desktop",
            "Telegram -- %u",
            "/usr/bin/Telegram",
        );
        let group = |name: &str| Process {
            group: format!("0::/user.slice/user-1000.slice/app.slice/{name}\n"),
            ..Process::default()
        };
        assert!(group("app-gnome-org.telegram.desktop-4242.scope").belongs_to(&telegram));
        assert!(group("app-org.telegram.desktop@ab12.service").belongs_to(&telegram));
        assert!(group("app-flatpak-org.telegram.desktop-77.scope").belongs_to(&telegram));
        assert!(!group("app-gnome-org.telegram.desktop2-4242.scope").belongs_to(&telegram));
        assert!(!group("session-2.scope").belongs_to(&telegram));

        let called = |name: &str| Process {
            called: name.into(),
            ..Process::default()
        };
        assert!(called("Telegram").belongs_to(&telegram));
        assert!(!called("").belongs_to(&telegram));

        let dashed = app(
            "google-chrome",
            "google-chrome",
            "/opt/google/chrome/google-chrome",
        );
        assert!(group("app-gnome-google\\x2dchrome-1.scope").belongs_to(&dashed));
        let helper = Process {
            program: "/opt/google/chrome/chrome".into(),
            ..Process::default()
        };
        assert!(helper.belongs_to(&dashed));
        assert!(!helper.belongs_to(&telegram));
    }
}
