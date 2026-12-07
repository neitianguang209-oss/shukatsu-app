// 就活アプリの追加機能: ES・会社ごとの記録・これからの予定
// index.html の本体スクリプトのあとに読み込む(entries / sb / escapeHtml / openModal などを使う)。
// データは Supabase の shukatsu_es_answers / shukatsu_log / shukatsu_queue / shukatsu_episodes。
// どれも anon からは閉じていて、合言葉つきの関数 shukatsu_api だけが入口(合言葉は じぶんノート と共通)。

const PLUS_KEY_STORE = "shukatsu:key";
const PLUS_CACHE = "shukatsu:plusCache";
const PLUS_ES_STATUSES = ["下書き", "書いてもらい中", "入力済み(未提出)", "提出済", "完成版", "素材(設問ごと未分割)"];
const PLUS_LOG_KINDS = ["締切", "予定", "面接メモ", "連絡", "提出控え", "メモ"];
const PLUS_LOG_ICON = { "締切": "⏰", "予定": "📅", "連絡": "✉️", "提出控え": "📨", "メモ": "🗒", "面接メモ": "🎤" };

let plus = { es: [], log: [], queue: [], episodes: [], notes: [], block: [] };
let plusReady = false, plusLoading = false, plusError = "";
let plusEsFilter = "", plusEsView = "es";   // builder | es | company | material
let plusPw = {};          // カードID → パスワード。画面の中だけに持ち、端末には保存しない
let plusPwReady = false;
let plusOpenRow = "";     // 締切の一覧で開いている行
let plusEditingEs = null;

// 直前に入れた合言葉がちがっていたら true（欄の下に理由を出す）
let plusKeyWrong = false;
const plusStore = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
(function plusTakeKeyFromHash() {
  const m = location.hash.match(/k=([^&]+)/);
  if (m) {
    plusStore.set(PLUS_KEY_STORE, decodeURIComponent(m[1]));
    history.replaceState(null, "", location.pathname + location.search);
  }
})();
// 同じ github.io のじぶんノートで合言葉を入れていれば、それも使う
function plusKey() { return plusStore.get(PLUS_KEY_STORE) || plusStore.get("jibun-note:key") || ""; }

async function plusApi(action, args) {
  const key = plusKey();
  if (!key) throw new Error("no key");
  const { data, error } = await sb.rpc("shukatsu_api", { p_key: key, p_action: action, p_args: args || {} });
  if (error) throw new Error(/bad key/.test(error.message || "") ? "bad key" : (error.message || "error"));
  return data;
}

(function plusLoadCache() {
  try {
    const c = JSON.parse(plusStore.get(PLUS_CACHE) || "null");
    if (c && Array.isArray(c.es)) { plus = c; plusReady = true; }
  } catch {}
})();

async function plusLoad(quiet) {
  if (!sb || plusLoading) return;
  if (!plusKey()) { plusError = "nokey"; plusRerender(); return; }
  plusLoading = true;
  try {
    const d = await plusApi("load");
    plus = { es: d.es || [], log: d.log || [], queue: d.queue || [], episodes: d.episodes || [], notes: d.notes || [],
             profile: d.profile || null, insights: d.insights || [], block: d.block || [] };
    plusReady = true; plusError = ""; plusKeyWrong = false;
    try {
      const list = await plusApi("pw_list");
      plusPw = Object.fromEntries((list || []).map(x => [x.entry_id, x.password]));
      plusPwReady = true;
      plusPwMigrate();
    } catch (e) { console.warn("pw load", e); }
    // 0件のときは控えを上書きしない
    if (plus.es.length || plus.log.length) plusStore.set(PLUS_CACHE, JSON.stringify(plus));
  } catch (e) {
    plusError = e.message === "bad key" || e.message === "no key" ? "nokey" : "offline";
    if (e.message === "bad key") plusKeyWrong = true;
    if (!quiet) console.warn("plus load", e);
  } finally {
    plusLoading = false;
    plusRerender();
  }
}

function plusRerender() {
  try { renderAll(); } catch {}
  try { plusRenderNoteLists(); } catch {}
  if (document.getElementById("modal").classList.contains("open") && editingId) plusRenderModalSection(editingId);
}

// ---------- 会社との対応 ----------
function plusNorm(name) { return normalizeCompanyName(String(name || "").replace(/[【】]/g, "")).replace(/\s/g, ""); }
function plusMatch(item, e) {
  if (item.entry_id) return item.entry_id === e.id;
  const a = plusNorm(item.company), b = plusNorm(e.company);
  return !!a && !!b && (a === b || (a.length >= 3 && b.length >= 3 && (a.includes(b) || b.includes(a))));
}
function plusFor(e) {
  return {
    es: plus.es.filter(x => plusMatch(x, e)),
    log: plus.log.filter(x => plusMatch(x, e)),
    queue: plus.queue.filter(x => plusMatch(x, e) && !["完了", "取り消し"].includes(x.status)),
  };
}
function plusEntryForCompany(company) {
  const n = plusNorm(company);
  if (!n) return null;
  return entries.find(e => plusNorm(e.company) === n) || entries.find(e => plusMatch({ company }, e)) || null;
}

// ---------- 日付 ----------
function plusJst(iso) {
  // timestamptz -> { date: "YYYY-MM-DD", time: "HH:MM" | "" } (日本時間)。00:00 は日付のみ扱い
  if (!iso) return null;
  const d = new Date(new Date(iso).getTime() + 9 * 3600000);
  const date = d.toISOString().slice(0, 10), time = d.toISOString().slice(11, 16);
  return { date, time: time === "00:00" ? "" : time };
}
function plusToIso(date, time) {
  if (!date) return "";
  return `${date}T${time || "00:00"}:00+09:00`;
}
function plusDueText(iso) {
  const j = plusJst(iso);
  if (!j) return "";
  const [y, m, d] = j.date.split("-").map(Number);
  const wd = "日月火水木金土"[new Date(y, m - 1, d).getDay()];
  return `${m}/${d}(${wd})${j.time ? " " + j.time : ""}`;
}
function plusChip(iso) {
  const j = plusJst(iso);
  return j ? deadlineChip(j.date, j.time) : null;
}
function plusOpenLogs(list) {
  return list.filter(l => !l.done && l.due_at && (l.kind === "締切" || l.kind === "予定"))
    .sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
}
// 締切が近い順の並べ替えで使う(index.html の effectiveDeadline から呼ぶ)
function plusNextDueMs(e) {
  if (!plusReady) return null;
  const now = Date.now() - 86400000;
  const l = plusOpenLogs(plus.log.filter(x => plusMatch(x, e))).find(x => new Date(x.due_at).getTime() >= now);
  return l ? new Date(plusJst(l.due_at).date).getTime() : null;
}

function plusCount(text) { return Array.from(String(text || "").replace(/\r\n/g, "\n")).length; }
function plusCountHtml(text, limit) {
  const n = plusCount(text);
  if (!limit) return `<span class="plus-count">${n}字</span>`;
  const cls = n > limit ? "over" : (n >= limit * 0.9 ? "ok" : "short");
  return `<span class="plus-count ${cls}">${n}/${limit}字</span>`;
}

// ---------- ESに対応する応募カード・締切・結果 ----------
function plusEsEntry(a) {
  if (a.entry_id) { const e = entries.find(x => x.id === a.entry_id); if (e) return e; }
  const n = plusNorm(a.company);
  let list = entries.filter(e => plusNorm(e.company) === n);
  if (list.length > 1 && a.program) list = list.filter(e => e.program === a.program);
  return list.length === 1 ? list[0] : null;      // 併願で決められないときは出さない
}
const PLUS_ES_DUE_TITLE = /ES|エントリーシート|エントリー|応募|書類|志望|シート/i;
// ES側に締切が無ければ、記録の締切(なければカードのES締切)を出す。入力はいらない
function plusEsDeadline(a) {
  if (a.deadline) return { iso: a.deadline, from: "" };
  if (a.status === "完成版" || plusIsMaterial(a)) return null;
  const e = plusEsEntry(a);
  if (!e) return null;
  const list = plus.log.filter(l => l.kind === "締切" && l.due_at && PLUS_ES_DUE_TITLE.test(l.title || "")
      && (l.entry_id ? l.entry_id === e.id : plusNorm(l.company) === plusNorm(e.company)))
    .map(l => ({ iso: l.due_at, from: "記録", open: !l.done }));
  if (/^\d{4}-\d{2}-\d{2}$/.test(e.deadline || "")) list.push({ iso: plusToIso(e.deadline, e.deadlineTime), from: "カード", open: !dueDone(e, "es", e.deadline) });
  if (!list.length) return null;
  list.sort((x, y) => new Date(x.iso) - new Date(y.iso));
  return list.find(x => x.open && new Date(x.iso).getTime() >= Date.now() - 86400000) || list[list.length - 1];
}
// 結果が入っていなければ、選考カードのフェーズから通過・落選を出す
function plusEsResult(a) {
  if (a.result && a.result !== "不明") return { text: a.result === "通過" ? "✓ 通過" : "× " + a.result, cls: a.result === "通過" ? "ok" : "ng" };
  if (!["提出済", "入力済み(未提出)"].includes(a.status) && !plusIsMaterial(a)) return null;
  const e = plusEsEntry(a);
  if (!e) return null;
  if (["IS落ち", "不合格"].includes(e.phase)) return { text: `× 落選(${e.phase})`, cls: "ng" };
  if (e.phase === "辞退") return { text: "− 辞退", cls: "" };
  const main = /本選考|早期選考/.test(`${a.program || ""} ${e.program || ""}`);
  if (["一次", "二次", "最終", "内定"].includes(e.phase) || (e.phase === "インターン通過" && !main)) return { text: `✓ 通過(今は${phaseByKey[e.phase].label})`, cls: "ok" };
  return a.status === "提出済" ? { text: "… 結果待ち", cls: "wait" } : null;
}
function plusIsMaterial(a) { return String(a.status || "").startsWith("素材"); }
function plusNoQuestion(a) { return !String(a.question || "").trim() && !a.no_question_ok; }

