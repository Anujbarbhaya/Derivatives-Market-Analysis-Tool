// backend/src/lib/alertTemplates.js

function fmtPrice(x) {
  if (x == null || Number.isNaN(Number(x))) return "n/a";
  const n = Number(x);
  // ES/NQ etc have decimals sometimes; keep it simple
  return n % 1 === 0 ? String(n) : n.toFixed(3);
}

function tfLabel(tf) {
  if (!tf) return "";
  return String(tf).toUpperCase();
}

function sevEmoji(sev) {
  if (sev === "high") return "🚨";
  if (sev === "warning") return "⚠️";
  return "ℹ️";
}

/**
 * Turn computed events into "suggested alerts" for the prompt.
 * These are deterministic and consistent.
 */
export function buildSuggestedAlertsFromEvents(events = []) {
  return (events || []).slice(0, 25).map((e) => {
    const severity = e?.severity || "info";
    const emoji = sevEmoji(severity);
    const tf = tfLabel(e?.timeframe);
    const ctxOnly = e?.context_only ? " (context)" : "";

    // --- Zone events ---
    if (e?.type === "zone_inside") {
      const name = e?.name || "Zone";
      const zt = fmtPrice(e?.zone_top);
      const zb = fmtPrice(e?.zone_bottom);
      const px = fmtPrice(e?.price);

      return {
        title: `${emoji} Inside ${name}${ctxOnly}${tf ? ` · ${tf}` : ""}`,
        message: `Price ${px} is inside ${name} (${zb}–${zt}). Watch reaction.`,
        severity,
        source_event_type: e.type,
      };
    }

    if (e?.type === "zone_near") {
      const name = e?.name || "Zone";
      const zt = fmtPrice(e?.zone_top);
      const zb = fmtPrice(e?.zone_bottom);
      const px = fmtPrice(e?.price);

      return {
        title: `${emoji} Near ${name}${ctxOnly}${tf ? ` · ${tf}` : ""}`,
        message: `Price ${px} is near ${name} (${zb}–${zt}). Possible test.`,
        severity,
        source_event_type: e.type,
      };
    }

    // --- Level events ---
    if (e?.type === "level_touch") {
      const name = e?.name || "Level";
      const lp = fmtPrice(e?.level_price);
      const px = fmtPrice(e?.price);

      return {
        title: `${emoji} Touch ${name}${ctxOnly}${tf ? ` · ${tf}` : ""}`,
        message: `Price ${px} is touching ${name} (${lp}). Look for hold/reject/accept.`,
        severity,
        source_event_type: e.type,
      };
    }

    // fallback
    return {
      title: `${emoji} Event${ctxOnly}${tf ? ` · ${tf}` : ""}`,
      message: `Detected: ${e?.type || "unknown"} at ${fmtPrice(e?.price)}.`,
      severity,
      source_event_type: e?.type || "unknown",
    };
  });
}
