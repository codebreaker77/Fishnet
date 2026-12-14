import { cp, access } from 'node:fs/promises';

for (const file of ['index.html', 'assets/coast.webp', 'assets/fisher.webp', 'assets/fish.webp']) {
  await access(new URL('../public/' + file, import.meta.url));
}
await cp(new URL('../public/', import.meta.url), new URL('../dist/', import.meta.url), { recursive: true });
