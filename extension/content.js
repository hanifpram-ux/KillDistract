(() => {
  const style = document.createElement("style");
  let active = [];
  let checked = "";
  let adsHidden = false;

  function check() {
    checked = location.href;
    if (findBlock(active, location.href)) {
      // Stop media at once; leaving the page takes a moment.
      document.documentElement?.remove();
      location.replace(`${chrome.runtime.getURL("blocked.html")}?${encodeURIComponent(location.href)}`);
      return;
    }
    const css = hiddenSelectors(active, location.href)
      // One rule each, so a selector a browser does not know cannot void the rest.
      .map((selector) => `${selector} { display: none !important; }`)
      .join("\n");
    if (style.textContent !== css) style.textContent = css;
    if (!style.isConnected) document.documentElement?.append(style);
  }

  function apply(state) {
    active = state?.active ?? [];
    check();
    if (!adsHidden && state?.adblock.lists.length !== 0) {
      adsHidden = true;
      chrome.runtime.sendMessage({ hideAdsOn: location.hostname }).catch(() => {});
    }
  }

  chrome.storage.local.get("state").then(({ state }) => apply(state));
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.state) apply(changes.state.newValue);
  });

  // These sites change address without loading a page.
  const onMove = () => location.href !== checked && check();
  window.navigation?.addEventListener("currententrychange", onMove);
  addEventListener("popstate", onMove);
  setInterval(() => {
    if (chrome.runtime?.id) check();
  }, 1000);
})();
