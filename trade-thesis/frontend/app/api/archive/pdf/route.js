// frontend/app/api/archive/pdf/route.js
import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../backend/src/services/supabaseAdminClient";
import { generatePDFBuffer } from "../../../../src/lib/pdfGenerator";

// GET /api/archive/pdf?id=ARCHIVED_SESSION_ID
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "id is required." },
        { status: 400 }
      );
    }

    // Load the archived session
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

    // Generate PDF buffer
    const pdfBuffer = await generatePDFBuffer(snapshot, label);

    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="trade-thesis-${archived.instrument}-${archived.session_date}.pdf"`,
      },
    });
  } catch (err) {
    console.error("GET /api/archive/pdf error:", err);
    return NextResponse.json(
      { error: "PDF generation failed." },
      { status: 500 }
    );
  }
}
