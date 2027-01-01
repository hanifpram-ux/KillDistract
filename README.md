<p align="center">
  <a href="https://github.com/hanifpram-ux/AntDist/releases/latest/download/AntDist-mac.dmg"><picture><source media="(prefers-color-scheme: dark)" srcset="marketing/download-mac-dark.png"><img src="marketing/download-mac-light.png" width="320" alt="Download for Mac"></picture></a>
  <a href="https://github.com/hanifpram-ux/AntDist/releases/latest/download/AntDist-windows-setup.exe"><picture><source media="(prefers-color-scheme: dark)" srcset="marketing/download-windows-dark.png"><img src="marketing/download-windows-light.png" width="320" alt="Download for Windows"></picture></a>
</p>

![AntDist: block Shorts, keep YouTube](marketing/banner-wide-en.png)

# AntDist

A distraction blocker for Windows and macOS. It can block a whole site, or only the part that eats your time: YouTube without Shorts, Instagram with nothing but messages.

## What it does

- **Parts of a site.** Checklists for YouTube, Instagram, TikTok, Facebook, Messenger, WhatsApp, X, Reddit, Telegram and Discord.
- **Any other site.** Type its address to add it.
- **Ads.** Ads, trackers, pop-ups, cookie notices and social buttons, each with its own switch, using AdGuard's filter lists. Video ads inside YouTube can still play.
- **Desktop apps.** Chosen apps are closed while they are blocked.
- **When you want it.** Always, only during a focus session, or at set days and hours.
- **Notifications.** Silence a site's browser notifications always, or only while it is blocked.
- **Focus timer.** Pomodoro and stopwatch, showing what is blocked right now.
- **Strict mode.** Turning it off takes ten minutes, and active blocks cannot be loosened meanwhile.
- **Insights.** Focus time and blocked visits for the week, kept on your computer.
- **Six languages.** English, Indonesian, Chinese, Arabic, Spanish and Portuguese.

![The focus screen](marketing/screenshot-focus-en.png)

![Ad blocking](marketing/screenshot-ads-en.png)

## First launch

The Windows download is also available as an [`.msi`](https://github.com/hanifpram-ux/AntDist/releases/latest/download/AntDist-windows.msi).

The installers are not signed with a paid certificate yet, so the system warns you the first time:

- **Mac**: open the app once, then go to System Settings, Privacy & Security, and choose **Open Anyway**.
- **Windows**: choose **More info**, then **Run anyway**.

The Windows version passes its automated tests but has not been tried by hand on a Windows PC yet.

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

The **Build** workflow makes Windows and macOS installers on GitHub. Run it by hand from the Actions tab, or push a version tag such as `v0.1.0` to publish them as a release.

## Where things are

| Folder | Contents |
| --- | --- |
| `src/` | The window, in React |
| `src-tauri/` | The Rust core: rules, timer, app blocking, browser link |
| `extension/` | The browser extension |
| `extension/adblock/` | AdGuard filter lists, under the GNU GPL v3; `scripts/adblock.mjs` updates them |
| `shared/` | Site catalog and translations, used by all three |
| `brand/`, `marketing/` | Logo, banners and screenshots |
