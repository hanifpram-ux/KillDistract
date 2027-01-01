//! Blocking rules, and the single place that decides what is blocked right now.
//! The app window, the desktop-app closer and the browser extension all use the
//! result of [`enforce`], so they can never disagree.

use crate::{
    i18n,
    settings::{Adblock, Settings},
};
use chrono::{Datelike, Days, NaiveDateTime, NaiveTime, Timelike};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, sync::LazyLock};

const DAY_MINUTES: u32 = 24 * 60;
/// Rule ids for desktop apps: this, then a bundle id (macOS) or file name (Windows).
const APP_PREFIX: &str = "app:";

pub static CATALOG: LazyLock<Vec<Service>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../shared/catalog.json")).expect("catalog.json is valid")
});

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Match {
    pub host: String,
    /// Regular expression on the path and query; absent means the whole host.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    path: Option<String>,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Service {
    id: String,
    name: String,
    matches: Vec<Match>,
    /// Paths that are never blocked, such as sign-in.
    #[serde(default)]
    exempt: Vec<String>,
    features: Vec<Feature>,
    #[serde(default)]
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    mac_apps: Vec<String>,
    #[serde(default)]
    #[cfg_attr(not(windows), allow(dead_code))]
    windows_apps: Vec<String>,
    #[serde(default)]
    #[cfg_attr(not(target_os = "linux"), allow(dead_code))]
    linux_apps: Vec<String>,
}

impl Service {
    #[cfg(target_os = "macos")]
    fn apps(&self) -> &[String] {
        &self.mac_apps
    }
    #[cfg(windows)]
    fn apps(&self) -> &[String] {
        &self.windows_apps
    }
    #[cfg(target_os = "linux")]
    fn apps(&self) -> &[String] {
        &self.linux_apps
    }

    /// A website or desktop app the user added.
    fn custom(rule: &Rule) -> Self {
        let id = rule.id.as_str();
        if let Some(app) = id.strip_prefix(APP_PREFIX) {
            return Self {
                id: id.into(),
                name: rule.name.clone().unwrap_or_else(|| app.into()),
                matches: vec![],
                exempt: vec![],
                features: vec![],
                mac_apps: vec![app.into()],
                windows_apps: vec![app.into()],
                linux_apps: vec![app.into()],
            };
        }
        let (host, path) = id.split_once('/').unwrap_or((id, ""));
        let path = (!path.is_empty()).then(|| format!("^/{}([/?]|$)", escape_regex(path)));
        Self {
            id: id.into(),
            name: id.into(),
            matches: vec![Match {
                host: host.into(),
                path,
            }],
            exempt: vec![],
            features: vec![],
            mac_apps: vec![],
            windows_apps: vec![],
            linux_apps: vec![],
        }
    }
}

