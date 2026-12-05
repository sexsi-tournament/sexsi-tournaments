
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

  loadTournamentRegistration(playerId);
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
  totalElement.textContent = totalXP.toLocaleString("bg-BG") + " XP";
  progressElement.style.width = progress + "%";

  if (nextRankXP === null || nextRankXP === undefined) {
    progressText.textContent = "МАКСИМАЛНО НИВО";
    remainingElement.textContent = "Достигнат е ранг LEGEND";
  } else {
    progressText.textContent =
      totalXP.toLocaleString("bg-BG") + " / " +
      Number(nextRankXP).toLocaleString("bg-BG") + " XP";
    remainingElement.textContent =
      xpRemaining.toLocaleString("bg-BG") + " XP до " +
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
    title.textContent="SEXSI 1V1 CUP #001";
    const amount=document.createElement("p");
    amount.textContent=Number(item.reward_amount).toLocaleString("bg-BG")+" "+item.reward_currency;

    const status=document.createElement("p");
    if(item.reward_status==="confirmed"){
      status.textContent="ПОЛУЧАВАНЕТО Е ПОТВЪРДЕНО"+(item.confirmed_at?" · "+new Date(item.confirmed_at).toLocaleString("bg-BG"):"");
      status.style.color="#65e69a";
    }else if(item.reward_status==="sent"){
      status.textContent="НАГРАДАТА Е ИЗПРАТЕНА"+(item.sent_at?" · "+new Date(item.sent_at).toLocaleString("bg-BG"):"");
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
        if(!confirm("Потвърждаваш ли, че получи 5000 Gold?"))return;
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

/* ЛИЧНИ ТУРНИРИ НА ИГРАЧА */
async function loadMyTournamentMatches(userId) {
  const container = document.getElementById("myTournamentMatches");
  if (!container) return;

  container.replaceChildren();
  const note = document.createElement("p");
  note.className = "message";
  note.textContent = "Зареждане на личните двубои...";
  container.appendChild(note);

  if (!userId) {
    note.textContent = "Влез в профила си, за да виждаш личните си двубои.";
    return;
  }

  const { data, error } = await db.rpc("sexsi_get_public_bracket");
  if (error) {
    console.error("My tournaments error:", error.message);
    note.textContent = "Информацията за двубоите временно не е достъпна.";
    return;
  }

  const matches = Array.isArray(data) ? data : [];
  const { data: scheduleData, error: scheduleError } = await db.rpc("sexsi_get_public_match_schedules");
  if (scheduleError) {
    console.error("Match schedules error:", scheduleError.message);
  } else {
    const schedules = new Map((Array.isArray(scheduleData) ? scheduleData : []).map(item => [item.match_id, item.scheduled_at]));
    matches.forEach(match => { match.scheduled_at = schedules.get(match.id) || null; });
  }
  const mine = matches.filter(match =>
    match.player1_id === userId || match.player2_id === userId
  );

  if (!mine.length) {
    note.textContent = matches.length
      ? "Турнирната схема е създадена, но все още няма двубой, свързан с твоя профил. Провери дали Game ID-то ти съвпада с регистрацията."
      : "Записването ти се управлява отделно. Личните двубои ще се появят тук след създаването на турнирната схема.";
    return;
  }

  note.textContent = "Твоите двубои в SEXSI 1V1 CUP #001";
  mine.sort((a,b) =>
    Number(a.round_number) - Number(b.round_number) ||
    Number(a.match_number) - Number(b.match_number)
  );

  mine.forEach(match => {
    const card = document.createElement("article");
    card.style.cssText = "padding:14px;background:#151515;border:1px solid #383033;border-radius:7px";

    const heading = document.createElement("strong");
    heading.textContent = "КРЪГ " + (match.round_number || "—") + " · МАЧ №" + (match.match_number || "—");

    const opponent = document.createElement("p");
    opponent.style.cssText = "margin:9px 0;color:#ddd";
    const isPlayer1 = match.player1_id === userId;
    const opponentName = isPlayer1 ? match.player2_name : match.player1_name;
    opponent.textContent = "ПРОТИВНИК: " + (opponentName || "Очаква се");

    const schedule = document.createElement("p");
    schedule.style.cssText = "margin:6px 0;color:#e9bd59;font-size:13px;font-weight:bold";
    schedule.textContent = match.scheduled_at
      ? "НАСРОЧЕН ДВУБОЙ: " + new Date(match.scheduled_at).toLocaleString("bg-BG", { dateStyle: "medium", timeStyle: "short" })
      : "ЧАС: Все още не е уговорен";

    const result = document.createElement("p");
    result.style.cssText = "margin:6px 0;color:#aaa;font-size:13px";
    result.textContent = "РЕЗУЛТАТ: " +
      (match.score_player1 == null ? "—" : match.score_player1) + " : " +
      (match.score_player2 == null ? "—" : match.score_player2);

    const status = document.createElement("p");
    status.style.cssText = "margin:6px 0;font-size:12px;font-weight:bold;color:" +
      (match.status === "completed" ? "#65e69a" : "#e9bd59");
    status.textContent = match.status === "completed"
      ? (match.winner_id === userId ? "ПОБЕДА" : "ЗАГУБА") + (match.winner_name ? " · " + match.winner_name : "")
      : match.status === "ongoing" ? "ДВУБОЯТ Е В ХОД" : "ПРЕДСТОИ";

    card.append(heading, opponent, schedule, result, status);
    container.appendChild(card);
  });
}

const refreshMyTournamentsButton = document.getElementById("refreshMyTournaments");
if (refreshMyTournamentsButton) {
  refreshMyTournamentsButton.addEventListener("click", async function() {
    refreshMyTournamentsButton.disabled = true;
    refreshMyTournamentsButton.textContent = "ОБНОВЯВАНЕ...";
    const { data } = await db.auth.getSession();
    const userId = data.session?.user?.id || "";
    await loadMyTournamentMatches(userId);
    refreshMyTournamentsButton.disabled = false;
    refreshMyTournamentsButton.textContent = "ОБНОВИ ИНФОРМАЦИЯТА";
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
      emailRedirectTo: new URLSearchParams(window.location.search).get("join") === "SEXSI-1V1-001"
        ? "https://sexsi-tournament.github.io/sexsi-tournaments/profile.html?join=SEXSI-1V1-001"
        : "https://sexsi-tournament.github.io/sexsi-tournaments/",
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


/* ЗАПИСВАНЕ ЗА SEXSI 1V1 CUP #001 */
async function loadTournamentRegistration(playerId) {
  const button = document.getElementById("tournamentSignupButton");
  const message = document.getElementById("tournamentSignupMessage");
  const countElement = document.getElementById("tournamentSignupCount");
  if (!button || !message || !countElement) return;

  button.disabled = true;
  button.textContent = "ПРОВЕРКА...";

  const [{ data: status, error: statusError }, { data: count, error: countError }] =
    await Promise.all([
      db.rpc("sexsi_get_my_tournament_status"),
      db.rpc("sexsi_get_registration_count")
    ]);

  if (countError || !Number.isInteger(Number(count))) {
    countElement.textContent = "Временно недостъпно";
  } else {
    countElement.textContent = String(count);
  }

  if (statusError) {
    message.textContent = "Не успяхме да проверим записването. Опитай отново.";
    button.disabled = false;
    button.textContent = "ПРОВЕРИ ОТНОВО";
    return;
  }

  if (status === "registered") {
    button.textContent = "ВЕЧЕ СИ ЗАПИСАН";
    button.disabled = true;
    message.textContent = "Участието ти в SEXSI 1V1 CUP #001 е потвърдено.";
    return;
  }

  if (!playerId) {
    button.textContent = "ДОБАВИ GAME ID";
    button.disabled = true;
    message.textContent = "Първо добави валидно Standoff 2 ID в профила си.";
    return;
  }

  if (!countError && Number(count) >= 16) {
    button.textContent = "МЕСТАТА СА ЗАПЪЛНЕНИ";
    button.disabled = true;
    message.textContent = "Турнирът вече има 16 участници.";
    return;
  }

  button.disabled = false;
  button.textContent = "ЗАПИШИ СЕ ЗА ТУРНИРА";
  message.textContent = "Все още не си записан за турнира.";

  if (new URLSearchParams(window.location.search).get("join") === "SEXSI-1V1-001") {
    document.getElementById("tournamentSignupCard").scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

const tournamentSignupButton = document.getElementById("tournamentSignupButton");
if (tournamentSignupButton) {
  tournamentSignupButton.addEventListener("click", async function() {
    const message = document.getElementById("tournamentSignupMessage");
    tournamentSignupButton.disabled = true;
    tournamentSignupButton.textContent = "ЗАПИСВАНЕ...";

    const { data, error } = await db.rpc("sexsi_register_for_tournament");

    if (error) {
      message.textContent = "Грешка при записването: " + error.message;
      tournamentSignupButton.disabled = false;
      tournamentSignupButton.textContent = "ОПИТАЙ ОТНОВО";
      return;
    }

    const playerId = document.getElementById("playerId").textContent;
    await loadTournamentRegistration(playerId === "НЯМА ДОБАВЕНО ID" ? "" : playerId);

    if (data === "registered") {
      message.textContent = "Успешно се записа за SEXSI 1V1 CUP #001!";
      tournamentSignupButton.textContent = "УСПЕШНО ЗАПИСАН";
    } else if (data === "already_registered") {
      message.textContent = "Вече си записан за този турнир.";
      tournamentSignupButton.textContent = "ВЕЧЕ СИ ЗАПИСАН";
    } else if (data === "full") {
      message.textContent = "Местата са запълнени. Турнирът е с максимум 16 участници.";
      tournamentSignupButton.textContent = "МЕСТАТА СА ЗАПЪЛНЕНИ";
    } else if (data === "missing_player_id") {
      message.textContent = "Първо добави валидно Standoff 2 ID в профила си.";
      tournamentSignupButton.disabled = false;
      tournamentSignupButton.textContent = "ОПИТАЙ ОТНОВО";
    } else if (data === "blocked") {
      message.textContent = "Нямаш право да се запишеш за този турнир. Свържи се с администратора.";
      tournamentSignupButton.textContent = "ЗАПИСВАНЕТО Е ЗАБРАНЕНО";
    } else if (data === "deadline_passed") {
      message.textContent = "Крайният срок за записване беше 25.11.2026 г.";
      tournamentSignupButton.disabled = true;
      tournamentSignupButton.textContent = "ЗАПИСВАНЕТО Е ПРИКЛЮЧИЛО";
    } else if (data === "closed") {
      message.textContent = "Регистрацията за този турнир е затворена.";
      tournamentSignupButton.disabled = true;
      tournamentSignupButton.textContent = "РЕГИСТРАЦИЯТА Е ЗАТВОРЕНА";
    } else if (data === "not_logged_in") {
      message.textContent = "Трябва да влезеш в профила си.";
      tournamentSignupButton.disabled = false;
      tournamentSignupButton.textContent = "ОПИТАЙ ОТНОВО";
    } else {
      message.textContent = "Получен е неочакван отговор от сървъра.";
      tournamentSignupButton.disabled = false;
      tournamentSignupButton.textContent = "ОПИТАЙ ОТНОВО";
    }
  });
}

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
  const statusEl = document.getElementById("sexsi2v2Status");
  const details = document.getElementById("sexsi2v2TeamDetails");
  const form = document.getElementById("sexsi2v2CreateForm");
  const admin = document.getElementById("sexsi2v2AdminControls");
  const adminStatus = document.getElementById("sexsi2v2AdminStatus");
  const toggle = document.getElementById("sexsi2v2ToggleRegistration");
  if (!statusEl || !details || !form) return;

  statusEl.textContent = "Checking team registration...";
  details.replaceChildren();
  form.style.display = "none";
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
    " · " + (tournament.registration_open ? "REGISTRATION OPEN" : "REGISTRATION NOT OPEN YET");

  if (team) {
    const heading = document.createElement("strong");
    heading.textContent = "YOUR TEAM: " + team.team_name;
    details.appendChild(heading);
    const list = document.createElement("ul");
    list.style.cssText = "color:#bbb;line-height:1.9;padding-left:22px";
    (team.members || []).forEach(member => {
      const item = document.createElement("li");
      item.textContent = member.username + " · " +
        (member.member_role === "captain" ? "CAPTAIN" : "PLAYER") + " · " +
        (member.member_status === "accepted" ? "CONFIRMED" : member.member_status.toUpperCase());
      list.appendChild(item);
    });
    details.appendChild(list);

    const myMember = (team.members || []).find(member =>
      member.member_role === "player" && member.member_status === "invited"
    );
    if (myMember) {
      const note = document.createElement("p");
      note.textContent = "You have a team invitation. Accept or decline it below.";
      details.appendChild(note);
      const accept = document.createElement("button");
      accept.type = "button";
      accept.textContent = "ACCEPT INVITATION";
      const decline = document.createElement("button");
      decline.type = "button";
      decline.textContent = "DECLINE";
      decline.style.cssText = "margin-left:8px;background:#444";
      const respond = async accepted => {
        accept.disabled = decline.disabled = true;
        const { data, error } = await db.rpc("sexsi_2v2_respond_invite", {
          p_team_id: team.team_id,
          p_accept: accepted
        });
        if (error) {
          statusEl.textContent = "Invitation response failed: " + error.message;
          accept.disabled = decline.disabled = false;
          return;
        }
        statusEl.textContent = data === "accepted" ? "Team invitation accepted." :
          data === "declined" ? "Team invitation declined." : "Could not process invitation: " + data;
        await loadSexsi2v2Panel();
      };
      accept.addEventListener("click", () => respond(true));
      decline.addEventListener("click", () => respond(false));
      details.append(accept, decline);
    } else if (team.status === "pending_invite") {
      const pending = document.createElement("p");
      pending.style.color = "#e9bd59";
      pending.textContent = "Waiting for your teammate to accept the invitation.";
      details.appendChild(pending);
    } else if (team.status === "ready") {
      const ready = document.createElement("p");
      ready.style.color = "#65e69a";
      ready.textContent = "Both players confirmed. Your team is registered.";
      details.appendChild(ready);
    }
  } else if (tournament.registration_open) {
    form.style.display = "block";
  } else {
    const note = document.createElement("p");
    note.style.color = "#e9bd59";
    note.textContent = "Team registration is being prepared. It is not open yet.";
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
    const partnerUsername = document.getElementById("sexsi2v2PartnerUsername").value.trim();
    button.disabled = true;
    button.textContent = "CREATING TEAM...";
    if (messageEl) {
      messageEl.textContent = "Sending team invitation...";
      messageEl.style.color = "#e9bd59";
    }

    try {
      const { data, error } = await db.rpc("sexsi_2v2_create_team", {
        p_team_name: teamName,
        p_partner_username: partnerUsername
      });
      if (error) throw error;

      const messages = {
        invitation_sent: "Team created. Invitation sent to " + partnerUsername + ".",
        not_logged_in: "Your session has expired. Sign in again.",
        registration_closed: "Registration is not open.",
        full: "All 16 team places are taken.",
        invalid_team_name: "Team name must contain 3–24 characters.",
        captain_game_id_missing: "Add your Standoff 2 Game ID to your profile first.",
        captain_discord_not_linked: "Link your Discord account first.",
        partner_not_found: "No SEXSI player was found with that exact username. Enter their SEXSI username, not their account UUID or Standoff 2 ID.",
        partner_game_id_missing: "Your teammate must add their Standoff 2 Game ID first.",
        partner_discord_not_linked: "Your teammate must link their Discord account first.",
        cannot_invite_self: "You cannot invite yourself.",
        player_already_in_team: "You or your teammate already belong to an active team.",
        team_name_or_membership_conflict: "Team name or player membership is already in use."
      };
      const resultMessage = messages[data?.status] || ("Unexpected team service response: " + JSON.stringify(data));
      if (messageEl) {
        messageEl.textContent = resultMessage;
        messageEl.style.color = data?.status === "invitation_sent" ? "#65e69a" : "#ff7777";
      }
      if (data?.status === "invitation_sent") {
        sexsi2v2CreateForm.reset();
        await loadSexsi2v2Panel();
        if (messageEl) {
          messageEl.textContent = resultMessage;
          messageEl.style.color = "#65e69a";
        }
      }
    } catch (error) {
      console.error("SEXSI 2V2 team creation error:", error);
      if (messageEl) {
        messageEl.textContent = "Team creation failed: " + (error?.message || String(error));
        messageEl.style.color = "#ff7777";
      }
    } finally {
      button.disabled = false;
      button.textContent = "CREATE TEAM & SEND INVITATION";
    }
  });
}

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
      ? "Discord е свързан и ролята VERIFIED PLAYER е дадена."
      : callbackRole === "failed"
        ? "Discord е свързан, но проверката за ролята не е успешна. Извършва се повторен опит..."
        : "Discord профилът е свързан успешно. Проверяваме ролята...";
  } else if (result === "already-linked") status.textContent = "Този Discord акаунт вече е свързан с друг SEXSI профил.";
  else if (result === "expired") status.textContent = "Връзката е изтекла. Опитай отново.";
  else if (result === "error") status.textContent = "Свързването неуспешно. Опитай отново.";

  const { data: sessionData } = await db.auth.getSession();
  if (!sessionData.session) {
    status.textContent = "Влез в SEXSI профила си, за да свържеш Discord.";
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
    if (!result) status.textContent = "Статусът на Discord връзката временно не е достъпен.";
    return;
  }

  if (data?.discord_user_id) {
    status.textContent = "Discord е свързан. Проверка на ролята...";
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
      status.textContent = "Discord е свързан. Ролята VERIFIED PLAYER е потвърдена от Discord.";
      status.style.color = "#65e69a";
    } catch (error) {
      console.error("Automatic Discord role sync failed:", error);
      status.textContent = "Discord е свързан, но ролята НЕ е потвърдена: " + (error.message || "неизвестна грешка");
      status.style.color = "#ff7777";
    }
  } else {
    if (syncButton) syncButton.style.display = "none";
    button.style.display = "inline-block";
    if (!result) status.textContent = "Свържи Discord акаунта си, за да можеш да се записваш за турнири през Discord.";
    button.disabled = false;
  }
}

const connectDiscordButton = document.getElementById("connectDiscordButton");
if (connectDiscordButton) {
  connectDiscordButton.addEventListener("click", async function() {
    const status = document.getElementById("discordLinkStatus");
    connectDiscordButton.disabled = true;
    connectDiscordButton.textContent = "СВЪРЗВАНЕ...";

    try {
      const { data: sessionData, error: sessionError } = await db.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (sessionError || !accessToken) throw new Error("Първо влез в SEXSI профила си.");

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
        throw new Error(payload.error || "Неуспешно стартиране на Discord свързването.");
      }
      window.location.assign(payload.authorization_url);
    } catch (error) {
      status.textContent = error.message || "Възникна грешка.";
      connectDiscordButton.disabled = false;
      connectDiscordButton.textContent = "СВЪРЖИ DISCORD";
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
      legacy_tournament: "Този турнир използва отделната регистрация за CUP #001."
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
