"use strict";
/* TurtleWallet — all data lives in this browser's localStorage, on this device only. */

const KEY = "turtlewallet.v1";
const TINTS = ["#C9F06B", "#FFC58F", "#D9CCFF", "#FFFFFF", "#CFCDC4"];
const CAT_COLORS = ["#FFC58F", "#C9F06B", "#D9CCFF", "#CFCDC4", "#9FD8C8", "#F4A6A6"];
const OUT_CATS = ["Food", "Groceries", "Transport", "Bills", "Shopping", "Health", "Family", "Other"];
const IN_CATS = ["Salary", "Transfer in", "Gift", "Refund", "Other"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/* ---------- storage ---------- */
function freshState() {
  return {
    v: 1,
    name: "",
    plan: 1500000,
    rate: { usd: 1670, eurusd: 1.085, at: null },
    accounts: [
      { id: uid(), name: "SuperQi", kind: "Card", tint: "#C9F06B", opening: 0 },
      { id: uid(), name: "Cash", kind: "Cash", tint: "#FFC58F", opening: 0 },
    ],
    tx: [],
    inst: [],
  };
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.v === 1) return s;
  } catch (e) { /* fall through to a fresh state */ }
  return freshState();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast("Couldn't save: storage is full or blocked"); }
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

let S = load();
const ui = { card: 0, month: monthKey(new Date()) };

/* ---------- helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function fmt(n) { return Math.round(n).toLocaleString("en-US"); }
function fmtMoney(n, cur) {
  if (cur === "USD") return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (cur === "EUR") return "€" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return fmt(n);
}
function monthKey(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }
function monthLabel(k) { const [y, m] = k.split("-"); return MONTHS[+m - 1] + " " + y; }
function shiftMonth(k, n) { const [y, m] = k.split("-").map(Number); return monthKey(new Date(y, m - 1 + n, 1)); }
function rateFor(cur) { return cur === "USD" ? S.rate.usd : cur === "EUR" ? Math.round(S.rate.usd * S.rate.eurusd) : 1; }
function signed(t) { return t.type === "in" ? t.amount : -t.amount; }
function acc(id) { return S.accounts.find((a) => a.id === id); }
function balance(id) { const a = acc(id); return (a ? a.opening : 0) + S.tx.filter((t) => t.acc === id).reduce((s, t) => s + signed(t), 0); }
function totalBalance() { return S.accounts.reduce((s, a) => s + balance(a.id), 0); }
function txIn(k) { return S.tx.filter((t) => t.at.slice(0, 7) === k); }
function ordinal(n) { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function catColor(name, i) {
  if (name === "Installments") return "#111311";
  return CAT_COLORS[i % CAT_COLORS.length];
}
function initials(t) {
  const w = (t.note || t.cat || "?").trim();
  return w.slice(0, 2).replace(/^./, (c) => c.toUpperCase());
}
function txTint(t) {
  if (t.type === "in") return "#C9F06B";
  const i = OUT_CATS.indexOf(t.cat);
  return t.cat === "Installments" ? "#CFCDC4" : ["#FFC58F", "#FFC58F", "#D9CCFF", "#D9CCFF", "#FFC58F", "#D9CCFF", "#FFC58F", "#CFCDC4"][i < 0 ? 7 : i];
}
function timeLabel(iso) {
  const d = new Date(iso), now = new Date();
  const hm = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return hm;
  return d.getDate() + " " + MONTHS[d.getMonth()].slice(0, 3) + " · " + hm;
}
function toast(msg) {
  const el = document.createElement("div");
  el.className = "toast"; el.textContent = msg; el.setAttribute("role", "status");
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

/* ---------- installments ---------- */
function instDone(it) { return Math.min(it.months, (it.before || 0) + it.paid.length); }
function instActive(it, k) { return it.start <= k && (instDone(it) < it.months || it.paid.includes(k)); }
function toggleInstPaid(it, k) {
  if (it.paid.includes(k)) {
    it.paid = it.paid.filter((m) => m !== k);
    S.tx = S.tx.filter((t) => !(t.inst === it.id && t.instMonth === k));
  } else {
    if (instDone(it) >= it.months) return;
    it.paid.push(k);
    const now = new Date();
    const at = monthKey(now) === k ? now : new Date(+k.slice(0, 4), +k.slice(5) - 1, Math.min(it.day, 28), 12);
    S.tx.push({ id: uid(), type: "out", amount: it.monthly, cat: "Installments", acc: it.acc || S.accounts[0].id, note: it.name, at: at.toISOString(), inst: it.id, instMonth: k });
  }
  save();
}

