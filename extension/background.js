importScripts("adblock.js");

const HOST = "com.antdist.host";
const AD_LISTS = chrome.runtime.getManifest().declarative_net_request.rule_resources.map(({ id }) => id);
const ALLOW_RULE = 1;
let port = null;
let applying = Promise.resolve();

function connect() {
  if (port) return;
  port = chrome.runtime.connectNative(HOST);
  port.onMessage.addListener((state) => {
    // In order, so an older state can never finish last.
    applying = applying.then(() => apply(state)).catch(console.error);
  });
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    port = null;
  });
}

async function apply(state) {
  await chrome.storage.local.set({ state });
  const { notifications } = chrome.contentSettings;
  await notifications.clear({});
  for (const host of state.mutedHosts) {
    const primaryPattern = host === "*" ? "<all_urls>" : `*://*.${host}/*`;
    await notifications.set({ primaryPattern, setting: "block" });
  }
  await applyAdblock(state.adblock);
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

const hideFiles = new Map();
function hideFile(id) {
  if (!hideFiles.has(id)) {
    hideFiles.set(id, fetch(chrome.runtime.getURL(`adblock/${id}.hide.json`)).then((file) => file.json()));
  }
  return hideFiles.get(id);
}

/** Hides what blocked ads leave behind, with a style the page cannot override. */
async function hideAds(host, { tab, frameId }) {
  const { state } = await chrome.storage.local.get("state");
  const { lists, allowed } = state.adblock;
  if (isAllowed(allowed, host)) return;
  const files = await Promise.all(lists.map(hideFile));
  const css = adSelectors(files, host)
    // One rule each, so a selector this browser does not know cannot void the rest.
    .map((selector) => `${selector}{display:none!important}`)
    .join("\n");
  if (css) await chrome.scripting.insertCSS({ target: { tabId: tab.id, frameIds: [frameId] }, css, origin: "USER" });
}

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.hideAdsOn) {
    // The page may be gone by the time the lists are read.
    hideAds(message.hideAdsOn, sender).catch(() => {});
  } else {
    // The blocked page reports each visit it stopped, for Insights.
    port?.postMessage({ blocked: message.blocked });
  }
});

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
