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
    COMBO_SIZE: 2,      // "best combo" = the best set of this many services
    ROTATE_MONTHS: 6,   // the rotation plan's length
    ROTATE_PER_MONTH: 8, // titles you'd get through in a month of one service
  };

  function validatePrices(prices) {
    const errs = [];
    if (!prices || prices.version !== 1) errs.push("prices.json is not version 1");
    if (prices && !/^\d{4}-\d{2}-\d{2}$/.test(prices.as_of)) errs.push("as_of must be the prices' date, like 2026-12-01");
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
      const films = top.filter(x => x.title.kind === "movie");
      const timed = films.filter(x => x.title.runtime_min > 0);
      const filmMinutes = timed.reduce((m, x) => m + x.title.runtime_min, 0);
      const shows = top.filter(x => x.title.kind === "tv").length;
      const p = priceOf(s, o.tier);
      return {
        name: s.name, mine: !!s.mine, picks, top, count: picks.length, strong,
        value, filmMinutes, filmsNoRuntime: films.length - timed.length, shows,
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

  // "12 h of films + 3 shows" style summary of a row's top picks. Films whose
  // runtime isn't known are named, so the hours never pass as the whole list.
  function hoursLabel(row) {
    const parts = [];
    if (row.filmMinutes > 0) parts.push(row.filmMinutes < 30 ? "under 1 h of films" : `${Math.round(row.filmMinutes / 60)} h of films`);
    if (row.filmsNoRuntime > 0) parts.push(`${row.filmsNoRuntime} film${row.filmsNoRuntime === 1 ? "" : "s"} with no runtime`);
    if (row.shows > 0) parts.push(`${row.shows} show${row.shows === 1 ? "" : "s"}`);
    return parts.join(" + ");
  }

  // Applies the family-wide "my services" setting (Family.getMyServices():
  // {names, match}) to prices.json: a copy whose `mine` flags follow it. A
  // null setting leaves prices.json's own flags.
  function withMine(prices, setting) {
    if (!setting || !Array.isArray(setting.names)) return prices;
    return Object.assign({}, prices, {
      services: prices.services.map(s => Object.assign({}, s, { mine: setting.names.includes(s.name) })),
    });
  }

  function sumScores(list) {
    return list.reduce((sum, x) => sum + x.score, 0);
  }

  // Per service: the picks no other service of yours carries. For a service
  // you pay for, that's what you'd lose by dropping it; for one you don't,
  // what it would add. Map name -> {kind: "lose" | "add", picks, value}
  // (picks best first; value = sum of the top-N of them).
  function uniquePicks(rows, prices, opts) {
    const topN = (opts && opts.topN) || CONSTS.TOP_N;
    const mine = prices.services.filter(s => s.mine);
    const out = new Map();
    for (const r of rows) {
      const svc = prices.services.find(s => s.name === r.name);
      const others = mine.filter(s => s.name !== r.name);
      const picks = r.picks.filter(x => !others.some(o => onService(x.title, o)));
      out.set(r.name, { kind: svc && svc.mine ? "lose" : "add", picks, value: sumScores(picks.slice(0, topN)) });
    }
    return out;
  }

  function combinations(list, k) {
    if (k === 0) return [[]];
    const out = [];
    list.forEach((x, i) => { for (const rest of combinations(list.slice(i + 1), k - 1)) out.push([x].concat(rest)); });
    return out;
  }

  // The set of COMBO_SIZE services whose combined picks are worth the most:
  // value = sum of the top (topN x size) unseen picks streaming on any of
  // them. Returns {names, value, picks, strong, price} or null. Ties go to
  // the cheaper set.
  function bestCombo(scored, prices, opts) {
    const o = Object.assign({ topN: CONSTS.TOP_N, size: CONSTS.COMBO_SIZE, kind: "all", tier: "ad_free" }, opts || {});
    const pool = scored.filter(x => o.kind === "all" || x.title.kind === o.kind);
    if (prices.services.length < o.size) return null;
    let best = null;
    for (const set of combinations(prices.services, o.size)) {
      const picks = pool.filter(x => set.some(s => onService(x.title, s))).sort((a, b) => b.score - a.score);
      const value = sumScores(picks.slice(0, o.topN * o.size));
      const ps = set.map(s => priceOf(s, o.tier));
      const price = ps.every(Boolean) ? ps.reduce((m, p) => m + p.price, 0) : null;
      const better = !best || value > best.value + 1e-9 ||
        (Math.abs(value - best.value) <= 1e-9 && price !== null && (best.price === null || price < best.price));
      if (better) {
        best = { names: set.map(s => s.name), value, picks, strong: picks.filter(x => x.score >= CONSTS.STRONG).length, price };
      }
    }
    return best && best.value > 0 ? best : null;
  }

  // A month-by-month plan: one service a month, each month the one whose
  // not-yet-planned picks are worth the most (its top ROTATE_PER_MONTH).
  // Those picks then count as watched. Stops early when nothing is left.
  // Returns {months: [{month, name, picks, value, price}], cost, keepAllCost}
  // where keepAllCost pays every service in the plan for every month.
  function rotationPlan(scored, prices, opts) {
    const o = Object.assign({ months: CONSTS.ROTATE_MONTHS, perMonth: CONSTS.ROTATE_PER_MONTH, kind: "all", tier: "ad_free" }, opts || {});
    const used = new Set();
    const pool = scored.filter(x => o.kind === "all" || x.title.kind === o.kind);
    const months = [];
    for (let m = 1; m <= o.months; m++) {
      let best = null;
      for (const s of prices.services) {
        const picks = pool.filter(x => !used.has(x) && onService(x.title, s))
          .sort((a, b) => b.score - a.score).slice(0, o.perMonth);
        const value = sumScores(picks);
        if (value > 0 && (!best || value > best.value)) best = { name: s.name, picks, value, svc: s };
      }
      if (!best) break;
      for (const x of best.picks) used.add(x);
      const p = priceOf(best.svc, o.tier);
      months.push({ month: m, name: best.name, picks: best.picks, value: best.value, price: p ? p.price : null });
    }
    const priced = months.every(x => x.price !== null);
    const names = [...new Set(months.map(x => x.name))];
    const monthly = names.map(n => months.find(x => x.name === n).price);
    return {
      months,
      cost: priced ? months.reduce((c, x) => c + x.price, 0) : null,
      keepAllCost: priced ? monthly.reduce((c, p) => c + p, 0) * months.length : null,
    };
  }

  const API = {
    CONSTS, validatePrices, priceOf, onService, servicesFor, rankServices, suggest, hoursLabel,
    withMine, uniquePicks, bestCombo, rotationPlan,
  };
  global.PlannerCore = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