// ---------- カードに出す1行 ----------
function plusCardHtml(e) {
  if (!plusReady) return "";
  const f = plusFor(e);
  const next = plusOpenLogs(f.log)[0];
  const parts = [];
  if (next) {
    const chip = plusChip(next.due_at);
    parts.push(`<span class="plus-next">${PLUS_LOG_ICON[next.kind]} ${escapeHtml(plusDueText(next.due_at))} ${escapeHtml(next.title)}${chip ? ` <span class="days-left ${chip.cls}">${escapeHtml(chip.text)}</span>` : ""}</span>`);
  }
  const badges = [];
  if (f.es.length) {
    const sent = f.es.filter(x => x.status === "提出済").length;
    badges.push(`<span class="plus-badge">✍️ ES ${f.es.length}${sent ? `(提出${sent})` : ""}</span>`);
  }
  if (f.log.length) badges.push(`<span class="plus-badge">🗒 記録 ${f.log.length}</span>`);
  if (f.queue.length) badges.push(`<span class="plus-badge wait">⏳ Claude待ち</span>`);
  if (!parts.length && !badges.length) return "";
  return `<div class="plus-card-row" data-plus-open="${e.id}">${parts.join("")}${badges.join("")}</div>`;
}

// ---------- これから(選考管理タブの上) ----------
function plusShowBuilderView() {
  const b = document.getElementById("ebView");
  if (b) b.style.display = currentTab === "es" && plusEsView === "builder" && plusReady ? "" : "none";
}

// 会社カードに入っている締切(ES提出・Webテスト・その他)を、記録の締切と同じ形にする
const PLUS_CARD_DUE_KEYS = [["es", "deadline", "deadlineTime"], ["web", "webDeadline", "webDeadlineTime"], ["other", "otherDeadline", "otherDeadlineTime"]];
function plusCardDues() {
  const out = [];
  for (const e of entries) {
    if (phaseByKey[e.phase] && phaseByKey[e.phase].done) continue;
    for (const [k, dk, tk] of PLUS_CARD_DUE_KEYS) {
      const d = e[dk];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) continue;
      const title = k === "es" ? "ES提出" : k === "web" ? `Webテスト${e.webMethod ? `(${e.webMethod})` : ""}` : (e.otherLabel || "締切");
      out.push({ card: true, key: `${e.id}|${k}|${d}`, e, k, d, kind: "締切", company: e.company + (e.program ? ` ${e.program}` : ""),
                 title, due_at: plusToIso(d, e[tk]), done: dueDone(e, k, d) });
    }
  }
  return out;
}
// 締切漏れの見張り:過ぎたのに済みになっていない / 選考中なのに次の予定がない
function plusCheckItems() {
  const now = Date.now(), from = now - 14 * 86400000;
  const overdue = [];
  plus.log.forEach(l => {
    if (l.done || l.kind !== "締切" || !l.due_at) return;
    const t = new Date(l.due_at).getTime();
    if (t < now && t > from) overdue.push(l);
  });
  plusCardDues().forEach(c => {
    if (c.done || !["エントリー", "ES"].includes(c.e.phase)) return;
    const end = new Date(plusToIso(c.d, "23:59")).getTime();
    if (end < now && end > from) overdue.push(c);
  });
  overdue.sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
  const noNext = entries.filter(e => ["ES", "一次", "二次", "最終"].includes(e.phase) && e.nextOk !== e.phase && effectiveDeadline(e) === null);
  return { overdue, noNext };
}
function plusDueRowHtml(x, extra) {
  const chip = plusChip(x.due_at);
  if (chip && x.kind === "予定") chip.text = chip.text.replace("受付終了", "終了").replace("締切終了", "終了");
  const e = x.card ? x.e : entries.find(y => plusMatch(x, y));
  const rowKey = x.card ? x.key : String(x.id);
  const btn = x.card ? `<button class="plus-check" data-card-done="${escapeHtml(x.key)}" title="済みにする">✓</button>`
                     : `<button class="plus-check" data-plus-done="${x.id}" title="済みにする">✓</button>`;
  return `<div class="plus-up-row">
    ${btn}
    <div class="plus-up-main" data-plus-peek="${escapeHtml(rowKey)}">
      <div><b>${escapeHtml(plusDueText(x.due_at))}</b> ${chip ? `<span class="days-left ${chip.cls}">${escapeHtml(chip.text)}</span>` : ""}${extra || ""}</div>
      <div class="plus-up-title">${PLUS_LOG_ICON[x.kind] || "⏰"} ${escapeHtml(x.company)}　${escapeHtml(x.title)}</div>
    </div>
    <span class="plus-caret" data-plus-peek="${escapeHtml(rowKey)}">${plusOpenRow === rowKey ? "▲" : "▼"}</span>
  </div>${plusOpenRow === rowKey ? plusPeekHtml(e, x.company, x.body) : ""}`;
}
// 同じ会社のカードやメモから、マイページのURL・ID・パスワードを集める
function plusMypage(e, company, body) {
  const name = plusNorm(e ? e.company : company);
  const same = entries.filter(y => (!e || y.id !== e.id) && plusNorm(y.company) === name);
  const cards = (e ? [e] : []).concat(same);
  const pick = f => { for (const c of cards) { const v = f(c); if (v) return v; } return ""; };
  const note = (plus.notes || []).find(n => plusNorm(n.company) === name);
  const inBody = String(body || "").match(/https?:\/\/[^\s　）)」]+/);
  const url = pick(c => c.mypageUrl) || (note && note.mypage_url) || (inBody ? inBody[0] : "");
  const idCard = cards.find(c => c.mypageId);
  const id = idCard ? idCard.mypageId : "";
  // パスワードは、このカードか、同じID(なければ同じ会社)のカードのもの
  const pwCard = (e && plusPwOf(e) ? e : null) || same.find(c => plusPwOf(c) && (!id || !c.mypageId || c.mypageId === id));
  return { url: /^https?:\/\//i.test(url) ? url : "", id, pwId: pwCard ? pwCard.id : "" };
}
function plusPeekHtml(e, company, body) {
  const m = plusMypage(e, company, body);
  return `<div class="plus-peek">
    ${m.url ? `<div class="plus-peek-row"><a class="plus-peek-main" href="${escapeHtml(m.url)}" target="_blank" rel="noopener noreferrer">🔗 マイページを開く<small>${escapeHtml(m.url)}</small></a><button class="secondary" data-copy="${escapeHtml(m.url)}">URLをコピー</button></div>`
            : `<div class="plus-muted">マイページのリンクは未登録です</div>`}
    ${m.id ? `<div class="plus-peek-row"><span class="plus-peek-main">ID<small>${escapeHtml(m.id)}</small></span><button data-copy="${escapeHtml(m.id)}">IDをコピー</button></div>`
           : `<div class="plus-muted">IDは未登録です</div>`}
    ${m.pwId ? `<div class="plus-peek-row"><span class="plus-peek-main">パスワード<small>••••••••</small></span><button data-pwcopy="${escapeHtml(m.pwId)}">PWをコピー</button></div>` : ""}
    ${e ? `<button class="plus-more" data-plus-open="${e.id}">${m.url && m.id && m.pwId ? "くわしく見る・直す" : "登録する・くわしく見る"} ›</button>` : ""}
  </div>`;
}

// ---------- パスワード(合言葉つきの保管場所 shukatsu_secrets) ----------
function plusPwOf(e) { return e ? (plusPw[e.id] || e.mypagePassword || "") : ""; }
let plusPwStart = "";
function plusPwFill(e, data) {
  const input = document.getElementById("f_mypagePassword");
  plusPwStart = e ? plusPwOf(e) : "";
  input.value = plusPwStart || (!e && data.mypagePassword) || "";
  input.type = "password";
  document.getElementById("pwShowBtn").textContent = "表示";
  document.getElementById("pwNote").textContent = !plusKey()
    ? "合言葉を登録すると保存できます(画面上の合言葉の欄から)。"
    : !plusPwReady ? "保存済みのパスワードをまだ読み込めていません。空欄のままなら変わりません。"
    : "合言葉を入れた端末だけで見られる場所に保存します。";
}
function plusPwRead() {
  const v = document.getElementById("f_mypagePassword").value.trim();
  return { value: v, changed: v !== plusPwStart };
}
async function plusPwSave(entryId, company, value) {
  const before = plusPw[entryId];
  if (value) plusPw[entryId] = value; else delete plusPw[entryId];
  try {
    await plusApi("pw_set", { entry_id: entryId, company, password: value });
    plusRerender();
  } catch (e) {
    if (before) plusPw[entryId] = before; else delete plusPw[entryId];
    plusRerender();
    alert("パスワードだけ保存できませんでした。通信と合言葉を確かめて、もう一度保存してください。\n(" + e.message + ")");
  }
}
// 以前カードに直接入れていたパスワードは、保管場所へ移してカードから消す
let plusPwMoving = false;
async function plusPwMigrate() {
  if (plusPwMoving) return;
  const old = entries.filter(e => e.mypagePassword);
  if (!old.length) return;
  plusPwMoving = true;
  try {
    for (const e of old) {
      if (!plusPw[e.id]) { await plusApi("pw_set", { entry_id: e.id, company: e.company, password: e.mypagePassword }); plusPw[e.id] = e.mypagePassword; }
      entries = entries.map(x => x.id === e.id ? { ...x, mypagePassword: "", updatedAt: Date.now() } : x);
    }
    saveEntries();
  } catch (err) { console.warn("pw migrate", err); }
  finally { plusPwMoving = false; }
}
function plusCheckPanelHtml() {
  const { overdue, noNext } = plusCheckItems();
  if (!overdue.length && !noNext.length) return "";
  return `<div class="plus-panel plus-alert">
    <div class="plus-panel-head">⚠ 要チェック<span>${overdue.length + noNext.length}件</span></div>
    ${overdue.length ? `<div class="plus-muted">締切が過ぎたのに「済み」になっていません。出していたら ✓ を押してください。</div>
      ${overdue.map(x => plusDueRowHtml(x)).join("")}
      <button class="secondary icon" data-plus-expire-all style="margin-top:6px;">残り${overdue.length}件をまとめて「期限切れ」にする</button>
      <div class="plus-muted">記録の締切は、3日たつと自動で「期限切れ」になります。</div>` : ""}
    ${noNext.length ? `<div class="plus-muted" style="margin-top:6px;">選考中なのに、次の締切・予定が入っていません。メールやマイページを確かめてください。</div>
      ${noNext.map(e => `<div class="plus-up-row">
        <div class="plus-up-main" data-plus-peek="next:${e.id}"><div class="plus-up-title"><b>${escapeHtml(e.company)}</b>${e.program ? ` <span class="plus-muted">${escapeHtml(e.program)}</span>` : ""}</div>
          <div class="plus-muted">フェーズ: ${escapeHtml(e.phase)}</div></div>
        <button class="secondary icon" data-next-ok="${e.id}">今は予定なし</button>
      </div>${plusOpenRow === `next:${e.id}` ? plusPeekHtml(e, e.company) : ""}`).join("")}` : ""}
  </div>`;
}

