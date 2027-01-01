//! Link to the browser extension over native messaging: the browser starts this
//! same program as a helper and reads JSON from its output. No open port, and
//! blocking keeps working while the app window is closed.

use crate::{journal::Entry, store};
use std::{
    fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
    process, thread,
    time::Duration,
};

const HOST_NAME: &str = "com.antdist.host";
/// Fixed by the `key` in extension/manifest.json.
const EXTENSION_ORIGIN: &str = "chrome-extension://hlhgghpbcpbkadjbdnphfpkcoinchbii/";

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
    ("icon.png", include_bytes!("../icons/128x128.png")),
];

/// Browsers pass the calling extension's address as an argument.
pub fn started_by_browser() -> bool {
    std::env::args().any(|arg| arg.starts_with("chrome-extension://"))
}

pub fn run_helper() -> ! {
    // The browser closes our input when it quits or the extension goes away.
    thread::spawn(|| {
        let mut input = io::stdin().lock();
        while let Ok(Report { blocked }) = receive(&mut input) {
            store::record(Entry::Blocked { rule_id: &blocked });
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
        let _ = store::beat();
        thread::sleep(Duration::from_secs(1));
    }
}

/// The extension says when it stopped a visit, and which rule did it.
#[derive(serde::Deserialize)]
struct Report {
    blocked: String,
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
    let manifest = serde_json::to_vec_pretty(&serde_json::json!({
        "name": HOST_NAME,
        "description": "AntDist",
        "path": std::env::current_exe()?,
        "type": "stdio",
        "allowed_origins": [EXTENSION_ORIGIN],
    }))?;
    register(&manifest)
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
fn register(manifest: &[u8]) -> io::Result<()> {
    const PROFILES: [&str; 5] = [
        "Google/Chrome",
        "Microsoft Edge",
        "BraveSoftware/Brave-Browser",
        "Arc/User Data",
        "Vivaldi",
    ];
    let support = dirs::config_dir().ok_or(io::ErrorKind::NotFound)?;
    for profile in PROFILES
        .map(|p| support.join(p))
        .iter()
        .filter(|p| p.is_dir())
    {
        let hosts = profile.join("NativeMessagingHosts");
        fs::create_dir_all(&hosts)?;
        write_if_changed(&hosts.join(format!("{HOST_NAME}.json")), manifest)?;
    }
    Ok(())
}

#[cfg(windows)]
fn register(manifest: &[u8]) -> io::Result<()> {
    use winreg::{RegKey, enums::HKEY_CURRENT_USER};
    let path = store::dir().join("native-host.json");
    write_if_changed(&path, manifest)?;
    // Brave and Vivaldi read Chrome's key.
    for vendor in [r"Google\Chrome", r"Microsoft\Edge"] {
        let (key, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(format!(
            r"Software\{vendor}\NativeMessagingHosts\{HOST_NAME}"
        ))?;
        key.set_value("", &path.as_os_str())?;
    }
    Ok(())
}

#[cfg(not(any(windows, target_os = "macos")))]
fn register(_manifest: &[u8]) -> io::Result<()> {
    Err(io::ErrorKind::Unsupported.into())
}