#[derive(Clone, Deserialize)]
struct Feature {
    id: String,
    label: String,
    #[serde(default)]
    paths: Vec<String>,
    /// CSS selectors removed from pages that stay open.
    #[serde(default)]
    hide: Vec<String>,
    /// Blocks a page for what is on it, when the address does not tell.
    finds: Option<Finds>,
    /// Covers every path no other feature claims.
    #[serde(default)]
    rest: bool,
    /// Where to send someone who still has this part available.
    home: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Finds {
    paths: Vec<String>,
    selector: String,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum When {
    #[default]
    Always,
    Focus,
    Schedule,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Notifications {
    #[default]
    Allow,
    WhileBlocked,
    Never,
}

/// Minutes since midnight. An end at or before the start runs past midnight.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Window {
    /// Monday first.
    days: [bool; 7],
    start: u32,
    end: u32,
}

impl Window {
    /// When this window ends, if it covers `now`.
    fn active_until(&self, now: NaiveDateTime) -> Option<NaiveDateTime> {
        let length = match (self.end + DAY_MINUTES - self.start) % DAY_MINUTES {
            0 => DAY_MINUTES,
            minutes => minutes,
        };
        // A window that began yesterday may still be running.
        [0, 1].into_iter().find_map(|days_ago| {
            let date = now.date().checked_sub_days(Days::new(days_ago))?;
            if !self.days[date.weekday().num_days_from_monday() as usize] {
                return None;
            }
            let start =
                date.and_time(NaiveTime::MIN) + chrono::Duration::minutes(self.start.into());
            let end = start + chrono::Duration::minutes(length.into());
            (start <= now && now < end).then_some(end)
        })
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Rule {
    pub id: String,
    /// Only for desktop apps, whose id is not readable.
    #[serde(default)]
    name: Option<String>,
    everything: bool,
    features: Vec<String>,
    pub when: When,
    windows: Vec<Window>,
    notifications: Notifications,
    close_app: bool,
}

impl Rule {
    /// Instagram's "Profiles and posts" of version 0.1 is now several parts.
    fn split_old_parts(&mut self) {
        if self.id != "instagram" || !self.features.iter().any(|f| f == "profiles") {
            return;
        }
        self.features.retain(|f| f != "profiles");
        self.features.extend(["posts", "people"].map(String::from));
        // Nothing with a video was open, as in "Only messages".
        if ["feed", "reels"]
            .iter()
            .all(|f| self.features.iter().any(|own| own == f))
        {
            self.features.push("videos".into());
        }
    }

    fn new(id: &str, everything: bool) -> Self {
        Self {
            id: id.into(),
            name: None,
            everything,
            features: vec![],
            when: When::Always,
            windows: vec![],
            notifications: Notifications::Allow,
            close_app: true,
        }
    }

    pub fn blocks_something(&self) -> bool {
        self.everything || !self.features.is_empty()
    }

    fn is_valid(&self) -> bool {
        self.windows
            .iter()
            .all(|w| w.start < DAY_MINUTES && w.end <= DAY_MINUTES)
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Config {
    pub rules: Vec<Rule>,
    #[serde(default)]
    pub settings: Settings,
}

impl Config {
    /// Popular services first, then added sites in the order they were added.
    pub fn with_catalog(mut self) -> Self {
        let mut rules: Vec<Rule> = CATALOG
            .iter()
            .map(
                |service| match self.rules.iter().position(|r| r.id == service.id) {
                    Some(i) => self.rules.remove(i),
                    None => Rule::new(&service.id, false),
                },
            )
            .collect();
        rules.append(&mut self.rules);
        for rule in &mut rules {
            rule.split_old_parts();
        }
        Self { rules, ..self }
    }

    /// `moment` is when the change is made, which strict mode cares about.
    pub fn save_rule(&mut self, rule: Rule, moment: Moment) -> Result<(), String> {
        if !rule.is_valid() {
            return Err("badSchedule".into());
        }
        let slot = self.rules.iter_mut().find(|r| r.id == rule.id);
        let slot = slot.ok_or("gone")?;
        if self.settings.is_strict(moment.now_ms) && loosens(slot, Some(&rule), moment) {
            return Err(STRICT_REFUSAL.into());
        }
        *slot = rule;
        Ok(())
    }

    /// Returns the id of the new rule, or of the one that already covers the site.
    pub fn add_site(&mut self, input: &str) -> Result<String, String> {
        let site = normalize_site(input).ok_or("badSite")?;
        let known = CATALOG
            .iter()
            .find(|s| s.matches.iter().any(|m| m.path.is_none() && m.host == site));
        if let Some(service) = known {
            return Ok(service.id.clone());
        }
        if !self.rules.iter().any(|r| r.id == site) {
            self.rules.push(Rule::new(&site, true));
        }
        Ok(site)
    }

    pub fn add_app(&mut self, id: &str, name: String) -> String {
        let known = CATALOG
            .iter()
            .find(|s| s.apps().iter().any(|app| app.eq_ignore_ascii_case(id)));
        if let Some(service) = known {
            return service.id.clone();
        }
        let rule_id = format!("{APP_PREFIX}{id}");
        if !self.rules.iter().any(|r| r.id == rule_id) {
            self.rules.push(Rule {
                name: Some(name),
                ..Rule::new(&rule_id, true)
            });
        }
        rule_id
    }

    /// Popular services stay in the list; only added entries can go.
    pub fn remove(&mut self, id: &str, moment: Moment) -> Result<(), String> {
        let strict = self.settings.is_strict(moment.now_ms);
        if strict
            && self
                .rules
                .iter()
                .any(|r| r.id == id && loosens(r, None, moment))
        {
            return Err(STRICT_REFUSAL.into());
        }
        self.rules
            .retain(|r| r.id != id || CATALOG.iter().any(|s| s.id == r.id));
        Ok(())
    }
}

/// `https://www.Example.com/news/?a=1` becomes `example.com/news`.
pub fn normalize_site(input: &str) -> Option<String> {
    let input = input.trim();
    let rest = input.split_once("://").map_or(input, |(_, rest)| rest);
    let rest = rest.split(['?', '#']).next()?;
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    let host = host.split(':').next()?.to_lowercase();
    let host = host.strip_prefix("www.").unwrap_or(&host);

    let label_ok = |label: &str| {
        !label.is_empty()
            && !label.starts_with('-')
            && !label.ends_with('-')
            && label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    };
    if !host.contains('.') || !host.split('.').all(label_ok) {
        return None;
    }
    let path = path.trim_matches('/');
    if path.contains(char::is_whitespace) {
        return None;
    }
    Some(if path.is_empty() {
        host.into()
    } else {
        format!("{host}/{path}")
    })
}

fn escape_regex(text: &str) -> String {
    text.chars().fold(String::new(), |mut out, c| {
        if r"\^$.|?*+()[]{}/".contains(c) {
            out.push('\\');
        }
        out.push(c);
        out
    })
}

const STRICT_REFUSAL: &str = "strictRule";

/// One instant, seen as local wall time and as Unix milliseconds.
#[derive(Clone, Copy)]
pub struct Moment {
    pub now: NaiveDateTime,
    pub now_ms: i64,
    pub focus_until: Option<i64>,
}

/// Whether going from `old` to `new` would unblock anything at this moment.
fn loosens(old: &Rule, new: Option<&Rule>, moment: Moment) -> bool {
    let apply = |rule: Option<&Rule>| {
        let rules = rule.cloned().into_iter().collect();
        enforce(
            &Config {
                rules,
                ..Config::default()
            },
            moment,
        )
    };
    let (before, after) = (apply(Some(old)), apply(new));
    let Some(old) = before.active.first() else {
        return false;
    };
    let Some(new) = after.active.first() else {
        return true;
    };
    let unblocks_part = old
        .features
        .iter()
        .zip(&new.features)
        .any(|(old, new)| old.blocked && !new.blocked);
    let ends_sooner = new
        .until
        .is_some_and(|new| old.until.is_none_or(|old| new < old));
    (old.everything && !new.everything)
        || unblocks_part
        || ends_sooner
        || after.close_apps.len() < before.close_apps.len()
}

/// Everything that applies at one moment. Sent to the extension as is.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Enforcement {
    /// Lets the extension see that its files were replaced.
    version: &'static str,
    pub active: Vec<ActiveBlock>,
    /// Language of the blocked page, and its texts.
    language: &'static str,
    page: BTreeMap<String, String>,
    /// The person's own words for the blocked page.
    pub message: String,
    /// Hosts whose browser notifications are off; `*` stands for all of them.
    pub muted_hosts: Vec<String>,
    adblock: Adblock,
    /// Desktop apps to close. The extension has no use for them.
    #[serde(skip)]
    pub close_apps: Vec<CloseApp>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct CloseApp {
    pub rule_id: String,
    /// As in [`crate::desktop_apps::App`].
    pub app: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ActiveBlock {
    pub id: String,
    name: String,
    matches: Vec<Match>,
    exempt: Vec<String>,
    everything: bool,
    features: Vec<ActiveFeature>,
    /// Which choice blocks it now, for the explanation on the blocked page.
    when: When,
    /// Unix milliseconds; absent when there is no set end.
    until: Option<i64>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
struct ActiveFeature {
    id: String,
    label: String,
    paths: Vec<String>,
    hide: Vec<String>,
    finds: Option<Finds>,
    rest: bool,
    home: Option<String>,
    blocked: bool,
}

pub fn enforce(config: &Config, moment: Moment) -> Enforcement {
    let Moment {
        now,
        now_ms,
        focus_until,
    } = moment;
    let language = i18n::resolve(&config.settings.language);
    let locale = i18n::locale(language);
    let mut result = Enforcement {
        version: env!("CARGO_PKG_VERSION"),
        language,
        page: locale.page.clone(),
        message: config.settings.message.clone(),
        adblock: config.settings.adblock.clone(),
        ..Enforcement::default()
    };
    // Whole seconds keep the end time identical from one call to the next.
    let now = now.with_nanosecond(0).unwrap_or(now);
    let now_ms = now_ms - now_ms.rem_euclid(1000);
    let focus_until = focus_until.filter(|&until| until > now_ms);
    if config.settings.quiet_focus && focus_until.is_some() {
        result.muted_hosts.push("*".into());
    }

    for rule in &config.rules {
        let service = CATALOG
            .iter()
            .find(|s| s.id == rule.id)
            .cloned()
            .unwrap_or_else(|| Service::custom(rule));

        let (on, until) = match rule.when {
            When::Always => (true, None),
            When::Focus => (focus_until.is_some(), focus_until),
            When::Schedule => {
                let end = rule
                    .windows
                    .iter()
                    .filter_map(|w| w.active_until(now))
                    .max();
                (
                    end.is_some(),
                    end.map(|end| now_ms + (end - now).num_milliseconds()),
                )
            }
        };
        let blocked = on && rule.blocks_something();

        let mute = match rule.notifications {
            Notifications::Allow => false,
            Notifications::WhileBlocked => blocked,
            Notifications::Never => true,
        };
        if mute {
            result
                .muted_hosts
                .extend(service.matches.iter().map(|m| m.host.clone()));
        }
        if !blocked {
            continue;
        }
        if rule.everything && rule.close_app {
            let apps = service.apps().iter().map(|app| CloseApp {
                rule_id: rule.id.clone(),
                app: app.clone(),
            });
            result.close_apps.extend(apps);
        }
        result.active.push(ActiveBlock {
            features: service
                .features
                .into_iter()
                .map(|f| ActiveFeature {
                    blocked: rule.everything || rule.features.contains(&f.id),
                    label: locale.label(&f.label),
                    paths: f.paths,
                    hide: f.hide,
                    finds: f.finds,
                    id: f.id,
                    rest: f.rest,
                    home: f.home,
                })
                .collect(),
            id: service.id,
            name: service.name,
            matches: service.matches,
            exempt: service.exempt,
            everything: rule.everything,
            when: rule.when,
            until,
        });
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveDate;

    /// 2027-01-04 is a Monday.
    fn january(day: u32, hour: u32, minute: u32) -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2027, 1, day)
            .unwrap()
            .and_hms_opt(hour, minute, 0)
            .unwrap()
    }

    fn ms(t: NaiveDateTime) -> i64 {
        t.and_utc().timestamp_millis()
    }

    fn at(now: NaiveDateTime, focus_until: Option<i64>) -> Moment {
        Moment {
            now,
            now_ms: ms(now),
            focus_until,
        }
    }

    fn run(config: &Config, focus: Option<i64>, now: NaiveDateTime) -> Enforcement {
        enforce(config, at(now, focus))
    }

    fn scheduled(days: [bool; 7], start: u32, end: u32) -> Config {
        let mut rule = Rule::new("youtube", false);
        rule.features = vec!["shorts".into()];
        rule.when = When::Schedule;
        rule.windows = vec![Window { days, start, end }];
        Config {
            rules: vec![rule],
            ..Config::default()
        }
    }

    const MONDAY: [bool; 7] = [true, false, false, false, false, false, false];

    #[test]
    fn schedule_covers_its_hours_on_its_days_only() {
        let c = scheduled(MONDAY, 9 * 60, 17 * 60);
        assert!(run(&c, None, january(4, 8, 59)).active.is_empty());
        assert_eq!(
            run(&c, None, january(4, 9, 0)).active[0].until,
            Some(ms(january(4, 17, 0)))
        );
        assert!(run(&c, None, january(4, 17, 0)).active.is_empty());
        assert!(run(&c, None, january(5, 10, 0)).active.is_empty());
    }

    #[test]
    fn overnight_schedule_belongs_to_the_day_it_starts() {
        let c = scheduled(MONDAY, 22 * 60, 6 * 60);
        assert!(run(&c, None, january(4, 5, 0)).active.is_empty());
        assert_eq!(run(&c, None, january(4, 23, 0)).active.len(), 1);
        assert_eq!(
            run(&c, None, january(5, 5, 59)).active[0].until,
            Some(ms(january(5, 6, 0)))
        );
        assert!(run(&c, None, january(5, 6, 0)).active.is_empty());
    }

    #[test]
    fn full_day_and_midnight_end() {
        for end in [0, DAY_MINUTES] {
            let c = scheduled(MONDAY, 0, end);
            assert_eq!(run(&c, None, january(4, 23, 59)).active.len(), 1);
            assert!(run(&c, None, january(5, 0, 0)).active.is_empty());
        }
    }

    #[test]
    fn focus_rules_follow_the_timer() {
        let mut c = scheduled(MONDAY, 0, 0);
        c.rules[0].when = When::Focus;
        let now = january(6, 12, 0);
        assert!(run(&c, None, now).active.is_empty());
        assert_eq!(run(&c, Some(ms(now) + 60_000), now).active.len(), 1);
        assert!(run(&c, Some(ms(now) - 1), now).active.is_empty());
    }

    #[test]
    fn result_is_stable_within_a_window() {
        let c = scheduled(MONDAY, 0, 0);
        let now = january(4, 12, 0);
        let later = now + chrono::Duration::milliseconds(1_734);
        assert_eq!(run(&c, None, now), run(&c, None, later));
    }

    #[test]
    fn only_checked_features_are_blocked() {
        let c = scheduled(MONDAY, 0, 0);
        let result = run(&c, None, january(4, 1, 0));
        let blocked: Vec<_> = result.active[0]
            .features
            .iter()
            .filter(|f| f.blocked)
            .collect();
        assert_eq!(blocked.len(), 1);
        assert_eq!(blocked[0].label, "Shorts");
    }

    #[test]
    fn desktop_app_closes_only_when_everything_is_blocked() {
        let mut c = Config {
            rules: vec![Rule::new("whatsapp", true)],
            ..Config::default()
        };
        let now = january(4, 1, 0);
        assert!(!run(&c, None, now).close_apps.is_empty());
        c.rules[0].close_app = false;
        assert!(run(&c, None, now).close_apps.is_empty());
        c.rules[0] = Rule::new("whatsapp", false);
        assert!(run(&c, None, now).active.is_empty() && run(&c, None, now).close_apps.is_empty());
    }

    #[test]
    fn notifications_follow_their_own_setting() {
        let mut c = scheduled(MONDAY, 9 * 60, 10 * 60);
        let (inside, outside) = (january(4, 9, 30), january(4, 11, 0));
        let muted = |c: &Config, t| !run(c, None, t).muted_hosts.is_empty();
        assert!(!muted(&c, inside));
        c.rules[0].notifications = Notifications::WhileBlocked;
        assert!(muted(&c, inside) && !muted(&c, outside));
        c.rules[0].notifications = Notifications::Never;
        assert!(muted(&c, inside) && muted(&c, outside));
    }

    #[test]
    fn sites_are_normalized() {
        let ok = |s| normalize_site(s);
        assert_eq!(
            ok(" https://www.Example.com/?a=1 ").as_deref(),
            Some("example.com")
        );
        assert_eq!(
            ok("news.site.co.id/sport/").as_deref(),
            Some("news.site.co.id/sport")
        );
        assert_eq!(ok("example.com:8080").as_deref(), Some("example.com"));
        for bad in [
            "",
            "youtube",
            "exa mple.com",
            "a..com",
            "-a.com",
            "a.com/b c",
        ] {
            assert_eq!(ok(bad), None, "{bad}");
        }
    }

    #[test]
    fn adding_sites_reuses_what_exists() {
        let mut c = Config::default().with_catalog();
        let count = c.rules.len();
        assert_eq!(c.add_site("https://www.youtube.com").unwrap(), "youtube");
        assert_eq!(c.rules.len(), count);
        c.add_site("example.com").unwrap();
        c.add_site("www.example.com").unwrap();
        assert_eq!(c.rules.len(), count + 1);
        c.remove("example.com", at(january(4, 1, 0), None)).unwrap();
        c.remove("youtube", at(january(4, 1, 0), None)).unwrap();
        assert_eq!(c.rules.len(), count);
    }

    #[test]
    fn added_app_is_closed_while_blocked() {
        let mut c = Config::default();
        let id = c.add_app("com.example.Game", "Game".into());
        c.add_app("com.example.Game", "Game".into());
        assert_eq!(c.rules.len(), 1);
        assert_eq!(
            run(&c, None, january(4, 1, 0)).close_apps[0].app,
            "com.example.Game"
        );
        c.rules[0].when = When::Focus;
        assert!(run(&c, None, january(4, 1, 0)).close_apps.is_empty());
        c.remove(&id, at(january(4, 1, 0), None)).unwrap();
        assert!(c.rules.is_empty());

        let known = CATALOG.iter().find(|s| s.id == "telegram").unwrap();
        assert_eq!(c.add_app(&known.apps()[0], "Telegram".into()), "telegram");
    }

    #[test]
    fn custom_path_is_escaped() {
        let service = Service::custom(&Rule::new("a.com/x.y", true));
        assert_eq!(service.matches[0].path.as_deref(), Some(r"^/x\.y([/?]|$)"));
    }

    fn strict(mut config: Config) -> Config {
        let on = serde_json::from_str(r#"{"strict": true}"#).unwrap();
        config.settings = config.settings.change_to(on, 0).unwrap();
        config
    }

    #[test]
    fn strict_mode_refuses_to_loosen_a_rule_that_is_blocking() {
        let mut c = strict(scheduled(MONDAY, 9 * 60, 17 * 60));
        let old = c.rules[0].clone();
        let inside = at(january(4, 12, 0), None);
        let sooner = Window {
            end: 13 * 60,
            ..old.windows[0].clone()
        };
        for looser in [
            Rule {
                features: vec![],
                ..old.clone()
            },
            Rule {
                features: vec!["comments".into()],
                ..old.clone()
            },
            Rule {
                when: When::Focus,
                ..old.clone()
            },
            Rule {
                windows: vec![sooner],
                ..old.clone()
            },
        ] {
            assert!(c.save_rule(looser, inside).is_err());
        }
        assert!(c.remove("youtube", inside).is_err());
        assert_eq!(c.rules[0], old);

        let stricter = Rule {
            everything: true,
            when: When::Always,
            ..old.clone()
        };
        c.save_rule(stricter.clone(), inside).unwrap();
        assert!(
            c.save_rule(
                Rule {
                    close_app: false,
                    ..stricter
                },
                inside
            )
            .is_ok()
        );
    }

    #[test]
    fn strict_mode_leaves_idle_rules_alone() {
        let mut c = strict(scheduled(MONDAY, 9 * 60, 17 * 60));
        let off = Rule {
            features: vec![],
            ..c.rules[0].clone()
        };
        c.save_rule(off, at(january(4, 18, 0), None)).unwrap();
    }

    #[test]
    fn quiet_focus_mutes_every_site_only_during_focus() {
        let mut c = Config::default();
        c.settings.quiet_focus = true;
        let now = january(4, 12, 0);
        assert!(run(&c, None, now).muted_hosts.is_empty());
        assert_eq!(run(&c, Some(ms(now) + 60_000), now).muted_hosts, ["*"]);
    }

    #[test]
    fn config_saved_before_settings_existed_still_loads() {
        let c: Config = serde_json::from_str(r#"{"rules": []}"#).unwrap();
        assert_eq!(c, Config::default());
    }

    #[test]
    fn blocked_page_speaks_the_chosen_language() {
        let mut c = scheduled(MONDAY, 0, 0);
        c.rules[0].features = vec!["comments".into()];
        c.settings.language = "id".into();
        let result = run(&c, None, january(4, 1, 0));
        assert_eq!(result.language, "id");
        let blocked = result.active[0]
            .features
            .iter()
            .find(|f| f.blocked)
            .unwrap();
        assert_eq!(blocked.label, "Komentar");
        assert_eq!(result.page["open"], "Buka {name}");
    }

    #[test]
    fn an_old_instagram_choice_blocks_the_same_as_before() {
        let split = |features: &[&str]| {
            let mut rule = Rule::new("instagram", false);
            rule.features = features.iter().map(|f| f.to_string()).collect();
            let config = Config {
                rules: vec![rule],
                ..Config::default()
            };
            let rules = config.with_catalog().rules;
            let rule = rules.into_iter().find(|r| r.id == "instagram");
            rule.unwrap().features
        };
        assert_eq!(split(&["profiles"]), ["posts", "people"]);
        assert_eq!(
            split(&["feed", "reels", "profiles"]),
            ["feed", "reels", "posts", "people", "videos"]
        );
        assert_eq!(split(&["videos"]), ["videos"]);
    }
}