function plusRenderUpcoming() {
  plusShowBuilderView();
  const el = document.getElementById("plusUpcoming");
  if (!el) return;
  if (currentTab !== "todo" || filters.search.trim()) { el.innerHTML = ""; return; }
  if (!plusReady) { el.innerHTML = plusError === "nokey" ? plusKeyBannerHtml() : ""; return; }
  const limit = Date.now() + 14 * 86400000;
  const today0 = new Date(); today0.setHours(0, 0, 0, 0);
  const cardItems = plusCardDues().filter(c => !c.done && new Date(c.due_at).getTime() >= today0.getTime() && new Date(c.due_at).getTime() <= limit);
  const logItems = plusOpenLogs(plus.log).filter(l => { const t = new Date(l.due_at).getTime(); return t <= limit && t >= today0.getTime(); });
  const items = cardItems.concat(logItems).sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
  const waitingQ = plus.queue.filter(q => q.status === "待ち");
  const checkHtml = plusCheckPanelHtml();
  const blockHtml = plusBlockPanelHtml();
  if (!items.length && !waitingQ.length) {
    el.innerHTML = checkHtml + `<div class="plus-panel"><div class="todo-empty">2週間以内の締切・予定はありません 🎉<br><small>メールや連絡のスクショをClaudeに貼ると、ここに出ます</small></div></div>` + blockHtml;
    return;
  }
  // 日ごとに見出しを付ける(今日・明日・曜日つきの日付)
  const dayKey = x => (plusJst(x.due_at) || {}).date || "";
  const todayKey = plusJst(new Date().toISOString()).date;
  const tmr = new Date(Date.now() + 86400000); const tmrKey = plusJst(tmr.toISOString()).date;
  let lastDay = "";
  const rows = items.map(x => {
    const k = dayKey(x);
    let head = "";
    if (k !== lastDay) {
      lastDay = k;
      const label = k === todayKey ? "今日" : k === tmrKey ? "明日" : plusDueText(plusToIso(k, ""));
      head = `<div class="todo-day ${k === todayKey ? "late" : ""}">${escapeHtml(label)}</div>`;
    }
    return head + plusDueRowHtml(x);
  }).join("");
  el.innerHTML = checkHtml + `
    <div class="plus-panel">
      <div class="plus-panel-head">これから2週間の締切・予定<span>${items.length}件</span></div>
      <div class="plus-muted">✓ を押すと済みになり、ToDo とリマインドも止まります。行を押すとマイページ・ID・PWをコピーできます。</div>
      ${rows}
      ${waitingQ.length ? `<div class="plus-wait-line">⏳ Claudeの待ち ${waitingQ.length}件:${waitingQ.slice(0, 4).map(q => `${escapeHtml(q.company)}(${escapeHtml(q.kind)})`).join("、")}${waitingQ.length > 4 ? " ほか" : ""}<br>パソコンで「就活やって」と言うと進みます</div>` : ""}
    </div>${blockHtml}`;
}

// ---------- もういらない会社(メール係が無視/迷惑メールにする) ----------
function plusBlocked() { return (plus.block || []).filter(b => b.status === "ブロック"); }
function plusBlockFor(company) {
  const n = plusNorm(company);
  return (plus.block || []).find(b => plusNorm(b.company) === n) || null;
}
// 週1でメール係が出す「整理の候補」と、ブロック中の一覧
function plusBlockPanelHtml() {
  const cands = (plus.block || []).filter(b => b.status === "候補");
  const blocked = plusBlocked();
  if (!cands.length && !blocked.length) return "";
  return `<div class="plus-panel">
    ${cands.length ? `<div class="plus-panel-head">整理の候補<span>${cands.length}社</span></div>
      <div class="plus-muted">宣伝ばかり届く・しばらく動きのない会社です。「いらない」にすると、次からメール係が無視します。</div>
      ${cands.map(b => `<div class="plus-up-row">
        <div class="plus-up-main"><div class="plus-up-title"><b>${escapeHtml(b.company)}</b></div><div class="plus-muted">${escapeHtml(b.reason || "")}</div></div>
        <button class="secondary icon" data-plus-keep="${b.id}">残す</button>
        <button class="secondary icon danger" data-plus-block-cand="${b.id}">いらない</button>
      </div>`).join("")}` : ""}
    ${blocked.length ? `<details class="plus-block-list" ${cands.length ? "" : "open"}>
      <summary>🚫 もういらない会社 ${blocked.length}社</summary>
      ${blocked.map(b => `<div class="plus-up-row">
        <div class="plus-up-main"><div class="plus-up-title">${escapeHtml(b.company)}</div><div class="plus-muted">${b.mode === "迷惑メール" ? "迷惑メールにする" : "無視する"}${b.reason ? "・" + escapeHtml(b.reason) : ""}</div></div>
        <button class="secondary icon" data-plus-unblock="${b.id}">戻す</button>
      </div>`).join("")}
    </details>` : ""}
  </div>`;
}
function plusBlockFormHtml(e) {
  const b = plusBlockFor(e.company);
  if (b && b.status === "ブロック") {
    return `<div class="plus-block-box on">🚫 もういらない会社(メールは${b.mode === "迷惑メール" ? "迷惑メールに" : "無視"})
      <button type="button" class="secondary icon" data-plus-unblock="${b.id}">戻す</button></div>`;
  }
  const done = phaseByKey[e.phase] && phaseByKey[e.phase].done;
  return `<details class="plus-block-box">
    <summary>🚫 この会社はもういらない</summary>
    <div class="plus-muted" style="margin:4px 0 6px;">メール係が次から、この会社のメールを記録せずに飛ばします。</div>
    <label class="plus-done"><input type="radio" name="plusBlockMode" value="無視" checked>無視する(メールはそのまま)</label>
    <label class="plus-done"><input type="radio" name="plusBlockMode" value="迷惑メール">迷惑メールにする(Gmailが次から自動で振り分け)</label>
    ${done ? "" : `<label class="plus-done" style="margin-top:4px;"><input type="checkbox" id="plusBlockDecline" checked>フェーズを「辞退」にする</label>`}
    <button type="button" class="secondary danger" data-plus-block-entry="${e.id}" style="margin-top:6px;">もういらない会社にする</button>
  </details>`;
}
async function plusBlock(args, declineEntryId) {
  const r = await plusApi("block_set", { ...args, status: "ブロック" });
  plus.block = (plus.block || []).filter(x => x.id !== r.id).concat([r]);
  if (declineEntryId) {
    entries = entries.map(e => e.id === declineEntryId ? { ...e, phase: "辞退", updatedAt: Date.now() } : e);
    saveEntries();
  }
  plusRerender();
  showToast(`${r.company} をもういらない会社にしました${declineEntryId ? "(辞退に変更)" : ""}`);
}

function plusKeyBannerHtml() {
  return `<div class="plus-panel plus-keybox">
    <div class="plus-panel-head">ES・記録を見るには合言葉が必要です</div>
    <div class="plus-muted">じぶんノートと同じ合言葉です。</div>
    <div style="display:flex;gap:6px;margin-top:8px;">
      <input type="password" class="plus-key-input" placeholder="合言葉" style="flex:1;min-width:0;" autocomplete="current-password" autocapitalize="off">
      <button id="plusKeySave">開く</button>
    </div>
    ${plusKeyWrong ? '<div style="color:#b4402f;font-size:12px;margin-top:6px;">合言葉がちがうようです。もう一度入れてください。</div>' : ""}
  </div>`;
}

