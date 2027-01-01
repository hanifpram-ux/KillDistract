//! Timer state machine. It never reads the clock itself: callers pass `now`,
//! which keeps every transition testable without waiting.

use crate::settings::FocusPlan;
use serde::{Deserialize, Serialize};
use std::time::Duration;

/// Focus blocking ends by itself if a stopwatch is left running this long.
const STOPWATCH_LIMIT: Duration = Duration::from_secs(12 * 3600);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    Pomodoro,
    Stopwatch,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    Focus,
    ShortBreak,
    LongBreak,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    Idle,
    Running,
    Paused,
}

/// What the UI sees. `rev` increases with every snapshot so the UI can drop
/// one that arrives after a newer one.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    rev: u64,
    mode: Mode,
    phase: Phase,
    status: Status,
    elapsed_ms: u64,
    /// `None` for the stopwatch, which has no end.
    total_ms: Option<u64>,
    cycle_done: u32,
    cycle_length: u32,
}

impl Snapshot {
    /// The time the clock shows, or `None` while nothing is under way.
    pub fn clock(&self) -> Option<String> {
        if self.status == Status::Idle {
            return None;
        }
        let seconds = match self.total_ms {
            Some(total) => total.saturating_sub(self.elapsed_ms).div_ceil(1000),
            None => self.elapsed_ms / 1000,
        };
        let (hours, minutes, seconds) = (seconds / 3600, seconds / 60 % 60, seconds % 60);
        Some(if hours > 0 {
            format!("{hours}:{minutes:02}:{seconds:02}")
        } else {
            format!("{minutes:02}:{seconds:02}")
        })
    }
}

pub struct Timer {
    plan: FocusPlan,
    rev: u64,
    mode: Mode,
    phase: Phase,
    status: Status,
    elapsed: Duration,
    last: Duration,
    cycle_done: u32,
    sessions: u32,
}

impl Timer {
    pub fn new(plan: FocusPlan) -> Self {
        Self {
            plan,
            rev: 0,
            mode: Mode::Pomodoro,
            phase: Phase::Focus,
            status: Status::Idle,
            elapsed: Duration::ZERO,
            last: Duration::ZERO,
            cycle_done: 0,
            sessions: 0,
        }
    }

    pub fn set_plan(&mut self, plan: FocusPlan) {
        self.plan = plan;
    }

    /// Focus sessions finished since the app started.
    pub fn sessions(&self) -> u32 {
        self.sessions
    }

    fn phase_length(&self) -> Duration {
        let minutes = match self.phase {
            Phase::Focus => self.plan.focus,
            Phase::ShortBreak => self.plan.short_break,
            Phase::LongBreak => self.plan.long_break,
        };
        Duration::from_secs(u64::from(minutes) * 60)
    }

    /// Whether a timed focus session is counting down.
    pub fn in_focus_session(&self) -> bool {
        self.is_running() && self.mode == Mode::Pomodoro && self.phase == Phase::Focus
    }

    pub fn is_idle(&self) -> bool {
        self.status == Status::Idle
    }

    pub fn is_running(&self) -> bool {
        self.status == Status::Running
    }

    /// Counts the time since the last call. Returns true when a phase just ended.
    pub fn advance(&mut self, now: Duration) -> bool {
        if !self.is_running() {
            return false;
        }
        self.elapsed += now.saturating_sub(self.last);
        self.last = now;
        if self.mode == Mode::Pomodoro && self.elapsed >= self.phase_length() {
            if self.phase == Phase::Focus {
                self.sessions += 1;
                self.cycle_done += 1;
            }
            self.next_phase();
            if self.plan.auto_start {
                self.status = Status::Running;
            }
            return true;
        }
        false
    }

    pub fn toggle(&mut self, now: Duration) {
        // A phase that ends right here must not be started again by the same click.
        if self.advance(now) {
            return;
        }
        if self.is_running() {
            self.status = Status::Paused;
        } else {
            self.status = Status::Running;
            self.last = now;
        }
    }

    /// Back to the start of the current phase.
    pub fn reset(&mut self) {
        self.status = Status::Idle;
        self.elapsed = Duration::ZERO;
    }

    /// Moves on without counting the skipped focus session.
    pub fn skip(&mut self, now: Duration) {
        if self.mode == Mode::Pomodoro && !self.advance(now) {
            self.next_phase();
        }
    }

    /// Ignored while a session is in progress, so a stray click cannot lose it.
    pub fn set_mode(&mut self, mode: Mode) {
        if self.status == Status::Idle {
            self.mode = mode;
        }
    }

    /// Time left in the current focus session, while one is running.
    pub fn focus_remaining(&self) -> Option<Duration> {
        let length = match (self.mode, self.phase) {
            (Mode::Pomodoro, Phase::Focus) => self.phase_length(),
            (Mode::Pomodoro, _) => return None,
            (Mode::Stopwatch, _) => STOPWATCH_LIMIT,
        };
        self.is_running()
            .then(|| length.saturating_sub(self.elapsed))
    }

    /// Time until the displayed second changes.
    pub fn until_next_second(&self) -> Duration {
        Duration::from_nanos(1_000_000_000 - u64::from(self.elapsed.subsec_nanos()))
    }

