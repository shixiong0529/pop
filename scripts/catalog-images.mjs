import fs from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { readJSON, writeAtomic } from './data-io.mjs';

const MANIFEST = 'data/images.json';
const IMG_DIR = 'public/images/catalog';

// ───────── 图片 ─────────
function ossUrl(url, width) {
  const base = url.split('?')[0];
  return `${base}?x-oss-process=image/resize,w_${width}/quality,q_86/format,webp`;
}

async function processImage(manifest, origin, ip, width) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || (!url.hostname.endsWith('.popmart.com') && url.hostname !== 'prod-global-static.oss-us-east-1.aliyuncs.com')) {
    throw new Error(`请核对新的图片来源 ${origin}`);
  }
  const hash = crypto.createHash('md5').update(origin).digest('hex').slice(0, 14);
  const rel = `${IMG_DIR}/${ip}/${hash}.webp`;
  let buf;
  if (existsSync(rel) && statSync(rel).size > 0) {
    buf = await fs.readFile(rel);
  } else {
    for (let i = 0; i < 3; i++) {
      try {
        const res = await fetch(ossUrl(origin, width), { signal: AbortSignal.timeout(30000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        buf = await sharp(Buffer.from(await res.arrayBuffer())).webp({ quality: 84 }).toBuffer();
        break;
      } catch (err) {
        if (i === 2) {
          console.warn(`  ! 下载失败 ${origin}: ${err.message}`);
          return null;
        }
        await new Promise((r) => setTimeout(r, 1200 * (i + 1)));
      }
    }

    await fs.mkdir(path.dirname(rel), { recursive: true });
    writeAtomic(rel, buf);
  }
  const img = sharp(buf);
  const meta = await img.metadata();
  const { dominant } = await img.stats();
  const tiny = await sharp(buf).resize(16, 16, { fit: 'inside' }).webp({ quality: 45 }).toBuffer();
  const hex = '#' + [dominant.r, dominant.g, dominant.b].map((v) => v.toString(16).padStart(2, '0')).join('');
  const asset = {
    src: '/' + rel.replace(/^public\//, ''),
    w: meta.width,
    h: meta.height,
    blur: `data:image/webp;base64,${tiny.toString('base64')}`,
    color: hex,
    origin,
  };
  manifest[origin] = asset;
  return asset;
}

async function pool(items, size, fn) {
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: size }, worker));
}

export function banners(p, item) {
  return (p.banners.length ? p.banners : [item.coverImg]).filter(Boolean).slice(0, 6);
}

export function available(asset) {
  return asset && /^\/images\/catalog\/[a-z0-9-]+\/[a-f0-9]+\.webp$/.test(asset.src)
    && statSync('public' + asset.src, { throwIfNoEntry: false })?.size > 0;
}

export async function prepareImages(selected, ipMap, collections, offline) {
  const manifest = readJSON(MANIFEST, {});
  const jobs = new Map();
  function want(origin, ip, width) {
    if (!origin || available(manifest[origin]) || jobs.get(origin)?.width >= width) return;
    if (manifest[origin]) delete manifest[origin];
    jobs.set(origin, { origin, ip, width });
  }
  for (const { p, ip, item, toys } of selected) {
    for (const u of banners(p, item)) want(u, ip, 1600);
    for (const t of toys) want(t.url, ip, 1100);
  }
  for (const [o, ip] of ipMap) {
    want(collections[o].mainImagePc, ip, 2400);
    want(collections[o].mainImage, ip, 1500);
  }
  const todo = [...jobs.values()];
  if (!todo.length) return manifest;
  if (offline) throw new Error(`本地缺少 ${todo.length} 张图片，请联网运行 pnpm data:build`);
  console.log(`需要补齐 ${todo.length} 张图片`);
  let done = 0;
  const failed = [];
  await pool(todo, 6, async ({ origin, ip, width }) => {
    try {
      if (!await processImage(manifest, origin, ip, width)) failed.push(origin);
    } catch (err) {
      failed.push(origin);
      console.warn(err.message);
    }
    if (++done % 50 === 0) {
      console.log(`  图片 ${done}/${todo.length}`);
      writeAtomic(MANIFEST, JSON.stringify(manifest));
    }
  });
  writeAtomic(MANIFEST, JSON.stringify(manifest));
  if (failed.length) throw new Error(`${failed.length} 张图片未能处理，保留原图鉴，重跑 pnpm data:build 续传。\n${failed.join('\n')}`);
  return manifest;
}
