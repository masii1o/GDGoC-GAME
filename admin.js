import { auth, db, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, doc, collection, onSnapshot, setDoc, updateDoc, deleteDoc, query, where,
  DEPTS, esc, safeImg, toast, configured, compressFile, boardsHTML, revealHTML, stageHTML, timeLeft, fmt } from "./common.js";

const $ = (s) => document.querySelector(s);
const AR = { tech: "التقني", cme: "CME", media: "الميديا", pr: "PR" };
const PH = { lobby: "انتظار", play: "الأعضاء يجاوبون", review: "التحكيم", reveal: "عرض النتايج", final: "النهاية" };
const CATS = ["مثل شعبي", "اسم فيلم", "اسم مسلسل", "اسم أغنية", "جملة مشهورة", "اسم مكان", "اسم أكلة"];
let S = null, rounds = [], secrets = {}, players = {}, answers = {}, tab = "live", editing = null, formImg = "", fType = "text", started = false, denied = false;
let unAns = null, smart = null, smartState = "";
const isPromptType = (x) => x === "prompt";
const fresh = () => ({ gid: Math.random().toString(36).slice(2, 8), phase: "lobby", idx: 0, total: 0, rk: "", rid: "", cur: null, mult: 1, endsAt: 0, board: {}, roundPts: {}, reveal: null, showNames: false, sticker: false, deptMode: S?.deptMode || "sum" });
const stateRef = () => doc(db, "game", "state");
window.addEventListener("online", () => ($("#net").hidden = true));
window.addEventListener("offline", () => ($("#net").hidden = false));

if (!configured) $("#app").innerHTML = `<div class="card"><h2>⚙️ الإعدادات ناقصة</h2><p>الصق إعدادات Firebase في firebase-config.js (شوف README).</p></div>`;
else onAuthStateChanged(auth, (u) => {
  if (!u || u.isAnonymous) {
    $("#out").hidden = true;
    $("#app").innerHTML = `<form class="card" id="loginForm" style="max-width:460px"><h2>دخول المقدّم</h2><p>ادخلي بالإيميل وكلمة المرور اللي سوّيتيها في Firebase.</p>
      <input id="em" type="email" autocomplete="username" placeholder="الإيميل" required><input id="pw" type="password" autocomplete="current-password" placeholder="كلمة المرور" required>
      <button id="login" type="submit">دخول</button><button class="alt" id="forgot" type="button">نسيت كلمة المرور</button></form>`;
    return;
  }
  $("#out").hidden = false;
  if (!started) start();
});

function start() {
  started = true;
  const fail = () => { denied = true; $("#app").innerHTML = `<div class="card"><h2>هذا الحساب مو مقدّم</h2><p>أضف إيميلك في firestore.rules وانشر القواعد، بعدين حدّث الصفحة.</p></div>`; };
  onSnapshot(collection(db, "rounds"), (q) => { rounds = []; q.forEach((d) => rounds.push({ id: d.id, ...d.data() })); rounds.sort((a, b) => (a.order || 0) - (b.order || 0)); scoreSims(); render(); }, fail);
  onSnapshot(collection(db, "secrets"), (q) => { secrets = {}; q.forEach((d) => (secrets[d.id] = d.data())); render(); }, () => {});
  onSnapshot(stateRef(), async (s) => {
    if (!s.exists()) { try { await setDoc(stateRef(), fresh()); } catch (e) { fail(); } return; }
    S = s.data();
    if ((unAns?.rk || "") !== (S.rk || "")) {
      if (unAns) unAns.off(); answers = {};
      unAns = S.rk ? { rk: S.rk, off: onSnapshot(query(collection(db, "answers"), where("round", "==", S.rk)), (q) => { answers = {}; q.forEach((d) => (answers[d.id] = d.data())); scoreSims(); render(); }, () => {}) } : null;
    }
    render();
  }, () => ($("#net").hidden = false));
  onSnapshot(collection(db, "players"), (q) => { players = {}; q.forEach((d) => (players[d.id] = d.data())); render(); }, () => {});
}

