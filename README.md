![Kill Distraction: block Shorts, keep YouTube](marketing/banner-wide-en.png)

# Kill Distraction

A distraction blocker for Windows and macOS. It can block a whole site, or only the part that eats your time: YouTube without Shorts, Instagram with nothing but messages.

## What it does

- **Parts of a site.** Checklists for YouTube, Instagram, TikTok, Facebook, Messenger, WhatsApp, X, Reddit, Telegram and Discord.
- **Any other site.** Type its address to add it.
- **Desktop apps.** Chosen apps are closed while they are blocked.
- **When you want it.** Always, only during a focus session, or at set days and hours.
- **Notifications.** Silence a site's browser notifications always, or only while it is blocked.
- **Focus timer.** Pomodoro and stopwatch, showing what is blocked right now.
- **Strict mode.** Turning it off takes ten minutes, and active blocks cannot be loosened meanwhile.
- **Insights.** Focus time and blocked visits for the week, kept on your computer.
- **Six languages.** English, Indonesian, Chinese, Arabic, Spanish and Portuguese.

![The focus screen](marketing/screenshot-focus-en.png)

## Connect the browser

Websites are blocked by a small extension that the app installs on disk:

1. Open **Websites** in the app and choose to connect the browser.
2. On the browser's extensions page, turn on developer mode and load the folder the app shows you.

It is written for Chrome, Edge and Brave, and has been tested in Chrome. Safari and Firefox are not supported. Removing the extension or quitting the app stops the blocking.

## Build it

You need [Node.js](https://nodejs.org) 22 or later, [Rust](https://rustup.rs) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```sh
npm install
npm run tauri dev      # run while developing
npm run tauri build    # make the installers
```

Checks:

```sh
npm test
npm run build && cd src-tauri && cargo test
```

The **Build** workflow makes Windows and macOS installers on GitHub: open Actions, choose Build, then Run workflow. The installers are not signed yet, so both systems show a warning the first time they are opened.

## Where things are

| Folder | Contents |
| --- | --- |
| `src/` | The window, in React |
| `src-tauri/` | The Rust core: rules, timer, app blocking, browser link |
| `extension/` | The browser extension |
| `shared/` | Site catalog and translations, used by all three |
| `brand/`, `marketing/` | Logo, banners and screenshots |
