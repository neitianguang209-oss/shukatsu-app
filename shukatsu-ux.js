// 就活アプリ:使いやすさの層(2026-12-07)
// 下のタブ・フェーズのワンタップ変更・マイページの小窓・日付の近道・戻るボタン・同期の表示・元に戻す。
// index.html と shukatsu-plus.js のあとに読み込む(entries / currentTab / renderAll / plus などを使う)。

const UX_VER = "2026-12-07";
const UX_FLOW = ["エントリー", "ES", "IS選考中", "インターン通過", "一次", "二次", "最終", "内定"];

// ---------- 見た目 ----------
(function uxStyle() {
  const s = document.createElement("style");
  s.textContent = `
  body { padding-bottom: calc(72px + env(safe-area-inset-bottom)); }
  .container { padding-bottom: 24px; }
  header h1 { font-size: 18px; margin: 0; }
  #menuBtn { display: none; }
  #addBtn { display: none; }
  .header-actions .menu-wrap { position: static; }
  .menu { right: 8px; top: auto; bottom: calc(70px + env(safe-area-inset-bottom)); position: fixed; min-width: 240px; }
  .menu-ver { font-size: 11px; color: var(--muted); padding: 6px 14px; }
  .bottom-nav { position: fixed; left: 0; right: 0; bottom: 0; z-index: 90; margin: 0; border-radius: 0; border: none; border-top: 1px solid var(--border);
    padding: 4px 6px calc(4px + env(safe-area-inset-bottom)); background: rgba(255,255,255,.97); display: flex; align-items: center; gap: 2px; box-shadow: 0 -2px 10px rgba(0,0,0,.05); }
  .bottom-nav .tab-btn, .bottom-nav .nav-more { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 5px 2px; font-size: 11px; font-weight: 700;
    background: transparent; color: var(--muted); border-radius: 10px; position: relative; border: none; }
  .bottom-nav .tab-btn.active { background: #eef2ff; color: var(--primary); }
  .bottom-nav .tab-btn.active:hover { background: #e0e7ff; }
  .nav-ico { font-size: 19px; line-height: 1.1; }
  .nav-add { flex: none; width: 52px; height: 52px; border-radius: 50%; font-size: 28px; font-weight: 400; padding: 0; margin: -18px 4px 0; box-shadow: 0 4px 14px rgba(79,70,229,.4); }
  .nav-badge { position: absolute; top: 1px; right: calc(50% - 22px); background: var(--danger); color: #fff; border-radius: 999px; font-size: 11px; min-width: 18px; height: 18px; line-height: 18px; padding: 0 5px; display: none; }
  .nav-badge.on { display: block; }
  @media (min-width: 640px) { .bottom-nav { left: 50%; transform: translateX(-50%); max-width: 560px; border-radius: 16px 16px 0 0; border: 1px solid var(--border); } }
  .sync-pill { background: #fff; color: var(--muted); border: 1px solid var(--border); border-radius: 999px; padding: 4px 10px; font-size: 12px; font-weight: 700; white-space: nowrap; }
  .sync-pill.ok { color: var(--success); }
  .sync-pill.busy { color: var(--primary); }
  .sync-pill.err { color: #fff; background: var(--warning); border-color: var(--warning); }
  .offline-bar { background: #fffbeb; color: #92400e; border: 1px solid #fde68a; border-radius: 10px; padding: 8px 10px; font-size: 12px; margin-bottom: 10px; line-height: 1.6; }
  #stats.view-chips { display: flex; gap: 6px; overflow-x: auto; padding: 2px 0 8px; margin-bottom: 4px; scrollbar-width: none; grid-template-columns: none; }
  .view-chips::-webkit-scrollbar { display: none; }
  .view-chip { flex: none; background: #fff; color: var(--text); border: 1px solid var(--border); border-radius: 999px; padding: 7px 12px; font-size: 13px; font-weight: 700; display: flex; gap: 5px; align-items: center; }
  .view-chip b { color: var(--muted); font-weight: 700; }
  .view-chip.on { background: var(--primary); border-color: var(--primary); color: #fff; }
  .view-chip.on b { color: #e0e7ff; }
  #mainFilters.filters { display: block; margin-bottom: 10px; background: none; border: none; padding: 0; }
  #mainFilters .mini-select { width: auto; padding: 6px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; }
  .filters .quick-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .mini-select { font-size: 13px; padding: 6px 8px; border: 1px solid var(--border); border-radius: 999px; background: #fff; color: var(--text); }
  .more-filters { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 8px; }
  .more-filters select { font-size: 14px; padding: 8px; border: 1px solid var(--border); border-radius: 8px; background: #fff; }
  .phase-btn { border: none; cursor: pointer; font-family: inherit; }
  .key-btn { flex: none; background: #f3f4f6; color: var(--text); border-radius: 8px; padding: 4px 8px; font-size: 14px; }
  .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
  .modal-x { background: #f3f4f6; color: var(--text); font-size: 13px; padding: 7px 12px; border-radius: 999px; }
  .sticky-actions { position: sticky; bottom: -24px; background: #fff; padding: 10px 0 4px; margin-bottom: -8px; border-top: 1px solid var(--border); z-index: 2; }
  .sec-title { font-size: 13px; font-weight: 800; margin: 6px 0 8px; color: var(--text); }
  .phase-chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .phase-chips button { background: #fff; color: var(--text); border: 1.5px solid var(--border); border-radius: 999px; padding: 6px 10px; font-size: 13px; font-weight: 700; }
  .phase-chips button.on { color: #fff; border-color: transparent; }
  .date-row { display: flex; gap: 6px; }
  .date-row input { flex: 1.5; min-width: 0; }
  .date-row select { flex: 1; min-width: 0; }
  .date-quick { display: flex; gap: 5px; flex-wrap: wrap; margin-top: 5px; }
  .date-quick button { background: #f3f4f6; color: var(--text); font-size: 12px; padding: 4px 9px; border-radius: 999px; font-weight: 600; }
  .date-quick button.clear { color: var(--muted); background: transparent; }
  .dup-hint { font-size: 12px; }
  .dup-hint .dup-box { background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 6px 8px; margin-top: 4px; display: flex; flex-direction: column; gap: 4px; }
  .dup-hint button { background: none; color: var(--primary); padding: 0; font-size: 12px; text-align: left; }
  .sum-note { font-weight: 500; color: var(--primary); margin-left: 6px; font-size: 12px; }
  .ux-sheet .modal { padding-top: 14px; }
  .sheet-title { font-weight: 800; font-size: 16px; margin-bottom: 2px; }
  .sheet-sub { font-size: 12px; color: var(--muted); margin-bottom: 12px; }
  .sheet-main { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-bottom: 12px; }
  .sheet-main button { padding: 14px 6px; font-size: 14px; border-radius: 12px; }
  .sheet-main .pass { background: var(--success); }
  .sheet-main .fail { background: #44403c; }
  .sheet-main .decline { background: #fff; color: var(--text); border: 1px solid var(--border); }
  .sheet-grid { display: flex; flex-wrap: wrap; gap: 6px; }
  .sheet-grid button { background: #fff; color: var(--text); border: 1.5px solid var(--border); border-radius: 999px; padding: 7px 11px; font-size: 13px; font-weight: 700; }
  .sheet-grid button.on { color: #fff; border-color: transparent; }
  .sheet-close { width: 100%; margin-top: 14px; }
  .ux-toast { position: fixed; left: 50%; bottom: calc(84px + env(safe-area-inset-bottom)); transform: translateX(-50%); background: var(--text); color: #fff; border-radius: 12px; padding: 10px 12px 10px 16px;
    font-size: 13px; z-index: 300; display: none; align-items: center; gap: 12px; max-width: calc(100% - 24px); box-shadow: 0 8px 24px rgba(0,0,0,.25); }
  .ux-toast.show { display: flex; }
  .ux-toast { width: min(92vw, 440px); box-sizing: border-box; }
  .ux-toast span { flex: 1; min-width: 0; }
  .ux-toast button { background: #fff; color: var(--text); padding: 6px 12px; font-size: 13px; border-radius: 8px; flex: none; }
  .toast { top: auto; bottom: calc(84px + env(safe-area-inset-bottom)); transform: translateX(-50%) translateY(20px); }
  .toast.show { transform: translateX(-50%) translateY(0); }
  .todo-day { font-size: 12px; font-weight: 800; color: var(--muted); margin: 10px 0 2px; }
  .todo-day.late { color: var(--danger); }
  .todo-empty { text-align: center; color: var(--muted); padding: 24px 8px; font-size: 14px; }
  .selection-bar { bottom: calc(80px + env(safe-area-inset-bottom)); }
  `;
  document.head.appendChild(s);
})();

