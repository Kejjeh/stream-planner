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
  let SCORED = [], PRICES = null, LINKS = null, TARGET = null, DATA_AT = null;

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
    if (typeof buildProfile !== "function" || typeof scoreCandidate !== "function") {
      return fail("The brain's scorer didn't load, so there's nothing to rank. Check that the brain site is up.");
    }
    let data;
    try {
      [data, PRICES] = await Promise.all([getJson(BRAIN + "data.json"), getJson("prices.json")]);
    } catch (e) {
      return fail(`Couldn't load the data: ${e.message}.`);
    }
    const errs = PlannerCore.validatePrices(PRICES);
    if (errs.length) return fail("prices.json is broken: " + errs.join("; ") + ".");
    if (!Array.isArray(data.titles) || data.titles.length === 0) return fail("The brain's data.json has no titles.");
    const unseen = data.titles.filter(t => !t.seen);
    if (!unseen.some(t => (t.providers || []).length)) {
      return fail("No unseen title in the brain's data lists a streaming service, so the ranking would be empty. The brain's weekly provider refresh may have failed.");
    }
    const seen = data.titles.filter(t => t.seen);
    const profile = buildProfile(seen, data.status_affinity);
    const params = { weights: data.weights, role_weights: data.role_weights, status_multipliers: data.status_multipliers, narratives: data.narratives };
    SCORED = unseen.map(t => ({ title: t, score: scoreCandidate(t, profile, [], params).score }));
    for (const t of seen) BY_KEY.set(keyOf(t), { title: t, score: null });
    for (const x of SCORED) BY_KEY.set(keyOf(x.title), x);
    DATA_AT = data.generated_at ? new Date(data.generated_at) : null;
    LINKS = await Family.loadLinks();
    TARGET = Family.titleFromHash(location.hash);
    window.addEventListener("hashchange", () => { TARGET = Family.titleFromHash(location.hash); render(); });
    renderControls();
    render();
  }

  function subtitle() {
    let s = `Ranked by the brain's scores for your ${SCORED.length} unseen titles.`;
    if (DATA_AT && !isNaN(DATA_AT)) {
      const days = Math.floor((Date.now() - DATA_AT) / 864e5);
      s += ` Brain data from ${DATA_AT.toLocaleDateString()}.`;
      if (days > STALE_DAYS) s += ` That's ${days} days old, so recent ratings aren't counted.`;
    }
    return s + ` Prices as of ${PRICES.as_of}.`;
  }

  function chipGroup(label, key, options) {
    return h("div", { class: "planner-chips", role: "group", "aria-label": label },
      options.map(([value, text]) => h("button", {
        type: "button", class: "fam-chip", "aria-pressed": String(state[key] === value),
        onclick: () => { state[key] = value; renderControls(); render(); },
      }, text)));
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
      h("a", { href: Family.titleUrl("brain", key) || "#" }, x.title.name),
      h("span", { class: "fam-dim" }, ` ${x.title.year || ""} · ${x.title.kind === "tv" ? "show" : "film"}`));
    const row = Family.renderBadgeRow(document, Family.badgesFor(LINKS, key, ["planner", "brain"]));
    if (row) li.appendChild(row);
    return li;
  }

  function serviceCard(r, suggestion) {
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
        hours ? h("div", {}, h("dt", {}, "Top picks"), h("dd", {}, hours)) : null),
      r.count ? details : h("p", { class: "fam-dim" }, "Nothing unseen streams here."));
  }

  function targetPanel() {
    if (!TARGET) return null;
    const x = BY_KEY.get(TARGET);
    const clear = h("a", { href: location.pathname, onclick: (e) => {
      e.preventDefault(); history.replaceState(null, "", location.pathname); TARGET = null; render();
    } }, "Clear");
    if (!x) return h("p", { class: "fam-card target planner-target" }, "That title isn't in the brain's data. ", clear);
    const on = PlannerCore.servicesFor(x.title, PRICES);
    const where = on.length ? `Streams on ${on.join(", ")}.` : "Not on any service the planner tracks.";
    const note = x.score === null ? " You've seen it." : ` Brain score ${pct(x.score)}.`;
    return h("div", { class: "fam-card target planner-target" },
      h("strong", {}, x.title.name), ` (${x.title.year || "?"}). ${where}${note} `, clear);
  }

  function render() {
    document.getElementById("subtitle").textContent = subtitle();
    const rows = PlannerCore.rankServices(SCORED, PRICES, { kind: state.kind, tier: state.tier });
    const sug = PlannerCore.suggest(rows);
    const t = TARGET && BY_KEY.get(TARGET);
    const targetOn = t ? new Set(PlannerCore.servicesFor(t.title, PRICES)) : null;
    const list = h("ol", { class: "planner-services" }, rows.map(r => {
      const card = serviceCard(r, sug.get(r.name));
      if (targetOn && targetOn.has(r.name)) card.classList.add("target");
      return card;
    }));
    document.getElementById("main").replaceChildren(...[targetPanel(), list].filter(Boolean));
  }

  window.addEventListener("DOMContentLoaded", load);
})();
