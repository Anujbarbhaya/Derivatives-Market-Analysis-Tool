// backend/src/lib/geminiPromptBuilder.js
import { getScenarioRegistryForPrompt } from "./scenarioRegistry";
import { buildSuggestedAlertsFromEvents } from "./alertTemplates";

/**
 * Build a structured prompt for Gemini using:
 * - Scenario Engine payload (preferred) OR direct session snapshot (legacy)
 * - Scenario registry (definitions + acceptance rules + scenario templates)
 * - Computed events (ephemeral, from eventEngine)
 * - Recent alert events (persisted DB alerts, optional)
 *
 * Returns a STRING prompt you can send to Gemini.
 */

// Helpers
function safeJson(value) {
  try {
    return JSON.stringify(value ?? null, null, 2);
  } catch {
    return String(value);
  }
}

function normalizeNumber(n) {
  if (n == null) return null;
  const x = Number(n);
  return Number.isNaN(x) ? null : x;
}

function summarizeValueAreas(normalValueAreas = []) {
  return (normalValueAreas || [])
    .map((va, i) => ({
      index: i + 1,
      HVA: normalizeNumber(va?.hva),
      LVA: normalizeNumber(va?.lva),
      POC: normalizeNumber(va?.poc),
    }))
    .filter((x) => x.HVA != null || x.LVA != null || x.POC != null);
}

function summarizeCompositeValueAreas(compositeValueAreas = []) {
  return (compositeValueAreas || [])
    .map((va, i) => ({
      index: i + 1,
      CHVA: normalizeNumber(va?.chva),
      CLVA: normalizeNumber(va?.clva),
      CPOC: normalizeNumber(va?.cpoc),
    }))
    .filter((x) => x.CHVA != null || x.CLVA != null || x.CPOC != null);
}

function summarizeYesterdayValueArea(yva) {
  if (!yva) return null;
  const YHVA = normalizeNumber(yva?.hva);
  const YLVA = normalizeNumber(yva?.lva);
  const YPOC = normalizeNumber(yva?.poc);

  if (YHVA == null && YLVA == null && YPOC == null) return null;
  return { YHVA, YLVA, YPOC };
}

function summarizeLevels(levels = []) {
  return (levels || []).map((l) => ({
    kind: l?.kind || l?.type || "Level",
    name: l?.name || null,
    price: normalizeNumber(l?.price),
    top: normalizeNumber(l?.top),
    bottom: normalizeNumber(l?.bottom),
    timeframe: l?.timeframe || null,
  }));
}

function summarizeZones(zones = []) {
  return (zones || []).map((z) => ({
    type: z?.type || z?.side || "Zone",
    name: z?.name || null,
    top: normalizeNumber(z?.top),
    bottom: normalizeNumber(z?.bottom),
    timeframe: z?.timeframe || null,
  }));
}

function summarizeAlerts(alertEvents = []) {
  // persisted DB alerts (can be empty)
  return (alertEvents || []).slice(0, 25).map((a) => ({
    ts: a?.created_at || a?.timestamp || null,
    instrument: a?.instrument || null,
    session_date: a?.session_date || null,
    trigger_type: a?.trigger_type || null,
    trigger_source: a?.trigger_source || null,
    price: normalizeNumber(a?.price),
    timeframe: a?.timeframe || null,
    message: a?.extra?.message || a?.message || null,
    zone_top: normalizeNumber(a?.zone_top),
    zone_bottom: normalizeNumber(a?.zone_bottom),
    severity: a?.severity || null,
    context_only: a?.context_only ?? null,
  }));
}

function summarizeComputedEvents(events = []) {
  // ephemeral computed events from eventEngine (scenario.events)
  return (events || []).slice(0, 25).map((e) => ({
    ts: e?.created_at || null,
    instrument: e?.instrument || null,
    session_date: e?.session_date || null,
    type: e?.type || null,
    trigger_source: e?.trigger_source || null,
    price: normalizeNumber(e?.price),
    timeframe: e?.timeframe || null,

    name: e?.name || null,
    zone_type: e?.zone_type || null,
    zone_top: normalizeNumber(e?.zone_top),
    zone_bottom: normalizeNumber(e?.zone_bottom),
    level_price: normalizeNumber(e?.level_price),

    severity: e?.severity || null,
    context_only: e?.context_only ?? null,
    extra: e?.extra || null,
  }));
}

/**
 * Legacy builder (direct session snapshot objects).
 * Now supports computedEvents too.
 */
