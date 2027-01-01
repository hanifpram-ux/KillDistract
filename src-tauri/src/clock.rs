//! A monotonic clock that stops while the computer sleeps, so closing the lid
//! never counts as focus time.

use std::time::Duration;

/// `Instant` does not advance during sleep on macOS.
#[cfg(not(windows))]
pub fn awake_time() -> Duration {
    use std::{sync::LazyLock, time::Instant};
    static START: LazyLock<Instant> = LazyLock::new(Instant::now);
    START.elapsed()
}

/// `Instant` keeps advancing during sleep on Windows, so ask for unbiased time.
#[cfg(windows)]
pub fn awake_time() -> Duration {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn QueryUnbiasedInterruptTime(unbiased_time: *mut u64) -> i32;
    }
    let mut ticks: u64 = 0;
    // SAFETY: the pointer is valid for the duration of the call, and the call
    // only fails when the pointer is null.
    unsafe { QueryUnbiasedInterruptTime(&mut ticks) };
    Duration::from_nanos(ticks * 100)
}
