import { auth, db, onAuthStateChanged, signInAnonymously, doc, collection, onSnapshot, setDoc, query, where,
  DEPTS, t, dname, applyLang, toggleLang, esc, safeImg, toast, configured, compressFile, boardsHTML, revealHTML, stageHTML, fmt } from "./common.js";

// Each open round is a self-paced form: the player answers, presses Next, and the
// question timer starts when the question first appears on their screen.
const $ = (s) => document.querySelector(s);
let uid = null, S = null, me = null, players = {}, prog = null, gotState = false;
let pubs = {}, pubSubs = {}, ansSub = null, myAns = null, revImgs = {}, unRev = null;
let draft = "", draftImg = "", pick = "", busy = false, lastKey = "", lastCur = "", lastQk = "", zeroShown = false, moving = false;

applyLang();
$("#lang").textContent = t("lang");
$("#lang").onclick = () => { toggleLang(); $("#lang").textContent = t("lang"); lastKey = ""; render(); };
window.addEventListener("online", () => ($("#net").hidden = true));
window.addEventListener("offline", () => ($("#net").hidden = false));

if (!configured) { $("#app").innerHTML = `<div class="card"><h2>⚙️</h2><p>${t("setup")}</p></div>`; }
else {
  onAuthStateChanged(auth, (u) => {
    if (!u) { signInAnonymously(auth).catch(() => toast(t("errJoin"))); return; }
    if (uid) return;
    uid = u.uid;
    onSnapshot(doc(db, "game", "state"), (s) => { gotState = true; S = s.exists() ? s.data() : null; syncSubs(); render(); }, () => ($("#net").hidden = false));
    onSnapshot(doc(db, "players", uid), (s) => { me = s.exists() ? s.data() : null; render(); }, () => {});
    onSnapshot(doc(db, "prog", uid), (s) => { prog = s.exists() ? s.data() : null; render(); }, () => {});
    onSnapshot(collection(db, "players"), (q) => { players = {}; q.forEach((d) => (players[d.id] = d.data())); renderBoards(); }, () => {});
  });
}

// ---------- which round / question am I on ----------
const openNos = () => Object.entries(S?.rounds || {}).filter(([, r]) => r.status === "open").map(([n]) => +n).sort((a, b) => a - b);
const myProg = () => (prog && prog.gid === S?.gid ? prog : { gid: S?.gid, at: {}, done: {}, st: {} });
function current() {
  if (!S || !me || S.final) return null;
  const p = myProg();
  for (const n of openNos()) {
    if (p.done?.[n]) continue;
    const r = S.rounds[n], i = Math.min(p.at?.[n] || 0, r.qids.length - 1);
    const qk = `${S.gid}-${r.qids[i]}`;
    return { n, r, i, qk, q: pubs[qk] };
  }
  return null;
}
function syncSubs() {
  // questions of open rounds
  const want = new Set(openNos().map((n) => `${S.gid}-g${n}`));
  for (const g of Object.keys(pubSubs)) if (!want.has(g)) { pubSubs[g](); delete pubSubs[g]; }
  for (const g of want) if (!pubSubs[g]) pubSubs[g] = onSnapshot(query(collection(db, "pub"), where("grp", "==", g)), (q) => { q.forEach((d) => (pubs[d.id] = d.data())); render(); }, () => {});
  // winners' pictures when results are on
  const wantRev = S?.revealOn && S?.reveal?.type === "prompt" ? S.reveal.grp : "";
  if ((unRev?.g || "") !== wantRev) {
    if (unRev) unRev.off(); unRev = null; revImgs = {};
    if (wantRev) unRev = { g: wantRev, off: onSnapshot(query(collection(db, "answers"), where("grp", "==", wantRev)), (q) => { revImgs = {}; q.forEach((d) => (revImgs[d.id] = d.data().image)); lastKey = ""; render(); }, () => {}) };
  }
}
function watchAnswer(qk) {
  if (ansSub?.qk === qk) return;
  if (ansSub) ansSub.off();
  myAns = null;
  ansSub = qk ? { qk, off: onSnapshot(doc(db, "answers", qk + "_" + uid), (a) => { myAns = a.exists() ? a.data() : null; render(); }, () => {}) } : null;
}
async function saveProg(patch) {
  const p = myProg();
  const next = { gid: S.gid, at: { ...(p.at || {}), ...(patch.at || {}) }, done: { ...(p.done || {}), ...(patch.done || {}) }, st: { ...(p.st || {}), ...(patch.st || {}) } };
  prog = next;
  try { await setDoc(doc(db, "prog", uid), next); } catch (e) { toast(t("errSend")); }
}
const startedAt = (c) => myProg().st?.[c.qk];
const secsLeft = (c) => { const st = startedAt(c); if (!st || !c.q || !c.q.dur) return null; return Math.max(0, Math.ceil((st + c.q.dur * 1000 - Date.now()) / 1000)); };

