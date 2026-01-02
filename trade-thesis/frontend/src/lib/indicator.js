// frontend/src/lib/indicators.js

/**
 * Indicators module (server-side use).
 * For now, EMA returns null because we don't have historical candles yet.
 * Later, you'll update JUST this file to compute EMA using historical 15m candles.
 */

export async function computeEMA15({ instrument, nowPrice }) {
  // No historical candles yet, so we can't compute a real EMA.
  // Returning null is intentional.
  return {
    value: null,
    status: "unavailable",
    reason: "Historical 15m candle data not configured yet",
    instrument,
    fallback_used: false,
  };
}
