// Telegram webhook + account linking for the JMC assistant bots.
//
// This is how a person's Telegram account connects to their bot: they tap the
// one-time invite link (t.me/<bot>?start=<token>), Telegram sends us a /start
// with that token, and we lock that bot to their account. After that, the bot
// answers ONLY that account. Nothing here reads or changes any CRM figure — it
// only touches the bots' own tables (bot_accounts, bot_messages).
//
// The bots are not live until their tokens are set in Vercel (Solomon's step);
// the linking logic below is written and unit-tested independently of that.

import { Router } from "express";
import { listAll, updateOne, insertOne } from "./firestore";
import { manilaDateKey } from "./botSchedule";
import type { BotAccount, BotDailyTask, BotMessageDirection, BotMessageKind } from "./models";

// Short canned messages per language. Bisaya here is a first draft — Solomon
// reviews/adjusts the Bisaya before the Wave 2 bots launch.
type Lang = "en" | "bisaya";
function say(lang: Lang, key: string, name = ""): string {
  const en: Record<string, string> = {
    connected: `Connected! Hi ${name} 👋 I'm your JMC assistant. I'll message you here with your daily checklist, and you can just reply normally.`,
    already: "You're already connected here. 👍",
    taken: "This bot is already connected to another account. Please ask Solomon for a new invite link.",
    badlink: "That link didn't work. Please use the exact invite link Solomon sent you.",
    notlinked: "Sorry, I don't recognise this account. Please open your personal invite link from Solomon to connect.",
    ack: "Got it — thanks! (Your assistant's full replies are still being set up.)",
  };
  const bisaya: Record<string, string> = {
    connected: `Na-connect na! Kumusta ${name} 👋 Ako imong JMC assistant. Padad-an tika diri sa imong adlaw-adlaw nga listahan, ug pwede ka motubag lang normal.`,
    already: "Na-connect na ka diri. 👍",
    taken: "Kini nga bot naka-connect na sa laing account. Palihug pangayo og bag-ong invite link kang Solomon.",
    badlink: "Wala mogana ang link. Palihug gamita ang tukma nga invite link nga gipadala ni Solomon.",
    notlinked: "Pasensya, wala nako mailhi kini nga account. Palihug ablihi ang imong personal nga invite link gikan kang Solomon aron mo-connect.",
    ack: "Nadawat nako — salamat! (Gi-set up pa ang bug-os nga tubag sa imong assistant.)",
  };
  return (lang === "bisaya" ? bisaya : en)[key] ?? en[key] ?? "";
}

async function logMessage(
  account: BotAccount, direction: BotMessageDirection, kind: BotMessageKind,
  telegramUserId: number | null, text: string,
): Promise<void> {
  await insertOne("bot_messages", {
    botKey: account.botKey, direction, kind, telegramUserId,
    text, translatedText: null, taskId: null, dateKey: manilaDateKey(new Date()),
  });
}

// Core logic: decide what (if anything) to reply to one Telegram update, and
// apply any linking/logging. Pure enough to unit-test with a mocked firestore.
export async function handleTelegramUpdate(
  botKey: string, update: any,
): Promise<{ reply?: string }> {
  const msg = update?.message ?? update?.edited_message;
  if (!msg) return {};
  const fromId: number | undefined = msg.from?.id;
  const username: string | null = msg.from?.username ?? null;
  const text: string = String(msg.text ?? "").trim();
  if (fromId == null) return {};

  const accounts = await listAll<BotAccount>("bot_accounts", { where: [["botKey", "==", botKey]] });
  const account = accounts[0];
  if (!account || account.active === false) return {}; // unknown or paused bot
  const lang: Lang = account.language === "bisaya" ? "bisaya" : "en";

  // /start [token] — the connect step.
  const start = text.match(/^\/start(?:\s+(\S+))?/);
  if (start) {
    const token = start[1];
    if (account.linked && account.telegramUserId === fromId) return { reply: say(lang, "already") };
    if (account.linked && account.telegramUserId !== fromId) {
      await logMessage(account, "in", "system", fromId, text);
      return { reply: say(lang, "taken") };
    }
    if (!token || token !== account.inviteToken) {
      await logMessage(account, "in", "system", fromId, text);
      return { reply: say(lang, "badlink") };
    }
    await updateOne("bot_accounts", account.id, {
      telegramUserId: fromId, telegramUsername: username,
      linked: true, linkedAt: new Date(), updatedAt: new Date(),
    });
    await logMessage(account, "in", "system", fromId, text);
    return { reply: say(lang, "connected", account.personName) };
  }

  // Any other message: serve only the one linked account.
  if (!account.linked || account.telegramUserId !== fromId) {
    return { reply: say(lang, "notlinked") };
  }
  await logMessage(account, "in", "reply", fromId, text);

  // Solomon's Master bot understands plain checklist commands (tasks / add /
  // edit / remove). Staff bots' AI replies + the verify-against-CRM loop come
  // in later pieces.
  if (account.botKey === "master") {
    const { handleMasterCommand } = await import("./botMaster");
    const reply = await handleMasterCommand(text);
    if (reply) {
      await logMessage(account, "out", "answer", fromId, reply);
      return { reply };
    }
    return { reply: "I didn't catch that. Try *update* for today's status, *tasks* to see the checklists, or *help* for everything I can do. (Free-form questions come once the AI is switched on.)" };
  }

  // Staff reply: if the AI key is set, understand it (EN/Bisaya), record any
  // "done" claims as unverified, and reply. Until the key is set, just ack.
  const { hasAI } = await import("./botAI");
  if (hasAI()) {
    try {
      const ai = await import("./botAI");
      const { manilaDateKey } = await import("./botSchedule");
      const dateKey = manilaDateKey(new Date());
      const tasks = await listAll<BotDailyTask>("bot_daily_tasks", { where: [["botKey", "==", botKey]] });
      const active = tasks.filter((t) => t.active !== false);
      const interp = await ai.interpretStaffReply(text, active);
      const { writes, reply } = ai.applyReplyInterpretation(interp, active, lang);
      for (const w of writes) await ai.commitStatusWrite(w, botKey, dateKey);
      if (reply) await logMessage(account, "out", "verify", fromId, reply);
      return { reply };
    } catch (e) {
      console.error("[telegram] AI reply failed, falling back to ack", e);
    }
  }
  return { reply: say(lang, "ack") };
}