// ---------- 編集画面の「記録とES」 ----------
function plusRenderModalSection(entryId) {
  const box = document.getElementById("plusSection");
  if (!box) return;
  const e = entries.find(x => x.id === entryId);
  if (!e) { box.innerHTML = ""; box.style.display = "none"; return; }
  box.style.display = "";
  if (!plusReady) {
    box.innerHTML = plusError === "nokey" ? plusKeyBannerHtml() : `<div class="plus-muted">読み込み中…</div>`;
    return;
  }
  const f = plusFor(e);
  const logs = f.log.slice().sort((a, b) => new Date(b.due_at || b.created_at) - new Date(a.due_at || a.created_at));
  box.innerHTML = `
    <button type="button" class="secondary plus-note-open" data-plus-note="${escapeHtml(e.company)}">🏢 企業ノートを開く(面接メモ・企業研究)</button>
    <div class="plus-sec-head">記録<span class="plus-muted">Claudeに貼ったメール・提出した内容など</span></div>
    ${logs.length ? logs.map(plusLogItemHtml).join("") : `<div class="plus-muted">まだありません。メールのスクショをClaudeに貼ると、ここに締切や内容が残ります。</div>`}
    <details class="plus-add-log">
      <summary>＋ 記録を追加</summary>
      <div class="plus-log-form">
        <div style="display:flex;gap:6px;">
          <select id="plusLogKind">${PLUS_LOG_KINDS.map(k => `<option>${k}</option>`).join("")}</select>
          <input type="text" id="plusLogTitle" placeholder="例: ES締切、一次面接、Webテスト受験" style="flex:1;">
        </div>
        <div style="display:flex;gap:6px;margin-top:6px;">
          <input type="date" id="plusLogDate" style="flex:1.4;">
          <input type="time" id="plusLogTime" style="flex:1;">
        </div>
        <textarea id="plusLogBody" placeholder="内容(任意)" style="margin-top:6px;min-height:54px;"></textarea>
        <button type="button" id="plusLogAdd" style="margin-top:6px;">記録する</button>
      </div>
    </details>
    <div class="plus-sec-head" style="margin-top:14px;">ES<span class="plus-muted">${f.es.length}件</span></div>
    ${f.es.map(plusEsMiniHtml).join("") || `<div class="plus-muted">まだありません。</div>`}
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
      <button type="button" class="secondary icon" data-plus-es-new="${e.id}">＋ ESの設問を追加</button>
      <button type="button" class="secondary icon" data-plus-ask="${e.id}">🤖 ESビルダーで書く${f.es.some(x => !x.answer) ? "(空の設問を入れて開く)" : ""}</button>
    </div>
    ${f.queue.map(plusQueueRowHtml).join("")}
    ${plusBlockFormHtml(e)}
  `;
}
function plusQueueRowHtml(q) {
  return `<div class="plus-wait-line plus-queue-row"><span>⏳ <b>${escapeHtml(q.company)}</b> ${escapeHtml(q.program || "")} ${escapeHtml(q.kind)}:${escapeHtml(q.status)}${/^\d{4}-/.test(q.deadline || "") ? `・締切 ${escapeHtml(plusDueText(q.deadline))}` : ""}${q.note ? `<br>${escapeHtml(q.note)}` : ""}</span>
    ${q.kind === "ES" ? `<button type="button" class="secondary icon" data-plus-skip="${q.id}">出さない</button>` : ""}</div>`;
}
function plusLogItemHtml(l) {
  const chip = !l.done && l.due_at && (l.kind === "締切" || l.kind === "予定") ? plusChip(l.due_at) : null;
  const created = plusJst(l.created_at);
  return `<div class="plus-log ${l.done ? "done" : ""}">
    <div class="plus-log-top">
      <span class="plus-kind k-${escapeHtml(l.kind)}">${PLUS_LOG_ICON[l.kind] || ""} ${escapeHtml(l.kind)}</span>
      ${l.due_at ? `<b>${escapeHtml(plusDueText(l.due_at))}</b>` : ""}
      ${chip ? `<span class="days-left ${chip.cls}">${escapeHtml(chip.text)}</span>` : ""}
      <span class="plus-log-acts">
        ${l.done && ["期限切れ", "見送り"].includes(l.closed_as) ? `<span class="plus-closed">${l.closed_as}</span><button type="button" class="plus-more" data-plus-reopen="${l.id}">戻す</button>`
          : l.kind === "締切" || l.kind === "予定" ? `<label class="plus-done"><input type="checkbox" data-plus-toggle="${l.id}" ${l.done ? "checked" : ""}>済み</label>` : ""}
        <button type="button" class="plus-x" data-plus-dellog="${l.id}" title="消す">×</button>
      </span>
    </div>
    <div class="plus-log-title">${escapeHtml(l.title)}</div>
    ${l.body ? `<div class="plus-log-body">${escapeHtml(l.body)}</div>` : ""}
    <div class="plus-log-meta">${created ? created.date.slice(5).replace("-", "/") : ""} ${l.source ? "・" + escapeHtml(l.source) : ""}</div>
  </div>`;
}
function plusEsMiniHtml(a) {
  return `<div class="plus-es-mini" data-plus-es="${a.id}">
    <div class="plus-es-q">${escapeHtml(a.question || "(設問なし)")}</div>
    <div class="plus-es-meta">${plusStatusHtml(a)} ${plusResultHtml(a)} ${a.answer ? plusCountHtml(a.answer, a.char_limit) : ""}
      ${plusDeadlineHtml(a)}</div>
  </div>`;
}

// ---------- ESタブ ----------
function plusStatusHtml(a) {
  return plusIsMaterial(a) ? `<span class="plus-st st-material">📎 素材</span>`
    : `<span class="plus-st st-${escapeHtml(a.status || "")}">${escapeHtml(a.status || "")}</span>`;
}
function plusResultHtml(a) {
  const r = plusEsResult(a);
  return r ? `<span class="plus-st plus-res ${r.cls}">${escapeHtml(r.text)}</span>` : "";
}
function plusDeadlineHtml(a) {
  const d = plusEsDeadline(a);
  if (!d) return "";
  const chip = a.status !== "提出済" && d.open !== false && !plusIsMaterial(a) ? plusChip(d.iso) : null;
  return `<span>締切 ${escapeHtml(plusDueText(d.iso))}${d.from ? `<span class="plus-from">(${d.from}より)</span>` : ""}</span>${chip ? ` <span class="days-left ${chip.cls}">${escapeHtml(chip.text)}</span>` : ""}`;
}
function plusRenderEsTab() {
  const v = document.getElementById("esView");
  if (!v) return;
  if (!plusReady) {
    v.innerHTML = plusError === "nokey" ? plusKeyBannerHtml() : `<div class="plus-muted" style="padding:20px;text-align:center;">読み込み中…</div>`;
    return;
  }
  const done = plus.es.filter(a => !plusIsMaterial(a));
  const head = `
    <div class="plus-seg">
      <button class="${plusEsView === "builder" ? "on" : ""}" data-plus-view="builder">🪄 作る</button>
      <button class="${plusEsView === "es" ? "on" : ""}" data-plus-view="es">ES ${done.length}</button>
      <button class="${plusEsView === "company" ? "on" : ""}" data-plus-view="company">🏢 企業 ${plusCompanies().length}</button>
      <button class="${plusEsView === "material" ? "on" : ""}" data-plus-view="material">体験 ${plus.episodes.length}</button>
    </div>`;
  plusShowBuilderView();
  if (plusEsView === "builder") { v.innerHTML = head; if (typeof esBuilder !== "undefined") esBuilder.sync(); return; }
  if (plusEsView === "material") { v.innerHTML = head + plusMaterialHtml(); return; }
  if (plusEsView === "company") { v.innerHTML = head + plusCompanyListHtml(); return; }
  const open = cls => !!v.querySelector(`details.${cls}[open]`);   // 1分ごとの読み直しで閉じないように
  const waitOpen = open("plus-waiting"), matOpen = open("plus-materials");
  const q = filters.search.trim();
  let items = plus.es.slice();
  if (plusEsFilter === "__noq") items = items.filter(plusNoQuestion);
  else if (plusEsFilter) items = items.filter(a => a.status === plusEsFilter);
  if (q) {
    const readingOf = a => entries.filter(e => plusMatch(a, e)).map(e => e.reading || "").join(" ");
    const n = companySearch.norm(q);
    const text = a => !!n && companySearch.norm(`${a.question || ""} ${a.answer || ""}`).includes(n);
    let hit = items.filter(a => companySearch.match(a.company, q, readingOf(a)) || text(a));
    if (!hit.length) hit = items.filter(a => companySearch.loose(a.company, q, readingOf(a)));
    items = hit;
  }
  const counts = Object.fromEntries(PLUS_ES_STATUSES.map(s => [s, plus.es.filter(a => a.status === s).length]));
  const noq = plus.es.filter(plusNoQuestion).length;
  const waiting = plus.queue.filter(x => x.kind === "ES" && x.status === "待ち");
  const main = plusEsFilter ? items : items.filter(a => !plusIsMaterial(a));
  const mats = plusEsFilter ? [] : items.filter(plusIsMaterial);
  const empty = `<div class="plus-muted" style="padding:20px;text-align:center;">ありません</div>`;
  v.innerHTML = head + `
    <div class="plus-chips">
      <button class="${plusEsFilter ? "" : "on"}" data-plus-filter="">すべて</button>
      ${PLUS_ES_STATUSES.filter(s => counts[s]).map(s => `<button class="${plusEsFilter === s ? "on" : ""}" data-plus-filter="${s}">${s.replace("(設問ごと未分割)", "")} ${counts[s]}</button>`).join("")}
      ${noq ? `<button class="warn ${plusEsFilter === "__noq" ? "on" : ""}" data-plus-filter="__noq">⚠ 設問なし ${noq}</button>` : ""}
    </div>
    ${plusEsFilter === "__noq" ? `<div class="plus-muted" style="margin-bottom:8px;">分かる分だけ設問を入れてください。もう分からないものは「このままでよい」を押すと一覧から消えます。</div>` : ""}
    ${waiting.length ? `<details class="plus-waiting" ${waitOpen ? "open" : ""}><summary>⏳ Claudeが書く待ち ${waiting.length}件</summary>${waiting.map(plusQueueRowHtml).join("")}<div class="plus-muted">スマホのClaudeに「就活アプリのES書いて」と送るか、パソコンで「就活の待ち処理して」</div></details>` : ""}
    <div class="card-list">${main.map(plusEsCardHtml).join("") || (mats.length ? "" : empty)}</div>
    ${mats.length ? `<details class="plus-materials" ${q || matOpen ? "open" : ""}><summary>📎 素材(設問ごとに分けていないメモ) ${mats.length}件</summary><div class="card-list">${mats.map(plusEsCardHtml).join("")}</div></details>` : ""}`;
}
function plusEsCardHtml(a) {
  return `<div class="card plus-es-card${plusIsMaterial(a) ? " is-material" : ""}">
    <div class="card-body">
      <div class="card-top">
        <div style="min-width:0;flex:1">
          <div class="card-company">${escapeHtml(a.company)}${a.program ? `<span class="program-badge">${escapeHtml(a.program)}</span>` : ""}</div>
        </div>
        <div class="card-actions">
          ${a.answer ? `<button class="secondary icon" data-plus-copy="${a.id}">コピー</button>` : ""}
          <button class="secondary icon" data-plus-es="${a.id}">編集</button>
        </div>
      </div>
      <div class="plus-es-meta">
        ${plusStatusHtml(a)}
        ${plusResultHtml(a)}
        ${a.answer ? plusCountHtml(a.answer, a.char_limit) : ""}
        ${a.source === "Muse" ? `<span class="plus-st">Muse</span>` : ""}
        ${plusDeadlineHtml(a)}
      </div>
      ${a.question ? `<div class="plus-es-q">${escapeHtml(a.question)}</div>` : ""}
      ${plusNoQuestion(a) ? `<div class="plus-noq"><span>⚠ 設問がありません</span><button class="secondary icon" data-plus-es="${a.id}">設問を入れる</button><button class="secondary icon" data-plus-noq="${a.id}">このままでよい</button></div>` : ""}
      ${a.answer ? `<div class="card-memo collapsed plus-es-answer" data-plus-expand>${escapeHtml(a.answer)}</div>` : ""}
    </div>
  </div>`;
}

