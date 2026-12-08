# stream-planner: plan

Status: **v1 built (2026-12-08).** The open questions below were answered
with defaults the owner can override; see [DECISIONS.md](DECISIONS.md).

## Goal

Answer one question each month: **which streaming service is worth paying for
right now, given what I'd actually want to watch?** Rank the services by the
value of your unwatched, high-scoring titles each one streams. Say which to
keep, which to add, and when you'll have run through one so you can cancel.

## What it reads (facts from the brain repo, 2026-12-07)

- The brain already fetches US streaming services per candidate title from
  TMDb's watch/providers data. Its `enrich_extras.py` stores them in brain.db
  `title_extras.providers`, refreshes them weekly, and ships them in `data.json`.
- `provider_history` records when a title first appeared on each service, so
  "new on X" and "leaving soon" are partly possible.
- The owner's current services are `MY_SERVICES` in the brain's
  `web/quick-filters.js`, today `["Apple TV"]`.
- Scores come from the brain's scorer (`web/scorer.js` plus `data.json`
  weights). See open question 1 for how this site gets them.

## What gets built

1. **Ranking core (pure, tested first):** for each service, the unwatched titles it
   streams, scored. The service's value is the sum or top-N of those scores
   (open question 2), shown next to its monthly price.
2. **Run-through estimate:** hours of your top picks on a service (runtimes are
   in `title_extras`), divided by your viewing pace (from Trakt `watch_log`), gives
   "about 5 weeks of watching".
3. **Page:** services ranked, the top titles behind each, a keep/add/cancel
   suggestion, and family badges (`screen-family`).
4. **Prices table:** monthly prices per service, kept by hand in a small
   YAML or JSON file. No price API.
5. **Nightly or weekly job:** rebuilds the ranking from the brain's published
   data. It fails loud when provider data is missing or older than a set age,
   rather than ranking on stale data.

## Upstream facts to verify first (`sop-verify-upstream`)

- TMDb watch/providers comes from JustWatch. TMDb's terms ask for JustWatch
  attribution wherever provider data is shown. Confirm the wording and add it.
- How complete and how fresh the provider data is for your top 100 picks:
  measure coverage before designing on it.
- Whether "leaving soon" is knowable at all from what TMDb gives. It may not be.

## Constraints

- No billed APIs. TMDb is free; prices are typed by hand.
- Static site on GitHub Pages; same origin as the brain site.
- Recommending what to pay for is a money decision: the site shows the
  numbers and a suggestion, and the owner decides.

## Open questions (for the grilling)

1. How does this site get scores: read the brain's `data.json` and run a copied
   `scorer.js`, or have the brain export a small `top-picks.json` nightly?
2. What counts as a service's value: the sum of the top 20 scores, the count
   above a threshold, or score × hours?
3. Which services are in scope (US only?), and do ad-tier and premium tiers
   count separately?
4. Are films and shows weighted the same?
5. Does a "cancel" suggestion need a minimum gap so the planner doesn't churn
   month to month?

## Done looks like

- A page that ranks the services with real data, showing the titles behind
  each number.
- Tests cover the ranking core.
- The planner's per-title export feeds `screen-family`'s `links.json`.

## Before building

- Read `tv-and-movies-brain`'s `CLAUDE.md`, especially `enrich_extras.py`,
  `title_extras` and the generated-files rule.
- Read `screen-family/PLAN.md` for the shared key and badges.
