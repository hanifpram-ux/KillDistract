//! Link to the browser extension over native messaging: the browser starts this
//! same program as a helper and reads JSON from its output. No open port, and
//! blocking keeps working while the app window is closed.

use crate::{journal::Entry, settings::Adblock, store};
use std::{
    fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
    process,
    sync::OnceLock,
    thread,
    time::Duration,
};

const HOST_NAME: &str = "com.antdist.host";
/// Fixed by the `key` in extension/manifest.json.
const EXTENSION_ORIGIN: &str = "chrome-extension://hlhgghpbcpbkadjbdnphfpkcoinchbii/";

/// The same for Firefox, from `browser_specific_settings` there.
const FIREFOX_ID: &str = "antdist@extension";

const EXTENSION_FILES: &[(&str, &[u8])] = &[
    (
        "manifest.json",
        include_bytes!("../../extension/manifest.json"),
    ),
    (
        "background.js",
        include_bytes!("../../extension/background.js"),
    ),
    ("adblock.js", include_bytes!("../../extension/adblock.js")),
    ("match.js", include_bytes!("../../extension/match.js")),
    ("content.js", include_bytes!("../../extension/content.js")),
    (
        "blocked.html",
        include_bytes!("../../extension/blocked.html"),
    ),
    ("blocked.css", include_bytes!("../../extension/blocked.css")),
    ("blocked.js", include_bytes!("../../extension/blocked.js")),
    ("popup.html", include_bytes!("../../extension/popup.html")),
    ("popup.css", include_bytes!("../../extension/popup.css")),
    ("popup.js", include_bytes!("../../extension/popup.js")),
    ("picker.js", include_bytes!("../../extension/picker.js")),
    ("youtube.js", include_bytes!("../../extension/youtube.js")),
    (
        "inter.woff2",
        include_bytes!(
            "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2"
        ),
    ),
    ("icon.png", include_bytes!("../icons/128x128.png")),
];

/// Browsers pass the calling extension as an argument.
pub fn started_by_browser() -> bool {
    std::env::args().any(|arg| arg.starts_with("chrome-extension://") || arg == FIREFOX_ID)
}

pub fn run_helper() -> ! {
    static BROWSER: OnceLock<&str> = OnceLock::new();
    // The browser closes our input when it quits or the extension goes away.
    thread::spawn(|| {
        let mut input = io::stdin().lock();
        while let Ok(report) = receive(&mut input) {
            match report {
                Report::Browser(name) => {
                    if let Some(name) = store::known_browser(&name) {
                        let _ = BROWSER.set(name);
                    }
                }
                Report::Blocked(rule_id) => store::record(Entry::Blocked { rule_id: &rule_id }),
                Report::AdsOnSite { site, on } => {
                    change_adblock(|adblock| adblock.set_site(&site, on));
                }
                Report::TurnAdsOn(()) => change_adblock(|adblock| {
                    adblock.turn_on();
                    Ok(())
                }),
                Report::OpenApp(()) => {
                    if let Err(error) = open_app() {
                        eprintln!("Could not open the app: {error}");
                    }
                }
            }
        }
        process::exit(0);
    });

    let mut sent = None;
    loop {
        // On a read error, keep what is in force rather than unblock everything.
        if let Ok(current) = store::enforcement_from_disk()
            && sent.as_ref() != Some(&current)
        {
            let body = serde_json::to_vec(&current).expect("enforcement serializes");
            if send(&body).is_err() {
                process::exit(0);
            }
            sent = Some(current);
        }
        if let Some(browser) = BROWSER.get() {
            let _ = store::beat(browser);
        }
        thread::sleep(Duration::from_secs(1));
    }
}

/// The app, if it runs, notices the new file.
fn change_adblock(change: impl FnOnce(&mut Adblock) -> Result<(), String>) {
    let result = store::config_or_default()
        .map_err(|e| e.to_string())
        .and_then(|mut config| {
            change(&mut config.settings.adblock)?;
            store::save_config(&config).map_err(|e| e.to_string())
        });
    if let Err(error) = result {
        eprintln!("Could not change ad blocking: {error}");
    }
}

/// Starts the app, or brings forward the one that runs.
fn open_app() -> io::Result<()> {
    let program = program()?;
    // macOS opens the bundle, three levels above the program in it.
    let bundle = program
        .ancestors()
        .nth(3)
        .filter(|dir| dir.extension().is_some_and(|e| e == "app"));
    match bundle {
        Some(bundle) => process::Command::new("/usr/bin/open").arg(bundle).spawn(),
        None => process::Command::new(&program).spawn(),
    }
    .map(drop)
}

/// What the extension tells us.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
enum Report {
    /// Which browser it runs in. Sent first.
    Browser(String),
    /// It stopped a visit because of the rule with this id.
    Blocked(String),
    /// The panel in the browser turned ad blocking on or off for one site.
    AdsOnSite { site: String, on: bool },
    /// It turned ad blocking on.
    TurnAdsOn(()),
    /// It asked for the app window.
    OpenApp(()),
}

