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
use settings::{Settings, Widget};
use std::{
    collections::HashSet,
    path::PathBuf,
    sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError},
    thread,
    time::Duration,
};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, RunEvent, State, UserAttentionType, WindowEvent,
    Wry,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    path::BaseDirectory,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::WebviewWindowBuilder,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_opener::OpenerExt;
use timer::{Mode, Snapshot, Timer};

const TIMER_EVENT: &str = "timer";
const TRAY_ID: &str = "main";
const STATUS_EVENT: &str = "blocking-status";
/// Tells every window to read the settings again.
const SETTINGS_EVENT: &str = "settings-changed";
const WIDGET: &str = "widget";
const WIDGET_SIZE: (f64, f64) = (264.0, 158.0);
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

    /// Takes over what the panel in the browser changed. True if it did.
    fn reload_config(&self) -> bool {
        let mut config = lock(&self.config);
        match store::config_from_disk() {
            Ok(saved) if saved != *config => {
                *config = saved;
                true
            }
            _ => false,
        }
    }

    /// Applies a change only once it is safely on disk.
    fn update_config<T>(
        &self,
        change: impl FnOnce(&mut Config) -> Result<T, String>,
    ) -> Result<T, String> {
        self.reload_config();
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
    /// Browsers whose extension is running.
    browsers: Vec<&'static str>,
    /// Strict mode is keeping the current focus session going.
    focus_locked: bool,
}