// ---------- screens ----------
function panel(c) {
  if (!me) {
    return `<div class="card"><h2>${t("joinH")}</h2><p>${t("joinP")}</p>
      <input id="nm" maxlength="24" placeholder="${t("name")}" autocomplete="off" value="${esc($("#nm")?.value || "")}">
      <b>${t("pickDept")}</b>
      <div class="depts">${Object.keys(DEPTS).map((k) => `<button class="dp${k === "pr" ? " y" : ""}${pick === k ? " on" : ""}" style="--c:${DEPTS[k].c}" data-dept="${k}">${dname(k)}</button>`).join("")}</div>
      <button id="join">${t("join")}</button></div>`;
  }
  if (!S) return `<div class="card"><h2>${t("hi")} ${esc(me.name)} 👋</h2><p>${gotState ? t("noGame") : ""}</p></div>`;
  const tag = `<span><span class="dot" style="--c:${DEPTS[me.dept]?.c}"></span>${esc(me.name)} · ${dname(me.dept)}</span>`;
  if (S.final) return `<div class="card"><h2>${t("finalH")}</h2><p>${t("thanks")}</p></div>`;
  if (c) {
    if (!c.q) return `<div class="card wait"><div class="spin"></div></div>`;
    const isP = c.q.type === "prompt", used = myAns?.tries?.length || 0, max = isP ? 1 : 2, left = secsLeft(c);
    const open = left === null || left > 0, can = open && used < max, last = c.i >= c.r.qids.length - 1;
    const label = `<div class="rlabel"><span>${t("round")} ${c.n} · ${t("q")} ${c.i + 1} ${t("of")} ${c.r.qids.length}${(c.q.mult || 1) > 1 ? ` · <b class="cr">×${c.q.mult}</b>` : ""}</span>${tag}</div>`;
    const img = draftImg || safeImg(myAns?.image);
    const triesList = used ? `<b>${t("yourTries")}</b><ul class="tries">${myAns.tries.map((x, k) => `<li>${k + 1}. ${esc(x)}</li>`).join("")}</ul>` : "";
    const nextBtn = `<button class="${used ? "go" : "alt"}" id="next">${last ? t("finish") : used ? t("next") : t("skip")}</button>`;
    let body;
    if (!open) body = `<div class="card wait"><h2>⏰ ${t("waitNext")}</h2>${triesList}</div>`;
    else if (!can) body = `<div class="card"><h2>${t("noTries")}</h2>${isP && img ? `<img src="${img}" style="max-width:240px;border-radius:12px" alt="">` : ""}${triesList}<div class="row">${nextBtn}</div></div>`;
    else body = `<div class="card"><h2>${t(isP ? "promptH" : "textH")}</h2><p>${t(isP ? "promptP" : "textP")}</p>
      ${isP ? `<label class="up${img ? " has" : ""}">${img ? `<img src="${img}" alt="">` : ""}<span>${img ? t("changeImg") : t("pickImg")}</span><input type="file" id="img" accept="image/*" hidden></label>` : triesList}
      <textarea id="ans" maxlength="400" placeholder="${t(isP ? "yourPrompt" : "yourGuess")}">${esc(draft)}</textarea>
      <div class="row"><button id="send">${t("send")}${isP ? "" : ` (${t("attempt")} ${used + 1}/2)`}</button>${!isP && used === 1 ? `<span class="ok">${t("lastTry")}</span>` : ""}</div>
      <div class="row">${nextBtn}</div></div>`;
    return `<div class="stage">${label}${stageHTML({ cur: c.q })}${body}</div>`;
  }
  if (S.revealOn && S.reveal) {
    const mine = S.reveal.pts?.[uid];
    return `<div class="card"><h2>${t("yourRound")}: ${mine || 0}</h2></div>${revealHTML(S, players, uid, revImgs)}`;
  }
  const justDone = Object.keys(myProg().done || {}).length;
  return `<div class="card wait"><div class="spin"></div><h2>${justDone ? t("doneRound") : `${t("hi")} ${esc(me.name)} 👋`}</h2><p>${t("waitRound")}</p><p>${tag}</p></div>`;
}

