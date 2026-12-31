import { available } from './catalog-images.mjs';
import { checkStories } from './stories.mjs';

// 生成前检查双向链接和图片，避免图鉴中出现找不到的单品、重复地址或无法渲染的 IP。
export function checkCatalog(catalog, ipMap, prev, manual) {
  const ips = new Set(ipMap.map(([, slug]) => slug));
  const ids = new Set();
  const urls = new Set();
  const slugs = new Map();
  const linked = new Set();
  const checked = new Set();
  const image = (asset) => {
    if (!asset?.src || !(asset.w > 0 && asset.h > 0)) throw new Error('图片信息不完整');
    if (checked.has(asset.src)) return;
    if (!available(asset)) throw new Error(`本地图片缺失 ${asset.src}`);
    checked.add(asset.src);
  };
  for (const ip of ips) {
    const c = catalog.collections[ip];
    if (!c) throw new Error(`合集缺失 ${ip}`);
    if (c.banner) image(c.banner);
    if (c.bannerMobile) image(c.bannerMobile);
  }
  for (const p of [...catalog.products, ...catalog.legacyProducts]) {
    if (!p.name?.trim() || !ips.has(p.ip) || !p.slug || slugs.has(p.slug)) throw new Error(`单品无效或重复 ${p.slug}`);
    slugs.set(p.slug, p);
    image(p.image);
  }
  for (const s of [...catalog.series, ...catalog.legacySeries]) {
    if (!ips.has(s.ip) || ids.has(s.id) || !s.slug || urls.has(s.slug)) throw new Error(`系列无效或重复 ${s.slug}`);
    ids.add(s.id);
    urls.add(s.slug);
    image(s.cover);
    s.gallery.forEach(image);
    let secrets = 0;
    for (const [i, slug] of s.products.entries()) {
      const p = slugs.get(slug);
      if (!p || p.ip !== s.ip || p.seriesId !== s.id || linked.has(slug) || p.index !== i + 1 || !!s.legacy !== !!p.legacy) {
        throw new Error(`系列 ${s.id} 的单品关联无效 ${slug}`);
      }
      linked.add(slug);
      if (p.isSecret) secrets++;
    }
    if (secrets !== s.secretCount) throw new Error(`系列 ${s.id} 隐藏款数量有误`);
  }
  for (const p of slugs.values()) {
    if (!ids.has(p.seriesId) || (!p.legacy && !linked.has(p.slug))) throw new Error(`单品缺少系列 ${p.slug}`);
  }
  for (const s of [...prev.series, ...(prev.legacySeries ?? [])]) {
    if (!urls.has(s.slug)) throw new Error(`原系列链接丢失 ${s.slug}`);
  }
  for (const p of [...prev.products, ...(prev.legacyProducts ?? [])]) {
    if (!slugs.has(p.slug)) throw new Error(`原单品链接丢失 ${p.slug}`);
  }
  for (const ip of Object.keys(prev.collections ?? {})) {
    if (!ips.has(ip)) throw new Error(`原展厅链接丢失 /ips/${ip}`);
  }
  checkStories(catalog, manual);
  return checked.size;
}
