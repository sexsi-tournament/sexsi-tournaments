import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BOT = Deno.env.get("DISCORD_BOT_TOKEN")!;
const db = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
function json(body: unknown, status = 200) { return Response.json(body, { status, headers: { "Cache-Control": "no-store" } }); }
function safe(value: unknown, fallback = "Player") { return String(value ?? fallback).replace(/[\r\n@]/g, " ").replace(/\s+/g, " ").slice(0, 90); }
async function authorized(req: Request) {
  const supplied = req.headers.get("x-sexsi-hook") || "";
  if (!supplied) return false;
  const { data, error } = await db.from("discord_sync_config").select("secret_hash").eq("id", 1).single();
  if (error || !data?.secret_hash) return false;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(supplied)));
  const hex = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
  return hex === data.secret_hash;
}
async function postDiscord(channelId: string, payload: unknown) {
  const response = await fetch("https://discord.com/api/v10/channels/" + channelId + "/messages", {
    method: "POST", headers: { Authorization: "Bot " + BOT, "Content-Type": "application/json" }, body: JSON.stringify(payload)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("Discord API " + response.status + ": " + JSON.stringify(body));
  return body;
}
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    if (!await authorized(req)) return json({ error: "Unauthorized" }, 401);
    if (!BOT) return json({ error: "DISCORD_BOT_TOKEN is missing" }, 500);
    const { data: channel, error: channelError } = await db.from("discord_match_feed_state").select("channel_id").eq("id", 1).single();
    if (channelError || !channel?.channel_id) throw new Error("Discord match feed channel is not configured");
    const { data: events, error: eventError } = await db.from("discord_match_event_outbox")
      .select("id,event_key,event_type,match_id,tournament_id,attempts")
      .in("status", ["pending", "failed"]).lt("attempts", 5).order("created_at").limit(5);
    if (eventError) throw eventError;
    const results: any[] = [];
    for (const event of events ?? []) {
      const { data: claimed, error: claimError } = await db.from("discord_match_event_outbox")
        .update({ status: "processing", attempts: Number(event.attempts || 0) + 1, last_error: null })
        .eq("id", event.id).in("status", ["pending", "failed"]).select("id").maybeSingle();
      if (claimError) throw claimError;
      if (!claimed) { results.push({ id: event.id, skipped: "claimed by another worker" }); continue; }
      try {
        const { data: tournament, error: te } = await db.from("tournaments").select("id,name,status").eq("id", event.tournament_id).single();
        if (te || !tournament) throw te ?? new Error("Tournament not found");
        if (["completed","finished","cancelled","archived"].includes(String(tournament.status ?? "").toLowerCase())) {
          await db.from("discord_match_event_outbox").update({
            status: "sent",
            last_error: "Skipped: tournament is archived; official results remain in the archive."
          }).eq("id", event.id);
          results.push({ id: event.id, skipped: "archived_tournament" });
          continue;
        }
        const { data: match, error: me } = await db.from("matches")
          .select("id,round_number,match_number,player1_id,player2_id,winner_id,score_player1,score_player2,player1_kills,player1_deaths,player2_kills,player2_deaths,result_type,result_reason")
          .eq("id", event.match_id).single();
        if (me || !match) throw me ?? new Error("Match not found");
        const ids = [match.player1_id, match.player2_id, match.winner_id].filter(Boolean);
        const { data: profiles, error: pe } = await db.from("profiles").select("id,username,discord_user_id").in("id", ids);
        if (pe) throw pe;
        const byId = new Map((profiles ?? []).map((p: any) => [p.id, p]));
        const p1: any = byId.get(match.player1_id), p2: any = byId.get(match.player2_id), winner: any = byId.get(match.winner_id);
        const mentionIds = [...new Set((profiles ?? []).map((p: any) => String(p.discord_user_id || "")).filter((id: string) => /^\d{17,20}$/.test(id)))];
        const mentions = mentionIds.map(id => "<@" + id + ">").join(" ");
        const score = safe(p1?.username) + " **" + (match.score_player1 ?? 0) + " : " + (match.score_player2 ?? 0) + "** " + safe(p2?.username);
        const kdLine = (match.player1_kills !== null && match.player1_kills !== undefined && match.player1_deaths !== null && match.player1_deaths !== undefined && match.player2_kills !== null && match.player2_kills !== undefined && match.player2_deaths !== null && match.player2_deaths !== undefined)
          ? "\n📊 K/D: **" + safe(p1?.username) + " " + match.player1_kills + "/" + match.player1_deaths + "** · **" + safe(p2?.username) + " " + match.player2_kills + "/" + match.player2_deaths + "**"
          : "";
        let embed: any;
        if (event.event_type === "champion") {
          embed = { title: "🏆 CHAMPION OF " + safe(tournament.name, "THE TOURNAMENT").toLocaleUpperCase("bg-BG"),
            description: "👑 **" + safe(winner?.username) + "** has won the tournament!\n\n🥇 Winner: **" + safe(winner?.username) + "**\n⚔️ Final: " + score + kdLine,
            color: 16766720, footer: { text: "SEXSI TOURNAMENTS · Official champion announcement" }, timestamp: new Date().toISOString() };
        } else if (event.event_type === "forfeit") {
          embed = { title: "🏆 SEXSI TOURNAMENTS",
            description: "**OFFICIAL RESULT · " + safe(tournament.name).toLocaleUpperCase("bg-BG") + "**\n\n⚔️ **Match #" + match.match_number + " | Round " + match.round_number + "**\n\n" + safe(p1?.username) + " **" + (match.score_player1 ?? 0) + " : " + (match.score_player2 ?? 0) + "** " + safe(p2?.username) + "\n\n🥇 **WINNER: " + safe(winner?.username).toLocaleUpperCase("bg-BG") + "**\n\n📊 **Match statistics**\n• " + safe(p1?.username) + ": " + (match.player1_kills ?? 0) + " kills / " + (match.player1_deaths ?? 0) + " deaths\n• " + safe(p2?.username) + ": " + (match.player2_kills ?? 0) + " kills / " + (match.player2_deaths ?? 0) + " deaths\n\n📌 **Reason:** " + safe(match.result_reason, "Forfeit result") + "\n\nThe result has been officially recorded.",
            color: 15158332, footer: { text: "SEXSI TOURNAMENTS · Official match result" }, timestamp: new Date().toISOString() };
        } else {
          embed = { title: "🏆 SEXSI TOURNAMENTS",
            description: "**OFFICIAL RESULT · " + safe(tournament.name).toLocaleUpperCase("bg-BG") + "**\n\n⚔️ **Match #" + match.match_number + " | Round " + match.round_number + "**\n\n" + safe(p1?.username) + " **" + (match.score_player1 ?? 0) + " : " + (match.score_player2 ?? 0) + "** " + safe(p2?.username) + "\n\n🥇 **WINNER: " + safe(winner?.username).toLocaleUpperCase("bg-BG") + "**\n\n📊 **Match statistics**\n• " + safe(p1?.username) + ": " + (match.player1_kills ?? 0) + " kills / " + (match.player1_deaths ?? 0) + " deaths\n• " + safe(p2?.username) + ": " + (match.player2_kills ?? 0) + " kills / " + (match.player2_deaths ?? 0) + " deaths\n\nThe result has been officially recorded.",
            color: 5763719, footer: { text: "SEXSI TOURNAMENTS · Official match result" }, timestamp: new Date().toISOString() };
        }
        const message = await postDiscord(channel.channel_id, { ...(mentions ? { content: mentions } : {}), embeds: [embed], allowed_mentions: { parse: [], users: mentionIds } });
        const { error: sentError } = await db.from("discord_match_event_outbox")
          .update({ status: "sent", discord_message_id: String(message.id), sent_at: new Date().toISOString(), last_error: null }).eq("id", event.id);
        if (sentError) throw sentError;
        results.push({ id: event.id, event_type: event.event_type, sent: true, message_id: message.id });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await db.from("discord_match_event_outbox").update({ status: "failed", last_error: message }).eq("id", event.id);
        console.error("Discord match event failed:", event.event_key, message);
        results.push({ id: event.id, sent: false, error: message });
      }
    }
    return json({ ok: true, processed: results.length, results });
  } catch (error) {
    console.error("notify-discord-match-events error:", error);
    return json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
});