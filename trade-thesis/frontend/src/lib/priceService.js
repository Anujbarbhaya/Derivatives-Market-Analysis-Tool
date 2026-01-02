// frontend/src/lib/priceService.js

// TEMP IMPLEMENTATION – FAKE DATA
// Later you'll replace the inside of getLatestPrice() only.

export async function getLatestPrice(instrument) {
  // Simple deterministic fake price, so it's not totally random
  const baseMap = {
    ES: 5200,
    NQ: 18000,
    YM: 39000,
    RTY: 2200,
    CL: 80,
    GC: 2400,
  };

  const base = baseMap[instrument] ?? 5000;

  // wiggle a bit so you can see "movement"
  const wiggle = (Date.now() % 10000) / 1000 - 5; // between ~ -5 and +5
  return base + wiggle;
}
