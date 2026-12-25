"use strict";
// Runs docs/planner.js against a small stand-in for the page and the brain
// site, to pin what it shows when something goes wrong: a failure must stay on
// screen and never turn into an empty ranking or an endless "Loading".
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const DOCS = path.join(__dirname, "..", "..", "docs");
const read = (f) => fs.readFileSync(path.join(DOCS, f), "utf8");
const SCRIPTS = ["family.js", "planner-core.js", "planner.js"].map(f => new vm.Script(read(f), { filename: f }));

class El {
  constructor(tag) {
    this.tagName = tag; this.kids = []; this.attrs = {}; this.className = ""; this.on = {};
    this.classList = { add: (c) => { this.className += ` ${c}`; } };
  }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(type, fn) { this.on[type] = fn; }
  click() { this.on.click({ preventDefault() {} }); }
  focus(opts) { El.focused = this; El.focusOpts = opts; }
  appendChild(k) { this.kids.push(k); return k; }
  insertBefore(k) { this.kids.unshift(k); return k; }
  replaceChildren(...ks) { this.kids = ks; }
  get textContent() { return this.kids.map(k => k.textContent).join(""); }
  set textContent(v) { this.kids = [{ textContent: String(v) }]; }
  find(cls) { return this.kids.flatMap(k => (k instanceof El ? [...(k.className.split(" ").includes(cls) ? [k] : []), ...k.find(cls)] : [])); }
}

const title = (tmdb_id, name, providers, s = 0.7) => ({ tmdb_id, name, kind: "movie", providers, runtime_min: 100, year: 2020, seen: false, s });
const goodData = () => ({
  generated_at: new Date().toISOString(),
  titles: [title(1, "Alpha", ["Netflix"]), title(2, "Beta", ["Apple TV"]), title(3, "Gamma", ["Netflix"])],
});

// Loads the page; opts: {data, score, prices, stored, hash}.
async function openPage(opts) {
  const o = Object.assign({ data: goodData(), score: (t) => ({ score: t.s }), prices: JSON.parse(read("prices.json")) }, opts);
  const byId = { main: new El("main"), subtitle: new El("p"), controls: new El("div") };
  byId.subtitle.textContent = "Loading the brain's data…";
  const listeners = {};
  const store = new Map(Object.entries(o.stored || {}));
  const files = { "/tv-and-movies-site/data.json": o.data, "prices.json": o.prices };
  const ctx = {
    console: { warn() {}, error() {}, log() {} },
    location: { hash: o.hash || "", pathname: "/stream-planner/" },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
    document: {
      body: new El("body"), querySelector: () => null, addEventListener() {},
      createElement: (t) => new El(t), createTextNode: (t) => ({ textContent: t }), getElementById: (id) => byId[id],
    },
    fetch: async (url) => (url in files ? { ok: true, status: 200, json: async () => files[url] } : { ok: false, status: 404 }),
    history: { replaceState() {} },
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
    buildProfile: () => ({}),
    scoreCandidate: o.score,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const s of SCRIPTS) s.runInContext(ctx);
  const fire = (type, e) => Promise.all((listeners[type] || []).map(fn => fn(e || {})));
  await fire("DOMContentLoaded");
  return {
    store, fire,
    main: () => byId.main.textContent, subtitle: () => byId.subtitle.textContent,
    mine: () => byId.main.find("mine").map(c => c.find("planner-head")[0].kids[1].textContent),
    chips: () => byId.controls.find("fam-chip"), byId,
    failed: () => byId.main.find("planner-error").length === 1,
  };
}

const SERVICES = "family.myServices";
const netflix = JSON.stringify({ names: ["Netflix"], match: ["Netflix"] });

test("good data ranks, and follows a services change from another tab", async () => {
  const p = await openPage();
  assert.equal(p.failed(), false);
  assert.match(p.subtitle(), /your 3 unseen titles\. Brain data from /);
  assert.deepEqual(p.mine(), ["Apple TV"]);
  p.store.set(SERVICES, netflix);
  await p.fire("storage", { key: SERVICES });
  assert.deepEqual(p.mine(), ["Netflix"]);
});

test("clearing all of localStorage in another tab goes back to prices.json", async () => {
  const p = await openPage({ stored: { [SERVICES]: netflix } });
  assert.deepEqual(p.mine(), ["Netflix"]);
  p.store.clear();
  await p.fire("storage", { key: null });   // what browsers send for clear()
  assert.deepEqual(p.mine(), ["Apple TV"]);
});

test("a load error stays on screen when the services change", async () => {
  const p = await openPage({ data: { titles: [] } });
  assert.ok(p.failed());
  p.store.set(SERVICES, netflix);
  await p.fire("storage", { key: SERVICES });
  assert.ok(p.failed());
  assert.match(p.main(), /has no titles/);
  assert.equal(p.subtitle(), "Couldn't build the ranking.");
});

test("a scorer that throws is reported, not left as Loading", async () => {
  const p = await openPage({ score: () => { throw new Error("weights missing"); } });
  assert.ok(p.failed());
  assert.match(p.main(), /weights missing/);
  assert.equal(p.subtitle(), "Couldn't build the ranking.");
});

test("titles without a usable score are left out and counted in the open", async () => {
  const p = await openPage({ score: (t) => ({ score: t.name === "Gamma" ? NaN : t.s }) });
  assert.doesNotMatch(p.main(), /NaN/);
  assert.match(p.subtitle(), /your 2 unseen titles\. 1 more got no usable score and isn't counted\./);
  const none = await openPage({ score: () => ({}) });
  assert.ok(none.failed());
  assert.match(none.main(), /no usable score/);
});

test("data with no date says so", async () => {
  for (const generated_at of [undefined, "not a date"]) {
    const p = await openPage({ data: { ...goodData(), generated_at } });
    assert.equal(p.failed(), false);
    assert.match(p.subtitle(), /doesn't say when it was made/);
  }
});

test("prices.json without a date is broken, not \"as of undefined\"", async () => {
  const prices = JSON.parse(read("prices.json"));
  delete prices.as_of;
  const p = await openPage({ prices });
  assert.ok(p.failed());
  assert.match(p.main(), /as_of must be/);
});

test("a filter chip stays the same element when pressed, so it keeps keyboard focus", async () => {
  const p = await openPage();
  const before = p.chips();
  const pressed = () => p.chips().filter(c => c.attrs["aria-pressed"] === "true").map(c => c.textContent);
  assert.deepEqual(pressed(), ["Films and shows", "Ad-free price"]);
  before.find(c => c.textContent === "Shows").click();
  assert.deepEqual(pressed(), ["Shows", "Ad-free price"]);
  assert.doesNotMatch(p.main(), /Alpha/);   // the ranking followed: Alpha is a film
  before.find(c => c.textContent === "With-ads price").click();
  assert.deepEqual(pressed(), ["Shows", "With-ads price"]);
  p.chips().forEach((c, i) => assert.equal(c, before[i]));
});

test("clearing the highlighted title moves focus to the ranking", async () => {
  const p = await openPage({ hash: "#title=movie:1" });
  const panel = p.byId.main.find("planner-target")[0];
  El.focused = null;
  panel.kids.find(k => k.textContent === "Clear").click();
  assert.equal(p.byId.main.find("planner-target").length, 0);
  assert.equal(El.focused, p.byId.main);
  assert.equal(El.focusOpts.preventScroll, true);   // or the chips jump off screen
});
