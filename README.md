# stream-planner

Which streaming service is worth paying for this month, ranked by the value of your unwatched, high-scoring titles on each.

**Status: plan only.** Nothing is built yet. The plan is in [PLAN.md](PLAN.md);
its open questions get settled with the owner (`/grill-with-docs`) before any
build session starts. Build order: 2 of 4: build after screen-family.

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
