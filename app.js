
const SUPABASE_URL = "https://fyxlwcoochsuzhqostpe.supabase.co";
const SUPABASE_KEY = "sb_publishable_B_y2VUBIRuOdtN_57EJplQ_e-xoC5YP";

if (!window.sexsiSupabase && window.supabase) {
  window.sexsiSupabase = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY,
    {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true
      }
    }
  );
}

const db = window.sexsiSupabase;
const ADMIN_ID = "13f1ada8-cd05-4c31-8940-4fb1790cb90e";

function showPlayerDashboard(user, playerId) {
  document.getElementById("register").style.display = "none";
  document.getElementById("playerDashboard").style.display = "block";

  document.getElementById("playerName").textContent =
    user.user_metadata?.username || "PLAYER";

  document.getElementById("playerEmail").textContent =
    user.email || "";

  document.getElementById("playerId").textContent =
    playerId || "НЯМА ДОБАВЕНО ID";

  document.getElementById("editPlayerGameId").value =
    playerId || "";

  const adminPanel = document.getElementById("adminPanel");
  if (adminPanel) adminPanel.style.display = "none";
  if (db && user?.id) {
    db.rpc("sexsi_admin_get_access").then(({ data: access, error }) => {
      if (error) {
        console.error("Admin access check failed:", error.message);
        return;
      }
      const authorized = !!access?.authorized;
      if (adminPanel) adminPanel.style.display = authorized ? "block" : "none";
      const quizControls = document.getElementById("publishQuizControlButton")?.closest("div");
      if (quizControls) quizControls.hidden = !access?.permissions?.includes("publish_discord");
    }).catch(error => console.error("Admin access check failed:", error));
  }

  loadDiscordLinkStatus();
  loadSexsi2v2Panel();
  loadPlayerXP();
  loadMyTournamentMatches(user.id);
  loadMyRewardPayouts(user.id);
}

async function loadPlayerXP() {
  const rankBadge = document.getElementById("playerRankBadge");
  const totalElement = document.getElementById("playerTotalXP");
  const progressElement = document.getElementById("playerXPProgress");
  const progressText = document.getElementById("playerXPProgressText");
  const remainingElement = document.getElementById("playerXPRemaining");
  const message = document.getElementById("playerXPMessage");

  if (!rankBadge || !totalElement || !progressElement ||
      !progressText || !remainingElement || !message) return;

  message.textContent = "Зареждане на нивото...";

  const { data, error } = await db.rpc("sexsi_get_my_xp");

  if (error) {
    console.error("Player XP error:", error.message);
    message.textContent = "XP информацията временно не е достъпна.";
    return;
  }

  const xpData = Array.isArray(data) ? data[0] : data;

  if (!xpData) {
    message.textContent = "Все още няма налична XP информация.";
    return;
  }

  const totalXP = Math.max(0, Number(xpData.total_xp) || 0);
  const progress = Math.min(100, Math.max(0, Number(xpData.progress_percent) || 0));
  const rank = xpData.rank_name || "Rookie";
  const nextRankXP = xpData.next_rank_xp;
  const xpRemaining = Math.max(0, Number(xpData.xp_to_next) || 0);

  const nextRankNames = {
    Rookie: "AMATEUR",
    Amateur: "PRO",
    Pro: "ELITE",
    Elite: "LEGEND"
  };

  const rankKey = String(rank).trim().toLowerCase();
  const rankStyles = {
    rookie: ["◆ ROOKIE ◆", "#59616d", "#f0f2f5", "#aab3c0", "#171b22"],
    amateur: ["✦ AMATEUR ✦", "#087da8", "#e4f8ff", "#50d5ff", "#0d2634"],
    pro: ["✧ PRO ✧", "#7134a5", "#f6e7ff", "#d49aff", "#241331"],
    elite: ["★ ELITE ★", "#b47a12", "#fff4c7", "#ffe07a", "#30240c"],
    legend: ["♛  LEGEND  ♛", "#9b202d", "#fff8df", "#fff0b0", "#3a1018"]
  };
  const style = rankStyles[rankKey] || rankStyles.rookie;
  rankBadge.className = "rank-badge rank-" + rankKey;
  rankBadge.textContent = style[0];
  rankBadge.style.setProperty("background", "linear-gradient(110deg," + style[1] + ",#e8ad3e," + style[1] + ")", "important");
  rankBadge.style.setProperty("color", style[2], "important");
  rankBadge.style.setProperty("border", "2px solid " + style[3], "important");
  rankBadge.style.setProperty("box-shadow", "0 0 12px " + style[3] + ",0 0 28px " + style[1], "important");
  rankBadge.style.setProperty("padding", "9px 14px", "important");
  rankBadge.style.setProperty("font-weight", "1000", "important");
  const levelCard = document.getElementById("playerLevelCard");
  if (levelCard) {
    levelCard.classList.remove("rank-rookie", "rank-amateur", "rank-pro", "rank-elite", "rank-legend");
    levelCard.classList.add("rank-" + rankKey);
    levelCard.style.setProperty("background", "linear-gradient(125deg," + style[4] + ",#111114)", "important");
    levelCard.style.setProperty("border", "2px solid " + style[3], "important");
    levelCard.style.setProperty("box-shadow", "0 0 30px " + style[1] + ",inset 5px 0 0 " + style[3], "important");
  }
  totalElement.textContent = totalXP.toLocaleString("en-GB") + " XP";
  progressElement.style.width = progress + "%";

  if (nextRankXP === null || nextRankXP === undefined) {
    progressText.textContent = "МАКСИМАЛНО НИВО";
    remainingElement.textContent = "Достигнат е ранг LEGEND";
  } else {
    progressText.textContent =
      totalXP.toLocaleString("en-GB") + " / " +
      Number(nextRankXP).toLocaleString("en-GB") + " XP";
    remainingElement.textContent =
      xpRemaining.toLocaleString("en-GB") + " XP до " +
      (nextRankNames[rank] || "СЛЕДВАЩИЯ РАНГ");
  }

  message.textContent = "";
}