const curRound = () => rounds.find((x) => x.id === S?.rid);
const curAnswers = () => {
  const list = Object.entries(answers).filter(([, a]) => a.round === S.rk).map(([id, a]) => ({ id, ...a }));
  return S.cur?.type === "prompt" ? list.sort((a, b) => (b.sim ?? -1) - (a.sim ?? -1)) : list.sort((a, b) => (a.at || 0) - (b.at || 0));
};
const save = (patch) => updateDoc(stateRef(), patch).catch(() => toast("ما انحفظ، جرّب مرة ثانية"));

// ---------------- picture similarity ----------------
// Pixel mode: colours + layout + edges. Smart mode (optional): MobileNet image features, loaded on demand.
const fcache = new Map();
async function feats(src) {
  const key = src.length + ":" + src.slice(-80);
  if (fcache.has(key)) return fcache.get(key);
  const p = (async () => {
    const im = new Image(); im.src = src; await im.decode();
    const N = 32, c = document.createElement("canvas"); c.width = N; c.height = N;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(im, 0, 0, N, N);
    const d = x.getImageData(0, 0, N, N).data, hist = new Float32Array(64), gray = new Float32Array(N * N), edge = new Float32Array(N * N);
    for (let i = 0; i < N * N; i++) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]; hist[(r >> 6) * 16 + (g >> 6) * 4 + (b >> 6)] += 1 / (N * N); gray[i] = 0.299 * r + 0.587 * g + 0.114 * b; }
    for (let y = 1; y < N - 1; y++) for (let xx = 1; xx < N - 1; xx++) { const i = y * N + xx; edge[i] = Math.hypot(gray[i + 1] - gray[i - 1], gray[i + N] - gray[i - N]); }
    let emb = null;
    if (smart) { try { const tsr = smart.infer(im, true); emb = await tsr.data(); tsr.dispose(); } catch (e) {} }
    return { hist, gray, edge, emb };
  })();
  fcache.set(key, p); return p;
}
function pearson(a, b) {
  let ma = 0, mb = 0; for (let i = 0; i < a.length; i++) { ma += a[i]; mb += b[i]; } ma /= a.length; mb /= b.length;
  let n = 0, da = 0, db2 = 0; for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; n += x * y; da += x * x; db2 += y * y; }
  return da && db2 ? n / Math.sqrt(da * db2) : 0;
}
const clamp = (v) => Math.max(0, Math.min(1, v));
function similarity(A, B) {
  let hi = 0; for (let i = 0; i < 64; i++) hi += Math.min(A.hist[i], B.hist[i]);
  const st = (pearson(A.gray, B.gray) + 1) / 2, ed = (pearson(A.edge, B.edge) + 1) / 2;
  let s = clamp((0.45 * hi + 0.35 * st + 0.2 * ed - 0.4) / 0.6);
  if (A.emb && B.emb) {
    let dot = 0, na = 0, nb = 0; for (let i = 0; i < A.emb.length; i++) { dot += A.emb[i] * B.emb[i]; na += A.emb[i] ** 2; nb += B.emb[i] ** 2; }
    const sem = clamp((dot / Math.sqrt(na * nb) - 0.3) / 0.6);
    s = 0.65 * sem + 0.35 * s;
  }
  return Math.round(s * 100);
}
let simBusy = false, simAgain = false;
async function scoreSims() {
  if (simBusy) { simAgain = true; return; }
  const r = curRound(); if (S?.cur?.type !== "prompt" || !safeImg(r?.image)) return;
  simBusy = true;
  try {
    const mode = smart ? "smart" : "pixel";
    const T = await feats(r.image);
    for (const [id, a] of Object.entries(answers)) {
      if (!safeImg(a.image) || a.round !== S.rk) continue;
      if (a.sim != null && a.simAt === a.at && a.simMode === mode) continue;
      try { const sim = similarity(T, await feats(a.image)); await updateDoc(doc(db, "answers", id), { sim, simAt: a.at, simMode: mode }); } catch (e) {}
    }
  } finally { simBusy = false; if (simAgain) { simAgain = false; scoreSims(); } }
}
function loadScript(src) { return new Promise((ok, bad) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); }); }
async function enableSmart() {
  if (smart || smartState === "loading") return;
  smartState = "loading"; render(true);
  try {
    await loadScript("https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js");
    await loadScript("https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js");
    smart = await window.mobilenet.load({ version: 2, alpha: 1.0 });
    smartState = "on"; fcache.clear(); toast("التطابق الذكي شغّال ✓"); scoreSims();
  } catch (e) { smartState = "fail"; toast("ما قدرنا نحمّل التطابق الذكي، نكمل بالعادي"); }
  render(true);
}

