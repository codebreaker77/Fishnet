import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import worker from '../public/_worker.js/index.js';

const root = resolve(fileURLToPath(new URL('../public/', import.meta.url)));
const port = Number(process.env.FISHNET_PORT || 8788);
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', png: 'image/png',
  woff2: 'font/woff2' };
createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(incoming.url, 'http://' + incoming.headers.host);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      const abort = new AbortController();
      outgoing.on('close', () => abort.abort());
      const method = incoming.method;
      const request = new Request(url, {
        method, headers: incoming.headers, signal: abort.signal,
        ...(!['GET', 'HEAD'].includes(method) && { body: Readable.toWeb(incoming), duplex: 'half' })
      });
      const result = await worker.fetch(request, process.env);
      outgoing.writeHead(result.status, Object.fromEntries(result.headers));
      if (result.body) Readable.fromWeb(result.body).on('error', () => outgoing.destroy()).pipe(outgoing);
      else outgoing.end();
      return;
    }
    const requested = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    const path = resolve(root, '.' + requested);
    const privateWorker = resolve(root, '_worker.js');
    const type = types[path.split('.').pop()];
    if (!type || !path.startsWith(root + sep) ||
        path.toLowerCase().startsWith(privateWorker.toLowerCase() + sep)) {
      outgoing.writeHead(404).end();
      return;
    }
    const content = await readFile(path);
    outgoing.writeHead(200, { 'Content-Type': type }).end(content);
  } catch (error) {
    outgoing.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
}).listen(port, '127.0.0.1', () => console.log('Fishnet — http://127.0.0.1:' + port));