    pub fn snapshot(&mut self) -> Snapshot {
        self.rev += 1;
        Snapshot {
            rev: self.rev,
            mode: self.mode,
            phase: self.phase,
            status: self.status,
            elapsed_ms: self.elapsed.as_millis() as u64,
            total_ms: (self.mode == Mode::Pomodoro).then(|| self.phase_length().as_millis() as u64),
            cycle_done: self.cycle_done,
            cycle_length: self.plan.sessions,
        }
    }

    fn next_phase(&mut self) {
        self.phase = match self.phase {
            Phase::Focus if self.cycle_done >= self.plan.sessions => Phase::LongBreak,
            Phase::Focus => Phase::ShortBreak,
            Phase::ShortBreak => Phase::Focus,
            Phase::LongBreak => {
                self.cycle_done = 0;
                Phase::Focus
            }
        };
        self.reset();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FOCUS: Duration = Duration::from_secs(25 * 60);

    const fn secs(s: u64) -> Duration {
        Duration::from_secs(s)
    }

    /// Runs the current phase to its end and returns the new time.
    fn finish_phase(timer: &mut Timer, now: Duration) -> Duration {
        let end = now + timer.phase_length();
        timer.toggle(now);
        assert!(timer.advance(end));
        end
    }

    #[test]
    fn paused_time_is_not_counted() {
        let mut t = Timer::new(FocusPlan::default());
        t.toggle(secs(100));
        t.toggle(secs(160));
        assert_eq!(t.status, Status::Paused);
        t.toggle(secs(900));
        t.advance(secs(910));
        assert_eq!(t.elapsed, secs(70));
    }

    #[test]
    fn finished_focus_counts_and_waits_on_the_break() {
        let mut t = Timer::new(FocusPlan::default());
        finish_phase(&mut t, secs(0));
        assert_eq!((t.sessions, t.cycle_done), (1, 1));
        assert_eq!((t.phase, t.status), (Phase::ShortBreak, Status::Idle));
        assert_eq!(t.elapsed, Duration::ZERO);
    }

    #[test]
    fn fourth_session_earns_the_long_break_then_a_new_cycle() {
        let mut t = Timer::new(FocusPlan::default());
        let mut now = secs(0);
        for _ in 0..3 {
            now = finish_phase(&mut t, now);
            assert_eq!(t.phase, Phase::ShortBreak);
            now = finish_phase(&mut t, now);
        }
        now = finish_phase(&mut t, now);
        assert_eq!((t.phase, t.cycle_done), (Phase::LongBreak, 4));
        finish_phase(&mut t, now);
        assert_eq!((t.phase, t.cycle_done, t.sessions), (Phase::Focus, 0, 4));
    }

    #[test]
    fn skipped_focus_is_not_a_session() {
        let mut t = Timer::new(FocusPlan::default());
        t.toggle(secs(0));
        t.skip(secs(60));
        assert_eq!(
            (t.phase, t.sessions, t.cycle_done),
            (Phase::ShortBreak, 0, 0)
        );
    }

    #[test]
    fn click_at_the_finish_neither_loses_the_session_nor_starts_the_break() {
        for click in [Timer::toggle, Timer::skip] {
            let mut t = Timer::new(FocusPlan::default());
            t.toggle(secs(0));
            click(&mut t, FOCUS);
            assert_eq!(t.sessions, 1);
            assert_eq!((t.phase, t.status), (Phase::ShortBreak, Status::Idle));
        }
    }

    #[test]
    fn mode_is_locked_until_reset() {
        let mut t = Timer::new(FocusPlan::default());
        t.toggle(secs(0));
        t.set_mode(Mode::Stopwatch);
        assert_eq!(t.mode, Mode::Pomodoro);
        t.reset();
        t.set_mode(Mode::Stopwatch);
        assert_eq!(t.mode, Mode::Stopwatch);
    }

    #[test]
    fn only_running_focus_time_counts_for_blocking() {
        let mut t = Timer::new(FocusPlan::default());
        assert_eq!(t.focus_remaining(), None);
        t.toggle(secs(0));
        t.advance(secs(60));
        assert_eq!(t.focus_remaining(), Some(FOCUS - secs(60)));
        t.toggle(secs(60));
        assert_eq!(t.focus_remaining(), None);
        t.skip(secs(60));
        t.toggle(secs(60));
        assert_eq!(t.focus_remaining(), None, "breaks are not focus time");
    }

    #[test]
    fn stopwatch_never_finishes() {
        let mut t = Timer::new(FocusPlan::default());
        t.set_mode(Mode::Stopwatch);
        t.toggle(secs(0));
        assert!(!t.advance(secs(10 * 3600)));
        assert_eq!(t.elapsed, secs(10 * 3600));
        assert_eq!(t.snapshot().total_ms, None);
    }

    #[test]
    fn next_second_is_never_zero_away() {
        let mut t = Timer::new(FocusPlan::default());
        assert_eq!(t.until_next_second(), secs(1));
        t.elapsed = Duration::from_millis(1250);
        assert_eq!(t.until_next_second(), Duration::from_millis(750));
    }

    #[test]
    fn auto_start_runs_straight_into_the_break() {
        let plan = FocusPlan {
            focus: 1,
            sessions: 1,
            auto_start: true,
            ..FocusPlan::default()
        };
        let mut t = Timer::new(plan);
        t.toggle(secs(0));
        assert!(t.in_focus_session());
        assert!(t.advance(secs(60)));
        assert_eq!((t.phase, t.status), (Phase::LongBreak, Status::Running));
        assert!(!t.in_focus_session());
        t.advance(secs(70));
        assert_eq!(t.elapsed, secs(10));
    }
}