async function loadMyRewardPayouts(userId){
  const container=document.getElementById("myRewardPayouts");
  if(!container)return;
  container.replaceChildren();
  if(!userId){
    container.textContent="Влез в профила си, за да виждаш наградите.";
    return;
  }

  const {data,error}=await db.rpc("sexsi_get_my_reward");
  if(error){
    console.error("My rewards error:",error.message);
    container.textContent="Наградите временно не са достъпни.";
    return;
  }

  const rewards=Array.isArray(data)?data:[];
  if(!rewards.length){
    container.textContent="Все още нямаш регистрирани награди.";
    return;
  }

  rewards.forEach(item=>{
    const card=document.createElement("article");
    card.style.cssText="padding:14px;margin-top:10px;background:#151515;border:1px solid #383033;border-radius:7px";

    const title=document.createElement("strong");
    title.textContent="TOURNAMENT REWARD";
    const amount=document.createElement("p");
    amount.textContent=Number(item.reward_amount).toLocaleString("en-GB")+" "+item.reward_currency;

    const status=document.createElement("p");
    if(item.reward_status==="confirmed"){
      status.textContent="ПОЛУЧАВАНЕТО Е ПОТВЪРДЕНО"+(item.confirmed_at?" · "+new Date(item.confirmed_at).toLocaleString("en-GB"):"");
      status.style.color="#65e69a";
    }else if(item.reward_status==="sent"){
      status.textContent="НАГРАДАТА Е ИЗПРАТЕНА"+(item.sent_at?" · "+new Date(item.sent_at).toLocaleString("en-GB"):"");
      status.style.color="#e9bd59";
    }else{
      status.textContent="НАГРАДАТА ОЧАКВА ИЗПЛАЩАНЕ";
      status.style.color="#aaa";
    }

    card.append(title,amount,status);

    if(item.proof_path){
      const proofButton=document.createElement("button");
      proofButton.type="button";
      proofButton.textContent="ВИЖ ДОКАЗАТЕЛСТВОТО";
      proofButton.style.marginRight="8px";
      proofButton.addEventListener("click",async()=>{
        const {data:proofData,error:proofError}=await db.storage.from("reward-proofs").createSignedUrl(item.proof_path,300);
        if(proofError){
          alert("Доказателството временно не може да бъде отворено: "+proofError.message);
          return;
        }
        window.open(proofData.signedUrl,"_blank","noopener");
      });
      card.appendChild(proofButton);
    }

    if(item.reward_status==="sent"){
      const button=document.createElement("button");
      button.type="button";
      button.textContent="ПОТВЪРДИ ПОЛУЧАВАНЕТО";
      button.addEventListener("click",async()=>{
        if(!confirm("Потвърждаваш ли, че получи "+Number(item.reward_amount).toLocaleString("en-GB")+" "+item.reward_currency+"?"))return;
        button.disabled=true;
        button.textContent="ПОТВЪРЖДАВАНЕ...";
        const {error:confirmError}=await db.rpc("sexsi_confirm_reward",{
          p_reward_id:item.reward_id
        });
        if(confirmError){
          alert("Грешка при потвърждаване: "+confirmError.message);
          button.disabled=false;
          button.textContent="ПОТВЪРДИ ПОЛУЧАВАНЕТО";
          return;
        }
        await loadMyRewardPayouts(userId);
      });
      card.appendChild(button);
    }

    container.appendChild(card);
  });
}

async function loadPlayerProfile(user) {
  const { data, error } = await db.rpc("sexsi_get_my_player_id");

  if (error) {
    console.error("Player ID error:", error.message);
  }

  showPlayerDashboard(user, data || "");
}

/* CURRENT TOURNAMENT MATCHES */
async function loadMyTournamentMatches(userId) {
  const container = document.getElementById("myTournamentMatches");
  if (!container) return;
  container.replaceChildren();
  const note = document.createElement("p");
  note.className = "message";
  note.textContent = userId
    ? "Your 2V2 match schedule will appear here once the administrator generates the tournament bracket."
    : "Log in to view your tournament information.";
  container.appendChild(note);
}

const refreshMyTournamentsButton = document.getElementById("refreshMyTournaments");
if (refreshMyTournamentsButton) {
  refreshMyTournamentsButton.addEventListener("click", async function() {
    refreshMyTournamentsButton.disabled = true;
    const { data } = await db.auth.getSession();
    await loadMyTournamentMatches(data.session?.user?.id || "");
    refreshMyTournamentsButton.disabled = false;
  });
}

