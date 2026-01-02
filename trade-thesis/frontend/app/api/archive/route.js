// frontend/app/api/archive/route.js
import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../backend/src/services/supabaseAdminClient";

function normalizeInstrument(instrument) {
  return String(instrument || "").trim().toUpperCase();
}

// POST /api/archive
// Body: { userId, instrument, sessionDate, label }
export async function POST(request) {
  try {
    const body = await request.json();
    const { userId, instrument, sessionDate, label } = body || {};

    if (!userId || !instrument || !sessionDate) {
      return NextResponse.json(
        { error: "userId, instrument, and sessionDate are required." },
        { status: 400 }
      );
    }

    const inst = normalizeInstrument(instrument);
    const cleanLabel =
      typeof label === "string" && label.trim().length > 0 ? label.trim() : null;

    // 1) Load the current session from sessions table
    const { data: session, error: sessionError } = await supabaseAdmin
      .from("sessions")
      .select(
        "normal_value_areas, composite_value_areas, yesterday_value_area, bigger_timeframe_levels, zones, trade_plan"
      )
      .eq("user_id", userId)
      .eq("instrument", inst)
      .eq("session_date", sessionDate)
      .maybeSingle();

    if (sessionError) {
      console.error("Error loading session for archive:", sessionError);
      return NextResponse.json(
        {
          error: "Failed to load session to archive.",
          details: sessionError.message,
        },
        { status: 500 }
      );
    }

    if (!session) {
      return NextResponse.json(
        {
          error: "No session found to archive for this user/instrument/date.",
          lookedFor: { userId, instrument: inst, sessionDate },
        },
        { status: 404 }
      );
    }

    // 2) Build snapshot payload (snake_case for consistency with PDF & DB)
    const snapshot = {
      instrument: inst,
      session_date: sessionDate,

      normal_value_areas: session.normal_value_areas ?? [],
      composite_value_areas: session.composite_value_areas ?? [],

      // ✅ NEW
      yesterday_value_area: session.yesterday_value_area ?? null,

      bigger_timeframe_levels: session.bigger_timeframe_levels ?? [],
      zones: session.zones ?? [],
      trade_plan: session.trade_plan ?? "",
    };

    // 3) Insert a row in archived_sessions
    const { data: archived, error: archiveError } = await supabaseAdmin
      .from("archived_sessions")
      .insert({
        user_id: userId,
        instrument: inst,
        session_date: sessionDate,
        label: cleanLabel,
        snapshot,
      })
      .select()
      .single();

    if (archiveError) {
      console.error("Error inserting archived session:", archiveError);
      return NextResponse.json(
        { error: "Failed to archive session.", details: archiveError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, archived }, { status: 200 });
  } catch (err) {
    console.error("POST /api/archive error:", err);
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }
}

// GET /api/archive?userId=...&instrument=ES (instrument optional)
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const instrument = searchParams.get("instrument");

    if (!userId) {
      return NextResponse.json({ error: "userId is required." }, { status: 400 });
    }

    let query = supabaseAdmin
      .from("archived_sessions")
      .select("*")
      .eq("user_id", userId);

    if (instrument) {
      const inst = normalizeInstrument(instrument);
      query = query.eq("instrument", inst);
    }

    // newest first
    const { data, error } = await query
      .order("session_date", { ascending: false })
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error loading archived sessions:", error);
      return NextResponse.json(
        { error: "Failed to load archived sessions.", details: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, archived: data || [] }, { status: 200 });
  } catch (err) {
    console.error("GET /api/archive error:", err);
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}
