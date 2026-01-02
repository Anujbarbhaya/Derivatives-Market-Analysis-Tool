// backend/src/lib/alertSeverity.js

const TF_WEIGHT = {
  "15M": 1,
  "30M": 2,
  "1H": 3,
  "4H": 4,  // context-only: apply carefully
  "D": 5,   // context-only: apply carefully
};

const BASE_EVENT_SCORE = {
  zone_inside: 0,
  zone_enter: 2,
  zone_tap: 2,
  zone_break: 5,
  level_cross_intrabar: 1,
  level_acceptance_close: 3,
  va_reentry: 3,
  yva_boundary_acceptance: 5,
};

export function mapSeverity({
  event,
  // pass these if you have them
  acceptanceConfirmed = false,
  isMajorLevel = false,
  confluenceCount = 0,
  // if event timeframe is missing, treat as 15M-ish
  timeframeFallback = "15M",
  // mark if this event is derived from 4H/D "context-only" levels
  isContextOnlySource = false,
}) {
  const type = String(event?.type || "").trim();
  const tf = String(event?.timeframe || timeframeFallback).trim().toUpperCase();

  // hard overrides
  if (type === "zone_break") return "high";
  if (type === "yva_boundary_acceptance") return "high";

  let score = BASE_EVENT_SCORE[type] ?? 1;

  // timeframe weight
  const tfWeight = TF_WEIGHT[tf] ?? 1;

  // If 4H/D is the *source*, don’t boost severity unless it has confirmation/confluence.
  if (!isContextOnlySource) {
    score += tfWeight;
  } else {
    // context-only: only count it if there’s more substance
    if (acceptanceConfirmed || confluenceCount >= 2 || isMajorLevel) {
      score += tfWeight;
    }
  }

  if (acceptanceConfirmed) score += 2;
  if (isMajorLevel) score += 2;
  if (confluenceCount >= 2) score += 2;

  if (score >= 8) return "high";
  if (score >= 4) return "warning";
  return "info";
}
