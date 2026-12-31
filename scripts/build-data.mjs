// 只读取已完整采集的快照。校验通过后一次性替换图鉴。
import { fileURLToPath } from 'node:url';
import { readJSON, writeAtomic } from './data-io.mjs';
import { IP_LIST, allIPs, readAutoIPs } from './ips.mjs';
import { makeProducts, selectSeries, slugify, variant } from './catalog-rules.mjs';
import { banners, prepareImages } from './catalog-images.mjs';
import { checkCatalog } from './check-catalog.mjs';
import { printQueue, storyQueue } from './stories.mjs';

const RAW_FILE = 'data/official/raw.json';
const OUT = 'src/content/generated/catalog.json';
const REPORT = 'data/reports/latest.json';

// ───────── 自动收录 IP 的主题色 ─────────
function hexToHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}

/** 由产品图主色推算一套柔和的展厅配色 */
function themeFrom(hex = '#c9c4bd') {
  let [h, s] = hexToHsl(hex);
  // 主色接近灰色时没有可靠的色相，改用暖灰
  if (s < 0.08) [h, s] = [30, 0.12];
  const sat = Math.min(Math.max(s, 0.2), 0.6);
  return {
    bg: hslToHex(h, Math.min(sat, 0.42), 0.93),
    surface: hslToHex(h, Math.min(sat, 0.35), 0.975),
    accent: hslToHex(h, Math.max(sat, 0.45), 0.4),
    ink: hslToHex(h, 0.3, 0.13),
    glow: [hslToHex(h, 0.65, 0.82), hslToHex((h + 40) % 360, 0.55, 0.85)],
  };
}

function assemble(raw, prev, selected, ipMap, auto, manifest) {
  const oldSeries = new Map([...prev.series, ...(prev.legacySeries ?? [])].map((s) => [s.id, s]));
  const oldProducts = new Map();
  for (const p of [...prev.products, ...(prev.legacyProducts ?? [])]) {
    if (!oldProducts.has(p.seriesId)) oldProducts.set(p.seriesId, []);
    oldProducts.get(p.seriesId).push(p);
  }
  const series = [];
  const products = [];
  for (const s of selected) {
    const { p, item, ip, category, f, releaseDate, releaseText, releaseAt } = s;
    const id = Number(p.id);
    const gallery = banners(p, item).map((u) => manifest[u]);
    if (!gallery[0]) throw new Error(`商品 ${id} 缺少封面`);
    const items = makeProducts(s, gallery, manifest, oldProducts.get(id) ?? []);
    products.push(...items);
    series.push({
      id,
      slug: oldSeries.get(id)?.slug ?? `${id}-${slugify(p.title) || 'series'}`,
      ip,
      title: p.title.replace(/\s+/g, ' ').trim(),
      category, releaseDate, releaseText, releaseAt,
      listedAt: item.upTime ?? 0,
      designer: f.designer && !/^pop\s*mart$/i.test(f.designer) ? f.designer : undefined,
      size: f.size ?? f.height,
      material: f.material ?? f['main material'],
      cover: gallery[0],
      gallery,
      products: items.map((i) => i.slug),
      secretCount: items.filter((i) => i.isSecret).length,
      boxesPerSet: Number(p.desc.match(/whole set contains\s+(\d+)/i)?.[1]) || undefined,
      officialUrl: p.url,
    });
  }

  // 误收周边、被替换的款式等只保留直达页，不进入新图鉴、统计和搜索。
  const active = new Set(series.map((s) => s.id));
  const activeSlugs = new Set(products.map((p) => p.slug));
  const legacySeries = [...oldSeries.values()].filter((s) => !active.has(s.id)).map((s) => ({ ...s, legacy: true }));
  const legacyProducts = [...oldProducts.values()].flat().filter((p) => !activeSlugs.has(p.slug)).map((p) => ({ ...p, legacy: true }));
  const collections = {};
  for (const [o, ip] of ipMap) {
    const c = raw.collections[o];
    collections[ip] = { desc: c.desc ?? '', banner: manifest[c.mainImagePc], bannerMobile: manifest[c.mainImage] };
  }
  const manual = new Set(IP_LIST.map(([o]) => o));
  const autoIps = auto.filter((a) => !manual.has(a.official)).map((a) => ({
    slug: a.slug,
    officialSlug: a.official,
    name: raw.collections[a.official].name?.trim() || a.name,
    addedAt: a.addedAt,
    theme: themeFrom(series.find((s) => s.ip === a.slug)?.cover.color ?? collections[a.slug]?.banner?.color),
  }));
  return { generatedAt: raw.fetchedAt, series, products, collections, autoIps, legacySeries, legacyProducts };
}

