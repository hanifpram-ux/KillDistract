const HOST = "com.killdistract.host";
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
}

// The blocked page reports each visit it stopped, for Insights.
chrome.runtime.onMessage.addListener((report) => port?.postMessage({ blocked: report.blocked }));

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
