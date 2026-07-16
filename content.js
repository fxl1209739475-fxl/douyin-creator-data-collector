/**
 * content script(ISOLATED world)：
 *  1) 把 inject.js 捕获的数据转发给 background（采不采、采哪类由 popup 的「开始 + 勾选」控制，background 过滤）。
 *  2) 在评价/评论页注入悬浮采集面板：运行状态 + 实时计数 + 导出 + 关闭(收成小球，点小球重开)，可拖动记位置。
 */
(function () {
  var count = 0, lastScope = "";
  // 采集状态纯手动控制（点「开始/停止」），不自动重置 —— 避免淘宝等页面的操作误触发把采集状态弄没

  // —— 转发捕获数据（全部转发，由 background 按 running+modes 过滤）——
  window.addEventListener("message", function (ev) {
    if (ev.source !== window) return;
    var d = ev.data;
    if (!d || d.__dyLedger !== true) return;
    try {
      chrome.runtime.sendMessage({ type: "dy-capture", kind: d.kind, scope: d.scope, url: d.url, site: d.site, payload: d.payload, at: d.at });
    } catch (e) {}
  });

  // —— 评论进度回传 → 累加面板 ——
  chrome.runtime.onMessage.addListener(function (msg) {
    if (msg && msg.type === "review-progress") {
      count += (msg.saved != null ? msg.saved : msg.parsed) || 0;
      lastScope = msg.scope === "own" ? "自家" : "竞品";
      updatePanel();
    }
  });

  var panel = null, ball = null;
  function shouldShow() {
    var s = (location.host + " " + location.href).toLowerCase();
    return /fxg\.jinritemai|haohuo\.jinritemai|item\.taobao|detail\.tmall|\.taobao\.com|\.tmall\.com/.test(s) || /(eval|comment|review|rate|评价|评论)/.test(s);
  }
  function ensure() {
    if (!shouldShow() || !document.body) return;
    if (window.top !== window) return; // iframe 里不建面板（只主页面建；iframe 仍照常转发数据）
    if (!panel) buildPanel();
    if (!ball) buildBall();
    refreshState();
  }

  function buildPanel() {
    panel = document.createElement("div");
    panel.id = "dy-review-panel";
    panel.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647;width:214px;background:#1a1d27;color:#e2e8f0;border:1px solid #6366f1;border-radius:12px;font:13px -apple-system,'PingFang SC',sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.45);overflow:hidden";
    panel.innerHTML =
      '<div id="dyr-title" style="display:flex;align-items:center;justify-content:space-between;padding:9px 10px 8px;cursor:move;user-select:none;background:#23263a">' +
        '<span style="font-weight:600">🍪 评论采集 <span id="dyr-scope" style="font-size:11px;color:#94a3b8"></span></span>' +
        '<span style="display:flex;align-items:center;gap:7px"><span style="font-size:10px;color:#64748b">⠿拖</span><span id="dyr-close" title="收起" style="cursor:pointer;color:#94a3b8;font-size:17px;line-height:1">×</span></span>' +
      '</div>' +
      '<div style="padding:10px 14px 12px">' +
        '<div id="dyr-state" style="font-size:11px;margin-bottom:6px;color:#fbbf24">○ 未开始</div>' +
        '<div id="dyr-count" style="font-size:30px;font-weight:700;color:#34d399;line-height:1.1">0</div>' +
        '<div style="font-size:11px;color:#94a3b8;margin-bottom:10px">已抓评论 · 本轮（去重后）</div>' +
        '<button id="dyr-export" style="width:100%;padding:7px;border:none;border-radius:6px;background:#3730a3;color:#fff;cursor:pointer;font-size:12px">📥 导出表格</button>' +
        '<div style="font-size:10px;color:#64748b;margin-top:8px;line-height:1.5">开始后<b style="color:#fbbf24">翻页 / 往下滚评论</b>才抓得到（刷新页面会停止采集，需重新开始）。</div>' +
      '</div>';
    document.body.appendChild(panel);
    restorePos();
    enableDrag();
    panel.querySelector("#dyr-close").onclick = function () { panel.style.display = "none"; if (ball) ball.style.display = "flex"; };
    panel.querySelector("#dyr-export").onclick = doExport;
    updatePanel();
  }

  function buildBall() {
    ball = document.createElement("div");
    ball.id = "dy-review-ball";
    ball.title = "展开评论采集";
    ball.textContent = "🍪";
    ball.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:2147483647;width:46px;height:46px;border-radius:50%;background:#6366f1;color:#fff;display:none;align-items:center;justify-content:center;font-size:22px;cursor:pointer;box-shadow:0 6px 20px rgba(99,102,241,.5)";
    document.body.appendChild(ball);
    ball.onclick = function () { ball.style.display = "none"; if (panel) panel.style.display = "block"; };
  }

  // 运行状态（读 storage：running + modes.review）
  function refreshState() {
    if (!panel) return;
    chrome.storage.local.get(["running", "modes"], function (s) {
      var on = s.running && s.modes && s.modes.review;
      var el = panel.querySelector("#dyr-state");
      if (el) { el.textContent = on ? "● 采集中" : "○ 未开始（去插件勾「商品评论」点开始）"; el.style.color = on ? "#34d399" : "#fbbf24"; }
    });
  }
  chrome.storage.onChanged.addListener(refreshState);

  function updatePanel() {
    if (!panel) return;
    var c = panel.querySelector("#dyr-count"); if (c) c.textContent = count;
    var s = panel.querySelector("#dyr-scope"); if (s) s.textContent = lastScope ? "(" + lastScope + ")" : "";
  }

  // 拖拽 + 记位置（点×不触发拖拽）
  function enableDrag() {
    var titleEl = panel.querySelector("#dyr-title"), drag = false, dx = 0, dy = 0;
    titleEl.addEventListener("mousedown", function (e) {
      if (e.target && e.target.id === "dyr-close") return;
      drag = true;
      var r = panel.getBoundingClientRect();
      dx = e.clientX - r.left; dy = e.clientY - r.top;
      panel.style.right = "auto"; panel.style.bottom = "auto";
      panel.style.left = r.left + "px"; panel.style.top = r.top + "px";
      e.preventDefault();
    });
    document.addEventListener("mousemove", function (e) {
      if (!drag) return;
      var x = Math.max(0, Math.min(window.innerWidth - 60, e.clientX - dx));
      var y = Math.max(0, Math.min(window.innerHeight - 30, e.clientY - dy));
      panel.style.left = x + "px"; panel.style.top = y + "px";
    });
    document.addEventListener("mouseup", function () {
      if (!drag) return; drag = false;
      try { localStorage.setItem("dyr_pos", JSON.stringify({ left: parseInt(panel.style.left, 10), top: parseInt(panel.style.top, 10) })); } catch (e) {}
    });
  }
  function restorePos() {
    try {
      var p = JSON.parse(localStorage.getItem("dyr_pos") || "null");
      if (p && p.left != null) { panel.style.right = "auto"; panel.style.bottom = "auto"; panel.style.left = p.left + "px"; panel.style.top = p.top + "px"; }
    } catch (e) {}
  }

  function doExport() {
    var btn = panel && panel.querySelector("#dyr-export");
    if (btn) { btn.textContent = "导出中…"; btn.disabled = true; }
    chrome.runtime.sendMessage({ type: "export-reviews" }, function (resp) {
      if (btn) { btn.textContent = "📥 导出表格"; btn.disabled = false; }
      if (resp && resp.csv) {
        var blob = new Blob([resp.csv], { type: "text/csv;charset=utf-8" });
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "我的评论_" + new Date().toISOString().slice(0, 10) + ".csv";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
      } else {
        alert("导出失败：" + ((resp && resp.error) || "确认插件里系统地址/ token 配好"));
      }
    });
  }

  function tryInit() { try { ensure(); } catch (e) {} }
  if (document.body) tryInit();
  document.addEventListener("DOMContentLoaded", tryInit);
  setInterval(tryInit, 3000);
})();