// ---------- 企業ノート(会社ごとのページ。面接メモをためる) ----------
const PLUS_NOTE_FIELDS = [["business", "事業内容"], ["strategy", "戦略・これから"], ["strengths", "強み"], ["wanted_person", "求める人物像"], ["fit_with_me", "自分との相性"], ["memo", "自由メモ"], ["industry", "業界"], ["mypage_url", "マイページURL"], ["mypage_login_id", "マイページID"]];
function plusCompanies() {
  const map = new Map();
  (plus.notes || []).forEach(n => { const k = plusNorm(n.company); if (k && !map.has(k)) map.set(k, { name: n.company, note: n }); });
  plus.log.filter(l => l.kind === "面接メモ").forEach(l => { const k = plusNorm(l.company); if (k && !map.has(k)) map.set(k, { name: l.company, note: null }); });
  return [...map.values()];
}
function plusCompanyData(name) {
  const k = plusNorm(name);
  const cards = entries.filter(e => plusNorm(e.company) === k);
  const ids = new Set(cards.map(e => e.id));
  const same = x => (x.entry_id && ids.has(x.entry_id)) || plusNorm(x.company) === k;
  const at = l => new Date(l.due_at || l.created_at);
  return { cards, note: (plus.notes || []).find(n => plusNorm(n.company) === k) || null,
    log: plus.log.filter(same).sort((a, b) => at(b) - at(a)), es: plus.es.filter(same) };
}
function plusCompanyListHtml() {
  const q = filters.search.trim();
  let list = plusCompanies().map(c => ({ ...c, d: plusCompanyData(c.name) }));
  if (q) list = list.filter(c => companySearch.match(c.name, q, c.d.cards.map(e => e.reading || "").join(" ")));
  const memos = c => c.d.log.filter(l => l.kind === "面接メモ").length;
  list.sort((a, b) => memos(b) - memos(a) || a.name.localeCompare(b.name, "ja"));
  return `<div class="plus-muted" style="margin:8px 0;">会社ごとの企業研究と面接メモ。ESがある会社の枠は自動でできます。ほかの会社は、選考カードの編集画面から開けます。</div>
    <div class="card-list">${list.map(c => {
      const filled = PLUS_NOTE_FIELDS.slice(0, 6).filter(([k]) => c.note && c.note[k]).length;
      return `<button type="button" class="card plus-company" data-plus-note="${escapeHtml(c.name)}">
        <span><b>${escapeHtml(c.name)}</b>
        <span class="plus-es-meta"><span class="plus-st ${memos(c) ? "st-下書き" : ""}">🎤 面接メモ ${memos(c)}</span><span class="plus-st">企業研究 ${filled ? filled + "項目" : "まだ"}</span><span class="plus-st">ES ${c.d.es.length}</span></span></span>
      </button>`;
    }).join("") || `<div class="plus-muted" style="padding:20px;text-align:center;">ありません</div>`}</div>`;
}
let plusNoteName = "", plusNoteLogId = "";
function plusEnsureNoteModal() {
  if (document.getElementById("plusNoteModal")) return;
  plusEnsureEsModal();                       // ESの編集画面は企業ノートより手前に重ねる
  const div = document.createElement("div");
  div.className = "modal-backdrop";
  div.id = "plusNoteModal";
  div.innerHTML = `
    <div class="modal">
      <h2 id="pn_title"></h2>
      <div class="plus-sec-head">面接メモを書く</div>
      <div class="plus-log-form">
        <div style="display:flex;gap:6px;">
          <input type="date" id="pn_date" style="flex:1;min-width:0;">
          <input type="text" id="pn_head" placeholder="例: 一次面接" style="flex:1.4;min-width:0;">
        </div>
        <textarea id="pn_body" placeholder="聞かれたこと・答えたこと・感じたこと・次に直すこと" style="margin-top:6px;min-height:110px;"></textarea>
        <button type="button" id="pn_add" style="margin-top:6px;">メモを残す</button>
      </div>
      <div id="pn_timeline"></div>
      <details class="plus-note-fields" id="pn_research">
        <summary>🔎 企業研究・マイページ</summary>
        ${PLUS_NOTE_FIELDS.map(([k, l]) => `<div class="field"><label>${l}</label>${["industry", "mypage_url", "mypage_login_id"].includes(k) ? `<input type="text" id="pn_f_${k}">` : `<textarea id="pn_f_${k}" style="min-height:56px;"></textarea>`}</div>`).join("")}
        <button type="button" id="pn_save">企業研究を保存</button>
      </details>
      <div id="pn_es"></div>
      <div class="modal-actions"><div></div><div class="right"><button type="button" class="secondary" id="pn_close">閉じる</button></div></div>
    </div>`;
  document.body.insertBefore(div, document.getElementById("plusEsModal"));
  const close = () => {
    const dirty = document.getElementById("pn_body").value !== document.getElementById("pn_body").dataset.start
      || PLUS_NOTE_FIELDS.some(([k]) => { const el = document.getElementById(`pn_f_${k}`); return el.value !== el.dataset.start; });
    if (dirty && !confirm("保存していない書きかけがあります。閉じますか?")) return;
    div.classList.remove("open"); plusNoteName = "";
  };
  div.addEventListener("click", ev => { if (ev.target === div) close(); });
  document.getElementById("pn_close").addEventListener("click", close);
  document.getElementById("pn_add").addEventListener("click", plusNoteAddMemo);
  document.getElementById("pn_save").addEventListener("click", plusNoteSave);
}
function plusOpenNote(name) {
  plusEnsureNoteModal();
  plusNoteName = name; plusNoteResetForm();
  const d = plusCompanyData(name);
  const card = d.cards.find(e => e.mypageUrl || e.mypageId) || d.cards[0] || {};
  const base = { industry: card.industry, mypage_url: card.mypageUrl, mypage_login_id: card.mypageId };
  document.getElementById("pn_title").textContent = `🏢 ${name}`;
  PLUS_NOTE_FIELDS.forEach(([k]) => {
    const el = document.getElementById(`pn_f_${k}`);
    el.value = (d.note && d.note[k]) || base[k] || ""; el.dataset.start = el.value;
  });
  document.getElementById("pn_research").open = false;
  plusRenderNoteLists();
  const m = document.getElementById("plusNoteModal");
  m.classList.add("open"); m.querySelector(".modal").scrollTop = 0;
}
function plusNoteResetForm() {
  plusNoteLogId = "";
  document.getElementById("pn_date").value = plusJst(new Date().toISOString()).date;
  document.getElementById("pn_head").value = "";
  document.getElementById("pn_body").value = "";
  document.getElementById("pn_body").dataset.start = "";
  document.getElementById("pn_add").textContent = "メモを残す";
}
function plusNoteEditMemo(id) {
  const l = plus.log.find(x => x.id === id);
  if (!l) return;
  plusNoteLogId = l.id;
  document.getElementById("pn_date").value = (plusJst(l.due_at || l.created_at) || {}).date || "";
  document.getElementById("pn_head").value = l.title;
  const body = document.getElementById("pn_body");
  body.value = l.body || ""; body.dataset.start = body.value;
  document.getElementById("pn_add").textContent = "直した内容を保存";
  body.focus();
}
// 一覧の部分だけを描き直す(書きかけの欄は消さない)
function plusRenderNoteLists() {
  const box = document.getElementById("pn_timeline");
  if (!plusNoteName || !box) return;
  const opened = new Set([...document.querySelectorAll("#plusNoteModal details[data-k][open]")].map(x => x.dataset.k));
  const d = plusCompanyData(plusNoteName);
  const memos = d.log.filter(l => l.kind === "面接メモ"), others = d.log.filter(l => l.kind !== "面接メモ");
  box.innerHTML = `
    <div class="plus-sec-head" style="margin-top:12px;">面接メモ<span class="plus-muted">${memos.length}件</span></div>
    ${memos.map(l => `<div class="plus-log plus-memo">
      <div class="plus-log-top"><b>${escapeHtml(plusDueText(l.due_at || l.created_at).replace(/ \d\d:\d\d$/, ""))}</b> <span class="plus-log-title">${escapeHtml(l.title)}</span>
        <span class="plus-log-acts"><button type="button" class="plus-more" data-plus-memo-edit="${l.id}">直す</button><button type="button" class="plus-x" data-plus-dellog="${l.id}" title="消す">×</button></span></div>
      ${l.body ? `<div class="plus-log-body">${escapeHtml(l.body)}</div>` : ""}</div>`).join("") || `<div class="plus-muted">まだありません。面接のあとに上の欄へ。</div>`}
    ${others.length ? `<details class="plus-note-fields" data-k="log" ${opened.has("log") ? "open" : ""}><summary>🗒 締切・連絡などの記録 ${others.length}件</summary>${others.map(plusLogItemHtml).join("")}</details>` : ""}`;
  document.getElementById("pn_es").innerHTML = d.es.length ? `<details class="plus-note-fields" data-k="es" ${opened.has("es") ? "open" : ""}><summary>✍️ この会社のES ${d.es.length}件</summary>${d.es.map(plusEsMiniHtml).join("")}</details>` : "";
}
async function plusNoteAddMemo() {
  const body = document.getElementById("pn_body").value.trim();
  const title = document.getElementById("pn_head").value.trim() || "面接メモ";
  if (!body) { showToast("メモを書いてください"); return; }
  const d = plusCompanyData(plusNoteName);
  const due_at = plusToIso(document.getElementById("pn_date").value, "");
  const btn = document.getElementById("pn_add"); btn.disabled = true;
  try {
    if (plusNoteLogId) {
      const r = await plusApi("update_log", { id: plusNoteLogId, title, body, due_at });
      plus.log = plus.log.map(x => x.id === r.id ? r : x);
    } else {
      const r = await plusApi("add_log", { entry_id: d.cards.length === 1 ? d.cards[0].id : "", company: plusNoteName, kind: "面接メモ", title, body, due_at });
      plus.log.unshift(r);
    }
    plusNoteResetForm(); plusRerender(); showToast("メモを残しました");
  } catch (e) { showToast("保存できませんでした: " + e.message); }
  finally { btn.disabled = false; }
}
async function plusNoteSave() {
  const d = plusCompanyData(plusNoteName);
  const args = { company: d.note ? d.note.company : plusNoteName };
  PLUS_NOTE_FIELDS.forEach(([k]) => { const el = document.getElementById(`pn_f_${k}`); if (el.value !== el.dataset.start) args[k] = el.value.trim(); });
  try {
    const r = await plusApi("save_note", args);
    plus.notes = (plus.notes || []).filter(n => n.company !== r.company).concat([r]);
    PLUS_NOTE_FIELDS.forEach(([k]) => { const el = document.getElementById(`pn_f_${k}`); el.dataset.start = el.value; });
    plusRerender(); showToast("保存しました");
  } catch (e) { showToast("保存できませんでした: " + e.message); }
}

