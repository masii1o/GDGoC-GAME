import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, collection, onSnapshot, setDoc, updateDoc, deleteDoc, query, where } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export { onAuthStateChanged, signInAnonymously, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, doc, collection, onSnapshot, setDoc, updateDoc, deleteDoc, query, where };

export const DEPTS = {
  tech:  { c: "#4285F4", ar: "التقني",  en: "Tech"  },
  cme:   { c: "#34A853", ar: "CME",     en: "CME"   },
  media: { c: "#EA4335", ar: "الميديا", en: "Media" },
  pr:    { c: "#FBBC04", ar: "PR",      en: "PR"    }
};

const STR = {
  ar: {
    title: "فكّ اللغز!", sub: "Google Developer Group KAU", lang: "English",
    joinH: "ادخل اللعبة", joinP: "اكتب اسمك واختر قسمك، ونقاطك تنحسب لك ولقسمك.", name: "اسمك", join: "ادخل",
    pickDept: "اختر قسمك", needName: "اكتب اسمك", hi: "أهلاً", team: "تلعب مع قسم",
    wait: "انتظر المقدّم يبدأ الجولة…", round: "الجولة", of: "من",
    textH: "وش الأصل؟", textP: "هالجملة مرّت على قوقل ترانسليت بكم لغة ورجعت كذا. وش كانت بالأصل؟",
    promptH: "سوّ صورة تشبهها!", promptP: "استخدم Gemini أو أي مولّد صور، وحاول تطلع صورة تشبه هذي قدر ما تقدر. بعدين ارفع صورتك واكتب البرومبت اللي استخدمته.",
    pickImg: "📷 اختر صورتك", changeImg: "غيّر الصورة", yourPrompt: "البرومبت اللي كتبته…", needImg: "لازم ترفع صورة", needPrompt: "اكتب البرومبت",
    yourGuess: "تخمينك…", send: "أرسل", update: "حدّث إجابتي", sent: "✓ وصلت إجابتك", timeUp: "خلص الوقت", uploading: "جاري الرفع…",
    canEdit: "تقدر تعدّل لين يخلص الوقت.", judging: "المقدّم يحكم الحين…", judgingP: "لحظات وتطلع النتايج.",
    answerWas: "الإجابة الصحيحة", roundRes: "نتايج الجولة", noAns: "ما وصلت إجابات.", match: "تطابق",
    deptBoard: "نقاط الأقسام", deptAvg: "(متوسط لكل عضو)", memberBoard: "نقاط الأعضاء", hidden: "عضو من", pts: "نقطة",
    you: "أنت", yourPts: "نقاطك بالجولة", noPart: "ما شاركت بهالجولة", finalH: "انتهت اللعبة 🏁", thanks: "شكراً على المشاركة!",
    last: "آخر مركز: قسم", lastP: "نشدّ حيلكم المرة الجاية 😂", offline: "انقطع الاتصال… نحاول نرجع", target: "الصورة الأصلية", theirs: "صورتهم",
    errJoin: "ما قدرنا ندخلك، جرّب مرة ثانية", errSend: "ما انرسلت، جرّب مرة ثانية", errImg: "ما قدرنا نقرأ الصورة، جرّب صورة ثانية", setup: "الموقع يحتاج إعدادات Firebase (شوف README).",
    noGame: "المقدّم ما جهّز اللعبة للحين…", q: "السؤال", attempt: "محاولة", lastTry: "باقي لك محاولة وحدة", noTries: "خلصت محاولاتك ✓", yourTries: "محاولاتك", waitNext: "خلص الوقت…", next: "التالي ←", skip: "تخطّ ←", finish: "إنهاء الجولة ✓", doneRound: "خلّصت الجولة! 🎉", waitRound: "انتظر المقدّم يفتح الجولة الجاية…", secs: "ث", roundEnd: "خلصت الجولة! المقدّم يحكم الحين…", top3: "أول ثلاث مراكز", yourRound: "نقاطك بالجولة", answers: "الإجابات الصحيحة", allRes: "نقاط كل الأعضاء بالجولة", origPrompt: "برومبت الصورة الأصلية", x: "× النقاط"
  },
  en: {
    title: "Decode It!", sub: "Google Developer Group KAU", lang: "العربية",
    joinH: "Join the game", joinP: "Enter your name and pick your department — your points count for you and your team.", name: "Your name", join: "Join",
    pickDept: "Pick your department", needName: "Enter your name", hi: "Hi", team: "Playing for",
    wait: "Waiting for the host to start the round…", round: "Round", of: "of",
    textH: "What was the original?", textP: "This went through Google Translate a few times and came back like this. What was it originally?",
    promptH: "Recreate this image!", promptP: "Use Gemini or any image generator to make an image as close to this one as you can. Then upload your image and the prompt you used.",
    pickImg: "📷 Choose your image", changeImg: "Change image", yourPrompt: "The prompt you used…", needImg: "Please upload an image", needPrompt: "Write your prompt",
    yourGuess: "Your guess…", send: "Send", update: "Update my answer", sent: "✓ Answer received", timeUp: "Time's up", uploading: "Uploading…",
    canEdit: "You can edit until the time runs out.", judging: "The host is judging…", judgingP: "Results coming up.",
    answerWas: "The answer", roundRes: "Round results", noAns: "No answers came in.", match: "match",
    deptBoard: "Department points", deptAvg: "(average per member)", memberBoard: "Member points", hidden: "A member of", pts: "pts",
    you: "You", yourPts: "Your points this round", noPart: "You didn't play this round", finalH: "Game over 🏁", thanks: "Thanks for playing!",
    last: "Last place:", lastP: "Better luck next time 😂", offline: "Connection lost… reconnecting", target: "Original", theirs: "Theirs",
    errJoin: "Couldn't join, try again", errSend: "Couldn't send, try again", errImg: "Couldn't read that image, try another", setup: "Firebase settings are missing (see README).",
    noGame: "The host hasn't set up the game yet…", q: "Question", attempt: "attempt", lastTry: "One attempt left", noTries: "No attempts left ✓", yourTries: "Your attempts", waitNext: "Time's up…", next: "Next →", skip: "Skip →", finish: "Finish round ✓", doneRound: "Round done! 🎉", waitRound: "Waiting for the host to open the next round…", secs: "s", roundEnd: "Round over! The host is judging…", top3: "Top 3", yourRound: "Your points this round", answers: "Correct answers", allRes: "Everyone's points this round", origPrompt: "The original prompt", x: "× points"
  }
};

