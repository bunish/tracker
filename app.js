(() => {
    "use strict";
    const CFG = window.CONFIG || {};
    const $ = s => document.querySelector(s);
    const pad = n => String(n).padStart(2, "0");
    const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const today = () => iso(new Date());
    const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
    const daysLeft = s => Math.round((parse(s) - parse(today())) / 864e5);
    const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const serialToISO = n => { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 864e5); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
    const LOC = CFG.LOCALE || (CFG.CURRENCY === "INR" ? "en-IN" : undefined);
    const money = n => (+n || 0).toLocaleString(LOC, { style: "currency", currency: CFG.CURRENCY || "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });
    const num = n => (+n || 0).toLocaleString(LOC);
    const sum = (a, f) => a.reduce((t, r) => t + (+f(r) || 0), 0);
    const fmtDate = s => s ? parse(s).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";
    const fmtLong = s => parse(s).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
    const TRASH = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg>`;
    
    /* ================= PIN LOCK ================= */
    const lockEl = $("#lock");
    let pinBuf = "", pinResolve = null, locked = false;
    const paintDots = () => document.querySelectorAll("#dots i").forEach((d, i) => d.classList.toggle("on", i < pinBuf.length));
    function askPin(title, msg = "", cancellable = false) {
      $("#lockTitle").textContent = title; $("#lockMsg").textContent = msg;
      $("#lockCancel").hidden = !cancellable;
      pinBuf = ""; paintDots();
      return new Promise(r => pinResolve = r);
    }
    function pinKey(k) {
      if (!pinResolve) return;
      if (k === "b") pinBuf = pinBuf.slice(0, -1); else if (pinBuf.length < 4) pinBuf += k;
      paintDots();
      if (pinBuf.length === 4) { const r = pinResolve, p = pinBuf; pinResolve = null; setTimeout(() => r(p), 120); }
    }
    $("#pad").addEventListener("click", e => { const k = e.target.closest("[data-k]")?.dataset.k; if (k) pinKey(k); });
    $("#lockCancel").onclick = () => { if (pinResolve) { const r = pinResolve; pinResolve = null; r(null); } };
    document.addEventListener("keydown", e => {
      if (lockEl.hidden) return;
      if (/^\d$/.test(e.key)) pinKey(e.key); else if (e.key === "Backspace") pinKey("b");
    });
    async function hashPin(pin, salt) {
      const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + pin));
      return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
    }
    async function createPin(cancellable) {
      let msg = "";
      for (;;) {
        const a = await askPin("Create a 4-digit PIN", msg, cancellable); if (a === null) return false;
        const b = await askPin("Confirm your PIN", "", cancellable); if (b === null) return false;
        if (a === b) {
          const salt = uid() + uid();
          localStorage.pinSalt = salt; localStorage.pinHash = await hashPin(a, salt);
          return true;
        }
        msg = "PINs didn't match. Try again.";
      }
    }
    async function verifyPin(cancellable) {
      let fails = 0, msg = "";
      for (;;) {
        const p = await askPin("Enter PIN", msg, cancellable); if (p === null) return false;
        if (await hashPin(p, localStorage.pinSalt) === localStorage.pinHash) return true;
        fails++; msg = "Wrong PIN";
        if (fails % 5 === 0) for (let s = 30; s > 0; s--) { $("#lockTitle").textContent = `Too many tries. Wait ${s}s`; await sleep(1000); }
      }
    }
    async function unlock() {
      if (locked) return;
      locked = true; lockEl.hidden = false; document.body.classList.add("is-locked");
      if (!window.crypto?.subtle) {
        $("#lockTitle").textContent = "PIN needs HTTPS";
        $("#lockMsg").textContent = "Open the app via https:// or localhost.";
        return;
      }
      if (!localStorage.pinHash) await createPin(false); else await verifyPin(false);
      lockEl.hidden = true; locked = false; document.body.classList.remove("is-locked");
    }
    async function changePin() {
      const was = lockEl.hidden; lockEl.hidden = false; locked = true;
      if (await verifyPin(true)) { await createPin(true); toast("PIN updated"); }
      if (was) { lockEl.hidden = true; locked = false; }
    }
    let hiddenAt = 0;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 30000 && !locked) unlock();
    });
    
    /* ================= TRACKER DEFINITIONS ================= */
    // Cash Flow = big items only (salary in; card bills, SIP, EMI, flights out). Add your own with "New category".
    const IN_CATS = ["Salary", "Bonus", "Gift", "Interest", "Other income"];
    const OUT_CATS = ["HSBC CC bill", "SBI CC bill", "Kotak CC bill", "HDFC CC bill", "EMI", "SIP", "Fund", "Flight", "Rent", "Other"];
    const SAVING_CATS = ["SIP", "Fund", "Savings", "Funds / SIP"];
    // Expenses = small day-to-day spends
    const SPEND_CATS = ["Food", "Travel", "Flight", "Groceries", "Shopping", "Bills", "Health", "Fun", "Other"];
    const BASE_EX = ["Bench press", "Dumbbell chest press", "Tricep single hand pushdown", "Bicep curls", "Lat pulldown", "Shoulder barbell press", "Leg press / Hack squat"];
    const uniq = a => [...new Set(a.filter(Boolean))];
    
    const T = {
      tasks: { sheet: "Tasks", name: "task", fields: [
        { k: "title", l: "Task", t: "text", req: 1 },
        { k: "due", l: "Due date", t: "date" },
        { k: "priority", l: "Priority", t: "select", o: ["Low", "Medium", "High"], d: "Medium" },
        { k: "status", l: "Status", t: "select", o: ["Todo", "Done"], d: "Todo" },
        { k: "notes", l: "Notes", t: "textarea" }] },
      money: { sheet: "Money", name: "transaction", fields: [
        { k: "date", l: "Date", t: "date", d: today, req: 1 },
        { k: "type", l: "Type", t: "select", o: ["Outgoing", "Incoming"], d: "Outgoing" },
        { k: "category", l: "Category", t: "select", add: "New category…",
          o: r => { const inc = r.type === "Incoming"; return uniq([...(inc ? IN_CATS : OUT_CATS), ...(cache.money || []).filter(x => (x.type === "Incoming") === inc).map(x => x.category)]); } },
        { k: "amount", l: "Amount", t: "number", req: 1 },
        { k: "note", l: "Note", t: "text" }] },
      spend: { sheet: "Daily Expenses", name: "expense", fields: [
        { k: "date", l: "Date", t: "date", d: today, req: 1 },
        { k: "category", l: "Category", t: "select", add: "New category…", d: "Food", o: () => uniq([...SPEND_CATS, ...(cache.spend || []).map(x => x.category)]) },
        { k: "amount", l: "Amount (total paid)", t: "number", req: 1 },
        { k: "split", l: "Split between (people, incl. you). Saves only your share", t: "number", virtual: 1, d: 1 },
        { k: "paid", l: "Paid with", t: "select", add: "New…", d: "UPI", o: () => uniq(["UPI", "Cash", "HSBC card", "SBI card", "Kotak card", "HDFC card", ...(cache.spend || []).map(x => x.paid)]) },
        { k: "note", l: "Note", t: "text" }] },
      gym: { sheet: "Workouts", name: "exercise", fields: [
        { k: "date", l: "Date", t: "date", d: today, req: 1 },
        { k: "exercise", l: "Exercise", t: "select", o: () => uniq([...BASE_EX, ...(cache.gym || []).map(r => r.exercise)]), add: "New exercise…", d: BASE_EX[0] },
        { k: "s1w", l: "Set 1 · weight (kg)", t: "number", row: 1 }, { k: "s1r", l: "Set 1 · reps", t: "number", row: 1 },
        { k: "s2w", l: "Set 2 · weight (kg)", t: "number", row: 2 }, { k: "s2r", l: "Set 2 · reps", t: "number", row: 2 },
        { k: "s3w", l: "Set 3 · weight (kg)", t: "number", row: 3 }, { k: "s3r", l: "Set 3 · reps", t: "number", row: 3 },
        { k: "notes", l: "Notes (e.g. extra set)", t: "text" }] },
      cal: { sheet: "Calories", name: "calorie entry", fields: [
        { k: "date", l: "Date", t: "date", d: today, req: 1 },
        { k: "calories", l: "Calories (kcal)", t: "number", req: 1 },
        { k: "note", l: "Note (e.g. dinner, extra snack)", t: "text" }] },
      chit: { sheet: "Chit", name: "installment", fields: [
        { k: "date", l: "Paid on", t: "date", d: today, req: 1 },
        { k: "chit", l: "Chit fund", t: "select", o: () => uniq(["Chit fund", ...(cache.chit || []).map(r => r.chit)]), add: "New chit…", d: "Chit fund" },
        { k: "amount", l: "Installment amount", t: "number", req: 1 },
        { k: "total", l: "Total chit value", t: "number" },
        { k: "months", l: "Total months", t: "number" },
        { k: "note", l: "Note", t: "text" }] },
      weight: { sheet: "Weight", name: "weight entry", fields: [
        { k: "date", l: "Date", t: "date", d: today, req: 1 },
        { k: "weight", l: "Weight (kg)", t: "number", req: 1 },
        { k: "note", l: "Note", t: "text" }] }
    };
    const cols = tab => ["id", ...T[tab].fields.filter(f => !f.virtual).map(f => f.k)];
    
    /* ================= STORAGE ================= */
    const demoSeed = () => ({
      tasks: [{ id: uid(), title: "Renew gym membership", due: today(), priority: "High", status: "Todo", notes: "" }],
      money: [{ id: uid(), date: today(), type: "Incoming", category: "Salary", amount: 3000, note: "" },
              { id: uid(), date: today(), type: "Outgoing", category: "Rent", amount: 900, note: "" }],
      spend: [{ id: uid(), date: today(), category: "Food", amount: 250, paid: "UPI", note: "Lunch" }],
      gym: [{ id: uid(), date: today(), exercise: "Bench press", s1w: 60, s1r: 10, s2w: 60, s2r: 8, s3w: 55, s3r: 8, notes: "" }],
      cal: [{ id: uid(), date: today(), calories: 1800, note: "Total" }],
      chit: [{ id: uid(), date: today(), chit: "Chit fund", amount: 5000, total: 100000, months: 20, note: "" }],
      weight: [{ id: uid(), date: iso(new Date(Date.now() - 14 * 864e5)), weight: 74.2, note: "" }, { id: uid(), date: iso(new Date(Date.now() - 7 * 864e5)), weight: 73.6, note: "" }, { id: uid(), date: today(), weight: 73.1, note: "" }]
    });
    const LocalStore = {
      async init() { if (!localStorage.trackerDemo2) localStorage.trackerDemo2 = JSON.stringify(demoSeed()); },
      _all() { return JSON.parse(localStorage.trackerDemo2); },
      async list(tab) { return this._all()[tab] || []; },
      async save(tab, rec) {
        const all = this._all(); const a = all[tab] || (all[tab] = []);
        const i = a.findIndex(r => r.id === rec.id); i >= 0 ? a[i] = rec : a.push(rec);
        localStorage.trackerDemo2 = JSON.stringify(all);
      },
      async remove(tab, id) { const all = this._all(); all[tab] = (all[tab] || []).filter(r => r.id !== id); localStorage.trackerDemo2 = JSON.stringify(all); },
      signOut() {}
    };
    
    const SheetsStore = {
      token: null, exp: 0, client: null, sheetIds: {},
      base: () => `https://sheets.googleapis.com/v4/spreadsheets/${CFG.SHEET_ID}`,
      async init() {
        this.client = google.accounts.oauth2.initTokenClient({ client_id: CFG.CLIENT_ID, scope: "https://www.googleapis.com/auth/spreadsheets", callback: () => {} });
        try {
          const s = JSON.parse(localStorage.gtok || "null");
          if (s && s.e > Date.now()) { this.token = s.t; this.exp = s.e; }
        } catch (e) {}
      },
      hasToken() { return !!this.token && Date.now() < this.exp; },
      signIn() {
        return new Promise((res, rej) => {
          this.client.callback = r => {
            if (r.error) return rej(new Error(r.error));
            this.token = r.access_token; this.exp = Date.now() + (r.expires_in - 60) * 1000;
            localStorage.gtok = JSON.stringify({ t: this.token, e: this.exp });
            res();
          };
          this.client.error_callback = e => rej(new Error(e.type || "popup"));
          this.client.requestAccessToken({ prompt: "" });
        });
      },
      signOut() {
        if (this.token && window.google) try { google.accounts.oauth2.revoke(this.token); } catch (e) {}
        this.token = null; localStorage.removeItem("gtok");
      },
      async api(path, opt = {}) {
        if (!this.hasToken()) throw new Error("AUTH");
        const r = await fetch(this.base() + path, { ...opt, headers: { Authorization: "Bearer " + this.token, "Content-Type": "application/json" } });
        if (r.status === 401) { this.token = null; localStorage.removeItem("gtok"); throw new Error("AUTH"); }
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error?.message || r.statusText);
        return r.json();
      },
      async ensureSheets() {
        const meta = await this.api("?fields=sheets.properties");
        const have = {}; meta.sheets.forEach(s => have[s.properties.title] = s.properties.sheetId);
        const add = Object.keys(T).filter(t => !(T[t].sheet in have));
        if (add.length) {
          const rs = await this.api(":batchUpdate", { method: "POST", body: JSON.stringify({ requests: add.map(t => ({ addSheet: { properties: { title: T[t].sheet } } })) }) });
          rs.replies.forEach((r, i) => have[T[add[i]].sheet] = r.addSheet.properties.sheetId);
          for (const t of add) await this.api(`/values/${T[t].sheet}!A1:append?valueInputOption=RAW`, { method: "POST", body: JSON.stringify({ values: [cols(t)] }) });
        }
        Object.keys(T).forEach(t => this.sheetIds[t] = have[T[t].sheet]);
        // keep header rows in sync with the app's columns (needed when columns are added later)
        await this.api("/values:batchUpdate", { method: "POST", body: JSON.stringify({ valueInputOption: "RAW", data: Object.keys(T).map(t => ({ range: `${T[t].sheet}!A1`, values: [cols(t)] })) }) });
      },
      async rows(tab) {
        const d = await this.api(`/values/${T[tab].sheet}!A:Z?valueRenderOption=UNFORMATTED_VALUE`);
        return d.values || [];
      },
      toRec(tab, row) {
        const rec = {}; const cs = cols(tab);
        cs.forEach((c, i) => {
          let v = row[i] ?? "";
          const f = T[tab].fields.find(x => x.k === c);
          if (f && f.t === "date" && typeof v === "number") v = serialToISO(v);
          rec[c] = c === "id" ? String(v) : v;
        });
        return rec;
      },
      async list(tab) {
        if (!this.sheetIds[tab]) await this.ensureSheets();
        return (await this.rows(tab)).slice(1).filter(r => r[0] !== undefined && r[0] !== "").map(r => this.toRec(tab, r));
      },
      async save(tab, rec) {
        if (!this.sheetIds[tab]) await this.ensureSheets();
        const vals = cols(tab).map(c => rec[c] ?? "");
        const rows = await this.rows(tab);
        const i = rows.findIndex((r, n) => n > 0 && String(r[0]) === rec.id);
        if (i >= 0) await this.api(`/values/${T[tab].sheet}!A${i + 1}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [vals] }) });
        else await this.api(`/values/${T[tab].sheet}!A1:append?valueInputOption=RAW`, { method: "POST", body: JSON.stringify({ values: [vals] }) });
      },
      async remove(tab, id) {
        if (!this.sheetIds[tab]) await this.ensureSheets();
        const rows = await this.rows(tab);
        const i = rows.findIndex((r, n) => n > 0 && String(r[0]) === id);
        if (i < 0) return;
        await this.api(":batchUpdate", { method: "POST", body: JSON.stringify({ requests: [{ deleteDimension: { range: { sheetId: this.sheetIds[tab], dimension: "ROWS", startIndex: i, endIndex: i + 1 } } }] }) });
      }
    };
    
    const live = !!(CFG.CLIENT_ID && CFG.SHEET_ID) && !location.search.includes("demo");
    const store = live ? SheetsStore : LocalStore;
    
    /* ================= STATE ================= */
    let view = "todo", cur = null, month = today().slice(0, 7), cache = {}, authNeeded = false, editing = null, formTab = null;
    
    function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2400); }
    async function guard(fn) {
      try { return await fn(); }
      catch (e) {
        if (e.message === "AUTH") { authNeeded = true; render(); }
        else toast("Error: " + e.message);
      }
    }
    async function fetchTabs(tabs) {
      await Promise.all(tabs.map(async t => { const d = await guard(() => store.list(t)); if (d) cache[t] = d; }));
    }
    const needed = () => view === "todo" ? ["tasks"] : view === "home" ? ["money", "spend", "gym", "cal", "chit", "weight"] : [cur];
    async function refresh() { render(); await fetchTabs(needed()); render(); }
    
    /* ================= RENDER ================= */
    const stat = (v, l, c = "") => `<div class="stat ${c}"><b>${esc(v)}</b><span>${esc(l)}</span></div>`;
    const trashBtn = `<button class="del" data-act="del" aria-label="Delete">${TRASH}</button>`;
    const groupBy = (arr, f) => { const m = {}; arr.forEach(r => (m[f(r)] ||= []).push(r)); return Object.entries(m).sort((a, b) => b[0].localeCompare(a[0])); };
    const byDateDesc = (a, b) => (b.date || "").localeCompare(a.date || "");
    
    function dueChip(r) {
      if (r.status === "Done" || !r.due) return r.due && r.status === "Done" ? "" : "";
      const d = daysLeft(r.due);
      if (d < 0) return `<span class="chip bad">${-d} day${d === -1 ? "" : "s"} overdue</span>`;
      if (d === 0) return `<span class="chip bad">Due today</span>`;
      if (d <= 7) return `<span class="chip ${d <= 2 ? "warn" : ""}">${d} day${d === 1 ? "" : "s"} left</span>`;
      return `<span class="chip">${esc(fmtDate(r.due))}</span>`;
    }
    
    function renderTodo() {
      const d = cache.tasks || [];
      const open = d.filter(r => r.status !== "Done");
      const over = open.filter(r => r.due && daysLeft(r.due) < 0).length;
      const sorted = [...d].sort((a, b) => (a.status === "Done") - (b.status === "Done") || (a.due || "9999").localeCompare(b.due || "9999"));
      return `<div class="stats">${stat(open.length, "Open")}${stat(over, "Overdue", over ? "bad" : "")}${stat(d.length - open.length, "Done")}</div>` +
        (sorted.length ? sorted.map(r => `
        <div class="item ${r.status === "Done" ? "done" : ""}" data-id="${esc(r.id)}">
          <input type="checkbox" data-act="toggle" ${r.status === "Done" ? "checked" : ""} aria-label="Done">
          <div class="body" data-act="edit"><div class="t pri-${esc(r.priority)}">${esc(r.title)}</div>${r.notes ? `<div class="s">${esc(r.notes)}</div>` : ""}</div>
          ${dueChip(r)}${trashBtn}
        </div>`).join("") : `<div class="empty">No tasks yet. Tap + to add one.</div>`);
    }
    
    function renderHome() {
      const m = cache.money || [], g = cache.gym || [], c = cache.cal || [], ch = cache.chit || [];
      const lw = [...(cache.weight || [])].sort(byDateDesc)[0];
      const mm = today().slice(0, 7);
      const mon = m.filter(r => (r.date || "").startsWith(mm));
      const net = sum(mon.filter(r => r.type === "Incoming"), r => r.amount) - sum(mon.filter(r => r.type !== "Incoming"), r => r.amount);
      const lastG = [...g].sort(byDateDesc)[0];
      const todayCal = sum(c.filter(r => r.date === today()), r => r.calories);
      const cards = [
        ["money", "💰", "Cash Flow", `This month: ${money(net)} net`],
        ["spend", "🧾", "Expenses", `Spent this month: ${money(sum((cache.spend || []).filter(r => (r.date || "").startsWith(mm)), r => r.amount))}`],
        ["gym", "🏋️", "Gym", lastG ? `Last: ${fmtDate(lastG.date)} · ${lastG.exercise}` : "No workouts yet"],
        ["cal", "🍽️", "Calories", `Today: ${num(todayCal)} kcal`],
        ["chit", "🪙", "Chit fund", `Paid so far: ${money(sum(ch, r => r.amount))}`],
        ["weight", "⚖️", "Weight", lw ? `Latest: ${lw.weight} kg` : "No entries yet"]
      ];
      return `<div class="cards">${cards.map(x => `<button class="card" data-act="open" data-t="${x[0]}"><span class="ic">${x[1]}</span><span class="nm">${x[2]}</span><span class="pv">${esc(x[3])}</span></button>`).join("")}</div>
      <p class="muted" style="text-align:center;margin-top:22px">Pick a tracker to open it.</p>`;
    }
    
    function renderMoney() {
      const all = cache.money || [];
      const [y, mo] = month.split("-").map(Number);
      const label = new Date(y, mo - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
      const mon = all.filter(r => (r.date || "").startsWith(month)).sort(byDateDesc);
      const inc = sum(mon.filter(r => r.type === "Incoming"), r => r.amount);
      const outs = mon.filter(r => r.type !== "Incoming");
      const out = sum(outs, r => r.amount);
      const saved = sum(outs.filter(r => SAVING_CATS.includes(r.category)), r => r.amount);
      const by = {}; outs.forEach(r => by[r.category] = (by[r.category] || 0) + (+r.amount || 0));
      const bars = Object.entries(by).sort((a, b) => b[1] - a[1]);
      const net = inc - out;
      return `<div class="monthbar"><button data-act="mprev" aria-label="Previous month">‹</button><b>${esc(label)}</b><button data-act="mnext" aria-label="Next month">›</button></div>
      <div class="stats">${stat(money(inc), "Incoming", "good")}${stat(money(out), "Outgoing", "bad")}${stat(money(net), "Net", net < 0 ? "bad" : "good")}</div>
      ${saved ? `<p class="muted" style="margin:-4px 2px 12px">Saved/invested: <b>${money(saved)}</b>${inc ? ` (${Math.round(saved / inc * 100)}% of income)` : ""}</p>` : ""}
      ${bars.length ? `<div class="box">${bars.map(([k, v]) => `<div class="bar"><div class="lbl"><span>${esc(k)}</span><span>${money(v)}</span></div><div class="trk"><div class="fill" style="width:${Math.round(v / out * 100)}%"></div></div></div>`).join("")}</div>` : ""}
      ${mon.length ? mon.map(r => `<div class="item" data-id="${esc(r.id)}"><div class="body" data-act="edit"><div class="t">${esc(r.category)}</div><div class="s">${esc(fmtDate(r.date))}${r.note ? " · " + esc(r.note) : ""}</div></div><div class="r ${r.type === "Incoming" ? "in" : "out"}">${r.type === "Incoming" ? "+" : "−"}${esc(money(r.amount))}</div>${trashBtn}</div>`).join("") : `<div class="empty">No entries this month.</div>`}`;
    }
    
    // How many days of history each long list shows before "Show older days"
    const shown = { cal: 7 };
    const PAGE_DAYS = 7;
    const moreBtn = (tab, total) => total > shown[tab] ? `<button class="ghost more" data-act="more">Show older days (${total - shown[tab]} more)</button>` : "";
    const has = v => v !== "" && v != null;
    const setsOf = r => [1, 2, 3].map(i => ({ w: r["s" + i + "w"], r: r["s" + i + "r"] })).filter(s => has(s.w) || has(s.r));
    const maxW = r => Math.max(0, ...[1, 2, 3].map(i => +r["s" + i + "w"] || 0));
    const setTxt = s => `${has(s.w) ? s.w : "?"}×${has(s.r) ? s.r : "?"}`;
    
    function renderGym() {
      const all = cache.gym || [];
      const best = {}; all.forEach(r => { best[r.exercise] = Math.max(best[r.exercise] || 0, maxW(r)); });
      const [y, mo] = month.split("-").map(Number);
      const label = new Date(y, mo - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
      const mon = all.filter(r => (r.date || "").startsWith(month));
      const groups = groupBy(mon, r => r.date);
      const last = [...all].sort(byDateDesc)[0];
      return `<div class="monthbar"><button data-act="mprev" aria-label="Previous month">‹</button><b>${esc(label)}</b><button data-act="mnext" aria-label="Next month">›</button></div>
      <div class="stats">${stat(groups.length, "Days trained")}${stat(mon.length, "Exercises")}${stat(last ? fmtDate(last.date) : "-", "Last workout")}</div>` +
        (groups.length ? groups.map(([d, rs]) => `<h3 class="group"><span>${esc(fmtLong(d))}</span><span>${rs.length} exercise${rs.length > 1 ? "s" : ""}</span></h3>` +
          rs.map(r => {
            const m = maxW(r), ss = setsOf(r);
            return `<div class="item" data-id="${esc(r.id)}"><div class="body" data-act="edit"><div class="t">${esc(r.exercise)}${m && m === best[r.exercise] ? `<span class="pr">PR</span>` : ""}</div><div class="s">${esc(ss.map(setTxt).join("  ·  "))}${ss.length ? " (kg×reps)" : ""}${r.notes ? esc((ss.length ? " · " : "") + r.notes) : ""}</div></div>${trashBtn}</div>`;
          }).join("")).join("")
          : `<div class="empty">No workouts in ${esc(label)}.</div>`);
    }
    
    function renderCal() {
      const all = cache.cal || [];
      const goal = +CFG.CALORIE_GOAL || 0;
      const byDay = {}; all.forEach(r => byDay[r.date] = (byDay[r.date] || 0) + (+r.calories || 0));
      const t = byDay[today()] || 0;
      const wk = iso(new Date(Date.now() - 6 * 864e5));
      const days = Object.entries(byDay).filter(([d]) => d >= wk);
      const avg = days.length ? Math.round(sum(days, x => x[1]) / days.length) : 0;
      const groups = groupBy(all, r => r.date);
      return `<div class="stats">${stat(num(t) + (goal ? " / " + num(goal) : ""), "Today (kcal)", goal && t > goal ? "bad" : "")}${stat(num(avg), "7-day avg")}${stat(days.length, "Days logged (7d)")}</div>` +
        (groups.length ? groups.slice(0, shown.cal).map(([d, rs]) => `<h3 class="group"><span>${esc(fmtLong(d))}</span><span style="${goal && byDay[d] > goal ? "color:var(--bad)" : ""}">${num(byDay[d])} kcal</span></h3>` +
          rs.map(r => `<div class="item" data-id="${esc(r.id)}"><div class="body" data-act="edit"><div class="t">${esc(r.note || "Intake")}</div></div><div class="r">${num(r.calories)} kcal</div>${trashBtn}</div>`).join("")).join("") + moreBtn("cal", groups.length)
          : `<div class="empty">No calories logged yet. Tap + to add today's.</div>`);
    }
    
    function renderSpend() {
      const all = cache.spend || [];
      const [y, mo] = month.split("-").map(Number);
      const label = new Date(y, mo - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
      const mon = all.filter(r => (r.date || "").startsWith(month)).sort(byDateDesc);
      const total = sum(mon, r => r.amount);
      const elapsed = month === today().slice(0, 7) ? new Date().getDate() : new Date(y, mo, 0).getDate();
      const by = {}; mon.forEach(r => by[r.category] = (by[r.category] || 0) + (+r.amount || 0));
      const bars = Object.entries(by).sort((a, b) => b[1] - a[1]);
      return `<div class="monthbar"><button data-act="mprev" aria-label="Previous month">‹</button><b>${esc(label)}</b><button data-act="mnext" aria-label="Next month">›</button></div>
      <div class="stats">${stat(money(total), "Spent", "bad")}${stat(money(total / elapsed), "Per day")}${stat(mon.length, "Entries")}</div>
      ${bars.length ? `<div class="box">${bars.map(([k, v]) => `<div class="bar"><div class="lbl"><span>${esc(k)}</span><span>${money(v)}</span></div><div class="trk"><div class="fill" style="width:${Math.round(v / total * 100)}%"></div></div></div>`).join("")}</div>` : ""}
      ${mon.length ? mon.map(r => `<div class="item" data-id="${esc(r.id)}"><div class="body" data-act="edit"><div class="t">${esc(r.category)}</div><div class="s">${esc(fmtDate(r.date))}${r.paid ? " · " + esc(r.paid) : ""}${r.note ? " · " + esc(r.note) : ""}</div></div><div class="r out">${esc(money(r.amount))}</div>${trashBtn}</div>`).join("") : `<div class="empty">No expenses this month.</div>`}`;
    }
    
    function renderChit() {
      const all = [...(cache.chit || [])].sort(byDateDesc);
      const by = {};
      all.forEach(r => { // newest first, so the first non-empty total/months seen is the latest
        const b = by[r.chit] ||= { n: 0, t: 0, total: 0, months: 0 };
        b.n++; b.t += +r.amount || 0;
        if (!b.total && +r.total) b.total = +r.total;
        if (!b.months && +r.months) b.months = +r.months;
      });
      const names = Object.keys(by);
      const prog = n => {
        const b = by[n];
        const pct = b.months ? Math.min(100, Math.round(b.n / b.months * 100)) : 0;
        return `<div class="bar"><div class="lbl"><span><b>${esc(n)}</b> · ${b.n}${b.months ? " of " + b.months : ""} paid</span><span>${money(b.t)}${b.total ? " / " + money(b.total) : ""}</span></div>
          ${b.months ? `<div class="trk"><div class="fill" style="width:${pct}%"></div></div><div class="muted" style="margin-top:3px">${Math.max(0, b.months - b.n)} installments left · ${pct}% done</div>` : ""}</div>`;
      };
      return `<div class="stats">${stat(money(sum(all, r => r.amount)), "Total paid")}${stat(all.length, "Installments")}${stat(names.length, "Chits")}</div>` +
        (names.length ? `<div class="box">${names.map(prog).join("")}</div>` : "") +
        (all.length ? all.map(r => `<div class="item" data-id="${esc(r.id)}"><div class="body" data-act="edit"><div class="t">${esc(r.chit)}</div><div class="s">${esc(fmtDate(r.date))}${r.note ? " · " + esc(r.note) : ""}</div></div><div class="r">${esc(money(r.amount))}</div>${trashBtn}</div>`).join("") : `<div class="empty">No installments yet. Tap + to log one.</div>`);
    }
    
    function spark(pts) {
      if (pts.length < 2) return "";
      const W = 300, H = 90, p = 10, vs = pts.map(x => x.weight);
      const mn = Math.min(...vs), mx = Math.max(...vs), rg = (mx - mn) || 1;
      const xy = pts.map((x, i) => [(p + i * (W - 2 * p) / (pts.length - 1)).toFixed(1), (H - p - (x.weight - mn) / rg * (H - 2 * p)).toFixed(1)]);
      return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Weight trend"><polyline fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" points="${xy.map(a => a.join(",")).join(" ")}"/>${xy.map(a => `<circle cx="${a[0]}" cy="${a[1]}" r="3.5" fill="var(--accent)"/>`).join("")}</svg>
      <div class="lbl" style="display:flex;justify-content:space-between;font-size:12px;color:var(--mute)"><span>${esc(fmtDate(pts[0].date))} · ${pts[0].weight} kg</span><span>${esc(fmtDate(pts[pts.length - 1].date))} · ${pts[pts.length - 1].weight} kg</span></div>`;
    }
    function renderWeight() {
      const asc = [...(cache.weight || [])].sort((a, b) => (a.date || "").localeCompare(b.date || ""));
      const last = asc[asc.length - 1], prev = asc[asc.length - 2];
      const delta = {}; asc.forEach((r, i) => { if (i) delta[r.id] = +(r.weight - asc[i - 1].weight).toFixed(1); });
      const cut = iso(new Date(Date.now() - 30 * 864e5));
      const base = asc.filter(r => r.date <= cut).pop() || asc[0];
      const sg = d => d == null ? "-" : (d > 0 ? "+" : "") + d + " kg";
      const d30 = last && base && base !== last ? +(last.weight - base.weight).toFixed(1) : null;
      return `<div class="stats">${stat(last ? last.weight + " kg" : "-", "Current")}${stat(sg(prev ? delta[last.id] : null), "Since last")}${stat(sg(d30), "Last 30 days")}</div>` +
        (asc.length > 1 ? `<div class="box">${spark(asc.slice(-20))}</div>` : "") +
        (asc.length ? [...asc].reverse().map(r => `<div class="item" data-id="${esc(r.id)}"><div class="body" data-act="edit"><div class="t">${esc(r.weight)} kg</div><div class="s">${esc(fmtLong(r.date))}${r.note ? " · " + esc(r.note) : ""}</div></div>${delta[r.id] != null ? `<span class="chip">${sg(delta[r.id])}</span>` : ""}${trashBtn}</div>`).join("") : `<div class="empty">No weight logged yet. Tap + to add one.</div>`);
    }
    
    const TITLES = { todo: "To-do", home: "Trackers", money: "Cash Flow", spend: "Expenses", gym: "Gym", cal: "Calories", chit: "Chit fund", weight: "Weight" };
    const RENDERERS = { money: renderMoney, spend: renderSpend, gym: renderGym, cal: renderCal, chit: renderChit, weight: renderWeight };
    
    function render() {
      const key = view === "tracker" ? cur : view;
      $("#title").textContent = TITLES[key];
      $("#backBtn").hidden = view !== "tracker";
      $("#fab").hidden = !(view === "todo" || view === "tracker") || authNeeded;
      document.querySelectorAll("nav button").forEach(b => b.classList.toggle("active", b.dataset.view === (view === "tracker" ? "home" : view)));
      if (authNeeded) {
        $("#screen").innerHTML = `<div class="auth"><h2>Sign in to load your data</h2><p>Use your personal Google account that owns the tracker sheet.</p><button class="primary" data-act="signin">Sign in with Google</button></div>`;
        return;
      }
      $("#screen").innerHTML = view === "todo" ? renderTodo() : view === "home" ? renderHome() : RENDERERS[cur]();
    }
    
    /* ================= FORM ================= */
    const defaultsFor = tab => { const v = {}; T[tab].fields.forEach(f => v[f.k] = typeof f.d === "function" ? f.d() : (f.d ?? "")); return v; };
    function optsFor(f, vals) {
      const o = [...(typeof f.o === "function" ? f.o(vals) : f.o)];
      if (vals[f.k] && !o.includes(vals[f.k])) o.push(vals[f.k]);
      return o;
    }
    function selectOptions(f, vals) {
      return optsFor(f, vals).map(x => `<option value="${esc(x)}" ${x === vals[f.k] ? "selected" : ""}>${esc(x)}</option>`).join("") + (f.add ? `<option value="__new__">➕ ${esc(f.add)}</option>` : "");
    }
    function fieldHtml(f, vals) {
      const v = vals[f.k] ?? "";
      let inp;
      if (f.t === "select") inp = `<select name="${f.k}">${selectOptions(f, vals)}</select>`;
      else if (f.t === "textarea") inp = `<textarea name="${f.k}" rows="2">${esc(v)}</textarea>`;
      else inp = `<input name="${f.k}" type="${f.t}" ${f.t === "number" ? 'step="any" inputmode="decimal"' : ""} value="${esc(v)}" ${f.req ? "required" : ""}>`;
      return `<label>${f.l}</label>${inp}`;
    }
    // Fields sharing the same `row` number are shown side by side (e.g. weight + reps of one set)
    function fieldsHtml(fields, vals) {
      let out = "", i = 0;
      while (i < fields.length) {
        const f = fields[i];
        if (f.row) {
          const grp = [];
          while (i < fields.length && fields[i].row === f.row) grp.push(fields[i++]);
          out += `<div class="row2">${grp.map(g => `<div>${fieldHtml(g, vals)}</div>`).join("")}</div>`;
        } else { out += fieldHtml(f, vals); i++; }
      }
      return out;
    }
    function openForm(tab, rec) {
      formTab = tab; editing = rec || null;
      const vals = rec ? { ...defaultsFor(tab), ...rec } : defaultsFor(tab);
      if (tab === "money" && !rec) vals.category = OUT_CATS[0];
      $("#dlgTitle").textContent = (rec ? "Edit " : "New ") + T[tab].name;
      $("#fields").innerHTML = fieldsHtml(T[tab].fields.filter(f => !(f.virtual && rec)), vals);
      $("#delBtn").style.visibility = rec ? "visible" : "hidden";
      $("#dlg").showModal();
      if (!rec) prefillFromLast();
    }
    // Pre-fill repeat values from the latest entry of the same exercise / chit
    function prefillFromLast() {
      const form = $("#form");
      const map = { gym: ["exercise", ["s1w", "s1r", "s2w", "s2r", "s3w", "s3r"]], chit: ["chit", ["amount", "total", "months"]] }[formTab];
      if (!map) return;
      const key = form.elements[map[0]].value;
      const last = (cache[formTab] || []).filter(r => r[map[0]] === key).sort(byDateDesc)[0];
      map[1].forEach(k => form.elements[k].value = last ? (last[k] ?? "") : "");
    }
    $("#fields").addEventListener("click", e => { if (e.target.type === "date") try { e.target.showPicker(); } catch (x) {} });
    $("#fields").addEventListener("change", e => {
      const el = e.target; const form = $("#form");
      if (el.value === "__new__") {
        const name = (prompt("Name:") || "").trim();
        if (name) { const o = document.createElement("option"); o.value = o.textContent = name; el.insertBefore(o, el.querySelector('[value="__new__"]')); el.value = name; }
        else el.selectedIndex = 0;
      }
      if (formTab === "money" && el.name === "type") {
        const f = T.money.fields.find(x => x.k === "category");
        form.elements.category.innerHTML = selectOptions(f, { type: el.value, category: "" });
      }
      if (!editing && ((formTab === "gym" && el.name === "exercise") || (formTab === "chit" && el.name === "chit"))) prefillFromLast();
    });
    $("#form").addEventListener("submit", async e => {
      e.preventDefault();
      const rec = { id: editing ? editing.id : uid() };
      const fd = new FormData($("#form"));
      T[formTab].fields.forEach(f => {
        if (f.virtual) return;
        const v = fd.get(f.k) ?? "";
        rec[f.k] = f.t === "number" && v !== "" ? Number(v) : v;
      });
      const split = Number(fd.get("split")) || 1;
      if (formTab === "spend" && split > 1 && !editing) { // save only my share, keep the total in the note
        const total = rec.amount;
        rec.amount = Math.round(total / split * 100) / 100;
        rec.note = (rec.note ? rec.note + " " : "") + `(${money(total)} ÷ ${split})`;
      }
      const tab = formTab;
      $("#dlg").close();
      const ok = await guard(async () => { await store.save(tab, rec); return true; });
      if (ok) { toast("Saved"); await fetchTabs([tab]); render(); }
    });
    $("#cancelBtn").onclick = () => $("#dlg").close();
    async function del(tab, id) {
      if (!confirm("Delete this entry? This can't be undone.")) return;
      const ok = await guard(async () => { await store.remove(tab, id); return true; });
      if (ok) { toast("Deleted"); await fetchTabs([tab]); render(); }
    }
    $("#delBtn").onclick = () => { const tab = formTab, id = editing.id; $("#dlg").close(); del(tab, id); };
    
    /* ================= EVENTS ================= */
    const curTab = () => view === "todo" ? "tasks" : cur;
    $("#fab").onclick = () => openForm(curTab());
    $("#backBtn").onclick = () => { view = "home"; cur = null; refresh(); };
    document.querySelectorAll("nav button").forEach(b => b.onclick = () => { view = b.dataset.view; cur = null; refresh(); });
    
    $("#screen").addEventListener("click", async e => {
      const el = e.target.closest("[data-act]"); if (!el) return;
      const act = el.dataset.act, id = el.closest("[data-id]")?.dataset.id, tab = curTab();
      if (act === "open") { view = "tracker"; cur = el.dataset.t; month = today().slice(0, 7); window.scrollTo(0, 0); refresh(); }
      else if (act === "edit") openForm(tab, (cache[tab] || []).find(r => r.id === id));
      else if (act === "del") del(tab, id);
      else if (act === "toggle") {
        const rec = cache.tasks.find(r => r.id === id); if (!rec) return;
        rec.status = el.checked ? "Done" : "Todo"; render();
        await guard(() => store.save("tasks", rec)); await fetchTabs(["tasks"]); render();
      }
      else if (act === "more") { shown[cur] += PAGE_DAYS; render(); }
      else if (act === "mprev" || act === "mnext") {
        const [y, m] = month.split("-").map(Number); const d = new Date(y, m - 1 + (act === "mnext" ? 1 : -1), 1);
        month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; render();
      }
      else if (act === "signin") signInFlow();
    });
    
    async function signInFlow() {
      try { await store.signIn(); authNeeded = false; refresh(); }
      catch (e) { toast("Sign-in failed: " + e.message); }
    }
    
    /* menu */
    $("#menuBtn").onclick = () => { $("#modeInfo").textContent = live ? "Connected to your Google Sheet." : "Demo mode: data stays in this browser."; $("#menu").showModal(); };
    $("#mClose").onclick = () => $("#menu").close();
    $("#mRefresh").onclick = () => { $("#menu").close(); refresh(); };
    $("#mLock").onclick = () => { $("#menu").close(); unlock(); };
    $("#mPin").onclick = () => { $("#menu").close(); changePin(); };
    $("#mSignout").onclick = () => { $("#menu").close(); store.signOut(); cache = {}; authNeeded = live; render(); toast("Signed out"); };
    
    /* ================= START ================= */
    (async function start() {
      await unlock();
      if (live) {
        for (let i = 0; i < 60 && !window.google?.accounts; i++) await sleep(100);
        if (!window.google?.accounts) { toast("Could not load Google sign-in"); authNeeded = true; render(); return; }
        await store.init();
        if (!store.hasToken()) {
          authNeeded = true; render();
          try { await store.signIn(); authNeeded = false; } catch (e) { return; }
        }
      } else await store.init();
      refresh();
      if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
    })();
    })();
    