// ---------------- render ----------------
let lastHTML = "";
function render(force) {
  if (denied || !S) return;
  const focusIn = document.activeElement && $("#app").contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  const html = `<div class="tabs"><button data-tab="live" aria-selected="${tab === "live"}">التحكم المباشر</button><button data-tab="rounds" aria-selected="${tab === "rounds"}">الأسئلة والصور (${rounds.length})</button></div>` + (tab === "live" ? live() : roundsTab());
  if (html === lastHTML) return tick();
  if (!force && focusIn && tab === "rounds") return tick();
  if (focusIn && tab === "live") {
    const keep = $("#manual"), wasOpen = keep?.open;
    const vals = keep ? [...keep.querySelectorAll("input,textarea,select")].map((e) => e.value) : null;
    $("#app").innerHTML = html; lastHTML = html;
    const nk = $("#manual");
    if (nk && vals) { nk.open = wasOpen; [...nk.querySelectorAll("input,textarea,select")].forEach((e, i) => (e.value = vals[i])); }
    return tick();
  }
  $("#app").innerHTML = html; lastHTML = html; tick();
}

function stats() {
  const c = { tech: 0, cme: 0, media: 0, pr: 0 };
  for (const p of Object.values(players)) if (p.dept in c) c[p.dept]++;
  return `<div class="stat">${Object.entries(c).map(([k, n]) => `<span style="--c:${DEPTS[k].c}">${AR[k]}: ${n}</span>`).join("")}</div>`;
}

function control() {
  const n = curAnswers().length;
  const head = `<h2>${PH[S.phase]}${S.phase !== "lobby" && S.phase !== "final" ? ` · الجولة ${S.idx + 1} من ${rounds.length}${S.mult > 1 ? ` <span class="cr">×${S.mult}</span>` : ""}` : ""}</h2>`;
  const mode = `<label class="f">حساب نقاط الأقسام<select id="deptMode"><option value="sum" ${S.deptMode !== "avg" ? "selected" : ""}>مجموع نقاط الأعضاء</option><option value="avg" ${S.deptMode === "avg" ? "selected" : ""}>متوسط لكل عضو (عادل لو الأقسام مختلفة بالعدد)</option></select></label>`;
  if (S.phase === "lobby") {
    return `${head}<p>دخل ${Object.keys(players).length} عضو. لما يكتمل العدد ابدأ.</p>${stats()}
      ${rounds.length ? `<label class="f">ابدأ من<select id="from">${rounds.map((x, i) => `<option value="${i}">الجولة ${i + 1}: ${isPromptType(x.type) ? "صورة" : esc(x.cat || "جملة")}</option>`).join("")}</select></label><button class="go" id="start">ابدأ الجولة</button>`
        : `<p>ما فيه أسئلة. أضفها من تبويب «الأسئلة والصور».</p>`}
      ${mode}<button class="alt" id="clearPlayers">امسح كل اللاعبين</button>`;
  }
  const smartBtn = S.cur?.type === "prompt" && (S.phase === "play" || S.phase === "review")
    ? `<small class="mute">نسبة التطابق: ${smartState === "on" ? "ذكية (تفهم محتوى الصورة) ✓" : "عادية (ألوان وتكوين)"}</small>${smartState === "on" ? "" : `<button class="alt" id="smart" ${smartState === "loading" ? "disabled" : ""}>${smartState === "loading" ? "جاري التحميل…" : smartState === "fail" ? "جرّب التطابق الذكي مرة ثانية" : "شغّل التطابق الذكي (يحمّل ~15MB)"}</button>`}` : "";
  if (S.phase === "play") return `${head}<p>وصلت ${n} إجابة من ${Object.keys(players).length} عضو.</p>
      <div class="row"><button class="alt" id="more">+30 ثانية</button><button class="yel" id="toReview">أوقف الإجابات وابدأ التحكيم</button></div>${smartBtn}
      <small class="mute">تقدر تعطي النقاط من الحين، والأعضاء ما يشوفونها لين تكشف.</small>`;
  if (S.phase === "review") return `${head}<p>أعط كل إجابة من ٠ إلى ٥${S.mult > 1 ? ` (تنضرب ×${S.mult})` : ""}، بعدين اكشف.</p>
      ${S.cur?.type === "prompt" ? `<button class="alt" id="suggest">اقترح النقاط من نسبة التطابق</button>` : ""}${smartBtn}
      <div class="row"><button class="go" id="reveal">اكشف النتايج</button><button class="alt" id="reopen">رجّع الإجابات مفتوحة</button></div>`;
  const toggles = `<div class="toggle"><button class="${S.showNames ? "" : "alt"}" id="names">${S.showNames ? "✓ الأسماء ظاهرة" : "أظهر الأسماء"}</button><button class="${S.sticker ? "red" : "alt"}" id="sticker">${S.sticker ? "✓ الملصق ظاهر" : "أظهر الملصق للقسم الأخير"}</button></div>`;
  if (S.phase === "reveal") {
    const last = S.idx >= rounds.length - 1;
    return `${head}${toggles}${mode}<div class="row"><button class="go" id="next">${last ? "النتيجة النهائية 🏆" : "الجولة التالية ←"}</button><button class="alt" id="back">رجوع للتحكيم</button></div>`;
  }
  return `${head}${toggles}${mode}<button id="reset">لعبة جديدة (تصفير النقاط)</button>`;
}

