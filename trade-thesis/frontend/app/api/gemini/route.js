// frontend/app/api/gemini/route.js
import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../backend/src/services/supabaseAdminClient";
import { buildGeminiPromptFromScenario } from "../../../../backend/src/lib/geminiPromptBuilder";

function isUuid(v) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(v || "")
  );
}

// GET /api/gemini?userId=...&instrument=ES&sessionDate=YYYY-MM-DD
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const instrument = searchParams.get("instrument");
    const sessionDate =
      searchParams.get("sessionDate") || searchParams.get("session_date");

    if (!userId || !instrument || !sessionDate) {
      return NextResponse.json(
        { error: "userId, instrument, and sessionDate are required." },
        { status: 400 }
      );
    }

    if (!isUuid(userId)) {
      return NextResponse.json(
        { error: "userId must be a valid UUID." },
        { status: 400 }
      );
    }

    const inst = String(instrument).trim().toUpperCase();

    // 1) Load context (single source of truth: scenario + currentPrice + events)
    const origin = new URL(request.url).origin;
    const ctxRes = await fetch(
      `${origin}/api/context?userId=${encodeURIComponent(
        userId
      )}&instrument=${encodeURIComponent(inst)}&sessionDate=${encodeURIComponent(
        sessionDate
      )}`,
      { method: "GET", cache: "no-store" }
    );

    const scenario = await ctxRes.json();

    if (!ctxRes.ok || !scenario?.ok) {
      return NextResponse.json(
        {
          error: "Failed to load context.",
          details: scenario?.error || "Unknown error",
        },
        { status: ctxRes.status || 500 }
      );
    }

    const currentPrice = scenario.currentPrice ?? null;
    const events = Array.isArray(scenario.events) ? scenario.events : [];

    // 2) Load persisted alerts (history)
    let alertEvents = [];
    try {
      const { data: alerts, error: alertsError } = await supabaseAdmin
        .from("alerts")
        .select("*")
        .eq("user_id", userId)
        .eq("instrument", inst)
        .order("created_at", { ascending: false })
        .limit(25);

      if (!alertsError && Array.isArray(alerts)) {
        alertEvents = alerts;
      }
    } catch (e) {
      console.warn("Alerts load failed:", e?.message || e);
    }

    // 3) Build prompt
    const prompt = buildGeminiPromptFromScenario(scenario, {
      currentPrice,
      alertEvents,
      options: {
        style: "structured",
        verbosity: "detailed",
        audience: "trader",
      },
    });

    return NextResponse.json(
      {
        ok: true,
        currentPrice,
        eventsCount: events.length,
        alertEventsCount: alertEvents.length,
        prompt,
        scenario,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("GET /api/gemini error:", err);
    return NextResponse.json(
      { error: "Invalid request.", details: err?.message || String(err) },
      { status: 400 }
    );
  }
}
