// 与网站使用同一份手写故事清单，顺序也是跨合集商品的归属优先级。
import { createJiti } from 'jiti';
import { readJSON } from './data-io.mjs';

const jiti = createJiti(import.meta.url);
export const { IPS: stories } = await jiti.import('../src/content/ips/index.ts');
export const IP_LIST = stories.map(({ officialSlug, slug, tier }) => [officialSlug, slug, tier]);
export const NON_IP_COLLECTIONS = new Set(['characters-all']);
export const AUTO_FILE = 'data/auto-ips.json';

export function readAutoIPs() {
  return readJSON(AUTO_FILE, []);
}

export function allIPs(auto = readAutoIPs(), manual = IP_LIST) {
  const result = [];
  const taken = new Set();
  const byOfficial = new Map();
  const add = ([official, slug, tier]) => {
    if (!/^[\w-]+$/.test(official ?? '') || !/^[a-z0-9-]+$/.test(slug ?? '') ||
        !['core', 'featured', 'rising'].includes(tier) || NON_IP_COLLECTIONS.has(official) ||
        byOfficial.has(official) || taken.has(slug)) {
      throw new Error(`IP 登记无效或重复：${official} → ${slug}`);
    }
    result.push([official, slug, tier]);
    byOfficial.set(official, slug);
    taken.add(slug);
  };
  manual.forEach(add);
  const seen = new Set();
  for (const a of auto) {
    if (seen.has(a.official) || !a.name?.trim()) throw new Error(`自动收录记录重复或缺少名称：${a.official}`);
    seen.add(a.official);
    if (!byOfficial.has(a.official)) add([a.official, a.slug, 'rising']);
    else if (byOfficial.get(a.official) !== a.slug) throw new Error(`补写故事须保留原网址 /ips/${a.slug}`);
  }
  return result;
}

/** 由官网合集 slug 生成本站 slug，避免与已有 IP 重名 */
export function siteSlugFor(official, taken) {
  let slug = official.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'ip';
  while (taken.has(slug)) slug += '-ip';
  return slug;
}
