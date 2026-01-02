// frontend/app/api/price/route.js
import { NextResponse } from "next/server";
import { getLatestPrice } from "../../../src/lib/priceService";

// GET /api/price?instrument=ES
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const instrument = searchParams.get("instrument");

    if (!instrument) {
      return NextResponse.json(
        { ok: false, error: "instrument is required" },
        { status: 400 }
      );
    }

    const inst = String(instrument).trim().toUpperCase();
    const price = await getLatestPrice(inst);

    return NextResponse.json(
      { ok: true, instrument: inst, price },
      { status: 200 }
    );
  } catch (err) {
    console.error("GET /api/price error:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch price" },
      { status: 500 }
    );
  }
}
