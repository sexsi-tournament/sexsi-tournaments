import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BOT = Deno.env.get("DISCORD_BOT_TOKEN")!;
const db = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

function clean(value: unknown, fallback = "Player") {
  return String(value ?? fallback).replace(/[\r\n@]/g, " ").replace(/\s+/g, " ").slice(0, 70);
}
function bgDate(value: string) {
  return new Intl.DateTimeFormat("bg-BG", {
    timeZone: "Europe/Sofia", dateStyle: "full", timeStyle: "short", hour12: false
  }).format(new Date(value));
}
async function sha256(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}
function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const supplied = req.headers.get("x-sexsi-hook") || "";
    const { data: config, error: configError } = await db.from("discord_sync_config")
      .select("secret_hash").eq("id", 1).single();
    if (configError || !config || !supplied || await sha256(supplied) !== config.secret_hash) {
      return reply({ error: "Unauthorized" }, 401);
    }
    if (!BOT) return reply({ error: "DISCORD_BOT_TOKEN is missing" }, 500);

    const { data: state, error: stateError } = await db.from("discord_match_feed_state")
      .select("channel_id").eq("id", 1).single();
    if (stateError || !state?.channel_id) return reply({ error: "Match feed channel is not configured" }, 500);

    const now = new Date();
    const from = new Date(now.getTime() + 14 * 60 * 1000).toISOString();
    const to = new Date(now.getTime() + 16 * 60 * 1000).toISOString();
    const { data: matches, error: matchError } = await db.from("matches")
      .select("id,tournament_id,match_number,round_number,scheduled_at,player1_id,player2_id,status")
      .gte("scheduled_at", from).lte("scheduled_at", to)
      .not("status", "in", '("completed","cancelled")');
    if (matchError) throw matchError;
    const tournamentIds = [...new Set((matches ?? []).map((m: any) => m.tournament_id).filter(Boolean))];
    const { data: tournamentRows, error: tournamentRowsError } = tournamentIds.length
      ? await db.from("tournaments").select("id,status").in("id", tournamentIds)
      : { data: [], error: null };
    if (tournamentRowsError) throw tournamentRowsError;
    const activeTournamentIds = new Set((tournamentRows ?? [])
      .filter((t: any) => !["completed","finished","cancelled","archived"].includes(String(t.status ?? "").toLowerCase()))
      .map((t: any) => t.id));
    const eligibleMatches = (matches ?? []).filter((m: any) => activeTournamentIds.has(m.tournament_id));

    const results: any[] = [];
    for (const match of eligibleMatches) {
      const { data: claim, error: claimError } = await db.from("discord_match_reminders")
        .insert({ match_id: match.id, scheduled_at: match.scheduled_at, status: "sending" })
        .select("id").maybeSingle();
      if (claimError?.code === "23505") {
        results.push({ match_id: match.id, skipped: "already claimed or sent" });
        continue;
      }
      if (claimError || !claim) throw claimError ?? new Error("Could not claim reminder");

      try {
        const [p1Result, p2Result, tournamentResult] = await Promise.all([
          db.from("profiles").select("username,discord_user_id").eq("id", match.player1_id).maybeSingle(),
          db.from("profiles").select("username,discord_user_id").eq("id", match.player2_id).maybeSingle(),
          db.from("tournaments").select("name").eq("id", match.tournament_id).maybeSingle()
        ]);
        if (p1Result.error) throw p1Result.error;
        if (p2Result.error) throw p2Result.error;
        if (tournamentResult.error) throw tournamentResult.error;

        const p1 = p1Result.data;
        const p2 = p2Result.data;
        const ids = [p1?.discord_user_id, p2?.discord_user_id]
          .map((x: unknown) => String(x ?? "").trim())
          .filter((x: string) => /^\d{17,20}$/.test(x));
        const mentions = [...new Set(ids)].map((id: string) => "<@" + id + ">");
        const players = clean(p1?.username) + " vs " + clean(p2?.username);
        const time = bgDate(match.scheduled_at);
        const content = [
          "⏰ **REMINDER: MATCH STARTS IN 15 MINUTES!**",
          mentions.length ? mentions.join(" ") : "",
          "🏆 " + clean(tournamentResult.data?.name, "SEXSI TOURNAMENTS"),
          "⚔️ Match **#" + match.match_number + "** · Round **" + match.round_number + "**",
          "👥 " + players,
          "🕒 " + time + " (Bulgarian time)",
          "Please contact your opponent and be ready on time.",
          "🇬🇧 **MATCH REMINDER: 15 MINUTES TO GO!**"
        ].filter(Boolean).join("\n");

        const response = await fetch("https://discord.com/api/v10/channels/" + state.channel_id + "/messages", {
          method: "POST",
          headers: { Authorization: "Bot " + BOT, "Content-Type": "application/json" },
          body: JSON.stringify({
            content,
            allowed_mentions: { parse: [], users: [...new Set(ids)] }
          })
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error("Discord API " + response.status + ": " + JSON.stringify(body));

        const { error: saveError } = await db.from("discord_match_reminders").update({
          status: "sent", discord_message_id: String(body.id), reminder_sent_at: new Date().toISOString(), last_error: null
        }).eq("id", claim.id);
        if (saveError) throw saveError;
        results.push({ match_id: match.id, sent: true, message_id: body.id });
      } catch (error) {
        await db.from("discord_match_reminders").delete().eq("id", claim.id);
        console.error("Match reminder failed:", match.id, error);
        results.push({ match_id: match.id, sent: false, error: error instanceof Error ? error.message : String(error) });
      }
    }
    return reply({ ok: true, checked: eligibleMatches.length, results });
  } catch (error) {
    console.error("notify-discord-match-reminders error:", error);
    return reply({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
});