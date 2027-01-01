//! A plain log of finished focus sessions and blocked visits, one line each:
//! date, kind, value. Lines are only ever appended, because both the app and
//! the browser helper write here.

use chrono::{Days, NaiveDate};
use serde::Serialize;
use std::collections::HashMap;

const SHOWN_DAYS: u64 = 7;

pub enum Entry<'a> {
    Focus { minutes: u32 },
    Blocked { rule_id: &'a str },
}

impl Entry<'_> {
    pub fn line(&self, today: NaiveDate) -> String {
        match self {
            Entry::Focus { minutes } => format!("{today}\tfocus\t{minutes}\n"),
            Entry::Blocked { rule_id } => {
                let id = rule_id.replace(char::is_control, "");
                format!("{today}\tblocked\t{id}\n")
            }
        }
    }
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Insights {
    /// Oldest first, ending today.
    days: Vec<Day>,
    /// Rules by how often they stopped a visit in those days, most first.
    top: Vec<(String, u32)>,
}

#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Day {
    date: NaiveDate,
    focus_minutes: u32,
    sessions: u32,
    blocked: u32,
}

pub fn summarize(log: &str, today: NaiveDate) -> Insights {
    let mut days: Vec<Day> = (0..SHOWN_DAYS)
        .rev()
        .filter_map(|ago| today.checked_sub_days(Days::new(ago)))
        .map(|date| Day {
            date,
            ..Day::default()
        })
        .collect();
    let mut counts: HashMap<&str, u32> = HashMap::new();

    for line in log.lines() {
        let mut parts = line.splitn(3, '\t');
        let (Some(date), Some(kind), Some(value)) = (parts.next(), parts.next(), parts.next())
        else {
            continue;
        };
        let Some(day) = date
            .parse()
            .ok()
            .and_then(|date: NaiveDate| days.iter_mut().find(|d| d.date == date))
        else {
            continue;
        };
        match (kind, value.parse::<u32>()) {
            ("focus", Ok(minutes)) => {
                day.focus_minutes += minutes;
                day.sessions += 1;
            }
            ("blocked", _) => {
                day.blocked += 1;
                *counts.entry(value).or_default() += 1;
            }
            _ => {}
        }
    }

    let mut top: Vec<_> = counts
        .into_iter()
        .map(|(id, n)| (id.to_owned(), n))
        .collect();
    top.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    Insights { days, top }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn last_seven_days_are_summed_and_junk_is_skipped() {
        let today: NaiveDate = "2027-01-10".parse().unwrap();
        let old: NaiveDate = "2027-01-03".parse().unwrap();
        let first: NaiveDate = "2027-01-04".parse().unwrap();
        let log = [
            Entry::Focus { minutes: 25 }.line(today),
            Entry::Focus { minutes: 50 }.line(today),
            Entry::Blocked { rule_id: "youtube" }.line(today),
            Entry::Blocked {
                rule_id: "a\tb\n.com",
            }
            .line(first),
            Entry::Blocked { rule_id: "youtube" }.line(first),
            Entry::Blocked { rule_id: "tiktok" }.line(old),
            "half a li".into(),
        ]
        .concat();
        let result = summarize(&log, today);
        assert_eq!(result.days.len(), 7);
        let last = &result.days[6];
        assert_eq!(
            (last.focus_minutes, last.sessions, last.blocked),
            (75, 2, 1)
        );
        assert_eq!(result.days[0].blocked, 2);
        assert_eq!(
            result.top,
            [("youtube".to_owned(), 2), ("ab.com".to_owned(), 1)]
        );
    }
}
