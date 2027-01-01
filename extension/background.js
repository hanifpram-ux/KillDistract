// Chrome runs this as a worker. Firefox runs it as a page and loads adblock.js from the manifest.
if (typeof importScripts === "function") importScripts("adblock.js");

const HOST = "com.antdist.host";
const AD_LISTS = chrome.runtime.getManifest().declarative_net_request.rule_resources.map(({ id }) => id);
const ALLOW_RULE = 1;
/** In force until the app has said what to block. The manifest turns on the same lists. */
const DEFAULT_ADBLOCK = { lists: ["ads", "trackers", "popups"], allowed: [] };
const YOUTUBE = { id: "youtube", js: ["youtube.js"], matches: ["*://*.youtube.com/*", "*://*.youtube-nocookie.com/*"], allFrames: true, runAt: "document_start", world: "MAIN" };
/** The names the app knows, by what the browser calls itself. */
const BROWSERS = { Brave: "brave", "Microsoft Edge": "edge" };
let port = null;
let applying = Promise.resolve();

function browserName() {
  if (navigator.userAgent.includes("Firefox/")) return "firefox";
  const brand = navigator.userAgentData?.brands.find(({ brand }) => brand in BROWSERS);
  return brand ? BROWSERS[brand.brand] : "chrome";
}

function connect() {
  if (port) return;
  port = chrome.runtime.connectNative(HOST);
  port.postMessage({ browser: browserName() });
  port.onMessage.addListener((state) => {
    // In order, so an older state can never finish last.
    inTurn(() => apply(state));
  });
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    port = null;
  });
}

async function apply(state) {
  if (await isOutdated(state.version)) return;
  await chrome.storage.local.set({ state });
  await muteNotifications(state.mutedHosts);
  await applyAdblock(state.adblock);
  await cleanYouTube(state.adblock);
}

/** The app replaces these files when it is updated; the browser has to read them again. */
async function isOutdated(version) {
  const { reloadedFor } = await chrome.storage.local.get("reloadedFor");
  // Once per version, in case the files here come from somewhere else.
  if (version === chrome.runtime.getManifest().version || version === reloadedFor) return false;
  await chrome.storage.local.set({ reloadedFor: version });
  chrome.runtime.reload();
  return true;
}

async function muteNotifications(hosts) {
  // Firefox has no way to change this from an extension.
  const notifications = chrome.contentSettings?.notifications;
  if (!notifications) return;
  await notifications.clear({});
  for (const host of hosts) {
    const primaryPattern = host === "*" ? "<all_urls>" : `*://*.${host}/*`;
    await notifications.set({ primaryPattern, setting: "block" });
  }
}

async function applyAdblock({ lists, allowed }) {
  const net = chrome.declarativeNetRequest;
  const on = await net.getEnabledRulesets();
  const enableRulesetIds = AD_LISTS.filter((id) => lists.includes(id) && !on.includes(id));
  const disableRulesetIds = on.filter((id) => !lists.includes(id));
  if (enableRulesetIds.length + disableRulesetIds.length > 0) {
    await net.updateEnabledRulesets({ enableRulesetIds, disableRulesetIds });
  }
  await net.updateDynamicRules({
    removeRuleIds: [ALLOW_RULE],
    addRules: allowed.length === 0 ? [] : [{
      id: ALLOW_RULE,
      // Above anything in the lists.
      priority: 2_000_000_000,
      action: { type: "allowAllRequests" },
      condition: { requestDomains: allowed, resourceTypes: ["main_frame", "sub_frame"] },
    }],
  });
}

async function cleanYouTube({ lists, allowed }) {
  const wanted = lists.includes("ads") && !isAllowed(allowed, "youtube.com");
  const [registered] = await chrome.scripting.getRegisteredContentScripts({ ids: [YOUTUBE.id] });
  if (wanted && !registered) await chrome.scripting.registerContentScripts([YOUTUBE]);
  if (!wanted && registered) await chrome.scripting.unregisterContentScripts({ ids: [YOUTUBE.id] });
}

