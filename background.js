/**
 * background service worker：收到 content.js 转来的捕获数据后，带「上报 token」
 * POST 到系统 /api/self-data/ingest。background 的 fetch 不受网页 CORS 限制
 * （host_permissions 已声明系统地址）。
 *
 * 做了节流去重：同一接口 URL + 同样长度的响应，5 秒内不重复上报，避免刷屏。
 */
const DEFAULTS = { base: "http://localhost:8000", token: "", running: false, modes: { creator: false, qianchuan: false, review: false } };
let status = { ok: 0, fail: 0, last: "等待数据…", counts: { creator: 0, qianchuan: 0, review: 0 } };
const recent = new Map(); // url -> {len, ts}

async function cfg() {
  const s = await chrome.storage.local.get(["base", "token", "running", "modes"]);
  return Object.assign({}, DEFAULTS, s);
}

function dedup(url, len) {
  const now = Date.now();
  const prev = recent.get(url);
  if (prev && prev.len === len && now - prev.ts < 5000) return true;
  recent.set(url, { len, ts: now });
  if (recent.size > 200) recent.clear();
  return false;
}

function guessKind(u) {
  const m = String(u).match(/aweme|creator|janus|data|statistic|overview|item|fans|profile|analy|kanban|board|core|trends|insight|metric|report|promotion|material|audience|fund|finance|bill|settle|balance|wallet|cost/i);
  return m ? m[0].toLowerCase() : "data";
}

// 按域名/接口判断数据来源：creator=创作者中心经营数据；qianchuan=千川投放；doudian=抖店(货款结算)
function guessSource(u, site) {
  const s = String(site || "") + " " + String(u || "");
  if (/qianchuan/i.test(s)) return "qianchuan";
  if (/fxg\.jinritemai|doudian|\/shop\/|settle|reconcil|fund|bill|货款/i.test(s)) return "doudian";
  if (/creator\.douyin/i.test(s)) return "creator";
  return "other";
}

async function handle(msg, tabId) {
  const c = await cfg();
  if (!c.running) { status.last = "○ 未开始（在插件里点「开始采集」）"; return; }
  if (!c.token) { status.last = "⚠️ 未填上报 token"; return; }
  const modes = c.modes || {};
  if (dedup(msg.url, (msg.payload || "").length)) return;
  // —— 评论/评价数据 → reviews 端点（需勾「商品评论」）——
  if (msg.kind === "review") {
    if (!modes.review) return;
    const scope = msg.scope || "competitor";
    const j = await postIngest(c, "/api/reviews/ingest",
      { scope, source_url: msg.url, site: msg.site, payload: msg.payload, captured_at: msg.at },
      "评论·" + (scope === "own" ? "自家" : "竞品"));
    if (j && j.saved) status.counts.review += j.saved;
    // 把「去重后真正入库几条」回传给页面悬浮面板，实时累加
    if (tabId && j && (j.saved || j.parsed)) {
      try { chrome.tabs.sendMessage(tabId, { type: "review-progress", saved: j.saved, parsed: j.parsed, scope }); } catch (e) {}
    }
    return;
  }
  // —— 经营数据：作品=creator / 千川=qianchuan（按勾选过滤）——
  const kind = guessKind(msg.url);
  const source = guessSource(msg.url, msg.site);
  const mode = source === "qianchuan" ? "qianchuan" : "creator"; // creator/doudian/other 归「作品/经营」
  if (!modes[mode]) return;
  const j = await postIngest(c, "/api/self-data/ingest",
    { kind, source, source_url: msg.url, payload: msg.payload, captured_at: msg.at },
    source + "/" + kind);
  if (j && j.saved) status.counts[mode] += 1;
}

// 统一上报（经营 / 评论共用），按返回更新状态条，返回后端响应 j（含 parsed/saved）
async function postIngest(c, path, body, label) {
  let result = null;
  try {
    const r = await fetch(c.base.replace(/\/$/, "") + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Ingest-Token": c.token },
      body: JSON.stringify(body),
    });
    if (r.ok) {
      const j = await r.json().catch(() => ({}));
      result = j;
      if (j && (j.saved || j.parsed)) {
        status.ok++;
        const extra = j.parsed != null ? "（解析 " + j.parsed + " 条）" : "";
        status.last = "✅ 上报 " + label + extra + " @ " + new Date().toLocaleTimeString();
      } else { status.last = "（已收到但未入库：" + label + "）"; }
    } else if (r.status === 403 || r.status === 401) {
      status.fail++; status.last = "❌ token 无效，请到系统重新生成";
    } else {
      status.fail++; status.last = "❌ HTTP " + r.status;
    }
  } catch (e) {
    status.fail++; status.last = "❌ 连不上系统：" + (e && e.message);
  }
  chrome.storage.local.set({ __status: status });
  return result;
}

// 导出评论 CSV（面板「导出」按钮触发）：带 token 拉系统导出，回传文本给页面下载
async function exportReviews(send) {
  const c = await cfg();
  if (!c.token) { send({ error: "未配置 token" }); return; }
  try {
    const r = await fetch(c.base.replace(/\/$/, "") + "/api/reviews/export.csv", { headers: { "X-Ingest-Token": c.token } });
    if (!r.ok) { send({ error: "HTTP " + r.status }); return; }
    send({ csv: await r.text() });
  } catch (e) { send({ error: (e && e.message) || "网络错误" }); }
}

chrome.runtime.onMessage.addListener((msg, sender, send) => {
  if (msg && msg.type === "dy-capture") { handle(msg, sender.tab && sender.tab.id); return false; }
  if (msg && msg.type === "get-status") { send(status); return true; }
  if (msg && msg.type === "export-reviews") { exportReviews(send); return true; }
  if (msg && msg.type === "reset-counts") { status = { ok: 0, fail: 0, last: "● 开始采集…", counts: { creator: 0, qianchuan: 0, review: 0 } }; return false; }
  return false;
});
