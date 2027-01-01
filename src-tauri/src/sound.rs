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

#[cfg(not(any(windows, target_os = "macos")))]
pub fn chime() {}
