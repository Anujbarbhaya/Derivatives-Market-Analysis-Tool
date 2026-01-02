// frontend/app/api/context/route.js
import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../backend/src/services/supabaseAdminClient";
import { buildScenarioPayload } from "../../../../backend/src/lib/scenarioEngine";
import { buildEphemeralEvents } from "../../../../backend/src/lib/eventEngine";

function isUuid(v) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(v || "")
  );
}

// GET /api/context?userId=...&instrument=ES&sessionDate=YYYY-MM-DD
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

    // 1) Load session
    const { data: session, error } = await supabaseAdmin
      .from("sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("instrument", inst)
      .eq("session_date", sessionDate)
      .maybeSingle();

    if (error) {
      console.error("Supabase select error:", error);
      return NextResponse.json(
        { error: "Failed to load session.", details: error.message },
        { status: 500 }
      );
    }

    if (!session) {
      return NextResponse.json(
        {
          error: "Session not found.",
          lookedFor: { userId, instrument: inst, sessionDate },
        },
        { status: 404 }
      );
    }

    // 2) Scenario payload
    const scenario = buildScenarioPayload(session);
    if (!scenario?.ok) {
      return NextResponse.json(
        { error: scenario?.error || "Scenario engine failed." },
        { status: 500 }
      );
    }

    // 3) Fetch current price (non-fatal)
    let currentPrice = null;
    try {
      const origin = new URL(request.url).origin;
      const priceRes = await fetch(
        `${origin}/api/price?instrument=${encodeURIComponent(inst)}`,
        { method: "GET", cache: "no-store" }
      );
      const priceJson = await priceRes.json();
      if (priceRes.ok && priceJson?.ok) currentPrice = priceJson.price ?? null;
    } catch (e) {
      console.warn("Live price fetch failed:", e?.message || e);
    }

    // 4) Ephemeral events
    const events = buildEphemeralEvents({
      scenario,
      currentPrice,
    });

    return NextResponse.json(
      { ...scenario, currentPrice, events },
      { status: 200 }
    );
  } catch (err) {
    console.error("GET /api/context error:", err);
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}
