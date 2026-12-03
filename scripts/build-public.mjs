import { cp, mkdir, readdir } from 'node:fs/promises';

await mkdir('public/api/example', { recursive: true });
await cp('web', 'public', { recursive: true });
for (const file of ['fittings.mjs', 'pipe-catalog.mjs', 'fluid-catalog.mjs', 'orifice-sizing.mjs']) {
  await cp(file, `public/${file}`);
}
await cp('node_modules/pdf-lib/dist/pdf-lib.esm.min.js', 'public/pdf-lib.mjs');
for (const file of await readdir('models')) {
  if (file.endsWith('.json')) await cp(`models/${file}`, `public/api/example/${file}`);
}
await cp('models/six-pipe-loop.json', 'public/api/example.json');
console.log('Built public/ for Vercel deployment.');