function answersList() {
  if (!["play", "review", "reveal"].includes(S.phase)) return "";
  const list = curAnswers(), isP = S.cur?.type === "prompt", target = safeImg(curRound()?.image);
  return `<h2 class="sec">الإجابات (${list.length})${isP ? ` <small class="mute">مرتّبة حسب التطابق</small>` : ""}</h2>
  <div class="ans${isP ? " pics" : ""}">${list.map((a) => { const p = players[a.uid] || {}; return `
    <div class="an" style="--c:${DEPTS[p.dept]?.c || "#999"}">
      <div class="meta"><span class="dot"></span><b>${esc(p.name || "؟")}</b> · ${AR[p.dept] || ""}${isP ? `<span class="sim big">${a.sim != null ? esc(a.sim) + "%" : "…"}</span>` : ""}</div>
      ${isP ? `<div class="pair"><figure><img src="${target}" alt=""><figcaption>صورتك</figcaption></figure><figure><img src="${safeImg(a.image)}" alt=""><figcaption>صورتهم</figcaption></figure></div>` : ""}
      <p>${isP ? "📝 " : ""}${esc(a.text)}</p>
      <div class="row"><div class="score">${[0, 1, 2, 3, 4, 5].map((v) => `<button class="${a.pts === v ? "on" : ""}" data-score="${esc(a.id)}" data-v="${v}">${v}</button>`).join("")}</div>
      <button class="red" data-delans="${esc(a.id)}" style="min-height:38px;padding:4px 12px">احذف</button></div>
    </div>`; }).join("") || `<p class="mute">ما وصل شي للحين…</p>`}</div>
  ${S.phase !== "reveal" ? `<details id="manual" style="margin-top:12px"><summary>أضف إجابة من شات الاجتماع</summary><div class="card" style="margin-top:8px">
    <input id="mName" maxlength="24" placeholder="الاسم"><select id="mDept">${Object.keys(DEPTS).map((k) => `<option value="${k}">${AR[k]}</option>`).join("")}</select>
    ${isP ? `<label class="f">صورتهم<input type="file" id="mImg" accept="image/*"></label>` : ""}
    <textarea id="mText" maxlength="400" placeholder="${isP ? "البرومبت" : "الإجابة"}"></textarea><button class="alt" id="mAdd">أضف</button></div></details>` : ""}`;
}

