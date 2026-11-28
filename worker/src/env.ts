// Worker environment (bindings + secrets). Secrets are read at request time,
// never logged, never returned.
export interface Env {
  PLAN_CACHE?: KVNamespace;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_ENABLED?: string;
  EMAIL_ENABLED?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
  TURNSTILE_SECRET_KEY?: string;
  GITHUB_TOKEN?: string;
  GITHUB_REPO?: string;
  ALLOWED_ORIGIN?: string;
}

export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_ORIGIN = "https://startlearningislam.com";
export const DEFAULT_REPO = "Stacckz/startlearningislam";

export function flag(v: string | undefined): boolean {
  return v === "true" || v === "1";
}

export function modelName(env: Env): string {
  return (env.GEMINI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
}