/* ---------- router ---------- */
const routes = { home: Home, plans: Plans, report: Report, me: Me, rate: Rate };
function go(r) { location.hash = r; }
function render() {
  const r = (location.hash || "#home").slice(1);
  if (r === "add") { history.replaceState(null, "", "#home"); routes.home(); openAdd(); return; }
  if (r === "superqi") { history.replaceState(null, "", "#home"); routes.home(); openSuperQi(); return; }
  (routes[r] || Home)();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", render);

function nav(active) {
  const b = (r, label) => `<button class="${active === r ? "on" : ""}" onclick="go('${r}')">${label}</button>`;
  return `<nav class="nav no-print" aria-label="Main">
    ${b("home", "Home")}${b("plans", "Plans")}
    <button class="add" onclick="openAdd()" aria-label="Add a transaction"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#111311" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Add</button>
    ${b("report", "Report")}${b("me", "Me")}
  </nav>`;
}
function mount(html, tight) {
  const app = $("#app");
  app.className = "app" + (tight ? " tight" : "");
  app.innerHTML = html;
}

/* ---------- Home ---------- */
function Home() {
  const now = new Date(), k = monthKey(now);
  const h = now.getHours();
  const greet = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  const name = S.name || "there";
  const spent = txIn(k).filter((t) => t.type === "out").reduce((s, t) => s + t.amount, 0);
  const left = S.plan - spent;
  const pct = S.plan > 0 ? Math.min(100, Math.round((spent / S.plan) * 100)) : 0;
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;

  if (ui.card >= S.accounts.length) ui.card = 0;
  const a = S.accounts[ui.card];
  const others = S.accounts.filter((x) => x !== a);
  const back1 = others[1] ? others[1].tint : "#D9CCFF";
  const back2 = others[0] ? others[0].tint : "#FFC58F";

  const due = S.inst.filter((it) => instActive(it, k) && !it.paid.includes(k)).sort((x, y) => x.day - y.day)[0];
  const byCat = {};
  txIn(k).filter((t) => t.type === "out").forEach((t) => { byCat[t.cat] = (byCat[t.cat] || 0) + t.amount; });
  const top = Object.entries(byCat).sort((x, y) => y[1] - x[1])[0];

  const recent = [...S.tx].sort((x, y) => y.at.localeCompare(x.at)).slice(0, 6);

  mount(`
  <div class="between">
    <div class="row" style="gap:10px">
      <div class="avatar">${esc((S.name || "T").slice(0, 1).toUpperCase())}</div>
      <div class="col"><span class="s muted">${greet}</span><span style="font-size:16px" class="b7">${esc(name)}</span></div>
    </div>
    <button class="pill" onclick="go('rate')" aria-label="Exchange rate">$1 = ${fmt(S.rate.usd)} IQD</button>
  </div>

  <div class="col" style="gap:4px">
    <span class="m muted">${left >= 0 ? "Left to spend in " + MONTHS[now.getMonth()] : "Over your " + MONTHS[now.getMonth()] + " plan by"}</span>
    <h1 class="big num">${fmt(Math.abs(left))}<small> IQD</small></h1>
    <div class="bar"><div style="flex:${Math.max(pct, 1)};background:${left >= 0 ? "#111311" : "#B4500E"}"></div><div style="flex:${Math.max(100 - pct, 0.001)};background:#C9F06B"></div></div>
    <span class="s muted">Spent ${fmt(spent)} of your ${fmt(S.plan)} plan · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left</span>
  </div>

  ${a ? `<button class="stack" onclick="nextCard()" aria-label="Show next account">
    ${S.accounts.length > 2 ? `<div class="back1" style="background:${back1}"></div>` : `<div class="back1" style="background:${back1};opacity:.55"></div>`}
    ${S.accounts.length > 1 ? `<div class="back2" style="background:${back2}"></div>` : ""}
    <div class="front" style="background:${a.tint}${a.tint === "#FFFFFF" ? ";box-shadow:0 1px 0 #EEEDE6" : ""}">
      <div class="between"><span style="font-size:14px" class="b7">${esc(a.name)}</span><span class="chip-dark">${esc(a.kind || "Account")} · ${ui.card + 1} of ${S.accounts.length}</span></div>
      <div class="col" style="gap:2px"><span class="s">Balance</span><span class="num" style="font-size:30px;font-weight:800;letter-spacing:-1px">${fmt(balance(a.id))} IQD</span></div>
    </div>
  </button>` : ""}

  <div class="grid2">
    <button class="card" style="border:none;text-align:left" onclick="go('plans')">
      <span class="s muted">Installment due</span>
      ${due ? `<span style="font-size:16px" class="b7">${esc(due.name)}</span><span class="s b6" style="color:#B4500E">${fmt(due.monthly)} · due ${MONTHS[now.getMonth()].slice(0, 3)} ${due.day}</span>`
            : `<span style="font-size:16px" class="b7">${S.inst.length ? "All paid" : "None yet"}</span><span class="s b6 muted">${S.inst.length ? "for this month" : "Add one in Plans"}</span>`}
    </button>
    <button class="card" style="border:none;text-align:left" onclick="go('report')">
      <span class="s muted">Top spend</span>
      ${top ? `<span style="font-size:16px" class="b7">${esc(top[0])}</span><span class="s b6">${fmt(top[1])} · ${Math.round((top[1] / spent) * 100)}%</span>`
            : `<span style="font-size:16px" class="b7">Nothing yet</span><span class="s b6 muted">this month</span>`}
    </button>
  </div>

  <div class="list">
    ${recent.length ? recent.map(txRow).join("") : `<div class="empty">No transactions yet. Tap <b>Add</b> to record your first one.</div>`}
  </div>
  ${nav("home")}`);
}
function nextCard() { ui.card = (ui.card + 1) % Math.max(S.accounts.length, 1); Home(); }
function txRow(t) {
  const a = acc(t.acc);
  const meta = (a ? a.name : "—") + " · " + (t.cur && t.cur !== "IQD" ? fmtMoney(t.orig, t.cur) : timeLabel(t.at));
  return `<button class="tx" onclick="openAdd('${t.id}')">
    <div class="ic" style="background:${txTint(t)}">${esc(initials(t))}</div>
    <div class="t"><span>${esc(t.note || t.cat)}</span><span class="xs muted">${esc(meta)}</span></div>
    <span class="a num">${t.type === "in" ? "+" : "−"}${fmt(t.amount)}</span>
  </button>`;
}

/* ---------- Plans (installments) ---------- */
function Plans() {
  const k = monthKey(new Date());
  const items = S.inst.filter((it) => it.start <= k);
  let dueTotal = 0, left = 0;
  items.forEach((it) => {
    if (!instActive(it, k)) return;
    dueTotal += it.monthly;
    if (!it.paid.includes(k)) left += it.monthly;
  });
  const card = (it) => {
    const paid = it.paid.includes(k);
    const done = instDone(it);
    const finished = done >= it.months && !paid;
    const segs = Array.from({ length: it.months }, (_, i) => `<div style="background:${i < done ? "#111311" : "rgba(17,19,17,0.12)"}"></div>`).join("");
    return `<div class="inst" style="background:${it.tint}">
      <div class="between" style="align-items:flex-start;gap:12px">
        <button class="col" style="gap:2px;background:none;border:none;padding:0;text-align:left" onclick="openInst('${it.id}')">
          <span style="font-size:17px" class="b8">${esc(it.name)}</span>
          <span class="s">${fmt(it.monthly)} IQD every month · due on the ${ordinal(it.day)}</span>
        </button>
        ${finished ? `<span class="toggle" style="background:#111311;color:#F3F2EC;display:flex;align-items:center;height:38px;padding:0 14px;border-radius:19px;font-size:13px;font-weight:700">Done</span>`
          : `<button class="toggle" style="background:${paid ? "#111311" : "#F3F2EC"};color:${paid ? "#F3F2EC" : "#111311"}" onclick="togglePaid('${it.id}')">${paid ? "✓ Paid" : "Mark paid"}</button>`}
      </div>
      <div class="segs">${segs}</div>
      <div class="between s b6"><span>${done} of ${it.months} paid</span><span>${fmt((it.months - done) * it.monthly)} IQD left</span></div>
    </div>`;
  };
  mount(`
  <div class="between">
    <h1 class="h1">Installments</h1>
    <button class="btn-s" onclick="openInst()" aria-label="Add installment">+ New</button>
  </div>
  <div class="row" style="gap:10px">
    <div class="card" style="flex:1;border-radius:22px;gap:4px"><span class="s muted">Due this month</span><span class="num" style="font-size:22px;font-weight:800">${fmt(dueTotal)}</span></div>
    <div class="card" style="flex:1;border-radius:22px;gap:4px;background:#FFC58F"><span class="s">Still to pay</span><span class="num" style="font-size:22px;font-weight:800">${fmt(left)}</span></div>
  </div>
  ${items.length ? items.map(card).join("") : `<div class="list"><div class="empty">No installments yet. Tap <b>+ New</b> to add one (phone, AC, car…).</div></div>`}
  ${nav("plans")}`, true);
}
function togglePaid(id) {
  const it = S.inst.find((x) => x.id === id);
  if (it) { toggleInstPaid(it, monthKey(new Date())); Plans(); }
}

/* ---------- Report (monthly statement) ---------- */
function Report() {
  const k = ui.month;
  const opening = S.accounts.reduce((s, a) => s + a.opening, 0);
  const before = S.tx.filter((t) => t.at.slice(0, 7) < k).reduce((s, t) => s + signed(t), 0);
  const list = txIn(k);
  const inSum = list.filter((t) => t.type === "in").reduce((s, t) => s + t.amount, 0);
  const outSum = list.filter((t) => t.type === "out").reduce((s, t) => s + t.amount, 0);
  const startWith = opening + before, endWith = startWith + inSum - outSum;
  const diff = inSum - outSum;
  const headline = !list.length ? "Nothing recorded this month"
    : diff < 0 ? `You spent ${fmt(-diff)} more than you earned`
    : diff > 0 ? `You kept ${fmt(diff)} more than you spent` : "You spent exactly what you earned";

  const byCat = {};
  list.filter((t) => t.type === "out").forEach((t) => { byCat[t.cat] = (byCat[t.cat] || 0) + t.amount; });
  const cats = Object.entries(byCat).sort((x, y) => y[1] - x[1]);

  // summary
  const notes = [];
  if (cats.length) {
    const [topName, topAmt] = cats[0];
    const prev = txIn(shiftMonth(k, -1)).filter((t) => t.type === "out" && t.cat === topName).reduce((s, t) => s + t.amount, 0);
    let line = `${topName.toLowerCase()} was your biggest cost`;
    if (prev > 0) {
      const ch = Math.round(((topAmt - prev) / prev) * 100);
      line += ch === 0 ? `, same as ${MONTHS[+shiftMonth(k, -1).slice(5) - 1]}` : `, ${Math.abs(ch)}% ${ch > 0 ? "more" : "less"} than ${MONTHS[+shiftMonth(k, -1).slice(5) - 1]}`;
    }
    notes.push(line + ".");
  }
  const fx = list.filter((t) => t.type === "out" && t.cur && t.cur !== "IQD").reduce((s, t) => s + t.amount, 0);
  if (fx) notes.push(`Dollar and euro purchases cost you ${fmt(fx)} IQD at the rate you used.`);
  const instLeft = S.inst.map((it) => ({ it, rem: it.months - instDone(it) })).filter((x) => x.rem > 0);
  if (instLeft.length === 1) notes.push(`${instLeft[0].rem === 1 ? "One installment is" : instLeft[0].rem + " installments are"} left on the ${esc(instLeft[0].it.name)}.`);
  else if (instLeft.length > 1) notes.push(`${instLeft.length} installment plans are still running.`);
  const summary = notes.length ? notes.join(" ").replace(/^./, (c) => c.toUpperCase()) : "Record what you spend and receive, and a short summary of the month shows up here.";

  const isNow = k === monthKey(new Date());
  mount(`
  <div class="between">
    <span class="pill monthnav" style="font-size:13px;font-weight:700"><button onclick="moveMonth(-1)" aria-label="Previous month">‹</button>${monthLabel(k)}<button onclick="moveMonth(1)" aria-label="Next month" ${isNow ? "disabled style=\"opacity:.3\"" : ""}>›</button></span>
    <button class="link no-print" style="font-size:13px;font-weight:700;color:#111311" onclick="window.print()">Share PDF</button>
  </div>
  <h1 class="h1" style="font-size:28px">${headline}</h1>
  <div class="grid2" style="gap:10px">
    <div class="tile" style="background:#FFFFFF"><span class="s muted">Started with</span><span class="v num">${fmt(startWith)}</span></div>
    <div class="tile" style="background:#111311;color:#F3F2EC"><span class="s" style="color:#B9BBB4">Ended with</span><span class="v num">${fmt(endWith)}</span></div>
    <div class="tile" style="background:#C9F06B"><span class="s">Came in</span><span class="v num">+${fmt(inSum)}</span></div>
    <div class="tile" style="background:#FFC58F"><span class="s">Went out</span><span class="v num">−${fmt(outSum)}</span></div>
  </div>
  <div class="card" style="border-radius:24px;padding:16px;gap:12px">
    <span style="font-size:14px" class="b8">Where it went</span>
    ${cats.length ? `<div class="catbar">${cats.map((c, i) => `<div style="flex:${c[1]};background:${catColor(c[0], i)}"></div>`).join("")}</div>
    ${cats.map((c, i) => `<div class="catrow"><div class="dot" style="background:${catColor(c[0], i)}"></div><span style="flex:1">${esc(c[0])}</span><span class="b7 num">${fmt(c[1])}</span><span class="s muted" style="width:36px;text-align:right">${Math.round((c[1] / outSum) * 100)}%</span></div>`).join("")}`
      : `<span class="m muted">No spending recorded.</span>`}
  </div>
  <div style="background:#D9CCFF;border-radius:22px;padding:14px;font-size:13px;line-height:1.5"><b>In short:</b> ${summary}</div>
  ${nav("report")}`, true);
}
function moveMonth(n) {
  const k = shiftMonth(ui.month, n);
  if (k > monthKey(new Date())) return;
  ui.month = k; Report();
}

/* ---------- Rate ---------- */
function Rate() {
  const eur = Math.round(S.rate.usd * S.rate.eurusd * 100);
  const at = S.rate.at ? new Date(S.rate.at) : null;
  mount(`
  <button class="link" style="align-self:flex-start" onclick="history.length > 1 ? history.back() : go('home')">‹ Back</button>
  <h1 class="h1">Today's market rate</h1>
  <div style="background:#C9F06B;border-radius:28px;padding:20px;display:flex;flex-direction:column;gap:6px">
    <span class="s b7">US DOLLAR · BAGHDAD MARKET</span>
    <span class="num" style="font-size:44px;font-weight:800;letter-spacing:-1.5px">${fmt(S.rate.usd * 100)}</span>
    <span class="m">IQD for $100 · ${at ? "set by you " + at.getDate() + " " + MONTHS[at.getMonth()].slice(0, 3) + ", " + at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "default value, set yours below"}</span>
  </div>
  <div class="card" style="padding:16px;flex-direction:row;justify-content:space-between;align-items:center">
    <div class="col" style="gap:2px"><span class="s muted">Euro (worked out)</span><span class="num" style="font-size:20px;font-weight:800">${fmt(eur)} <span class="s b6 muted">for €100</span></span></div>
    <span class="s muted" style="text-align:right">EUR/USD ${S.rate.eurusd}</span>
  </div>
  <span class="s muted" style="line-height:1.5">New dollar and euro entries are converted with this rate. Entries you already saved keep the rate they were saved with.</span>
  <div style="flex:1"></div>
  <button class="btn" onclick="openRate()">Set my own rate</button>
  ${nav("")}`, true);
}
function openRate() {
  sheet(`
    <div class="between"><span style="font-size:18px" class="b8">Market rate</span><button class="link" onclick="closeSheet()">Cancel</button></div>
    <div class="field"><label for="r-usd">IQD for $100</label><input id="r-usd" class="input num" inputmode="numeric" value="${S.rate.usd * 100}"></div>
    <div class="field"><label for="r-eur">EUR/USD (1 euro in dollars)</label><input id="r-eur" class="input num" inputmode="decimal" value="${S.rate.eurusd}"></div>
    <button class="btn" onclick="saveRate()">Save rate</button>`);
}
function saveRate() {
  const usd = Number(String($("#r-usd").value).replace(/[^\d.]/g, "")) / 100;
  const eu = Number(String($("#r-eur").value).replace(/[^\d.]/g, ""));
  if (!(usd > 100) || !(eu > 0.5 && eu < 2)) { toast("Check the numbers"); return; }
  S.rate = { usd: Math.round(usd * 100) / 100, eurusd: eu, at: new Date().toISOString() };
  save(); closeSheet(); render(); toast("Rate saved");
}

/* ---------- Me (settings) ---------- */
function Me() {
  mount(`
  <h1 class="h1">Me</h1>
  <div class="kv">
    <div><span class="muted">Name</span><input class="input" style="height:36px;max-width:60%;text-align:right;font-size:14px" value="${esc(S.name)}" placeholder="Your name" onchange="setName(this.value)" aria-label="Your name"></div>
    <div><span class="muted">Monthly plan (IQD)</span><input class="input num" style="height:36px;max-width:50%;text-align:right;font-size:14px" inputmode="numeric" value="${fmt(S.plan)}" onchange="setPlan(this.value)" aria-label="Monthly plan"></div>
    <div><span class="muted">Market rate</span><button class="link" style="color:#111311;font-size:14px;font-weight:700" onclick="go('rate')">$1 = ${fmt(S.rate.usd)} ›</button></div>
  </div>

  <div class="between"><span style="font-size:14px" class="b8">Accounts</span><button class="btn-s" style="height:34px;font-size:13px" onclick="openAccount()">+ Account</button></div>
  <div class="list">${S.accounts.map((a) => `<button class="tx" onclick="openAccount('${a.id}')">
      <div class="ic" style="background:${a.tint};${a.tint === "#FFFFFF" ? "border:1px solid #EEEDE6" : ""}">${esc(a.name.slice(0, 2))}</div>
      <div class="t"><span>${esc(a.name)}</span><span class="xs muted">${esc(a.kind || "Account")} · started with ${fmt(a.opening)}</span></div>
      <span class="a num">${fmt(balance(a.id))}</span></button>`).join("") || `<div class="empty">No accounts.</div>`}</div>

  <span style="font-size:14px" class="b8">Shortcuts</span>
  <div class="kv">
    <div><span>Paste a SuperQi message</span><button class="link" style="color:#111311;font-size:14px;font-weight:700" onclick="openSuperQi()">Open ›</button></div>
    <div style="display:block;line-height:1.5" class="m"><b>Back Tap quick add:</b> in Shortcuts make a shortcut with <i>Open URLs</i> → <span style="word-break:break-all">${esc(location.origin + location.pathname)}#add</span>. Then Settings → Accessibility → Touch → Back Tap → Double Tap → that shortcut.</div>
  </div>

  <span style="font-size:14px" class="b8">Your data</span>
  <div class="kv">
    <div style="display:block;line-height:1.5" class="m muted">Everything is saved only on this device, in this browser. On iPhone the Home Screen app keeps its own storage, separate from Safari. Export a backup now and then.</div>
    <div><span>Backup file</span><span class="row" style="gap:14px"><button class="link" style="color:#111311;font-size:14px;font-weight:700" onclick="exportData()">Export</button><label class="link" style="color:#111311;font-size:14px;font-weight:700;cursor:pointer">Import<input type="file" accept="application/json,.json" style="display:none" onchange="importData(this)"></label></span></div>
  </div>
  <button class="btn danger" onclick="resetAll()">Erase all data</button>
  ${nav("me")}`, true);
}
function setName(v) { S.name = v.trim().slice(0, 30); save(); toast("Saved"); }
function setPlan(v) { const n = Number(String(v).replace(/[^\d]/g, "")); if (n >= 0) { S.plan = n; save(); toast("Plan saved"); } Me(); }
function exportData() {
  const blob = new Blob([JSON.stringify(S, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "turtlewallet-backup-" + new Date().toISOString().slice(0, 10) + ".json";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function importData(input) {
  const f = input.files && input.files[0];
  if (!f) return;
  f.text().then((txt) => {
    const d = JSON.parse(txt);
    if (!d || d.v !== 1 || !Array.isArray(d.accounts) || !Array.isArray(d.tx)) throw new Error("bad");
    if (!confirm("Replace everything on this device with this backup?")) return;
    S = d; save(); render(); toast("Backup restored");
  }).catch(() => toast("That file isn't a TurtleWallet backup"));
}
function resetAll() {
  if (!confirm("Erase all accounts, transactions and installments on this device? This can't be undone.")) return;
  S = freshState(); save(); ui.card = 0; render(); toast("Erased");
}

function openAccount(id) {
  const a = id ? acc(id) : { name: "", kind: "Card", tint: "#D9CCFF", opening: 0 };
  sheet(`
    <div class="between"><span style="font-size:18px" class="b8">${id ? "Edit account" : "New account"}</span><button class="link" onclick="closeSheet()">Cancel</button></div>
    <div class="field"><label for="a-name">Name</label><input id="a-name" class="input" value="${esc(a.name)}" placeholder="e.g. SuperQi, Cash, Rafidain"></div>
    <div class="field"><label for="a-kind">Type</label><input id="a-kind" class="input" value="${esc(a.kind || "")}" placeholder="Card, Cash, Bank…"></div>
    <div class="field"><label for="a-open">Balance when you started (IQD)</label><input id="a-open" class="input num" inputmode="numeric" value="${a.opening ? fmt(a.opening) : ""}" placeholder="0"></div>
    <div class="field"><label>Colour</label><div class="swatches" id="a-tint">${TINTS.map((t) => `<button type="button" class="${t === a.tint ? "on" : ""}" style="background:${t}" data-t="${t}" onclick="pickSwatch(this)" aria-label="Colour ${t}"></button>`).join("")}</div></div>
    <button class="btn" onclick="saveAccount('${id || ""}')">Save</button>
    ${id ? `<button class="btn danger" onclick="deleteAccount('${id}')">Delete account</button>` : ""}`);
}
function pickSwatch(b) { b.parentNode.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); }
function saveAccount(id) {
  const name = $("#a-name").value.trim();
  if (!name) { toast("Give it a name"); return; }
  const data = { name: name.slice(0, 24), kind: $("#a-kind").value.trim().slice(0, 16), opening: Number($("#a-open").value.replace(/[^\d-]/g, "")) || 0, tint: ($("#a-tint .on") || {}).dataset?.t || "#D9CCFF" };
  if (id) Object.assign(acc(id), data); else S.accounts.push({ id: uid(), ...data });
  save(); closeSheet(); render();
}
function deleteAccount(id) {
  if (S.accounts.length <= 1) { toast("Keep at least one account"); return; }
  const n = S.tx.filter((t) => t.acc === id).length;
  if (!confirm(n ? `Delete this account and its ${n} transaction${n === 1 ? "" : "s"}?` : "Delete this account?")) return;
  S.accounts = S.accounts.filter((a) => a.id !== id);
  S.tx = S.tx.filter((t) => t.acc !== id);
  S.inst.forEach((it) => { if (it.acc === id) it.acc = S.accounts[0].id; });
  ui.card = 0; save(); closeSheet(); render();
}

/* ---------- installment form ---------- */
function openInst(id) {
  const it = id ? S.inst.find((x) => x.id === id) : { name: "", monthly: "", months: 12, before: 0, day: 15, acc: S.accounts[0] && S.accounts[0].id, tint: "#D9CCFF" };
  sheet(`
    <div class="between"><span style="font-size:18px" class="b8">${id ? "Edit installment" : "New installment"}</span><button class="link" onclick="closeSheet()">Cancel</button></div>
    <div class="field"><label for="i-name">What is it?</label><input id="i-name" class="input" value="${esc(it.name)}" placeholder="e.g. Air conditioner"></div>
    <div class="grid2" style="gap:10px">
      <div class="field"><label for="i-monthly">Every month (IQD)</label><input id="i-monthly" class="input num" inputmode="numeric" value="${it.monthly ? fmt(it.monthly) : ""}" placeholder="250,000"></div>
      <div class="field"><label for="i-day">Due day</label><input id="i-day" class="input num" inputmode="numeric" value="${it.day}"></div>
      <div class="field"><label for="i-months">Total months</label><input id="i-months" class="input num" inputmode="numeric" value="${it.months}"></div>
      <div class="field"><label for="i-before">Already paid before</label><input id="i-before" class="input num" inputmode="numeric" value="${it.before || 0}"></div>
    </div>
    <div class="field"><label for="i-acc">Pay from</label><select id="i-acc" class="input">${S.accounts.map((a) => `<option value="${a.id}" ${a.id === it.acc ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></div>
    <div class="field"><label>Colour</label><div class="swatches" id="i-tint">${TINTS.map((t) => `<button type="button" class="${t === it.tint ? "on" : ""}" style="background:${t}" data-t="${t}" onclick="pickSwatch(this)" aria-label="Colour ${t}"></button>`).join("")}</div></div>
    <button class="btn" onclick="saveInst('${id || ""}')">Save</button>
    ${id ? `<button class="btn danger" onclick="deleteInst('${id}')">Delete installment</button>` : ""}`);
}
function saveInst(id) {
  const num = (sel) => Number($(sel).value.replace(/[^\d]/g, "")) || 0;
  const name = $("#i-name").value.trim(), monthly = num("#i-monthly"), months = num("#i-months");
  const day = Math.min(31, Math.max(1, num("#i-day") || 1)), before = Math.min(num("#i-before"), months);
  if (!name || !monthly || !months) { toast("Fill name, amount and months"); return; }
  const data = { name: name.slice(0, 30), monthly, months: Math.min(months, 120), day, before, acc: $("#i-acc").value, tint: ($("#i-tint .on") || {}).dataset?.t || "#D9CCFF" };
  if (id) {
    const it = S.inst.find((x) => x.id === id);
    Object.assign(it, data);
    S.tx.forEach((t) => { if (t.inst === id) { t.note = it.name; } });
  } else S.inst.push({ id: uid(), start: monthKey(new Date()), paid: [], ...data });
  save(); closeSheet(); Plans();
}
function deleteInst(id) {
  if (!confirm("Delete this installment? Payments you already marked stay in your history.")) return;
  S.inst = S.inst.filter((x) => x.id !== id);
  S.tx.forEach((t) => { if (t.inst === id) { delete t.inst; delete t.instMonth; } });
  save(); closeSheet(); Plans();
}

/* ---------- sheet ---------- */
function sheet(inner, hint) {
  const root = $("#sheet-root");
  root.innerHTML = `<div class="scrim" onclick="if(event.target===this)closeSheet()">
    ${hint ? `<span class="sheet-hint">${hint}</span>` : ""}
    <div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${inner}</div></div>`;
  document.body.style.overflow = "hidden";
}
function closeSheet() { $("#sheet-root").innerHTML = ""; document.body.style.overflow = ""; }
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

/* ---------- Quick add ---------- */
let draft = null;
function openAdd(editId, preset) {
  if (!S.accounts.length) { toast("Add an account first"); go("me"); return; }
  const t = editId ? S.tx.find((x) => x.id === editId) : null;
  if (t && t.inst) { openInst(t.inst); return; }
  draft = t
    ? { id: t.id, type: t.type, cur: t.cur || "IQD", v: String(t.cur && t.cur !== "IQD" ? t.orig : t.amount), cat: t.cat, acc: t.acc, note: t.note || "", at: t.at, rate: t.rate }
    : Object.assign({ type: "out", cur: "IQD", v: "", cat: "Food", acc: S.accounts[0].id, note: "" }, preset || {});
  drawAdd();
}
function drawAdd() {
  const d = draft;
  const n = Number(d.v || "0");
  const r = d.rate && d.id ? d.rate : rateFor(d.cur);
  const cats = d.type === "out" ? OUT_CATS : IN_CATS;
  if (!cats.includes(d.cat)) d.cat = d.type === "out" && d.cat === "Installments" ? d.cat : cats[0];
  const display = fmtMoney(n, d.cur);
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", d.cur === "IQD" ? "000" : ".", "0", "⌫"];
  sheet(`
    <div class="between">
      <div class="seg" role="tablist">
        <button class="${d.type === "out" ? "on" : ""}" onclick="setDraft('type','out')">Spent</button>
        <button class="${d.type === "in" ? "on" : ""}" onclick="setDraft('type','in')">Received</button>
      </div>
      <button class="link" onclick="closeSheet()">Cancel</button>
    </div>
    <div class="col" style="align-items:center;gap:8px;padding:6px 0">
      <h1 class="amount num" aria-live="polite">${display}</h1>
      <div class="curs">${["IQD", "USD", "EUR"].map((c) => `<button class="${c === d.cur ? "on" : ""}" onclick="setDraft('cur','${c}')">${c}</button>`).join("")}</div>
      <span class="s muted">${d.cur === "IQD" ? "Iraqi dinar" : "= " + fmt(n * r) + " IQD at " + (d.id ? "the saved" : "today’s market") + " rate"}</span>
    </div>
    <div class="chips">${cats.map((c) => `<button class="${c === d.cat ? "on" : ""}" onclick="setDraft('cat','${c}')">${c}</button>`).join("")}</div>
    <div class="froms">${S.accounts.map((a) => `<button class="${a.id === d.acc ? "on" : ""}" onclick="setDraft('acc','${a.id}')"><span class="xs">${d.type === "out" ? "From" : "To"}${a.id === d.acc ? " · " + fmt(balance(a.id)) : ""}</span><span style="font-size:14px;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" class="${a.id === d.acc ? "b7" : "b6"}">${esc(a.name)}</span></button>`).join("")}</div>
    <input class="input" style="height:44px;font-size:14px" placeholder="Note (optional), e.g. Carrefour" value="${esc(d.note)}" oninput="draft.note=this.value" aria-label="Note">
    <div class="keys">${keys.map((k) => `<button onclick="press('${k}')" aria-label="${k === "⌫" ? "Delete" : k}">${k}</button>`).join("")}</div>
    <button class="btn" onclick="saveDraft()">Save · ${display}</button>
    ${d.id ? `<button class="btn danger" onclick="deleteTx('${d.id}')">Delete</button>` : `<button class="btn ghost" onclick="openSuperQi()">Paste a SuperQi message</button>`}`,
    d.id ? "" : "Tip: set Back Tap to open this screen (see Me)");
}
function setDraft(k, v) {
  draft[k] = v;
  if (k === "cur") { draft.rate = null; if (v === "IQD") draft.v = String(Math.round(Number(draft.v || 0))); }
  const note = $(".sheet input[aria-label=Note]"); if (note) draft.note = note.value;
  drawAdd();
}
function press(k) {
  let s = draft.v;
  if (k === "⌫") s = s.slice(0, -1);
  else if (k === ".") { if (!s.includes(".")) s = (s || "0") + "."; }
  else if (s.replace(".", "").length < 10) {
    if (s.includes(".") && s.split(".")[1].length >= 2) return;
    s = (s === "0" ? "" : s) + k;
  }
  draft.v = s;
  const note = $(".sheet input[aria-label=Note]"); if (note) draft.note = note.value;
  drawAdd();
}
function saveDraft() {
  const d = draft, n = Number(d.v || 0);
  if (!(n > 0)) { toast("Enter an amount"); return; }
  const r = d.rate && d.id ? d.rate : rateFor(d.cur);
  const t = {
    id: d.id || uid(), type: d.type, amount: Math.round(n * r), cat: d.cat, acc: d.acc,
    note: d.note.trim().slice(0, 40), at: d.at || new Date().toISOString(),
  };
  if (d.cur !== "IQD") { t.cur = d.cur; t.orig = n; t.rate = r; }
  if (d.id) S.tx = S.tx.map((x) => (x.id === d.id ? t : x)); else S.tx.push(t);
  save(); closeSheet(); render();
  toast(d.id ? "Updated" : (d.type === "out" ? "Spent " : "Received ") + fmt(t.amount) + " IQD");
}
function deleteTx(id) {
  if (!confirm("Delete this transaction?")) return;
  S.tx = S.tx.filter((x) => x.id !== id); save(); closeSheet(); render(); toast("Deleted");
}

/* ---------- SuperQi message ---------- */
const GUESS = [
  [/carrefour|market|hyper|super ?market|grocer|سوق|ماركت/i, "Groceries"],
  [/taxi|careem|uber|baly|fuel|petrol|بنزين|تكسي/i, "Transport"],
  [/restaurant|cafe|coffee|pizza|burger|food|talabat|مطعم|كافي/i, "Food"],
  [/netflix|spotify|apple|google|internet|earthlink|zain|asiacell|korek|bill|فاتورة|رصيد/i, "Bills"],
  [/pharm|clinic|hospital|صيدلية/i, "Health"],
];
function parseSms(txt) {
  const t = txt.replace(/\s+/g, " ").trim();
  let cur = "IQD", amt = 0;
  const m = t.match(/(USD|IQD|EUR|\$|€|دولار|دينار)\s?([\d,]+(?:\.\d{1,2})?)/i) || t.match(/([\d,]+(?:\.\d{1,2})?)\s?(USD|IQD|EUR|\$|€|دولار|دينار)/i);
  if (m) {
    const sym = /^[\d,.]+$/.test(m[1]) ? m[2] : m[1];
    const num = /^[\d,.]+$/.test(m[1]) ? m[1] : m[2];
    amt = Number(num.replace(/,/g, ""));
    cur = /usd|\$|دولار/i.test(sym) ? "USD" : /eur|€/i.test(sym) ? "EUR" : "IQD";
  }
  const mm = t.match(/\bat\s+(.+?)(?:\s+(?:with|on|using|card|by)\b|[.,;]|$)/i) || t.match(/(?:لدى|في|من)\s+([^\d,.،]+?)(?:\s+(?:بالبطاقة|بطاقة)|[.,،]|$)/);
  const merchant = mm ? mm[1].trim().slice(0, 40) : "";
  const received = /(received|credited|deposit|استلام|إيداع|ايداع|تحويل وارد)/i.test(t);
  let cat = received ? "Other" : "Other";
  if (!received) for (const [re, c] of GUESS) if (re.test(t)) { cat = c; break; }
  return { amt, cur, merchant, cat, received };
}
function titleCase(s) { return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()); }
function openSuperQi() {
  sheet(`
    <div class="between"><span style="font-size:18px" class="b8">SuperQi message</span><button class="link" onclick="closeSheet()">Cancel</button></div>
    <span class="m muted" style="line-height:1.5">Copy the SuperQi SMS or notification, then paste it here. TurtleWallet reads the amount and the shop, and asks you to confirm.</span>
    <textarea id="sq-text" class="input" placeholder="Purchase of USD 42.50 at CARREFOUR BAGHDAD with card ****…"></textarea>
    <button class="btn ghost" style="background:#FFFFFF;color:#111311;height:48px;border-radius:24px" onclick="pasteSms()">Paste from clipboard</button>
    <button class="btn" onclick="readSms()">Read message</button>`);
}
function pasteSms() {
  if (!navigator.clipboard || !navigator.clipboard.readText) { toast("Long-press the box and choose Paste"); return; }
  navigator.clipboard.readText().then((t) => { $("#sq-text").value = t; }).catch(() => toast("Long-press the box and choose Paste"));
}
function readSms() {
  const raw = $("#sq-text").value;
  const p = parseSms(raw);
  if (!(p.amt > 0)) { toast("Couldn't find an amount in that message"); return; }
  closeSheet();
  showSuperQi(raw, p);
}
let pending = null;
function showSuperQi(raw, p) {
  const sq = S.accounts.find((a) => /superqi|qi/i.test(a.name)) || S.accounts[0];
  const r = rateFor(p.cur), iqd = Math.round(p.amt * r);
  const now = balance(sq.id), after = p.received ? now + iqd : now - iqd;
  const name = p.merchant ? titleCase(p.merchant) : (p.received ? "Money in" : "SuperQi payment");
  pending = { p, iqd, r, acc: sq.id, name };
  const short = raw.replace(/\s+/g, " ").trim();
  mount(`
  <div class="between">
    <button class="link" onclick="go('home');render()">Close</button>
    <span style="height:30px;padding:0 12px;border-radius:15px;background:#D9CCFF;font-size:12px;font-weight:700;display:flex;align-items:center">From a SuperQi message</span>
  </div>
  <h1 class="h1">${p.received ? "Did you receive this?" : "Did you spend this?"}</h1>
  <div class="card" style="border-radius:20px;font-size:13px;line-height:1.5;color:#5F625C;display:block">${esc(short.length > 140 ? short.slice(0, 140) + " …" : short)}</div>
  <div style="background:#C9F06B;border-radius:28px;padding:20px;display:flex;flex-direction:column;gap:14px">
    <div class="between" style="gap:10px"><span style="font-size:18px" class="b8">${esc(name)}</span><span class="chip-dark b7">${esc(p.cat)}</span></div>
    <div class="col" style="gap:2px">
      <span class="s">${p.cur === "IQD" ? (p.received ? "You received" : "You paid") : (p.received ? "You received " : "You paid ") + fmtMoney(p.amt, p.cur) + ", which is"}</span>
      <span class="num" style="font-size:38px;font-weight:800;letter-spacing:-1.2px">${fmt(iqd)} IQD</span>
      ${p.cur === "IQD" ? "" : `<span class="s">at today's market rate, ${p.cur === "USD" ? "$" : "€"}100 = ${fmt(r * 100)}</span>`}
    </div>
  </div>
  <div class="kv">
    <div><span class="muted">${p.received ? "Add to" : "Take from"}</span><span class="b7">${esc(acc(pending.acc).name)}</span></div>
    <div><span class="muted">${esc(acc(pending.acc).name)} now</span><span class="b7 num">${fmt(now)}</span></div>
    <div><span class="muted">${esc(acc(pending.acc).name)} after</span><span class="b8 num">${fmt(after)}</span></div>
  </div>
  <div style="flex:1"></div>
  <button class="btn" onclick="confirmSuperQi()">${p.received ? "Yes, add " : "Yes, deduct "}${fmt(iqd)} IQD</button>
  <button class="btn ghost" onclick="editSuperQi()">Edit details</button>`, true);
}
function confirmSuperQi() {
  const { p, iqd, r, acc: a, name } = pending;
  const t = { id: uid(), type: p.received ? "in" : "out", amount: iqd, cat: p.cat, acc: a, note: name, at: new Date().toISOString() };
  if (p.cur !== "IQD") { t.cur = p.cur; t.orig = p.amt; t.rate = r; }
  S.tx.push(t); save(); pending = null; go("home"); render(); toast("Saved " + fmt(iqd) + " IQD");
}
function editSuperQi() {
  const { p, acc: a, name } = pending;
  go("home"); render();
  openAdd(null, { type: p.received ? "in" : "out", cur: p.cur, v: String(p.amt), cat: p.cat, acc: a, note: name });
}

/* ---------- start ---------- */
render();
if (!localStorage.getItem(KEY)) {
  save();
  setTimeout(() => {
    sheet(`
      <span style="font-size:22px" class="b8">Welcome to TurtleWallet</span>
      <span class="m muted" style="line-height:1.5">Slow and steady. Tell it what you have now, and it keeps track from here. Everything stays on this device.</span>
      <div class="field"><label for="w-name">Your name</label><input id="w-name" class="input" placeholder="Name"></div>
      <div class="grid2" style="gap:10px">${S.accounts.map((a) => `<div class="field"><label for="w-${a.id}">${esc(a.name)} now (IQD)</label><input id="w-${a.id}" class="input num" inputmode="numeric" placeholder="0"></div>`).join("")}</div>
      <div class="field"><label for="w-plan">Monthly spending plan (IQD)</label><input id="w-plan" class="input num" inputmode="numeric" value="${fmt(S.plan)}"></div>
      <button class="btn" onclick="finishWelcome()">Start</button>`);
  }, 50);
}
function finishWelcome() {
  S.name = $("#w-name").value.trim().slice(0, 30);
  S.accounts.forEach((a) => { a.opening = Number(($("#w-" + a.id).value || "").replace(/[^\d]/g, "")) || 0; });
  const plan = Number(($("#w-plan").value || "").replace(/[^\d]/g, ""));
  if (plan > 0) S.plan = plan;
  save(); closeSheet(); render();
}
