// Schedule engine for the assistant bots.
//
// The bots run on a daily rhythm in Asia/Manila time: a 9 AM checklist, a noon
// reminder, and a 4 PM wrap-up — Monday to Saturday only. No runs on Sundays,
// Philippine holidays, Ormoc City holidays, or any "no work" date Solomon sets
// (all held in the editable bot_holidays list). Nothing here touches CRM figures.
//
// Vercel Cron hits /api/telegram/cron on a schedule (in UTC); this module works
// out the Manila time, whether it's a working day, and which run is due.

import { Router } from "express";
import { listAll } from "./firestore";
import type { BotHoliday } from "./models";

// Asia/Manila is UTC+8 all year (no daylight saving), so a fixed offset is exact.
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

export interface ManilaParts {
  dateKey: string;   // "YYYY-MM-DD" in Manila
  weekday: number;   // 0 = Sunday … 6 = Saturday
  hour: number;      // 0–23 Manila
  minute: number;
}

export function manilaParts(date: Date = new Date()): ManilaParts {
  const m = new Date(date.getTime() + MANILA_OFFSET_MS);
  return {
    dateKey: m.toISOString().slice(0, 10),
    weekday: m.getUTCDay(),
    hour: m.getUTCHours(),
    minute: m.getUTCMinutes(),
  };
}

export function manilaDateKey(date: Date = new Date()): string {
  return manilaParts(date).dateKey;
}

// Is this date a non-working holiday (PH / Ormoc / a "no work" date Solomon set)?
export async function isHoliday(dateKey: string): Promise<boolean> {
  const rows = await listAll<BotHoliday>("bot_holidays", { where: [["dateKey", "==", dateKey]] });
  return rows.some((h) => h.active !== false);
}

// Working day = Monday–Saturday AND not a holiday. Sundays are always off.
export async function isWorkingDay(parts: ManilaParts): Promise<boolean> {
  if (parts.weekday === 0) return false;       // Sunday
  if (await isHoliday(parts.dateKey)) return false;
  return true;
}

export type ScheduledRun = "morning" | "noon" | "afternoon";

// Which run is due right now? Cron fires at the top of the hour in Manila:
// 9 AM checklist, 12 noon reminder, 4 PM wrap-up. Other hours: nothing.
export function dueRun(parts: ManilaParts): ScheduledRun | null {
  if (parts.hour === 9) return "morning";
  if (parts.hour === 12) return "noon";
  if (parts.hour === 16) return "afternoon";
  return null;
}

// The single place the daily work hooks in.
//   • morning (9 AM)   → Solomon's plan-for-today summary.
//   • afternoon (4 PM) → Solomon's done / pending / no-reply wrap-up.
//   • noon (12)        → staff reminders + verify-against-CRM loop (next piece).
// Imported lazily so this module's schedule helpers stay dependency-free and
// easy to unit-test on their own.
export async function dispatchScheduledRun(run: ScheduledRun, dateKey: string): Promise<{ run: ScheduledRun; dateKey: string; sent?: boolean }> {
  const staff = await import("./botStaff");
  if (run === "morning") {
    await staff.staffMorningRun(dateKey);                 // staff checklists → pending
    const { sent } = await (await import("./botSummary")).sendMasterSummary("morning", dateKey);
    return { run, dateKey, sent };
  }
  if (run === "noon") {
    await staff.staffNoonRun(dateKey);                    // remind still-pending
    return { run, dateKey };
  }
  // afternoon
  await staff.staffAfternoonFinalize(dateKey);            // unanswered → no_reply
  const { sent } = await (await import("./botSummary")).sendMasterSummary("afternoon", dateKey);
  return { run, dateKey, sent };
}

export const botCronRouter = Router();

// Vercel Cron calls this (GET). It authenticates with the Authorization header
// Vercel sends (Bearer CRON_SECRET). We skip Sundays/holidays and only act on
// the due run. Always returns 200 with what it decided.
botCronRouter.get("/api/telegram/cron", async (req, res) => {
  const secret = process.env.CRON_SECRET;
  const auth = req.header("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    res.status(403).json({ ok: false });
    return;
  }
  const parts = manilaParts();
  try {
    if (!(await isWorkingDay(parts))) {
      res.json({ ok: true, skipped: true, reason: parts.weekday === 0 ? "Sunday" : "holiday", dateKey: parts.dateKey });
      return;
    }
    const run = dueRun(parts);
    if (!run) {
      res.json({ ok: true, skipped: true, reason: "no run due at this hour", manilaHour: parts.hour });
      return;
    }
    const result = await dispatchScheduledRun(run, parts.dateKey);
    res.json({ ok: true, ...result });
  } catch (e) {
    console.error("[bots] cron error", e);
    res.status(200).json({ ok: false, error: "cron handler error" });
  }
});
