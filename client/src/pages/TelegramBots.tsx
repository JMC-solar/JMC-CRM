import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";
import { Send, Copy, RefreshCw, CheckCircle2, Circle, Trash2, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { confirm } from "@/lib/confirm";

// Admin-only page: connect each person's Telegram account to their bot and see
// the one-time invite links. Nothing here is live until the bot tokens are
// added in Vercel. No CRM figures are involved on this page.
export default function TelegramBots() {
  const utils = trpc.useUtils();
  const { data: bots, isLoading } = trpc.bots.listAccounts.useQuery();
  const [usernameDraft, setUsernameDraft] = useState<Record<string, string>>({});

  const setUsername = trpc.bots.setUsername.useMutation({
    onSuccess: () => { toast.success("Saved"); utils.bots.listAccounts.invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });
  const regenerate = trpc.bots.regenerateInvite.useMutation({
    onSuccess: () => { toast.success("New invite link created"); utils.bots.listAccounts.invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });
  const connectTelegram = trpc.bots.connectTelegram.useMutation({
    onSuccess: (r: any) => r.ok ? toast.success(r.message) : toast.error(r.message),
    onError: (e: any) => toast.error(e.message),
  });

  // Editable non-working-day list (Sundays are always off automatically).
  const { data: holidays } = trpc.bots.listHolidays.useQuery();
  const [holidayDate, setHolidayDate] = useState("");
  const [holidayName, setHolidayName] = useState("");
  const addHoliday = trpc.bots.addHoliday.useMutation({
    onSuccess: () => { toast.success("Holiday added"); setHolidayDate(""); setHolidayName(""); utils.bots.listHolidays.invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });
  const removeHoliday = trpc.bots.removeHoliday.useMutation({
    onSuccess: () => { toast.success("Removed"); utils.bots.listHolidays.invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });

  // Preview what Solomon's Master bot would send at 9 AM / 4 PM today.
  const [preview, setPreview] = useState<{ kind: string; text: string } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const showPreview = async (kind: "morning" | "afternoon") => {
    setPreviewing(true);
    try {
      const res = await utils.bots.previewSummary.fetch({ kind });
      setPreview({ kind: kind === "morning" ? "9 AM plan" : "4 PM wrap-up", text: res.text });
    } catch (e: any) {
      toast.error(e.message ?? "Couldn't build preview");
    } finally {
      setPreviewing(false);
    }
  };

  const copy = (text: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast.success("Link copied"),
      () => toast.error("Couldn't copy — select and copy it manually"),
    );
  };

  const waveOf = (botKey: string) => (["master", "daniella", "jodie"].includes(botKey) ? 1 : 2);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Send className="h-6 w-6 text-primary" />
        <div>
          <h1 className="text-2xl font-bold text-foreground">Telegram Bots</h1>
          <p className="text-muted-foreground mt-1">Connect each person's Telegram to their bot. These bots read the CRM and never change your figures.</p>
        </div>
      </div>

      <Card className="bg-card border-border">
        <CardContent className="p-4 text-sm text-muted-foreground space-y-1">
          <p className="font-medium text-foreground">How to connect someone (one time each)</p>
          <p>1. In Telegram, open <span className="font-mono">@BotFather</span> and create the bot. It gives you a bot <b>@username</b> and a secret <b>token</b>.</p>
          <p>2. Paste the token into Vercel (the secret store) — I'll walk you through that step. Never paste it here.</p>
          <p>3. Type the bot's <b>@username</b> below and save. The invite link then appears.</p>
          <p>4. Send that person their invite link. When they tap it, their account locks to that bot.</p>
        </CardContent>
      </Card>

      <Card className="bg-card border-border">
        <CardContent className="p-4 text-sm text-muted-foreground space-y-1">
          <p className="font-medium text-foreground">Secret keys to set in Vercel (I'll walk you through these — never paste them here)</p>
          <p><span className="font-mono">TELEGRAM_WEBHOOK_SECRET</span> — one shared secret that protects the bots' web address.</p>
          <p><span className="font-mono">CRON_SECRET</span> — protects the daily 9 AM / noon / 4 PM trigger.</p>
          <p><span className="font-mono">TELEGRAM_TOKEN_MASTER</span>, <span className="font-mono">…_DANIELLA</span>, <span className="font-mono">…_JODIE</span>, <span className="font-mono">…_GEYRADIE</span>, <span className="font-mono">…_GIL</span> — each bot's token from BotFather.</p>
          <p><span className="font-mono">ANTHROPIC_API_KEY</span> — the Claude key that powers the smart replies. Until it's set, the bots still send reminders and summaries; they just won't auto-read replies yet.</p>
        </CardContent>
      </Card>

      {isLoading ? (
        <p className="text-muted-foreground text-sm">Loading…</p>
      ) : (
        <div className="space-y-3">
          {(bots ?? []).map((b) => (
            <Card key={b.botKey} className="bg-card border-border">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">{b.personName}</span>
                    <Badge variant="outline" className="border-border text-xs">{b.botKey} bot</Badge>
                    <Badge variant="outline" className="border-border text-xs">{b.language === "bisaya" ? "Bisaya" : "English"}</Badge>
                    <Badge variant="outline" className="border-border text-xs">Wave {waveOf(b.botKey)}</Badge>
                  </div>
                  <div className="flex items-center gap-1 text-sm">
                    {b.linked ? (
                      <><CheckCircle2 className="h-4 w-4 text-green-400" /> <span className="text-green-400">Connected{b.telegramUsername ? ` (@${b.telegramUsername})` : ""}</span></>
                    ) : (
                      <><Circle className="h-4 w-4 text-muted-foreground" /> <span className="text-muted-foreground">Not connected yet</span></>
                    )}
                  </div>
                </div>

                <div className="flex items-end gap-2 flex-wrap">
                  <div className="flex-1 min-w-[200px]">
                    <label className="text-xs text-muted-foreground">Bot @username (from BotFather)</label>
                    <Input
                      value={usernameDraft[b.botKey] ?? b.botUsername ?? ""}
                      onChange={(e) => setUsernameDraft((d) => ({ ...d, [b.botKey]: e.target.value }))}
                      placeholder="e.g. JMC_Jodie_bot"
                      className="bg-input border-border"
                    />
                  </div>
                  <Button
                    variant="outline" className="border-border"
                    disabled={setUsername.isPending}
                    onClick={() => setUsername.mutate({ botKey: b.botKey, botUsername: (usernameDraft[b.botKey] ?? b.botUsername ?? "").trim() })}
                  >
                    Save
                  </Button>
                </div>

                <div>
                  <label className="text-xs text-muted-foreground">Invite link</label>
                  {b.inviteLink ? (
                    <div className="flex items-center gap-2">
                      <Input readOnly value={b.inviteLink} className="bg-input border-border font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
                      <Button variant="outline" size="icon" className="border-border shrink-0" title="Copy link" onClick={() => copy(b.inviteLink!)}>
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">Enter the bot's @username above to get the invite link.</p>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    variant="outline" size="sm" className="border-border"
                    disabled={connectTelegram.isPending}
                    onClick={() => connectTelegram.mutate({ botKey: b.botKey })}
                  >
                    <Send className="h-3 w-3 mr-1" /> Connect to Telegram
                  </Button>
                  <span className="text-xs text-muted-foreground">Tap after the bot's token is set in Vercel.</span>
                </div>

                <div>
                  <Button
                    variant="ghost" size="sm" className="text-xs text-muted-foreground h-7"
                    disabled={regenerate.isPending}
                    onClick={async () => {
                      const ok = await confirm("Make a new invite link?", {
                        description: `This creates a fresh link for ${b.personName}'s bot and disconnects the current account, so it can be connected again. Use this if the link was sent to the wrong person.`,
                        confirmText: "Yes, new link",
                      });
                      if (ok) regenerate.mutate({ botKey: b.botKey });
                    }}
                  >
                    <RefreshCw className="h-3 w-3 mr-1" /> New invite link (disconnects current)
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card className="bg-card border-border">
        <CardContent className="p-4 space-y-3">
          <div>
            <h2 className="font-semibold text-foreground">Solomon's daily summaries (preview)</h2>
            <p className="text-xs text-muted-foreground">See exactly what your Master bot would message you at 9 AM and 4 PM today. This only shows the text — it sends nothing.</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="outline" className="border-border" disabled={previewing} onClick={() => showPreview("morning")}>
              Preview 9 AM plan
            </Button>
            <Button variant="outline" className="border-border" disabled={previewing} onClick={() => showPreview("afternoon")}>
              Preview 4 PM wrap-up
            </Button>
          </div>
          {preview && (
            <div>
              <label className="text-xs text-muted-foreground">{preview.kind}</label>
              <pre className="bg-input border border-border rounded-md p-3 text-sm text-foreground whitespace-pre-wrap font-sans">{preview.text}</pre>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="bg-card border-border">
        <CardContent className="p-4 space-y-3">
          <div>
            <h2 className="font-semibold text-foreground">Non-working days (no bot messages)</h2>
            <p className="text-xs text-muted-foreground">Sundays are always skipped automatically. Add Philippine and Ormoc City holidays, and any "no work" date, here.</p>
          </div>
          <div className="flex items-end gap-2 flex-wrap">
            <div>
              <label className="text-xs text-muted-foreground">Date</label>
              <Input type="date" value={holidayDate} onChange={(e) => setHolidayDate(e.target.value)} className="bg-input border-border" />
            </div>
            <div className="flex-1 min-w-[160px]">
              <label className="text-xs text-muted-foreground">Name</label>
              <Input value={holidayName} onChange={(e) => setHolidayName(e.target.value)} placeholder="e.g. New Year's Day" className="bg-input border-border" />
            </div>
            <Button
              variant="outline" className="border-border"
              disabled={addHoliday.isPending || !holidayDate || !holidayName.trim()}
              onClick={() => addHoliday.mutate({ dateKey: holidayDate, name: holidayName.trim(), scope: "custom" })}
            >
              <Plus className="h-4 w-4 mr-1" /> Add
            </Button>
          </div>
          {(holidays ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No holidays added yet.</p>
          ) : (
            <div className="space-y-1">
              {(holidays ?? []).map((h) => (
                <div key={h.id} className="flex items-center justify-between text-sm border-b border-border/40 py-1">
                  <span className="text-foreground"><span className="font-mono text-xs text-muted-foreground mr-2">{h.dateKey}</span>{h.name}</span>
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" title="Remove" onClick={() => removeHoliday.mutate({ id: h.id })}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
