// Master-bot daily summaries for Solomon.
//
// Two messages a working day, in plain English, sent only to Solomon's own
// (master) bot:
//   • 9 AM  — what each person owes today, plus anything carried over unfinished.
//   • 4 PM  — per person: what's done, what's still pending, and who didn't reply.
//
// These READ ONLY the bots' own tables (bot_daily_tasks, bot_task_status,
// bot_accounts). No CRM figure is read or changed here. The per-person task
// statuses are produced by the staff bots (built in the next pieces); until
// those run, the summaries simply show the checklist with nothing done yet —
// which is correct, and lets the wiring be proven on Solomon first.

import { listAll, insertOne } from "./firestore";
import { sendTelegramMessage } from "./telegramWebhook";
import type { BotAccount, BotDailyTask, BotTaskStatus, BotKey } from "./models";

// Everyone whose work Solomon's summaries cover — all bots except his own.
const STAFF_BOTS: BotKey[] = ["daniella", "jodie", "geyradie", "gil"];
const PERSON_NAME: Record<string, string> = {
  master: "Solomon",
  daniella: "Daniella",
  jodie: "Jodie",
  geyradie: "Geyradie",
  gil: "Gil",
};
function personName(botKey: string): string {
  return PERSON_NAME[botKey] ?? botKey;
}

// Previous calendar day as a "YYYY-MM-DD" key (pure string/UTC math — the key is
// already a Manila date). Sundays/holidays simply yield no carried-over rows.
function previousDateKey(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// A status counts as "finished" only when the CRM confirmed it (done) or Solomon
// waived it (skipped). Everything else is still outstanding.
function isFinished(state: BotTaskStatus["state"]): boolean {
  return state === "done" || state === "skipped";
}

async function activeStaffTasks(): Promise<BotDailyTask[]> {
  const tasks = await listAll<BotDailyTask>("bot_daily_tasks");
  return tasks
    .filter((t) => t.active !== false && STAFF_BOTS.includes(t.botKey))
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

async function statusesFor(dateKey: string): Promise<Map<number, BotTaskStatus>> {
  const rows = await listAll<BotTaskStatus>("bot_task_status", { where: [["dateKey", "==", dateKey]] });
  const byTask = new Map<number, BotTaskStatus>();
  for (const r of rows) byTask.set(r.taskId, r); // one status row per task per day
  return byTask;
}

// Group active tasks by person (botKey), preserving task sort order.
function groupByPerson(tasks: BotDailyTask[]): Map<BotKey, BotDailyTask[]> {
  const byPerson = new Map<BotKey, BotDailyTask[]>();
  for (const t of tasks) {
    const list = byPerson.get(t.botKey) ?? [];
    list.push(t);
    byPerson.set(t.botKey, list);
  }
  return byPerson;
}

// 9 AM — today's checklist per person + anything left unfinished yesterday.
export async function buildMorningSummary(dateKey: string): Promise<string> {
  const tasks = await activeStaffTasks();
  if (tasks.length === 0) {
    return `🌅 Good morning, Solomon.\n\nNo daily tasks are set up yet. Add them on the Telegram Bots page or by messaging me.`;
  }
  const yesterday = await statusesFor(previousDateKey(dateKey));
  const byPerson = groupByPerson(tasks);

  const lines: string[] = [`🌅 Good morning, Solomon. Here's today's plan:`, ""];
  const carried: string[] = [];

  for (const botKey of STAFF_BOTS) {
    const list = byPerson.get(botKey);
    if (!list || list.length === 0) continue;
    lines.push(`*${personName(botKey)}*`);
    for (const t of list) {
      lines.push(`• ${t.title}`);
      const y = yesterday.get(t.id);
      if (y && !isFinished(y.state)) {
        carried.push(`• ${personName(botKey)}: ${t.title}${y.note ? ` — ${y.note}` : ""}`);
      }
    }
    lines.push("");
  }

  if (carried.length > 0) {
    lines.push(`⚠️ Carried over from yesterday (not finished):`);
    lines.push(...carried);
    lines.push("");
  }

  lines.push(`I'll send the afternoon wrap-up at 4 PM.`);
  return lines.join("\n").trim();
}

// 4 PM — per person: done / still pending / no reply.
export async function buildAfternoonSummary(dateKey: string): Promise<string> {
  const tasks = await activeStaffTasks();
  if (tasks.length === 0) {
    return `🌇 Afternoon wrap-up, Solomon.\n\nNo daily tasks are set up yet.`;
  }
  const today = await statusesFor(dateKey);
  const byPerson = groupByPerson(tasks);

  const done: string[] = [];
  const pending: string[] = [];
  const noReply: string[] = [];

  for (const botKey of STAFF_BOTS) {
    const list = byPerson.get(botKey);
    if (!list) continue;
    for (const t of list) {
      const label = `${personName(botKey)}: ${t.title}`;
      const s = today.get(t.id);
      if (!s) {
        noReply.push(`• ${label}`); // no status at all today = no reply
      } else if (s.state === "done") {
        done.push(`• ${label}`);
      } else if (s.state === "skipped") {
        // waived — not counted as outstanding or as no-reply
      } else if (s.state === "no_reply") {
        noReply.push(`• ${label}`);
      } else {
        // pending / reminded / unverified — still outstanding
        const why = s.state === "unverified" ? " (said done, not yet in CRM)" : "";
        pending.push(`• ${label}${why}${s.note ? ` — ${s.note}` : ""}`);
      }
    }
  }

  const lines: string[] = [`🌇 Afternoon wrap-up, Solomon.`, ""];
  lines.push(`✅ Done (${done.length})`);
  lines.push(...(done.length ? done : ["• —"]));
  lines.push("");
  lines.push(`⏳ Still pending (${pending.length})`);
  lines.push(...(pending.length ? pending : ["• —"]));
  lines.push("");
  lines.push(`🔕 No reply (${noReply.length})`);
  lines.push(...(noReply.length ? noReply : ["• —"]));
  return lines.join("\n").trim();
}

// Send a summary to Solomon's master bot (only if it's connected), and log it.
// Returns whether it was actually sent, plus the text (handy for tests/admin).
export async function sendMasterSummary(
  kind: "morning" | "afternoon", dateKey: string,
): Promise<{ sent: boolean; text: string }> {
  const text = kind === "morning"
    ? await buildMorningSummary(dateKey)
    : await buildAfternoonSummary(dateKey);

  const accounts = await listAll<BotAccount>("bot_accounts", { where: [["botKey", "==", "master"]] });
  const master = accounts[0];
  let sent = false;
  if (master && master.active !== false && master.linked && master.telegramUserId != null) {
    await sendTelegramMessage("master", master.telegramUserId, text);
    sent = true;
  }
  await insertOne("bot_messages", {
    botKey: "master", direction: "out", kind: "summary",
    telegramUserId: master?.telegramUserId ?? null,
    text, translatedText: null, taskId: null, dateKey,
  });
  return { sent, text };
}