// РЕГИСТРАЦИЯ
document.getElementById("registerForm").addEventListener("submit", async function(event) {
  event.preventDefault();

  const username = document.getElementById("username").value.trim();
  const playerGameId = document.getElementById("playerGameId").value.trim();
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  const message = document.getElementById("registerMessage");
  const usernameRule = /^[\p{L}\p{N}]+(?:_[\p{L}\p{N}]+)*$/u;
  if (username.length < 3 || username.length > 16 || !usernameRule.test(username)) {
    message.textContent = "Невалидно потребителско име. Използвай 3–16 букви или цифри; разрешена е само единична долна черта между думите. Точки и други символи не са позволени.";
    message.style.color = "#ff7777";
    document.getElementById("username").focus();
    return;
  }
  message.style.color = "";
  message.textContent = "Създаване на акаунт...";

  const { error } = await db.auth.signUp({
    email: email,
    password: password,
    options: {
      emailRedirectTo: "https://sexsi-tournament.github.io/sexsi-tournaments/profile.html",
      data: {
        username: username,
        player_id: playerGameId
      }
    }
  });

  if (error) {
    message.textContent = "Грешка: " + error.message;
    return;
  }

  message.textContent =
    "Успешна регистрация! Провери имейла си за потвърждение.";
});

// ВХОД
document.getElementById("loginForm").addEventListener("submit", async function(event) {
  event.preventDefault();

  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;
  const message = document.getElementById("loginMessage");

  message.textContent = "Влизане...";

  const { data, error } = await db.auth.signInWithPassword({
    email: email,
    password: password
  });

  if (error) {
    message.textContent = "Грешка: " + error.message;
    return;
  }

  message.textContent = "Успешен вход!";

  await loadPlayerProfile(data.user);
});

// ВЪЗСТАНОВЯВАНЕ НА ЗАБРАВЕНА ПАРОЛА
const forgotPasswordButton = document.getElementById("forgotPasswordButton");
if (forgotPasswordButton) {
  forgotPasswordButton.addEventListener("click", async function() {
    const email = document.getElementById("loginEmail").value.trim();
    const message = document.getElementById("forgotPasswordMessage");
    if (!email) {
      message.textContent = "Първо въведи имейл адреса, с който си регистриран.";
      message.style.color = "#ff7777";
      document.getElementById("loginEmail").focus();
      return;
    }
    forgotPasswordButton.disabled = true;
    message.style.color = "#aaa";
    message.textContent = "Изпращане на линк за възстановяване...";
    const redirectUrl = new URL(window.location.href);
    redirectUrl.searchParams.set("password-recovery", "1");
    redirectUrl.hash = "";
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl.toString() });
    forgotPasswordButton.disabled = false;
    if (error) {
      message.style.color = "#ff7777";
      message.textContent = "Неуспешно изпращане: " + error.message;
      return;
    }
    message.style.color = "#65e69a";
    message.textContent = "Ако този имейл е регистриран, ще получиш линк за смяна на паролата. Провери и папка СПАМ.";
  });
}

function showPasswordRecoveryForm() {
  const card = document.getElementById("resetPasswordCard");
  if (card) {
    card.style.display = "block";
    card.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

db.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") showPasswordRecoveryForm();
});

const resetPasswordForm = document.getElementById("resetPasswordForm");
if (resetPasswordForm) {
  resetPasswordForm.addEventListener("submit", async function(event) {
    event.preventDefault();
    const password = document.getElementById("newPassword").value;
    const confirmation = document.getElementById("confirmNewPassword").value;
    const message = document.getElementById("resetPasswordMessage");
    if (password.length < 6) {
      message.textContent = "Паролата трябва да е поне 6 символа.";
      return;
    }
    if (password !== confirmation) {
      message.textContent = "Двете пароли не съвпадат.";
      return;
    }
    const button = resetPasswordForm.querySelector("button[type='submit']");
    button.disabled = true;
    button.textContent = "ЗАПАЗВАНЕ...";
    const { error } = await db.auth.updateUser({ password });
    if (error) {
      message.style.color = "#ff7777";
      message.textContent = "Грешка при смяната: " + error.message;
      button.disabled = false;
      button.textContent = "ЗАПАЗИ НОВАТА ПАРОЛА";
      return;
    }
    message.style.color = "#65e69a";
    message.textContent = "Паролата е сменена успешно. Вече можеш да влезеш с новата парола.";
    await db.auth.signOut();
    resetPasswordForm.reset();
    button.disabled = false;
    button.textContent = "ЗАПАЗИ НОВАТА ПАРОЛА";
    const url = new URL(window.location.href);
    url.searchParams.delete("password-recovery");
    window.history.replaceState({}, "", url.toString());
  });
}

(async function detectPasswordRecoveryPage() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("password-recovery") !== "1") return;
  const { data } = await db.auth.getSession();
  if (data.session) showPasswordRecoveryForm();
})();

// ВЪЗСТАНОВЯВАНЕ НА СЕСИЯТА
(async function restorePlayerSession() {
  const { data, error } = await db.auth.getSession();

  if (error || !data.session) return;

  await loadPlayerProfile(data.session.user);
})();


// ПРОМЯНА НА STANDOFF 2 ID
document.getElementById("savePlayerGameId").addEventListener("click", async function() {
  const playerGameId =
    document.getElementById("editPlayerGameId").value.trim();

  const message = document.getElementById("playerGameIdMessage");

  if (!playerGameId) {
    message.textContent = "Въведи ID в Standoff 2!";
    return;
  }

  message.textContent = "Запазване...";

  const { error } = await db.rpc("sexsi_set_my_player_id", {
    p_player_id: playerGameId
  });

  if (error) {
    message.textContent = "Грешка: " + error.message;
    return;
  }

  document.getElementById("playerId").textContent = playerGameId;
  message.textContent = "ID-то е запазено успешно!";
});

