const $ = (id) => document.getElementById(id);
const DEFAULT_BASE = "http://localhost:8000";
const MODE_IDS = { creator: "m-creator", qianchuan: "m-qianchuan", review: "m-review" };
const MODE_LABEL = { creator: "作品", qianchuan: "千川", review: "评论" };

function getModes() {
  const m = {};
  for (const k in MODE_IDS) m[k] = $(MODE_IDS[k]).checked;
  return m;
}
function setRunningUI(running) {
  $("startbtn").textContent = running ? "■ 停止采集" : "▶ 开始采集";
  $("startbtn").style.background = running ? "#7f1d1d" : "#0d2f24";
  $("startbtn").style.color = running ? "#fca5a5" : "#34d399";
  for (const k in MODE_IDS) $(MODE_IDS[k]).disabled = running; // 运行时锁定选择
}
function renderStatus(st, running) {
  if (!running) { $("status").textContent = "○ 未开始 — 勾选要扒的，点「开始采集」"; return; }
  const counts = (st && st.counts) || {};
  const modes = getModes();
  const parts = [];
  for (const k in MODE_IDS) if (modes[k]) parts.push(MODE_LABEL[k] + " " + (counts[k] || 0));
  $("status").textContent = "● 采集中 · " + (parts.join(" / ") || "等页面数据…") + (st && st.last ? "\n" + st.last : "");
}

function platformOf(url) {
  url = url || "";
  if (/creator\.douyin/.test(url)) return "抖音 · 创作者中心";
  if (/qianchuan\.jinritemai/.test(url)) return "巨量千川";
  if (/fxg\.jinritemai/.test(url)) return "抖店 · 评价管理";
  if (/haohuo\.jinritemai/.test(url)) return "抖音 · 商品页";
  if (/taobao\.com|tmall\.(com|hk)/.test(url)) return "淘宝 / 天猫";
  if (/localhost|127\.0\.0\.1/.test(url)) return "系统页面（不是采集页）";
  return "未识别（请去支持的平台页面）";
}
async function showPlatform() {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    $("platform").textContent = "📍 当前页面：" + platformOf(tabs && tabs[0] && tabs[0].url);
  } catch (e) { $("platform").textContent = "📍 当前页面：—"; }
}

async function load() {
  const s = await chrome.storage.local.get(["base", "token", "modes", "running", "__status"]);
  showPlatform();
  $("base").value = s.base || DEFAULT_BASE;
  $("token").value = s.token || "";
  const modes = s.modes || {};
  for (const k in MODE_IDS) $(MODE_IDS[k]).checked = !!modes[k];
  setRunningUI(!!s.running);
  renderStatus(s.__status, !!s.running);
}

// 勾选变化即存（未运行时可改）
Object.values(MODE_IDS).forEach((id) =>
  $(id).addEventListener("change", () => chrome.storage.local.set({ modes: getModes() }))
);

$("startbtn").onclick = async () => {
  const s = await chrome.storage.local.get(["running"]);
  const running = !s.running;
  if (running) {
    const modes = getModes();
    if (!modes.creator && !modes.qianchuan && !modes.review) { $("status").textContent = "请先勾选至少一个采集对象"; return; }
    if (!$("token").value.trim()) { $("status").textContent = "请先填 token，并点「保存配置」"; return; }
    await chrome.storage.local.set({ running: true, modes });
    chrome.runtime.sendMessage({ type: "reset-counts" }); // 清零计数，开始新一轮
  } else {
    await chrome.storage.local.set({ running: false });
  }
  setRunningUI(running);
  renderStatus(null, running);
};

$("save").onclick = async () => {
  const base = ($("base").value || DEFAULT_BASE).trim().replace(/\/$/, "");
  await chrome.storage.local.set({ base, token: $("token").value.trim() });
  $("status").textContent = "已保存配置";
};

$("test").onclick = async () => {
  const base = ($("base").value || DEFAULT_BASE).trim().replace(/\/$/, "");
  const token = $("token").value.trim();
  if (!token) { $("status").textContent = "请先填 token"; return; }
  $("status").textContent = "测试中…";
  try {
    const r = await fetch(base + "/api/self-data/ingest", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Ingest-Token": token },
      body: JSON.stringify({ kind: "test", source_url: "popup-test", payload: { hello: "from-plugin" } }),
    });
    if (r.ok) { const j = await r.json().catch(() => ({})); $("status").textContent = j.saved ? "✅ 连接成功，可以开始采集了" : "连接通了，但未入库（检查 token）"; }
    else { $("status").textContent = "❌ HTTP " + r.status + (r.status === 403 ? "：token 无效" : ""); }
  } catch (e) { $("status").textContent = "❌ 连不上系统：" + e.message; }
};

// 运行时轮询刷新计数
setInterval(async () => {
  const s = await chrome.storage.local.get(["running", "__status"]);
  if (s.running) renderStatus(s.__status, true);
}, 1500);

load();
