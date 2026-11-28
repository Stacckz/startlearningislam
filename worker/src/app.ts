// Hono app + route handlers. All input is untrusted; no free text reaches the
// model; no personal data is logged.
import { Hono } from "hono";
import { buildIndex, placeholderHostIds } from "./logic/config";
import { buildPlan } from "./logic/plan";
import {
  EmailRequestSchema,
  ReportRequestSchema,
} from "./logic/schema";
import { planId, profileKey } from "./logic/hash";
import { createCache, PLAN_CACHE_TTL_SECONDS } from "./cache";
import { verifyTurnstile } from "./turnstile";
import { sendPlanEmail } from "./email";
import { createIssue, sanitizeNote } from "./report";
import { DEFAULT_ORIGIN, DEFAULT_REPO, flag, modelName } from "./env";
import type { Env } from "./env";
import type { LibraryIndex, PlanResponse, Profile } from "./logic/types";

const MAX_BODY_BYTES = 64 * 1024;

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
};

function isAllowedOrigin(origin: string | null | undefined, allowed: string): boolean {
  if (!origin) return false;
  if (origin === allowed) return true;
  // Local dev origins (any localhost/127.0.0.1 port).
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

type HttpStatus = 400 | 404 | 413 | 415 | 429 | 500 | 502 | 503;

class HttpError extends Error {
  status: HttpStatus;
  code: string;
  constructor(status: HttpStatus, code: string, message?: string) {
    super(message ?? code);
    this.status = status;
    this.code = code;
  }
}

async function readJson(req: Request): Promise<unknown> {
  const ct = req.headers.get("content-type") ?? "";
  if (!ct.toLowerCase().includes("application/json")) {
    throw new HttpError(415, "content_type", "Content-Type must be application/json");
  }
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new HttpError(413, "body_too_large");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "invalid_json");
  }
}

/** In-memory sliding-window rate limiter. Per-isolate (best-effort); see docs. */
function makeRateLimiter() {
  const buckets = new Map<string, number[]>();
  return function allow(key: string, windowMs: number, max: number): boolean {
    const now = Date.now();
    const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (hits.length >= max) {
      buckets.set(key, hits);
      return false;
    }
    hits.push(now);
    buckets.set(key, hits);
    return true;
  };
}

export interface AppDeps {
  env: Env;
  index?: LibraryIndex;
}

