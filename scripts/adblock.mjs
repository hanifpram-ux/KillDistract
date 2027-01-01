// Turns AdGuard's published browser rules into the small files in extension/adblock.
//
//   npm pack @adguard/dnr-rulesets && tar xzf adguard-dnr-rulesets-*.tgz
//   node scripts/adblock.mjs package/dist/filters/chromium-mv3
import fs from "node:fs";
import path from "node:path";

const LISTS = {
  ads: [2],
  trackers: [3],
  popups: [19, 20, 21, 22],
  cookies: [18],
  social: [4],
  id: [120],
  zh: [224],
  ar: [112],
  espt: [9],
};
const source = process.argv[2];
const target = new URL("../extension/adblock/", import.meta.url).pathname;

/** `||example.com^` alone is just a domain, and thousands of those fit in one rule. */
const DOMAIN = /^\|\|([a-z0-9-]+(?:\.[a-z0-9-]+)+)\^$/;

function networkRules(rules) {
  const byShape = new Map();
  const kept = [];
  for (const { action, condition, priority } of rules) {
    // AdGuard's stand-in scripts are not shipped, so those requests are blocked instead.
    const simple = action.redirect?.extensionPath ? { type: "block" } : action;
    const { urlFilter, ...rest } = condition;
    const domain = DOMAIN.exec(urlFilter ?? "")?.[1];
    if (!domain || rest.requestDomains || rest.regexFilter) {
      kept.push({ action: simple, condition, priority });
      continue;
    }
    const shape = JSON.stringify([simple, rest, priority]);
    if (!byShape.has(shape)) byShape.set(shape, { action: simple, condition: { ...rest, requestDomains: [] }, priority });
    byShape.get(shape).condition.requestDomains.push(domain);
  }
  const all = [...byShape.values(), ...kept];
  for (const { condition } of all) condition.requestDomains &&= [...new Set(condition.requestDomains)].sort();
  return all.map((rule, index) => ({ id: index + 1, ...rule }));
}

/** Selectors only AdGuard's own engine understands. */
const EXTENDED = /:(contains|has-text|matches-|xpath|upward|nth-ancestor|remove|watch-attr|min-text-length|if|if-not|-abp-|others|properties)|\[-ext-/;

function hiding(text) {
  const generic = new Set();
  const specific = {};
  const except = {};
  const never = new Set();
  const removed = new Set();
  const noGeneric = new Set();
  const noHiding = new Set();
  const add = (map, domain, selector) => (map[domain] ??= new Set()).add(selector);

  for (const line of text.split(/\r?\n/)) {
    const off = /^@@\|\|([a-z0-9.-]+)\^?\$(.*)$/.exec(line);
    if (off) {
      const options = off[2].split(",");
      if (options.includes("elemhide") || options.includes("document")) noHiding.add(off[1]);
      if (options.includes("generichide")) noGeneric.add(off[1]);
      continue;
    }
    const rule = /^([^#$|/![\]]*)(#@#|##)(.+)$/.exec(line);
    if (!rule || EXTENDED.test(rule[3]) || rule[3].startsWith("^") || rule[3].startsWith("+js")) continue;
    const [, domains, kind, selector] = rule;
    const names = domains.split(",").filter(Boolean);
    if (kind === "#@#") {
      if (names.length === 0) removed.add(selector);
      for (const name of names) add(except, name, selector);
      continue;
    }
    const positive = names.filter((name) => !name.startsWith("~"));
    if (positive.length === 0) generic.add(selector);
    for (const name of positive) add(specific, name, selector);
    for (const name of names) if (name.startsWith("~")) add(except, name.slice(1), selector);
  }
  for (const selector of removed) generic.delete(selector);
  const plain = (map) => Object.fromEntries(Object.entries(map).map(([key, set]) => [key, [...set]]));
  return {
    generic: [...generic],
    specific: plain(specific),
    except: plain(except),
    noGeneric: [...noGeneric],
    noHiding: [...noHiding],
  };
}

function merge(parts) {
  const join = (key) => {
    const out = {};
    for (const part of parts) for (const [name, list] of Object.entries(part[key])) (out[name] ??= []).push(...list);
    return out;
  };
  const flat = (key) => [...new Set(parts.flatMap((part) => part[key]))];
  return {
    generic: flat("generic"),
    specific: join("specific"),
    except: join("except"),
    noGeneric: flat("noGeneric"),
    noHiding: flat("noHiding"),
  };
}

fs.mkdirSync(target, { recursive: true });
const dates = [];
for (const [name, ids] of Object.entries(LISTS)) {
  const files = ids.map((id) =>
    JSON.parse(fs.readFileSync(path.join(source, `declarative/ruleset_${id}/ruleset_${id}.json`), "utf8")),
  );
  const rules = networkRules(files.flatMap((file) => file.slice(1)));
  // The first entry only carries the original list.
  const texts = files.map((file) => file[0].metadata.filterContent ?? file[0].metadata.metadata?.filterContent ?? "");
  dates.push(...texts.map((text) => /TimeUpdated: (\S+)/.exec(text)?.[1]).filter(Boolean));
  const hide = merge(texts.map(hiding));
  fs.writeFileSync(path.join(target, `${name}.json`), JSON.stringify(rules));
  fs.writeFileSync(path.join(target, `${name}.hide.json`), JSON.stringify(hide));
  console.log(name, files.reduce((n, f) => n + f.length - 1, 0), "->", rules.length, "rules,",
    rules.filter((r) => r.condition.regexFilter).length, "regex,", hide.generic.length, "generic,", Object.keys(hide.specific).length, "sites");
}
console.log("lists dated up to", dates.sort().at(-1));
