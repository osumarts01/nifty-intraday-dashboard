# nifty-intraday-dashboard-fullstack

Fullstack Nifty Intraday Dashboard (frontend + Node/Express backend)

## What's included
- `server.js` — Express server that proxies Yahoo Finance chart data and computes indicators (RSI, MACD, EMA, Bollinger).
- `public/index.html` — Frontend dashboard (TradingView widget + signals UI).
- `package.json` — npm scripts and dependencies.

## Run locally (recommended for testing)
1. Install Node.js (v14+)
2. Extract repo and open terminal in project folder
3. Install dependencies:
```bash
npm install
```
4. Start server:
```bash
npm start
```
5. Open browser: http://localhost:3000

The frontend polls `/api/chart?range=1d&interval=1m` every 5 seconds.

## Deploying
### Vercel
1. Install Vercel CLI or connect GitHub repo.
2. Set project root to repository root. Vercel will detect Node and use `npm start`.
3. Deploy. Make sure the server runs (Vercel serverless may require changes; for full server use Render or use Vercel's Serverless Functions to adapt server.js).

### Render
1. Create a new Web Service on Render.
2. Connect GitHub repo.
3. Build command: `npm install`
4. Start command: `npm start`
Render will run the Express server and serve the static frontend.

## Notes & Caveats
- Yahoo Finance endpoints are proxied by the backend to avoid CORS issues. Use responsibly and respect rate limits.
- This project computes indicators on the server from Yahoo Chart data (1m granularity). During market hours updates every 5 seconds (frontend polls).
- Signals are heuristic (RSI + MACD rules) — educational/demo only, not financial advice.