function live() {
  const preview = S.cur && S.phase !== "lobby" && S.phase !== "final"
    ? `${stageHTML(S)}${secrets[S.rid]?.answer ? `<details class="secret"><summary>${S.cur.type === "prompt" ? "برومبت صورتك" : "الإجابة الصحيحة"} (لا تشارك الشاشة)</summary>${esc(secrets[S.rid]?.answer || "")}</details>` : ""}` : "";
  return `<div class="grid2"><div class="card">${control()}</div><div class="stage">${preview}</div></div>
    ${answersList()}
    ${S.phase === "reveal" ? `<details style="margin-top:16px"><summary>معاينة اللي يشوفه الأعضاء</summary>${revealHTML(S, players, null, Object.fromEntries(Object.entries(answers).map(([k, a]) => [k, a.image])))}</details>` : ""}
    ${boardsHTML({ ...S, showNames: true }, players, null)}`;
}

function roundsTab() {
  const e = editing ? rounds.find((x) => x.id === editing) : null;
  const type = fType, isP = isPromptType(type);
  return `<div class="grid2">
  <div class="card"><h2>${e ? "تعديل سؤال" : "أضف سؤال"}</h2>
    <label class="f">النوع<select id="fType"><option value="text" ${!isP ? "selected" : ""}>جملة مترجمة (مثل، فيلم، أغنية…)</option><option value="prompt" ${isP ? "selected" : ""}>صورة: الأعضاء يسوّون صورة تشبهها</option></select></label>
    ${!isP
      ? `<label class="f">التصنيف (يطلع للأعضاء)<input id="fCat" list="cats" maxlength="30" value="${esc(e?.cat || "مثل شعبي")}"><datalist id="cats">${CATS.map((c) => `<option value="${c}">`).join("")}</datalist></label>
         <label class="f">الجملة بعد الترجمة (يشوفها الأعضاء)<textarea id="fText" maxlength="300">${esc(e?.text || "")}</textarea></label>
         <label class="f">الأصل (الإجابة الصحيحة)<input id="fAns" maxlength="300" value="${esc(e ? secrets[e.id]?.answer || "" : "")}"></label>`
      : `<label class="f">صورتك<input type="file" id="fImg" accept="image/*"></label>${formImg || safeImg(e?.image) ? `<img src="${formImg || safeImg(e.image)}" style="max-width:100%;border-radius:12px">` : ""}
         <label class="f">البرومبت اللي سوّيت فيه الصورة (اختياري، يطلع بالنتايج)<textarea id="fAns" maxlength="400">${esc(e ? secrets[e.id]?.answer || "" : "")}</textarea></label>`}
    <div class="row">
      <label class="f" style="flex:1">وقت الإجابة<select id="fDur">${[30, 45, 60, 90, 120, 180, 240].map((s) => `<option value="${s}" ${(e?.dur || (isP ? 180 : 60)) === s ? "selected" : ""}>${s >= 120 ? s / 60 + " دقايق" : s + " ثانية"}</option>`).join("")}</select></label>
      <label class="f" style="flex:1">قيمة الجولة<select id="fMult">${[1, 2, 3].map((m) => `<option value="${m}" ${(e?.mult || 1) === m ? "selected" : ""}>×${m}</option>`).join("")}</select></label>
    </div>
    <div class="row"><button class="go" id="fSave">${e ? "احفظ التعديل" : "أضف السؤال"}</button>${e ? `<button class="alt" id="fCancel">إلغاء</button>` : ""}</div>
  </div>
  <div><h2 class="sec" style="margin-top:0">ترتيب الجولات</h2><div class="rlist">${rounds.map((r, i) => `
    <div class="rl"><b>${i + 1}</b>${isPromptType(r.type) ? `<img class="th" src="${safeImg(r.image)}" alt="">` : `<div class="th">💬</div>`}
      <div><b>${isPromptType(r.type) ? "صورة" : esc(r.cat || "جملة")}</b> · ${r.dur || 60}ث${(r.mult || 1) > 1 ? ` · ×${r.mult}` : ""}<small>${esc(isPromptType(r.type) ? secrets[r.id]?.answer || "" : r.text)}</small></div>
      <div class="row"><button class="alt" data-up="${i}" ${i ? "" : "disabled"}>▲</button><button class="alt" data-edit="${r.id}">تعديل</button><button class="red" data-del="${r.id}">حذف</button></div></div>`).join("") || `<p class="mute">ما فيه أسئلة للحين.</p>`}</div></div></div>`;
}

function tick() {
  const el = $("#timer");
  if (S?.phase !== "play") { el.textContent = ""; return; }
  const s = timeLeft(S); el.textContent = fmt(s); el.className = s <= 10 ? "low" : "";
}
setInterval(tick, 250);

