import { auth, db, onAuthStateChanged, signInAnonymously, doc, collection, onSnapshot, setDoc, query, where,
  DEPTS, t, dname, applyLang, toggleLang, esc, safeImg, toast, configured, compressFile, boardsHTML, revealHTML, stageHTML, timeLeft, fmt } from "./common.js";

const $ = (s) => document.querySelector(s);
let uid = null, S = null, me = null, players = {}, myAns = null, draft = "", draftImg = "", pick = "";
let lastKey = "", lastHard = "", lastRk = "", unAns = null, unRev = null, revImgs = {}, gotState = false, busy = false;

applyLang();
$("#lang").textContent = t("lang");
$("#lang").onclick = () => { toggleLang(); $("#lang").textContent = t("lang"); lastHard = ""; render(); };
window.addEventListener("online", () => ($("#net").hidden = true));
window.addEventListener("offline", () => ($("#net").hidden = false));

if (!configured) { $("#app").innerHTML = `<div class="card"><h2>⚙️</h2><p>${t("setup")}</p></div>`; }
else {
  onAuthStateChanged(auth, (u) => {
    if (!u) { signInAnonymously(auth).catch(() => toast(t("errJoin"))); return; }
    if (uid) return;
    uid = u.uid;
    onSnapshot(doc(db, "game", "state"), (s) => {
      gotState = true; S = s.exists() ? s.data() : null;
      const rk = S?.rk || "";
      if (unAns?.rk !== rk) {
        if (unAns) unAns.off();
        myAns = null;
        unAns = rk ? { rk, off: onSnapshot(doc(db, "answers", rk + "_" + uid), (a) => { myAns = a.exists() ? a.data() : null; render(); }, () => {}) } : null;
      }
      // in picture rounds, load everyone's pictures once results are shown
      const wantRev = S?.phase === "reveal" && S?.reveal?.type === "prompt" ? rk : "";
      if ((unRev?.rk || "") !== wantRev) {
        if (unRev) unRev.off(); unRev = null; revImgs = {};
        if (wantRev) unRev = { rk: wantRev, off: onSnapshot(query(collection(db, "answers"), where("round", "==", wantRev)), (q) => { revImgs = {}; q.forEach((d) => (revImgs[d.id] = d.data().image)); lastHard = ""; render(); }, () => {}) };
      }
      render();
    }, () => ($("#net").hidden = false));
    onSnapshot(doc(db, "players", uid), (s) => { me = s.exists() ? s.data() : null; render(); }, () => {});
    onSnapshot(collection(db, "players"), (q) => { players = {}; q.forEach((d) => (players[d.id] = d.data())); renderBoards(); }, () => {});
  });
}

function panel() {
  if (!me) {
    return `<div class="card"><h2>${t("joinH")}</h2><p>${t("joinP")}</p>
      <input id="nm" maxlength="24" placeholder="${t("name")}" autocomplete="off" value="${esc($("#nm")?.value || "")}">
      <b>${t("pickDept")}</b>
      <div class="depts">${Object.entries(DEPTS).map(([k]) => `<button class="dp${k === "pr" ? " y" : ""}${pick === k ? " on" : ""}" style="--c:${DEPTS[k].c}" data-dept="${k}">${dname(k)}</button>`).join("")}</div>
      <button id="join">${t("join")}</button></div>`;
  }
  if (!S) return `<div class="card"><h2>${t("hi")} ${esc(me.name)} 👋</h2><p>${gotState ? t("noGame") : ""}</p></div>`;
  const label = S.total ? `<div class="rlabel"><span>${t("round")} ${S.idx + 1} ${t("of")} ${S.total}${S.mult > 1 ? ` · <b class="cr">×${S.mult}</b>` : ""}</span><span><span class="dot" style="--c:${DEPTS[me.dept]?.c}"></span>${esc(me.name)} · ${dname(me.dept)}</span></div>` : "";
  if (S.phase === "lobby") return `<div class="card"><h2>${t("hi")} ${esc(me.name)} 👋</h2><p><span class="dot" style="--c:${DEPTS[me.dept]?.c}"></span>${t("team")} ${dname(me.dept)}</p><p>${t("wait")}</p></div>`;
  if (S.phase === "play") {
    const isP = S.cur?.type === "prompt", left = timeLeft(S) > 0;
    const img = draftImg || safeImg(myAns?.image);
    return `<div class="stage">${label}${stageHTML(S)}
      <div class="card"><h2>${t(isP ? "promptH" : "textH")}</h2><p>${t(isP ? "promptP" : "textP")}</p>
      ${isP ? `<label class="up${img ? " has" : ""}">${img ? `<img src="${img}" alt="">` : ""}<span>${img ? t("changeImg") : t("pickImg")}</span><input type="file" id="img" accept="image/*" ${left ? "" : "disabled"} hidden></label>` : ""}
      <textarea id="ans" maxlength="400" placeholder="${t(isP ? "yourPrompt" : "yourGuess")}" ${left ? "" : "disabled"}>${esc(draft || myAns?.text || "")}</textarea>
      <div class="row"><button id="send" ${left ? "" : "disabled"}>${myAns ? t("update") : t("send")}</button>${myAns ? `<span class="ok">${t("sent")}</span>` : ""}</div>
      <small class="mute">${left ? t("canEdit") : t("timeUp")}</small></div></div>`;
  }
  if (S.phase === "review") return `<div class="stage">${label}${stageHTML(S)}<div class="card"><div class="spin"></div><h2>${t("judging")}</h2><p>${t("judgingP")}</p></div></div>`;
  if (S.phase === "reveal") {
    const mine = (S.reveal?.list || []).find((x) => x.uid === uid);
    return `<div class="stage">${label}${stageHTML(S)}<div class="card"><h2>${mine ? `${t("yourPts")}: ${mine.pts || 0}` : t("noPart")}</h2></div></div>${revealHTML(S, players, uid, revImgs)}`;
  }
  return `<div class="card"><h2>${t("finalH")}</h2><p>${t("thanks")}</p></div>`;
}

