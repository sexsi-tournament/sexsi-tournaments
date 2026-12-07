import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const BOT = Deno.env.get("DISCORD_BOT_TOKEN")!;
const DISCORD_PUBLIC_KEY = Deno.env.get("DISCORD_PUBLIC_KEY") || "";
const CHANNEL = "1572861480586444830";
const ORIGIN = "*";
const headers = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers });
}

function hexToBytes(hex: string): Uint8Array {
  if (!/^[0-9a-f]{128}$/i.test(hex)) throw new Error("Invalid Discord signature");
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

async function verifyDiscordRequest(req: Request, rawBody: string): Promise<boolean> {
  const signature = req.headers.get("X-Signature-Ed25519") || "";
  const timestamp = req.headers.get("X-Signature-Timestamp") || "";
  if (!DISCORD_PUBLIC_KEY || !signature || !timestamp || !/^\d+$/.test(timestamp)) return false;
  try {
    const key = await crypto.subtle.importKey("raw", hexToBytes(DISCORD_PUBLIC_KEY), { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify(
      { name: "Ed25519" },
      key,
      hexToBytes(signature),
      new TextEncoder().encode(timestamp + rawBody)
    );
  } catch (error) {
    console.error("Discord signature verification failed:", error);
    return false;
  }
}

function getModalValue(components: any[], customId: string): string {
  for (const row of components || []) {
    for (const component of row.components || []) {
      if (component.custom_id === customId) return String(component.value || "").trim();
    }
  }
  return "";
}

function modalInput(customId: string, label: string, placeholder: string, maxLength: number, style = 1) {
  return {
    type: 1,
    components: [{
      type: 4,
      custom_id: customId,
      label,
      style,
      min_length: 1,
      max_length: maxLength,
      placeholder,
      required: true
    }]
  };
}

async function handleDiscordInteraction(interaction: any): Promise<Response> {
  if (interaction.type === 1) return json({ type: 1 });

  if (interaction.type === 3) {
    const customId = interaction.data?.custom_id;
    if (customId !== "sexsi_lft:team" && customId !== "sexsi_lft:players") {
      return json({ type: 4, data: { content: "This button is no longer active.", flags: 64 } });
    }
    const lookingFor = customId.endsWith(":team") ? "TEAM" : "PLAYERS";
    return json({
      type: 9,
      data: {
        custom_id: "sexsi_lft_submit:" + lookingFor.toLowerCase(),
        title: lookingFor === "TEAM" ? "Find a team" : "Find players",
        components: [
          modalInput("ign", "In-game name", "Your Standoff 2 nickname", 32),
          modalInput("player_id", "Player ID", "Your Standoff 2 ID", 32),
          modalInput("rank", "Rank", "Your current rank", 40),
          modalInput("details", lookingFor === "TEAM" ? "What team are you looking for?" : "What players do you need?", "Role, experience, activity, region...", 180, 2),
          modalInput("contact", "Contact", "Discord username or preferred contact", 80)
        ]
      }
    });
  }

  if (interaction.type === 5) {
    const customId = String(interaction.data?.custom_id || "");
    if (!["sexsi_lft_submit:team", "sexsi_lft_submit:players"].includes(customId)) {
      return json({ type: 4, data: { content: "This form is no longer active.", flags: 64 } });
    }
    if (!BOT) return json({ type: 4, data: { content: "The publishing service is not configured. Please contact a moderator.", flags: 64 } });

    const components = interaction.data?.components || [];
    const ign = getModalValue(components, "ign");
    const playerId = getModalValue(components, "player_id");
    const rank = getModalValue(components, "rank");
    const details = getModalValue(components, "details");
    const contact = getModalValue(components, "contact");
    if (![ign, playerId, rank, details, contact].every(Boolean)) {
      return json({ type: 4, data: { content: "Please complete every field and submit again.", flags: 64 } });
    }

    const isLookingForTeam = customId.endsWith(":team");
    const discordUser = interaction.member?.user || interaction.user || {};
    const discordName = discordUser.global_name || discordUser.username || "Discord player";
    const userId = discordUser.id;
    const payload = {
      embeds: [{
        title: isLookingForTeam ? "🔎 PLAYER LOOKING FOR A TEAM" : "🤝 TEAM LOOKING FOR PLAYERS",
        color: 15548997,
        fields: [
          { name: "🎮 In-game name", value: ign.slice(0, 100), inline: true },
          { name: "🆔 Player ID", value: playerId.slice(0, 100), inline: true },
          { name: "🏅 Rank", value: rank.slice(0, 100), inline: true },
          { name: "🎯 Looking for", value: details.slice(0, 900), inline: false },
          { name: "💬 Contact", value: contact.slice(0, 100), inline: false },
          { name: "👤 Discord", value: userId ? "<@" + userId + ">" : discordName, inline: true }
        ],
        footer: { text: "SEXSI TOURNAMENTS · TEAM FINDER" },
        timestamp: new Date().toISOString()
      }],
      allowed_mentions: { parse: [], users: userId ? [userId] : [] }
    };

    const publish = await fetch("https://discord.com/api/v10/channels/" + CHANNEL + "/messages", {
      method: "POST",
      headers: { Authorization: "Bot " + BOT, "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await publish.json().catch(() => ({}));
    if (!publish.ok) {
      console.error("Discord LFG publish failed:", publish.status, result);
      return json({ type: 4, data: { content: "Your listing could not be published. Please try again or contact a moderator.", flags: 64 } });
    }
    return json({
      type: 4,
      data: {
        content: "✅ Your listing has been published in <#" + CHANNEL + ">.",
        flags: 64
      }
    });
  }

  return json({ type: 4, data: { content: "Unsupported interaction.", flags: 64 } });
}

async function publishTeamFinderPanel(req: Request): Promise<Response> {
  const auth = req.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return json({ error: "Unauthorized" }, 401);

  const client = createClient(URL, ANON, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data, error } = await client.auth.getUser(token);
  const { data: permitted, error: permissionError } = await client.rpc("sexsi_has_admin_permission", { p_permission: "publish_discord" });
  if (error || !data.user || permissionError || permitted !== true) return json({ error: "Forbidden" }, 403);
  if (!BOT) return json({ error: "Discord bot is not configured." }, 500);

  const payload = {
    embeds: [{
      title: "🤝 FIND A TEAM · SEXSI",
      description: "Looking for a team, or do you have a team and need Standoff 2 players?\n\nChoose the appropriate button and complete the short form. Your listing will be published here automatically.\n\n🎮 In-game name and Player ID\n🏅 Rank\n🎯 What you are looking for\n💬 Contact via Discord",
      color: 15548997,
      footer: { text: "SEXSI TOURNAMENTS · LFG" }
    }],
    components: [{ type: 1, components: [
      { type: 2, style: 3, label: "FIND A TEAM", custom_id: "sexsi_lft:team" },
      { type: 2, style: 1, label: "FIND PLAYERS", custom_id: "sexsi_lft:players" }
    ] }]
  };

  const listResponse = await fetch("https://discord.com/api/v10/channels/" + CHANNEL + "/messages?limit=50", {
    headers: { Authorization: "Bot " + BOT }
  });
  const recent = listResponse.ok ? await listResponse.json().catch(() => []) : [];
  const existing = Array.isArray(recent) ? recent.find((m: any) =>
    m.author?.bot && m.embeds?.some((e: any) => e.title === "🤝 FIND A TEAM · SEXSI")
  ) : null;
  const response = await fetch("https://discord.com/api/v10/channels/" + CHANNEL + "/messages" + (existing ? "/" + existing.id : ""), {
    method: existing ? "PATCH" : "POST",
    headers: { Authorization: "Bot " + BOT, "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) return json({ error: "Discord API error", details: result }, 502);
  return json({ success: true, updated: Boolean(existing), channel_id: CHANNEL, message_id: result.id || existing?.id });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // Discord sends signed interaction requests to this same endpoint.
  const signature = req.headers.get("X-Signature-Ed25519");
  if (signature) {
    const rawBody = await req.text();
    if (!(await verifyDiscordRequest(req, rawBody))) return json({ error: "Invalid request signature" }, 401);
    let interaction: any;
    try {
      interaction = JSON.parse(rawBody);
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }
    return await handleDiscordInteraction(interaction);
  }

  // Admin-only route used by the SEXSI dashboard to publish or refresh the panel.
  return await publishTeamFinderPanel(req);
});
