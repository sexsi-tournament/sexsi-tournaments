import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BOT = Deno.env.get("DISCORD_BOT_TOKEN")!;
const CHANNEL_ID = "1572860346702495784";
const BRACKET_URL = "https://sexsi-tournament.github.io/sexsi-tournaments/2v2-bracket.html";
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
  if (payload.content) { const original = payload.content; const en = await translateBgEn(original); if (en !== original) payload.content = original + "\n🇬🇧 " + en; }
  for (const embed of payload.embeds ?? []) {
    if (embed.title) { const original = embed.title; const en = await translateBgEn(original.replace("🏆 ", "").replace("📅 ", "")); if (en !== original.replace("🏆 ", "").replace("📅 ", "")) embed.title = original + " | " + en; }
    if (embed.description && !embed.description.includes("```") && !embed.description.includes("**")) { const original = embed.description; const en = await translateBgEn(original); if (en !== original) embed.description = original + "\n\n━━━━━━━━━━━━━━━━\n🇬🇧 " + en; }
    for (const field of embed.fields ?? []) { if (field.name) { const original = field.name; const en = await translateBgEn(original); if (en !== original) field.name = original + " / " + en; } }
    if (embed.footer?.text) { const original = embed.footer.text; const en = await translateBgEn(original); if (en !== original) embed.footer.text = original + " | " + en; }
  }
  for (const row of payload.components ?? []) for (const component of row.components ?? []) { if (component.label) { const original = component.label; const en = await translateBgEn(original); if (en !== original) component.label = original + " / " + en; } }
  return payload;
}

async function sha256(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}
function clean(value: unknown) {
  return String(value ?? "—").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").slice(0, 80);
}
function dateTime(value: string) {
  return new Intl.DateTimeFormat("bg-BG", {
    timeZone: "Europe/Sofia", dateStyle: "full", timeStyle: "short", hour12: false
  }).format(new Date(value));
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  const hook = req.headers.get("x-sexsi-hook") || "";
  const { data: cfg, error: cfgError } = await db.from("discord_sync_config")
    .select("secret_hash").eq("id", 1).single();
  if (cfgError || !cfg || !hook || await sha256(hook) !== cfg.secret_hash) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  let payload: any;
  try { payload = await req.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  const matchId = String(payload?.match_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(matchId)) return Response.json({ error: "Invalid match_id" }, { status: 400 });

  const { data: m, error } = await db.from("matches")
    .select("id,tournament_id,round_number,match_number,scheduled_at,player1_id,player2_id,profiles1:profiles!matches_player1_id_fkey(username),profiles2:profiles!matches_player2_id_fkey(username)")
    .eq("id", matchId).single();
  if (error || !m) return Response.json({ error: "Match not found", detail: error?.message }, { status: 404 });
  if (!m.scheduled_at || !m.player1_id || !m.player2_id) {
    return Response.json({ skipped: true, reason: "Match is not fully scheduled" });
  }

  const { data: tournament } = await db.from("tournaments").select("name,status").eq("id", m.tournament_id).maybeSingle();
  if (["completed","finished","cancelled","archived"].includes(String(tournament?.status ?? "").toLowerCase())) {
    return Response.json({ skipped: true, reason: "Tournament is archived" });
  }
  const p1 = clean((m as any).profiles1?.username);
  const p2 = clean((m as any).profiles2?.username);
  const when = dateTime(m.scheduled_at);
  const body = {
    content: "🔔 **NEW MATCH SCHEDULED IN SEXSI TOURNAMENTS**",
    embeds: [{
      title: "📅 MATCH SCHEDULED · SEXSI",
      color: 3447003,
      fields: [
        { name: "🏆 Tournament", value: clean(tournament?.name ?? "SEXSI TOURNAMENTS"), inline: false },
        { name: "⚔️ Match", value: "Match **" + m.match_number + "** / Match **" + m.match_number + "** · Round **" + m.round_number + "** / Round **" + m.round_number + "**", inline: true },
        { name: "👥 Players", value: "**" + p1 + "** vs **" + p2 + "** / **" + p1 + "** vs **" + p2 + "**", inline: true },
        { name: "🕒 Date and time", value: "**" + when + "** (Bulgarian time)", inline: false }
      ],
      footer: { text: "SEXSI TOURNAMENTS · Automatic notification" },
      timestamp: new Date().toISOString()
    }],
    components: [{
      type: 1,
      components: [{ type: 2, style: 5, label: "OPEN BRACKET", url: BRACKET_URL }]
    }]
  };
  await addEnglishTranslation(body);
  const response = await fetch("https://discord.com/api/v10/channels/" + CHANNEL_ID + "/messages", {
    method: "POST",
    headers: { "Authorization": "Bot " + BOT, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("Discord schedule notification failed", response.status, result);
    return Response.json({ error: "Discord API error", status: response.status }, { status: 502 });
  }
  return Response.json({ ok: true, message_id: result.id, channel_id: CHANNEL_ID });
});