// frontend/app/api/pdf/route.js

import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../backend/src/services/supabaseAdminClient";
import { generatePDFBuffer } from "../../../src/lib/pdfGenerator";

// Supports BOTH:
// 1) /api/pdf?id=ARCHIVED_SESSION_ID
// 2) /api/pdf?userId=&instrument=&sessionDate=YYYY-MM-DD
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);

    const id = searchParams.get("id");

    const userId = searchParams.get("userId");
    const instrument = searchParams.get("instrument");
    const sessionDate =
      searchParams.get("sessionDate") || searchParams.get("session_date");

    // =========================================================
    // MODE 1: archived_sessions (by id)
    // =========================================================
    if (id) {
      const { data: archived, error } = await supabaseAdmin
        .from("archived_sessions")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (error) {
        console.error("Error loading archived session for PDF:", error);
        return NextResponse.json(
          { error: "Failed to load archived session.", details: error.message },
          { status: 500 }
        );
      }

      if (!archived) {
        return NextResponse.json(
          { error: "Archived session not found." },
          { status: 404 }
        );
      }

      const snapshot = archived.snapshot || {};
      const label =
        archived.label ||
        `${archived.instrument || ""} ${archived.session_date || ""}`;

      const pdfBuffer = await generatePDFBuffer(snapshot, label);

      return new NextResponse(pdfBuffer, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="trade-thesis-${archived.instrument}-${archived.session_date}.pdf"`,
        },
      });
    }

    // =========================================================
    // MODE 2: sessions (by user + instrument + date)
    // =========================================================
    if (!userId || !instrument || !sessionDate) {
      return NextResponse.json(
        {
          error:
            "Provide either ?id=ARCHIVED_SESSION_ID OR ?userId=&instrument=&sessionDate=",
        },
        { status: 400 }
      );
    }

    const inst = instrument.trim().toUpperCase();

    // --- Attempt 1: exact date match (DATE column) ---
    let { data: session, error } = await supabaseAdmin
      .from("sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("instrument", inst)
      .eq("session_date", sessionDate)
      .maybeSingle();

    if (error) {
      console.error("Error loading session for PDF (exact):", error);
      return NextResponse.json(
        { error: "Failed to load session.", details: error.message },
        { status: 500 }
      );
    }

    // --- Attempt 2: date-range match (TIMESTAMP column) ---
    if (!session) {
      const start = `${sessionDate}T00:00:00.000Z`;

      const d = new Date(`${sessionDate}T00:00:00.000Z`);
      d.setUTCDate(d.getUTCDate() + 1);
      const end = d.toISOString();

      const fallback = await supabaseAdmin
        .from("sessions")
        .select("*")
        .eq("user_id", userId)
        .eq("instrument", inst)
        .gte("session_date", start)
        .lt("session_date", end)
        .order("session_date", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (fallback.error) {
        console.error("Error loading session for PDF (range):", fallback.error);
        return NextResponse.json(
          { error: "Failed to load session.", details: fallback.error.message },
          { status: 500 }
        );
      }

      session = fallback.data || null;
    }

    // --- Not found: return helpful debug info ---
    if (!session) {
      const recent = await supabaseAdmin
        .from("sessions")
        .select("id, instrument, session_date")
        .eq("user_id", userId)
        .order("session_date", { ascending: false })
        .limit(10);

      return NextResponse.json(
        {
          error: "Session not found.",
          lookedFor: {
            userId,
            instrument: inst,
            sessionDate,
          },
          recentSessionsForUser: recent.data || [],
        },
        { status: 404 }
      );
    }

    // =========================================================
    // Generate PDF
    // =========================================================
    const snapshot = session.snapshot ?? session;
    const label = `${inst} ${sessionDate}`;

    const pdfBuffer = await generatePDFBuffer(snapshot, label);

    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="trade-thesis-${inst}-${sessionDate}.pdf"`,
      },
    });
  } catch (err) {
    console.error("GET /api/pdf error:", err);
    return NextResponse.json(
      { error: "PDF generation failed." },
      { status: 500 }
    );
  }
}
