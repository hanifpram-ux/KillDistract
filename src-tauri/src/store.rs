//! Files shared between the app and the helper the browser starts.

use crate::{
    blocking::{Config, Enforcement, Moment, enforce},
    journal::{Entry, Insights, summarize},
};
use chrono::Local;
use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    time::Duration,
};

const CONFIG: &str = "blocking.json";
const FOCUS: &str = "focus-until";
const JOURNAL: &str = "journal.tsv";
/// The browsers the extension can report. Each has its own heartbeat file.
const BROWSERS: [&str; 4] = ["chrome", "edge", "brave", "firefox"];
/// The helper beats every second; allow for a busy computer.
const HEARTBEAT_TIMEOUT: Duration = Duration::from_secs(6);

/// The same folder Tauri uses, found without a running app.
pub fn dir() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("com.antdist.app")
}

/// Replaces the file in one step, so a reader never sees half of it.
fn write(name: &str, content: &[u8]) -> io::Result<()> {
    let path = dir().join(name);
    fs::create_dir_all(dir())?;
    // The app and each browser's helper may write at the same moment.
    let temporary = path.with_extension(format!("{}.tmp", std::process::id()));
    fs::write(&temporary, content)?;
    fs::rename(temporary, path)
}

fn read_config(path: &Path) -> io::Result<Config> {
    match fs::read(path) {
        Ok(bytes) => Ok(serde_json::from_slice(&bytes)?),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Config::default()),
        Err(e) => Err(e),
    }
}

/// For the app. An unreadable file is set aside rather than overwritten.
pub fn load_config() -> Config {
    let path = dir().join(CONFIG);
    read_config(&path)
        .unwrap_or_else(|error| {
            eprintln!("Could not read {}: {error}", path.display());
            let _ = fs::rename(&path, path.with_extension("broken.json"));
            Config::default()
        })
        .with_catalog()
}

/// As it is now, which may be newer than what the app holds. An error if
/// nothing was ever saved.
pub fn config_from_disk() -> io::Result<Config> {
    let path = dir().join(CONFIG);
    fs::metadata(&path)?;
    read_config(&path).map(Config::with_catalog)
}

/// The same for a change made before anything was saved.
pub fn config_or_default() -> io::Result<Config> {
    read_config(&dir().join(CONFIG)).map(Config::with_catalog)
}

pub fn save_config(config: &Config) -> io::Result<()> {
    write(CONFIG, &serde_json::to_vec_pretty(config)?)
}

pub fn save_focus(until: Option<i64>) -> io::Result<()> {
    write(
        FOCUS,
        until.map(|t| t.to_string()).unwrap_or_default().as_bytes(),
    )
}

fn focus_until() -> Option<i64> {
    fs::read_to_string(dir().join(FOCUS)).ok()?.parse().ok()
}

pub fn moment(focus_until: Option<i64>) -> Moment {
    let now = Local::now();
    Moment {
        now: now.naive_local(),
        now_ms: now.timestamp_millis(),
        focus_until,
    }
}

/// A lost line is not worth interrupting anyone for.
pub fn record(entry: Entry) {
    let line = entry.line(Local::now().date_naive());
    let result = fs::create_dir_all(dir()).and_then(|()| {
        fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(dir().join(JOURNAL))?
            .write_all(line.as_bytes())
    });
    if let Err(error) = result {
        eprintln!("Could not write the journal: {error}");
    }
}

pub fn insights() -> Insights {
    let log = fs::read_to_string(dir().join(JOURNAL)).unwrap_or_default();
    summarize(&log, Local::now().date_naive())
}

/// For the helper, which only has the files to go by.
pub fn enforcement_from_disk() -> io::Result<Enforcement> {
    Ok(enforce(
        &read_config(&dir().join(CONFIG))?,
        moment(focus_until()),
    ))
}

fn heartbeat(browser: &str) -> String {
    format!("browser-heartbeat-{browser}")
}

pub fn known_browser(name: &str) -> Option<&'static str> {
    BROWSERS.into_iter().find(|known| *known == name)
}

pub fn beat(browser: &'static str) -> io::Result<()> {
    write(&heartbeat(browser), b"")
}

pub fn connected_browsers() -> Vec<&'static str> {
    BROWSERS
        .into_iter()
        .filter(|browser| {
            fs::metadata(dir().join(heartbeat(browser)))
                .and_then(|m| m.modified())
                .is_ok_and(|t| t.elapsed().is_ok_and(|age| age < HEARTBEAT_TIMEOUT))
        })
        .collect()
}
