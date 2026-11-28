// Gemini structured-output call. The model may ONLY return resource ids from
// the shortlist enum; it never invents ids, URLs, or gives rulings. Pure logic
// with injectable fetch so tests can stub it.
import type { AiPlanResult, Profile, ShortlistItem } from "./types";

export interface GeminiOptions {
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface GeminiError extends Error {
  kind: "http" | "not_found" | "timeout" | "invalid_response" | "no_candidates";
  status?: number;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta";

function geminiError(kind: GeminiError["kind"], message: string, status?: number): GeminiError {
  const err = new Error(message) as GeminiError;
  err.kind = kind;
  err.status = status;
  return err;
}

/** Build the prompt (codes only, no free text, no identity labels). */
export function buildPrompt(profile: Profile, shortlist: ShortlistItem[]): string {
  const shortlistJson = JSON.stringify(
    shortlist.map((s) => ({
      id: s.resourceId,
      title: s.title,
      summary: s.summary,
      format: s.format,
      level: s.level,
      estHours: s.estHours,
      topics: s.topics,
      teachesSkills: s.teachesSkills,
    })),
    null,
    2,
  );

  return [
    "You are a librarian selecting and ordering existing Islamic learning resources for a learner.",
    "",
    "HARD RULES:",
    "1. You may ONLY return resource ids that appear in the SHORTLIST below. Never invent an id, a URL, or a title.",
    "2. Do NOT give religious rulings, fatwas, or personal advice. Only pick and order resources, and write a one-line neutral 'why this' note for each (e.g. 'covers the basics of wudu').",
    "3. Order the steps so they build on each other: prerequisites first.",
    "4. Keep the total plan within the learner's weekly time budget where possible.",
    "",
    "PROFILE (codes only — no personal data):",
    `- goal: ${profile.goal}`,
    `- skills already known: ${profile.skills.join(", ") || "(none)"}`,
    `- language: ${profile.language}`,
    `- minutes per week: ${profile.minutesPerWeek}`,
    `- preferred formats: ${profile.formats.join(", ")}`,
    `- tradition: ${profile.tradition ?? "general"}`,
    `- support first: ${profile.supportFirst ? "yes (put human support resources first)" : "no"}`,
    `- region: ${profile.region ?? "not specified"}`,
    "",
    "SHORTLIST (choose only from these ids):",
    shortlistJson,
  ].join("\n");
}

/**
 * Build the responseSchema. `resourceIds` becomes an enum so the model is
 * structurally prevented from returning anything outside the shortlist.
 */
export function buildResponseSchema(resourceIds: string[]): Record<string, unknown> {
  const idEnum = { type: "string", enum: resourceIds };
  return {
    type: "object",
    properties: {
      steps: {
        type: "array",
        items: {
          type: "object",
          properties: {
            resourceId: idEnum,
            reason: { type: "string" },
          },
          required: ["resourceId", "reason"],
        },
      },
      person: {
        type: "object",
        properties: {
          resourceId: idEnum,
          reason: { type: "string" },
        },
        required: ["resourceId", "reason"],
      },
    },
    required: ["steps"],
  };
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
}

export async function callGemini(
  profile: Profile,
  shortlist: ShortlistItem[],
  opts: GeminiOptions,
): Promise<AiPlanResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const resourceIds = shortlist.map((s) => s.resourceId);

  const body = {
    contents: [
      {
        role: "user",
        parts: [{ text: buildPrompt(profile, shortlist) }],
      },
    ],
    generationConfig: {
      temperature: 0,
      responseMimeType: "application/json",
      responseSchema: buildResponseSchema(resourceIds),
    },
  };

  let resp: Response;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      resp = await fetchImpl(
        `${ENDPOINT}/models/${encodeURIComponent(opts.model)}:generateContent?key=${encodeURIComponent(opts.apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        },
      );
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      throw geminiError("timeout", `Gemini call timed out after ${timeoutMs}ms`);
    }
    throw geminiError("http", `Gemini network error: ${(e as Error).message}`);
  }

  if (resp.status === 404) {
    throw geminiError(
      "not_found",
      `Gemini model "${opts.model}" returned 404 — the model is not available to this key. Check current Google docs and set GEMINI_MODEL.`,
      resp.status,
    );
  }

  if (!resp.ok) {
    const text = await safeText(resp);
    throw geminiError("http", `Gemini HTTP ${resp.status}: ${text.slice(0, 300)}`, resp.status);
  }

  let json: GeminiResponse;
  try {
    json = (await resp.json()) as GeminiResponse;
  } catch {
    throw geminiError("invalid_response", "Gemini returned non-JSON");
  }

  const parts = json.candidates?.[0]?.content?.parts;
  const text = parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text) {
    throw geminiError("no_candidates", "Gemini returned no text content");
  }

  try {
    return JSON.parse(text) as AiPlanResult;
  } catch {
    throw geminiError("invalid_response", "Gemini returned unparseable structured output");
  }
}

async function safeText(resp: Response): Promise<string> {
  try {
    return await resp.text();
  } catch {
    return "";
  }
}
