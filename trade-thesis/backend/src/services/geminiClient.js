// backend/src/services/geminiClient.js
import { GoogleGenerativeAI } from "@google/generative-ai";

const MODEL_NAME = process.env.GEMINI_MODEL || "gemini-1.5-flash";
const TEMPERATURE = 0.2;
const MAX_OUTPUT_TOKENS = 4096;

function requireEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable: ${name}`);
  return v;
}

const genAI = new GoogleGenerativeAI(requireEnv("GEMINI_API_KEY"));

function stripCodeFences(text) {
  return String(text || "")
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/^```/i, "")
    .replace(/```$/i, "")
    .trim();
}

function extractFirstJsonBlock(raw) {
  const s = String(raw || "");
  const firstObj = s.indexOf("{");
  const firstArr = s.indexOf("[");

  if (firstObj === -1 && firstArr === -1) return null;

  let start, openChar;
  if (firstObj !== -1 && firstArr !== -1) {
    start = Math.min(firstObj, firstArr);
    openChar = start === firstObj ? "{" : "[";
  } else if (firstObj !== -1) {
    start = firstObj;
    openChar = "{";
  } else {
    start = firstArr;
    openChar = "[";
  }

  const closeChar = openChar === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < s.length; i++) {
    const ch = s[i];

    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === openChar) depth++;
    if (ch === closeChar) depth--;

    if (depth === 0) return s.slice(start, i + 1);
  }

  return null;
}

async function callGemini(prompt) {
  const model = genAI.getGenerativeModel({
    model: MODEL_NAME,
    generationConfig: {
      temperature: TEMPERATURE,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    },
  });

  const result = await model.generateContent(prompt);
  return result?.response?.text?.() || "";
}

function tryParseJson(raw) {
  const cleaned = stripCodeFences(raw);

  try {
    return { ok: true, json: JSON.parse(cleaned) };
  } catch {}

  const extracted =
    extractFirstJsonBlock(cleaned) || extractFirstJsonBlock(raw);

  if (extracted) {
    try {
      return { ok: true, json: JSON.parse(extracted) };
    } catch {}
  }

  return { ok: false, cleaned };
}

/**
 * Run Gemini and return parsed JSON.
 * Includes ONE automatic repair attempt if output is partial.
 */
export async function runGemini(prompt) {
  if (!prompt || typeof prompt !== "string") {
    throw new Error("Gemini prompt must be a non-empty string.");
  }

  let raw = "";
  try {
    raw = await callGemini(prompt);
    if (!raw) throw new Error("Empty Gemini response.");
  } catch (err) {
    throw new Error(`Failed to call Gemini. ${err?.message || ""}`.trim());
  }

  const parsed = tryParseJson(raw);
  if (parsed.ok) return parsed.json;

  // ---- repair attempt ----
  const repairPrompt = `
You must output STRICT JSON ONLY.
Return exactly one complete JSON object matching the original instructions.

ORIGINAL INSTRUCTIONS:
${prompt.slice(0, 6000)}

PARTIAL / INVALID JSON:
${parsed.cleaned.slice(0, 6000)}
`.trim();

  let repairRaw = "";
  try {
    repairRaw = await callGemini(repairPrompt);
  } catch {
    const e = new Error("Gemini response was not valid JSON.");
    e.raw = raw;
    throw e;
  }

  const repaired = tryParseJson(repairRaw);
  if (repaired.ok) return repaired.json;

  const err = new Error("Gemini response was not valid JSON.");
  err.raw = repairRaw || raw;
  throw err;
}