// ---------------- actions ----------------
async function startRound(i) {
  const r = rounds[i]; if (!r) return;
  const isP = isPromptType(r.type);
  if (isP && !r.image) return toast("السؤال ما فيه صورة");
  await save({ phase: "play", idx: i, total: rounds.length, rid: r.id, rk: `${S.gid}-${r.id}`, mult: r.mult || 1,
    cur: isP ? { type: "prompt", image: r.image } : { type: "text", cat: r.cat || "", text: r.text },
    endsAt: Date.now() + (r.dur || 60) * 1000, reveal: null });
}
async function doReveal() {
  const m = S.mult || 1;
  const list = curAnswers().map((a) => ({ id: a.id, uid: a.uid, text: a.text, pts: (a.pts || 0) * m, ...(a.sim != null ? { sim: a.sim } : {}) })).sort((a, b) => b.pts - a.pts || (b.sim ?? 0) - (a.sim ?? 0));
  const roundPts = { ...(S.roundPts || {}) }; roundPts[S.rk] = {};
  for (const x of list) if (x.pts) roundPts[S.rk][x.uid] = x.pts;
  const board = {};
  for (const [rk, m2] of Object.entries(roundPts)) if (rk.startsWith(S.gid + "-")) for (const [u, p] of Object.entries(m2)) board[u] = (board[u] || 0) + p;
  await save({ phase: "reveal", reveal: { type: S.cur?.type || "text", answer: secrets[S.rid]?.answer || "", list }, roundPts, board, endsAt: 0 });
}

document.addEventListener("submit", async (e) => {
  if (e.target.id !== "loginForm") return;
  e.preventDefault();
  const b = $("#login"); b.disabled = true;
  try { await signInWithEmailAndPassword(auth, $("#em").value.trim(), $("#pw").value); }
  catch (err) { b.disabled = false; toast(/wrong-password|invalid-credential|user-not-found/.test(err?.code || "") ? "الإيميل أو كلمة المرور غلط" : "ما تم الدخول، جرّبي مرة ثانية"); }
});
document.addEventListener("change", async (e) => {
  if (e.target.id === "fType") { fType = e.target.value; formImg = ""; lastHTML = ""; render(true); }
  if (e.target.id === "deptMode") save({ deptMode: e.target.value });
  if (e.target.id === "fImg" && e.target.files[0]) {
    try {
      formImg = await compressFile(e.target.files[0], 1000, 650000);
      const keep = ["fAns", "fDur", "fMult"].map((k) => $("#" + k)?.value); lastHTML = ""; render(true);
      ["fAns", "fDur", "fMult"].forEach((k, i) => { if ($("#" + k) && keep[i] != null) $("#" + k).value = keep[i]; });
    } catch (err) { toast("ما قدرنا نقرأ الصورة"); }
  }
});

