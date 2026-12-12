#!/usr/bin/env node
// Zero-dependency static server for local dev: node tools/serve.js [port]  (default 8090)
// Sends the same security headers as deploy/nginx.conf so CSP problems show up locally.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.argv[2]) || 8090;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav'
};

// Keep in sync with deploy/nginx.conf.
const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' https://www.googletagmanager.com https://*.clarity.ms https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https://*.google-analytics.com https://*.googletagmanager.com https://*.clarity.ms https://c.bing.com; connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://*.clarity.ms https://c.bing.com https://cloudflareinsights.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  'Cache-Control': 'no-cache'
};

function send(res, code, body, type) {
  res.writeHead(code, Object.assign({ 'Content-Type': type || 'text/plain; charset=utf-8' }, HEADERS));
  res.end(body);
}

const server = http.createServer((req, res) => {
  const t0 = Date.now();
  const done = (code) => console.log(`${code} ${req.method} ${req.url} ${Date.now() - t0}ms`);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'Method Not Allowed');
    return done(405);
  }
  let rel;
  try {
    rel = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
  } catch (e) {
    send(res, 400, 'Bad Request');
    return done(400);
  }
  if (rel.indexOf('\0') !== -1 || rel.split(/[\\/]/).some((seg) => seg === '..' || seg.startsWith('.'))) {
    send(res, 403, 'Forbidden');
    return done(403);
  }
  let file = path.join(ROOT, rel);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
    send(res, 403, 'Forbidden');
    return done(403);
  }
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) {
      file = path.join(file, 'index.html');
    }
    fs.readFile(file, (err2, data) => {
      if (err2) {
        send(res, 404, 'Not Found');
        return done(404);
      }
      const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, Object.assign({ 'Content-Type': type, 'Content-Length': data.length }, HEADERS));
      res.end(req.method === 'HEAD' ? undefined : data);
      done(200);
    });
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Sprout Rush dev server: http://localhost:${PORT}/  (Ctrl+C to stop)`);
});
