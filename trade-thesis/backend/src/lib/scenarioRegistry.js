// backend/src/lib/scenarioRegistry.js

/**
 * Scenario Registry (single source of truth)
 *
 * Purpose:
 * - Central place to define concepts like HOD/LOD/Settle and how to interpret them.
 * - Gemini prompt builder + alert watcher can read from here.
 * - When you add new scenarios later, you should only need to edit THIS file.
 *
 * Notes:
 * - "Close/acceptance" is modeled as timeframe-boundary checks (15m/30m/1h).
 * - 15 EMA is included as a placeholder until historical data is wired in.
 */

export const SCENARIO_REGISTRY_VERSION = "2025-12-27";

export const TIMEFRAMES = {
  M5: { label: "5 Min", minutes: 5 },
  M15: { label: "15 Min", minutes: 15 },
  M30: { label: "30 Min", minutes: 30 },
  H1: { label: "1 Hr", minutes: 60 },
  H4: { label: "4 Hr", minutes: 240 },
  D1: { label: "1 Day", minutes: 1440 },
  W1: { label: "1 Week", minutes: 10080 },
};

/**
 * Define how your system interprets "HOD", "LOD", "Settle", etc.
 * This is the "glossary" Gemini will see.
 */
export const LEVEL_GLOSSARY = {
  HOD: {
    key: "HOD",
    title: "HOD (High of Day)",
    definition:
      "High of Day for the previous NY session (8:30am–3:15pm). The highest traded price during that window.",
    sessionWindow: { start: "08:30", end: "15:15", timezone: "America/Chicago" }, // adjust if you want NY time explicitly
    computedFrom: "price_history", // placeholder: needs historical OHLC/trades later
  },
  LOD: {
    key: "LOD",
    title: "LOD (Low of Day)",
    definition:
      "Low of Day for the previous NY session (8:30am–3:15pm). The lowest traded price during that window.",
    sessionWindow: { start: "08:30", end: "15:15", timezone: "America/Chicago" },
    computedFrom: "price_history",
  },
  SETTLE: {
    key: "SETTLE",
    title: "Settle Price (NY session only)",
    definition:
      "The closing price of the last NY-session candle of the previous day (commonly referenced as 3:15pm close on the daily chart).",
    computedFrom: "daily_history",
  },
  EMA15: {
    key: "EMA15",
    title: "15 EMA (Exponential Moving Average)",
    definition:
      "15-period Exponential Moving Average used as confluence. Requires historical price series to compute.",
    computedFrom: "historical_series_required",
    placeholder: true,
    placeholderReason:
      "Historical intraday data not wired yet. Keep EMA as 'unavailable' until history source is added.",
  },
};

/**
 * Acceptance / close logic (your “major” signal rules).
 *
 * Key idea you described:
 * - A close below HOD is only meaningful if the previous candle closed above HOD (i.e., there was prior acceptance above).
 * - Same for close above after prior close below.
 *
 * We'll define the rule generically so it can apply to HOD, LOD, Settle, VA highs/lows, etc.
 */
export const ACCEPTANCE_RULES = {
  enabled: true,

  // Timeframe boundaries:
  // - 15m and 30m: natural multiples of :00, :15, :30, :45
  // - 1h in your system: candles “start at :30”, so boundary checks are at :30
  //
  // These are configuration knobs so you can adjust later without touching watcher code.
  timeframes: {
    M15: { boundary: "quarter-hour", requirePriorOppositeClose: true },
    M30: { boundary: "half-hour", requirePriorOppositeClose: true },
    H1: { boundary: "hour-at-:30", requirePriorOppositeClose: true, hourAnchorMinute: 30 },
  },

  /**
   * Generic acceptance event types that your backend can emit for Gemini prompts.
   * These don’t execute logic by themselves; they define what the system *means* by each event.
   */
  eventTypes: {
    CLOSE_ABOVE_AFTER_BELOW: {
      title: "Close Above (after prior close below)",
      description:
        "Counts only if the previous candle for that timeframe closed below the level, and the current candle closes above it.",
    },
    CLOSE_BELOW_AFTER_ABOVE: {
      title: "Close Below (after prior close above)",
      description:
        "Counts only if the previous candle for that timeframe closed above the level, and the current candle closes below it.",
    },
    INTRABAR_BREAK: {
      title: "Intrabar break",
      description:
        "Price crosses the level inside the current timeframe candle, but it is not confirmed until the candle closes (if acceptance rules are enabled).",
    },
  },
};

/**
 * Scenario templates: these are the “narratives” Gemini can reference.
 * Keep them short and structured — your prompt builder can stitch them together.
 *
 * These are taken from your PDF and should match your language.
 */
export const SCENARIO_TEMPLATES = {
  HOD: [
    {
      id: "HOD_OPEN_ABOVE_HOLD",
      when:
        "If market opens above HOD, tests HOD, and cannot go below it",
      expect: "Expect higher prices",
    },
    {
      id: "HOD_OPEN_BELOW_RECLAIM",
      when:
        "If market opens below HOD, tests HOD, and does not want to stay below it",
      expect: "Expect higher prices",
    },
    {
      id: "HOD_OPEN_ABOVE_FAIL",
      when:
        "If market opens above HOD, tests HOD, and cannot stay above HOD",
      expect: "Expect move to HVA",
    },
    {
      id: "HOD_OPEN_BELOW_REJECT",
      when:
        "If market opens below HOD, tests HOD, and cannot go above it",
      expect: "Expect move to HVA",
    },
  ],

  LOD: [
    {
      id: "LOD_OPEN_ABOVE_HOLD",
      when:
        "If market opens above LOD, tests LOD, and cannot go below it",
      expect: "Expect LVA target",
    },
    {
      id: "LOD_OPEN_BELOW_RECLAIM",
      when:
        "If market opens below LOD, tests LOD, and does not want to stay below it",
      expect: "Expect LVA target",
    },
    {
      id: "LOD_OPEN_ABOVE_FAIL",
      when:
        "If market opens above LOD, tests LOD, and cannot stay above LOD",
      expect: "Expect lower prices",
    },
    {
      id: "LOD_OPEN_BELOW_REJECT",
      when:
        "If market opens below LOD, tests LOD, and cannot stay above it",
      expect: "Expect lower prices",
    },
  ],

  SETTLE: [
    {
      id: "SETTLE_DAILY_CONTEXT",
      when: "Compare daily candle action to settle price (NY session close)",
      expect:
        "Use settle as a reference point for bias/context rather than a single-tick trigger",
    },
  ],

  EMA15: [
    {
      id: "EMA15_CONFLUENCE",
      when: "15 EMA aligns with key levels/zones",
      expect: "Treat EMA as confluence (not a standalone trigger)",
      placeholder: true,
    },
  ],
};

/**
 * Helper to return a simplified “Gemini-ready” registry payload.
 * (Keeps your prompt builder clean.)
 */
export function getScenarioRegistryForPrompt() {
  return {
    version: SCENARIO_REGISTRY_VERSION,
    glossary: LEVEL_GLOSSARY,
    acceptanceRules: ACCEPTANCE_RULES,
    templates: SCENARIO_TEMPLATES,
  };
}
