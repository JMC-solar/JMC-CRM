// Master-bot chat commands for Solomon.
//
// Solomon manages the daily checklists by messaging his Master bot in plain
// words: list them, add one for a person, rename one, or remove one. These edit
// ONLY the bots' own checklist table (bot_daily_tasks) — never any CRM figure.
//
// This understands clear, simple commands on its own (no AI needed), so task
// management works the moment the Master bot is connected. The smarter natural-
// language layer (built later, once the Claude key is set in Vercel) will turn
// freeform English/Bisaya into these same commands.

import { listAll, getById, insertOne, updateOne } from "./firestore";
import type { BotDailyTask, BotKey } from "./models";

// The four staff people whose checklists Solomon manages. (His own Master bot
// has no staff checklist.)
const PERSON_TO_BOTKEY: Record<string, BotKey> = {
  daniella: "daniella",
  jodie: "jodie",
  geyradie: "geyradie",
  gil: "gil",
};
const BOTKEY_TO_PERSON: Record<string, string> = {
  daniella: "Daniella", jodie: "Jodie", geyradie: "Geyradie", gil: "Gil",
};
const STAFF_NAMES = Object.values(BOTKEY_TO_PERSON).join(", ");

export type MasterCommand =
  | { type: "help" }
  | { type: "list" }
  | { type: "add"; person: string; title: string }
  | { type: "edit"; id: number; title: string }
  | { type: "remove"; id: number }
  | { type: "summary" }
  | { type: "unknownPerson"; person: string }
  | null;

// Work out what Solomon is asking. Returns null when it's not a recognised
// command (the caller then falls back to a normal reply).
export function parseMasterCommand(raw: string): MasterCommand {
  const text = raw.trim();

  if (/^(help|commands|\?)$/i.test(text)) return { type: "help" };
  if (/^(list\s+|show\s+)?tasks$/i.test(text)) return { type: "list" };
  // A plain "update me" / "status" / "summary" → today's summary right now.
  if (/^(update( me)?|give me an update|status|summary|what('| i)?s (the )?status)\s*\??$/i.test(text)) {
    return { type: "summary" };
  }

  let m = text.match(/^(?:remove|delete)\s+task\s*#?(\d+)/i);
  if (m) return { type: "remove", id: Number(m[1]) };

  m = text.match(/^(?:edit|change|rename)\s+task\s*#?(\d+)\s*(?:[:\-]|to)\s*(.+)$/i);
  if (m) return { type: "edit", id: Number(m[1]), title: m[2].trim() };

  m = text.match(/^add\s+(?:a\s+)?task\s+(?:for\s+)?([A-Za-z]+)\s*(?:[:\-]|to)\s*(.+)$/i);
  if (m) {
    const person = m[1].toLowerCase();
    if (!PERSON_TO_BOTKEY[person]) return { type: "unknownPerson", person: m[1] };
    return { type: "add", person, title: m[2].trim() };
  }

  return null;
}

function helpText(): string {
  return [
    "Here's what I can do right now:",
    "",
    "• *update* — your status summary for today (who's done, pending, no reply)",
    "• *tasks* — show the current checklist for everyone",
    "• *add task for <name>: <what to do>* — e.g. add task for Daniella: update payments",
    "• *edit task <number>: <new wording>*",
    "• *remove task <number>*",
    "",
    `People you can assign: ${STAFF_NAMES}.`,
  ].join("\n");
}

async function listText(): Promise<string> {
  const all = await listAll<BotDailyTask>("bot_daily_tasks");
  const active = all.filter((t) => t.active !== false)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  if (active.length === 0) {
    return "No daily tasks are set up yet. Add one like: add task for Daniella: update payments";
  }
  const lines: string[] = ["📋 Current daily checklist:", ""];
  for (const botKey of Object.keys(BOTKEY_TO_PERSON)) {
    const forPerson = active.filter((t) => t.botKey === botKey);
    if (forPerson.length === 0) continue;
    lines.push(`*${BOTKEY_TO_PERSON[botKey]}*`);
    for (const t of forPerson) lines.push(`${t.id}. ${t.title}`);
    lines.push("");
  }
  lines.push("To change one: edit task <number>: … / remove task <number>");
  return lines.join("\n").trim();
}

// Run a recognised command and return the reply. Returns null if the text is
// not a command, so the caller can fall back to a normal reply.
export async function handleMasterCommand(raw: string): Promise<string | null> {
  const cmd = parseMasterCommand(raw);
  if (!cmd) return null;

  switch (cmd.type) {
    case "help":
      return helpText();

    case "list":
      return listText();

    case "summary": {
      // Give today's summary right now: the morning plan before 1 PM, the
      // done/pending/no-reply wrap-up after. Read-only.
      const { manilaParts } = await import("./botSchedule");
      const { buildMorningSummary, buildAfternoonSummary } = await import("./botSummary");
      const p = manilaParts(new Date());
      return p.hour < 13 ? buildMorningSummary(p.dateKey) : buildAfternoonSummary(p.dateKey);
    }

    case "unknownPerson":
      return `I don't have a bot for "${cmd.person}". You can assign tasks to: ${STAFF_NAMES}.`;

    case "add": {
      const botKey = PERSON_TO_BOTKEY[cmd.person];
      const existing = await listAll<BotDailyTask>("bot_daily_tasks", { where: [["botKey", "==", botKey]] });
      const nextOrder = existing.reduce((max, t) => Math.max(max, t.sortOrder ?? 0), 0) + 1;
      const id = await insertOne("bot_daily_tasks", {
        botKey, title: cmd.title, detail: null, verifyHint: null,
        active: true, sortOrder: nextOrder,
      });
      return `✅ Added for ${BOTKEY_TO_PERSON[botKey]} (task ${id}): ${cmd.title}`;
    }

    case "edit": {
      const task = await getById<BotDailyTask>("bot_daily_tasks", cmd.id);
      if (!task || task.active === false) return `I couldn't find task ${cmd.id}. Send *tasks* to see the list.`;
      await updateOne("bot_daily_tasks", cmd.id, { title: cmd.title });
      return `✏️ Task ${cmd.id} updated: ${cmd.title}`;
    }

    case "remove": {
      const task = await getById<BotDailyTask>("bot_daily_tasks", cmd.id);
      if (!task || task.active === false) return `I couldn't find task ${cmd.id}. Send *tasks* to see the list.`;
      await updateOne("bot_daily_tasks", cmd.id, { active: false });
      return `🗑️ Removed task ${cmd.id} (${BOTKEY_TO_PERSON[task.botKey] ?? task.botKey}: ${task.title}).`;
    }
  }
}
