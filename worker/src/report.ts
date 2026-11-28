// Report endpoint: create a GitHub issue from a user report. The resource's
// title/url come from the library, never from user input. The note is sanitized.
import type { Resource } from "./logic/types";

const API = "https://api.github.com";

/** Strip HTML tags and control chars, collapse whitespace, cap length. */
export function sanitizeNote(input: string, maxLength = 1000): string {
  return input
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

export function buildIssueTitle(reason: "broken-link" | "correction", resource: Resource): string {
  const kind = reason === "broken-link" ? "broken-link" : "correction";
  return `[${kind}] ${resource.title} (${resource.id})`;
}

export function buildIssueBody(
  reason: "broken-link" | "correction",
  resource: Resource,
  note: string | undefined,
): string {
  const lines = [
    `**Resource:** ${resource.title}`,
    `**ID:** \`${resource.id}\``,
    `**URL:** ${resource.url}`,
    `**Report type:** ${reason === "broken-link" ? "broken link" : "correction"}`,
    "",
  ];
  if (note) {
    lines.push("**Note from reporter:**");
    lines.push("");
    lines.push(note);
    lines.push("");
  }
  lines.push("---");
  lines.push("_Submitted via the /api/report endpoint. Review and update `library/resources.json`._");
  return lines.join("\n");
}

export async function createIssue(
  token: string,
  repo: string,
  reason: "broken-link" | "correction",
  resource: Resource,
  note: string | undefined,
): Promise<{ html_url: string } | { error: string; status?: number }> {
  const payload = {
    title: buildIssueTitle(reason, resource),
    body: buildIssueBody(reason, resource, note),
    labels: [reason],
  };

  let resp = await fetch(`${API}/repos/${encodeURIComponent(repo)}/issues`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "startlearningislam-report",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  // If the label doesn't exist yet, GitHub returns 422 — retry without labels.
  if (resp.status === 422) {
    const retry = { ...payload, labels: [] };
    resp = await fetch(`${API}/repos/${encodeURIComponent(repo)}/issues`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "startlearningislam-report",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(retry),
    });
  }

  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    return { error: `GitHub API ${resp.status}: ${text.slice(0, 300)}`, status: resp.status };
  }

  const data = (await resp.json()) as { html_url?: string };
  return { html_url: data.html_url ?? "" };
}