impl Status {
    fn new(shared: &Shared, enforcement: &Enforcement) -> Self {
        Self {
            focus_locked: shared.focus_is_locked(),
            active_ids: enforcement.active.iter().map(|a| a.id.clone()).collect(),
            browsers: store::connected_browsers(),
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
    let (plan, widget) = shared.update_config(|c| {
        if locked && settings.focus != c.settings.focus {
            return Err("strictFocus".into());
        }
        c.settings = c.settings.change_to(settings, now_ms)?;
        Ok((c.settings.focus, c.settings.widget))
    })?;
    shared.update_timer(|t| t.set_plan(plan));
    // Its close button should not wait for the next look by the watcher.
    if widget == Widget::Off
        && let Err(error) = show_widget(&app, false)
    {
        eprintln!("Could not hide the widget: {error}");
    }
    let _ = app.emit(SETTINGS_EVENT, ());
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
fn set_opens_at_login(app: AppHandle, shared: Shell, on: bool) -> Result<(), String> {
    let login = app.autolaunch();
    let result = if on { login.enable() } else { login.disable() };
    refresh_tray(&app, &shared);
    result.map_err(|e| failure("login", e))
}

#[tauri::command]
fn show_main(app: AppHandle) {
    show_window(&app);
}

#[tauri::command]
fn open_notification_settings(app: AppHandle) -> Result<(), String> {
    if cfg!(target_os = "linux") {
        return open_linux_notification_settings();
    }
    let page = if cfg!(target_os = "macos") {
        "x-apple.systempreferences:com.apple.Notifications-Settings.extension"
    } else {
        "ms-settings:notifications"
    };
    app.opener()
        .open_url(page, None::<&str>)
        .map_err(|e| failure("system", e))
}

/// Each desktop has its own settings app, and no address that works in all.
fn open_linux_notification_settings() -> Result<(), String> {
    [
        ("gnome-control-center", "notifications"),
        ("systemsettings", "kcm_notifications"),
        ("systemsettings5", "kcm_notifications"),
        ("cinnamon-settings", "notifications"),
        ("xfce4-notifyd-config", ""),
    ]
    .iter()
    .any(|(program, page)| {
        std::process::Command::new(program)
            .args(Some(page).filter(|page| !page.is_empty()))
            .spawn()
            .is_ok()
    })
    .then_some(())
    .ok_or_else(|| "system".into())
}

/// Opens one of the maker's pages. The window can name them, not choose an address.
#[tauri::command]
fn open_maker_page(app: AppHandle, page: MakerPage) -> Result<(), String> {
    let address = match page {
        MakerPage::Website => "https://hanifprm.my.id",
        MakerPage::GitHub => "https://github.com/hanifpram-ux",
    };
    app.opener()
        .open_url(address, None::<&str>)
        .map_err(|e| failure("system", e))
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "lowercase")]
enum MakerPage {
    Website,
    GitHub,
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

/// Prepares the extension and returns its folder.
#[tauri::command(async)]
fn set_up_browser(app: AppHandle) -> Result<PathBuf, String> {
    install_extension(&app)?;
    Ok(browser::extension_dir())
}

/// Shows the extension folder, ready to drag into the browser.
#[tauri::command(async)]
fn show_extension(app: AppHandle) -> Result<(), String> {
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
            // Whatever changed it, every window and the tray should know.
            let snapshot = timer.snapshot();
            drop(timer);
            show_time(app, &snapshot);
            let _ = app.emit(TIMER_EVENT, snapshot);
            timer = lock(&shared.timer);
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
        show_time(app, &snapshot);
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
    let mut tray = None;
    loop {
        if shared.reload_config() {
            let _ = app.emit(SETTINGS_EVENT, ());
        }
        let (running, idle) = {
            let timer = lock(&shared.timer);
            (timer.is_running(), timer.is_idle())
        };
        let (widget, language) = {
            let config = lock(&shared.config);
            (config.settings.widget, config.settings.language.clone())
        };
        let wanted = match widget {
            Widget::Off => false,
            Widget::Focus => !idle,
            Widget::Always => true,
        };
        if let Err(error) = show_widget(app, wanted) {
            eprintln!("Could not show the widget: {error}");
        }
        let look = Some((running, widget, language));
        if tray != look {
            refresh_tray(app, shared);
            tray = look;
        }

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

/// Creates the floating window the first time it is wanted. It starts in the
/// bottom corner and afterwards stays where it is dragged.
fn show_widget(app: &AppHandle, wanted: bool) -> tauri::Result<()> {
    let window = match app.get_webview_window(WIDGET) {
        Some(window) => window,
        None if !wanted => return Ok(()),
        None => {
            let (width, height) = WIDGET_SIZE;
            let window = WebviewWindowBuilder::new(app, WIDGET, Default::default())
                .title("AntDist")
                .inner_size(width, height)
                .min_inner_size(width, height)
                .max_inner_size(width, height)
                // GTK makes a window of fixed size as large as its content asks for.
                .resizable(cfg!(target_os = "linux"))
                .maximizable(false)
                .decorations(false)
                .transparent(true)
                // Windows would draw a square one around the round corners.
                .shadow(cfg!(target_os = "macos"))
                .always_on_top(true)
                .visible_on_all_workspaces(true)
                .skip_taskbar(true)
                .accept_first_mouse(true)
                .focused(false)
                .visible(false)
                .build()?;
            if let Some(monitor) = app.primary_monitor()? {
                let area = monitor.work_area();
                let scale = monitor.scale_factor();
                let inset = |length: f64| ((length + 16.0) * scale) as i32;
                window.set_position(PhysicalPosition::new(
                    area.position.x + area.size.width as i32 - inset(width),
                    area.position.y + area.size.height as i32 - inset(height),
                ))?;
            }
            window
        }
    };
    match (wanted, window.is_visible()?) {
        (true, false) => window.show(),
        (false, true) => window.hide(),
        _ => Ok(()),
    }
}

/// The time beside the icon, or in its tooltip on Windows.
fn show_time(app: &AppHandle, snapshot: &Snapshot) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return;
    };
    let time = snapshot.clock();
    let _ = if cfg!(not(windows)) {
        tray.set_title(time)
    } else {
        tray.set_tooltip(Some(
            time.map_or("AntDist".into(), |t| format!("AntDist {t}")),
        ))
    };
}

fn tray_menu(app: &AppHandle, shared: &Shared) -> tauri::Result<Menu<Wry>> {
    let settings = lock(&shared.config).settings.clone();
    let text = &i18n::locale(i18n::resolve(&settings.language)).tray;
    let running = lock(&shared.timer).is_running();
    let item = |id, label: &String| MenuItem::with_id(app, id, label, true, None::<&str>);
    let check =
        |id, label: &String, on| CheckMenuItem::with_id(app, id, label, true, on, None::<&str>);
    let at_login = app.autolaunch().is_enabled().unwrap_or(false);
    Menu::with_items(
        app,
        &[
            &item("open", &text.open)?,
            &item("toggle", if running { &text.pause } else { &text.start })?,
            &PredefinedMenuItem::separator(app)?,
            &check("widget", &text.widget, settings.widget == Widget::Always)?,
            &check("login", &text.login, at_login)?,
            &PredefinedMenuItem::separator(app)?,
            &item("quit", &text.quit)?,
        ],
    )
}

fn refresh_tray(app: &AppHandle, shared: &Shared) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return;
    };
    if let Err(error) = tray_menu(app, shared).and_then(|menu| tray.set_menu(Some(menu))) {
        eprintln!("Could not update the tray menu: {error}");
    }
}

fn on_tray_choice(app: &AppHandle, choice: &str) {
    let shared = app.state::<Arc<Shared>>();
    match choice {
        "open" => show_window(app),
        "toggle" => {
            shared.interrupt_timer(|t| t.toggle(awake_time()));
        }
        "widget" => {
            let saved = shared.update_config(|c| {
                c.settings.widget = match c.settings.widget {
                    Widget::Always => Widget::Off,
                    _ => Widget::Always,
                };
                Ok(())
            });
            if let Err(error) = saved {
                eprintln!("Could not save the widget setting: {error}");
            }
            let _ = app.emit(SETTINGS_EVENT, ());
        }
        "login" => {
            let on = !app.autolaunch().is_enabled().unwrap_or(false);
            if let Err(error) = set_opens_at_login(app.clone(), app.state(), on) {
                eprintln!("{error}");
            }
            let _ = app.emit(SETTINGS_EVENT, ());
        }
        "quit" => app.exit(0),
        _ => {}
    }
}

fn build_tray(app: &AppHandle, shared: &Shared) -> tauri::Result<()> {
    let mut tray = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("AntDist")
        .menu(&tray_menu(app, shared)?)
        // On Windows a click opens the app and a right click the menu.
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| on_tray_choice(app, event.id.as_ref()))
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
                && cfg!(windows)
            {
                show_window(tray.app_handle());
            }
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
        // First, so that a second copy ends before it does anything.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            show_window(app)
        }))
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
            set_up_browser,
            show_extension,
            show_main,
            open_maker_page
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
