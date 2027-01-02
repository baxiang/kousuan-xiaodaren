#!/usr/bin/env node
/**
 * 数学小达人 HTTP 服务
 * 仅使用 Node.js 内置模块，无第三方依赖。
 *
 * 用法：
 *   node server.mjs                 # 监听 0.0.0.0:8787
 *   PORT=9000 node server.mjs       # 自定义端口
 *   HOST=127.0.0.1 node server.mjs  # 仅允许本机访问
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX_PATH = path.join(__dirname, 'index.html');
const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number.parseInt(process.env.PORT || '8787', 10);

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error(`无效的端口：${process.env.PORT}`);
  process.exit(1);
}

const COMMON_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'"
  ].join('; ')
};

function sendText(res, status, text, method, extraHeaders = {}) {
  const body = Buffer.from(text, 'utf8');
  res.writeHead(status, {
    ...COMMON_HEADERS,
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(method === 'HEAD' ? undefined : body);
}

async function handleRequest(req, res) {
  const method = req.method || 'GET';
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
  } catch {
    sendText(res, 400, 'Bad Request', method);
    return;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    sendText(res, 405, 'Method Not Allowed', method, { Allow: 'GET, HEAD' });
    return;
  }

  if (pathname === '/healthz') {
    const body = Buffer.from(JSON.stringify({
      status: 'ok',
      service: 'kousuan-xiaodaren',
      uptimeSeconds: Math.round(process.uptime())
    }), 'utf8');
    res.writeHead(200, {
      ...COMMON_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': body.length,
      'Cache-Control': 'no-store'
    });
    res.end(method === 'HEAD' ? undefined : body);
    return;
  }

  if (pathname === '/favicon.ico') {
    res.writeHead(204, { ...COMMON_HEADERS, 'Cache-Control': 'public, max-age=86400' });
    res.end();
    return;
  }

  if (pathname === '/' || pathname === '/index.html') {
    try {
      const html = await fs.readFile(INDEX_PATH);
      res.writeHead(200, {
        ...COMMON_HEADERS,
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': html.length,
        'Cache-Control': 'no-cache'
      });
      res.end(method === 'HEAD' ? undefined : html);
    } catch (error) {
      console.error('读取 index.html 失败：', error.message);
      sendText(res, 500, 'Internal Server Error', method);
    }
    return;
  }

  sendText(res, 404, '404 Not Found', method);
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    console.error('请求处理失败：', error);
    if (!res.headersSent) sendText(res, 500, 'Internal Server Error', req.method || 'GET');
    else res.end();
  });
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') console.error(`端口 ${PORT} 已被占用，请换一个端口：PORT=9000 node server.mjs`);
  else if (error.code === 'EACCES') console.error(`没有权限监听端口 ${PORT}，请使用大于 1024 的端口。`);
  else console.error('服务启动失败：', error);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const shownHost = HOST === '0.0.0.0' || HOST === '::' ? '127.0.0.1' : HOST;
  console.log(`数学小达人服务已启动（监听 ${HOST}:${PORT}）`);
  console.log(`  本机访问：http://${shownHost}:${PORT}/`);
  if (HOST === '0.0.0.0' || HOST === '::') {
    for (const interfaces of Object.values(os.networkInterfaces())) {
      for (const info of interfaces || []) {
        if (info.family === 'IPv4' && !info.internal) console.log(`  局域网访问：http://${info.address}:${PORT}/`);
      }
    }
  }
  console.log(`  健康检查：http://${shownHost}:${PORT}/healthz`);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`收到 ${signal}，正在关闭服务…`);
  server.close(() => process.exit(0));
  // 若有长连接未断开，最多等待 2 秒后退出
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
