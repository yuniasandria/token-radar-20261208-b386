# Token Radar v4

The best token launch radar: 758 protocols accounted for, 198 ranked by fitted
value x peer odds.

## What it does

`main.ts` (Node 22, standard library only) reads the sealed snapshot, fits its
models on the snapshot's own figures, and writes the ranked board, the dashboard
data and the dossier:

- **Value, fitted not fixed.** For live-token protocols the market already priced
  the token, so log(market cap / TVL) is a fact. The model regresses it on four
  snapshot terms (winsorised log size, clamped 7-day growth, capped age share,
  chain breadth) by least squares. A term is kept only when its sign agrees on the
  full set and on both halves of a slug-hash split: held out twice. A term that
  fails is dropped to weight 0 and named in the dashboard.
- **Peer odds, calibrated.** A logistic model on peer rate (the share of the
  protocol's own category that already has a token), growth, maturity and size,
  fitted on one half and scored on the other, then the other way round, with
  Brier and AUC per half, calibrated in five monotone bins.
- **Verdicts by net per hour.** net = implied value x odds x 0.001% - gas -
  capital x 0.02, over the hours the farm plan takes (a farm position is assumed to
  capture 0.001% of the implied value). FARM at $20/h or more, SMALL at $5/h or
  more, else WAIT.
- **The board.** 40 watchlist protocols plus the 158 pre-token protocols below
  the floor with the most TVL: 198 rows, each with a six-step farm plan that
  states what it costs and how long it takes. Live-token protocols are set aside
  with their market caps shown.
- **The page.** A static dashboard with no network: sortable and filterable board,
  a detail view per protocol with its term breakdown and farm plan, What-If
  sliders that re-rank the board live, and a model panel that states the formula,
  the term tests and the calibration. The page re-derives every row, so the
  screenshots and the code agree.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

## Layout

- `main.ts` — entry point: snapshot in, board + data + dashboard + dossier out.
- `lib/model.ts` — the fitted value model, the peer-odds model, the farm plans.
- `vendor/makefun-board.ts` — the kit's dossier library, byte for byte.
- `dashboard/` — the static page: `index.html`, `app.css`, `app.js`.
- `screenshots/` — the board, a detail view and a filtered view of the page.
