// Staff-bot daily reminder engine.
//
// Each working day, for every CONNECTED staff bot:
//   • 9 AM  — send the person their checklist; each task starts as "pending".
//   • 12 nn — remind about anything still "pending" (no reply yet) → "reminded".
//   • 4 PM  — anything never confirmed by now → "no_reply" (so Solomon's 4 PM
//             wrap-up is accurate). Tasks the person said were done but the CRM
//             hasn't confirmed stay "unverified".
//
// This moves the task STATE and sends the messages. It reads only the bots' own
// tables (bot_accounts, bot_daily_tasks, bot_task_status) — no CRM figure here.
//
// Understanding a freeform reply ("naa na sa SM Ormoc") — which task it means,
// and checking the CRM to turn "unverified" into "done" — is the AI layer, built
// once Solomon sets the Claude key in Vercel. This engine produces and consumes
// the exact states that layer will drive.

import { listAll, insertOne, updateOne } from "./firestore";
import { sendTelegramMessage } from "./telegramWebhook";
import type { BotAccount, BotDailyTask, BotTaskStatus, BotKey } from "./models";

const STAFF_BOTS: BotKey[] = ["daniella", "jodie", "geyradie", "gil"];

type Lang = "en" | "bisaya";
function langOf(account: BotAccount): Lang {
  return account.language === "bisaya" ? "bisaya" : "en";
}

function checklistMessage(lang: Lang, name: string, titles: string[]): string {
  const items = titles.map((t) => `• ${t}`).join("\n");
  if (lang === "bisaya") {
    return `Maayong buntag ${name}! 🌅 Mao ni imong buluhaton karong adlawa:\n\n${items}\n\nTubag lang diri kung nahuman na nimo ang matag usa.`;
  }
  return `Good morning ${name}! 🌅 Here's your checklist for today:\n\n${items}\n\nJust reply here when you've done each one.`;
}

function reminderMessage(lang: Lang, name: string, titles: string[]): string {
  const items = titles.map((t) => `• ${t}`).join("\n");
  if (lang === "bisaya") {
    return `Kumusta ${name}, pahinumdom lang 🔔 — kini wala pa nahuman:\n\n${items}\n\nPalihug update ko kung nahuman na.`;
  }
  return `Hi ${name}, a quick reminder 🔔 — these are still pending:\n\n${items}\n\nPlease let me know when they're done.`;
}

// ── shared status helpers ────────────────────────────────────────────────────

interface DayContext {
  accounts: BotAccount[];
  tasks: BotDailyTask[];
  byTask: Map<number, BotTaskStatus>;
}

async function loadDay(dateKey: string): Promise<DayContext> {
  const accounts = await listAll<BotAccount>("bot_accounts");
  const tasks = await listAll<BotDailyTask>("bot_daily_tasks");
  const statusRows = await listAll<BotTaskStatus>("bot_task_status", { where: [["dateKey", "==", dateKey]] });
  const byTask = new Map<number, BotTaskStatus>();
  for (const r of statusRows) byTask.set(r.taskId, r);
  return { accounts, tasks, byTask };
}

// Connected, active staff bots only — we don't chase people who can't receive.
function linkedStaff(accounts: BotAccount[]): BotAccount[] {
  return accounts.filter(
    (a) => STAFF_BOTS.includes(a.botKey) && a.active !== false && a.linked && a.telegramUserId != null,
  );
}

function activeTasksFor(tasks: BotDailyTask[], botKey: BotKey): BotDailyTask[] {
  return tasks
    .filter((t) => t.active !== false && t.botKey === botKey)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

async function setStatus(
  ctx: DayContext, task: BotDailyTask, dateKey: string,
  state: BotTaskStatus["state"], note: string | null = null,
): Promise<void> {
  const existing = ctx.byTask.get(task.id);
  const remindedAt = state === "reminded" ? new Date() : existing?.remindedAt ?? null;
  if (existing) {
    await updateOne("bot_task_status", existing.id, { state, note, remindedAt });
  } else {
    await insertOne("bot_task_status", {
      taskId: task.id, botKey: task.botKey, dateKey, state, note, remindedAt,
    });
  }
}

async function logOut(botKey: BotKey, telegramUserId: number, text: string, dateKey: string): Promise<void> {
  await insertOne("bot_messages", {
    botKey, direction: "out", kind: "reminder",
    telegramUserId, text, translatedText: null, taskId: null, dateKey,
  });
}

// ── the three daily runs ─────────────────────────────────────────────────────

// 9 AM: send each connected person their checklist; mark every task "pending".
export async function staffMorningRun(dateKey: string): Promise<{ sentTo: string[] }> {
  const ctx = await loadDay(dateKey);
  const sentTo: string[] = [];
  for (const acct of linkedStaff(ctx.accounts)) {
    const myTasks = activeTasksFor(ctx.tasks, acct.botKey);
    if (myTasks.length === 0) continue;
    for (const t of myTasks) await setStatus(ctx, t, dateKey, "pending");
    const text = checklistMessage(langOf(acct), acct.personName, myTasks.map((t) => t.title));
    await sendTelegramMessage(acct.botKey, acct.telegramUserId!, text);
    await logOut(acct.botKey, acct.telegramUserId!, text, dateKey);
    sentTo.push(acct.botKey);
  }
  return { sentTo };
}

// 12 noon: remind about still-"pending" tasks (no reply yet) → "reminded".
export async function staffNoonRun(dateKey: string): Promise<{ remindedCount: number }> {
  const ctx = await loadDay(dateKey);
  let remindedCount = 0;
  for (const acct of linkedStaff(ctx.accounts)) {
    const myTasks = activeTasksFor(ctx.tasks, acct.botKey);
    const stillPending = myTasks.filter((t) => (ctx.byTask.get(t.id)?.state ?? "pending") === "pending");
    if (stillPending.length === 0) continue;
    for (const t of stillPending) await setStatus(ctx, t, dateKey, "reminded");
    const text = reminderMessage(langOf(acct), acct.personName, stillPending.map((t) => t.title));
    await sendTelegramMessage(acct.botKey, acct.telegramUserId!, text);
    await logOut(acct.botKey, acct.telegramUserId!, text, dateKey);
    remindedCount += stillPending.length;
  }
  return { remindedCount };
}

// 4 PM: anything still pending/reminded (never confirmed) → "no_reply".
// "unverified"/"done"/"skipped" are left exactly as they are.
export async function staffAfternoonFinalize(dateKey: string): Promise<{ noReplyCount: number }> {
  const ctx = await loadDay(dateKey);
  let noReplyCount = 0;
  for (const acct of linkedStaff(ctx.accounts)) {
    const myTasks = activeTasksFor(ctx.tasks, acct.botKey);
    for (const t of myTasks) {
      const state = ctx.byTask.get(t.id)?.state;
      if (state === undefined || state === "pending" || state === "reminded") {
        await setStatus(ctx, t, dateKey, "no_reply");
        noReplyCount += 1;
      }
    }
  }
  return { noReplyCount };
}