// ---------- 元に戻せるお知らせ ----------
let uxToastTimer = null;
function uxToast(msg, label, fn) {
  let t = document.getElementById("uxToast");
  if (!t) {
    t = document.createElement("div");
    t.id = "uxToast"; t.className = "ux-toast";
    document.body.appendChild(t);
  }
  t.innerHTML = `<span></span>${label ? `<button type="button">${label}</button>` : ""}`;
  t.querySelector("span").textContent = msg;
  if (label) t.querySelector("button").addEventListener("click", () => { t.classList.remove("show"); fn && fn(); });
  t.classList.add("show");
  clearTimeout(uxToastTimer);
  uxToastTimer = setTimeout(() => t.classList.remove("show"), label ? 6000 : 2000);
}

// ---------- 同期の表示 ----------
let uxSyncState = "busy";
function uxSync(state) {
  uxSyncState = state;
  const p = document.getElementById("syncPill");
  if (!p) return;
  const off = !navigator.onLine;
  const map = { ok: ["✓ 同期済み", "ok"], busy: ["↻ 同期中", "busy"], err: ["⚠ 未送信", "err"], local: ["端末の控え", "err"] };
  const [text, cls] = off && state !== "ok" ? ["⚠ 電波なし", "err"] : (map[state] || map.ok);
  p.textContent = text;
  p.className = "sync-pill " + cls;
}
window.addEventListener("online", () => uxSync(uxSyncState));
window.addEventListener("offline", () => uxSync(uxSyncState));
function uxSyncNow() {
  uxSync("busy");
  const jobs = [];
  if (typeof booted !== "undefined" && booted) {
    if (dirty.selection) jobs.push(cloudPush("selection"));
    jobs.push(cloudRefresh());
  }
  if (typeof plusLoad === "function") jobs.push(plusLoad(true));
  Promise.allSettled(jobs).then(() => { if (!dirty.selection && booted) uxSync("ok"); });
}

