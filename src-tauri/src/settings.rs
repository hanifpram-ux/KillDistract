//! Preferences, and the delay that makes strict mode mean something.

use crate::{blocking::normalize_site, i18n};
use serde::{Deserialize, Serialize};

/// Long enough to outlast an impulse.
pub const STRICT_OFF_DELAY_MS: i64 = 10 * 60 * 1000;
const MAX_MESSAGE: usize = 120;
/// The filter lists in extension/adblock.
const AD_LISTS: [&str; 9] = [
    "ads", "trackers", "popups", "cookies", "social", "id", "zh", "ar", "espt",
];

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// A language code, or "system".
    pub language: String,
    strict: bool,
    /// Set while strict mode is on its way out. Unix milliseconds.
    strict_ends_at: Option<i64>,
    pub focus: FocusPlan,
    pub sound: bool,
    /// Turns off every website's notifications during focus.
    pub quiet_focus: bool,
    /// Shown on the page that replaces a blocked one.
    pub message: String,
    pub adblock: Adblock,
    pub widget: Widget,
}

/// When the small floating window shows.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Widget {
    /// Up to 0.3.0 "focus" was the default and got saved without being chosen.
    #[default]
    #[serde(alias = "focus")]
    Off,
    #[serde(rename = "whileFocus")]
    Focus,
    Always,
}

/// Ad blocking in the browser. Off while no list is chosen.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Adblock {
    /// Ids from [`AD_LISTS`].
    lists: Vec<String>,
    /// Sites left alone.
    allowed: Vec<String>,
}

impl Default for Adblock {
    fn default() -> Self {
        Self {
            lists: AD_LISTS[..3].iter().map(|id| id.to_string()).collect(),
            allowed: Vec::new(),
        }
    }
}

impl Adblock {
    /// Blocks ads on one site, or leaves it alone.
    pub fn set_site(&mut self, site: &str, on: bool) -> Result<(), String> {
        let covers = |other: &String| {
            site == other
                || site
                    .strip_suffix(other.as_str())
                    .is_some_and(|rest| rest.ends_with('.'))
        };
        let mut next = self.clone();
        next.allowed.retain(|other| !covers(other));
        if !on {
            next.allowed.push(site.to_string());
        }
        *self = next.cleaned()?;
        Ok(())
    }

    /// Turns on the lists a new user gets.
    pub fn turn_on(&mut self) {
        self.lists = Self::default().lists;
    }

    /// Drops what is unknown or repeated, and turns addresses into hosts.
    fn cleaned(self) -> Result<Self, String> {
        let lists = AD_LISTS
            .iter()
            .filter(|known| self.lists.iter().any(|id| id == *known))
            .map(|id| id.to_string())
            .collect();
        let mut allowed = Vec::new();
        for address in &self.allowed {
            let site = normalize_site(address).ok_or("badSite")?;
            let host = site.split('/').next().unwrap_or(&site).to_string();
            if !allowed.contains(&host) {
                allowed.push(host);
            }
        }
        Ok(Self { lists, allowed })
    }
}

/// Minutes per phase, and sessions before the long break.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FocusPlan {
    pub focus: u32,
    pub short_break: u32,
    pub long_break: u32,
    pub sessions: u32,
    /// Starts the next phase without waiting for a click.
    pub auto_start: bool,
}

impl Default for FocusPlan {
    fn default() -> Self {
        Self {
            focus: 25,
            short_break: 5,
            long_break: 15,
            sessions: 4,
            auto_start: false,
        }
    }
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            language: i18n::SYSTEM.into(),
            strict: false,
            strict_ends_at: None,
            focus: FocusPlan::default(),
            sound: true,
            quiet_focus: false,
            message: String::new(),
            adblock: Adblock::default(),
            widget: Widget::default(),
        }
    }
}

impl Settings {
    pub fn is_strict(&self, now_ms: i64) -> bool {
        self.strict && self.strict_ends_at.is_none_or(|end| now_ms < end)
    }

    /// The settings as they stand, with a finished countdown turned into "off".
    pub fn current(mut self, now_ms: i64) -> Self {
        if !self.is_strict(now_ms) {
            self.strict = false;
            self.strict_ends_at = None;
        }
        self
    }

