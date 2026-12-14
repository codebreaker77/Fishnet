import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { search, recheck, health } from '../server/api.js';

const root = resolve(fileURLToPath(new URL('../public/', import.meta.url)));
const port = Number(process.env.FISHNET_PORT || 8788);
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', png: 'image/png' };
const routes = new Map([['/api/search', search], ['/api/recheck', recheck]]);

createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(incoming.url, 'http://' + incoming.headers.host);
    if (url.pathname === '/api/health' && incoming.method === 'GET') {
      const result = health({ env: process.env });
      outgoing.writeHead(result.status, Object.fromEntries(result.headers)).end(await result.text());
      return;
    }
    const handler = routes.get(url.pathname);
    if (handler && incoming.method === 'POST') {
      const abort = new AbortController();
      outgoing.on('close', () => abort.abort());
      const result = await handler({
        request: new Request(url, {
          method: 'POST', headers: incoming.headers, body: Readable.toWeb(incoming), duplex: 'half',
          signal: abort.signal
        }),
        env: process.env
      });
      outgoing.writeHead(result.status, Object.fromEntries(result.headers));
      if (result.body) Readable.fromWeb(result.body).on('error', () => outgoing.destroy()).pipe(outgoing);
      else outgoing.end();
      return;
    }
    const path = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
    const type = types[path.split('.').pop()];
    if (!type || !path.startsWith(root + sep)) {
      outgoing.writeHead(404).end();
      return;
    }
    const content = await readFile(path);
    outgoing.writeHead(200, { 'Content-Type': type }).end(content);
  } catch (error) {
    outgoing.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
}).listen(port, '127.0.0.1', () => console.log('Fishnet — http://127.0.0.1:' + port));
