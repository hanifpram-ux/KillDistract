// Shared by the content script and the blocked page.

function findBlock(active, address, now = Date.now()) {
  const url = new URL(address);
  const path = url.pathname + url.search;
  const test = (pattern) => new RegExp(pattern).test(path);

  for (const service of active) {
    // Covers the moment the app is gone and nothing can announce the end.
    if (service.until && now >= service.until) continue;
    const ours = service.matches.some(
      ({ host, path: pattern }) =>
        (url.hostname === host || url.hostname.endsWith(`.${host}`)) && (!pattern || test(pattern)),
    );
    if (!ours || service.exempt.some(test)) continue;
    if (service.everything) return { service, feature: null };

    const feature =
      service.features.find((f) => f.paths.some(test)) ?? service.features.find((f) => f.rest);
    if (feature?.blocked) return { service, feature };
  }
  return null;
}

/** Selectors to hide on a page that stays open. */
function hiddenSelectors(active, address, now = Date.now()) {
  const { hostname } = new URL(address);
  return active
    .filter((s) => !(s.until && now >= s.until))
    .filter((s) => s.matches.some((m) => hostname === m.host || hostname.endsWith(`.${m.host}`)))
    .flatMap((s) => s.features.filter((f) => f.blocked).flatMap((f) => f.hide));
}