// ПУБЛИКУВАНЕ НА QUIZ BATTLE В DISCORD
const publishQuizControlButton = document.getElementById("publishQuizControlButton");
if (publishQuizControlButton) {
  publishQuizControlButton.addEventListener("click", async function() {
    const message = document.getElementById("publishQuizControlMessage");
    publishQuizControlButton.disabled = true;
    publishQuizControlButton.textContent = "ПУБЛИКУВАНЕ...";
    message.textContent = "Проверка на администраторския достъп...";
    try {
      const { data: sessionData, error: sessionError } = await db.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (sessionError || !accessToken) throw new Error("Сесията е изтекла. Влез отново в профила си.");
      const { data, error } = await db.functions.invoke("sexsi-quiz-publish", {
        body: {}
      });
      if (error) throw new Error(error.message || "Грешка при публикуването.");
      if (!data?.success) throw new Error(data?.error || "Discord не потвърди публикацията.");
      message.textContent = data.updated
        ? "Успешно обнових постоянната Quiz Battle публикация в Discord."
        : "Успешно публикувах Quiz Battle в Discord.";
      message.style.color = "#65e69a";
      publishQuizControlButton.textContent = "ОБНОВИ QUIZ BATTLE";
    } catch (error) {
      console.error("Quiz control publish error:", error);
      message.textContent = error.message || "Публикуването не беше успешно.";
      message.style.color = "#ff7777";
      publishQuizControlButton.textContent = "ОПИТАЙ ОТНОВО";
    } finally {
      publishQuizControlButton.disabled = false;
    }
  });
}


/* SEXSI 2V2 CUP #001 TEAM REGISTRATION */
async function loadSexsi2v2Panel() {
  const matchmakingCard=document.getElementById("sexsi2v2MatchmakingCard");
  if(matchmakingCard)matchmakingCard.hidden=true;
  const statusEl = document.getElementById("sexsi2v2Status");
  const details = document.getElementById("sexsi2v2TeamDetails");
  const form = document.getElementById("sexsi2v2CreateForm");
  const joinForm = document.getElementById("sexsi2v2JoinForm");
  const admin = document.getElementById("sexsi2v2AdminControls");
  const adminStatus = document.getElementById("sexsi2v2AdminStatus");
  const toggle = document.getElementById("sexsi2v2ToggleRegistration");
  if (!statusEl || !details || !form) return;

  statusEl.textContent = "Checking team registration...";
  details.replaceChildren();
  form.style.display = "none";
  if (joinForm) joinForm.style.display = "none";
  if (admin) admin.style.display = "none";

  const [{ data: tournament, error: tournamentError }, { data: team, error: teamError }] = await Promise.all([
    db.rpc("sexsi_2v2_get_status"),
    db.rpc("sexsi_2v2_get_my_team")
  ]);
  if (tournamentError || teamError || !tournament) {
    statusEl.textContent = "2V2 information is temporarily unavailable. Please refresh.";
    console.error("SEXSI 2V2 load error:", tournamentError || teamError);
    return;
  }

  statusEl.textContent = "Teams: " + tournament.teams_count + " / " + tournament.max_teams +
    " · Prize pool: " + tournament.prize_pool +
    " · " + (tournament.registration_open ? "REGISTRATION OPEN" : "REGISTRATION CLOSED");

  if (team) {
    const heading = document.createElement("strong");
    heading.textContent = "YOUR TEAM: " + team.team_name;
    details.appendChild(heading);

    const list = document.createElement("ul");
    list.style.cssText = "color:#bbb;line-height:1.9;padding-left:22px";
    (team.members || []).forEach(member => {
      const item = document.createElement("li");
      item.textContent = member.username + " · " +
        (member.member_role === "captain" ? "CAPTAIN" : "PLAYER") + " · CONFIRMED";
      list.appendChild(item);
    });
    details.appendChild(list);
    if(team.status==="pending_invite" && team.is_captain && matchmakingCard){
      matchmakingCard.hidden=false;
      const searchTeamName=document.getElementById("sexsi2v2SearchTeamName");
      if(searchTeamName){searchTeamName.value=team.team_name;searchTeamName.readOnly=true;}
      await loadSexsi2v2Matchmaking();
    }

    if (team.status === "pending_invite" && team.is_captain && team.join_code) {
      const note = document.createElement("p");
      note.style.color = "#e9bd59";
      note.textContent = "Share this code with your teammate:";
      const code = document.createElement("strong");
      code.textContent = team.join_code;
      code.style.cssText = "display:block;font-size:22px;letter-spacing:2px;color:#fff;margin:8px 0";
      const copy = document.createElement("button");
      copy.type = "button";
      copy.textContent = "COPY TEAM CODE";
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(team.join_code);
          copy.textContent = "COPIED!";
        } catch {
          copy.textContent = team.join_code;
        }
      });
      details.append(note, code, copy);
    } else if (team.status === "pending_invite") {
      const pending = document.createElement("p");
      pending.style.color = "#e9bd59";
      pending.textContent = "Waiting for your teammate to join with the team code.";
      details.appendChild(pending);
    } else if (team.status === "ready") {
      const ready = document.createElement("p");
      ready.style.color = "#65e69a";
      ready.textContent = "Both players confirmed. Your team is registered!";
      details.appendChild(ready);
    }
  } else if (tournament.registration_open) {
    form.style.display = "block";
    if (joinForm) joinForm.style.display = "block";
    if(matchmakingCard){matchmakingCard.hidden=false;await loadSexsi2v2Matchmaking();}
  } else {
    const note = document.createElement("p");
    note.style.color = "#e9bd59";
    note.textContent = "Team registration is currently closed.";
    details.appendChild(note);
  }

  const { data: access } = await db.rpc("sexsi_admin_get_access");
  if (access?.authorized && admin && toggle) {
    admin.style.display = "block";
    adminStatus.textContent = tournament.registration_open
      ? "Registration is currently OPEN."
      : "Registration is currently CLOSED.";
    toggle.textContent = tournament.registration_open ? "CLOSE REGISTRATION" : "OPEN REGISTRATION";
    toggle.style.background = tournament.registration_open ? "#8b2028" : "#ed252d";
    toggle.onclick = async () => {
      toggle.disabled = true;
      const { error } = await db.rpc("sexsi_admin_set_2v2_registration", {
        p_open: !tournament.registration_open
      });
      toggle.disabled = false;
      if (error) {
        adminStatus.textContent = "Could not update registration: " + error.message;
        return;
      }
      await loadSexsi2v2Panel();
    };
  }
}

