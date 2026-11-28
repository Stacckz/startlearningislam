// Deterministic string hashing for cache keys. FNV-1a (32-bit) is plenty here:
// these hashes are cache keys, not security tokens. Never used for auth.

export function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    // FNV-1a multiply (32-bit, using Math.imul for speed + correctness)
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function hashHex(input: string): string {
  return fnv1a(input).toString(16).padStart(8, "0");
}

/**
 * Stable library version string: a hash of the serialized library contents.
 * Changes whenever the library changes, so cached plans are invalidated.
 */
export function libraryVersion(serializedLibrary: string): string {
  return hashHex(serializedLibrary);
}

/**
 * Stable plan id: a hash of the normalized profile plus the library version.
 * Same profile + same library => same planId (cacheable). Deterministic.
 */
export function planId(profileKey: string, version: string): string {
  return hashHex(`${profileKey}|${version}`);
}

/** Canonical, order-stable serialization of a profile for cache keying. */
export function profileKey(p: {
  niche: string;
  goal: string;
  skills: string[];
  language: string;
  minutesPerWeek: number;
  formats: string[];
  tradition?: string;
  supportFirst?: boolean;
  region?: string;
}): string {
  const skills = [...p.skills].sort().join(",");
  const formats = [...p.formats].sort().join(",");
  return JSON.stringify([
    p.niche,
    p.goal,
    skills,
    p.language,
    p.minutesPerWeek,
    formats,
    p.tradition ?? "",
    p.supportFirst ? "1" : "",
    p.region ?? "",
  ]);
}
