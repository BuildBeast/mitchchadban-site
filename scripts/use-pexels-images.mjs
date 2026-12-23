// Replaces the site's stock images with Pexels photos listed in pexels-images.json.
// Run from the project root: node scripts/use-pexels-images.mjs
// 1. Downloads every photo to public/images/pexels/. 2. Only if all succeed, updates src/.
// Safe to run again: photos already downloaded are skipped.
import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const list = JSON.parse(await readFile(path.join(root, 'scripts/pexels-images.json'), 'utf8'));
const W = 1200, H = 800;
await mkdir(path.join(root, 'public/images/pexels'), { recursive: true });

const isJpeg = (b) => b.length > 5000 && b[0] === 0xff && b[1] === 0xd8;
async function get(item) {
  const file = path.join(root, 'public', item.file);
  try { if (isJpeg(await readFile(file))) return true; } catch {}
  const url = `https://images.pexels.com/photos/${item.id}/pexels-photo-${item.id}.jpeg?auto=compress&cs=tinysrgb&fm=jpg&fit=crop&w=${W}&h=${H}&dpr=1`;
  for (let n = 1; n <= 3; n++) {
    try {
      const r = await fetch(url);
      const b = Buffer.from(await r.arrayBuffer());
      if (r.ok && isJpeg(b)) { await writeFile(file, b); return true; }
    } catch {}
    await new Promise((r) => setTimeout(r, 1000 * n));
  }
  return false;
}

const failed = [];
for (let i = 0; i < list.length; i += 4) {
  const group = list.slice(i, i + 4);
  const ok = await Promise.all(group.map(get));
  ok.forEach((v, k) => { if (!v) failed.push(group[k].id); });
  process.stdout.write(`\rDownloaded ${Math.min(i + 4, list.length)}/${list.length}`);
}
console.log();
if (failed.length) {
  console.error(`Could not download: ${failed.join(', ')}. No pages were changed. Run the command again.`);
  process.exit(1);
}

async function walk(dir) {
  const out = [];
  for (const n of await readdir(dir)) {
    const p = path.join(dir, n);
    if ((await stat(p)).isDirectory()) out.push(...(await walk(p)));
    else if (/\.(astro|ts|js|mjs|json|md|mdx|css|html)$/.test(n)) out.push(p);
  }
  return out;
}
let pages = 0, tags = 0;
for (const file of await walk(path.join(root, 'src'))) {
  const before = await readFile(file, 'utf8');
  let t = before;
  const es = /\b(?:lang|locale)=\\?["']es/.test(t) || /inLanguage\\?"\s*:\s*\\?"es/.test(t);
  for (const m of list) {
    if (!m.old || !t.includes(m.old)) continue;
    const alt = es ? m.es : m.en;
    t = t.replace(/<img\b[^>]*>/g, (tag) => {
      if (!tag.includes(m.old)) return tag;
      tags++;
      return tag.replace(m.old, m.file)
        .replace(/(\salt=)(\\?")[\s\S]*?\2/, (_, a, q) => a + q + alt + q)
        .replace(/(\swidth=\\?")\d+/, `$1${W}`).replace(/(\sheight=\\?")\d+/, `$1${H}`);
    });
    if (t.includes(`image="${m.old}"`)) {
      tags++;
      t = t.replace(/(\simageAlt=)"[^"]*"/, (_, a) => `${a}"${alt}"`)
        .replace(/(\simageWidth=\{)\d+/, `$1${W}`).replace(/(\simageHeight=\{)\d+/, `$1${H}`);
    }
    t = t.split(m.old).join(m.file);
  }
  if (t !== before) { await writeFile(file, t); pages++; }
}
console.log(`Updated ${tags} images across ${pages} files. Now run: npm run dev`);