document.addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const id = b.id;
  if (id === "forgot") { const em = $("#em").value.trim(); if (!em) return toast("اكتبي إيميلك أول"); try { await sendPasswordResetEmail(auth, em); toast("أرسلنا رابط لإيميلك ✓"); } catch (err) { toast("ما قدرنا نرسل، تأكدي من الإيميل"); } return; }
  if (id === "out") { await signOut(auth); location.reload(); return; }
  if (b.dataset.tab) { tab = b.dataset.tab; lastHTML = ""; render(true); return; }
  if (!S) return;
  if (id === "start") return startRound(+$("#from").value || 0);
  if (id === "more") return save({ endsAt: Math.max(Date.now(), S.endsAt) + 30000 });
  if (id === "toReview") return save({ phase: "review", endsAt: 0 });
  if (id === "reopen") return save({ phase: "play", endsAt: Date.now() + 30000 });
  if (id === "reveal") return doReveal();
  if (id === "back") return save({ phase: "review" });
  if (id === "names") return save({ showNames: !S.showNames });
  if (id === "sticker") return save({ sticker: !S.sticker });
  if (id === "smart") return enableSmart();
  if (id === "next") return S.idx >= rounds.length - 1 ? save({ phase: "final" }) : startRound(S.idx + 1);
  if (id === "reset") { if (confirm("تصفير كل النقاط وبدء لعبة جديدة؟")) await setDoc(stateRef(), fresh()); return; }
  if (id === "clearPlayers") { if (confirm("مسح كل اللاعبين؟ لازم يدخلون من جديد.")) for (const pid of Object.keys(players)) await deleteDoc(doc(db, "players", pid)); return; }
  if (id === "suggest") {
    b.disabled = true;
    for (const a of curAnswers()) if (a.pts == null && a.sim != null) { try { await updateDoc(doc(db, "answers", a.id), { pts: Math.max(1, Math.round(a.sim / 20)) }); } catch (err) {} }
    toast("اقترحت النقاط ✓ عدّل اللي تبينه"); b.disabled = false; return;
  }
  if (b.dataset.score) {
    try { await updateDoc(doc(db, "answers", b.dataset.score), { pts: +b.dataset.v }); } catch (err) { toast("ما انحفظت النقاط"); }
    return;
  }
  if (b.dataset.delans) { if (confirm("حذف هالإجابة؟")) await deleteDoc(doc(db, "answers", b.dataset.delans)); return; }
  if (id === "mAdd") {
    const n = $("#mName").value.trim().slice(0, 24), tx = $("#mText").value.trim().slice(0, 400), d = $("#mDept").value;
    if (!n || !tx) return toast("اكتب الاسم والإجابة");
    let image = "";
    if (S.cur?.type === "prompt") { const f = $("#mImg")?.files?.[0]; if (!f) return toast("اختر صورتهم"); try { image = await compressFile(f); } catch (err) { return toast("ما قدرنا نقرأ الصورة"); } }
    const existing = Object.entries(players).find(([, p]) => p.manual && p.name === n && p.dept === d);
    const pid = existing ? existing[0] : "m" + Math.random().toString(36).slice(2, 10);
    if (!existing) await setDoc(doc(db, "players", pid), { name: n, dept: d, at: Date.now(), manual: true });
    await setDoc(doc(db, "answers", `${S.rk}_${pid}`), { uid: pid, round: S.rk, text: tx, at: Date.now(), ...(image ? { image } : {}) });
    $("#mText").value = ""; toast("انضافت ✓"); return;
  }
  // rounds editor
  if (b.dataset.edit) { editing = b.dataset.edit; fType = isPromptType(rounds.find((x) => x.id === editing)?.type) ? "prompt" : "text"; formImg = ""; lastHTML = ""; render(true); window.scrollTo(0, 0); return; }
  if (id === "fCancel") { editing = null; formImg = ""; lastHTML = ""; render(true); return; }
  if (b.dataset.del) { if (confirm("حذف السؤال؟")) { await deleteDoc(doc(db, "rounds", b.dataset.del)); await deleteDoc(doc(db, "secrets", b.dataset.del)); } return; }
  if (b.dataset.up) {
    const i = +b.dataset.up, a = rounds[i], c = rounds[i - 1];
    await updateDoc(doc(db, "rounds", a.id), { order: c.order ?? i - 1 }); await updateDoc(doc(db, "rounds", c.id), { order: a.order ?? i }); return;
  }
  if (id === "fSave") {
    const isP = fType === "prompt", ans = $("#fAns").value.trim();
    const e0 = editing ? rounds.find((x) => x.id === editing) : null;
    const data = { type: isP ? "prompt" : "text", dur: +$("#fDur").value, mult: +$("#fMult").value, order: e0?.order ?? Date.now() };
    if (!isP) {
      data.text = $("#fText").value.trim(); data.cat = $("#fCat").value.trim();
      if (!data.text) return toast("اكتب الجملة المترجمة");
      if (!ans) return toast("اكتب الإجابة الصحيحة");
    } else { data.image = formImg || e0?.image || ""; if (!data.image) return toast("اختر صورة"); }
    b.disabled = true;
    try {
      const ref = editing ? doc(db, "rounds", editing) : doc(collection(db, "rounds"));
      await setDoc(ref, data); await setDoc(doc(db, "secrets", ref.id), { answer: ans });
      editing = null; formImg = ""; lastHTML = ""; toast("انحفظ ✓"); render(true);
    } catch (err) { b.disabled = false; toast("ما انحفظ: " + (err?.message || "")); }
  }
});