// ---------- フェーズを押すだけで変える ----------
function uxPhaseColor(k) { return (phaseByKey[k] || PHASES[0]).color; }
function uxRenderPhaseChips() {
  const box = document.getElementById("phaseChips");
  const sel = document.getElementById("f_phase");
  if (!box || !sel) return;
  sel.style.display = "none";
  box.innerHTML = PHASES.map(p => `<button type="button" data-ph="${p.key}" class="${sel.value === p.key ? "on" : ""}" style="${sel.value === p.key ? `background:${p.color}` : ""}">${p.mark} ${p.label}</button>`).join("");
}
document.addEventListener("click", ev => {
  const b = ev.target.closest("#phaseChips [data-ph]");
  if (!b) return;
  document.getElementById("f_phase").value = b.dataset.ph;
  uxRenderPhaseChips();
});

function uxNextPhase(cur) {
  const i = UX_FLOW.indexOf(cur);
  if (i < 0 || i >= UX_FLOW.length - 1) return null;
  return UX_FLOW[i + 1];
}
function uxFailPhase(e) {
  return ["エントリー", "ES", "IS選考中"].includes(e.phase) && !/本選考|早期/.test(e.program || "") ? "IS落ち" : "不合格";
}
function uxSetPhase(id, phase) {
  const e = entries.find(x => x.id === id);
  if (!e || e.phase === phase) return;
  const before = e.phase;
  entries = entries.map(x => x.id === id ? { ...x, phase, updatedAt: Date.now() } : x);
  saveEntries(); renderAll();
  uxToast(`${e.company}:${phaseByKey[before]?.label || before} → ${phaseByKey[phase]?.label || phase}`, "元に戻す", () => {
    entries = entries.map(x => x.id === id ? { ...x, phase: before, updatedAt: Date.now() } : x);
    saveEntries(); renderAll();
  });
}
function uxSheet(html) {
  let m = document.getElementById("uxSheet");
  if (!m) {
    m = document.createElement("div");
    m.id = "uxSheet"; m.className = "modal-backdrop ux-sheet";
    m.innerHTML = `<div class="modal"></div>`;
    m.addEventListener("click", ev => { if (ev.target === m || ev.target.closest("[data-sheet-close],[data-plus-open]")) m.classList.remove("open"); });
    document.body.appendChild(m);
  }
  m.querySelector(".modal").innerHTML = html + `<button type="button" class="secondary sheet-close" data-sheet-close>閉じる</button>`;
  m.classList.add("open");
  return m;
}
function uxOpenPhaseSheet(id) {
  const e = entries.find(x => x.id === id);
  if (!e) return;
  const next = uxNextPhase(e.phase);
  const fail = uxFailPhase(e);
  uxSheet(`
    <div class="sheet-title">${escapeHtml(e.company)}${e.program ? ` <small style="color:var(--primary);font-weight:600">${escapeHtml(e.program)}</small>` : ""}</div>
    <div class="sheet-sub">今:${escapeHtml(phaseByKey[e.phase]?.label || e.phase)}。押すとすぐ変わります(あとで元に戻せます)</div>
    <div class="sheet-main">
      ${next ? `<button type="button" class="pass" data-set-phase="${next}">✓ 通過<br><small>${escapeHtml(phaseByKey[next].label)}へ</small></button>` : `<button type="button" class="pass" disabled>✓ 通過</button>`}
      <button type="button" class="fail" data-set-phase="${fail}">× 落ちた<br><small>${fail}</small></button>
      <button type="button" class="decline" data-set-phase="辞退">− 辞退</button>
    </div>
    <div class="sheet-sub" style="margin-bottom:6px">ほかのフェーズにする</div>
    <div class="sheet-grid">${PHASES.map(p => `<button type="button" data-set-phase="${p.key}" class="${e.phase === p.key ? "on" : ""}" style="${e.phase === p.key ? `background:${p.color}` : ""}">${p.mark} ${p.label}</button>`).join("")}</div>
    <button type="button" class="secondary" style="width:100%;margin-top:12px" data-plus-open="${e.id}">くわしく見る・直す ›</button>`).dataset.entry = id;
}
function uxOpenMypageSheet(id) {
  const e = entries.find(x => x.id === id);
  if (!e) return;
  uxSheet(`<div class="sheet-title">🔑 ${escapeHtml(e.company)}</div><div class="sheet-sub">押すとコピーされます</div>${typeof plusPeekHtml === "function" ? plusPeekHtml(e, e.company) : ""}`);
}
document.addEventListener("click", ev => {
  const t = ev.target.closest("[data-phase-sheet],[data-mypage-sheet],[data-set-phase]");
  if (!t) return;
  ev.stopPropagation();
  if (t.dataset.phaseSheet) uxOpenPhaseSheet(t.dataset.phaseSheet);
  else if (t.dataset.mypageSheet) uxOpenMypageSheet(t.dataset.mypageSheet);
  else {
    const m = document.getElementById("uxSheet");
    uxSetPhase(m.dataset.entry, t.dataset.setPhase);
    m.classList.remove("open");
  }
}, true);

