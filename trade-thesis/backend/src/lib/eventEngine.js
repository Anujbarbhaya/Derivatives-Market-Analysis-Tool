// backend/src/lib/eventEngine.js
/**
 * Event Engine (v1 - simple, no persistence)
 *
 * Purpose:
 * Given the scenario payload + currentPrice, compute "what just happened"
 * in a deterministic way that Gemini can use.
 *
 * This does NOT write to DB. It just returns events[].
 *
 * Events supported (v1):
 * - zone_inside / zone_near (based on currentPrice vs zone bounds)
 * - level_touch (within tick tolerance)
 *
 * NEW:
 * - adds `severity` to each event via alertSeverity.mapSeverity
 * - marks 4H/D events as `context_only` so you can treat them differently
 */

import { mapSeverity } from "./alertSeverity.js";

function toNum(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeInstrumentTick(instrument) {
  // Keep it simple; you can extend later.
  // ES/NQ/YM/RTY are 0.25; CL is 0.01; GC is 0.1 (common, but varies by venue/contract)
  const inst = String(instrument || "").toUpperCase();
  if (inst === "CL") return 0.01;
  if (inst === "GC") return 0.1;
  return 0.25;
}

function withinTolerance(price, target, tolerance) {
  if (price == null || target == null) return false;
  return Math.abs(price - target) <= tolerance;
}

function inRange(price, top, bottom) {
  if (price == null || top == null || bottom == null) return false;
  const hi = Math.max(top, bottom);
  const lo = Math.min(top, bottom);
  return price >= lo && price <= hi;
}

// Normalizes timeframe strings so the rest of your system is consistent.
function normalizeTimeframe(tf) {
  if (!tf) return null;
  const t = String(tf).trim().toUpperCase();

  // Common variants -> canonical labels (match alertSeverity.js TF_WEIGHT keys)
  if (t === "15" || t === "15MIN" || t === "15M" || t === "M15") return "15M";
  if (t === "30" || t === "30MIN" || t === "30M" || t === "M30") return "30M";
  if (t === "60" || t === "1H" || t === "H1") return "1H";
  if (t === "240" || t === "4H" || t === "H4") return "4H";
  if (t === "1D" || t === "D" || t === "DAILY") return "D";

  return t; // leave unknowns as-is
}

function isContextOnlyTimeframe(tf) {
  const t = normalizeTimeframe(tf);
  return t === "4H" || t === "D";
}

/**
 * Build ephemeral events for the *current* tick only.
 * If you later want true enter/exit detection across time,
 * you will persist prior state and compare.
 */
export function buildEphemeralEvents({
  scenario,
  currentPrice,
  now = new Date(),
  options = {},
}) {
  const price = toNum(currentPrice);
  const instrument = scenario?.context?.instrument || null;
  const session_date = scenario?.context?.session_date || null;

  if (price == null) return [];

  const tick = normalizeInstrumentTick(instrument);
  const levelToleranceTicks = options.levelToleranceTicks ?? 2; // touch within 2 ticks
  const levelTolerance = tick * levelToleranceTicks;

  const zoneEvents = [];
  const levelEvents = [];

  const zones = scenario?.inputs?.zones || [];
  const levels = scenario?.inputs?.biggerTimeframeLevels || [];

  // --- Zone events (simple classification) ---
  for (const z of zones) {
    const top = toNum(z?.top);
    const bottom = toNum(z?.bottom);
    if (top == null || bottom == null) continue;

    const timeframe = normalizeTimeframe(z?.timeframe);
    const inside = inRange(price, top, bottom);

    if (inside) {
      zoneEvents.push({
        type: "zone_inside",
        trigger_source: "zone",
        instrument,
        session_date,
        timeframe,
        name: z?.name || null,
        zone_type: z?.type || "Zone",
        zone_top: top,
        zone_bottom: bottom,
        price,
        created_at: now.toISOString(),
        extra: {
          note: "Price is currently inside zone (ephemeral).",
        },
      });
    } else {
      // Helpful extra: "near zone" (within tolerance)
      const nearTop = withinTolerance(price, top, levelTolerance);
      const nearBottom = withinTolerance(price, bottom, levelTolerance);

      if (nearTop || nearBottom) {
        zoneEvents.push({
          type: "zone_near",
          trigger_source: "zone",
          instrument,
          session_date,
          timeframe,
          name: z?.name || null,
          zone_type: z?.type || "Zone",
          zone_top: top,
          zone_bottom: bottom,
          price,
          created_at: now.toISOString(),
          extra: {
            note: nearTop ? "Near zone top" : "Near zone bottom",
          },
        });
      }
    }
  }

  // --- Level touch events ---
  for (const lvl of levels) {
    const lvlPrice = toNum(lvl?.price);
    if (lvlPrice == null) continue;

    const timeframe = normalizeTimeframe(lvl?.timeframe);
    const touched = withinTolerance(price, lvlPrice, levelTolerance);
    if (!touched) continue;

    levelEvents.push({
      type: "level_touch",
      trigger_source: "level",
      instrument,
      session_date,
      timeframe,
      name: lvl?.name || null,
      level_price: lvlPrice,
      price,
      created_at: now.toISOString(),
      extra: {
        tolerance: levelTolerance,
        toleranceTicks: levelToleranceTicks,
        note: "Price is within tolerance of level (ephemeral).",
      },
    });
  }

  // --- Severity enrichment (single pass) ---
  const events = [...zoneEvents, ...levelEvents].map((evt) => {
    const contextOnly = isContextOnlyTimeframe(evt.timeframe);

    // For now we don't have acceptance logic / confluence logic wired,
    // so keep those defaults. You can upgrade later.
    const severity = mapSeverity({
      event: evt,
      acceptanceConfirmed: false,
      isMajorLevel: false,
      confluenceCount: 0,
      timeframeFallback: "15M",
      isContextOnlySource: contextOnly,
    });

    return {
      ...evt,
      severity: severity || "info",
      context_only: contextOnly,
    };
  });

  return events;
}
