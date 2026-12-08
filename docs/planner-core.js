/* planner-core.js: which streaming service is worth paying for (pure).
 *
 * Input: the brain's unseen titles, each already scored by the brain's own
 * scorer ({title, score}), and the hand-kept prices.json. Output: services
 * ranked by the value of the picks they stream, with the titles behind each
 * number. No DOM, no fetch: tests/js/planner-core.test.js drives it directly.
 *
 * The numbers here (TOP_N, STRONG, the suggestion cut-offs) are the owner's
 * call: change them only on the owner's say-so (an owner-decision issue).
 *
 * Exposed as the global `PlannerCore` and as a CommonJS export.
 */
(function (global) {
  "use strict";

  const CONSTS = {
    TOP_N: 20,          // a service's value = sum of its top-N pick scores
    STRONG: 0.65,       // a "strong pick" scores at least this (65 on the brain's scale)
    KEEP_RANK: 3,       // a service you pay for that ranks this high or better: keep
    DROP_SHARE: 0.5,    // a service you pay for worth under half the top service: consider dropping
  };

  function validatePrices(prices) {
    const errs = [];
    if (!prices || prices.version !== 1) errs.push("prices.json is not version 1");
    const services = prices && prices.services;
    if (!Array.isArray(services) || services.length === 0) errs.push("prices.json lists no services");
    const names = new Set();
    for (const s of services || []) {
      if (!s || typeof s.name !== "string" || !s.name) { errs.push("a service has no name"); continue; }
      for (const n of [s.name].concat(s.aliases || [])) {
        if (names.has(n)) errs.push(`${n} is listed twice`);
        names.add(n);
      }
      for (const tier of ["ads", "ad_free"]) {
        const v = s[tier];
        if (v !== null && v !== undefined && !(typeof v === "number" && v > 0)) errs.push(`${s.name}: ${tier} price must be a positive number or null`);
      }
      if (typeof s.mine !== "boolean") errs.push(`${s.name}: mine must be true or false`);
    }
    return errs;
  }

  // The price for a tier, falling back to the other tier when one isn't
  // offered (Apple TV has no ad tier). Returns {price, tier} or null.
  function priceOf(service, tier) {
    const other = tier === "ads" ? "ad_free" : "ads";
    if (typeof service[tier] === "number") return { price: service[tier], tier };
    if (typeof service[other] === "number") return { price: service[other], tier: other };
    return null;
  }

  function onService(title, service) {
    const have = title.providers || [];
    const names = [service.name].concat(service.aliases || []);
    return names.some(n => have.includes(n));
  }

  // Services (by name, prices.json order) that stream this title.
  function servicesFor(title, prices) {
    return prices.services.filter(s => onService(title, s)).map(s => s.name);
  }

  // scored: [{title, score}] for unseen titles. opts: {topN, kind, tier}.
  function rankServices(scored, prices, opts) {
    const o = Object.assign({ topN: CONSTS.TOP_N, kind: "all", tier: "ad_free" }, opts || {});
    const pool = scored.filter(x => o.kind === "all" || x.title.kind === o.kind);
    const rows = prices.services.map(s => {
      const picks = pool.filter(x => onService(x.title, s))
        .sort((a, b) => b.score - a.score || a.title.name.localeCompare(b.title.name));
      const top = picks.slice(0, o.topN);
      const value = top.reduce((sum, x) => sum + x.score, 0);
      const strong = picks.filter(x => x.score >= CONSTS.STRONG).length;
      const filmMinutes = top.filter(x => x.title.kind === "movie")
        .reduce((m, x) => m + (x.title.runtime_min || 0), 0);
      const shows = top.filter(x => x.title.kind === "tv").length;
      const p = priceOf(s, o.tier);
      return {
        name: s.name, mine: !!s.mine, picks, top, count: picks.length, strong,
        value, filmMinutes, shows,
        price: p ? p.price : null, priceTier: p ? p.tier : null,
        perDollar: p && value > 0 ? value / p.price : null,
      };
    });
    rows.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
    rows.forEach((r, i) => { r.rank = i + 1; });
    return rows;
  }

  // A suggestion per ranked service: "keep", "add", "drop" or null. It is a
  // suggestion only; paying for anything is the owner's decision.
  function suggest(rows) {
    const out = new Map();
    if (rows.length === 0 || rows[0].value <= 0) return out;
    const top = rows[0].value;
    const bestMine = Math.max(0, ...rows.filter(r => r.mine).map(r => r.value));
    const add = rows.find(r => !r.mine && r.value > bestMine);
    for (const r of rows) {
      if (r.mine) {
        if (r.rank <= CONSTS.KEEP_RANK) out.set(r.name, "keep");
        else if (r.value < CONSTS.DROP_SHARE * top) out.set(r.name, "drop");
        else out.set(r.name, "keep");
      } else if (add && r.name === add.name) {
        out.set(r.name, "add");
      }
    }
    return out;
  }

  // "about 12 h of films" style summary of a row's top picks.
  function hoursLabel(row) {
    const parts = [];
    if (row.filmMinutes > 0) parts.push(`${Math.round(row.filmMinutes / 60)} h of films`);
    if (row.shows > 0) parts.push(`${row.shows} show${row.shows === 1 ? "" : "s"}`);
    return parts.join(" + ");
  }

  const API = { CONSTS, validatePrices, priceOf, onService, servicesFor, rankServices, suggest, hoursLabel };
  global.PlannerCore = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
