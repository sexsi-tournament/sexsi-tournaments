import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@9.0.6";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);
}

async function sendEmail(
  recipient: string,
  subject: string,
  message: string,
  config: { gmailUser: string; gmailPassword: string; fromName: string },
) {
  const html = `<div style="font-family:Arial,sans-serif;white-space:pre-wrap;line-height:1.6">${escapeHtml(message)}</div>`;
  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user: config.gmailUser,
      pass: config.gmailPassword.replace(/\s+/g, ""),
    },
  });

  try {
    const info = await transporter.sendMail({
      from: { name: config.fromName, address: config.gmailUser },
      to: recipient,
      subject,
      text: message,
      html,
    });
    return { ok: true, detail: info.messageId ?? "Accepted by Gmail SMTP" };
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : String(error) };
  } finally {
    transporter.close();
  }
}


Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token || token === authHeader) return reply({ error: "Unauthorized" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const gmailUser = Deno.env.get("GMAIL_SMTP_USER");
    const gmailPassword = Deno.env.get("GMAIL_SMTP_APP_PASSWORD");
    const fromName = Deno.env.get("GMAIL_FROM_NAME") ?? "SEXSI TOURNAMENTS";
    const provider = "gmail";

    if (!supabaseUrl || !anonKey || !serviceKey || !gmailUser || !gmailPassword) {
      return reply({ error: "Missing required secrets. Configure Supabase URL/keys and Gmail SMTP secrets." }, 500);
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: authError } = await authClient.auth.getUser(token);
    const { data: permitted, error: permissionError } = await authClient.rpc("sexsi_has_admin_permission", { p_permission: "send_emails" });
    if (authError || !userData.user || permissionError || permitted !== true) {
      return reply({ error: "Forbidden: administrator only" }, 403);
    }

    let payload: {
      tournament_id?: unknown;
      subject?: unknown;
      message?: unknown;
      dry_run?: unknown;
      test_only?: unknown;
      list_recipients?: unknown;
      selected_user_ids?: unknown;
      global_players?: unknown;
    };
    try {
      payload = await req.json();
    } catch {
      return reply({ error: "Invalid JSON body" }, 400);
    }

    const globalPlayers = payload.global_players === true;
    const tournamentId = typeof payload.tournament_id === "string" ? payload.tournament_id.trim() : "";
    const subject = typeof payload.subject === "string" ? payload.subject.trim() : "";
    const message = typeof payload.message === "string" ? payload.message.trim() : "";
    const dryRun = payload.dry_run === true;
    const testOnly = payload.test_only === true;
    const listRecipients = payload.list_recipients === true;

    if (!testOnly && !globalPlayers && !tournamentId) return reply({ error: "Tournament is required." }, 400);
    if (!listRecipients && (!subject || subject.length > 180)) {
      return reply({ error: "Subject is required and must be at most 180 characters." }, 400);
    }
    if (!listRecipients && (!message || message.length > 10000)) {
      return reply({ error: "Message is required and must be at most 10000 characters." }, 400);
    }

    const config = { gmailUser, gmailPassword, fromName };
    const testRecipient = userData.user?.email?.trim() ?? "";

    if (testOnly) {
      if (!testRecipient) return reply({ error: "Administrator account has no email address." }, 400);
      const result = await sendEmail(testRecipient, subject, message, config);
      if (!result.ok) {
        return reply({ error: "Gmail SMTP test failed.", detail: result.detail, provider, sent: 0, failed: 1, recipients_count: 1 }, 502);
      }
      return reply({ test_only: true, provider, sent: 1, failed: 0, recipients_count: 1, recipient: testRecipient, provider_response: result.detail, message: `Test email accepted by ${provider}.` });
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    let eligibleUserIds: string[] = [];
    let tournament: { tournament_code: string; game_mode: string | null; team_size: number | null } | null = null;

    if (globalPlayers) {
      const { data: profiles, error: profilesError } = await admin
        .from("profiles")
        .select("id");
      if (profilesError) throw profilesError;
      eligibleUserIds = [...new Set((profiles || []).map((profile) => profile.id).filter(Boolean))];
    } else {
      const { data: foundTournament, error: tournamentError } = await admin
        .from("tournaments")
        .select("id,tournament_code,game_mode,team_size")
        .eq("id", tournamentId)
        .maybeSingle();

      if (tournamentError) throw tournamentError;
      if (!foundTournament?.tournament_code) return reply({ error: "The selected tournament was not found." }, 404);
      tournament = foundTournament;

      if (Number(tournament.team_size) > 1) {
        const { data: readyTeams, error: teamsError } = await admin
          .from("teams")
          .select("id")
          .eq("tournament_code", tournament.tournament_code)
          .eq("status", "ready");
        if (teamsError) throw teamsError;
        const teamIds = (readyTeams || []).map((team) => team.id).filter(Boolean);
        if (teamIds.length) {
          const { data: members, error: membersError } = await admin
            .from("team_members")
            .select("player_id")
            .eq("tournament_code", tournament.tournament_code)
            .eq("member_status", "accepted")
            .in("team_id", teamIds);
          if (membersError) throw membersError;
          eligibleUserIds = [...new Set((members || []).map((member) => member.player_id).filter(Boolean))];
        }
      } else {
        const { data: registrations, error: registrationError } = await admin
          .from("tournament_registrations")
          .select("user_id")
          .eq("tournament_id", tournament.tournament_code);
        if (registrationError) throw registrationError;
        eligibleUserIds = [...new Set((registrations || []).map((row) => row.user_id).filter(Boolean))];
      }
    }

    if (!eligibleUserIds.length) return reply({ error: "No registered players found for this tournament." }, 404);

    const { data: usersData, error: usersError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (usersError) throw usersError;
    const eligibleSet = new Set(eligibleUserIds);
    const eligibleUsers = usersData.users.filter((user) => eligibleSet.has(user.id));
    const { data: profiles, error: profilesError } = await admin
      .from("profiles")
      .select("id,username,player_id")
      .in("id", eligibleUserIds);
    if (profilesError) throw profilesError;

    const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));
    const userMap = new Map(eligibleUsers.map((user) => [user.id, user]));
    const recipientOptions = eligibleUserIds.map((userId) => {
      const user = userMap.get(userId);
      const profile = profileMap.get(userId);
      return {
        user_id: userId,
        username: profile?.username || profile?.player_id || user?.user_metadata?.username || user?.email?.split("@")[0] || "Unknown player",
        email: user?.email?.trim() || null,
      };
    }).sort((a, b) => a.username.localeCompare(b.username));

    if (listRecipients) {
      return reply({
        scope: globalPlayers ? "all_registered_players" : "tournament",
        tournament_id: globalPlayers ? null : tournamentId,
        eligible_count: recipientOptions.length,
        recipients: recipientOptions,
      });
    }

    if (!Array.isArray(payload.selected_user_ids) || payload.selected_user_ids.length === 0) {
      return reply({ error: "Select at least one player. Bulk sending without explicit selection is disabled." }, 400);
    }
    if (payload.selected_user_ids.length > 500 || payload.selected_user_ids.some((id) => typeof id !== "string")) {
      return reply({ error: "Invalid selected player list." }, 400);
    }
    const selectedIds = [...new Set((payload.selected_user_ids as string[]).map((id) => id.trim()).filter(Boolean))];
    if (!selectedIds.length || selectedIds.some((id) => !eligibleSet.has(id))) {
      return reply({ error: "One or more selected players are not registered for this tournament." }, 403);
    }

    const selectedRecipients = recipientOptions.filter((recipient) => selectedIds.includes(recipient.user_id));
    const missingEmail = selectedRecipients.filter((recipient) => !recipient.email);
    if (missingEmail.length) {
      return reply({
        error: "Some selected players do not have a registered email address. Remove them from the selection.",
        players_without_email: missingEmail.map((player) => player.username),
      }, 409);
    }

    if (dryRun) {
      return reply({
        dry_run: true,
        provider,
        scope: globalPlayers ? "all_registered_players" : "tournament",
        tournament_id: globalPlayers ? null : tournamentId,
        recipients_count: selectedRecipients.length,
        recipients: selectedRecipients.map((recipient) => ({ username: recipient.username, email: recipient.email })),
        message: "Preview only. No emails were sent.",
      });
    }

    const results: { email: string; ok: boolean; detail?: string }[] = [];
    for (const recipient of selectedRecipients) {
      const result = await sendEmail(recipient.email!, subject, message, config);
      results.push({ email: recipient.email!, ok: result.ok, detail: result.ok ? undefined : result.detail });
      await new Promise((resolve) => setTimeout(resolve, 600));
    }

    const sent = results.filter((result) => result.ok).length;
    const failed = results.filter((result) => !result.ok);
    return reply({
      provider,
      scope: globalPlayers ? "all_registered_players" : "tournament",
      tournament_id: globalPlayers ? null : tournamentId,
      recipients_count: selectedRecipients.length,
      sent,
      failed: failed.length,
      failures: failed,
    });
  } catch (error) {
    console.error("send-tournament-emails error:", error);
    return reply({ error: error instanceof Error ? error.message : "Unexpected error" }, 500);
  }
});