const sexsi2v2CreateForm = document.getElementById("sexsi2v2CreateForm");
if (sexsi2v2CreateForm) {
  sexsi2v2CreateForm.addEventListener("submit", async event => {
    event.preventDefault();
    const button = sexsi2v2CreateForm.querySelector("button[type='submit']");
    const messageEl = document.getElementById("sexsi2v2CreateMessage");
    const teamName = document.getElementById("sexsi2v2TeamName").value.trim();
    button.disabled = true;
    button.textContent = "CREATING...";
    if (messageEl) {
      messageEl.textContent = "Creating your team...";
      messageEl.style.color = "#e9bd59";
    }

    try {
      const { data, error } = await db.rpc("sexsi_2v2_create_team", {
        p_team_name: teamName
      });
      if (error) throw error;

      const messages = {
        team_created: "Team created! Your team code is " + (data?.join_code || "") + ". Share it with your teammate.",
        not_logged_in: "Your session has expired. Sign in again.",
        registration_closed: "Registration is closed.",
        full: "All 16 team places are taken.",
        invalid_team_name: "Team name must contain 3–24 characters.",
        game_id_missing: "Add your Standoff 2 Game ID to your profile first.",
        discord_not_linked: "DISCORD NOT LINKED. Connect your Discord account in your SEXSI profile before creating a team.",
        already_in_team: "You are already in a team for this tournament.",
        team_name_or_membership_conflict: "This team name is already in use."
      };
      const resultMessage = messages[data?.status] || ("Unexpected response: " + JSON.stringify(data));
      if (messageEl) {
        messageEl.textContent = resultMessage;
        messageEl.style.color = data?.status === "team_created" ? "#65e69a" : "#ff7777";
      }
      if (data?.status === "team_created") await loadSexsi2v2Panel();
    } catch (error) {
      console.error("SEXSI 2V2 team creation error:", error);
      if (messageEl) {
        messageEl.textContent = "Team creation failed: " + (error?.message || String(error));
        messageEl.style.color = "#ff7777";
      }
    } finally {
      button.disabled = false;
      button.textContent = "CREATE TEAM";
    }
  });
}

const sexsi2v2JoinForm = document.getElementById("sexsi2v2JoinForm");
if (sexsi2v2JoinForm) {
  sexsi2v2JoinForm.addEventListener("submit", async event => {
    event.preventDefault();
    const button = sexsi2v2JoinForm.querySelector("button[type='submit']");
    const messageEl = document.getElementById("sexsi2v2JoinMessage");
    const joinCode = document.getElementById("sexsi2v2JoinCode").value.trim().toUpperCase();
    button.disabled = true;
    button.textContent = "JOINING...";
    if (messageEl) {
      messageEl.textContent = "Checking team code...";
      messageEl.style.color = "#e9bd59";
    }

    try {
      const { data, error } = await db.rpc("sexsi_2v2_join_team", {
        p_join_code: joinCode
      });
      if (error) throw error;

      const messages = {
        joined: "You joined " + (data?.team_name || "the team") + "! Your team is registered.",
        not_logged_in: "Your session has expired. Sign in again.",
        registration_closed: "Registration is closed.",
        game_id_missing: "Add your Standoff 2 Game ID to your profile first.",
        discord_not_linked: "DISCORD NOT LINKED. Connect your Discord account in your SEXSI profile before joining a team.",
        already_in_team: "You are already in a team for this tournament.",
        invalid_code: "This team code is invalid or no longer active.",
        cannot_join_own_team: "You cannot join your own team.",
        team_full: "This team already has two players."
      };
      const resultMessage = messages[data?.status] || ("Unexpected response: " + JSON.stringify(data));
      if (messageEl) {
        messageEl.textContent = resultMessage;
        messageEl.style.color = data?.status === "joined" ? "#65e69a" : "#ff7777";
      }
      if (data?.status === "joined") {
        sexsi2v2JoinForm.reset();
        await loadSexsi2v2Panel();
      }
    } catch (error) {
      console.error("SEXSI 2V2 join team error:", error);
      if (messageEl) {
        messageEl.textContent = "Could not join team: " + (error?.message || String(error));
        messageEl.style.color = "#ff7777";
      }
    } finally {
      button.disabled = false;
      button.textContent = "JOIN TEAM";
    }
  });
}