function render() {
  if (!configured) return;
  const hard = [!!me, S?.phase, S?.rk, !!S].join("|");
  const soft = [pick, S?.showNames, S?.sticker, S?.deptMode, S?.reveal?.list?.length, !!myAns, myAns?.at, S?.endsAt, S?.idx].join("|");
  // keep the form alive while the player is typing, unless the round itself changed
  const typing = document.activeElement?.id === "ans";
  if (hard !== lastHard || (soft !== lastKey && !typing && !busy)) {
    if (S?.rk !== lastRk || S?.phase !== "play") { draft = ""; draftImg = ""; }
    lastRk = S?.phase === "play" ? S.rk : "";
    $("#app").innerHTML = panel(); lastHard = hard; lastKey = soft;
  }
  renderBoards(); tick();
}
function renderBoards() {
  $("#boards").innerHTML = S && me && (S.phase === "reveal" || S.phase === "final" || Object.keys(S.board || {}).length) ? boardsHTML(S, players, uid) : "";
}
function tick() {
  const el = $("#timer");
  if (S?.phase !== "play") { el.textContent = ""; return; }
  const s = timeLeft(S);
  el.textContent = fmt(s); el.className = s <= 10 ? "low" : "";
  if (!s) document.querySelectorAll("#ans,#send,#img").forEach((e) => (e.disabled = true));
}
setInterval(tick, 250);

document.addEventListener("input", (e) => { if (e.target.id === "ans") draft = e.target.value; });
document.addEventListener("change", async (e) => {
  if (e.target.id !== "img" || !e.target.files[0]) return;
  draft = $("#ans")?.value || draft;
  try { draftImg = await compressFile(e.target.files[0]); } catch (err) { toast(t("errImg")); return; }
  lastHard = ""; render();
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.dept) { pick = b.dataset.dept; lastHard = ""; render(); return; }
  if (b.id === "join") {
    const n = $("#nm").value.trim().slice(0, 24);
    if (!n) return toast(t("needName"));
    if (!DEPTS[pick]) return toast(t("pickDept"));
    b.disabled = true;
    try { await setDoc(doc(db, "players", uid), { name: n, dept: pick, at: Date.now() }); }
    catch (err) { b.disabled = false; toast(t("errJoin")); }
  }
  if (b.id === "send") {
    const text = $("#ans").value.trim().slice(0, 400);
    const isP = S?.cur?.type === "prompt";
    const image = draftImg || safeImg(myAns?.image);
    if (!S?.rk || timeLeft(S) <= 0) return;
    if (isP && !image) return toast(t("needImg"));
    if (!text) return toast(isP ? t("needPrompt") : t("yourGuess"));
    b.disabled = true; busy = true; b.textContent = t("uploading");
    const data = { uid, round: S.rk, text, at: Date.now() };
    if (isP) data.image = image;
    try {
      await setDoc(doc(db, "answers", S.rk + "_" + uid), data);
      draft = ""; draftImg = ""; myAns = data; toast(t("sent"));
    } catch (err) { toast(t("errSend")); }
    busy = false; lastHard = ""; render();
  }
});
