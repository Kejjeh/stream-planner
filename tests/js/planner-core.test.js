"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const P = require("../../docs/planner-core.js");

const t = (name, kind, providers, runtime) => ({ name, kind, providers, runtime_min: runtime, tmdb_id: name.length, year: 2000 });
const PRICES = {
  version: 1,
  services: [
    { name: "Netflix", mine: false, ads: 8.99, ad_free: 19.99 },
    { name: "Apple TV", mine: true, ads: null, ad_free: 14.99 },
    { name: "Peacock", aliases: ["Peacock Premium+"], mine: false, ads: 12.99, ad_free: 19.99 },
    { name: "MUBI", mine: false, ads: null, ad_free: null },
  ],
};
const SCORED = [
  { title: t("A", "movie", ["Netflix"], 120), score: 0.8 },
  { title: t("B", "tv", ["Netflix", "Apple TV"], 50), score: 0.7 },
  { title: t("C", "movie", ["Apple TV"], 90), score: 0.5 },
  { title: t("D", "movie", ["Peacock Premium+"], 100), score: 0.6 },
  { title: t("E", "movie", [], 100), score: 0.9 },
];

test("the shipped prices.json is valid", () => {
  const prices = JSON.parse(fs.readFileSync(path.join(__dirname, "../../docs/prices.json"), "utf8"));
  assert.deepEqual(P.validatePrices(prices), []);
});

test("validatePrices catches the mistakes a hand edit makes", () => {
  assert.ok(P.validatePrices({ version: 1, services: [] }).length);
  assert.ok(P.validatePrices({ version: 2, services: PRICES.services }).length);
  const dup = { version: 1, services: [{ name: "X", mine: false }, { name: "Y", aliases: ["X"], mine: false }] };
  assert.match(P.validatePrices(dup).join(), /X is listed twice/);
  assert.match(P.validatePrices({ version: 1, services: [{ name: "X", mine: false, ad_free: "9.99" }] }).join(), /positive number or null/);
  assert.match(P.validatePrices({ version: 1, services: [{ name: "X", ad_free: 1 }] }).join(), /mine must be/);
});

test("rankServices sums the top-N scores per service, aliases included", () => {
  const rows = P.rankServices(SCORED, PRICES, { topN: 20 });
  assert.deepEqual(rows.map(r => r.name), ["Netflix", "Apple TV", "Peacock", "MUBI"]);
  const nf = rows[0];
  assert.equal(nf.rank, 1);
  assert.equal(nf.count, 2);
  assert.ok(Math.abs(nf.value - 1.5) < 1e-9);
  assert.equal(nf.strong, 2);
  assert.equal(nf.filmMinutes, 120);
  assert.equal(nf.shows, 1);
  assert.equal(nf.price, 19.99);
  assert.ok(Math.abs(nf.perDollar - 1.5 / 19.99) < 1e-12);
  assert.equal(rows[2].count, 1);                 // Peacock via its alias
  assert.equal(rows[3].value, 0);
  assert.equal(rows[3].perDollar, null);          // no price set
});

test("topN caps the value; kind filters the pool", () => {
  const rows = P.rankServices(SCORED, PRICES, { topN: 1 });
  assert.ok(Math.abs(rows.find(r => r.name === "Netflix").value - 0.8) < 1e-9);
  const films = P.rankServices(SCORED, PRICES, { kind: "movie" });
  assert.equal(films.find(r => r.name === "Netflix").count, 1);
  assert.equal(films.find(r => r.name === "Apple TV").count, 1);
});

test("a missing tier falls back to the one offered", () => {
  const rows = P.rankServices(SCORED, PRICES, { tier: "ads" });
  const apple = rows.find(r => r.name === "Apple TV");
  assert.equal(apple.price, 14.99);
  assert.equal(apple.priceTier, "ad_free");
  assert.equal(rows.find(r => r.name === "Netflix").price, 8.99);
});

test("suggest: keep yours near the top, add the best one you lack", () => {
  const s = P.suggest(P.rankServices(SCORED, PRICES));
  assert.equal(s.get("Netflix"), "add");
  assert.equal(s.get("Apple TV"), "keep");
  assert.equal(s.has("Peacock"), false);
});

test("suggest: drop a service you pay for worth under half the top", () => {
  const prices = { version: 1, services: PRICES.services.map(s => ({ ...s, mine: s.name === "MUBI" })) };
  const s = P.suggest(P.rankServices(SCORED, prices));
  assert.equal(s.get("MUBI"), "drop");
  assert.equal(s.get("Netflix"), "add");
  assert.equal(P.suggest([]).size, 0);
});

test("servicesFor and hoursLabel", () => {
  assert.deepEqual(P.servicesFor(SCORED[1].title, PRICES), ["Netflix", "Apple TV"]);
  assert.deepEqual(P.servicesFor(SCORED[3].title, PRICES), ["Peacock"]);
  assert.equal(P.hoursLabel({ filmMinutes: 210, shows: 2 }), "4 h of films + 2 shows");
  assert.equal(P.hoursLabel({ filmMinutes: 0, shows: 1 }), "1 show");
  assert.equal(P.hoursLabel({ filmMinutes: 0, shows: 0 }), "");
});
