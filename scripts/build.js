import { cp, access } from 'node:fs/promises';

for (const file of ['index.html', '_routes.json', '_worker.js/index.js', 'assets/coast.webp', 'assets/fisher.webp', 'assets/fish.webp',
  'assets/cast-fisher.webp', 'assets/cast-net.webp', 'assets/kelp.webp', 'assets/pixelify-sans.woff2']) {
  await access(new URL('../public/' + file, import.meta.url));
}
await cp(new URL('../public/', import.meta.url), new URL('../dist/', import.meta.url), { recursive: true });