function audit(catalog, prev, rows, selected, queue) {
  const oldSeries = new Map(prev.series.map((s) => [s.id, s]));
  const oldProducts = new Map(prev.products.map((p) => [p.slug, p]));
  const changes = { hiddenChanges: [], added: [], updated: [], moved: [], addedProducts: [], updatedProducts: [], retired: [], retiredProducts: [] };
  const review = [];
  for (const [i, s] of catalog.series.entries()) {
    const old = oldSeries.get(s.id);
    if (!old) changes.added.push(s.id);
    else if (JSON.stringify(s) !== JSON.stringify(old)) changes.updated.push(s.id);
    if (old && old.ip !== s.ip) changes.moved.push({ id: s.id, from: old.ip, to: s.ip });
    const flag = (note) => review.push({ id: s.id, title: s.title, note, url: s.officialUrl });
    if (!s.products.length) flag('官网未列出具体款式');
    if (s.products.length && s.boxesPerSet > s.products.length) flag('整盒数量高于官网列出的款式数');
    if (s.releaseText && !s.releaseDate) flag(`无法确定发售日期 ${s.releaseText}`);
    for (const toy of selected[i].toys) {
      if (!toy.url) flag(`官网单款图缺失 ${toy.name}`);
      if (variant(toy).conflict) flag(`隐藏标记需复核 ${toy.name} (type=${toy.type})`);
    }
  }
  for (const p of catalog.products) {
    const old = oldProducts.get(p.slug);
    if (!old) changes.addedProducts.push(p.slug);
    else if (JSON.stringify(p) !== JSON.stringify(old)) {
      changes.updatedProducts.push(p.slug);
      if (p.isSecret !== old.isSecret) changes.hiddenChanges.push({ slug: p.slug, name: p.name, isSecret: p.isSecret });
    }
  }
  changes.retired = catalog.legacySeries.filter((s) => oldSeries.has(s.id)).map((s) => s.id);
  changes.retiredProducts = catalog.legacyProducts.filter((p) => oldProducts.has(p.slug)).map((p) => p.slug);
  const ownership = rows.filter((r) => r.groups.length && !r.groups.includes(r.ip));
  for (const r of ownership) {
    review.push({ id: r.id, title: r.title, note: `品牌归属 ${r.ip} 与官网合集 ${r.groups.join('、')} 不一致`, url: `https://www.popmart.com/us/products/${r.id}` });
  }
  const status = (name) => rows.filter((r) => r.status === name).length;
  const stats = {
    ips: Object.keys(catalog.collections).length,
    official: status('listed') + status('excluded'),
    included: status('listed'), excluded: status('excluded'), history: status('history'),
    series: catalog.series.length, products: catalog.products.length,
    secrets: catalog.products.filter((p) => p.isSecret).length,
    missingImages: catalog.products.filter((p) => p.imagePending).length,
    missingVariants: catalog.series.filter((s) => !s.products.length).length,
  };
  return { generatedAt: catalog.generatedAt, stats, changes, pendingStories: queue.pending, review, rows };
}

export async function build(args = []) {
  const check = args.includes('--check');
  if (args.some((a) => !['--check', '--no-images', '--report'].includes(a))) throw new Error('未知生成参数');
  const raw = readJSON(RAW_FILE);
  const prev = readJSON(OUT, { series: [], products: [] });
  const auto = readAutoIPs();
  const ipMap = allIPs(auto);
  const { selected, rows } = selectSeries(raw, prev, ipMap);
  if (args.includes('--report')) {
    for (const r of rows) console.log(`[${r.ip}] ${r.category ?? '✗'} #${r.id} ${r.title} (${r.status})`);
    return;
  }
  const manifest = await prepareImages(selected, ipMap, raw.collections, check || args.includes('--no-images'));
  const catalog = assemble(raw, prev, selected, ipMap, auto, manifest);
  const images = checkCatalog(catalog, ipMap, prev);
  const changed = JSON.stringify(catalog) !== JSON.stringify(prev);
  const queue = storyQueue(auto);
  const report = audit(catalog, prev, rows, selected, queue);
  const { stats: s, review, changes: d } = report;
  console.log(`官网合集去重 ${s.official} 件，收录 ${s.included}，分类排除 ${s.excluded}，另保留历史系列 ${s.history} 个`);
  console.log(`✓ ${s.ips} 个 IP，${s.series} 个系列，${s.products} 款，含 ${s.secrets} 款隐藏，校验本地图片 ${images} 张`);
  console.log(`官网缺单款图 ${s.missingImages} 款，未列明款式 ${s.missingVariants} 个系列，复核提示共 ${review.length} 条`);
  if (check) {
    if (changed) throw new Error('图鉴与采集快照或 IP 清单不一致，请运行 pnpm data:build');
    console.log('✓ 图鉴、故事登记、来源格式和关联检查通过');
    printQueue(queue);
    return;
  }
  writeAtomic(REPORT, JSON.stringify(report, null, 2) + '\n');
  if (changed) writeAtomic(OUT, JSON.stringify(catalog));
  console.log(`\n── 本次更新 · 详见 ${REPORT} ──`);
  console.log(`新增系列 ${d.added.length} 个，更新 ${d.updated.length} 个，新增单品 ${d.addedProducts.length} 款，更新 ${d.updatedProducts.length} 款`);
  for (const s of catalog.series.filter((s) => d.added.includes(s.id))) console.log(`  + [${s.ip}] ${s.title}`);
  if (d.hiddenChanges.length) console.log(`修订已有单品的隐藏款标记 ${d.hiddenChanges.length} 处`);
  for (const s of d.moved) console.warn(`⚠ 系列 #${s.id} 归属变化 ${s.from} → ${s.to}`);
  if (d.retired.length || d.retiredProducts.length) console.warn(`⚠ 转为旧链接保留：系列 ${d.retired.length} 个，单品 ${d.retiredProducts.length} 款`);
  for (const a of catalog.autoIps) {
    if (!prev.autoIps?.some((p) => p.slug === a.slug)) {
      const count = catalog.series.filter((s) => s.ip === a.slug).length;
      console.log(`★ 新收录 IP：${a.name}（${count} 个系列，展厅故事待补充 → /ips/${a.slug}）`);
    }
  }
  if (!changed) console.log('图鉴内容没有变化。');
  printQueue(queue);
  const fresh = raw.officialCharacters?.filter((c) => !ipMap.some(([o]) => c.slug === o)) ?? [];
  if (fresh.length) console.warn(`⚠ 另有 ${fresh.map((c) => c.name).join('、')} 等待全量运行 pnpm data:update`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  build(process.argv.slice(2)).catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
