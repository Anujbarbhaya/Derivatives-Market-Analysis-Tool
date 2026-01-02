// frontend/app/api/analyze/route.js
import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../backend/src/services/supabaseAdminClient";
import { buildGeminiPromptFromScenario } from "../../../../backend/src/lib/geminiPromptBuilder";
import { runGemini } from "../../../../backend/src/services/geminiClient";

export const runtime = "nodejs";

function isUuid(v) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(v || "")
  );
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);

  const userId = searchParams.get("userId");
  const instrument = searchParams.get("instrument");
  const sessionDate =
    searchParams.get("sessionDate") || searchParams.get("session_date");

  const includePrompt = searchParams.get("includePrompt") === "1";
  const includeScenario = searchParams.get("includeScenario") === "1";
  const includeRaw = searchParams.get("includeRaw") === "1";

  try {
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

    const inst = instrument.trim().toUpperCase();

    // 1) Load scenario context
    const origin = new URL(request.url).origin;
    const ctxRes = await fetch(
      `${origin}/api/context?userId=${encodeURIComponent(
        userId
      )}&instrument=${encodeURIComponent(inst)}&sessionDate=${encodeURIComponent(
        sessionDate
      )}`,
      { cache: "no-store" }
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

    // 2) Load persisted alerts
    let alertEvents = [];
    try {
      const { data } = await supabaseAdmin
        .from("alerts")
        .select("*")
        .eq("user_id", userId)
        .eq("instrument", inst)
        .order("created_at", { ascending: false })
        .limit(25);

      if (Array.isArray(data)) alertEvents = data;
    } catch {}

    // 3) Build Gemini prompt
    const prompt = buildGeminiPromptFromScenario(scenario, {
      currentPrice,
      alertEvents,
      options: {
        style: "structured",
        verbosity: "detailed",
        audience: "trader",
      },
    });

    // 4) Run Gemini
    const analysis = await runGemini(prompt);

    const response = {
      ok: true,
      currentPrice,
      eventsCount: events.length,
      alertEventsCount: alertEvents.length,
      analysis,
    };

    if (includePrompt) response.prompt = prompt;
    if (includeScenario) response.scenario = scenario;

    return NextResponse.json(response, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error: "Analyze request failed.",
        details: err?.message || String(err),
        ...(includeRaw && err?.raw
          ? { raw: String(err.raw).slice(0, 8000) }
          : {}),
      },
      { status: 500 }
    );
  }
}
