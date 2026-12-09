# stream-planner: agent guide

Which streaming service is worth paying for this month, ranked by the value of your unwatched, high-scoring titles on each.

**State: v2 built** (family services, best pair, rotation, what you would lose). Read [PLAN.md](PLAN.md), then [DECISIONS.md](DECISIONS.md)
for the answers v1 took (the owner may still override them). `CONSTS` in
`docs/planner-core.js` and the suggestion rules are the owner's call. The
page runs the brain site's own scorer; never copy it here. `docs/family.js`
and `docs/family.css` (and `family-card.js`/`.css`) come from screen-family
unchanged. The card rates through the brain's `family-rater.js`, loaded from
the brain site like the scorer.

## Rules (from the owner's standing SOPs and the brain repo)

- No billed APIs without the owner's OK in the session. TMDb and iTunes Search are free.
- Never commit, print or paste a key. Keys live in a gitignored `.env`.
- Measure a third-party source before designing on it (`sop-verify-upstream`),
  and write parsers against saved real samples (`sop-parse-real-samples`).
- Fail loud: an empty fetch or a failed match never passes as a real answer (`sop-fail-loud`).
- Generated files are never hand-edited, and CI checks they're fresh.
- Tests are discovered by filename pattern, never listed by hand.
- A third-party API gets a daily drift check that opens one issue on change.
- Methodology, thresholds and money suggestions are the owner's call:
  file them as `owner-decision` issues (`sop-owner-decision`).
- Commits follow `safe-commit`; PRs follow `sop-ship-pr`; merge only on the owner's say-so.

## The family

The shared key is the TMDb id with its kind (`movie:550`, `tv:1396`). The
shared script is `family.js`, a byte-identical copy from
[screen-family](https://github.com/Kejjeh/screen-family). The hub is
[tv-and-movies-brain](https://github.com/Kejjeh/tv-and-movies-brain); read its
`CLAUDE.md` before reading its data.