/* SEXSI 2V2 PLAYER MATCHMAKING */
function teamupStatusText(status) {
  return ({
    not_logged_in:"Your session expired. Sign in again.",
    registration_closed:"2V2 registration is currently closed.",
    full:"All team places have been taken.",
    game_id_missing:"Add your Standoff 2 Game ID first.",
    discord_not_linked:"Connect your Discord account first.",
    already_in_team:"You are already in a team.",
    listing_unavailable:"This player is no longer available.",
    own_listing:"You cannot request your own listing.",
    invalid_team_name:"Team name must contain 3–24 characters.",
    message_too_long:"Your message is too long.",
    request_sent:"Request sent successfully.",
    published:"Your listing is now visible.",
    closed:"Your listing has been closed.",
    declined:"Request declined.",
    team_created:"Team created! Both players are now registered.",
    request_unavailable:"This request is no longer available.",
    not_request_owner:"Only the listing owner can respond.",
    membership_conflict:"One player has already joined another team. Refresh and try again."
  })[status] || ("Unexpected response: "+String(status||"unknown"));
}

async function loadSexsi2v2Matchmaking() {
  const card=document.getElementById("sexsi2v2MatchmakingCard");
  const form=document.getElementById("sexsi2v2SearchForm");
  const own=document.getElementById("sexsi2v2MyListing");
  const directory=document.getElementById("sexsi2v2SearchDirectory");
  const inbox=document.getElementById("sexsi2v2SearchRequests");
  const message=document.getElementById("sexsi2v2SearchMessage");
  if(!card||!form||!own||!directory||!inbox)return;
  card.hidden=false;
  message.textContent="Loading player listings...";
  own.replaceChildren(); directory.replaceChildren(); inbox.replaceChildren();
  const [listRes,reqRes]=await Promise.all([
    db.rpc("sexsi_2v2_list_player_searches"),
    db.rpc("sexsi_2v2_get_my_search_requests")
  ]);
  if(listRes.error||reqRes.error){
    message.textContent="Could not load teammate search: "+(listRes.error?.message||reqRes.error?.message);
    return;
  }
  const req=reqRes.data||{};
  const listing=req.my_listing;
  form.hidden=listing?.status==="open";
  if(listing?.status==="open"){
    const p=document.createElement("p");
    p.style.cssText="color:#65e69a;padding:10px;border:1px solid #287b58;border-radius:6px";
    p.textContent="YOUR LISTING IS LIVE · "+listing.team_name+" · "+(listing.message||"Waiting for requests.");
    own.appendChild(p);
    const close=document.createElement("button");
    close.type="button";close.textContent="CLOSE LISTING";close.style.background="#333";
    close.onclick=async()=>{
      close.disabled=true;
      const {data,error}=await db.rpc("sexsi_2v2_close_player_search");
      message.textContent=error?error.message:teamupStatusText(data?.status);
      if(!error)await loadSexsi2v2Matchmaking();else close.disabled=false;
    };
    own.appendChild(close);
  } else if(listing?.status==="matched"){
    own.textContent="Your listing was matched. Check your team details above.";
  } else if(listing?.status==="closed"){
    own.textContent="Your previous listing is closed. You can publish a new one.";
  }

  const sent=req.sent||[];
  const sentMap=new Map(sent.map(x=>[x.listing_id,x]));
  const listings=Array.isArray(listRes.data)?listRes.data:[];
  if(!listings.length){
    const p=document.createElement("p");p.className="message";
    p.textContent="No players are looking for a teammate yet. Be the first to publish.";
    directory.appendChild(p);
  }
  listings.forEach(player=>{
    const item=document.createElement("div");
    item.style.cssText="padding:13px;border:1px solid #333;border-radius:7px;background:#111;margin:9px 0";
    const title=document.createElement("strong");title.textContent=player.username+" · "+player.team_name;
    const game=document.createElement("p");game.style.cssText="color:#aaa;font-size:12px;margin:6px 0";
    game.textContent="Standoff 2 ID: "+(player.game_id||"Not provided");
    const note=document.createElement("p");note.style.cssText="color:#ccc;font-size:13px;margin:6px 0";
    note.textContent=player.message||"Looking for a teammate for the 2V2 tournament.";
    const button=document.createElement("button");button.type="button";
    const previous=sentMap.get(player.id);
    button.textContent=previous?.status==="pending"?"REQUEST SENT":previous?.status==="accepted"?"TEAM MATCHED":"SEND TEAM REQUEST";
    button.disabled=previous?.status==="pending"||previous?.status==="accepted";
    button.onclick=async()=>{
      button.disabled=true;
      const {data,error}=await db.rpc("sexsi_2v2_send_search_request",{
        p_listing_id:player.id,p_message:"I'd like to team up for the SEXSI 2V2 tournament."
      });
      if(error){message.textContent=error.message;button.disabled=false;}
      else{message.textContent=teamupStatusText(data?.status);await loadSexsi2v2Matchmaking();}
    };
    item.append(title,game,note,button);directory.appendChild(item);
  });

  const received=(req.received||[]).filter(x=>x.status==="pending");
  const heading=document.createElement("h4");
  heading.textContent="REQUESTS RECEIVED ("+received.length+")";heading.style.margin="12px 0";
  inbox.appendChild(heading);
  if(!received.length){const p=document.createElement("p");p.className="message";p.textContent="No pending requests.";inbox.appendChild(p);}
  received.forEach(r=>{
    const item=document.createElement("div");
    item.style.cssText="padding:12px;border:1px solid #333;border-radius:7px;margin:8px 0;background:#111";
    const title=document.createElement("strong");title.textContent=r.username+" wants to team up";
    const game=document.createElement("p");game.style.cssText="color:#aaa;font-size:12px;margin:6px 0";
    game.textContent="Standoff 2 ID: "+(r.game_id||"Not provided");
    const note=document.createElement("p");note.style.cssText="color:#ccc;font-size:13px";
    note.textContent=r.message||"No message included.";
    const actions=document.createElement("div");actions.style.cssText="display:flex;gap:8px;flex-wrap:wrap";
    const accept=document.createElement("button");accept.type="button";accept.textContent="ACCEPT & CREATE TEAM";
    const decline=document.createElement("button");decline.type="button";decline.textContent="DECLINE";decline.style.background="#333";
    const respond=async yes=>{
      accept.disabled=true;decline.disabled=true;
      const {data,error}=await db.rpc("sexsi_2v2_respond_search_request",{p_request_id:r.id,p_accept:yes});
      if(error){message.textContent=error.message;accept.disabled=false;decline.disabled=false;return;}
      message.textContent=teamupStatusText(data?.status);
      if(data?.status==="team_created")await loadSexsi2v2Panel();else await loadSexsi2v2Matchmaking();
    };
    accept.onclick=()=>respond(true);decline.onclick=()=>respond(false);
    actions.append(accept,decline);item.append(title,game,note,actions);inbox.appendChild(item);
  });
  const sentTitle=document.createElement("h4");sentTitle.textContent="YOUR SENT REQUESTS";sentTitle.style.margin="18px 0 8px";
  inbox.appendChild(sentTitle);
  if(!sent.length){const p=document.createElement("p");p.className="message";p.textContent="You have not sent any requests.";inbox.appendChild(p);}
  sent.slice(0,8).forEach(r=>{
    const p=document.createElement("p");p.style.cssText="color:#bbb;font-size:13px;padding:6px 0;border-bottom:1px solid #292929";
    p.textContent=r.team_name+" · "+r.username+" · "+r.status.toUpperCase();inbox.appendChild(p);
  });
  message.textContent="Players looking for a teammate: "+listings.length+" · Pending requests: "+received.length;
}