function plusMaterialHtml() {
  const rows = [["状況", "situation"], ["課題", "challenge"], ["行動", "actions"], ["結果", "result"], ["数字", "numbers"], ["学び", "learning"]];
  return `<div class="plus-muted" style="margin:8px 0;">ESを書くときにClaudeが使う材料です。直したいところはClaudeに「〇〇のエピソード、ここ違う」と言えば直ります。</div>
    <div class="card-list">${plus.episodes.map(ep => `
      <details class="card plus-ep">
        <summary class="card-body">
          <div class="card-company">${escapeHtml(ep.title)}</div>
          <div class="plus-es-meta"><span class="plus-st">${escapeHtml(ep.category || "")}</span><span class="plus-st ${ep.status === "確定" ? "st-提出済" : ""}">${escapeHtml(ep.status || "")}</span></div>
          <div class="plus-tags">${(ep.strengths || []).map(s => `<span>${escapeHtml(s)}</span>`).join("")}</div>
        </summary>
        <div class="plus-ep-body">
          ${rows.filter(([, k]) => ep[k]).map(([l, k]) => `<div><b>${l}</b>${escapeHtml(ep[k])}</div>`).join("")}
          ${ep.open_questions ? `<div class="plus-wait-line">まだ聞けていないこと: ${escapeHtml(ep.open_questions)}</div>` : ""}
        </div>
      </details>`).join("")}</div>`;
}

