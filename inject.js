/**
 * 注入到创作者中心「页面上下文(MAIN world)」，patch fetch / XMLHttpRequest，
 * 捕获页面自己发出的数据接口的 JSON 响应，通过 window.postMessage 交给 content.js。
 *
 * 只捕获「像数据接口」的 JSON 响应(URL 命中关键词)，避免把静态资源/埋点也带上。
 * 抓到什么先全量带回系统(payload 原文)，等真实结构看清楚再在后端精细解析。
 */
(function () {
  if (window.__dyLedgerHooked) return;
  window.__dyLedgerHooked = true;

  // 像「数据接口」的 URL 关键词。
  // 创作者中心:播放/粉丝/作品/看板等;千川:投放报表/计划/素材/人群;抖店:货款/结算/账单/资金。
  var KEY = /aweme|creator|janus|\/data|statistic|overview|item|fans|profile|analy|kanban|board|core|trends|insight|gauge|metric|report|promotion|material|audience|fund|finance|bill|settle|balance|wallet|cost|qianchuan|reconcil|account_overview/i;

  // 评论/评价类接口（独立通道，单独打标 kind:"review"，不混进经营数据 KEY）。
  // 自家=抖店评价管理(fxg.jinritemai)；竞品=抖音商品详情页评论区。先宽松匹配，联调后按真实接口收窄。
  var REVIEW_KEY = /comment|review|reputation|\brate\b|feedback|评价|eval|shop_score|product_comment|aweme\/v\d+\/comment|item_comment|sku_rate|goods_eval/i;

  function report(url, text) {
    try {
      if (!text || text.length < 2) return;
      var t = text.trim();
      if (t.charAt(0) !== "{" && t.charAt(0) !== "[") return; // 只要 JSON
      var u = String(url);
      var host = location.host;
      // 评论通道优先：命中评论类接口 → kind:"review"
      if (REVIEW_KEY.test(u)) {
        var scope = /fxg\.jinritemai|sycm|seller|shop\.jinritemai|\/shop\//i.test(host + " " + u) ? "own" : "competitor";
        window.postMessage(
          { __dyLedger: true, kind: "review", scope: scope, url: u, site: host, payload: text.slice(0, 200000), at: new Date().toISOString() },
          "*"
        );
        return;
      }
      // 经营数据通道
      if (!KEY.test(u)) return;
      window.postMessage(
        { __dyLedger: true, url: u, site: host, payload: text.slice(0, 200000), at: new Date().toISOString() },
        "*"
      );
    } catch (e) {}
  }

  // —— patch fetch ——
  var origFetch = window.fetch;
  if (origFetch) {
    window.fetch = function () {
      var args = arguments;
      return origFetch.apply(this, args).then(function (resp) {
        try {
          var u = (resp && resp.url) || (typeof args[0] === "string" ? args[0] : args[0] && args[0].url) || "";
          resp
            .clone()
            .text()
            .then(function (txt) {
              report(u, txt);
            })
            .catch(function () {});
        } catch (e) {}
        return resp;
      });
    };
  }

  // —— patch XMLHttpRequest ——
  var oOpen = XMLHttpRequest.prototype.open;
  var oSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__dyUrl = url;
    return oOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    var self = this;
    this.addEventListener("load", function () {
      try {
        var rt = self.responseType;
        if (rt === "" || rt === "text") {
          report(self.__dyUrl || "", self.responseText);
        } else if (rt === "json" && self.response) {
          report(self.__dyUrl || "", JSON.stringify(self.response));
        }
      } catch (e) {}
    });
    return oSend.apply(this, arguments);
  };

  console.log("[抖音经营数据采集器] 已挂载 @ " + location.host + "，开始监听后台数据接口(创作者中心/千川/抖店)…");
})();
