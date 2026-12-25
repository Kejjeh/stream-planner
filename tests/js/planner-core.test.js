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

test("hours of top picks name the films with no runtime instead of dropping them", () => {
  const scored = [
    { title: t("A", "movie", ["Netflix"], 120), score: 0.9 },
    { title: t("BB", "movie", ["Netflix"], null), score: 0.8 },
    { title: t("CCC", "movie", ["Netflix"], 0), score: 0.7 },
    { title: t("DDDD", "tv", ["Netflix"], null), score: 0.6 },
    { title: t("EEEEE", "movie", ["Apple TV"], undefined), score: 0.5 },
  ];
  const rows = P.rankServices(scored, PRICES);
  const label = (name) => P.hoursLabel(rows.find(r => r.name === name));
  assert.equal(label("Netflix"), "2 h of films + 2 films with no runtime + 1 show");
  assert.equal(label("Apple TV"), "1 film with no runtime");
  assert.equal(label("MUBI"), "");
  assert.equal(P.hoursLabel({ filmMinutes: 20, filmsNoRuntime: 0, shows: 0 }), "under 1 h of films");
  // Only the top picks count, as for the hours.
  assert.equal(P.rankServices(scored, PRICES, { topN: 1 })[0].filmsNoRuntime, 0);
});

test("withMine applies the family setting, or leaves prices.json alone", () => {
  assert.equal(P.withMine(PRICES, null), PRICES);
  const p = P.withMine(PRICES, { names: ["Netflix", "Peacock"], match: [] });
  assert.deepEqual(p.services.filter(s => s.mine).map(s => s.name), ["Netflix", "Peacock"]);
  assert.equal(PRICES.services[1].mine, true);   // the original isn't touched
  assert.deepEqual(P.withMine(PRICES, { names: [], match: [] }).services.filter(s => s.mine), []);
});

test("uniquePicks: what you'd lose by dropping yours, what another would add", () => {
  const prices = P.withMine(PRICES, { names: ["Netflix", "Apple TV"], match: [] });
  const rows = P.rankServices(SCORED, prices);
  const u = P.uniquePicks(rows, prices);
  // Netflix (yours): A only there; B is also on Apple TV.
  assert.equal(u.get("Netflix").kind, "lose");
  assert.deepEqual(u.get("Netflix").picks.map(x => x.title.name), ["A"]);
  assert.deepEqual(u.get("Apple TV").picks.map(x => x.title.name), ["C"]);
  // Peacock (not yours) adds D.
  assert.equal(u.get("Peacock").kind, "add");
  assert.deepEqual(u.get("Peacock").picks.map(x => x.title.name), ["D"]);
  assert.ok(Math.abs(u.get("Peacock").value - 0.6) < 1e-9);
});

test("bestCombo: the pair with the most combined value, cheaper on ties", () => {
  const c = P.bestCombo(SCORED, PRICES);
  assert.deepEqual(c.names, ["Netflix", "Peacock"]);   // A .8 + B .7 + D .6
  assert.ok(Math.abs(c.value - 2.1) < 1e-9);
  assert.ok(Math.abs(c.price - 39.98) < 1e-9);
  assert.equal(c.strong, 2);
  const tie = { version: 1, services: [
    { name: "X", mine: false, ad_free: 10 }, { name: "Y", mine: false, ad_free: 5 }, { name: "Z", mine: false, ad_free: 1 },
  ] };
  const sc = [{ title: t("Q", "movie", ["X", "Y", "Z"], 90), score: 0.5 }];
  assert.deepEqual(P.bestCombo(sc, tie).names, ["Y", "Z"]);
  assert.equal(P.bestCombo([], PRICES), null);
});

test("rotationPlan: greedy months, picks used once, costs compared", () => {
  const plan = P.rotationPlan(SCORED, PRICES, { months: 6, perMonth: 1 });
  assert.deepEqual(plan.months.map(m => [m.name, m.picks[0].title.name]), [
    ["Netflix", "A"], ["Netflix", "B"], ["Peacock", "D"], ["Apple TV", "C"],
  ]);   // stops when nothing is left
  assert.ok(Math.abs(plan.cost - (19.99 * 2 + 19.99 + 14.99)) < 1e-9);
  assert.ok(Math.abs(plan.keepAllCost - (19.99 + 19.99 + 14.99) * 4) < 1e-9);
  const films = P.rotationPlan(SCORED, PRICES, { months: 1, perMonth: 8, kind: "tv" });
  assert.deepEqual(films.months.map(m => m.name), ["Netflix"]);
  const unpriced = P.rotationPlan([{ title: t("M", "movie", ["MUBI"], 90), score: 0.5 }], PRICES);
  assert.equal(unpriced.cost, null);
});