const sexsi2v2SearchForm=document.getElementById("sexsi2v2SearchForm");
if(sexsi2v2SearchForm)sexsi2v2SearchForm.addEventListener("submit",async event=>{
  event.preventDefault();
  const button=sexsi2v2SearchForm.querySelector("button[type='submit']");
  const message=document.getElementById("sexsi2v2SearchMessage");
  button.disabled=true;
  const {data,error}=await db.rpc("sexsi_2v2_publish_player_search",{
    p_team_name:document.getElementById("sexsi2v2SearchTeamName").value.trim(),
    p_message:document.getElementById("sexsi2v2SearchNote").value.trim()
  });
  if(error)message.textContent=error.message;
  else{
    message.textContent=teamupStatusText(data?.status);
    if(data?.status==="published"){sexsi2v2SearchForm.reset();await loadSexsi2v2Matchmaking();}
  }
  button.disabled=false;
});


// ИЗХОД ОТ ПРОФИЛА
document.getElementById("logoutButton").addEventListener("click", async function() {
  const { error } = await db.auth.signOut();

  if (error) {
    alert("Грешка при изход: " + error.message);
    return;
  }

  document.getElementById("playerDashboard").style.display = "none";
  document.getElementById("adminPanel").style.display = "none";
  document.getElementById("register").style.display = "block";
});


// DISCORD ACCOUNT LINKING
async function loadDiscordLinkStatus() {
  const status = document.getElementById("discordLinkStatus");
  const button = document.getElementById("connectDiscordButton");
  const syncButton = document.getElementById("syncDiscordRoleButton");
  if (!status || !button) return;

  const params = new URLSearchParams(window.location.search);
  const result = params.get("discord");
  const callbackRole = params.get("discord_role");
  if (result === "linked") {
    status.textContent = callbackRole === "assigned"
      ? "Discord is connected and the VERIFIED PLAYER role has been assigned."
      : callbackRole === "failed"
        ? "Discord is connected, but role verification failed. Retrying..."
        : "Your Discord account is connected. Verifying your role...";
  } else if (result === "already-linked") status.textContent = "This Discord account is already linked to another SEXSI profile.";
  else if (result === "expired") status.textContent = "The connection has expired. Please try again.";
  else if (result === "error") status.textContent = "Discord connection failed. Please try again.";

  const { data: sessionData } = await db.auth.getSession();
  if (!sessionData.session) {
    status.textContent = "Log in to your SEXSI account to connect Discord.";
    button.disabled = true;
    return;
  }

  const { data, error } = await db
    .from("profiles")
    .select("discord_user_id")
    .eq("id", sessionData.session.user.id)
    .maybeSingle();

  if (error) {
    console.error("Discord link status error:", error.message);
    if (!result) status.textContent = "Discord connection status is temporarily unavailable.";
    return;
  }

  if (data?.discord_user_id) {
    status.textContent = "Discord is connected. Verifying your role...";
    button.style.display = "none";
    if (syncButton) syncButton.style.display = "none";
    try {
      const response = await fetch("https://fyxlwcoochsuzhqostpe.supabase.co/functions/v1/discord-oauth", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + sessionData.session.access_token,
          "apikey": SUPABASE_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ action: "sync_verified_role" })
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.error || "Ролята не можа да бъде синхронизирана.");
      }
      status.textContent = "Discord is connected. The VERIFIED PLAYER role has been confirmed by Discord.";
      status.style.color = "#65e69a";
    } catch (error) {
      console.error("Automatic Discord role sync failed:", error);
      status.textContent = "Discord is connected, but the role has NOT been verified: " + (error.message || "unknown error");
      status.style.color = "#ff7777";
    }
  } else {
    if (syncButton) syncButton.style.display = "none";
    button.style.display = "inline-block";
    if (!result) status.textContent = "Connect your Discord account to register for tournaments through Discord.";
    button.disabled = false;
  }
}