let lang = "ar";
try { lang = localStorage.getItem("lang") || "ar"; } catch (e) {}
export const getLang = () => lang;
export const t = (k) => (STR[lang] && STR[lang][k]) || STR.ar[k] || k;
export const dname = (k) => (DEPTS[k] ? DEPTS[k][lang] : "");
export function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  document.querySelectorAll("[data-t]").forEach((el) => (el.textContent = t(el.dataset.t)));
}
export function toggleLang() {
  lang = lang === "ar" ? "en" : "ar";
  try { localStorage.setItem("lang", lang); } catch (e) {}
  applyLang();
}

export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const safeImg = (u) => (typeof u === "string" && u.startsWith("data:image/") ? u : "");

export function toast(m) {
  let el = document.getElementById("toast");
  if (!el) { el = document.createElement("div"); el.id = "toast"; document.body.appendChild(el); }
  el.textContent = m; el.classList.add("on");
  clearTimeout(el._h); el._h = setTimeout(() => el.classList.remove("on"), 3000);
}

export const configured = !String(firebaseConfig.apiKey).startsWith("PASTE");

// Shrink any photo to a small JPEG data URL (works with iPhone and Android galleries)
export async function compressFile(file, max = 900, limit = 600000) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * sc)); c.height = Math.max(1, Math.round(img.naturalHeight * sc));
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    let q = 0.8, out = c.toDataURL("image/jpeg", q);
    while (out.length > limit && q > 0.3) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
    return out;
  } finally { URL.revokeObjectURL(url); }
}

// ---------- scoring ----------
export function deptTotals(S, players) {
  const tot = { tech: 0, cme: 0, media: 0, pr: 0 }, has = { tech: 0, cme: 0, media: 0, pr: 0 };
  for (const p of Object.values(players)) if (p.dept in has) has[p.dept]++;
  for (const [uid, pts] of Object.entries(S.board || {})) { const d = players[uid]?.dept; if (d in tot) tot[d] += +pts || 0; }
  if (S.deptMode === "avg") for (const k in tot) tot[k] = has[k] ? Math.round((tot[k] / has[k]) * 10) / 10 : 0;
  return { tot, has };
}