export function createApp(deps: AppDeps): Hono {
  const { env } = deps;
  const index = deps.index ?? buildIndex();
  const allow = makeRateLimiter();
  const allowedOrigin = (env.ALLOWED_ORIGIN || DEFAULT_ORIGIN).trim();

  // Production safety guard: refuse to serve placeholder hosts.
  if (flag(env.PRODUCTION)) {
    const bad = placeholderHostIds(index);
    if (bad.length > 0) {
      throw new Error(
        `PRODUCTION guard: placeholder hosts must not be served: ${bad.join(", ")}`,
      );
    }
  }

  const app = new Hono();

  // CORS + security headers on every response.
  app.use("*", async (c, next) => {
    const origin = c.req.header("origin");
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
      c.header(k, v);
    }
    c.header("Cache-Control", "no-store");
    // Do not index until explicitly enabled.
    if (!flag(env.INDEXING_ENABLED)) {
      c.header("X-Robots-Tag", "noindex");
    }
    if (isAllowedOrigin(origin, allowedOrigin)) {
      c.header("Access-Control-Allow-Origin", origin!);
      c.header("Vary", "Origin");
      c.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      c.header("Access-Control-Allow-Headers", "Content-Type");
      c.header("Access-Control-Max-Age", "86400");
    }
    if (c.req.method === "OPTIONS") {
      return c.body(null, 204);
    }
    await next();
  });

  app.onError((err, c) => {
    if (err instanceof HttpError) {
      return c.json({ error: err.code }, err.status);
    }
    console.error("unhandled_error", err instanceof Error ? err.message : String(err));
    return c.json({ error: "internal_error" }, 500);
  });

  app.get("/api/health", (c) => {
    return c.json({
      ok: true,
      niche: index.niche,
      libraryVersion: index.version,
      activeResources: index.active.length,
      aiEnabled: flag(env.GEMINI_ENABLED) && !!env.GEMINI_API_KEY,
      emailEnabled: flag(env.EMAIL_ENABLED) && !!env.RESEND_API_KEY,
      model: modelName(env),
    });
  });

  app.post("/api/plan", async (c) => {
    const body = await readJson(c.req.raw);
    // Validate against enums built from constants/goals/skills; .strict()
    // rejects unknown codes and extra fields. No free text, no identity labels.
    const parsed = index.profileSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "invalid_request", details: parsed.error.issues }, 400);
    }
    const profile = parsed.data as Profile;

    const key = planId(profileKey(profile), index.version);
    const cache = createCache(env.PLAN_CACHE);
    const cached = await cache.get(key);
    if (cached) {
      try {
        return c.json(JSON.parse(cached) as PlanResponse);
      } catch {
        // Fall through and rebuild.
      }
    }

    const plan = await buildPlan({
      index,
      profile,
      ai: {
        enabled: flag(env.GEMINI_ENABLED),
        apiKey: env.GEMINI_API_KEY,
        model: modelName(env),
      },
      onAiError: (kind, message) => {
        console.warn(`[gemini:${kind}] ${message}`);
      },
    });

    await cache.put(key, JSON.stringify(plan), PLAN_CACHE_TTL_SECONDS);
    return c.json(plan);
  });

  app.post("/api/email", async (c) => {
    if (!flag(env.EMAIL_ENABLED)) {
      return c.json({ error: "email_disabled" }, 503);
    }
    const body = await readJson(c.req.raw);
    const parsed = EmailRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "invalid_request", details: parsed.error.issues }, 400);
    }
    const { email, profile, planId: pid, turnstileToken } = parsed.data;

    if (!env.TURNSTILE_SECRET_KEY) {
      return c.json({ error: "turnstile_not_configured" }, 503);
    }
    const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
    const human = await verifyTurnstile(turnstileToken, env.TURNSTILE_SECRET_KEY, ip);
    if (!human) {
      return c.json({ error: "turnstile_failed" }, 400);
    }

    if (!allow(`ip:${ip}`, 60 * 60 * 1000, 5)) {
      return c.json({ error: "rate_limited" }, 429);
    }
    if (!allow(`email:${email.toLowerCase()}`, 24 * 60 * 60 * 1000, 3)) {
      return c.json({ error: "rate_limited" }, 429);
    }

    let plan: PlanResponse | null = null;
    if (profile) {
      const validProfile = index.profileSchema.safeParse(profile);
      if (!validProfile.success) {
        return c.json({ error: "unknown_profile" }, 400);
      }
      plan = await buildPlan({
        index,
        profile: validProfile.data as Profile,
        ai: {
          enabled: flag(env.GEMINI_ENABLED),
          apiKey: env.GEMINI_API_KEY,
          model: modelName(env),
        },
      });
    } else if (pid) {
      const cached = await createCache(env.PLAN_CACHE).get(pid);
      if (!cached) {
        return c.json({ error: "plan_not_found" }, 404);
      }
      try {
        plan = JSON.parse(cached) as PlanResponse;
      } catch {
        return c.json({ error: "plan_not_found" }, 404);
      }
    }

    if (!plan) {
      return c.json({ error: "invalid_request" }, 400);
    }

    if (!env.RESEND_API_KEY || !env.RESEND_FROM) {
      return c.json({ error: "email_not_configured" }, 503);
    }
    try {
      await sendPlanEmail(env.RESEND_API_KEY, env.RESEND_FROM, email, plan);
    } catch (e) {
      console.error("resend_error", e instanceof Error ? e.message : String(e));
      return c.json({ error: "email_failed" }, 502);
    }

    return c.json({ ok: true });
  });

  app.post("/api/report", async (c) => {
    const body = await readJson(c.req.raw);
    const parsed = ReportRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "invalid_request", details: parsed.error.issues }, 400);
    }
    const { resourceId, reason, note, turnstileToken } = parsed.data;

    if (!env.TURNSTILE_SECRET_KEY) {
      return c.json({ error: "turnstile_not_configured" }, 503);
    }
    const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
    const human = await verifyTurnstile(turnstileToken, env.TURNSTILE_SECRET_KEY, ip);
    if (!human) {
      return c.json({ error: "turnstile_failed" }, 400);
    }
    if (!allow(`report:${ip}`, 10 * 60 * 1000, 10)) {
      return c.json({ error: "rate_limited" }, 429);
    }

    const resource = index.byId.get(resourceId);
    if (!resource) {
      return c.json({ error: "unknown_resource" }, 404);
    }

    if (!env.GITHUB_TOKEN) {
      return c.json({ error: "reporting_not_configured" }, 503);
    }
    const repo = (env.GITHUB_REPO || DEFAULT_REPO).trim();
    const sanitized = note ? sanitizeNote(note) : undefined;
    const result = await createIssue(env.GITHUB_TOKEN, repo, reason, resource, sanitized);

    if ("error" in result) {
      return c.json({ error: "github_error", status: result.status, detail: result.error }, 502);
    }
    return c.json({ ok: true, issue: result.html_url });
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));

  return app;
}