const hideFiles = new Map();
function hideFile(id) {
  if (!hideFiles.has(id)) {
    hideFiles.set(id, fetch(chrome.runtime.getURL(`adblock/${id}.hide.json`)).then((file) => file.json()));
  }
  return hideFiles.get(id);
}

/** Hides what blocked ads leave behind, with a style the page cannot override. */
async function hideAds(host, { tab, frameId }) {
  const { state, hidden = {} } = await chrome.storage.local.get(["state", "hidden"]);
  const { lists, allowed } = state?.adblock ?? DEFAULT_ADBLOCK;
  // What counts is the site in the address bar, also for a frame inside it.
  const site = siteOf(new URL(tab.url).hostname);
  if (lists.length === 0 || isAllowed(allowed, site)) return;
  const files = await Promise.all(lists.map(hideFile));
  await hide([...adSelectors(files, host), ...(frameId === 0 ? (hidden[site] ?? []) : [])], tab, frameId);
}

async function hide(selectors, tab, frameId) {
  const css = selectors
    // One rule each, so a selector this browser does not know cannot void the rest.
    .map((selector) => `${selector}{display:none!important}`)
    .join("\n");
  if (css) await chrome.scripting.insertCSS({ target: { tabId: tab.id, frameIds: [frameId] }, css, origin: "USER" });
}

/** Changes ad blocking here at once, and tells the app, which keeps the setting. */
async function changeAdblock(change, report) {
  const { state } = await chrome.storage.local.get("state");
  state.adblock = change(state.adblock);
  await chrome.storage.local.set({ state });
  await applyAdblock(state.adblock);
  await cleanYouTube(state.adblock);
  port?.postMessage(report);
}

async function changeHidden(site, change) {
  const { hidden = {} } = await chrome.storage.local.get("hidden");
  hidden[site] = change(hidden[site] ?? []);
  if (hidden[site].length === 0) delete hidden[site];
  await chrome.storage.local.set({ hidden });
}

const inTurn = (task) => (applying = applying.then(task).catch(console.error));

const MESSAGES = {
  // The page may be gone by the time the lists are read.
  hideAdsOn: (host, sender) => hideAds(host, sender).catch(() => {}),
  /** The blocked page reports each visit it stopped, for Insights. */
  blocked: (rule) => port?.postMessage({ blocked: rule }),

  // From the panel under the toolbar icon.
  adsOnSite: ({ site, on }) =>
    inTurn(() => changeAdblock(({ lists, allowed }) => ({ lists, allowed: allowing(allowed, site, !on) }), { adsOnSite: { site, on } })),
  turnAdsOn: () => inTurn(() => changeAdblock(({ allowed }) => ({ lists: DEFAULT_ADBLOCK.lists, allowed }), { turnAdsOn: null })),
  restore: (site) => changeHidden(site, () => []),
  openApp: () => port?.postMessage({ openApp: null }),

  // From the picker.
  hide: async (selector, { tab, frameId }) => {
    await changeHidden(siteOf(new URL(tab.url).hostname), (selectors) => [...new Set([...selectors, selector])]);
    await hide([selector], tab, frameId);
  },
};

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const [[name, value]] = Object.entries(message);
  Promise.resolve(MESSAGES[name](value, sender)).then(() => reply(true));
  // The answer comes later.
  return true;
});

// Chrome counts what it stops on the icon. Firefox cannot.
chrome.declarativeNetRequest.setExtensionActionOptions?.({ displayActionCountAsBadgeText: true });
chrome.action.setBadgeBackgroundColor({ color: "#f7f5f2" });
chrome.action.setBadgeTextColor({ color: "#000000" });

// Tabs that were already open have no content script yet.
chrome.runtime.onInstalled.addListener(async () => {
  for (const tab of await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] })) {
    chrome.scripting
      .executeScript({ target: { tabId: tab.id }, files: ["match.js", "content.js"] })
      .catch(() => {});
  }
});

chrome.runtime.onStartup.addListener(connect);
chrome.alarms.create("reconnect", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(connect);
connect();
