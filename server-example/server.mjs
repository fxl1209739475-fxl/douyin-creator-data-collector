// 最小本地接收器示例 —— 让插件不依赖任何系统也能独立跑起来
// 用法：node server.mjs [端口] [token]
//   例：node server.mjs 8000 my-secret-token
// 收到的数据按类型追加写入 ./data/*.jsonl，随时可用 Excel/脚本二次处理
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.argv[2]) || 8000;
const TOKEN = process.argv[3] || "demo-token";
const DATA = path.join(process.cwd(), "data");
fs.mkdirSync(DATA, { recursive: true });

const save = (file, obj) =>
  fs.appendFileSync(path.join(DATA, file), JSON.stringify({ ...obj, received_at: new Date().toISOString() }) + "\n");

const server = http.createServer((req, res) => {
  const ok = (body) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
  const deny = (code, msg) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: msg })); };

  if (req.method !== "POST") return deny(404, "not found");
  if (req.headers["x-ingest-token"] !== TOKEN) return deny(403, "token 无效");

  let raw = "";
  req.on("data", (c) => { raw += c; if (raw.length > 30_000_000) req.destroy(); });
  req.on("end", () => {
    let body;
    try { body = JSON.parse(raw); } catch { return deny(400, "bad json"); }

    if (req.url === "/api/self-data/ingest") {
      save(`selfdata-${body.kind || "unknown"}.jsonl`, body);
      console.log(`✔ 经营数据 kind=${body.kind} 来自 ${body.source_url?.slice(0, 60)}`);
      return ok({ saved: true });
    }
    if (req.url === "/api/reviews/ingest") {
      save("reviews.jsonl", body);
      console.log(`✔ 评价数据 site=${body.site} 来自 ${body.source_url?.slice(0, 60)}`);
      return ok({ saved: true });
    }
    return deny(404, "unknown path");
  });
});

server.listen(PORT, () => {
  console.log(`🚀 本地接收器已启动  http://localhost:${PORT}`);
  console.log(`   token: ${TOKEN}`);
  console.log(`   数据落盘: ${DATA}/*.jsonl`);
  console.log(`   把上面的地址和 token 填进插件弹窗即可开始采集`);
});
