// 美国站公开页面，低频串行读取。默认复查列表变动的商品，并轮流复查旧详情。
import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { AUTO_FILE, NON_IP_COLLECTIONS, allIPs, readAutoIPs, siteSlugFor } from './ips.mjs';
import { readJSON, writeAtomic } from './data-io.mjs';
import { classify } from './catalog-rules.mjs';

const BASE = 'https://www.popmart.com/us';
const OUT = 'data/official/raw.json';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';

const CHECKS = 'data/.cache/checked.json';
const pendingFile = (id) => `data/.cache/pending/${id}.json`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function nextData(url, validate) {
  const tries = 3;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': UA, 'accept-language': 'en-US' },
        signal: AbortSignal.timeout(25000),
      });
      if (res.status === 429) throw new Error('HTTP 429，官网限流，请稍后重试', { cause: 429 });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      const m = html.match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/);
      if (!m) throw new Error('no __NEXT_DATA__');
      const props = JSON.parse(m[1]).props.pageProps;
      validate?.(props);
      return props;
    } catch (err) {
      if (i === tries - 1 || err.cause === 429) throw new Error(`${url}: ${err.message}`);
      await sleep(1500 * (i + 1));
    }
  }
}

export async function scrapeCollection(slug) {
  let first;
  const items = [];
  const seenPages = new Set();
  // 官网会调整每页条数。total 包含活动入口，须在过滤之前按实际收到的条数判断是否翻页。
  for (let page = 1; ; page++) {
    if (page > 1) await sleep(300);
    const pp = await nextData(`${BASE}/collection/${slug}?page=${page}`, (props) => {
      const raw = props.serverCollectionRaw;
      if (!Number.isSafeInteger(raw?.total) || raw.total < 0) throw new Error('官网未返回有效的合集总数');
      const current = props.serverRequestParams?.page;
      if (current != null && Number(current) !== page) throw new Error(`官网返回了第 ${current} 页`);
      if (first && raw.total !== first.serverCollectionRaw.total) throw new Error('采集期间合集总数发生变化');
      if (raw.total === 0 && raw.productData === null) return;
      if (!Array.isArray(raw.productData) || (raw.total > 0 && !raw.productData.length)) {
        throw new Error(`合集分页数据不完整（已收到 ${items.length}/${raw.total} 条）`);
      }
    });
    const signature = JSON.stringify(pp.serverCollectionRaw.productData?.map((p) => [p.itemType, p.id]));
    if (seenPages.has(signature)) throw new Error(`${slug} 第 ${page} 页商品重复，停止采集`);
    seenPages.add(signature);
    first ??= pp;
    items.push(...(pp.serverCollectionRaw.productData ?? []));
    if (items.length >= pp.serverCollectionRaw.total) break;
  }

  const raw = first.serverCollectionRaw;
  if (items.length !== raw.total) throw new Error(`${slug} 合集条数异常：收到 ${items.length}/${raw.total} 条`);

  // 商店/活动入口可能与真实商品同 ID（例如 9），先排除入口，再按商品 ID 去重。
  const products = new Map();
  for (const item of items) {
    if (item.itemType != null ? Number(item.itemType) !== 0 : !item.type) continue;
    if (!/^[1-9]\d*$/.test(item.id) || !item.title?.trim()) throw new Error(`${slug} 合集存在缺少编号或标题的商品`);
    products.set(String(item.id), item);
  }
  return {
    characters: readCharacters(first.serverNavData),
    slug,
    id: raw.id,
    name: raw.name,
    desc: raw.desc,
    mainImage: raw.mainImage,
    mainImagePc: raw.mainImagePc,
    seoDescription: first.seoDescription,
    total: raw.total,
    products: [...products.values()].map((p) => ({
      id: String(p.id),
      title: p.title,
      coverImg: p.coverImg || p.skus?.[0]?.mainImage || '',
      bannerImages: p.bannerImages ?? [],
      ...(p.upTime != null && { upTime: p.upTime }),
      brand: p.brand?.name ?? '',
      ...(p.type != null && { type: p.type }),
    })),
  };
}

