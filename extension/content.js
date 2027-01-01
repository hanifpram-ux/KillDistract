(() => {
  const style = document.createElement("style");
  let active = [];
  let checked = "";
  let hidden = [];
  let adsHidden = false;

  function check() {
    checked = location.href;
    const found = findBlock(active, location.href) ? "" : findOnPage(active, location.href, document);
    if (found !== null) {
      // Stop media at once; leaving the page takes a moment.
      for (const media of document.querySelectorAll("video, audio")) media.pause();
      document.documentElement?.remove();
      // The blocked page cannot look at the page itself, so it is told what was found.
      const part = found && `#${found.service.id}/${found.feature.id}`;
      location.replace(`${chrome.runtime.getURL("blocked.html")}?${encodeURIComponent(location.href)}${part}`);
      return;
    }
    hidden = hiddenSelectors(active, location.href);
    const css = hidden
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

  // A video can turn up later, and one inside something hidden would still be heard.
  for (const event of ["loadstart", "play"]) {
    document.addEventListener(event, ({ target }) => {
      if (!chrome.runtime?.id || !(target instanceof HTMLMediaElement)) return;
      check();
      if (hidden.some((selector) => target.closest(selector))) target.pause();
    }, true);
  }

  // These sites change address without loading a page.
  const onMove = () => location.href !== checked && check();
  window.navigation?.addEventListener("currententrychange", onMove);
  addEventListener("popstate", onMove);
  setInterval(() => {
    if (chrome.runtime?.id) check();
  }, 1000);
})();
