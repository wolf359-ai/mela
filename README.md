# Mela

Interactive operations intelligence dashboard for Melaleuca. It combines high-level KPIs with a Splunk-style investigation workflow: start from an overview, drill into a product line, then query, correlate and document findings.

All data is synthetic and generated deterministically in `src/data.ts`. No real company data, credentials or personal information is used.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck and production build
```

## What is in the app

- **Overview**: KPIs (output, OEE, first pass yield, plan attainment, active exceptions), production vs plan, automatic "Why flagged" patterns, product line rollup and open exceptions.
- **Production / Quality / Inventory**: line performance and attainment heatmap, yield trend and holds, material cover vs supplier lead time.
- **Investigate**: query bar (`category="Home Fragrance" severity=High,Critical shift=Evening`), field explorer with live counts, exceptions heatmap, ranked hypotheses (lift vs baseline), sortable event table, event detail with 48 h timeline and correlated signals.
- **Case workspace**: pin events, write findings, copy a summary. Stored in the browser only.
- Every filter is shared across views and encoded in the URL hash, so any investigation can be bookmarked or shared.

## Design

Brand: Melaleuca forest green `#30862D`, Roboto, flat square corners. The design was produced in Superdesign (project `c80d43fb-5d54-4fed-8bf7-798e12e7d4b5`).

## Security notes

- Never commit secrets. `.env*` files are ignored (except `.env.example`).
- The app has no backend and makes no network calls other than loading the Roboto font.