export function readCharacters(nav) {
  const menu = (nav ?? []).find((n) => /^characters$/i.test(n.title?.trim() ?? ''));
  const unique = new Map();
  for (const entry of menu?.jsonData?.secondMenu ?? []) {
    const slug = entry.webUrl?.match(/\/collection\/([\w-]+)(?:[/?#]|$)/)?.[1];
    if (slug && !NON_IP_COLLECTIONS.has(slug) && entry.title?.trim()) {
      unique.set(slug, { name: entry.title.trim(), slug });
    }
  }
  return [...unique.values()];
}

export async function scrapeProduct(id) {
  const pp = await nextData(`${BASE}/products/${id}`, (props) => {
    const c = props.serverSeoData?.commonInfo;
    const actualId = c?.mainSpuID ?? c?.id;
    if (!c?.title?.trim() || (actualId != null && String(actualId) !== String(id))) throw new Error('商品详情缺失或编号不匹配');
    if (c.toys != null && (!Array.isArray(c.toys) || c.toys.some((t) => !t.name?.trim()))) {
      throw new Error('款式数据不完整');
    }
  });
  const c = pp.serverSeoData.commonInfo;
  return {
    id,
    title: c.title,
    desc: c.desc ?? '',
    banners: (c.banners ?? []).filter((b) => b.type === 'image' && b.url).map((b) => b.url),
    toys: (c.toys ?? []).map((t) => ({ name: t.name, type: t.type, url: t.url ?? '' })),
    brand: c.ipDesignerInfo?.brandName ?? '',
    designer: c.ipDesignerInfo?.designerName ?? '',
    url: `${BASE}/products/${id}`,
  };
}

function listings(collections) {
  return new Map(collections.flatMap((c) => c.products.map((p) => [String(p.id), p])));
}

// 合集卡片不包含款式，列表没有变化时也需要滚动复查。按商品去重，联名款只请求一次。
export function planDetails(previous, current, products, checked, limit, figurines = []) {
  const prior = listings(previous);
  const needed = [];
  const optional = [];
  for (const [id, item] of listings(current)) {
    const cached = products[id];
    if (!cached || !Array.isArray(cached.toys) || !Array.isArray(cached.banners) ||
        !isDeepStrictEqual(prior.get(id), item) || cached.title !== item.title) needed.push(item);
    else optional.push(item);
  }
  optional.sort((a, b) => (checked[a.id] ?? 0) - (checked[b.id] ?? 0) || Number(b.id) - Number(a.id));
  if (limit >= optional.length) return { needed, recheck: optional };
  // 优先复查潮玩，给未收录商品也留出轮查机会，避免一整批都是服装或配件。
  const priority = new Set(optional
    .filter((p) => classify(products[p.id], figurines.includes(String(p.id))))
    .slice(0, Math.floor(limit * 0.8)));
  const rest = optional.filter((p) => !priority.has(p)).slice(0, limit - priority.size);
  return { needed, recheck: [...priority, ...rest] };
}

export async function main(args = process.argv.slice(2)) {
  const only = [...new Set(args.filter((a) => !a.startsWith('--')))];
  const full = only.length === 0;
  const auto = readAutoIPs();
  const registered = allIPs(auto);
  const known = new Set(registered.map(([o]) => o));
  const queue = full ? [...known] : only;
  const invalid = args.filter((a) => !known.has(a) && a !== '--refresh' && !/^--recheck=\d+$/.test(a));
  if (invalid.length) throw new Error(`未知合集或参数：${invalid.join(' ')}。请使用官网合集 slug，例如 the-monsters`);
  const limit = args.includes('--refresh') ? Infinity : Number(args.find((a) => a.startsWith('--recheck='))?.split('=')[1] ?? 20);
  const db = readJSON(OUT, { fetchedAt: '', collections: {}, products: {} });
  const previous = queue.map((o) => db.collections[o]).filter(Boolean);
  const before = JSON.stringify(db);
  const fresh = [];
  let menu;
  for (const slug of queue) {
    if (slug !== queue[0]) await sleep(300);
    process.stdout.write(`• ${slug} … `);
    const { characters, ...col } = await scrapeCollection(slug);
    if (db.collections[slug]?.products.length && !col.products.length) {
      throw new Error(`${slug} 商品突然清空，保留上一次快照，请核对官网`);
    }
    db.collections[slug] = col;
    console.log(`${col.products.length} 件商品`);
    if (menu || !characters.length) continue;
    menu = characters;
    db.officialCharacters = menu;
    const taken = new Set(registered.map(([, s]) => s));
    for (const c of menu.filter((c) => !known.has(c.slug))) {
      if (!full) {
        console.warn(`⚠ 发现新 IP ${c.name}，全量运行 pnpm data:update 可自动收录`);
        continue;
      }
      const entry = { official: c.slug, slug: siteSlugFor(c.slug, taken), name: c.name, addedAt: new Date().toISOString().slice(0, 10) };
      taken.add(entry.slug);
      fresh.push(entry);
      queue.push(c.slug);
    }
  }
  if (full && !menu) throw new Error('未找到官网 CHARACTERS 菜单，无法核对新 IP，保留上一次快照');
  allIPs([...auto, ...fresh]);

  // 只用分类页确认角色合集中的商品，不把其它品牌带进图鉴。
  if (full) {
    const listed = listings(Object.values(db.collections));
    const ids = new Set();
    for (const slug of ['artist-figurine', 'figurines']) {
      await sleep(300);
      const category = await scrapeCollection(slug);
      if (!category.products.length) throw new Error(`官网分类 ${slug} 返回空列表，请核对页面`);
      for (const p of category.products) if (listed.has(p.id)) ids.add(p.id);
    }
    db.figurineIds = [...ids].sort((a, b) => Number(a) - Number(b));
    console.log(`手办分类交叉核对 ${ids.size} 件`);
  }

  const checked = readJSON(CHECKS, {});
  const { needed, recheck } = planDetails(previous, queue.map((o) => db.collections[o]), db.products, checked, limit, db.figurineIds);
  console.log(`新商品或列表有变动 ${needed.length} 条，复查旧详情 ${recheck.length} 条`);
  let resumed = 0;
  const changed = [];
  const plan = [...needed, ...recheck];
  for (const item of plan) {
    const id = String(item.id);
    let cached = readJSON(pendingFile(id), null);
    if (cached && isDeepStrictEqual(cached.item, item) && Date.now() - cached.at < 86400000) {
      resumed++;
    } else {
      await sleep(300);
      const detail = await scrapeProduct(id);
      if (db.products[id]?.toys?.length && !detail.toys.length) {
        throw new Error(`商品 ${id} 款式列表突然清空，保留上一次快照，请核对官网详情`);
      }
      cached = { item, detail, at: Date.now() };
      writeAtomic(pendingFile(id), JSON.stringify(cached));
    }
    const { detail, at } = cached;
    if (!isDeepStrictEqual(db.products[id], detail)) changed.push(id);
    db.products[id] = detail;
    checked[id] = at;
    console.log(`  ${id} ${detail.title}（款式 ${detail.toys.length}）`);
  }

  // 所有必要详情齐全后才替换快照。失败时，下次相同命令复用一天内的成功请求。
  if (JSON.stringify(db) !== before) {
    db.fetchedAt = new Date().toISOString();
    writeAtomic(OUT, JSON.stringify(db, null, 1));
  }
  if (fresh.length) writeAtomic(AUTO_FILE, JSON.stringify([...auto, ...fresh], null, 2) + '\n');
  writeAtomic(CHECKS, JSON.stringify(checked));
  for (const item of plan) fs.rmSync(pendingFile(item.id), { force: true });
  console.log(`✓ 采集完成，${queue.length} 个合集，续采复用 ${resumed} 条，详情变动 ${changed.length} 条`);
  for (const a of fresh) console.log(`  已登记 ${a.name} → /ips/${a.slug}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
