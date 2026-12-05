import { auth, db, onAuthStateChanged, signInAnonymously, doc, collection, onSnapshot, setDoc, query, where,
  DEPTS, t, dname, applyLang, toggleLang, esc, safeImg, toast, configured, compressFile, boardsHTML, revealHTML, stageHTML, timeLeft, fmt } from "./common.js";

const $ = (s) => document.querySelector(s);
let uid = null, S = null, me = null, players = {}, myAns = null, draft = "", draftImg = "", pick = "";
let lastKey = "", lastHard = "", lastRk = "", unAns = null, unRev = null, revImgs = {}, gotState = false, busy = false, wasOpen = null;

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
      const rk = S?.phase === "play" ? S.rk : "";
      if ((unAns?.rk || "") !== rk) {
        if (unAns) unAns.off();
        myAns = null;
        unAns = rk ? { rk, off: onSnapshot(doc(db, "answers", rk + "_" + uid), (a) => { myAns = a.exists() ? a.data() : null; render(); }, () => {}) } : null;
      }
      // once results are out, load the winners' pictures
      const wantRev = S?.phase === "reveal" && S?.reveal?.type === "prompt" ? S.grp : "";
      if ((unRev?.g || "") !== wantRev) {
        if (unRev) unRev.off(); unRev = null; revImgs = {};
        if (wantRev) unRev = { g: wantRev, off: onSnapshot(query(collection(db, "answers"), where("grp", "==", wantRev)), (q) => { revImgs = {}; q.forEach((d) => (revImgs[d.id] = d.data().image)); lastHard = ""; render(); }, () => {}) };
      }
      render();
    }, () => ($("#net").hidden = false));
    onSnapshot(doc(db, "players", uid), (s) => { me = s.exists() ? s.data() : null; render(); }, () => {});
    onSnapshot(collection(db, "players"), (q) => { players = {}; q.forEach((d) => (players[d.id] = d.data())); renderBoards(); }, () => {});
  });
}

const maxTries = () => (S?.cur?.type === "prompt" ? 1 : 2);

function panel() {
  if (!me) {
    return `<div class="card"><h2>${t("joinH")}</h2><p>${t("joinP")}</p>
      <input id="nm" maxlength="24" placeholder="${t("name")}" autocomplete="off" value="${esc($("#nm")?.value || "")}">
      <b>${t("pickDept")}</b>
      <div class="depts">${Object.keys(DEPTS).map((k) => `<button class="dp${k === "pr" ? " y" : ""}${pick === k ? " on" : ""}" style="--c:${DEPTS[k].c}" data-dept="${k}">${dname(k)}</button>`).join("")}</div>
      <button id="join">${t("join")}</button></div>`;
  }
  if (!S) return `<div class="card"><h2>${t("hi")} ${esc(me.name)} 👋</h2><p>${gotState ? t("noGame") : ""}</p></div>`;
  const tag = `<span><span class="dot" style="--c:${DEPTS[me.dept]?.c}"></span>${esc(me.name)} · ${dname(me.dept)}</span>`;
  if (S.phase === "lobby") return `<div class="card"><h2>${t("hi")} ${esc(me.name)} 👋</h2><p><span class="dot" style="--c:${DEPTS[me.dept]?.c}"></span>${t("team")} ${dname(me.dept)}</p><p>${t("wait")}</p></div>`;
  if (S.phase === "play") {
    const label = `<div class="rlabel"><span>${t("round")} ${esc(S.grpNo)} · ${t("q")} ${S.qi + 1} ${t("of")} ${S.qn}${S.mult > 1 ? ` · <b class="cr">×${S.mult}</b>` : ""}</span>${tag}</div>`;
    const isP = S.cur?.type === "prompt", open = timeLeft(S) > 0, used = myAns?.tries?.length || 0, can = open && used < maxTries();
    const img = draftImg || safeImg(myAns?.image);
    const triesList = used ? `<b>${t("yourTries")}</b><ul class="tries">${myAns.tries.map((x, i) => `<li>${i + 1}. ${esc(x)}</li>`).join("")}</ul>` : "";
    let body;
    if (!open) body = `<div class="card wait"><div class="spin"></div><h2>${t("waitNext")}</h2>${isP && img ? `<img src="${img}" style="max-width:200px;border-radius:12px" alt="">` : ""}${triesList}</div>`;
    else if (!can) body = `<div class="card"><h2>${t("noTries")}</h2>${isP && img ? `<img src="${img}" style="max-width:240px;border-radius:12px" alt="">` : ""}${triesList}<small class="mute">${t("waitNext").split("…")[0]}…</small></div>`;
    else body = `<div class="card"><h2>${t(isP ? "promptH" : "textH")}</h2><p>${t(isP ? "promptP" : "textP")}</p>
      ${isP ? `<label class="up${img ? " has" : ""}">${img ? `<img src="${img}" alt="">` : ""}<span>${img ? t("changeImg") : t("pickImg")}</span><input type="file" id="img" accept="image/*" hidden></label>` : triesList}
      <textarea id="ans" maxlength="400" placeholder="${t(isP ? "yourPrompt" : "yourGuess")}">${esc(draft)}</textarea>
      <div class="row"><button id="send">${t("send")}${isP ? "" : ` (${t("attempt")} ${used + 1}/2)`}</button>${!isP && used === 1 ? `<span class="ok">${t("lastTry")}</span>` : ""}</div></div>`;
    return `<div class="stage">${label}${stageHTML(S)}${body}</div>`;
  }
  if (S.phase === "review") return `<div class="card wait"><div class="spin"></div><h2>${t("roundEnd")}</h2><p>${t("judgingP")}</p></div>`;
  if (S.phase === "reveal") {
    const mine = S.reveal?.pts?.[uid];
    return `<div class="card"><h2>${t("yourRound")}: ${mine || 0}</h2></div>${revealHTML(S, players, uid, revImgs)}`;
  }
  return `<div class="card"><h2>${t("finalH")}</h2><p>${t("thanks")}</p></div>`;
}

