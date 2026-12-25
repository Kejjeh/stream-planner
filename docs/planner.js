/* planner.js: page glue for the stream planner. The decisions live in
 * planner-core.js; this file fetches, scores with the brain's own scorer
 * (loaded from the brain site, so it never drifts from it) and renders.
 * Every element is built with textContent (see h()).
 */
(function () {
  "use strict";

  const BRAIN = "/tv-and-movies-site/";
  const STALE_DAYS = 8;
  const state = { kind: "all", tier: "ad_free", open: new Set() };
  const BY_KEY = new Map();
  const CARD_TITLES = new Map(); // key -> data.json title, for the family card's summary
  let UNSCORED = 0; // unseen titles the scorer gave no usable number for
  let SCORED = [], PRICES = null, RAW_PRICES = null, LINKS = null, TARGET = null, DATA_AT = null;

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "onclick") el.addEventListener("click", v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      el.appendChild(typeof kid === "string" ? document.createTextNode(kid) : kid);
    }
    return el;
  }

  const pct = (s) => String(Math.round(s * 100));
  const money = (n) => (n === null ? "not set" : `$${n.toFixed(2)}/mo`);
  const keyOf = (t) => Family.titleKey(t.kind, t.tmdb_id);

  // A title opens the family card; Ctrl/Cmd/middle-click on a link still goes
  // to the brain (family-card.js leaves those clicks alone).
  function titleLink(t) {
    const key = keyOf(t);
    return h("a", { href: Family.titleUrl("brain", key) || "#", "data-fam-title": key }, t.name);
  }

  // "A, B and C" as card links, in place of a joined string of names.
  function titleList(xs) {
    return xs.flatMap((x, i) => [i ? ", " : null, titleLink(x.title)]);
  }

  // The card and its rater come from the family (family-card.js) and the brain
  // (family-rater.js and the outbox it writes through, same origin). Without
  // them the links still navigate, and the reason is in the console.
  function mountCard() {
    if (!window.FamilyCard) { console.warn("family-card.js didn't load: title links navigate instead of opening a card."); return; }
    let rater;
    if (!window.FamilyRater) console.warn("The brain's family-rater.js didn't load, so the card can't rate.");
    else rater = FamilyRater.standalone().catch((e) => { console.warn("The brain's rater didn't start, so the card can't rate:", e); throw e; });
    FamilyCard.mount(document, {
      rater, tmdbKey: window.TMDB_API_KEY || null, titles: CARD_TITLES,
      scoreOf: (t) => { const x = BY_KEY.get(keyOf(t)); return x ? x.score : null; },
    });
  }

  function fail(msg) {
    document.getElementById("main").replaceChildren(h("p", { class: "planner-error", role: "alert" }, msg));
    document.getElementById("subtitle").textContent = "Couldn't build the ranking.";
  }

  async function getJson(url) {
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
  }

  async function load() {
    Family.mountFamilyBar(document, "planner");
    mountCard();
    if (typeof buildProfile !== "function" || typeof scoreCandidate !== "function") {
      return fail("The brain's scorer didn't load, so there's nothing to rank. Check that the brain site is up.");
    }
    let data;
    try {
      [data, RAW_PRICES] = await Promise.all([getJson(BRAIN + "data.json"), getJson("prices.json")]);
    } catch (e) {
      return fail(`Couldn't load the data: ${e.message}.`);
    }
    const errs = PlannerCore.validatePrices(RAW_PRICES);
    if (errs.length) return fail("prices.json is broken: " + errs.join("; ") + ".");
    if (!Array.isArray(data.titles) || data.titles.length === 0) return fail("The brain's data.json has no titles.");
    const unseen = data.titles.filter(t => !t.seen);
    if (!unseen.some(t => (t.providers || []).length)) {
      return fail("No unseen title in the brain's data lists a streaming service, so the ranking would be empty. The brain's weekly provider refresh may have failed.");
    }
    const seen = data.titles.filter(t => t.seen);
    const profile = buildProfile(seen, data.status_affinity);
    const params = { weights: data.weights, role_weights: data.role_weights, status_multipliers: data.status_multipliers, narratives: data.narratives };
    // A score that isn't a number would turn a service's whole value into NaN.
    SCORED = unseen.map(t => ({ title: t, score: scoreCandidate(t, profile, [], params).score }))
      .filter(x => Number.isFinite(x.score));
    UNSCORED = unseen.length - SCORED.length;
    if (!SCORED.length) return fail("The brain's scorer gave no usable score for any unseen title, so there's nothing to rank.");
    for (const t of data.titles) BY_KEY.set(keyOf(t), { title: t, score: null });
    for (const x of SCORED) BY_KEY.set(keyOf(x.title), x);
    for (const t of data.titles) CARD_TITLES.set(keyOf(t), t);
    DATA_AT = data.generated_at ? new Date(data.generated_at) : null;
    LINKS = await Family.loadLinks();
    TARGET = Family.titleFromHash(location.hash);
    window.addEventListener("hashchange", () => { TARGET = Family.titleFromHash(location.hash); render(); });
    // The hub (or another tab) may change your services: follow it. A null key
    // means all of localStorage was cleared. Listen only from here on, once
    // there's a ranking: a change must never redraw over an error from fail().
    window.addEventListener("storage", (e) => {
      if (e.key === Family.SERVICES_KEY || e.key === null) { applyMine(); render(); }
    });
    applyMine();
    renderControls();
    render();
  }

  function applyMine() {
    PRICES = PlannerCore.withMine(RAW_PRICES, Family.getMyServices());
  }

  function subtitle() {
    let s = `Ranked by the brain's scores for your ${SCORED.length} unseen titles.`;
    if (UNSCORED) s += ` ${UNSCORED} more got no usable score and ${UNSCORED === 1 ? "isn't" : "aren't"} counted.`;
    if (DATA_AT && !isNaN(DATA_AT)) {
      const days = Math.floor((Date.now() - DATA_AT) / 864e5);
      s += ` Brain data from ${DATA_AT.toLocaleDateString()}.`;
      if (days > STALE_DAYS) s += ` That's ${days} days old, so recent ratings aren't counted.`;
    } else {
      s += " The brain's data doesn't say when it was made, so it may be old.";
    }
    s += ` Prices as of ${PRICES.as_of}.`;
    return s + (Family.getMyServices()
      ? " Your services come from the family setting."
      : " Your services come from prices.json until you set them on the family hub.");
  }

  // The brain's For you, filtered to one service (every name its providers use).
  function brainServiceUrl(name) {
    const svc = PRICES.services.find(s => s.name === name);
    const names = [name].concat((svc && svc.aliases) || []);
    return BRAIN + "index.html?" + names.map(n => "service=" + encodeURIComponent(n)).join("&");
  }

  const money2 = (n) => (n === null ? "price not set" : `$${n.toFixed(2)}`);

  function comboCard() {
    const c = PlannerCore.bestCombo(SCORED, PRICES, { kind: state.kind, tier: state.tier });
    if (!c) return null;
    return h("section", { class: "fam-card planner-extra" },
      h("h2", {}, `Best pair: ${c.names.join(" + ")}`),
      h("p", {}, `Together they stream ${c.picks.length} of your unseen picks (${c.strong} strong), worth `,
        h("span", { class: "fam-score" }, c.value.toFixed(1)),
        ` for ${c.price === null ? "a price not set yet" : money(c.price)}. Top of the list: `, titleList(c.picks.slice(0, 5)), "."),
      h("p", { class: "fam-dim planner-small" }, `Value here is the sum of the pair's top ${PlannerCore.CONSTS.TOP_N * PlannerCore.CONSTS.COMBO_SIZE} pick scores.`));
  }

  function rotationCard() {
    const plan = PlannerCore.rotationPlan(SCORED, PRICES, { kind: state.kind, tier: state.tier });
    if (!plan.months.length) return null;
    const C = PlannerCore.CONSTS;
    const n = new Set(plan.months.map(m => m.name)).size;
    const unpriced = [...new Set(plan.months.filter(m => m.price === null).map(m => m.name))];
    const cost = plan.cost === null ? `no total: ${unpriced.join(", ")} ha${unpriced.length === 1 ? "s" : "ve"} no price in prices.json`
      : `${money2(plan.cost)} in all, against ${money2(plan.keepAllCost)} to keep all ${n} for those months`;
    const details = h("details", { open: state.open.has("__rotation") },
      h("summary", {}, h("h2", { class: "planner-inline" }, `A ${plan.months.length}-month rotation`), h("span", { class: "fam-dim" }, ` \u00b7 ${cost}`)),
      h("ol", { class: "planner-rotation" }, plan.months.map(m => h("li", {},
        h("strong", {}, `Month ${m.month}: ${m.name}`), h("span", { class: "fam-dim" }, ` ${money(m.price)} \u00b7 `),
        titleList(m.picks)))),
      h("p", { class: "fam-dim planner-small" }, `One service a month, each month the one whose next ${C.ROTATE_PER_MONTH} picks you haven't planned yet are worth the most. A suggestion only.`));
    details.addEventListener("toggle", () => {
      if (details.open) state.open.add("__rotation"); else state.open.delete("__rotation");
    });
    return h("section", { class: "fam-card planner-extra" }, details);
  }

  // The chips are drawn once and only repainted: replacing the one just
  // pressed would drop keyboard focus to the top of the page.
  function chipGroup(label, key, options) {
    const chips = options.map(([value, text]) => h("button", {
      type: "button", class: "fam-chip",
      onclick: () => { state[key] = value; paint(); render(); },
    }, text));
    const paint = () => chips.forEach((chip, i) => chip.setAttribute("aria-pressed", String(state[key] === options[i][0])));
    paint();
    return h("div", { class: "planner-chips", role: "group", "aria-label": label }, chips);
  }

  function renderControls() {
    document.getElementById("controls").replaceChildren(
      chipGroup("Kind", "kind", [["all", "Films and shows"], ["movie", "Films"], ["tv", "Shows"]]),
      chipGroup("Price tier", "tier", [["ad_free", "Ad-free price"], ["ads", "With-ads price"]]),
    );
  }

  const SUGGEST_TEXT = { keep: "Keep", add: "Worth adding", drop: "Consider dropping" };

  function titleLine(x) {
    const key = keyOf(x.title);
    const li = h("li", { class: key === TARGET ? "target" : null },
      h("span", { class: "fam-score" }, pct(x.score)), " ",
      titleLink(x.title),
      h("span", { class: "fam-dim" }, ` ${x.title.year || ""} · ${x.title.kind === "tv" ? "show" : "film"}`));
    const row = Family.renderBadgeRow(document, Family.badgesFor(LINKS, key, ["planner", "brain"]));
    if (row) li.appendChild(row);
    return li;
  }

  function serviceCard(r, suggestion, unique) {
    const holdsTarget = !!TARGET && r.top.some(x => keyOf(x.title) === TARGET);
    const hours = PlannerCore.hoursLabel(r);
    const details = h("details", { open: state.open.has(r.name) || holdsTarget },
      h("summary", {}, `Top ${r.top.length} of ${r.count} picks`),
      h("ol", { class: "planner-titles" }, r.top.map(titleLine)));
    details.addEventListener("toggle", () => {
      if (details.open) state.open.add(r.name); else state.open.delete(r.name);
    });
    const priceNote = r.price !== null && r.priceTier !== state.tier ? " (only tier)" : "";
    return h("li", { class: "fam-card planner-service" + (r.mine ? " mine" : "") },
      h("div", { class: "planner-head" },
        h("span", { class: "planner-rank" }, `#${r.rank}`),
        h("h2", {}, r.name),
        r.mine ? h("span", { class: "planner-tag" }, "You pay for this") : null,
        suggestion ? h("span", { class: `planner-suggest ${suggestion}` }, SUGGEST_TEXT[suggestion]) : null),
      h("dl", { class: "planner-stats" },
        h("div", {}, h("dt", {}, "Value"), h("dd", { class: "fam-score" }, r.value.toFixed(1))),
        h("div", {}, h("dt", {}, "Strong picks"), h("dd", {}, String(r.strong))),
        h("div", {}, h("dt", {}, "Price"), h("dd", {}, money(r.price) + priceNote)),
        h("div", {}, h("dt", {}, "Value per $"), h("dd", {}, r.perDollar === null ? "–" : r.perDollar.toFixed(2))),
        hours ? h("div", {}, h("dt", {}, "Top picks"), h("dd", {}, hours)) : null,
        unique ? h("div", {},
          h("dt", {}, unique.kind === "lose" ? "Only here, of yours" : "New to you"),
          h("dd", {}, `${unique.picks.length} pick${unique.picks.length === 1 ? "" : "s"}`)) : null),
      unique && unique.picks.length ? h("p", { class: "fam-dim planner-small" },
        unique.kind === "lose" ? "Dropping it loses: " : "Adding it brings: ",
        titleList(unique.picks.slice(0, 5)),
        unique.picks.length > 5 ? ` and ${unique.picks.length - 5} more.` : ".") : null,
      r.count ? details : h("p", { class: "fam-dim" }, "Nothing unseen streams here."),
      r.count ? h("p", { class: "planner-small" }, h("a", { href: brainServiceUrl(r.name) }, `See all ${r.count} in the brain's For you \u2192`)) : null);
  }

  function targetPanel() {
    if (!TARGET) return null;
    const x = BY_KEY.get(TARGET);
    const clear = h("a", { href: location.pathname, onclick: (e) => {
      e.preventDefault(); history.replaceState(null, "", location.pathname); TARGET = null; render();
      document.getElementById("main").focus({ preventScroll: true });   // the link just pressed is gone
    } }, "Clear");
    if (!x) return h("p", { class: "fam-card target planner-target" }, "That title isn't in the brain's data. ", clear);
    const on = PlannerCore.servicesFor(x.title, PRICES);
    const where = on.length ? `Streams on ${on.join(", ")}.` : "Not on any service the planner tracks.";
    const note = x.title.seen ? " You've seen it." : x.score === null ? " The brain gave it no usable score." : ` Brain score ${pct(x.score)}.`;
    return h("div", { class: "fam-card target planner-target" },
      h("strong", {}, titleLink(x.title)), ` (${x.title.year || "?"}). ${where}${note} `, clear);
  }

  function render() {
    document.getElementById("subtitle").textContent = subtitle();
    const rows = PlannerCore.rankServices(SCORED, PRICES, { kind: state.kind, tier: state.tier });
    const sug = PlannerCore.suggest(rows);
    const uniq = PlannerCore.uniquePicks(rows, PRICES);
    const t = TARGET && BY_KEY.get(TARGET);
    const targetOn = t ? new Set(PlannerCore.servicesFor(t.title, PRICES)) : null;
    const list = h("ol", { class: "planner-services" }, rows.map(r => {
      const card = serviceCard(r, sug.get(r.name), uniq.get(r.name));
      if (targetOn && targetOn.has(r.name)) card.classList.add("target");
      return card;
    }));
    document.getElementById("main").replaceChildren(...[targetPanel(), comboCard(), rotationCard(), list].filter(Boolean));
  }

  // Anything load() didn't expect (the scorer throwing, say) ends on the page
  // too, not as an endless "Loading".
  window.addEventListener("DOMContentLoaded", () => load().catch((e) => {
    console.error(e);
    fail(`Building the ranking stopped with an error: ${e && e.message ? e.message : e}.`);
  }));
})();