const connectDiscordButton = document.getElementById("connectDiscordButton");
if (connectDiscordButton) {
  connectDiscordButton.addEventListener("click", async function() {
    const status = document.getElementById("discordLinkStatus");
    connectDiscordButton.disabled = true;
    connectDiscordButton.textContent = "CONNECTING...";

    try {
      const { data: sessionData, error: sessionError } = await db.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (sessionError || !accessToken) throw new Error("Please log in to your SEXSI account first.");

      const response = await fetch("https://fyxlwcoochsuzhqostpe.supabase.co/functions/v1/discord-oauth", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + accessToken,
          "apikey": SUPABASE_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ action: "start" })
      });
      const payload = await response.json();
      if (!response.ok || !payload.authorization_url) {
        throw new Error(payload.error || "Could not start Discord linking.");
      }
      window.location.assign(payload.authorization_url);
    } catch (error) {
      status.textContent = error.message || "Възникна грешка.";
      connectDiscordButton.disabled = false;
      connectDiscordButton.textContent = "CONNECT DISCORD";
    }
  });
}


/* FUTURE TOURNAMENT REGISTRATION: Discord linking is mandatory. */
window.sexsiRegisterForFutureTournament = async function(tournamentId, button, message) {
  const show = (text) => { if (message) message.textContent = text; };
  if (!tournamentId || !button || !message) {
    show("Неуспешна регистрация: липсва информация за турнира.");
    return;
  }

  button.disabled = true;
  button.textContent = "ПРОВЕРКА...";

  try {
    const { data: sessionData, error: sessionError } = await db.auth.getSession();
    const session = sessionData?.session;
    if (sessionError || !session) {
      show("Първо влез в SEXSI профила си.");
      button.disabled = false;
      button.textContent = "ВЛЕЗ И ОПИТАЙ ОТНОВО";
      return;
    }

    button.textContent = "ЗАПИСВАНЕ...";
    const { data, error } = await db.rpc("sexsi_register_for_future_tournament", {
      p_tournament_id: tournamentId
    });
    if (error) throw error;

    const messages = {
      registered: "Успешно се записа за турнира!",
      already_registered: "Вече си записан за този турнир.",
      discord_not_linked: "За участие е задължително да свържеш Discord профила си със SEXSI.",
      missing_player_id: "Първо добави Standoff 2 Player ID в профила си.",
      blocked: "Нямаш право да се записваш за турнири. Свържи се с екипа.",
      closed: "Регистрацията за този турнир не е отворена.",
      deadline_passed: "Крайният срок за записване е изтекъл.",
      full: "Всички места за този турнир са заети.",
      not_logged_in: "Първо влез в SEXSI профила си.",
      legacy_tournament: "Този турнир използва отделен процес за регистрация."
    };
    show(messages[data] || "Регистрацията не беше потвърдена. Опитай отново.");

    if (data === "registered" || data === "already_registered") {
      button.textContent = data === "registered" ? "УСПЕШНО ЗАПИСАН" : "ВЕЧЕ СИ ЗАПИСАН";
      button.disabled = true;
    } else if (data === "discord_not_linked") {
      button.textContent = "СВЪРЖИ DISCORD";
      button.disabled = false;
      button.removeAttribute("data-sexsi-future-signup");
      button.onclick = () => {
        window.location.href = "https://sexsi-tournament.github.io/sexsi-tournaments/profile.html#discordLinkCard";
      };
    } else if (["closed", "deadline_passed", "full", "legacy_tournament"].includes(data)) {
      button.textContent = "ЗАПИСВАНЕТО Е НЕДОСТЪПНО";
      button.disabled = true;
    } else {
      button.textContent = "ОПИТАЙ ОТНОВО";
      button.disabled = false;
    }
  } catch (error) {
    console.error("Future tournament registration error:", error);
    show("Грешка при записването. Опитай отново след малко.");
    button.disabled = false;
    button.textContent = "ОПИТАЙ ОТНОВО";
  }
};

// Future tournament cards can opt in with data-sexsi-future-signup and
// data-tournament-id; the card must contain [data-sexsi-registration-message].
document.addEventListener("click", function(event) {
  const button = event.target.closest("[data-sexsi-future-signup]");
  if (!button) return;
  const card = button.closest("[data-sexsi-tournament-card]") || button.parentElement;
  const message = card?.querySelector("[data-sexsi-registration-message]");
  window.sexsiRegisterForFutureTournament(button.dataset.tournamentId, button, message);
});
