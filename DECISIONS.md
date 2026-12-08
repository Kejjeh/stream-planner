# Decisions for v1

The owner chose to build now with default answers to PLAN.md's open
questions (2026-12-08), each one to be overridden in review if wrong.
The numbers are in `CONSTS` at the top of `docs/planner-core.js`; changing
them is the owner's call (an `owner-decision` issue).

| # | Open question | v1 answer |
|---|---|---|
| 1 | How does this site get scores? | The page loads the brain site's own `rating-map.js`, `taste-profile.js` and `scorer.js` and its `data.json` (same origin). No copy, no new export, and it can never drift from the brain's ranking. |
| 2 | A service's value | The sum of its top 20 unseen pick scores (`TOP_N`). Also shown: strong picks (score ≥ 65), value per dollar and hours of top picks. |
| 3 | Which services; tiers | US. Twelve-plus services in `docs/prices.json`, hand-kept. Both ad and ad-free prices are kept, with a toggle (ad-free by default); a missing tier falls back to the one offered. |
| 4 | Films vs shows | Weighted the same, with a Films / Shows filter. |
| 5 | Churn guard on "cancel" | Not in v1: there is no month-to-month history yet. Suggestions: **Keep** a service you pay for that ranks top 3 or is worth at least half the top one; **Consider dropping** one worth under half; **Worth adding** for the best service you don't have, when it beats all of yours. |

## Also decided

- **Run-through estimate:** v1 shows hours of films plus the number of shows in
  each service's top picks. Pace from Trakt isn't in the brain's published
  data, so "weeks of watching" waits until it is.
- **Freshness:** the page fails loud when the brain's data has no titles or no
  streaming providers, and says when the data is more than 8 days old.
- **Prices:** recorded list prices from 2026-12-01 (source in `prices.json`).
  `null` means not set: the service is still ranked but gets no value per dollar.
  `mine` mirrors the brain's `MY_SERVICES` (Apple TV).
- **Attribution:** the footer credits JustWatch via TMDb for availability.
- **Family:** family bar, `#title=movie:550` opens the page with that title's
  services highlighted, and each pick carries Elsewhere badges. The planner's
  badge in the family index ("On Netflix") is built by screen-family from
  `prices.json` and the brain's providers.
