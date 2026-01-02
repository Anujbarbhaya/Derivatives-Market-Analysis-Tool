// backend/src/lib/scenarioEngine.js
/**
 * Scenario Engine
 * Goal: take saved session config + market data (later) and produce:
 * - registry (definitions + glossary for Gemini)
 * - context (YVA, market placeholders: HOD/LOD/Settle/EMA)
 * - normalized inputs (user levels/zones/value areas)
 * - events (later: zone taps, breaks, acceptance, etc.)
 */

import { getScenarioRegistryForPrompt } from "./scenarioRegistry";

function toNum(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeValueAreas(normal_value_areas = []) {
  return (normal_value_areas || []).map((va) => ({
    hva: toNum(va.hva),
    lva: toNum(va.lva),
    poc: toNum(va.poc),
  }));
}

function normalizeCompositeValueAreas(composite_value_areas = []) {
  return (composite_value_areas || []).map((va) => ({
    chva: toNum(va.chva),
    clva: toNum(va.clva),
    cpoc: toNum(va.cpoc),
  }));
}

function normalizeYesterdayValueArea(yva) {
  if (!yva) return null;
  return {
    hva: toNum(yva.hva),
    lva: toNum(yva.lva),
    poc: toNum(yva.poc),
  };
}

function normalizeLevels(bigger_timeframe_levels = []) {
  return (bigger_timeframe_levels || []).map((lvl) => ({
    name: String(lvl.name ?? "").trim(),
    price: toNum(lvl.price),
    timeframe: String(lvl.timeframe ?? "").trim(),
  }));
}

function normalizeZones(zones = []) {
  return (zones || []).map((z) => ({
    type: String(z.type ?? "Zone").trim(),
    name: String(z.name ?? "").trim(),
    top: toNum(z.top),
    bottom: toNum(z.bottom),
    timeframe: String(z.timeframe ?? "").trim(),
  }));
}

/**
 * Placeholder market context until you wire vendor data.
 * Later this will be computed from historical candles.
 */
function buildMarketContextPlaceholder({ instrument, session_date }) {
  return {
    instrument,
    session_date,
    hod: null,
    lod: null,
    settle: null,
    ema15: null,
    placeholders: {
      hod: true,
      lod: true,
      settle: true,
      ema15: true,
    },
  };
}

/**
 * Main entry: build scenario-ready payload from a session row.
 * @param {object} sessionRow - row from Supabase sessions table
 */
export function buildScenarioPayload(sessionRow) {
  if (!sessionRow) {
    return {
      ok: false,
      error: "No session row provided.",
    };
  }

  const instrument = sessionRow.instrument;
  const session_date = sessionRow.session_date;

  const normalVAs = normalizeValueAreas(sessionRow.normal_value_areas);
  const compositeVAs = normalizeCompositeValueAreas(
    sessionRow.composite_value_areas
  );
  const yva = normalizeYesterdayValueArea(sessionRow.yesterday_value_area);
  const levels = normalizeLevels(sessionRow.bigger_timeframe_levels);
  const zones = normalizeZones(sessionRow.zones);

  const market = buildMarketContextPlaceholder({ instrument, session_date });

  // Registry: definitions + glossary + rules (for Gemini)
  const registry = getScenarioRegistryForPrompt();

  // For now, no real event detection (needs live + historical price feed)
  const events = [];

  return {
    ok: true,

    // ✅ glossary + definitions for Gemini
    registry,

    // ✅ context (what day/instrument + YVA + market placeholders)
    context: {
      instrument,
      session_date,
      yesterdayValueArea: yva,
      market,
    },

    // ✅ normalized user-defined inputs
    inputs: {
      normalValueAreas: normalVAs,
      compositeValueAreas: compositeVAs,
      biggerTimeframeLevels: levels,
      zones,
      tradePlan: sessionRow.trade_plan ?? "",
    },

    // ✅ stable place for future computed values (once data is wired)
    computed: {
      hod: null,
      lod: null,
      settle: null,
      ema15: null,
    },

    // ✅ event stream (future)
    events,
  };
}
