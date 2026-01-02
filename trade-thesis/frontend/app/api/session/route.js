// frontend/app/api/session/route.js
import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../backend/src/services/supabaseAdminClient";

// --- helpers ---
function normalizeNumber(v) {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeYesterdayValueArea(yva) {
  // Allow null/undefined = not set
  if (yva == null) return null;

  // If they accidentally send an empty string, treat as null
  if (typeof yva === "string" && yva.trim() === "") return null;

  // Must be an object with hva/lva/poc keys (numbers or null)
  if (typeof yva !== "object") return { __invalid: true };

  const hva = normalizeNumber(yva.hva);
  const lva = normalizeNumber(yva.lva);
  const poc = normalizeNumber(yva.poc);

  // If all three are null, treat it as "not set"
  if (hva == null && lva == null && poc == null) return null;

  return { hva, lva, poc };
}

function normalizeInstrument(instrument) {
  return String(instrument || "").trim().toUpperCase();
}

// POST /api/session
// Body: {
//   userId, instrument, sessionDate,
//   normalValueAreas, compositeValueAreas, yesterdayValueArea,
//   biggerTimeframeLevels, zones, tradePlan
// }
export async function POST(request) {
  try {
    const body = await request.json();

    const {
      userId,
      instrument,
      sessionDate,
      normalValueAreas,
      compositeValueAreas,
      yesterdayValueArea, // ✅
      biggerTimeframeLevels,
      zones,
      tradePlan,
    } = body || {};

    if (!userId || !instrument || !sessionDate) {
      return NextResponse.json(
        { error: "userId, instrument, and sessionDate are required." },
        { status: 400 }
      );
    }

    const inst = normalizeInstrument(instrument);

    // ✅ normalize + validate yesterday VA
    const yvaNormalized = normalizeYesterdayValueArea(yesterdayValueArea);
    if (yvaNormalized && yvaNormalized.__invalid) {
      return NextResponse.json(
        {
          error:
            "yesterdayValueArea must be an object like { hva, lva, poc } or null.",
          gotType: typeof yesterdayValueArea,
        },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("sessions")
      .upsert(
        {
          user_id: userId,
          instrument: inst,
          session_date: sessionDate,

          normal_value_areas: normalValueAreas ?? [],
          composite_value_areas: compositeValueAreas ?? [],

          // ✅ stored separately as semantic category
          yesterday_value_area: yvaNormalized ?? null,

          bigger_timeframe_levels: biggerTimeframeLevels ?? [],
          zones: zones ?? [],
          trade_plan: tradePlan ?? "",
        },
        { onConflict: "user_id,instrument,session_date" }
      )
      .select()
      .single();

    if (error) {
      console.error("Supabase upsert error:", error);
      return NextResponse.json(
        { error: "Failed to save session.", details: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, session: data }, { status: 200 });
  } catch (err) {
    console.error("POST /api/session error:", err);
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }
}

// GET /api/session?userId=...&instrument=ES&sessionDate=2025-12-03
// (also supports session_date param)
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

    const inst = normalizeInstrument(instrument);

    const { data, error } = await supabaseAdmin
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

    return NextResponse.json({ ok: true, session: data || null }, { status: 200 });
  } catch (err) {
    console.error("GET /api/session error:", err);
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}