export function buildGeminiPrompt({
  instrument,
  sessionDate,
  sessionSnapshot,
  currentPrice = null,
  alertEvents = [],
  computedEvents = [],
  options = {},
}) {
  // ✅ Prefer registry passed in via sessionSnapshot (scenarioEngine output),
  // fallback to local default.
  const registry =
    sessionSnapshot?.registry ?? getScenarioRegistryForPrompt();

  const normalValueAreas = summarizeValueAreas(
    sessionSnapshot?.normalValueAreas || sessionSnapshot?.normal_value_areas || []
  );

  const compositeValueAreas = summarizeCompositeValueAreas(
    sessionSnapshot?.compositeValueAreas ||
      sessionSnapshot?.composite_value_areas ||
      []
  );

  const yesterdayValueArea = summarizeYesterdayValueArea(
    sessionSnapshot?.yesterdayValueArea ||
      sessionSnapshot?.yesterday_value_area ||
      null
  );

  const zones = summarizeZones(sessionSnapshot?.zones || []);

  const levels = summarizeLevels(
    sessionSnapshot?.levels ||
      sessionSnapshot?.biggerTimeframeLevels ||
      sessionSnapshot?.bigger_timeframe_levels ||
      []
  );

  const tradePlan =
    sessionSnapshot?.tradePlan || sessionSnapshot?.trade_plan || "";

  const alerts = summarizeAlerts(alertEvents);
  const computed = summarizeComputedEvents(computedEvents);

  // ✅ Deterministic “what to alert right now” suggestions from computed events
  const suggestedAlerts = buildSuggestedAlertsFromEvents(computedEvents);

  const style = options?.style || "structured";
  const verbosity = options?.verbosity || "detailed";
  const audience = options?.audience || "trader";

  const prompt = `
You are a trading-analysis assistant that helps generate structured market narratives and alert messages.
This is NOT financial advice. Do not guarantee outcomes. Use probability language.

OUTPUT FORMAT (STRICT JSON ONLY):
{
  "summary": string,
  "bias": "bullish" | "bearish" | "neutral" | "mixed",
  "key_levels": Array<{ "name": string, "price": number | null, "note": string }>,
  "key_zones": Array<{ "name": string, "type": "Supply"|"Demand"|"Zone"|"Anomaly", "top": number, "bottom": number, "timeframe": string|null, "note": string }>,
  "scenarios": Array<{ "scenario": string, "conditions": string, "targets": string, "confidence": "low"|"medium"|"high" }>,
  "alerts": Array<{ "title": string, "message": string, "severity": "info"|"warning"|"high" }>
}

STYLE:
- style=${style}
- verbosity=${verbosity}
- audience=${audience}
- Keep messages clear, short, and grounded in the provided inputs.
- If some values are missing (e.g. EMA15), say it's unavailable and move on.

IMPORTANT RULES:
- Only use levels/zones/value areas provided here (or defined in the Scenario Registry).
- Interpret HOD/LOD/SETTLE/EMA15 using the Scenario Registry definitions.
- For "acceptance/close" concepts: refer to the Scenario Registry acceptance rules.
- Do not output markdown. JSON only.

CONTEXT:
instrument: ${instrument}
session_date: ${sessionDate}
current_price: ${currentPrice == null ? "null" : currentPrice}

USER INPUTS:
yesterday_value_area: ${safeJson(yesterdayValueArea)}
normal_value_areas: ${safeJson(normalValueAreas)}
composite_value_areas: ${safeJson(compositeValueAreas)}
levels: ${safeJson(levels)}
zones: ${safeJson(zones)}
trade_plan: ${safeJson(tradePlan)}

COMPUTED EVENTS (ephemeral, derived from current_price + inputs; may be empty):
${safeJson(computed)}

SUGGESTED ALERTS (deterministic; prefer these over inventing new ones):
${safeJson(suggestedAlerts)}

RECENT ALERT EVENTS (persisted history; may be empty):
${safeJson(alerts)}

SCENARIO REGISTRY (single source of truth):
${safeJson(registry)}

TASK:
1) Summarize today's context using trade_plan + levels/zones/value areas + current_price (if present).
2) Identify 3–6 key levels and 2–5 key zones (if they exist).
3) Generate 2–4 scenario narratives. If HOD/LOD/SETTLE scenarios apply, use the registry templates as building blocks.
4) Prefer SUGGESTED ALERTS when filling the "alerts" array. If none exist, you may use COMPUTED EVENTS directly.
5) Do NOT invent triggers that aren’t supported by inputs/events.
6) Return STRICT JSON only.
`.trim();

  return prompt;
}

/**
 * Preferred builder: consumes scenarioEngine output directly.
 */
export function buildGeminiPromptFromScenario(
  scenarioPayload,
  { currentPrice = null, alertEvents = [], options = {} } = {}
) {
  const instrument = scenarioPayload?.context?.instrument ?? null;
  const sessionDate = scenarioPayload?.context?.session_date ?? null;

  const registry =
    scenarioPayload?.registry ?? getScenarioRegistryForPrompt();

  const sessionSnapshot = {
    yesterdayValueArea: scenarioPayload?.context?.yesterdayValueArea ?? null,
    normalValueAreas: scenarioPayload?.inputs?.normalValueAreas ?? [],
    compositeValueAreas: scenarioPayload?.inputs?.compositeValueAreas ?? [],
    biggerTimeframeLevels: scenarioPayload?.inputs?.biggerTimeframeLevels ?? [],
    zones: scenarioPayload?.inputs?.zones ?? [],
    tradePlan: scenarioPayload?.inputs?.tradePlan ?? "",
    computed: scenarioPayload?.computed ?? null,
    market: scenarioPayload?.context?.market ?? null,
    registry,
  };

  const computedEvents = scenarioPayload?.events ?? [];

  return buildGeminiPrompt({
    instrument,
    sessionDate,
    sessionSnapshot,
    currentPrice,
    alertEvents,
    computedEvents,
    options,
  });
}
