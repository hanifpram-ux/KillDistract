<p align="center">
  <a href="https://github.com/hanifpram-ux/AntDist/releases/latest/download/AntDist-mac.dmg"><picture><source media="(prefers-color-scheme: dark)" srcset="marketing/download-mac-dark.png"><img src="marketing/download-mac-light.png" width="320" alt="Download for Mac"></picture></a>
  <a href="https://github.com/hanifpram-ux/AntDist/releases/latest/download/AntDist-windows-setup.exe"><picture><source media="(prefers-color-scheme: dark)" srcset="marketing/download-windows-dark.png"><img src="marketing/download-windows-light.png" width="320" alt="Download for Windows"></picture></a>
  <a href="https://github.com/hanifpram-ux/AntDist/releases/latest/download/AntDist-linux.AppImage"><picture><source media="(prefers-color-scheme: dark)" srcset="marketing/download-linux-dark.png"><img src="marketing/download-linux-light.png" width="320" alt="Download for Linux"></picture></a>
</p>

![AntDist: block Shorts, keep YouTube](marketing/banner-wide-en.png)

# AntDist

A distraction blocker for Windows, macOS and Linux. It can block a whole site, or only the part that eats your time: YouTube without Shorts, Instagram with nothing but messages.

## What it does

- **Parts of a site.** Checklists for YouTube, Instagram, TikTok, Facebook, Messenger, WhatsApp, X, Reddit, Telegram and Discord.
- **Any other site.** Type its address to add it.
- **Ads.** Ads, trackers, pop-ups, cookie notices and social buttons, each with its own switch, using AdGuard's filter lists. On YouTube, AntDist also takes out the video ads; YouTube changes often, so one may still get through.
- **A button in your browser.** It counts what was stopped on the page, turns ad blocking off for one site, and lets you hide anything else by clicking it.
- **Desktop apps.** Chosen apps are closed while they are blocked.
- **When you want it.** Always, only during a focus session, or at set days and hours.
- **Notifications.** Silence a site's browser notifications always, or only while it is blocked.
- **Focus timer.** Pomodoro and stopwatch, showing what is blocked right now.
- **Always at hand.** An icon in the menu bar or system tray, and a small floating timer you can drag anywhere. It can open by itself when you log in.
- **Strict mode.** Turning it off takes ten minutes, and active blocks cannot be loosened meanwhile.
- **Insights.** Focus time and blocked visits for the week, kept on your computer.
- **Six languages.** English, Indonesian, Chinese, Arabic, Spanish and Portuguese.

![The focus screen](marketing/screenshot-focus-en.png)

![Ad blocking](marketing/screenshot-ads-en.png)

A blocked page says why it is blocked, when it opens again, and what still works:

![The page shown in place of YouTube Shorts](marketing/screenshot-blocked-en.png)

## First launch

The Windows download is also available as an [`.msi`](https://github.com/hanifpram-ux/AntDist/releases/latest/download/AntDist-windows.msi), and the Linux one as a [`.deb`](https://github.com/hanifpram-ux/AntDist/releases/latest/download/AntDist-linux.deb) for Ubuntu 22.04, Debian 12 and later.

The installers are not signed with a paid certificate yet, so the system warns you the first time:

- **Mac**: open the app once, then go to System Settings, Privacy & Security, and choose **Open Anyway**.
- **Windows**: choose **More info**, then **Run anyway**.

The Windows version passes its automated tests but has not been tried by hand on a Windows PC yet.

### Linux (beta)

- **AppImage**: make the file executable (`chmod +x AntDist-linux.AppImage`), keep it in a place where it can stay, and open it.
- **Deb**: `sudo apt install ./AntDist-linux.deb`

What differs from Windows and macOS:

- Blocked apps get the system's request to end. Save your work first: unlike on Windows and macOS, most will not ask.
- GNOME shows the corner icon only with the AppIndicator extension. On Wayland the floating timer may not stay on top or start in the corner.
- Browsers installed as a Snap or Flatpak are kept apart from other programs and may not connect. Ubuntu's own Firefox is a Snap; use the one from Mozilla instead.

## Connect the browser

Websites and ads are blocked by a small extension that the app puts on your disk. Choose **Connect your browser** at the bottom of the sidebar; the app shows these steps with pictures and tells you when the browser is connected.

**Chrome, Edge, Brave, Vivaldi, Arc**

1. Open `chrome://extensions` (`edge://extensions` in Edge, `brave://extensions` in Brave).
2. Turn on **Developer mode**.
3. Choose **Show folder** in the app and drag that folder onto the page. Leave the folder where it is.
4. Click the puzzle piece in the toolbar and pin AntDist.

**Firefox**

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on** and pick `manifest.json` in the folder the app shows you.

Firefox removes the extension every time it closes, so repeat this when you open it again. It also has no count on the button, and no control over website notifications.

Tested in Chrome and Firefox on a Mac and on Ubuntu 22.04; Edge, Brave, Vivaldi and Arc use the same extension as Chrome but have not been tried. Safari and Opera are not supported. Removing the extension stops the blocking of websites and ads; quitting the app stops desktop apps from being closed.

**Updating from 0.1:** press the reload button on AntDist's card on the extensions page once. Later versions reload themselves.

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

The **Build** workflow makes Windows and macOS installers on GitHub. Run it by hand from the Actions tab, or push a version tag such as `v0.3.0` to publish them as a release.

## Where things are

| Folder | Contents |
| --- | --- |
| `src/` | The window, in React |
| `src-tauri/` | The Rust core: rules, timer, app blocking, browser link |
| `extension/` | The browser extension |
| `extension/adblock/` | AdGuard filter lists, under the GNU GPL v3; `scripts/adblock.mjs` updates them |
| `shared/` | Site catalog and translations, used by all three |
| `brand/`, `marketing/` | Logo, banners and screenshots |

## Made by

Hanif Pramono: [hanifprm.my.id](https://hanifprm.my.id), [GitHub](https://github.com/hanifpram-ux)