// ---------- 日付の近道(今日・明日・3日後・1週間後) ----------
function uxDateStr(add) {
  const d = new Date(); d.setDate(d.getDate() + add);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
document.querySelectorAll(".date-quick").forEach(box => {
  box.innerHTML = [["今日", 0], ["明日", 1], ["3日後", 3], ["1週間後", 7]].map(([l, n]) => `<button type="button" data-add="${n}">${l}</button>`).join("")
    + `<button type="button" class="clear" data-add="clear">消す</button>`;
  box.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const input = document.getElementById(box.dataset.for);
    const time = document.getElementById(box.dataset.for + "Time");
    if (b.dataset.add === "clear") { input.value = ""; if (time) time.value = ""; return; }
    input.value = uxDateStr(parseInt(b.dataset.add, 10));
    if (time && !time.value) time.value = "23:59";   // 締切はたいてい23:59
  });
});

// ---------- 会社名を打ったら、もう登録済みの会社を見せる(重複を作らない) ----------
function uxDupHint() {
  const box = document.getElementById("companyDupHint");
  if (!box) return;
  const name = document.getElementById("f_company").value.trim();
  if (editingId || name.length < 2) { box.innerHTML = ""; return; }
  const hit = (typeof companySearch !== "undefined" ? companySearch.filter(entries, name, x => x.company, x => x.reading) : entries.filter(x => normalizeCompanyName(x.company) === normalizeCompanyName(name))).slice(0, 4);
  box.innerHTML = hit.length ? `<div class="dup-box"><span>もう登録されています。開くならこちら:</span>${hit.map(x => `<button type="button" data-dup-open="${x.id}">▶ ${escapeHtml(x.company)}${x.program ? `(${escapeHtml(x.program)})` : ""}・${escapeHtml(phaseByKey[x.phase]?.label || x.phase)}</button>`).join("")}<span style="color:var(--muted)">別のコースに出すなら、そのまま下の「コース」を入れて保存</span></div>` : "";
}
document.getElementById("f_company").addEventListener("input", () => {
  uxDupHint();
  // 業界が空なら会社名から自動で入れる
  const ind = document.getElementById("f_industry");
  if (!ind.value || ind.dataset.auto === "1") { const g = guessIndustry(document.getElementById("f_company").value); ind.value = g; ind.dataset.auto = g ? "1" : ""; }
});
document.addEventListener("click", ev => {
  const b = ev.target.closest("[data-dup-open]");
  if (!b) return;
  closeModal();
  openModal(b.dataset.dupOpen);
});

