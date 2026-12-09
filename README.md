# stream-planner

Which streaming service is worth paying for this month, ranked by the value of your unwatched, high-scoring titles on each.

**Status: v1 built** (2026-12-08). Site: <https://kejjeh.github.io/stream-planner/>
(Pages from `main` `/docs`). Plan: [PLAN.md](PLAN.md); v1's answers to its open
questions: [DECISIONS.md](DECISIONS.md).

| File | What it is |
|---|---|
| `docs/planner-core.js` | The ranking (pure, tested): value per service, suggestions, hours. |
| `docs/planner.js` | Page glue: loads the brain's data and scorer, renders. |
| `docs/prices.json` | Monthly prices, typed by hand. Edit this when a price changes. |
| `docs/family.js`, `docs/family.css`, `docs/family-card.js`, `docs/family-card.css` | Byte-identical copies from screen-family (CI checks). |

```bash
npm test   # node --test, files found by pattern
# preview: serve a folder holding stream-planner -> docs, tv-and-movies-site -> the site
```

## The family

Part of a family of TV and film sites around
[tv-and-movies-brain](https://github.com/Kejjeh/tv-and-movies-brain), joined by
TMDb id the way the NYC food sites are joined by Google place_id.

| Repo | Role |
|---|---|
| [tv-and-movies-brain](https://github.com/Kejjeh/tv-and-movies-brain) | the hub: your taste model and scores |
| [screen-family](https://github.com/Kejjeh/screen-family) | shared `family.js` + `links.json` |
| [stream-planner](https://github.com/Kejjeh/stream-planner) | which service to pay for |
| [film-price-watch](https://github.com/Kejjeh/film-price-watch) | buy/rent price drops |
| [big-screen](https://github.com/Kejjeh/big-screen) | NYC screenings |
