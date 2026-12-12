// Build a private, static copy with a dated offline fallback. No personal data in Git.
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fetchFeeds, bundledFeeds } from './feeds.js';
import { mergeFeeds } from './model.js';

const dir = resolve(process.argv[2] || 'topics-dist');
await mkdir(dir, { recursive: true });
for (const file of [
  'app.js',
  'ui.js',
  'brief.js',
  'creators.js',
  'feeds.js',
  'model.js',
  'index.html',
  'style.css',
  'camera.svg',
]) {
  await copyFile(new URL(file, import.meta.url), join(dir, file));
}
const online = await fetchFeeds();
const groups = mergeFeeds(await bundledFeeds(), online);
await writeFile(join(dir, 'snapshot.json'), JSON.stringify({ groups }));
for (const g of groups) console.log(g.platform, g.generatedAt, g.items.length, g.error || '');
