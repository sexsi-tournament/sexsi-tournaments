import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BOT = Deno.env.get("DISCORD_BOT_TOKEN")!;
const db = createClient(URL, SERVICE);

const translationCache = new Map<string, string>();
async function translateBgEn(value: string): Promise<string> {
  const original = String(value ?? "");
  if (translationCache.has(original)) return translationCache.get(original)!;
  if (!original.trim() || new TextEncoder().encode(original).length > 480 || original.includes("https://") || original.includes("http://")) return original;
  try {
    const params = new URLSearchParams({ q: original, langpair: "bg|en", mt: "1" });
    const response = await fetch("https://api.mymemory.translated.net/get?" + params.toString(), { headers: { "Accept": "application/json" }, signal: AbortSignal.timeout(6500) });
    if (!response.ok) return original;
    const data = await response.json();
    const translated = String(data?.responseData?.translatedText ?? "").trim();
    if (Number(data?.responseStatus) !== 200 || !translated || translated.toUpperCase().includes("MYMEMORY WARNING")) return original;
    if (translationCache.size > 300) translationCache.clear();
    translationCache.set(original, translated);
    return translated;
  } catch (error) { console.warn("MyMemory translation unavailable:", error); return original; }
}

async function addEnglishTranslation(payload: any) {
  for (const embed of payload.embeds ?? []) {
    if (embed.title) { const original = embed.title; const en = await translateBgEn(original.replace("🏆 ", "")); if (en !== original.replace("🏆 ", "")) embed.title = original + " | " + en; }
    if (embed.description && !embed.description.includes("```") && !embed.description.includes("**")) { const original = embed.description; const en = await translateBgEn(original); if (en !== original) embed.description = original + "\n\n━━━━━━━━━━━━━━━━\n🇬🇧 " + en; }
    for (const field of embed.fields ?? []) {
      if (field.name) { const original = field.name; const en = await translateBgEn(original); if (en !== original) field.name = original + " / " + en; }
      if (field.value && !/[0-9]/.test(field.value) && !field.value.includes("**") && !field.value.includes("\n")) { const original = field.value; const en = await translateBgEn(original); if (en !== original) field.value = original + "\n🇬🇧 " + en; }
    }
    if (embed.footer?.text) { const original = embed.footer.text; const en = await translateBgEn(original); if (en !== original) embed.footer.text = original + " | " + en; }
  }
  for (const row of payload.components ?? []) for (const component of row.components ?? []) { if (component.label) { const original = component.label; const en = await translateBgEn(original); if (en !== original) component.label = original + " / " + en; } }
  return payload;
}

