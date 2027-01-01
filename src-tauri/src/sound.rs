//! The chime at the end of a session, using a sound the system already has.

#[cfg(target_os = "macos")]
pub fn chime() {
    use std::{process::Command, thread};
    // Waiting for the player off to the side keeps it from lingering as a zombie.
    thread::spawn(|| {
        let _ = Command::new("/usr/bin/afplay")
            .arg("/System/Library/Sounds/Glass.aiff")
            .status();
    });
}

#[cfg(windows)]
pub fn chime() {
    use windows_sys::Win32::{
        System::Diagnostics::Debug::MessageBeep, UI::WindowsAndMessaging::MB_ICONASTERISK,
    };
    // SAFETY: takes a plain flag and returns at once.
    unsafe { MessageBeep(MB_ICONASTERISK) };
}

#[cfg(target_os = "linux")]
pub fn chime() {
    use std::{process::Command, thread};
    const SOUND: &str = "/usr/share/sounds/freedesktop/stereo/complete.oga";
    // Which player there is depends on the distribution; the first that works will do.
    thread::spawn(|| {
        ["pw-play", "paplay", "ogg123"].iter().any(|player| {
            Command::new(player)
                .arg(SOUND)
                .output()
                .is_ok_and(|o| o.status.success())
        })
    });
}
