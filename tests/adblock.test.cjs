const assert = require("node:assert/strict");
const { readFileSync, existsSync } = require("node:fs");
const { join } = require("node:path");
const test = require("node:test");

const extension = join(__dirname, "..", "extension");
const read = (name) => readFileSync(join(extension, name), "utf8");
const { adSelectors, isAllowed, allowing } = new Function(`${read("adblock.js")}; return { adSelectors, isAllowed, allowing };`)();

const list = (parts) => ({ generic: [], specific: {}, except: {}, noGeneric: [], noHiding: [], ...parts });

test("a host gets general rules, its own, its parents' and name.* ones", () => {
  const lists = [list({ generic: [".ad"], specific: { "example.com": [".a"], "shop.*": [".b"], "other.com": [".c"] } })];
  assert.deepEqual(adSelectors(lists, "news.example.com"), [".a", ".ad"]);
  assert.deepEqual(adSelectors(lists, "www.shop.co.id"), [".b", ".ad"]);
});

test("exceptions win, whichever list they come from", () => {
  const lists = [
    list({ generic: [".ad", ".promo"], specific: { "example.com": [".a"] } }),
    list({ except: { "example.com": [".ad"] }, noGeneric: ["plain.com"], noHiding: ["bare.com"] }),
  ];
  assert.deepEqual(adSelectors(lists, "example.com"), [".a", ".promo"]);
  assert.deepEqual(adSelectors(lists, "plain.com"), []);
  assert.deepEqual(adSelectors(lists, "bare.com"), []);
});

test("an allowed site covers its subdomains only", () => {
  assert.ok(isAllowed(["example.com"], "www.example.com"));
  assert.ok(!isAllowed(["example.com"], "notexample.com"));
});

test("every list in the manifest has both files, within Chrome's guaranteed quota", () => {
  const { rule_resources } = JSON.parse(read("manifest.json")).declarative_net_request;
  let total = 0;
  for (const { id, path } of rule_resources) {
    const rules = JSON.parse(read(path));
    total += rules.length;
    assert.ok(existsSync(join(extension, `adblock/${id}.hide.json`)), id);
    assert.ok(rules.every(({ action }) => !action.redirect?.extensionPath), id);
  }
  assert.ok(total > 1000);
  const main = ["ads", "trackers", "popups", "cookies", "social"].map((id) => JSON.parse(read(`adblock/${id}.json`)).length);
  assert.ok(main.reduce((a, b) => a + b) <= 30_000);
});

test("one site is left alone and blocked again, as in the app", () => {
  const both = allowing(allowing([], "news.example.com", true), "example.com", true);
  assert.deepEqual(both, ["news.example.com", "example.com"]);
  assert.deepEqual(allowing(both, "news.example.com", false), []);
});

test("the extension has the app's version, which it compares to reload itself", () => {
  const app = readFileSync(join(__dirname, "../src-tauri/Cargo.toml"), "utf8");
  assert.equal(JSON.parse(read("manifest.json")).version, app.match(/^version = "(.+)"$/m)[1]);
});
