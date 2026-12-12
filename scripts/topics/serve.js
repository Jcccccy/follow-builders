// Run directly from a checkout. Only the public app modules and feed are served.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { bundledFeeds, fetchFeeds } from './feeds.js';
import { mergeFeeds } from './model.js';

const port = Number(process.env.PORT || 4786);
const files = new Set([
  'index.html',
  'style.css',
  'app.js',
  'ui.js',
  'camera.svg',
  'brief.js',
  'model.js',
  'feeds.js',
  'creators.js',
]);
const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml' };
const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  const path = req.url.split('?')[0].slice(1) || 'index.html';
  try {
    if (path === 'snapshot.json') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ groups: await bundledFeeds(), proxy: true }));
    } else if (path === 'current.json') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(mergeFeeds([], await fetchFeeds())));
    } else if (files.has(path)) {
      res.setHeader('Content-Type', types[path.split('.').pop()] + '; charset=utf-8');
      res.end(await readFile(new URL(path, import.meta.url)));
    } else res.writeHead(404).end();
  } catch {
    res.writeHead(500).end('读取失败');
  }
});
server.listen(port, '127.0.0.1', () => console.log('开拍  http://127.0.0.1:' + server.address().port));