// Send a message as a bot, using its token from the environment (set in Vercel).
// Env name per bot, e.g. TELEGRAM_TOKEN_MASTER, TELEGRAM_TOKEN_JODIE.
export async function sendTelegramMessage(botKey: string, chatId: number, text: string): Promise<void> {
  const token = process.env[`TELEGRAM_TOKEN_${botKey.toUpperCase()}`];
  if (!token) {
    console.warn(`[telegram] no TELEGRAM_TOKEN_${botKey.toUpperCase()} set — cannot send message`);
    return;
  }
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
  } catch (e) {
    console.error("[telegram] sendMessage failed", e);
  }
}

// Mask the secret inside a webhook URL so it's never shown in the UI or logs.
function maskSecret(url: string): string {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  return secret ? url.split(secret).join("••••••") : url;
}

// The public base URL the bots' webhook lives under. Must be the canonical
// domain that serves directly (no redirect) — the apex jmcsolarcrm.com 308-
// redirects to www, and Telegram does not follow redirects, so we use www.
// Override with APP_URL if the domain ever changes.
function appBaseUrl(): string {
  return (process.env.APP_URL || "https://www.jmcsolarcrm.com").replace(/\/+$/, "");
}

// Tell Telegram to send this bot's messages to our site. Reads the bot token and
// the shared webhook secret from Vercel — they never pass through the browser or
// this chat. The returned url has the secret masked.
export async function setTelegramWebhook(botKey: string): Promise<{ ok: boolean; message: string; url?: string }> {
  const token = process.env[`TELEGRAM_TOKEN_${botKey.toUpperCase()}`];
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!token) return { ok: false, message: `No token set in Vercel yet for this bot (TELEGRAM_TOKEN_${botKey.toUpperCase()}).` };
  if (!secret) return { ok: false, message: "TELEGRAM_WEBHOOK_SECRET is not set in Vercel yet." };
  const url = `${appBaseUrl()}/api/telegram/${botKey}/webhook/${secret}`;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, allowed_updates: ["message", "edited_message"] }),
    });
    const data: any = await res.json();
    if (data?.ok) return { ok: true, message: "Connected to Telegram. The bot will now receive messages.", url: maskSecret(url) };
    return { ok: false, message: `Telegram refused: ${data?.description ?? "unknown error"}` };
  } catch (e) {
    return { ok: false, message: "Couldn't reach Telegram. Please try again." };
  }
}

// Read back the current webhook state (for showing "connected / problem").
export async function getTelegramWebhookStatus(botKey: string): Promise<{ configured: boolean; url?: string; pending?: number; lastError?: string | null; message: string }> {
  const token = process.env[`TELEGRAM_TOKEN_${botKey.toUpperCase()}`];
  if (!token) return { configured: false, message: `No token set in Vercel yet (TELEGRAM_TOKEN_${botKey.toUpperCase()}).` };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`);
    const data: any = await res.json();
    const info = data?.result ?? {};
    const configured = Boolean(info.url);
    return {
      configured,
      url: info.url ? maskSecret(info.url) : undefined,
      pending: info.pending_update_count,
      lastError: info.last_error_message ?? null,
      message: configured ? "Connected to Telegram." : "Token is set, but not connected yet — tap Connect.",
    };
  } catch {
    return { configured: false, message: "Couldn't reach Telegram to check status." };
  }
}

export const telegramWebhookRouter = Router();

// Telegram posts updates here. The :secret path segment (TELEGRAM_WEBHOOK_SECRET)
// keeps strangers from hitting it. We always answer 200 so Telegram doesn't retry.
telegramWebhookRouter.post("/api/telegram/:botKey/webhook/:secret", async (req, res) => {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!expected || req.params.secret !== expected) {
    res.status(403).json({ ok: false });
    return;
  }
  const botKey = req.params.botKey;
  try {
    const result = await handleTelegramUpdate(botKey, req.body);
    const chatId = req.body?.message?.chat?.id ?? req.body?.edited_message?.chat?.id;
    if (result.reply && chatId != null) {
      await sendTelegramMessage(botKey, chatId, result.reply);
    }
  } catch (e) {
    console.error("[telegram] webhook error", e);
  }
  res.json({ ok: true });
});
