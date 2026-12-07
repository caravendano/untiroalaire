import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const root = path.resolve("dist");
const port = Number(process.env.PORT || 4321);

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function resolveFile(urlPath) {
  let rel = decodeURIComponent(urlPath.split("?")[0]);
  if (rel.includes("\0")) return null;
  rel = rel.replace(/^\/+/, "");
  if (rel === "") rel = "index.html";
  let file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root)) return null;
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    file = path.join(file, "index.html");
  } else if (!path.extname(file)) {
    const asDir = path.join(file, "index.html");
    if (fs.existsSync(asDir)) file = asDir;
  }
  if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return null;
  return file;
}

const server = http.createServer((req, res) => {
  const file = resolveFile(req.url || "/");
  if (!file) {
    const missing = path.join(root, "404.html");
    res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
    res.end(fs.existsSync(missing) ? fs.readFileSync(missing) : "Not found");
    return;
  }
  const ext = path.extname(file).toLowerCase();
  const type = file.endsWith("feed.xml")
    ? "application/rss+xml; charset=utf-8"
    : (types[ext] || "application/octet-stream");
  res.writeHead(200, { "Content-Type": type });
  res.end(fs.readFileSync(file));
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Preview at http://127.0.0.1:${port}`);
});
