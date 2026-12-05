import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import handler from './api/triage.js';

const assets = new Map([
  ['/', ['public/index.html', 'text/html']],
  ['/rules.js', ['public/rules.js', 'text/javascript']],
  ['/queue.js', ['public/queue.js', 'text/javascript']],
  ['/demo.js', ['public/demo.js', 'text/javascript']],
  ['/remal.js', ['public/remal.js', 'text/javascript']],
  ['/i18n.js', ['public/i18n.js', 'text/javascript']],
  ['/map.js', ['public/map.js', 'text/javascript']],
  ['/app.js', ['public/app.js', 'text/javascript']],
  ['/style.css', ['public/style.css', 'text/css']],
]);

createServer(async (req, res) => {
  res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/api/triage') {
    res.status = code => { res.statusCode = code; return res; };
    res.json = body => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    };
    if (req.method === 'POST') {
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 32_000) return res.status(413).json({ error: 'Request too large.' });
      }
      try { req.body = JSON.parse(body); }
      catch { return res.status(400).json({ error: 'Invalid request.' }); }
    }
    return handler(req, res);
  }
  const asset = assets.get(path);
  if (!asset || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404).end();
    return;
  }
  res.setHeader('Content-Type', asset[1] + '; charset=utf-8');
  res.end(req.method === 'HEAD' ? undefined : await readFile(new URL(asset[0], import.meta.url)));
}).listen(process.env.PORT || 3000, process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1', () => {
  console.log('Triage desk at http://127.0.0.1:' + (process.env.PORT || 3000));
});