// ---------- ESの編集画面 ----------
function plusEnsureEsModal() {
  if (document.getElementById("plusEsModal")) return;
  const div = document.createElement("div");
  div.className = "modal-backdrop";
  div.id = "plusEsModal";
  div.innerHTML = `
    <div class="modal">
      <h2 id="plusEsTitle">ES</h2>
      <div class="field">
        <label>企業名 *</label>
        <input type="text" id="pe_company" list="plusCompanyList" placeholder="選考管理の会社名">
        <datalist id="plusCompanyList"></datalist>
      </div>
      <div class="field-row">
        <div class="field"><label>コース / インターン名</label><input type="text" id="pe_program"></div>
        <div class="field"><label>字数制限</label><input type="number" id="pe_limit" inputmode="numeric" placeholder="例: 400"></div>
      </div>
      <div class="field"><label>設問</label><textarea id="pe_question" style="min-height:60px;" placeholder="設問文をそのまま"></textarea></div>
      <div class="field-row">
        <div class="field"><label>締切</label>
          <div style="display:flex;gap:6px;"><input type="date" id="pe_date" style="flex:1.4;"><input type="time" id="pe_time" style="flex:1;"></div>
        </div>
        <div class="field"><label>状態</label>
          <select id="pe_status">${PLUS_ES_STATUSES.map(s => `<option>${s}</option>`).join("")}</select>
        </div>
      </div>
      <div class="field"><label>結果</label>
        <select id="pe_result"><option>不明</option><option>通過</option><option>不通過</option></select>
      </div>
      <div class="field">
        <label style="display:flex;justify-content:space-between;">回答 <span id="pe_count"></span></label>
        <textarea id="pe_answer" style="min-height:220px;" placeholder="空のまま「Claudeに書いてもらう」も押せます"></textarea>
      </div>
      <div class="modal-actions">
        <button class="secondary danger" id="pe_delete">削除</button>
        <div class="right">
          <button class="secondary" id="pe_cancel">閉じる</button>
          <button class="secondary" id="pe_ask">🤖 Claudeに書いてもらう</button>
          <button id="pe_save">保存</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(div);
  const upd = () => {
    const lim = parseInt(document.getElementById("pe_limit").value, 10) || null;
    document.getElementById("pe_count").innerHTML = plusCountHtml(document.getElementById("pe_answer").value, lim);
  };
  document.getElementById("pe_answer").addEventListener("input", upd);
  document.getElementById("pe_limit").addEventListener("input", upd);
  document.getElementById("pe_cancel").addEventListener("click", plusCloseEsModal);
  div.addEventListener("click", ev => { if (ev.target === div) plusCloseEsModal(); });
  document.getElementById("pe_save").addEventListener("click", () => plusSaveEs(false));
  document.getElementById("pe_ask").addEventListener("click", () => plusSaveEs(true));
  document.getElementById("pe_delete").addEventListener("click", plusDeleteEs);
}
function plusOpenEsModal(es, prefill) {
  plusEnsureEsModal();
  plusEditingEs = es || null;
  const d = es || prefill || {};
  document.getElementById("plusEsTitle").textContent = es ? "ESを編集" : "ESの設問を追加";
  document.getElementById("plusCompanyList").innerHTML = [...new Set(entries.map(e => e.company).filter(Boolean))].map(c => `<option value="${escapeHtml(c)}">`).join("");
  document.getElementById("pe_company").value = d.company || "";
  document.getElementById("pe_program").value = d.program || "";
  document.getElementById("pe_limit").value = d.char_limit || "";
  document.getElementById("pe_question").value = d.question || "";
  const j = plusJst(d.deadline);
  document.getElementById("pe_date").value = j ? j.date : "";
  document.getElementById("pe_time").value = j ? j.time : "";
  document.getElementById("pe_status").value = d.status || "下書き";
  document.getElementById("pe_result").value = d.result || "不明";
  document.getElementById("pe_answer").value = d.answer || "";
  document.getElementById("pe_delete").style.display = es ? "" : "none";
  document.getElementById("pe_answer").dispatchEvent(new Event("input"));
  document.getElementById("plusEsModal").classList.add("open");
}
function plusCloseEsModal() {
  document.getElementById("plusEsModal").classList.remove("open");
  plusEditingEs = null;
}
async function plusSaveEs(ask) {
  const company = document.getElementById("pe_company").value.trim();
  if (!company) { showToast("企業名を入れてください"); return; }
  const ent = plusEntryForCompany(company);
  const args = {
    company,
    entry_id: (plusEditingEs && plusEditingEs.entry_id) || (ent ? ent.id : ""),
    program: document.getElementById("pe_program").value.trim(),
    char_limit: document.getElementById("pe_limit").value.trim(),
    question: document.getElementById("pe_question").value.trim(),
    deadline: plusToIso(document.getElementById("pe_date").value, document.getElementById("pe_time").value),
    status: document.getElementById("pe_status").value,
    result: document.getElementById("pe_result").value,
    answer: document.getElementById("pe_answer").value,
  };
  if (plusEditingEs) args.id = plusEditingEs.id;
  if (ask && !args.question) { showToast("設問を入れてください"); return; }
  try {
    const saved = await plusApi("save_es", args);
    plusCloseEsModal();
    if (ask) plusOpenBuilder(company, args.entry_id, args.program, [saved]);
    else showToast("保存しました");
    plusLoad(true);
  } catch (e) { showToast("保存できませんでした: " + e.message); }
}
async function plusDeleteEs() {
  if (!plusEditingEs || !confirm("このESを削除しますか?")) return;
  try { await plusApi("delete_es", { id: plusEditingEs.id }); plusCloseEsModal(); plusLoad(true); }
  catch (e) { showToast("削除できませんでした: " + e.message); }
}

// Claudeに書いてもらうときは、いつもESビルダー(es-builder.js)を通す。設問をビルダーに入れて開く
function plusOpenBuilder(company, entryId, program, esRows) {
  esBuilder.openWith({ company, entry_id: entryId || "", program: program || "",
    questions: esRows.map(a => ({ text: a.question || "", chars: a.char_limit || 400, esId: a.id })) });
}

// ---------- 画面への組み込み ----------
(function plusInstall() {
  const style = document.createElement("style");
  style.textContent = `
    .plus-panel { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 10px 12px; margin-bottom: 12px; box-shadow: var(--shadow); }
    .plus-panel-head { font-weight: 700; font-size: 13px; display: flex; justify-content: space-between; margin-bottom: 4px; }
    .plus-panel-head span { color: var(--muted); font-weight: 600; }
    .plus-up-row { display: flex; gap: 10px; align-items: center; padding: 7px 0; border-top: 1px solid var(--border); }
    .plus-up-row:first-of-type { border-top: none; }
    .plus-up-main { flex: 1; min-width: 0; cursor: pointer; font-size: 13px; }
    .plus-up-title { color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .plus-check { width: 30px; height: 30px; border-radius: 50%; border: 1.5px solid var(--border); background: #fff; color: var(--muted); padding: 0; flex: none; font-size: 14px; }
    .plus-check:hover { border-color: var(--success); color: var(--success); background: #ecfdf5; }
    .plus-caret { color: var(--muted); font-size: 12px; cursor: pointer; padding: 8px 2px; }
    .plus-peek { background: #f5f6ff; border-radius: 10px; padding: 8px 10px; margin-bottom: 8px; display: flex; flex-direction: column; gap: 8px; }
    .plus-peek-row { display: flex; gap: 8px; align-items: center; }
    .plus-peek-row button { flex: none; font-size: 13px; padding: 9px 12px; min-width: 104px; }
    .plus-peek-row button.copied { background: var(--success); color: #fff; }
    .plus-peek-main { flex: 1; min-width: 0; font-size: 13px; font-weight: 700; color: var(--text); text-decoration: none; }
    a.plus-peek-main { color: var(--primary); }
    .plus-peek-main small { font-size: 12px; display: block; font-weight: 500; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; user-select: all; }
    .plus-more { background: none; color: var(--primary); padding: 4px 0; font-size: 12px; }
    .plus-wait-line { margin-top: 6px; font-size: 12px; color: #92400e; background: #fffbeb; border-radius: 8px; padding: 6px 8px; line-height: 1.6; }
    .plus-muted { color: var(--muted); font-size: 12px; font-weight: 400; }
    .plus-panel.plus-alert { border-color: #fca5a5; background: #fff7f7; }
    .plus-panel.plus-alert .plus-panel-head { color: #b91c1c; }
    .plus-card-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 6px; font-size: 12px; cursor: pointer; }
    .plus-next { background: #eef2ff; color: #3730a3; border-radius: 8px; padding: 3px 8px; font-weight: 600; }
    .plus-badge { background: #f3f4f6; color: var(--muted); border-radius: 999px; padding: 2px 8px; font-weight: 600; }
    .plus-badge.wait { background: #fffbeb; color: #92400e; }
    #plusSection { border-top: 1px dashed var(--border); margin-top: 12px; padding-top: 10px; }
    .plus-sec-head { font-weight: 700; font-size: 13px; margin-bottom: 6px; display: flex; gap: 8px; align-items: baseline; }
    .plus-log { border: 1px solid var(--border); border-radius: 10px; padding: 8px 10px; margin-bottom: 6px; background: #fff; }
    .plus-log.done { opacity: .55; }
    .plus-log-top { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; font-size: 12px; }
    .plus-log-acts { margin-left: auto; display: flex; gap: 6px; align-items: center; }
    .plus-done { display: flex; gap: 3px; align-items: center; font-size: 12px; color: var(--muted); margin: 0; }
    .plus-done input { width: auto; margin: 0; }
    .plus-x { background: none; color: var(--muted); padding: 0 4px; font-size: 16px; }
    .plus-kind { border-radius: 6px; padding: 1px 6px; background: #f3f4f6; font-weight: 700; }
    .plus-kind.k-締切 { background: #fee2e2; color: #b91c1c; }
    .plus-kind.k-予定 { background: #e0f2fe; color: #0369a1; }
    .plus-kind.k-提出控え { background: #ecfdf5; color: #047857; }
    .plus-log-title { font-weight: 600; font-size: 13px; margin-top: 3px; }
    .plus-log-body { font-size: 12px; color: #374151; white-space: pre-wrap; margin-top: 3px; max-height: 160px; overflow: auto; }
    .plus-log-meta { font-size: 12px; color: var(--muted); margin-top: 3px; }
    .plus-add-log summary { cursor: pointer; color: var(--primary); font-size: 13px; font-weight: 600; padding: 4px 0; }
    .plus-log-form { padding: 6px 0; }
    .plus-log-form textarea { display: block; width: 100%; box-sizing: border-box; }
    .plus-es-mini { border: 1px solid var(--border); border-radius: 10px; padding: 7px 10px; margin-bottom: 6px; cursor: pointer; background: #fff; }
    .plus-es-q { font-size: 13px; font-weight: 600; margin-top: 4px; white-space: pre-wrap; }
    .plus-es-meta { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; font-size: 12px; color: var(--muted); margin-top: 4px; }
    .plus-st { border-radius: 999px; padding: 1px 8px; background: #f3f4f6; color: #374151; font-weight: 600; }
    .plus-st.st-下書き { background: #eef2ff; color: #3730a3; }
    .plus-st.st-書いてもらい中 { background: #fffbeb; color: #92400e; }
    .plus-st.st-提出済 { background: #ecfdf5; color: #047857; }
    .plus-count { font-weight: 700; }
    .plus-count.over { color: var(--danger); }
    .plus-count.ok { color: var(--success); }
    .plus-count.short { color: var(--warning); }
    .plus-es-answer { cursor: pointer; margin-top: 6px; }
    .plus-seg { display: flex; gap: 4px; background: #eef0f5; border-radius: 10px; padding: 3px; }
    .plus-seg button { flex: 1 1 auto; white-space: nowrap; background: transparent; color: var(--muted); font-size: 13px; font-weight: 600; padding: 7px; border-radius: 8px; }
    .plus-seg button.on { background: #fff; color: var(--text); box-shadow: var(--shadow); }
    .plus-chips { display: flex; gap: 6px; flex-wrap: wrap; margin: 8px 0; }
    .plus-chips button { background: #fff; border: 1px solid var(--border); color: var(--muted); font-size: 12px; padding: 4px 10px; border-radius: 999px; }
    .plus-chips button.on { background: var(--primary); border-color: var(--primary); color: #fff; }
    .plus-ep summary { list-style: none; cursor: pointer; }
    .plus-ep summary::-webkit-details-marker { display: none; }
    .plus-ep-body { padding: 0 14px 12px; font-size: 13px; line-height: 1.7; }
    .plus-ep-body b { display: inline-block; min-width: 3em; color: var(--muted); font-size: 12px; margin-right: 6px; }
    .plus-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
    .plus-tags span { font-size: 12px; background: #f3f4f6; border-radius: 6px; padding: 1px 6px; color: #374151; }
    .plus-keybox input { font-size: 15px; }
    .plus-st.st-material { background: #fff; color: #78350f; border: 1.5px dashed #b45309; }
    .plus-st.plus-res.ok { background: #15803d; color: #fff; }
    .plus-st.plus-res.ng { background: #44403c; color: #fff; }
    .plus-st.plus-res.wait { background: #fff; border: 1px solid var(--border); color: var(--muted); }
    .plus-from { font-size: 12px; margin-left: 2px; }
    .plus-closed { font-weight: 700; color: #57534e; background: #e7e5e4; border-radius: 6px; padding: 1px 6px; }
    .plus-chips button.warn { border-color: #f59e0b; color: #92400e; }
    .plus-chips button.warn.on { background: #b45309; border-color: #b45309; color: #fff; }
    .plus-noq { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-top: 6px; font-size: 12px; color: #92400e; }
    .plus-materials { margin-top: 14px; }
    .plus-materials summary, .plus-waiting summary { cursor: pointer; font-size: 13px; font-weight: 700; padding: 8px 0; }
    .plus-waiting { margin-bottom: 8px; }
    .card.plus-es-card.is-material { border-left: 4px dashed #b45309; background: #fffdf7; }
    .plus-queue-row { display: flex; gap: 8px; align-items: center; }
    .plus-queue-row span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .plus-queue-row button { flex: none; }
    button.card.plus-company { width: 100%; text-align: left; background: var(--card); color: var(--text); font-size: 15px; font-weight: 400; }
    .plus-company > span { display: block; min-width: 0; }
    .plus-company b { display: block; }
    .plus-note-open { width: 100%; margin-bottom: 12px; }
    .plus-note-fields { margin-top: 12px; }
    .plus-note-fields summary { cursor: pointer; font-size: 13px; font-weight: 700; padding: 6px 0; }
    .plus-memo .plus-log-title { margin-top: 0; }
    .plus-memo .plus-log-body { max-height: none; font-size: 13px; line-height: 1.7; }
    .plus-block-box { margin-top: 14px; border: 1px solid var(--border); border-radius: 10px; padding: 8px 10px; font-size: 13px; background: #fff; }
    .plus-block-box summary { cursor: pointer; color: var(--muted); font-weight: 600; }
    .plus-block-box.on { display: flex; justify-content: space-between; align-items: center; gap: 8px; background: #fef2f2; color: #991b1b; border-color: #fecaca; }
    .plus-block-box .plus-done { font-size: 13px; color: var(--text); padding: 2px 0; }
    .plus-block-list summary { cursor: pointer; font-size: 13px; font-weight: 600; color: var(--muted); padding: 4px 0; }
  `;
  document.head.appendChild(style);

  document.addEventListener("click", async ev => {
    const t = ev.target.closest("[data-card-done],[data-next-ok],[data-plus-open],[data-plus-done],[data-plus-more],[data-plus-es],[data-plus-es-new],[data-plus-ask],[data-plus-copy],[data-plus-filter],[data-plus-view],[data-plus-dellog],[data-plus-expand],[data-plus-keep],[data-plus-block-cand],[data-plus-unblock],[data-plus-block-entry],[data-plus-peek],[data-copy],[data-pwcopy],[data-plus-note],[data-plus-memo-edit],[data-plus-noq],[data-plus-skip],[data-plus-reopen],[data-plus-expire-all],#plusKeySave,#plusLogAdd,#pwShowBtn,#pwCopyBtn");
    if (!t) return;
    const ds = t.dataset;
    if (ds.plusNote !== undefined) { ev.stopPropagation(); plusOpenNote(ds.plusNote); return; }
    if (ds.plusMemoEdit) { plusNoteEditMemo(ds.plusMemoEdit); return; }
    if (ds.plusNoq) {
      try { await plusApi("es_noq", { id: ds.plusNoq }); const a = plus.es.find(x => x.id === ds.plusNoq); if (a) a.no_question_ok = true; if (!plus.es.some(plusNoQuestion) && plusEsFilter === "__noq") plusEsFilter = ""; plusRerender(); }
      catch (e) { showToast("できませんでした: " + e.message); }
      return;
    }
    if (ds.plusSkip) {
      const q = plus.queue.find(x => String(x.id) === ds.plusSkip);
      if (!q || !confirm(`${q.company} ${q.program || ""} は出さないことにしますか?\nES待ちと、この募集の締切を外します。`)) return;
      try { await plusApi("skip", { entry_id: q.entry_id || "", company: q.company, program: q.program || "" }); showToast("外しました"); await plusLoad(true); }
      catch (e) { showToast("できませんでした: " + e.message); }
      return;
    }
    if (ds.plusReopen) {
      try { const r = await plusApi("update_log", { id: ds.plusReopen, done: false }); plus.log = plus.log.map(x => x.id === r.id ? r : x); plusRerender(); showToast("未対応に戻しました"); }
      catch (e) { showToast("できませんでした: " + e.message); }
      return;
    }
    if (ds.plusExpireAll !== undefined) {
      const { overdue } = plusCheckItems();
      if (!confirm(`過ぎた締切 ${overdue.length}件を「期限切れ」にします。出していないものとして閉じます。よいですか?`)) return;
      const ids = overdue.filter(x => !x.card).map(x => x.id);
      try {
        if (ids.length) await plusApi("close_logs", { ids });
        plus.log.forEach(l => { if (ids.includes(l.id)) { l.done = true; l.closed_as = "期限切れ"; } });
        const cards = overdue.filter(x => x.card);
        if (cards.length) {
          entries = entries.map(e => { const add = cards.filter(c => c.e.id === e.id).map(c => `${c.k}:${c.d}`); return add.length ? { ...e, doneDue: Array.from(new Set((e.doneDue || []).concat(add))), updatedAt: Date.now() } : e; });
          saveEntries();
        }
        plusRerender(); showToast("閉じました");
      } catch (e) { showToast("できませんでした: " + e.message); }
      return;
    }
    if (ds.cardDone || ds.nextOk) {
      ev.stopPropagation();
      const [id, k, d] = (ds.cardDone || ds.nextOk).split("|");
      entries = entries.map(e => {
        if (e.id !== id) return e;
        if (ds.cardDone) return { ...e, doneDue: Array.from(new Set((e.doneDue || []).concat([`${k}:${d}`]))), updatedAt: Date.now() };
        return { ...e, nextOk: e.phase, updatedAt: Date.now() };
      });
      saveEntries();
      plusRerender();
      const undo = () => {
        entries = entries.map(e => e.id !== id ? e : ds.cardDone
          ? { ...e, doneDue: (e.doneDue || []).filter(s => s !== `${k}:${d}`), updatedAt: Date.now() }
          : { ...e, nextOk: "", updatedAt: Date.now() });
        saveEntries(); plusRerender();
      };
      if (typeof uxToast === "function") uxToast(ds.cardDone ? "済みにしました(リマインドも止まります)" : "このフェーズの間は出しません", "元に戻す", undo);
      else showToast(ds.cardDone ? "済みにしました" : "このフェーズの間は出しません");
      return;
    }
    if (ds.plusOpen) { ev.stopPropagation(); openModal(ds.plusOpen); return; }
    if (ds.plusPeek) { ev.stopPropagation(); plusOpenRow = plusOpenRow === ds.plusPeek ? "" : ds.plusPeek; plusRenderUpcoming(); return; }
    if (ds.copy !== undefined || ds.pwcopy !== undefined || t.id === "pwCopyBtn") {
      ev.stopPropagation();
      const value = t.id === "pwCopyBtn" ? document.getElementById("f_mypagePassword").value
        : ds.pwcopy !== undefined ? plusPwOf(entries.find(x => x.id === ds.pwcopy)) : ds.copy;
      if (!value) { showToast("コピーするものがありません"); return; }
      if (await copyToClipboard(value)) { t.classList.add("copied"); showToast("コピーしました"); setTimeout(() => t.classList.remove("copied"), 1200); }
      else showCopyFallback(value);
      return;
    }
    if (t.id === "pwShowBtn") {
      const i = document.getElementById("f_mypagePassword");
      i.type = i.type === "password" ? "text" : "password";
      t.textContent = i.type === "password" ? "表示" : "隠す";
      return;
    }
    if (ds.plusDone) {
      t.disabled = true;
      try {
        const id = ds.plusDone;
        await plusApi("update_log", { id, done: true }); const l = plus.log.find(x => x.id === id); if (l) l.done = true; plusRerender();
        const undo = async () => { try { await plusApi("update_log", { id, done: false }); if (l) l.done = false; plusRerender(); } catch (e) { showToast("戻せませんでした: " + e.message); } };
        if (typeof uxToast === "function") uxToast("済みにしました", "元に戻す", undo); else showToast("済みにしました");
      }
      catch (e) { t.disabled = false; showToast("できませんでした: " + e.message); }
      return;
    }
    if (ds.plusMore !== undefined) { const el = document.getElementById("plusUpcoming"); el.dataset.expanded = el.dataset.expanded === "1" ? "" : "1"; plusRenderUpcoming(); return; }
    if (ds.plusEs) { const a = plus.es.find(x => x.id === ds.plusEs); if (a) plusOpenEsModal(a); return; }
    if (ds.plusEsNew) {
      const e = entries.find(x => x.id === ds.plusEsNew);
      plusOpenEsModal(null, { company: e.company, program: e.program, entry_id: e.id });
      return;
    }
    if (ds.plusAsk) {
      const e = entries.find(x => x.id === ds.plusAsk);
      plusOpenBuilder(e.company, e.id, e.program, plusFor(e).es.filter(x => !x.answer));
      return;
    }
    if (ds.plusCopy) {
      const a = plus.es.find(x => x.id === ds.plusCopy);
      if (a && await copyToClipboard(a.answer)) showToast(`コピーしました(${plusCount(a.answer)}字)`);
      return;
    }
    if (ds.plusFilter !== undefined) { plusEsFilter = ds.plusFilter; plusRenderEsTab(); return; }
    if (ds.plusView) { plusEsView = ds.plusView; plusRenderEsTab(); return; }
    if (ds.plusExpand !== undefined) { t.classList.toggle("collapsed"); return; }
    if (ds.plusDellog) {
      if (!confirm("この記録を消しますか?")) return;
      try { await plusApi("delete_log", { id: ds.plusDellog }); if (plusNoteLogId === ds.plusDellog) plusNoteResetForm(); plus.log = plus.log.filter(x => x.id !== ds.plusDellog); plusRerender(); }
      catch (e) { showToast("消せませんでした: " + e.message); }
      return;
    }
    if (ds.plusKeep || ds.plusBlockCand || ds.plusUnblock || ds.plusBlockEntry) {
      t.disabled = true;
      try {
        if (ds.plusBlockEntry) {
          const e = entries.find(x => x.id === ds.plusBlockEntry);
          const mode = (document.querySelector('input[name="plusBlockMode"]:checked') || {}).value || "無視";
          const dec = document.getElementById("plusBlockDecline");
          await plusBlock({ company: e.company, entry_id: e.id, mode, reason: "アプリで「もういらない」" }, dec && dec.checked ? e.id : null);
        } else if (ds.plusBlockCand) {
          const b = plus.block.find(x => x.id === ds.plusBlockCand);
          const e = b.entry_id ? entries.find(x => x.id === b.entry_id) : plusEntryForCompany(b.company);
          const live = e && !(phaseByKey[e.phase] && phaseByKey[e.phase].done);
          await plusBlock({ company: b.company }, live ? e.id : null);
        } else {
          const id = ds.plusKeep || ds.plusUnblock;
          const b = plus.block.find(x => x.id === id);
          const r = await plusApi("block_set", { company: b.company, status: "残す" });
          Object.assign(b, r); plusRerender();
          showToast(ds.plusKeep ? `${b.company} は残します(もう候補に出しません)` : `${b.company} のメールをまた記録します`);
        }
      } catch (err) { t.disabled = false; showToast("できませんでした: " + err.message); }
      return;
    }
    if (t.id === "plusKeySave") {
      // 同じ欄が画面のあちこちに出るので、押したボタンの隣の欄を読む
      const box = t.parentElement.querySelector(".plus-key-input");
      const v = box ? box.value.trim() : "";
      if (!v) { showToast("合言葉を入れてください"); return; }
      t.textContent = "確かめています…"; t.disabled = true;
      plusStore.set(PLUS_KEY_STORE, v); plusError = ""; plusKeyWrong = false; plusLoad();
      return;
    }
    if (t.id === "plusLogAdd") {
      const e = entries.find(x => x.id === editingId);
      if (!e) return;
      const title = document.getElementById("plusLogTitle").value.trim();
      if (!title) { showToast("タイトルを入れてください"); return; }
      try {
        const r = await plusApi("add_log", {
          entry_id: e.id, company: e.company, kind: document.getElementById("plusLogKind").value, title,
          due_at: plusToIso(document.getElementById("plusLogDate").value, document.getElementById("plusLogTime").value),
          body: document.getElementById("plusLogBody").value.trim(),
        });
        plus.log.unshift(r); plusRerender(); showToast("記録しました");
      } catch (err) { showToast("記録できませんでした: " + err.message); }
    }
  }, true);

  document.addEventListener("change", async ev => {
    const t = ev.target;
    if (!t.dataset || !t.dataset.plusToggle) return;
    try { await plusApi("update_log", { id: t.dataset.plusToggle, done: t.checked }); const l = plus.log.find(x => x.id === t.dataset.plusToggle); if (l) l.done = t.checked; plusRerender(); }
    catch (e) { t.checked = !t.checked; showToast("できませんでした: " + e.message); }
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) plusLoad(true); });
  // Enterキー(キーボードの「開く」)でも進む
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter" || ev.isComposing || !ev.target.classList || !ev.target.classList.contains("plus-key-input")) return;
    ev.preventDefault();
    const btn = ev.target.parentElement.querySelector("#plusKeySave");
    if (btn) btn.click();
  });
  window.addEventListener("hashchange", () => { if (/k=/.test(location.hash)) { const m = location.hash.match(/k=([^&]+)/); plusStore.set(PLUS_KEY_STORE, decodeURIComponent(m[1])); history.replaceState(null, "", location.pathname); plusLoad(); } });
  setInterval(() => { if (!document.hidden) plusLoad(true); }, 60000);
  plusRerender();
  plusLoad();
})();
