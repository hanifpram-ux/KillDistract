mod blocking;
mod browser;
mod clock;
mod desktop_apps;
mod i18n;
mod journal;
mod settings;
mod sound;
mod store;
mod timer;

use blocking::{Config, Enforcement, Moment, Rule, When, enforce};
use clock::awake_time;
use journal::{Entry, Insights};
use serde::Serialize;
use settings::Settings;
use std::{
    collections::HashSet,
    sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError},
    thread,
    time::Duration,
};
use tauri::{
    AppHandle, Emitter, Manager, RunEvent, State, UserAttentionType, WindowEvent, Wry,
    menu::{Menu, MenuItem},
    path::BaseDirectory,
    tray::TrayIconBuilder,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_opener::OpenerExt;
use timer::{Mode, Snapshot, Timer};

const TIMER_EVENT: &str = "timer";
const TRAY_ID: &str = "main";
const STATUS_EVENT: &str = "blocking-status";
/// Passed when the system starts the app at login.
const HIDDEN_ARG: &str = "--hidden";
const WATCH_INTERVAL: Duration = Duration::from_secs(1);

/// An error for the window: its key in the translations, then the details.
fn failure(key: &str, detail: impl std::fmt::Display) -> String {
    format!("{key}\n{detail}")
}

struct Shared {
    /// Lives here rather than in the webview, which may throttle JavaScript
    /// timers while its window is hidden.
    timer: Mutex<Timer>,
    /// Wakes the ticker when the timer may have started or stopped.
    timer_changed: Condvar,
    config: Mutex<Config>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Shared {
    fn update_timer(&self, change: impl FnOnce(&mut Timer)) -> Snapshot {
        let mut timer = lock(&self.timer);
        let sessions = timer.sessions();
        change(&mut timer);
        let finished = timer.sessions() > sessions;
        let snapshot = timer.snapshot();
        drop(timer);
        self.timer_changed.notify_one();
        if finished {
            self.record_focus();
        }
        snapshot
    }

    fn record_focus(&self) {
        let minutes = lock(&self.config).settings.focus.focus;
        store::record(Entry::Focus { minutes });
    }

    fn moment(&self) -> Moment {
        store::moment(self.focus_until())
    }

    /// In strict mode, a focus session that blocks something runs to its end.
    fn focus_is_locked(&self) -> bool {
        let now_ms = self.moment().now_ms;
        let in_session = lock(&self.timer).in_focus_session();
        let config = lock(&self.config);
        in_session
            && config.settings.is_strict(now_ms)
            && config
                .rules
                .iter()
                .any(|r| r.blocks_something() && r.when == When::Focus)
    }

    /// A timer change that would end focus early.
    fn interrupt_timer(&self, change: impl FnOnce(&mut Timer)) -> Snapshot {
        if self.focus_is_locked() {
            self.update_timer(|_| {})
        } else {
            self.update_timer(change)
        }
    }

    fn focus_until(&self) -> Option<i64> {
        let remaining = lock(&self.timer).focus_remaining()?;
        Some(chrono::Local::now().timestamp_millis() + remaining.as_millis() as i64)
    }

    fn enforcement(&self) -> Enforcement {
        let moment = self.moment();
        enforce(&lock(&self.config), moment)
    }

    /// Applies a change only once it is safely on disk.
    fn update_config<T>(
        &self,
        change: impl FnOnce(&mut Config) -> Result<T, String>,
    ) -> Result<T, String> {
        let mut config = lock(&self.config);
        let mut next = config.clone();
        let result = change(&mut next)?;
        if next != *config {
            store::save_config(&next).map_err(|e| failure("save", e))?;
            *config = next;
        }
        Ok(result)
    }
}

type Shell<'a> = State<'a, Arc<Shared>>;

#[derive(Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Status {
    active_ids: Vec<String>,
    browser_connected: bool,
    /// Strict mode is keeping the current focus session going.
    focus_locked: bool,
}

impl Status {
    fn new(shared: &Shared, enforcement: &Enforcement) -> Self {
        Self {
            focus_locked: shared.focus_is_locked(),
            active_ids: enforcement.active.iter().map(|a| a.id.clone()).collect(),
            browser_connected: store::browser_connected(),
        }
    }
}

#[derive(Serialize)]
struct Blocking {
    /// The language in use, once "system" is worked out.
    language: &'static str,
    rules: Vec<Rule>,
    settings: Settings,
    status: Status,
}

#[derive(Serialize)]
struct Added {
    id: String,
    blocking: Blocking,
}

fn blocking_view(shared: &Shared) -> Blocking {
    let config = lock(&shared.config).clone();
    Blocking {
        language: i18n::resolve(&config.settings.language),
        status: Status::new(shared, &shared.enforcement()),
        settings: config.settings.current(shared.moment().now_ms),
        rules: config.rules,
    }
}

#[tauri::command]
fn get_timer(shared: Shell) -> Snapshot {
    shared.update_timer(|t| {
        t.advance(awake_time());
    })
}

#[tauri::command]
fn toggle_timer(shared: Shell) -> Snapshot {
    shared.interrupt_timer(|t| t.toggle(awake_time()))
}

#[tauri::command]
fn reset_timer(shared: Shell) -> Snapshot {
    shared.interrupt_timer(Timer::reset)
}

#[tauri::command]
fn skip_phase(shared: Shell) -> Snapshot {
    shared.interrupt_timer(|t| t.skip(awake_time()))
}

#[tauri::command]
fn set_mode(shared: Shell, mode: Mode) -> Snapshot {
    shared.update_timer(|t| t.set_mode(mode))
}

#[tauri::command]
fn get_blocking(shared: Shell) -> Blocking {
    blocking_view(&shared)
}

#[tauri::command]
fn save_rule(shared: Shell, rule: Rule) -> Result<Blocking, String> {
    let moment = shared.moment();
    shared.update_config(|c| c.save_rule(rule, moment))?;
    Ok(blocking_view(&shared))
}

#[tauri::command]
fn add_site(shared: Shell, address: String) -> Result<Added, String> {
    let id = shared.update_config(|c| c.add_site(&address))?;
    Ok(Added {
        id,
        blocking: blocking_view(&shared),
    })
}

#[tauri::command]
fn add_app(shared: Shell, id: String, name: String) -> Result<Added, String> {
    let id = shared.update_config(|c| Ok(c.add_app(&id, name)))?;
    Ok(Added {
        id,
        blocking: blocking_view(&shared),
    })
}

#[tauri::command]
fn remove_rule(shared: Shell, id: String) -> Result<Blocking, String> {
    let moment = shared.moment();
    shared.update_config(|c| c.remove(&id, moment))?;
    Ok(blocking_view(&shared))
}

#[tauri::command]
fn save_settings(app: AppHandle, shared: Shell, settings: Settings) -> Result<Blocking, String> {
    let now_ms = shared.moment().now_ms;
    let locked = shared.focus_is_locked();
    let plan = shared.update_config(|c| {
        if locked && settings.focus != c.settings.focus {
            return Err("strictFocus".into());
        }
        c.settings = c.settings.change_to(settings, now_ms)?;
        Ok(c.settings.focus)
    })?;
    shared.update_timer(|t| t.set_plan(plan));
    if let Err(error) = translate_tray(&app, &shared) {
        eprintln!("Could not update the tray menu: {error}");
    }
    Ok(blocking_view(&shared))
}

#[tauri::command]
fn get_insights() -> Insights {
    store::insights()
}

#[tauri::command]
fn play_sound() {
    sound::chime();
}

#[tauri::command]
fn opens_at_login(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_opens_at_login(app: AppHandle, on: bool) -> Result<(), String> {
    let login = app.autolaunch();
    let result = if on { login.enable() } else { login.disable() };
    result.map_err(|e| failure("login", e))
}

#[tauri::command]
fn open_notification_settings(app: AppHandle) -> Result<(), String> {
    let page = if cfg!(target_os = "macos") {
        "x-apple.systempreferences:com.apple.Notifications-Settings.extension"
    } else {
        "ms-settings:notifications"
    };
    app.opener()
        .open_url(page, None::<&str>)
        .map_err(|e| failure("system", e))
}

/// Async so that scanning the disk does not hold up the window.
#[tauri::command(async)]
fn installed_apps() -> Vec<desktop_apps::App> {
    desktop_apps::installed()
}

fn install_extension(app: &AppHandle) -> Result<(), String> {
    let ad_lists = app
        .path()
        .resolve("adblock", BaseDirectory::Resource)
        .map_err(|e| failure("extension", e))?;
    browser::install(&ad_lists).map_err(|e| failure("extension", e))
}

/// Prepares the extension and shows its folder, ready to drag into the browser.
#[tauri::command(async)]
fn set_up_browser(app: AppHandle) -> Result<(), String> {
    install_extension(&app)?;
    app.opener()
        .reveal_item_in_dir(browser::extension_dir())
        .map_err(|e| failure("folder", e))
}

/// Sends a snapshot each time the displayed second changes, and sleeps for as
/// long as the timer is stopped.
fn run_ticker(app: &AppHandle, shared: &Shared) {
    let mut timer = lock(&shared.timer);
    loop {
        if !timer.is_running() {
            timer = shared
                .timer_changed
                .wait(timer)
                .unwrap_or_else(PoisonError::into_inner);
            continue;
        }
        let wait = timer.until_next_second();
        timer = shared
            .timer_changed
            .wait_timeout(timer, wait)
            .unwrap_or_else(PoisonError::into_inner)
            .0;

        let sessions = timer.sessions();
        let finished = timer.advance(awake_time());
        let focus_finished = timer.sessions() > sessions;
        let snapshot = timer.snapshot();
        drop(timer);
        if focus_finished {
            shared.record_focus();
        }
        if finished && lock(&shared.config).settings.sound {
            sound::chime();
        }
        // Emitting only fails while the window is going away.
        let _ = app.emit(TIMER_EVENT, snapshot);
        if finished && let Some(window) = app.get_webview_window("main") {
            let _ = window.request_user_attention(Some(UserAttentionType::Informational));
        }
        timer = lock(&shared.timer);
    }
}

/// Closes blocked apps, tells the helper about focus time, and keeps the window
/// informed of what is blocked.
fn run_watcher(app: &AppHandle, shared: &Shared) {
    let mut shown = None;
    let mut saved_focus = None;
    let mut closing = HashSet::new();
    loop {
        let focus = shared.focus_until();
        // The estimate wobbles by under a second between ticks; that is no news.
        let same = match (saved_focus, focus) {
            (Some(Some(old)), Some(new)) => i64::abs(old - new) < 2_000,
            (Some(None), None) => true,
            _ => false,
        };
        if !same && store::save_focus(focus).is_ok() {
            saved_focus = Some(focus);
        }

        let enforcement = shared.enforcement();
        for target in &enforcement.close_apps {
            // An app may take a while to quit; that is still one attempt.
            if !desktop_apps::close(&target.app) {
                closing.remove(&target.app);
            } else if closing.insert(target.app.clone()) {
                store::record(Entry::Blocked {
                    rule_id: &target.rule_id,
                });
            }
        }

        let status = Status::new(shared, &enforcement);
        if shown.as_ref() != Some(&status) {
            let _ = app.emit(STATUS_EVENT, &status);
            shown = Some(status);
        }
        thread::sleep(WATCH_INTERVAL);
    }
}

fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn tray_menu(app: &AppHandle, shared: &Shared) -> tauri::Result<Menu<Wry>> {
    let language = i18n::resolve(&lock(&shared.config).settings.language);
    let text = &i18n::locale(language).tray;
    let open = MenuItem::with_id(app, "open", &text.open, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", &text.quit, true, None::<&str>)?;
    Menu::with_items(app, &[&open, &quit])
}

fn translate_tray(app: &AppHandle, shared: &Shared) -> tauri::Result<()> {
    match app.tray_by_id(TRAY_ID) {
        Some(tray) => tray.set_menu(Some(tray_menu(app, shared)?)),
        None => Ok(()),
    }
}

fn build_tray(app: &AppHandle, shared: &Shared) -> tauri::Result<()> {
    let mut tray = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("AntDist")
        .menu(&tray_menu(app, shared)?)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_window(app),
            "quit" => app.exit(0),
            _ => {}
        });
    if cfg!(target_os = "macos") {
        // A template takes the colour of the menu bar, light or dark.
        tray = tray.icon_templated(tauri::include_image!("icons/tray.png"));
    } else if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

pub fn run() {
    if browser::started_by_browser() {
        browser::run_helper();
    }

    let config = store::load_config();
    let shared = Arc::new(Shared {
        timer: Mutex::new(Timer::new(config.settings.focus)),
        timer_changed: Condvar::new(),
        config: Mutex::new(config),
    });
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .arg(HIDDEN_ARG)
                .build(),
        )
        .manage(shared.clone())
        .invoke_handler(tauri::generate_handler![
            get_timer,
            toggle_timer,
            reset_timer,
            skip_phase,
            set_mode,
            get_blocking,
            save_rule,
            add_site,
            add_app,
            remove_rule,
            save_settings,
            get_insights,
            play_sound,
            opens_at_login,
            set_opens_at_login,
            open_notification_settings,
            installed_apps,
            set_up_browser
        ])
        .setup(move |app| {
            build_tray(app.handle(), &shared)?;
            if !std::env::args().any(|arg| arg == HIDDEN_ARG) {
                show_window(app.handle());
            }
            // Once set up, keep the extension current and pointed at this copy.
            if browser::extension_dir().is_dir()
                && let Err(error) = install_extension(app.handle())
            {
                eprintln!("Could not update the extension: {error}");
            }
            let (handle, state) = (app.handle().clone(), shared.clone());
            thread::Builder::new()
                .name("timer".into())
                .spawn(move || run_ticker(&handle, &state))?;
            let handle = app.handle().clone();
            thread::Builder::new()
                .name("watcher".into())
                .spawn(move || run_watcher(&handle, &shared))?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window must not end blocking; Quit does.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building AntDist")
        .run(|_app, event| match event {
            RunEvent::Exit => {
                let _ = store::save_focus(None);
            }
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => show_window(_app),
            _ => {}
        });
}
