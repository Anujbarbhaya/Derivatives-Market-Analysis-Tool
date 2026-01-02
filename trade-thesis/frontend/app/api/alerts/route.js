// frontend/app/api/alerts/route.js
import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../backend/src/services/supabaseAdminClient";
import { getLatestPrice } from "../../../src/lib/priceService";

// helper: is price inside [bottom, top] (order-agnostic)
function isPriceInZone(price, top, bottom) {
  if (price == null || top == null || bottom == null) return false;
  const hi = Math.max(Number(top), Number(bottom));
  const lo = Math.min(Number(top), Number(bottom));
  if (Number.isNaN(hi) || Number.isNaN(lo)) return false;
  return price >= lo && price <= hi;
}

async function createZoneAlert({ userId, instrument, sessionDate, zone, price }) {
  const { data, error } = await supabaseAdmin
    .from("alerts")
    .insert({
      user_id: userId,
      instrument,
      session_date: sessionDate,
      trigger_type: "zone_enter",
      trigger_source: "zone",
      price,
      zone_top: zone.top,
      zone_bottom: zone.bottom,
      timeframe: zone.timeframe || null,
      extra: {
        message: "Price entered zone",
      },
    })
    .select()
    .single();

  if (error) {
    console.error("Error inserting alert:", error);
    return null;
  }

  return data;
}

// Run watcher for one instrument for today's date
async function runWatcherForInstrument(instrument) {
  const todayISO = new Date().toISOString().slice(0, 10);
  let createdCount = 0;

  // 1) load sessions for this instrument + date
  const { data: sessions, error: sessionsError } = await supabaseAdmin
    .from("sessions")
    .select("user_id, session_date, zones")
    .eq("instrument", instrument)
    .eq("session_date", todayISO);

  if (sessionsError) {
    console.error("Error loading sessions for watcher:", sessionsError);
    return { created: 0, error: sessionsError.message };
  }

  if (!sessions || sessions.length === 0) {
    return { created: 0, error: null };
  }

  // 2) get latest price for this instrument
  const price = await getLatestPrice(instrument);
  console.log(`Watcher (${instrument}) fake price:`, price);

  // 3) check zones in each session
  for (const session of sessions) {
    const userId = session.user_id;
    const sessionDate = session.session_date;
    const zones = session.zones || [];

    for (const zone of zones) {
      if (!zone) continue;

      const inZone = isPriceInZone(price, zone.top, zone.bottom);
      if (!inZone) continue;

      // simple spam prevention: if alert for same zone within last 5 min, skip
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();

      const { data: recentAlerts, error: alertsError } = await supabaseAdmin
        .from("alerts")
        .select("id, created_at")
        .eq("user_id", userId)
        .eq("instrument", instrument)
        .eq("session_date", sessionDate)
        .eq("trigger_type", "zone_enter")
        .eq("zone_top", zone.top)
        .eq("zone_bottom", zone.bottom)
        .gte("created_at", fiveMinutesAgo);

      if (alertsError) {
        console.error("Error checking recent alerts:", alertsError);
        continue;
      }

      if (recentAlerts && recentAlerts.length > 0) {
        // already alerted recently for this zone
        continue;
      }

      const alert = await createZoneAlert({
        userId,
        instrument,
        sessionDate,
        zone,
        price,
      });

      if (alert) {
        createdCount += 1;
      }
    }
  }

  return { created: createdCount, error: null };
}

// POST /api/alerts
// Body (optional): { instrument?: "ES" | "NQ" | ... }
// If instrument is omitted, run watcher for all default instruments.
export async function POST(request) {
  try {
    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const { instrument } = body || {};

    const instruments = instrument
      ? [instrument]
      : ["ES", "NQ", "YM", "RTY", "CL", "GC"];

    const summary = [];

    for (const inst of instruments) {
      try {
        const result = await runWatcherForInstrument(inst);
        summary.push({
          instrument: inst,
          created: result.created,
          error: result.error,
        });
      } catch (err) {
        console.error(`Watcher error for ${inst}:`, err);
        summary.push({
          instrument: inst,
          created: 0,
          error: err.message || "Unknown error",
        });
      }
    }

    const totalCreated = summary.reduce((sum, row) => sum + (row.created || 0), 0);

    return NextResponse.json(
      {
        ok: true,
        totalCreated,
        summary,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("POST /api/alerts error:", err);
    return NextResponse.json(
      { error: "Watcher failed to run.", details: err.message },
      { status: 500 }
    );
  }
}
