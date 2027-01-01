// The panel under the toolbar icon: ad blocking for the page in front.

const $ = (id) => document.getElementById(id);
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);

async function show() {
  const { state, hidden = {} } = await chrome.storage.local.get(["state", "hidden"]);
  // Not in touch with the app yet; the page says so.
  if (!state) return;
  const { page, language, adblock } = state;
  document.documentElement.lang = language;
  document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  $("madeBy").textContent = fill(page.madeBy, { name: "Hanif Pramono" });
  $("openApp").hidden = false;
  $("openApp").textContent = page.panelApp;
  $("openApp").onclick = () => send({ openApp: true }).then(() => close());

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const isPage = /^https?:/.test(tab?.url ?? "");
  const site = isPage ? siteOf(new URL(tab.url).hostname) : "AntDist";
  const on = adblock.lists.length > 0;
  const blocking = isPage && on && !isAllowed(adblock.allowed, site);
  const ownHidden = hidden[site]?.length ?? 0;
  // Each change shows after the page loads again.
  const change = (message) => send(message).then(() => chrome.tabs.reload(tab.id)).then(show);

  $("site").textContent = site;
  $("note").hidden = isPage && on;
  $("note").textContent = on ? page.panelNotHere : page.panelOff;
  $("turnOn").hidden = on;
  $("turnOn").textContent = page.panelTurnOn;
  $("turnOn").onclick = () => send({ turnAdsOn: true }).then(() => isPage && chrome.tabs.reload(tab.id)).then(show);

  // Firefox does not count.
  const count = blocking && chrome.declarativeNetRequest.setExtensionActionOptions
    ? await chrome.action.getBadgeText({ tabId: tab.id })
    : null;
  $("count").hidden = count === null;
  $("count").firstElementChild.textContent = count || "0";
  $("count").lastElementChild.textContent = page.panelCount;

  $("switch").hidden = !isPage || !on;
  $("switch").firstElementChild.textContent = page.panelSwitch;
  $("switch").lastElementChild.checked = blocking;
  $("switch").lastElementChild.onchange = ({ target }) => change({ adsOnSite: { site, on: target.checked } });

  $("pick").hidden = !blocking;
  $("pick").textContent = page.panelPick;
  $("pick").onclick = () =>
    chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["picker.js"] }).then(() => close());

  $("restore").hidden = !blocking || ownHidden === 0;
  $("restore").textContent = fill(page.panelRestore, { n: ownHidden });
  $("restore").onclick = () => change({ restore: site });
}

const send = (message) => chrome.runtime.sendMessage(message);
show();