fn receive(input: &mut impl Read) -> io::Result<Report> {
    const LIMIT: u32 = 4096;
    let mut length = [0; 4];
    input.read_exact(&mut length)?;
    let length = u32::from_ne_bytes(length);
    if length > LIMIT {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut body = vec![0; length as usize];
    input.read_exact(&mut body)?;
    Ok(serde_json::from_slice(&body)?)
}

fn send(body: &[u8]) -> io::Result<()> {
    let mut out = io::stdout().lock();
    out.write_all(&(body.len() as u32).to_ne_bytes())?;
    out.write_all(body)?;
    out.flush()
}

pub fn extension_dir() -> PathBuf {
    store::dir().join("extension")
}

/// The file to start this app with. An AppImage unpacks itself to a new place
/// each time, so there it is the image.
fn program() -> io::Result<PathBuf> {
    match std::env::var_os("APPIMAGE") {
        Some(image) if cfg!(target_os = "linux") => Ok(image.into()),
        _ => std::env::current_exe(),
    }
}

/// Writes the extension to disk and tells installed browsers how to reach us.
/// The filter lists are too large for the program itself, so they come from
/// `ad_lists`, a folder that ships beside it.
pub fn install(ad_lists: &Path) -> io::Result<()> {
    let dir = extension_dir();
    fs::create_dir_all(dir.join("adblock"))?;
    // First, because the manifest refers to them.
    for file in fs::read_dir(ad_lists)? {
        let file = file?;
        let target = dir.join("adblock").join(file.file_name());
        write_if_changed(&target, &fs::read(file.path())?)?;
    }
    for (name, content) in EXTENSION_FILES {
        write_if_changed(&dir.join(name), content)?;
    }
    let program = program()?;
    let manifest = |allowed: &str, caller: &str| {
        serde_json::to_vec_pretty(&serde_json::json!({
            "name": HOST_NAME,
            "description": "AntDist",
            "path": program,
            "type": "stdio",
            allowed: [caller],
        }))
    };
    register(
        &manifest("allowed_origins", EXTENSION_ORIGIN)?,
        &manifest("allowed_extensions", FIREFOX_ID)?,
    )
}

fn write_if_changed(path: &Path, content: &[u8]) -> io::Result<()> {
    let mut old = Vec::new();
    if let Ok(mut file) = fs::File::open(path) {
        file.read_to_end(&mut old)?;
    }
    if old == content {
        Ok(())
    } else {
        fs::write(path, content)
    }
}

#[cfg(target_os = "macos")]
fn register(chromium: &[u8], firefox: &[u8]) -> io::Result<()> {
    // Where each browser keeps its data, and where it looks for programs like ours.
    const BROWSERS: [(&str, &str); 6] = [
        ("Google/Chrome", "Google/Chrome"),
        ("Microsoft Edge", "Microsoft Edge"),
        ("BraveSoftware/Brave-Browser", "BraveSoftware/Brave-Browser"),
        ("Arc/User Data", "Arc/User Data"),
        ("Vivaldi", "Vivaldi"),
        ("Firefox", "Mozilla"),
    ];
    let support = dirs::config_dir().ok_or(io::ErrorKind::NotFound)?;
    for (data, lookup) in BROWSERS {
        if !support.join(data).is_dir() {
            continue;
        }
        let hosts = support.join(lookup).join("NativeMessagingHosts");
        fs::create_dir_all(&hosts)?;
        let manifest = if data == "Firefox" { firefox } else { chromium };
        write_if_changed(&hosts.join(format!("{HOST_NAME}.json")), manifest)?;
    }
    Ok(())
}

#[cfg(windows)]
fn register(chromium: &[u8], firefox: &[u8]) -> io::Result<()> {
    use winreg::{RegKey, enums::HKEY_CURRENT_USER};
    // Brave and Vivaldi read Chrome's key.
    for (vendor, file, manifest) in [
        (r"Google\Chrome", "native-host.json", chromium),
        (r"Microsoft\Edge", "native-host.json", chromium),
        ("Mozilla", "native-host-firefox.json", firefox),
    ] {
        let path = store::dir().join(file);
        write_if_changed(&path, manifest)?;
        let (key, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(format!(
            r"Software\{vendor}\NativeMessagingHosts\{HOST_NAME}"
        ))?;
        key.set_value("", &path.as_os_str())?;
    }
    Ok(())
}

#[cfg(target_os = "linux")]
fn register(chromium: &[u8], firefox: &[u8]) -> io::Result<()> {
    const CHROMIUM: [&str; 6] = [
        "google-chrome",
        "google-chrome-beta",
        "chromium",
        "microsoft-edge",
        "BraveSoftware/Brave-Browser",
        "vivaldi",
    ];
    let config = dirs::config_dir().ok_or(io::ErrorKind::NotFound)?;
    let home = dirs::home_dir().ok_or(io::ErrorKind::NotFound)?;
    let file = format!("{HOST_NAME}.json");
    for browser in CHROMIUM.map(|name| config.join(name)) {
        if browser.is_dir() {
            let hosts = browser.join("NativeMessagingHosts");
            fs::create_dir_all(&hosts)?;
            write_if_changed(&hosts.join(&file), chromium)?;
        }
    }
    // Firefox looks here wherever it keeps its profiles.
    let hosts = home.join(".mozilla/native-messaging-hosts");
    fs::create_dir_all(&hosts)?;
    write_if_changed(&hosts.join(&file), firefox)
}