const cors = {
  "Access-Control-Allow-Origin": "https://sexsi-tournament.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-sexsi-hook",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

async function sha256(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}
function dateTime(value: string | null) {
  if (!value) return "Time to be determined";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Sofia", day: "2-digit", month: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false
  }).format(new Date(value));
}
function clean(value: unknown) {
  return String(value ?? "—").replace(/\s+/g, " ").slice(0, 70);
}
function matchLine(m: any, kind: "live" | "upcoming" | "completed") {
  const a = clean(m.player1_name);
  const b = clean(m.player2_name);
  const label = "Match " + m.match_number + " · Round " + m.round_number;
  if (kind === "completed") {
    const winner = clean(m.winner_name);
    const score = String(m.score_player1 ?? 0) + ":" + String(m.score_player2 ?? 0);
    const extra = m.result_type === "forfeit" ? " · forfeit" : "";
    return "🏁 **" + label + "**\n" + a + " " + score + " " + b + " · Winner: **" + winner + "**" + extra;
  }
  if (kind === "live") {
    const score = String(m.score_player1 ?? 0) + ":" + String(m.score_player2 ?? 0);
    return "🔴 **" + label + " · LIVE**\n" + a + " " + score + " " + b;
  }
  const when = dateTime(m.scheduled_at);
  return "🕒 **" + label + "**\n" + a + " vs " + b + " · " + when;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers: cors });

  const secret = req.headers.get("x-sexsi-hook") || "";
  const { data: cfg, error: cfgError } = await db.from("discord_sync_config")
    .select("secret_hash").eq("id", 1).single();
  if (cfgError || !cfg || !secret || await sha256(secret) !== cfg.secret_hash) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: cors });
  }

  const payload = {
    embeds: [{
      title: "📊 MATCH STATUS · SEXSI 2V2",
      description: "Live match information for **SEXSI 2V2 CUP #001**. The match schedule will appear here after the official team bracket is generated.",
      color: 3447003,
      fields: [
        { name: "🔴 LIVE MATCHES", value: "There are no live 2V2 matches right now.", inline: false },
        { name: "🟡 UPCOMING MATCHES", value: "The 2V2 bracket has not been generated yet.", inline: false },
        { name: "⚫ COMPLETED MATCHES", value: "No 2V2 matches have been completed yet.", inline: false }
      ],
      footer: { text: "SEXSI TOURNAMENTS · 2V2 match updates" },
      timestamp: new Date().toISOString()
    }],
    components: [{
      type: 1,
      components: [{ type: 2, style: 5, label: "OPEN 2V2 TOURNAMENT", url: "https://sexsi-tournament.github.io/sexsi-tournaments/2v2-bracket.html" }]
    }]
  };
  await addEnglishTranslation(payload);

  const { data: state } = await db.from("discord_match_feed_state")
    .select("channel_id,message_id").eq("id", 1).single();
  if (!state?.channel_id) return Response.json({ error: "Feed channel is not configured" }, { status: 500, headers: cors });

  // English-only match feed.
  const auth = { "Authorization": "Bot " + BOT, "Content-Type": "application/json" };
  let messageId = state.message_id;
  if (messageId) {
    const check = await fetch("https://discord.com/api/v10/channels/" + state.channel_id + "/messages/" + messageId, {
      headers: { "Authorization": "Bot " + BOT }
    });
    if (check.status === 404) messageId = null;
    else if (!check.ok) return Response.json({ error: "Could not inspect existing feed message", status: check.status }, { status: 502, headers: cors });
  }
  if (!messageId) {
    const list = await fetch("https://discord.com/api/v10/channels/" + state.channel_id + "/messages?limit=50", {
      headers: { "Authorization": "Bot " + BOT }
    });
    if (!list.ok) return Response.json({ error: "Could not read Discord channel", status: list.status }, { status: 502, headers: cors });
    const messages = await list.json();
    const found = messages.find((m: any) => m.author?.bot && m.embeds?.some((e: any) => String(e.title ?? "").startsWith("📊 MATCH STATUS · SEXSI")));
    if (found) messageId = found.id;
  }

  const endpoint = "https://discord.com/api/v10/channels/" + state.channel_id + "/messages" + (messageId ? "/" + messageId : "");
  const response = await fetch(endpoint, {
    method: messageId ? "PATCH" : "POST",
    headers: auth,
    body: JSON.stringify(payload)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) return Response.json({ error: "Discord API error", details: body }, { status: 502, headers: cors });

  await db.from("discord_match_feed_state").upsert({
    id: 1, channel_id: state.channel_id, message_id: body.id, updated_at: new Date().toISOString()
  });

  // Keep the dedicated 2V2 team registration channel current.
  const { data: signupState } = await db.from("discord_tournament_signup_state")
    .select("channel_id,message_id").eq("id", 1).single();
  let signupResult: any = { status: "not_configured" };
  if (signupState?.channel_id) {
    const { data: settings, error: settingsError } = await db.from("sexsi_tournament_team_settings")
      .select("tournament_code,registration_open,max_teams,prize_pool")
      .eq("tournament_code", "SEXSI-2V2-001").maybeSingle();
    if (settingsError) {
      signupResult = { status: "database_error" };
    } else {
      let teamCount = 0, playerCount = 0;
      if (settings) {
        const [teamResult, playerResult] = await Promise.all([
          db.from("teams").select("id", { count: "exact", head: true })
            .eq("tournament_code", settings.tournament_code).in("status", ["pending_invite", "ready"]),
          db.from("team_members").select("player_id", { count: "exact", head: true })
            .eq("tournament_code", settings.tournament_code).eq("member_status", "accepted")
        ]);
        if (teamResult.error || playerResult.error) {
          signupResult = { status: "database_error" };
        } else {
          teamCount = teamResult.count ?? 0;
          playerCount = playerResult.count ?? 0;
        }
      }
      if (signupResult.status !== "database_error") {
        const maxTeams = Number(settings?.max_teams ?? 16);
        const open = Boolean(settings?.registration_open) && teamCount < maxTeams;
        const description = settings
          ? "**SEXSI 2V2 CUP #001**\n\n"
            + "🎮 Format: **2V2 · BO1**\n"
            + "👥 Teams registered: **" + teamCount + "/" + maxTeams + "**\n"
            + "🧑‍🤝‍🧑 Players registered: **" + playerCount + "/" + (maxTeams * 2) + "**\n"
            + "💰 Prize pool: **" + clean(settings.prize_pool || "3000 GOLD") + "**\n"
            + "🎟️ Entry: **FREE**\n"
            + "📊 Registration: **" + (open ? "OPEN" : "CLOSED") + "**\n\n"
            + (open ? "Create a team or join with your teammate's one-time code on the website."
                    : "Registration is currently closed or all team slots are full.")
            + "\n\n━━━━━━━━━━━━━━━━\n🇬🇧 **SEXSI 2V2 CUP #001**\n\n"
            + "🎮 Format: **2V2 · BO1**\n"
            + "👥 Teams registered: **" + teamCount + "/" + maxTeams + "**\n"
            + "🧑‍🤝‍🧑 Players registered: **" + playerCount + "/" + (maxTeams * 2) + "**\n"
            + "💰 Prize pool: **" + clean(settings.prize_pool || "3000 GOLD") + "**\n"
            + "🎟️ Entry: **FREE**\n"
            + "📊 Registration: **" + (open ? "OPEN" : "CLOSED") + "**\n\n"
            + (open ? "Create a team or join with your teammate's one-time code on the website."
                    : "Registration is currently closed or all team slots are full.")
          : "There is currently no active team tournament registration.";
        const signupPayload: any = {
          embeds: [{
            title: "🏆 TOURNAMENT REGISTRATION · SEXSI 2V2",
            description,
            color: open ? 15548997 : 5793266,
            footer: { text: "SEXSI TOURNAMENTS · Team registration" },
            timestamp: new Date().toISOString()
          }],
          components: open ? [{
            type: 1,
            components: [
              { type: 2, style: 5, label: "CREATE / JOIN TEAM", url: "https://sexsi-tournament.github.io/sexsi-tournaments/profile.html#sexsi2v2Card" },
              { type: 2, style: 5, label: "OPEN WEBSITE", url: "https://sexsi-tournament.github.io/sexsi-tournaments/" }
            ]
          }] : []
        };
        let signupMessageId = signupState.message_id;
        if (signupMessageId) {
          const check = await fetch("https://discord.com/api/v10/channels/" + signupState.channel_id + "/messages/" + signupMessageId, {
            headers: { "Authorization": "Bot " + BOT }
          });
          if (check.status === 404) signupMessageId = null;
          else if (!check.ok) signupResult = { status: "inspect_failed", http_status: check.status };
        }
        if (!signupMessageId && signupResult.status !== "inspect_failed") {
          const list = await fetch("https://discord.com/api/v10/channels/" + signupState.channel_id + "/messages?limit=50", {
            headers: { "Authorization": "Bot " + BOT }
          });
          if (list.ok) {
            const messages = await list.json();
            const found = messages.find((m: any) => m.author?.bot && m.embeds?.some((e: any) =>
              String(e.title ?? "").startsWith("🏆 TOURNAMENT REGISTRATION")));
            if (found) signupMessageId = found.id;
          }
        }
        if (signupResult.status !== "inspect_failed") {
          const endpoint = "https://discord.com/api/v10/channels/" + signupState.channel_id + "/messages" + (signupMessageId ? "/" + signupMessageId : "");
          const response = await fetch(endpoint, {
            method: signupMessageId ? "PATCH" : "POST",
            headers: { "Authorization": "Bot " + BOT, "Content-Type": "application/json" },
            body: JSON.stringify(signupPayload)
          });
          const body = await response.json().catch(() => ({}));
          if (response.ok) {
            await db.from("discord_tournament_signup_state").upsert({
              id: 1, channel_id: signupState.channel_id, message_id: body.id,
              tournament_id: null, updated_at: new Date().toISOString()
            });
            signupResult = { status: open ? "registration_open" : "registration_closed", message_id: body.id, teams: teamCount, max_teams: maxTeams };
          } else signupResult = { status: "discord_error", http_status: response.status };
        }
      }
    }
  }

  // Publish the live website leaderboard to its dedicated Discord channel.
  let leaderboardResult = { status: "not_configured" };
  const { data: leaderboardState } = await db.from("discord_leaderboard_state")
    .select("channel_id,message_id").eq("id", 1).single();

  if (leaderboardState && leaderboardState.channel_id) {
    const { data: leaderboardRows, error: leaderboardError } = await db
      .from("sexsi_player_points")
      .select("user_id,wins,losses,points,matches_played,kills,deaths,kd_matches")
      .order("points", { ascending: false })
      .order("wins", { ascending: false })
      .order("matches_played", { ascending: false });

    if (leaderboardError) {
      leaderboardResult = { status: "database_error", detail: leaderboardError.message };
    } else {
      const playerIds = (leaderboardRows || []).map(p => p.user_id);
      const { data: leaderboardProfiles, error: profilesError } = playerIds.length
        ? await db.from("profiles").select("id,username").in("id", playerIds)
        : { data: [], error: null };
      if (profilesError) {
        leaderboardResult = { status: "database_error", detail: profilesError.message };
      } else {
        const profileNames = new Map((leaderboardProfiles || []).map(p => [p.id, p.username]));
        const ranked = (leaderboardRows || []).map(p => ({
        username: clean(profileNames.get(p.user_id) || "Player").slice(0, 12),
        wins: Number(p.wins || 0),
        losses: Number(p.losses || 0),
        points: Number(p.points || 0),
        played: Number(p.matches_played || 0),
        kills: Number(p.kills || 0),
        deaths: Number(p.deaths || 0),
        kdMatches: Number(p.kd_matches || 0)
      }));
      const kdValue = (p: typeof ranked[number]) => p.deaths > 0 ? p.kills / p.deaths : (p.kills > 0 ? Number.POSITIVE_INFINITY : -1);
      ranked.sort((a, b) => {
        const kdA = kdValue(a);
        const kdB = kdValue(b);
        if (kdA !== kdB) return kdB > kdA ? 1 : -1;
        return b.points - a.points || b.wins - a.wins || b.played - a.played || a.username.localeCompare(b.username, "bg");
      });

      const leaderboardText = ranked.length
        ? "```\n" +
          " # | PLAYER       | PTS | W | L |  K/D\n" +
          "---+--------------+-----+---+---+------\n" +
          ranked.slice(0, 25).map((p, i) => {
            const hasStats = p.kills > 0 || p.deaths > 0;
            const kd = hasStats
              ? (p.deaths === 0 ? (p.kills > 0 ? "∞" : "0.00") : (p.kills / p.deaths).toFixed(2))
              : "—";
            return " " + String(i + 1).padStart(2, " ") + " | " +
              p.username.padEnd(12, " ") + " | " +
              String(p.points).padStart(3, " ") + " | " +
              String(p.wins).padStart(1, " ") + " | " +
              String(p.losses).padStart(1, " ") + " | " +
              kd.padStart(4, " ");
          }).join("\n") +
          "\n```"
        : "No player statistics have been recorded yet.";

      const leaderboardPayload = {
        embeds: [{
          title: "🏆 LEADERBOARD · SEXSI TOURNAMENTS",
          description: "✨━━━━━━━━━━━━━━━━━━━━✨\\n" + leaderboardText + "\\n✨━━━━━━━━━━━━━━━━━━━━✨",
          color: 16766720,
          footer: { text: "👑 ✨ Official leaderboard · K/D is updated when match results are submitted ✨" },
          timestamp: new Date().toISOString()
        }],
        components: [{
          type: 1,
          components: [{ type: 2, style: 5, label: "OPEN WEBSITE", url: "https://sexsi-tournament.github.io/sexsi-tournaments/" }]
        }]
      };

      await addEnglishTranslation(leaderboardPayload);
      let leaderboardMessageId = leaderboardState.message_id;
      if (leaderboardMessageId) {
        const check = await fetch("https://discord.com/api/v10/channels/" + leaderboardState.channel_id + "/messages/" + leaderboardMessageId, {
          headers: { "Authorization": "Bot " + BOT }
        });
        if (check.status === 404) leaderboardMessageId = null;
        else if (!check.ok) leaderboardResult = { status: "inspect_failed", http_status: check.status };
      }

      if (leaderboardResult.status !== "inspect_failed") {
        if (!leaderboardMessageId) {
          const list = await fetch("https://discord.com/api/v10/channels/" + leaderboardState.channel_id + "/messages?limit=50", {
            headers: { "Authorization": "Bot " + BOT }
          });
          if (list.ok) {
            const messages = await list.json();
            const found = messages.find(m => m.author && m.author.bot && m.embeds && m.embeds.some(e => e.title === "🏆 LEADERBOARD · SEXSI TOURNAMENTS"));
            if (found) leaderboardMessageId = found.id;
          }
        }

        const leaderboardEndpoint = "https://discord.com/api/v10/channels/" + leaderboardState.channel_id + "/messages" + (leaderboardMessageId ? "/" + leaderboardMessageId : "");
        const leaderboardResponse = await fetch(leaderboardEndpoint, {
          method: leaderboardMessageId ? "PATCH" : "POST",
          headers: auth,
          body: JSON.stringify(leaderboardPayload)
        });
        const leaderboardBody = await leaderboardResponse.json().catch(() => ({}));
        if (leaderboardResponse.ok) {
          await db.from("discord_leaderboard_state").upsert({
            id: 1, channel_id: leaderboardState.channel_id, message_id: leaderboardBody.id, updated_at: new Date().toISOString()
          });
          leaderboardResult = { status: "updated", message_id: leaderboardBody.id, players: ranked.length };
        } else {
          leaderboardResult = { status: "discord_error", http_status: leaderboardResponse.status, details: leaderboardBody };
        }
      }
      }
    }
  }

  return Response.json({
    success: true, action: messageId ? "updated" : "created",
    message_id: body.id, live: live.length, upcoming: upcoming.length, completed: completed.length,
    signup: signupResult, leaderboard: leaderboardResult
  }, { headers: cors });
});
