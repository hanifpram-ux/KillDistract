const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const catalog = require("../shared/catalog.json");

// Extension scripts are plain scripts, not modules.
const source = readFileSync(join(__dirname, "../extension/match.js"), "utf8");
const { findBlock, findOnPage, hiddenSelectors } = new Function(`${source}; return { findBlock, findOnPage, hiddenSelectors };`)();

/** What the app would send with these features checked ("*" for everything). */
function active(id, features, extra) {
  const service = catalog.find((s) => s.id === id);
  return {
    exempt: [],
    ...service,
    everything: features === "*",
    features: service.features.map((f) => ({
      paths: [], hide: [], rest: false, ...f, blocked: features === "*" || features.includes(f.id),
    })),
    ...extra,
  };
}
const preset = (id, label) => catalog.find((s) => s.id === id).presets.find((p) => p.label === label).features;

function expect(rules, { blocked = [], open = [] }) {
  for (const url of blocked) assert.ok(findBlock(rules, url), `should block ${url}`);
  for (const url of open) assert.equal(findBlock(rules, url), null, `should open ${url}`);
}

test("catalog patterns compile and presets name real features", () => {
  for (const s of catalog) {
    for (const p of [...(s.exempt ?? []), ...s.features.flatMap((f) => f.paths ?? [])]) new RegExp(p);
    for (const p of s.presets ?? [])
      for (const id of p.features) assert.ok(s.features.some((f) => f.id === id), `${s.id}/${id}`);
  }
});

test("YouTube without Shorts", () => {
  const rules = [active("youtube", ["shorts"])];
  expect(rules, {
    blocked: ["https://www.youtube.com/shorts/abc", "https://m.youtube.com/shorts"],
    open: ["https://www.youtube.com/", "https://www.youtube.com/watch?v=1", "https://www.youtube.com/@shorts", "https://notyoutube.com/shorts/abc"],
  });
  assert.ok(hiddenSelectors(rules, "https://www.youtube.com/").length > 0);
  assert.equal(hiddenSelectors(rules, "https://example.com/").length, 0);
});

test("Instagram with only messages", () => {
  expect([active("instagram", preset("instagram", "Only messages"))], {
    blocked: ["https://www.instagram.com/", "https://www.instagram.com/reels/", "https://www.instagram.com/reel/x/", "https://www.instagram.com/someone/", "https://www.instagram.com/someone/reel/x/", "https://www.instagram.com/p/x/", "https://www.instagram.com/stories/a/1/", "https://www.instagram.com/explore/"],
    open: ["https://www.instagram.com/direct/inbox/", "https://www.instagram.com/direct/t/1/", "https://www.instagram.com/accounts/login/"],
  });
});

test("Instagram posts, and the videos in them", () => {
  const post = "https://www.instagram.com/p/DhlJW7KuGsL/";
  const open = ["https://www.instagram.com/", "https://www.instagram.com/someone/", "https://www.instagram.com/direct/t/1/"];
  expect([active("instagram", ["posts"])], {
    blocked: [post, "https://www.instagram.com/someone/p/x/"],
    open: [...open, "https://www.instagram.com/reel/x/"],
  });

  const videos = [active("instagram", ["videos"])];
  expect(videos, { blocked: ["https://www.instagram.com/reel/x/", "https://www.instagram.com/someone/reel/x/"], open: [...open, post] });
  const page = (video) => ({ querySelector: () => video });
  assert.equal(findOnPage(videos, post, page({}))?.feature.id, "videos");
  assert.equal(findOnPage(videos, post, page(null)), null);
  assert.equal(findOnPage(videos, "https://www.instagram.com/direct/t/1/", page({})), null);
  assert.equal(findOnPage([active("instagram", ["reels"])], post, page({})), null);
});

test("TikTok with only messages", () => {
  expect([active("tiktok", preset("tiktok", "Only messages"))], {
    blocked: ["https://www.tiktok.com/", "https://www.tiktok.com/foryou", "https://www.tiktok.com/@a/video/1", "https://www.tiktok.com/@a/live", "https://www.tiktok.com/id-ID/"],
    open: ["https://www.tiktok.com/messages?lang=en", "https://www.tiktok.com/login"],
  });
});

test("Facebook Reels only, and Messenger apart from Facebook", () => {
  expect([active("facebook", ["reels"])], {
    blocked: ["https://www.facebook.com/reel/1", "https://www.facebook.com/reels/"],
    open: ["https://www.facebook.com/", "https://www.facebook.com/groups/1", "https://www.facebook.com/reelpeople"],
  });
  expect([active("facebook", "*")], {
    blocked: ["https://www.facebook.com/", "https://www.facebook.com/someone"],
    open: ["https://www.facebook.com/messages/t/1", "https://www.facebook.com/login/"],
  });
  expect([active("messenger", "*")], {
    blocked: ["https://www.facebook.com/messages/t/1", "https://www.messenger.com/"],
    open: ["https://www.facebook.com/"],
  });
});

test("a block past its end no longer applies", () => {
  const rules = [active("reddit", "*", { until: 1000 })];
  assert.ok(findBlock(rules, "https://www.reddit.com/", 999));
  assert.equal(findBlock(rules, "https://www.reddit.com/", 1000), null);
  assert.equal(hiddenSelectors([active("youtube", "*", { until: 1000 })], "https://youtube.com/", 1000).length, 0);
});