// マイページ欄の「開く」「コピー」
document.getElementById("mypageOpenBtn").addEventListener("click", () => {
  const u = document.getElementById("f_mypageUrl").value.trim();
  if (/^https?:\/\//i.test(u)) window.open(u, "_blank", "noopener"); else uxToast("URLが入っていません");
});
document.getElementById("idCopyBtn").addEventListener("click", async () => {
  const v = document.getElementById("f_mypageId").value.trim();
  if (!v) { uxToast("IDが入っていません"); return; }
  if (await copyToClipboard(v)) uxToast("IDをコピーしました"); else showCopyFallback(v);
});

// ---------- スマホの「戻る」で画面を閉じる ----------
// どの画面(モーダル)でも、開いたら履歴を1つ積み、戻るで閉じる。ふつうに閉じたら積んだ分を戻す
let uxOpenCount = 0, uxIgnorePop = 0;
function uxOpenModals() { return [...document.querySelectorAll(".modal-backdrop.open")]; }
function uxCloseTop() {
  const list = uxOpenModals();
  const top = list[list.length - 1];
  if (!top) return false;
  if (top.id === "modal") requestCloseModal(false);
  else if (top.id === "plusEsModal" && typeof plusCloseEsModal === "function") plusCloseEsModal();
  else if (top.id === "plusNoteModal") document.getElementById("pn_close").click();
  else top.classList.remove("open");
  return true;
}
new MutationObserver(() => {
  const n = uxOpenModals().length;
  const was = uxOpenCount;
  uxOpenCount = n;
  try {
    if (n > was) { for (let i = was; i < n; i++) history.pushState({ ux: 1 }, ""); }
    else if (n < was && !uxClosingByPop && history.state && history.state.ux) { const k = was - n; uxIgnorePop += k; history.go(-k); }
  } catch (_) {}
}).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"] });
let uxClosingByPop = false;
window.addEventListener("popstate", () => {
  if (uxIgnorePop > 0) { uxIgnorePop--; return; }
  if (!uxOpenModals().length) return;
  uxClosingByPop = true;
  const closed = uxCloseTop();
  setTimeout(() => {
    uxClosingByPop = false;
    const n = uxOpenModals().length;
    // 閉じられなかった(書きかけの確認で残した)ときは、また積み直す
    if (closed && n >= uxOpenCount) try { history.pushState({ ux: 1 }, ""); } catch (_) {}
    uxOpenCount = n;
  }, 0);
});
function uxPushBack() {}   // 古い呼び出し口(いまは上の見張りが自動でやる)

// ---------- キーボード ----------
document.addEventListener("keydown", ev => {
  const typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "");
  if (ev.key === "Escape" && !document.getElementById("imgViewerModal").classList.contains("open")) { if (uxCloseTop()) ev.preventDefault(); }
  if (ev.key === "/" && !typing && !uxOpenModals().length) { ev.preventDefault(); document.getElementById("searchInput").focus(); }
  if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter" && document.getElementById("modal").classList.contains("open")) { ev.preventDefault(); saveFromModal(); }
});

