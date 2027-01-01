//! Text in the person's language, from the same files the window uses.

use serde::Deserialize;
use std::{collections::BTreeMap, sync::LazyLock};

pub const SYSTEM: &str = "system";
const FALLBACK: &str = "en";

type Texts = BTreeMap<String, String>;

/// The sections this side needs; the window reads the rest.
#[derive(Deserialize)]
pub struct Locale {
    labels: Texts,
    /// For the page shown in place of a blocked one.
    pub page: Texts,
    pub tray: Tray,
}

#[derive(Deserialize)]
pub struct Tray {
    pub open: String,
    pub start: String,
    pub pause: String,
    pub widget: String,
    pub login: String,
    pub quit: String,
}

static LOCALES: LazyLock<Vec<(&str, Locale)>> = LazyLock::new(|| {
    [
        ("en", include_str!("../../shared/locales/en.json")),
        ("id", include_str!("../../shared/locales/id.json")),
        ("zh", include_str!("../../shared/locales/zh.json")),
        ("ar", include_str!("../../shared/locales/ar.json")),
        ("es", include_str!("../../shared/locales/es.json")),
        ("pt", include_str!("../../shared/locales/pt.json")),
    ]
    .map(|(code, json)| (code, serde_json::from_str(json).expect("locale is valid")))
    .into()
});

static SYSTEM_LANGUAGE: LazyLock<&str> = LazyLock::new(|| {
    sys_locale::get_locales()
        .find_map(|tag| known(&tag))
        .unwrap_or(FALLBACK)
});

/// The language code for a tag such as `pt-BR`, if there is a translation.
fn known(tag: &str) -> Option<&'static str> {
    let language = tag.split(['-', '_']).next()?.to_lowercase();
    // Java-era systems still report Indonesian as "in".
    let language = if language == "in" { "id" } else { &language };
    LOCALES
        .iter()
        .map(|(code, _)| *code)
        .find(|code| *code == language)
}

pub fn is_choice(setting: &str) -> bool {
    setting == SYSTEM || LOCALES.iter().any(|(code, _)| *code == setting)
}

/// The language to show for a setting, which may be [`SYSTEM`].
pub fn resolve(setting: &str) -> &'static str {
    known(setting).unwrap_or(*SYSTEM_LANGUAGE)
}

pub fn locale(language: &str) -> &'static Locale {
    let find = |wanted| LOCALES.iter().find(|(code, _)| *code == wanted);
    &find(language)
        .or_else(|| find(FALLBACK))
        .expect("English exists")
        .1
}

impl Locale {
    /// Catalog labels are written in English and double as the lookup key.
    pub fn label(&self, english: &str) -> String {
        self.labels
            .get(english)
            .map_or(english, |text| text)
            .to_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn language_tags_find_their_translation() {
        assert_eq!(known("pt-BR"), Some("pt"));
        assert_eq!(known("zh_Hans_CN"), Some("zh"));
        assert_eq!(known("in-ID"), Some("id"));
        assert_eq!(known("de-DE"), None);
        assert_eq!(resolve("ar"), "ar");
        assert!(is_choice(SYSTEM) && is_choice("es") && !is_choice("de"));
    }
}
