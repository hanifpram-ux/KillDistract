// Ad blocking: which filter lists are on, and what to hide on a page.

/** Every name a filter may use for a host: itself, its parents, and `name.*` for any ending. */
function namesOf(host) {
  const labels = host.split(".");
  const names = labels.map((_, i) => labels.slice(i).join("."));
  for (const ending of [1, 2]) {
    const stem = labels.slice(0, -ending);
    stem.forEach((_, i) => names.push(`${stem.slice(i).join(".")}.*`));
  }
  return names;
}

/** The selectors to hide on a host, from the `.hide.json` files of the lists that are on. */
function adSelectors(lists, host) {
  const names = namesOf(host);
  const collect = (key) => lists.flatMap((list) => names.flatMap((name) => (Object.hasOwn(list[key], name) ? list[key][name] : [])));
  const listed = (key) => lists.some((list) => names.some((name) => list[key].includes(name)));
  if (listed("noHiding")) return [];
  const except = new Set(collect("except"));
  const generic = listed("noGeneric") ? [] : lists.flatMap((list) => list.generic);
  return [...new Set([...collect("specific"), ...generic])].filter((selector) => !except.has(selector));
}

const isAllowed = (allowed, host) => allowed.some((site) => host === site || host.endsWith(`.${site}`));

const siteOf = (host) => host.replace(/^www\./, "");

/** The sites left alone, after changing that for one. */
function allowing(allowed, site, allow) {
  // Turning it back on also needs the parents gone, which would still cover it.
  const others = allowed.filter((other) => !isAllowed([other], site));
  return allow ? [...others, site] : others;
}