function render() {
  if (!configured) return;
  const open = S?.phase === "play" && timeLeft(S) > 0;
  const hard = [!!me, S?.phase, S?.rk, !!S, open].join("|");
  const soft = [pick, S?.showNames, S?.sticker, S?.showSim, S?.deptMode, S?.reveal?.top?.length, myAns?.tries?.length, myAns?.at, S?.endsAt].join("|");
  // keep the form alive while the player is typing, unless the question itself changed
  const typing = document.activeElement?.id === "ans";
  if (hard !== lastHard || (soft !== lastKey && !typing && !busy)) {
    if (S?.rk !== lastRk || S?.phase !== "play") { draft = ""; draftImg = ""; }
    lastRk = S?.phase === "play" ? S.rk : "";
    $("#app").innerHTML = panel(); lastHard = hard; lastKey = soft; wasOpen = open;
  }
  renderBoards(); tick();
}
function renderBoards() {
  $("#boards").innerHTML = S && me && (S.phase === "reveal" || S.phase === "final") ? boardsHTML(S, players, uid) : "";
}
function tick() {
  const el = $("#timer");
  if (S?.phase !== "play") { el.textContent = ""; return; }
  const s = timeLeft(S);
  el.textContent = fmt(s); el.className = s <= 10 ? "low" : "";
  if (wasOpen && !s) render(); // time ran out: switch to the waiting card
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
    const tries = [...(myAns?.tries || [])];
    if (!S?.rk || S.phase !== "play" || timeLeft(S) <= 0 || tries.length >= maxTries()) return;
    if (isP && !draftImg) return toast(t("needImg"));
    if (!text) return toast(isP ? t("needPrompt") : t("yourGuess"));
    tries.push(text);
    b.disabled = true; busy = true; b.textContent = t("uploading");
    const data = { uid, round: S.rk, grp: S.grp, text, tries, at: Date.now() };
    if (isP) data.image = draftImg;
    try {
      await setDoc(doc(db, "answers", S.rk + "_" + uid), data);
      draft = ""; draftImg = ""; myAns = data; toast(t("sent"));
    } catch (err) { toast(t("errSend")); }
    busy = false; lastHard = ""; render();
  }
});
