// 自动登记是历史记录，是否补写以网站实际加载的故事为准。
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { allIPs, readAutoIPs, stories } from './ips.mjs';
import { readJSON } from './data-io.mjs';

export function storyQueue(auto, manual = stories) {
  const byOfficial = new Map(manual.map((ip) => [ip.officialSlug, ip]));
  const pending = auto.filter((a) => !byOfficial.has(a.official));
  const samples = manual.filter((ip) => ip.verification === 'sample');
  return { pending, samples };
}

export function checkStories(catalog, manual = stories) {
  const owners = new Map(catalog.series.map((s) => [s.id, s.ip]));
  const items = new Map(catalog.products.map((p) => [p.slug, p.ip]));
  for (const ip of manual) {
    const fail = (msg) => { throw new Error(`故事 ${ip.slug}：${msg}`); };
    if (!['verified', 'partial', 'sample'].includes(ip.verification)) fail('核实状态无效');
    if (![ip.name, ip.epithet, ip.intro, ip.tagline, ip.artist.name, ip.artist.bio].every((x) => x?.trim())) fail('基础资料为空');
    for (const key of ['origin', 'world', 'personality']) {
      const lines = ip.story[key];
      if (!lines?.length || lines.some((s) => !s.trim() || /TODO/.test(s))) fail(`请补全 ${key} 章节`);
    }
    if (ip.verification === 'verified' && /待核实|待补充/.test(JSON.stringify(ip))) fail('仍有待核实内容');
    const urls = new Set();
    if (!ip.sources.length) fail('缺少资料来源');
    for (const s of ip.sources) {
      if (!s.title?.trim() || !URL.canParse(s.url) || !/^https?:$/.test(new URL(s.url).protocol)) fail('来源标题或链接无效');
      if (urls.has(s.url)) fail(`来源重复 ${s.url}`);
      urls.add(s.url);
    }
    for (const m of ip.milestones) {
      if (!m.source || !urls.has(m.source.url)) fail(`请将里程碑「${m.title}」的出处列入来源`);
    }
    if (ip.coverSeries != null && owners.get(ip.coverSeries) !== ip.slug) fail('封面系列不存在或归属不符');
    for (const c of ip.characters ?? []) {
      if (c.seriesId != null && owners.get(c.seriesId) !== ip.slug) fail(`${c.name} 的系列引用无效`);
      if (c.productSlug && items.get(c.productSlug) !== ip.slug) fail(`${c.name} 的单品引用无效`);
    }
  }
}

export function printQueue(queue) {
  if (queue.pending.length) {
    console.log('待补写的自动收录 IP：');
    for (const a of queue.pending) console.log(`  ${a.name} → pnpm data:stories ${a.slug} --draft`);
  } else console.log('自动收录 IP 的故事均已登记。');
  if (queue.samples.length) console.log(`已有手写示例待核实：${queue.samples.map((ip) => ip.name).join('、')}`);
}

export function draftStory(a) {
  const slug = a.slug;
  const file = `src/content/ips/${slug}.ts`;
  const symbol = 'story' + slug.split('-').map((v) => v.charAt(0).toUpperCase() + v.slice(1)).join('');
  const content = {
    slug, officialSlug: a.officialSlug, name: a.name,
    epithet: '', tagline: '', intro: '', tier: 'rising', moods: [], keywords: [],
    artist: { name: '待核实', bio: '' },
    theme: a.theme,
    story: { origin: ['TODO'], world: ['TODO'], personality: ['TODO'] },
    milestones: [],
    sources: [{ title: `POP MART US · ${a.name} 合集页`, url: `https://www.popmart.com/us/collection/${a.officialSlug}`, kind: 'official' }],
    verification: 'sample',
  };
  const source = `import type { IPContent } from "@/lib/types";\n\nexport const ${symbol}: IPContent = ${JSON.stringify(content, null, 2)};\n`;
  fs.writeFileSync(file, source, { flag: 'wx' });
  console.log(`已生成 ${file}。核实并填写后在 src/content/ips/index.ts 导入 ${symbol}，加入 IPS 数组。\n运行 pnpm data:build 和 pnpm data:check 检查。`);
}

function main(args) {
  const auto = readAutoIPs();
  allIPs(auto);
  const catalog = readJSON('src/content/generated/catalog.json');
  checkStories(catalog);
  const queue = storyQueue(auto);
  const slug = args.find((s) => !s.startsWith('--'));
  if (!slug && !args.length) return printQueue(queue);
  if (!slug || args.some((arg) => arg !== slug && arg !== '--draft')) throw new Error('用法：pnpm data:stories [本站 slug] [--draft]');
  const ip = stories.find((s) => s.slug === slug) ?? catalog.autoIps.find((s) => s.slug === slug);
  if (!ip) throw new Error('找不到该 IP。请核对本站 slug，并先运行 pnpm data:build');
  const url = `https://www.popmart.com/us/collection/${ip.officialSlug}`;
  console.log(`${ip.name} · /ips/${slug} · ${ip.verification ?? '待补写'}\n${url}\n官网简介：${catalog.collections[slug]?.desc || '未提供'}`);
  for (const s of catalog.series.filter((s) => s.ip === slug)) {
    console.log(`  #${s.id} ${s.title} · ${s.releaseDate ?? '发售日期未提供'} · ${s.officialUrl}`);
  }
  console.log('核实创作者、起源、世界观、性格与里程碑。优先查官网和创作者访谈，逐项记录出处。上架日期不能证明首次亮相，品牌署名不能证明个人作者。');
  if (args.includes('--draft')) {
    if (!queue.pending.some((a) => a.slug === slug)) throw new Error('已有手写故事，请直接核对原稿');
    draftStory(ip);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (err) {
    console.error(err.code === 'EEXIST' ? `${err.path} 已存在，原稿未覆盖。` : err.message);
    process.exitCode = 1;
  }
}