function render() {
  if (!configured) return;
  const c = current();
  watchAnswer(c?.qk || "");
  // the question's timer starts the first time it shows on this phone
  if (c?.q && !startedAt(c) && !moving) saveProg({ st: { [c.qk]: Date.now() } });
  const left = c ? secsLeft(c) : null;
  const key = [!!me, !!S, S?.final, S?.revealOn, S?.showNames, S?.showSim, S?.sticker, S?.deptMode, S?.reveal?.grp, S?.reveal?.top?.length, c?.qk, !!c?.q, myAns?.tries?.length, myAns?.at, left === 0, pick, Object.keys(myProg().done || {}).length].join("|");
  if (c?.qk !== lastCur) { draft = ""; draftImg = ""; lastCur = c?.qk; }
  const typing = document.activeElement?.id === "ans";
  if (key !== lastKey && !(typing && c?.qk === lastQk && left !== 0) && !busy) { $("#app").innerHTML = panel(c); lastKey = key; lastQk = c?.qk; zeroShown = left === 0; }
  renderBoards(); tick();
}
function renderBoards() {
  $("#boards").innerHTML = S && me && !current() && (S.revealOn || S.final) ? boardsHTML(S, players, uid) : "";
}
async function goNext(c) {
  if (moving) return; moving = true;
  try {
    const last = c.i >= c.r.qids.length - 1;
    if (last) await saveProg({ done: { [c.n]: true } });
    else { const nk = `${S.gid}-${c.r.qids[c.i + 1]}`; await saveProg({ at: { [c.n]: c.i + 1 }, st: { [nk]: Date.now() } }); }
  } finally { moving = false; lastKey = ""; render(); window.scrollTo(0, 0); }
}
let autoT = null;
function tick() {
  const el = $("#timer"), c = current();
  const left = c ? secsLeft(c) : null;
  if (left === null) { el.textContent = ""; return; }
  el.textContent = fmt(left); el.className = left <= 10 ? "low" : "";
  if (left === 0) {
    if (!zeroShown) render();
    if (!autoT) autoT = setTimeout(() => { autoT = null; const c2 = current(); if (c2 && c2.qk === c.qk && secsLeft(c2) === 0) goNext(c2); }, 1800);
  }
}
setInterval(tick, 250);

document.addEventListener("input", (e) => { if (e.target.id === "ans") draft = e.target.value; });
document.addEventListener("change", async (e) => {
  if (e.target.id !== "img" || !e.target.files[0]) return;
  draft = $("#ans")?.value || draft;
  try { draftImg = await compressFile(e.target.files[0]); } catch (err) { toast(t("errImg")); return; }
  lastKey = ""; render();
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.dept) { pick = b.dataset.dept; lastKey = ""; render(); return; }
  if (b.id === "join") {
    const n = $("#nm").value.trim().slice(0, 24);
    if (!n) return toast(t("needName"));
    if (!DEPTS[pick]) return toast(t("pickDept"));
    b.disabled = true;
    try { await setDoc(doc(db, "players", uid), { name: n, dept: pick, at: Date.now() }); }
    catch (err) { b.disabled = false; toast(t("errJoin")); }
    return;
  }
  const c = current(); if (!c?.q) return;
  if (b.id === "next") return goNext(c);
  if (b.id === "send") {
    const text = $("#ans").value.trim().slice(0, 400);
    const isP = c.q.type === "prompt", tries = [...(myAns?.tries || [])];
    if (secsLeft(c) === 0 || tries.length >= (isP ? 1 : 2)) return;
    if (isP && !draftImg) return toast(t("needImg"));
    if (!text) return toast(isP ? t("needPrompt") : t("yourGuess"));
    tries.push(text);
    b.disabled = true; busy = true; b.textContent = t("uploading");
    const now = Date.now(), st = startedAt(c) || now;
    const data = { uid, gid: S.gid, round: c.qk, grp: `${S.gid}-g${c.n}`, text, tries, at: now, ms: now - st, first: myAns?.first || now };
    if (isP) data.image = draftImg;
    try { await setDoc(doc(db, "answers", c.qk + "_" + uid), data); draft = ""; draftImg = ""; myAns = data; toast(t("sent")); }
    catch (err) { toast(t("errSend")); }
    busy = false; lastKey = ""; render();
  }
});
