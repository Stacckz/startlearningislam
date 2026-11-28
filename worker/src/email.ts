// Transactional email via Resend. Plain-language, no marketing, stores nothing.
import { Resend } from "resend";
import type { PlanResponse } from "./logic/types";

const GENERAL_NOTE =
  "This plan is general education to help you find existing resources. " +
  "It is not a fatwa or religious ruling. For rulings, please consult a qualified scholar.";

export function buildEmailSubject(): string {
  return "Your Islamic learning plan";
}

export function buildEmailText(plan: PlanResponse): string {
  const lines: string[] = [];
  lines.push("Your Islamic learning plan");
  lines.push("");
  lines.push("Here are your steps, in order:");
  lines.push("");

  for (const s of plan.steps) {
    lines.push(`${s.order}. ${s.title}`);
    lines.push(`   ${s.url}`);
    lines.push(`   ${s.reason}`);
    lines.push("");
  }

  if (plan.person) {
    lines.push("A person to ask:");
    lines.push(`   ${plan.person.title} — ${plan.person.url}`);
    lines.push("");
  }

  lines.push(GENERAL_NOTE);
  lines.push("");
  lines.push("— startlearningislam.com");
  return lines.join("\n");
}

export async function sendPlanEmail(
  apiKey: string,
  from: string,
  to: string,
  plan: PlanResponse,
): Promise<void> {
  const resend = new Resend(apiKey);
  await resend.emails.send({
    from,
    to: [to],
    subject: buildEmailSubject(),
    text: buildEmailText(plan),
  });
}