    /// Checks `next` and works out what strict mode does with it. Errors are
    /// keys in the "errors" section of the translations.
    pub fn change_to(&self, mut next: Self, now_ms: i64) -> Result<Self, String> {
        let plan = next.focus;
        let minutes_ok = [plan.focus, plan.short_break, plan.long_break]
            .iter()
            .all(|m| (1..=180).contains(m));
        if !minutes_ok || !(1..=12).contains(&plan.sessions) {
            return Err("badPlan".into());
        }
        if !i18n::is_choice(&next.language) {
            next.language = i18n::SYSTEM.into();
        }
        next.message = next.message.trim().chars().take(MAX_MESSAGE).collect();

        next.adblock = next.adblock.cleaned()?;

        next.strict_ends_at = None;
        if self.is_strict(now_ms) && !next.strict {
            next.strict = true;
            next.strict_ends_at = self.strict_ends_at.or(Some(now_ms + STRICT_OFF_DELAY_MS));
        }
        Ok(next)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_widget_shows_only_when_chosen() {
        let widget = |json| serde_json::from_str::<Settings>(json).unwrap().widget;
        assert_eq!(widget("{}"), Widget::Off);
        assert_eq!(widget(r#"{"widget":"focus"}"#), Widget::Off);
        assert_eq!(widget(r#"{"widget":"whileFocus"}"#), Widget::Focus);
        assert_eq!(widget(r#"{"widget":"always"}"#), Widget::Always);
    }

    #[test]
    fn strict_mode_turns_off_only_after_the_delay() {
        let off = Settings::default();
        let on = off
            .change_to(
                Settings {
                    strict: true,
                    ..off.clone()
                },
                0,
            )
            .unwrap();
        assert!(on.is_strict(0));

        let leaving = on.change_to(off.clone(), 1_000).unwrap();
        let end = 1_000 + STRICT_OFF_DELAY_MS;
        assert!(leaving.is_strict(end - 1) && !leaving.is_strict(end));
        // Asking again neither restarts nor shortens the wait.
        assert_eq!(
            leaving
                .change_to(off.clone(), 5_000)
                .unwrap()
                .strict_ends_at,
            Some(end)
        );
        assert_eq!(leaving.clone().current(end), off);

        let kept = leaving.change_to(on.clone(), 5_000).unwrap();
        assert_eq!(kept.strict_ends_at, None);
        assert!(kept.is_strict(end));
    }

    #[test]
    fn a_forged_end_time_is_ignored() {
        let on = Settings {
            strict: true,
            ..Settings::default()
        };
        let forged = Settings {
            strict_ends_at: Some(1),
            ..on.clone()
        };
        assert!(on.change_to(forged, 1_000).unwrap().is_strict(2_000));
    }

    #[test]
    fn ad_lists_and_allowed_sites_are_cleaned() {
        let wanted = |lists: &[&str], allowed: &[&str]| Settings {
            adblock: Adblock {
                lists: lists.iter().map(|s| s.to_string()).collect(),
                allowed: allowed.iter().map(|s| s.to_string()).collect(),
            },
            ..Settings::default()
        };
        let off = Settings::default();
        assert_eq!(
            off.change_to(
                wanted(
                    &["trackers", "nope", "ads", "ads"],
                    &["https://www.Example.com/news", "example.com"]
                ),
                0
            ),
            Ok(wanted(&["ads", "trackers"], &["example.com"]))
        );
        assert_eq!(
            off.change_to(wanted(&[], &["not a site"]), 0),
            Err("badSite".into())
        );
    }

    #[test]
    fn out_of_range_plans_are_refused() {
        let s = Settings::default();
        for plan in [
            FocusPlan {
                focus: 0,
                ..s.focus
            },
            FocusPlan {
                long_break: 181,
                ..s.focus
            },
            FocusPlan {
                sessions: 0,
                ..s.focus
            },
        ] {
            assert!(
                s.change_to(
                    Settings {
                        focus: plan,
                        ..s.clone()
                    },
                    0
                )
                .is_err()
            );
        }
    }

    #[test]
    fn a_site_is_left_alone_and_blocked_again() {
        let mut adblock = Adblock::default();
        adblock.set_site("news.example.com", false).unwrap();
        adblock.set_site("example.com", false).unwrap();
        adblock.set_site("example.com", false).unwrap();
        assert_eq!(adblock.allowed, ["news.example.com", "example.com"]);
        // The parent covers it too, so both have to go.
        adblock.set_site("news.example.com", true).unwrap();
        assert!(adblock.allowed.is_empty());
        assert!(adblock.set_site("not a site", false).is_err());
    }
}
