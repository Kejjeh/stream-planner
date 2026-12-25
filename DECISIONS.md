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
  each service's top picks. A film whose runtime isn't in the data is counted
  separately ("2 films with no runtime"), never as zero hours. Pace from Trakt
  isn't in the brain's published data, so "weeks of watching" waits until it is.
- **Freshness:** the page fails loud when the brain's data has no titles or no
  streaming providers, and says when the data is more than 8 days old.
- **Prices:** recorded list prices; the date and sources are in `prices.json`.
  A `null` tier isn't offered or isn't set; with neither tier set, the service is
  still ranked but gets no value per dollar. Prime Video is priced on its own,
  without Prime.
  `mine` mirrors the brain's `MY_SERVICES` (Apple TV).
- **Attribution:** the footer credits JustWatch via TMDb for availability.
- **Family:** family bar, `#title=movie:550` opens the page with that title's
  services highlighted, and each pick carries Elsewhere badges. The planner's
  badge in the family index ("On Netflix") is built by screen-family from
  `prices.json` and the brain's providers.

## v2 (2026-12-08): decisions and the family

Built from the ranked feature list (top 13) without a grilling; the numbers
are in `CONSTS` and are the owner's call (owner-decision issue).

- **Your services** follow the family setting (`Family.getMyServices()`, set
  on the hub) when it's set; otherwise prices.json's `mine` flags. The page
  follows a change made in another tab.
- **What you'd lose / what it adds:** each card counts the picks that none of
  your other services carry: "Only here, of yours" on a service you pay for,
  "New to you" on one you don't, with the top five named.
- **Best pair** (`COMBO_SIZE` 2): the two services whose combined top 40
  picks (TOP_N x 2) are worth the most; ties go to the cheaper pair.
- **Rotation** (`ROTATE_MONTHS` 6, `ROTATE_PER_MONTH` 8): one service a
  month, greedy by the value of its next 8 unplanned picks. A show counts as
  one pick, like a film. It compares the plan's cost with keeping every
  service in it for all those months; no total when a price isn't set.
- **Into the brain:** each card links to the brain's For you filtered to that
  service (`index.html?service=Name`, one `service=` per alias).

## Cards (2026-12-09)

- **Every title the planner names opens the family card** (`family-card.js`,
  a byte-identical copy from screen-family, CI checks it): service lists,
  best pair, rotation, "Dropping it loses" and the target panel. A plain
  click opens the card; Ctrl/Cmd/middle-click still goes to the brain.
- **Rating from the card** uses the brain's own rater and outbox, loaded from
  `/tv-and-movies-site/` (same origin, so the brain's sign-in carries over).
  The planner keeps no copy. Without the brain's scripts the links navigate
  as before and the console says why.
- The planner names no people, so it has no person links.