// ---------- 下のタブ・その他のメニュー ----------
document.getElementById("menuRefreshBtn").addEventListener("click", () => { document.getElementById("menu").classList.remove("open"); uxSyncNow(); });
document.getElementById("syncPill").addEventListener("click", uxSyncNow);
document.getElementById("menuKeyBtn").addEventListener("click", () => {
  document.getElementById("menu").classList.remove("open");
  const v = prompt("合言葉(家計簿・じぶんノートと同じ)。リンクを貼ってもOK");
  if (!v) return;
  const m = v.match(/[#&]k=([^&\s]+)/);
  const key = m ? decodeURIComponent(m[1]) : v.trim();
  try { localStorage.setItem("shukatsu:key", key); } catch {}
  location.reload();
});
document.getElementById("menuVer").textContent = "版 " + UX_VER;
document.querySelectorAll(".tab-btn").forEach(b => b.addEventListener("click", () => {
  try { localStorage.setItem("shukatsu:tab", b.dataset.tab); } catch {}
  window.scrollTo(0, 0);
}));

// やることの件数(期限切れ+今日+明日)を下のタブとアイコンに出す
function uxTodoCount() {
  if (typeof plusReady === "undefined" || !plusReady) return 0;
  const end = new Date(); end.setHours(0, 0, 0, 0); end.setDate(end.getDate() + 2);
  const lim = end.getTime();
  const { overdue } = plusCheckItems();
  const card = plusCardDues().filter(c => !c.done && new Date(c.due_at).getTime() < lim && new Date(c.due_at).getTime() >= Date.now() - 86400000);
  const logs = plusOpenLogs(plus.log).filter(l => { const t = new Date(l.due_at).getTime(); return t < lim && t >= Date.now() - 86400000; });
  return overdue.length + card.length + logs.length;
}
function uxAfterRender() {
  const n = uxTodoCount();
  const b = document.getElementById("navTodoBadge");
  if (b) { b.textContent = n > 99 ? "99+" : String(n); b.classList.toggle("on", n > 0); }
  try { if (navigator.setAppBadge) { n ? navigator.setAppBadge(n) : navigator.clearAppBadge(); } } catch {}
  uxSync(uxSyncState);
}

// 最初に出すタブ:前に見ていたタブ(はじめては「やること」)
(function uxStartTab() {
  let t = "todo";
  try { t = localStorage.getItem("shukatsu:tab") || "todo"; } catch {}
  if (!["todo", "main", "es"].includes(t)) t = "todo";
  if (/(?:^#|&)e=/.test(location.hash)) t = "main";
  currentTab = t;
  renderAll();
})();
