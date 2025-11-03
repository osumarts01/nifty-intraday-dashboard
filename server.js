// Lightweight Express server to proxy Yahoo Finance chart data and compute indicators
const express = require('express');
const fetch = require('node-fetch');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Serve static frontend
app.use(express.static(path.join(__dirname, 'public')));

// Helper: fetch Yahoo chart data for ^NSEI
async function fetchYahooChart(range='1d', interval='1m') {
  const symbol = encodeURIComponent('^NSEI');
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?range=${range}&interval=${interval}&includePrePost=false`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Yahoo response ' + res.status);
  const json = await res.json();
  return json;
}

// Simple technical indicator implementations
function sma(values, period) {
  const out = [];
  for (let i=0;i<values.length;i++){
    if (i+1 < period) { out.push(null); continue; }
    const slice = values.slice(i+1-period, i+1);
    const sum = slice.reduce((a,b)=>a+b,0);
    out.push(sum/period);
  }
  return out;
}

function ema(values, period) {
  const k = 2/(period+1);
  const out = [];
  let prevEma = null;
  for (let i=0;i<values.length;i++){
    const val = values[i];
    if (i===0) { prevEma = val; out.push(prevEma); continue; }
    prevEma = (val * k) + (prevEma * (1-k));
    out.push(prevEma);
  }
  return out;
}

function rsi(values, period=14) {
  const out = [];
  let gains = 0, losses = 0;
  for (let i=0;i<values.length;i++){
    if (i===0) { out.push(null); continue; }
    const change = values[i] - values[i-1];
    const gain = Math.max(0, change);
    const loss = Math.max(0, -change);
    if (i<=period) {
      gains += gain;
      losses += loss;
      if (i===period) {
        let avgGain = gains/period;
        let avgLoss = losses/period;
        const rs = avgLoss===0 ? 100 : avgGain/avgLoss;
        out.push(100 - (100/(1+rs)));
        var prevAvgGain = avgGain;
        var prevAvgLoss = avgLoss;
      } else {
        out.push(null);
      }
    } else {
      prevAvgGain = (prevAvgGain*(period-1) + gain)/period;
      prevAvgLoss = (prevAvgLoss*(period-1) + loss)/period;
      const rs = prevAvgLoss===0 ? 100 : prevAvgGain/prevAvgLoss;
      out.push(100 - (100/(1+rs)));
    }
  }
  return out;
}

function macd(values, fast=12, slow=26, signal=9) {
  const emaFast = ema(values, fast);
  const emaSlow = ema(values, slow);
  const macdLine = values.map((v,i)=> (emaFast[i] - emaSlow[i]));
  const signalLine = ema(macdLine.map(v=>isFinite(v)?v:0), signal);
  const histogram = macdLine.map((v,i)=> v - signalLine[i]);
  return { macdLine, signalLine, histogram };
}

function bollinger(values, period=20, stdDev=2) {
  const bb = [];
  for (let i=0;i<values.length;i++){
    if (i+1 < period) { bb.push({upper:null, middle:null, lower:null}); continue; }
    const slice = values.slice(i+1-period, i+1);
    const mean = slice.reduce((a,b)=>a+b,0)/period;
    const variance = slice.reduce((a,b)=> a + Math.pow(b-mean,2), 0)/period;
    const sd = Math.sqrt(variance);
    bb.push({ upper: mean + stdDev*sd, middle: mean, lower: mean - stdDev*sd });
  }
  return bb;
}

// API: /api/chart -> returns chart data and indicators
app.get('/api/chart', async (req, res) => {
  try {
    const range = req.query.range || '1d';
    const interval = req.query.interval || '1m';
    const raw = await fetchYahooChart(range, interval);
    const result = raw.chart && raw.chart.result && raw.chart.result[0];
    if (!result) return res.status(500).json({ error: 'No chart result' });

    const timestamps = result.timestamp || [];
    const quote = result.indicators && result.indicators.quote && result.indicators.quote[0];
    const closes = quote && quote.close ? quote.close : [];
    // Clean nulls
    const closesClean = closes.map(v => v === null ? 0 : v);

    // compute indicators
    const rsiVals = rsi(closesClean, 14);
    const macdVals = macd(closesClean, 12, 26, 9);
    const ema20 = ema(closesClean, 20);
    const bb = bollinger(closesClean, 20, 2);

    // latest index
    const lastIdx = closesClean.length - 1;
    const latest = {
      timestamp: timestamps[lastIdx] ? timestamps[lastIdx]*1000 : Date.now(),
      price: closesClean[lastIdx],
      change: null
    };

    // compute change percent using previous close available
    if (lastIdx > 0 && closesClean[lastIdx-1]) {
      latest.change = ((closesClean[lastIdx] - closesClean[lastIdx-1]) / closesClean[lastIdx-1]) * 100;
    }

    // Basic signal logic per your rules
    const latestRsi = rsiVals[lastIdx];
    const latestMacd = macdVals.macdLine[lastIdx];
    const latestMacdSignal = macdVals.signalLine[lastIdx];
    const macdTrend = latestMacd > latestMacdSignal ? 'BULLISH' : 'BEARISH';
    const latestEma20 = ema20[lastIdx];
    const latestBb = bb[lastIdx];

    let signal = 'HOLD';
    let confidence = 50;
    let details = 'Consolidation / neutral';

    if (latestRsi !== null && latestRsi < 40 && macdTrend === 'BULLISH') {
      signal = 'BUY';
      confidence = 80;
      details = 'Oversold + MACD bullish';
    }
    if (latestRsi !== null && latestRsi < 30 && macdTrend === 'BULLISH') {
      signal = 'BUY';
      confidence = 92;
      details = 'Strong oversold + MACD bullish';
    }
    if (latestRsi !== null && latestRsi > 60 && macdTrend === 'BEARISH') {
      signal = 'SELL';
      confidence = 75;
      details = 'Overbought + MACD bearish';
    }
    if (latestRsi !== null && latestRsi > 70 && macdTrend === 'BEARISH') {
      signal = 'SELL';
      confidence = 90;
      details = 'Strong overbought + MACD bearish';
    }

    res.json({
      meta: { symbol: '^NSEI', range, interval },
      timestamps,
      closes: closesClean,
      indicators: {
        rsi: rsiVals,
        macd: { macdLine: macdVals.macdLine, signalLine: macdVals.signalLine, histogram: macdVals.histogram },
        ema20,
        bollinger: bb
      },
      latest,
      signal: { signal, confidence, details, macdTrend, latestRsi, latestEma20: latestEma20, latestBb }
    });

  } catch (err) {
    console.error('Error in /api/chart', err);
    res.status(500).json({ error: err.message || 'server error' });
  }
});

// Fallback route
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