export function boardsHTML(S, players, myUid) {
  const { tot, has } = deptTotals(S, players);
  const sorted = Object.entries(tot).sort((a, b) => b[1] - a[1]);
  const mx = Math.max(1, ...Object.values(tot));
  const playing = sorted.filter(([k]) => has[k]);
  const last = playing.length > 1 && playing[0][1] > 0 ? playing[playing.length - 1][0] : null;
  const showSticker = S.sticker && last && (S.revealOn || S.final);
  const members = Object.keys(players).map((u) => [u, +(S.board?.[u] || 0)]).sort((a, b) => b[1] - a[1]);
  const who = (u) => (S.showNames || u === myUid) ? esc(players[u]?.name || "") + (u === myUid ? ` (${t("you")})` : "") : `${t("hidden")} ${esc(dname(players[u]?.dept))}`;
  return `
  <h2 class="sec">${t("deptBoard")} ${S.deptMode === "avg" ? `<small class="mute">${t("deptAvg")}</small>` : ""}</h2>
  <div class="dboard">${sorted.map(([k, v], i) => `
    <div class="drow" style="--c:${DEPTS[k].c}"><b>${i === 0 && v ? "👑 " : ""}${dname(k)}</b><div class="tr"><i style="width:${(v / mx) * 100}%"></i></div><span>${v}</span></div>
    ${showSticker && k === last ? `<div class="loser" style="--c:${DEPTS[k].c}"><img src="loser.jpg" alt=""><div><b>${t("last")} ${dname(k)}</b><p>${t("lastP")}</p></div></div>` : ""}`).join("")}
  </div>
  ${members.length ? `<h2 class="sec">${t("memberBoard")}</h2><div class="board">${members.map(([u, v], i) => `<div class="pl" style="--c:${DEPTS[players[u]?.dept]?.c || "#999"}"><span>${i === 0 && S.showNames ? "👑 " : ""}${who(u)}</span><b>${v}</b></div>`).join("")}</div>` : ""}`;
}

// Round results: podium of the top 3, plus correct answers. imgs: {answerId: dataURL}
export function revealHTML(S, players, myUid, imgs = {}) {
  const r = S.reveal; if (!r) return "";
  const who = (u) => (S.showNames || u === myUid) ? `<b>${esc(players[u]?.name || "")}</b>` : `<b>${t("hidden")} ${esc(dname(players[u]?.dept))}</b>`;
  const medal = ["🥇", "🥈", "🥉"];
  return `
  <h2 class="sec">${t("top3")} · ${t("round")} ${esc(r.grpNo)}</h2>
  <div class="podium">${(r.top || []).map((x, i) => `
    <div class="pod p${i + 1}" style="--c:${DEPTS[players[x.uid]?.dept]?.c || "#999"}">
      ${safeImg(imgs[x.aid]) ? `<img class="ai" src="${safeImg(imgs[x.aid])}" alt="">` : ""}
      <span class="m">${medal[i]}</span>${who(x.uid)}${S.showNames || x.uid === myUid ? `<small>${esc(dname(players[x.uid]?.dept))}</small>` : ""}
      <span class="sc">${esc(x.pts)} ${t("pts")}</span>${S.showSim && x.sim != null ? `<span class="sim">${esc(x.sim)}% ${t("match")}</span>` : ""}
    </div>`).join("") || `<p class="mute">${t("noAns")}</p>`}</div>
  <h2 class="sec">${t("allRes")}</h2>
  <div class="rank">${Object.keys(players).map((u) => [u, +(r.pts?.[u] || 0)]).sort((x, y) => y[1] - x[1]).map(([u, p], i) => `
    <div class="pl${u === myUid ? " me" : ""}" style="--c:${DEPTS[players[u]?.dept]?.c || "#999"}"><span><b class="rn">${i + 1}</b> ${(S.showNames || u === myUid) ? esc(players[u]?.name || "") + (u === myUid ? ` (${t("you")})` : "") : `${t("hidden")} ${esc(dname(players[u]?.dept))}`}</span><b>${p}</b></div>`).join("")}</div>
  ${(r.answers || []).length ? `<h2 class="sec">${r.type === "prompt" ? t("origPrompt") : t("answers")}</h2><div class="res">${r.answers.map((x, i) => `<div class="secret"><b>${i + 1}.</b> ${x.q ? `<span class="mute">${esc(x.q)}</span> ← ` : ""}<b>${esc(x.a)}</b></div>`).join("")}</div>` : ""}`;
}

export function stageHTML(S) {
  const c = S.cur || {};
  if (c.type === "prompt") return `<div class="screen"><img src="${safeImg(c.image)}" alt=""></div>`;
  return `<div class="proverb">${c.cat ? `<span class="cat">${esc(c.cat)}</span>` : ""}“${esc(c.text || "")}”</div>`;
}

export function timeLeft(S) { return Math.max(0, Math.ceil(((S?.endsAt || 0) - Date.now()) / 1000)); }
export const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
