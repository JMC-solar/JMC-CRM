// The AI layer for the assistant bots.
//
// This is the "smart" part: it reads a staff member's freeform reply (English or
// Bisaya), works out which checklist task they mean and whether they're saying
// it's done, and records it as "unverified" (said done — waiting for the CRM to
// confirm) so it shows up in Solomon's summaries. It NEVER marks a task fully
// "done" from words alone, and it NEVER writes a CRM figure.
//
// It calls Claude through the Anthropic API. The key lives only in Vercel
// (ANTHROPIC_API_KEY) — Solomon sets it; this code never contains it. Until the
// key is set, hasAI() is false and the bots fall back to a simple acknowledgement,
// so nothing here breaks the rest of the engine.
//
// Cost control: a cheap model reads the short staff replies; the smarter model is
// reserved for the trickier Master-bot questions (next piece). Both are
// overridable by env so the exact model can change without a code edit.

import { listAll, updateOne, insertOne } from "./firestore";
import type { BotDailyTask, BotTaskStatus } from "./models";

const CHEAP_MODEL = process.env.BOT_MODEL_CHEAP || "claude-haiku-5-5";
const SMART_MODEL = process.env.BOT_MODEL_SMART || "claude-sonnet-5-6";

export function hasAI(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

// Thin Anthropic Messages API call. Throws if no key or the request fails; all
// callers wrap this so a failure becomes a safe fallback, never a crash.
export async function askClaude(opts: {
  system: string; user: string; model?: string; maxTokens?: number;
}): Promise<string> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY not set");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: opts.model || CHEAP_MODEL,
      max_tokens: opts.maxTokens ?? 512,
      system: opts.system,
      messages: [{ role: "user", content: opts.user }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic API ${res.status}`);
  const data: any = await res.json();
  const text = Array.isArray(data?.content)
    ? data.content.filter((b: any) => b?.type === "text").map((b: any) => b.text).join("")
    : "";
  return String(text).trim();
}

// ── interpreting a staff reply ───────────────────────────────────────────────

export interface ReplyUpdate {
  taskId: number;
  claim: "done" | "progress" | "blocked";
  detail: string | null; // e.g. the project named, or what's blocking
}
export interface ReplyInterpretation {
  updates: ReplyUpdate[];
  clarifyNeeded: boolean;
  message: string | null; // a clarifying question, when clarifyNeeded
}

function interpretPrompt(tasks: BotDailyTask[]): string {
  const list = tasks.map((t) => `  - id ${t.id}: ${t.title}${t.verifyHint ? ` (confirmed by: ${t.verifyHint})` : ""}`).join("\n");
  return [
    "You help a solar company track a staff member's daily checklist.",
    "The person may write in English or Cebuano/Bisaya. Read their message and decide which checklist task(s) it is about and whether they are saying a task is finished.",
    "",
    "Today's checklist (use these exact ids):",
    list,
    "",
    "Reply with ONLY a JSON object, no prose, in this shape:",
    `{"updates":[{"taskId":<id>,"claim":"done"|"progress"|"blocked","detail":<short string or null>}],"clarifyNeeded":<true|false>,"message":<a short clarifying question or null>}`,
    "",
    "Rules:",
    "- 'done' = they clearly say the task is finished. Put any project/site they named in detail.",
    "- 'progress' = working on it but not finished. 'blocked' = stuck; put why in detail.",
    "- If you cannot tell which task they mean, or the message is unclear, set clarifyNeeded=true, updates=[], and put a short, friendly question in message (in the SAME language as their message).",
    "- Never invent a task id that is not in the list.",
  ].join("\n");
}

// Turn the model's raw output into a safe interpretation. Any parse problem
// becomes "please clarify" rather than a wrong update.
export function parseInterpretation(text: string): ReplyInterpretation {
  const fallback: ReplyInterpretation = {
    updates: [], clarifyNeeded: true,
    message: "Sorry, I didn't quite get that — which task is it about, and is it finished?",
  };
  try {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end < 0) return fallback;
    const raw = JSON.parse(text.slice(start, end + 1));
    const updates: ReplyUpdate[] = Array.isArray(raw.updates)
      ? raw.updates
          .filter((u: any) => Number.isFinite(u?.taskId) && ["done", "progress", "blocked"].includes(u?.claim))
          .map((u: any) => ({ taskId: Number(u.taskId), claim: u.claim, detail: u.detail ? String(u.detail) : null }))
      : [];
    return {
      updates,
      clarifyNeeded: Boolean(raw.clarifyNeeded) || updates.length === 0,
      message: raw.message != null ? String(raw.message) : (updates.length === 0 ? fallback.message : null),
    };
  } catch {
    return fallback;
  }
}

export async function interpretStaffReply(reply: string, tasks: BotDailyTask[]): Promise<ReplyInterpretation> {
  const text = await askClaude({
    system: interpretPrompt(tasks),
    user: reply,
    model: CHEAP_MODEL,
    maxTokens: 400,
  });
  return parseInterpretation(text);
}

// ── applying an interpretation (pure — returns intended writes + the reply) ──

export interface StatusWrite { taskId: number; state: BotTaskStatus["state"]; note: string | null }

// Given an interpretation, decide what to record and what to say back. PURE: no
// IO, fully testable. A 'done' claim becomes "unverified" (said done, CRM not yet
// confirmed) — never "done", which only a CRM check may set.
export function applyReplyInterpretation(
  interp: ReplyInterpretation, tasks: BotDailyTask[], lang: "en" | "bisaya",
): { writes: StatusWrite[]; reply: string } {
  const activeById = new Map(tasks.filter((t) => t.active !== false).map((t) => [t.id, t] as const));

  if (interp.clarifyNeeded || interp.updates.length === 0) {
    return { writes: [], reply: interp.message || (lang === "bisaya"
      ? "Asa nga buluhaton ni, ug nahuman na ba?"
      : "Which task is this about, and is it finished?") };
  }

  const writes: StatusWrite[] = [];
  const doneTitles: string[] = [];
  for (const u of interp.updates) {
    const task = activeById.get(u.taskId);
    if (!task) continue; // ignore any invented id
    if (u.claim === "done") {
      writes.push({ taskId: task.id, state: "unverified", note: u.detail });
      doneTitles.push(u.detail ? `${task.title} (${u.detail})` : task.title);
    }
    // 'progress'/'blocked' are acknowledged but don't change the done-state; the
    // task stays pending/reminded so it still shows as outstanding for Solomon.
  }

  if (doneTitles.length === 0) {
    return { writes, reply: lang === "bisaya"
      ? "Salamat sa update! Nadawat nako."
      : "Thanks for the update — noted!" };
  }

  const items = doneTitles.map((t) => `• ${t}`).join("\n");
  const reply = lang === "bisaya"
    ? `Salamat! 🙏 Ako ning i-record nga nahuman (i-confirm ni Solomon sa CRM):\n${items}`
    : `Thank you! 🙏 I've recorded these as done (Solomon will confirm against the CRM):\n${items}`;
  return { writes, reply };
}

// Commit one status write for today. Thin IO wrapper (upsert by task+day).
export async function commitStatusWrite(write: StatusWrite, botKey: string, dateKey: string): Promise<void> {
  const rows = await listAll<BotTaskStatus>("bot_task_status", { where: [["taskId", "==", write.taskId]] });
  const existing = rows.find((r) => r.dateKey === dateKey);
  if (existing) {
    await updateOne("bot_task_status", existing.id, { state: write.state, note: write.note });
  } else {
    await insertOne("bot_task_status", {
      taskId: write.taskId, botKey, dateKey, state: write.state, note: write.note, remindedAt: null,
    });
  }
}
