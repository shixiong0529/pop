// 商品名称前段常包含系列主题，后段才是品类和配色。保留完整品类段，避免把副标题当品类。
const ACCESSORY =
  /\b(bags?|backpack|handbag|case|cards?|cardholder|holder|breastpins?|brooch|crystal ball|hourglass|night ?light|hair tie|cups?|mugs?|lamp|light|blanket|pillow|cushion|slippers|hat|tumbler|bottle|glass|magnet|charger|phone|earphone|airpods|notebook|handbooks?|book|stickers?|mat|pad|badge|spray|fragrance|sachet|clip|opener|pouch|bundle|blocks?|album|frame|mirror|tray|container|cable|calendar|towel|umbrella|socks?|scarf|lanyard|sign|prop|diffuser|ornament|jewelry|necklace|bracelet|earrings?|shirt|tee|hoodie|poster|puzzle|rug|skateboard|painting|paper print|computer package|display box|purse)\b/i;

export function classify({ title, desc = '', toys = [] }, listedAsFigurine = false) {
  const t = title.normalize('NFKC');
  const part = t.split(/\bseries\b/i).at(-1).trim() || t;
  const type = part.replace(/plush hanging card/gi, 'plush');
  if (ACCESSORY.test(type)) return null;
  const plush = /\b(plush|vinyl face|dolls?|hand puppet)\b/i.test(type);
  const figure = /\b(figures?|figurines?|statues?|scene sets?|(?:designer|art) toy)\b/i.test(type);
  const mega = /\bMEGA\b|\d{3,4}%/i.test(t);
  if (listedAsFigurine && !figure && !plush && !mega) return 'figurine';
  if (!plush && /\b(charms?|pendants?|chain|keychains?|bonus)\b/i.test(type)) return null;
  if (!plush && !figure && /\b(sets?|gift)\b/i.test(type)) return null;
  if (mega) return 'mega';
  if (plush) return 'plush';
  const blind = /blind box|figures|scene sets?/i.test(type) ||
    (/\bseries\b/i.test(t) && /whole set contains.*blind box/i.test(desc));
  const explicit = /(?:contents\s*[:：]\s*figure\s*[*×]|figure with base\s*[:：])/i.test(desc);
  if (figure || blind || explicit || toys.length >= 3 || /^POP BEAN\b/i.test(t)) {
    return toys.length > 1 || blind ? 'figure' : 'figurine';
  }
  return null;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export function parseDate(text) {
  if (!text) return;
  const s = text.trim().toLowerCase().replace(/\bsept(?:emnber)?\b/, 'september');
  const iso = s.match(/\b(\d{4})[./-](\d{1,2})[./-](\d{1,2})\b/);
  const named = s.match(/\b([a-z]+)\.?\s+(?:(\d{1,2})(?:st|nd|rd|th)?(?:,\s*|\s+))?(\d{4})\b/);
  if (!iso && !named) return;
  const year = iso ? iso[1] : named[3];
  const month = iso ? Number(iso[2]) : MONTHS.findIndex((m) => m === named[1] || m.slice(0, 3) === named[1]) + 1;
  const day = iso ? iso[3] : named[2];
  if (month < 1 || month > 12) return;
  const ym = year + '-' + String(month).padStart(2, '0');
  if (!day) return ym;
  if (+day < 1 || +day > new Date(Date.UTC(+year, month, 0)).getUTCDate()) return;
  return ym + '-' + day.padStart(2, '0');
}

/** 美国太平洋时间是否处于夏令时（3 月第二个周日至 11 月第一个周日） */
function pacificDST(y, m, d) {
  const sunday = (month, nth) => {
    const dow = new Date(Date.UTC(y, month - 1, 1)).getUTCDay();
    return 1 + ((7 - dow) % 7) + 7 * (nth - 1);
  };
  if (m > 3 && m < 11) return true;
  if (m === 3) return d >= sunday(3, 2);
  if (m === 11) return d < sunday(11, 1);
  return false;
}

/**
 * 官网发售时刻（Unix 秒）。官网写的是美国太平洋时间，如 “October 22, 2026 at 5:00 PM (PST)”；
 * 没有具体时刻时按当天 0 点计。
 */
export function parseReleaseAt(text, date) {
  if (!text || !date || date.length !== 10) return undefined;
  const [y, m, d] = date.split('-').map(Number);
  const t = text.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  let h = t ? Number(t[1]) % 12 : 0;
  if (t && /pm/i.test(t[3])) h += 12;
  const offset = pacificDST(y, m, d) ? 7 : 8;
  return Date.UTC(y, m - 1, d, h + offset, t ? Number(t[2]) : 0) / 1000;
}

export function fields(desc) {
  const out = {};
  for (const line of desc.split(/\n/)) {
    const m = line.match(/^\s*([A-Za-z][A-Za-z ]{1,25}?)\s*[:：]\s*(.+)$/);
    if (!m) continue;
    const k = m[1].trim().toLowerCase();
    if (!out[k]) out[k] = m[2].trim();
  }
  return out;
}

export const slugify = (s) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[×x]\s/g, 'x ')
    .replace(/%/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');

const SECRET = /[（(]\s*(?:super\s+)?secret(?:\s+(?:edition|[a-z0-9]))?\s*[)）]\s*$/i;
export function variant(t) {
  const marked = SECRET.test(t.name);
  const typed = Number(t.type) === 2;
  const conflict = (marked && Number(t.type) === 1) || (typed && /[（(]special(?: ver\.?)?[)）]/i.test(t.name));
  return {
    name: t.name.replace(/\s*[（(]\s*secret\s*[)）]\s*$/i, '').trim() || t.name.trim(),
    isSecret: typed || marked,
    conflict,
  };
}

export function variants(p) {
  return p.toys.filter((t) => !/^\s*(?:whole|full)\s*set\b/i.test(t.name));
}

// 归属优先选合集卡片标明的 IP，未署名时才使用首次出现的合集。
export function selectSeries(raw, prev, ipMap) {
  const { collections, products } = raw;
  const historical = new Map(prev.series.map((s) => [s.id, s.category]));
  const figurines = new Set((raw.figurineIds ?? []).map(Number));
  const names = new Map();
  const owner = new Map();
  const groups = new Map();
  for (const [o, ip] of ipMap) {
    if (!collections[o]) throw new Error(`缺少官网合集 ${o}，请先运行 pnpm data:scrape`);
    const name = collections[o].name?.trim().toUpperCase();
    if (name) names.set(name, ip);
    names.set(ip.toUpperCase(), ip);
  }
  if (names.has('LABUBU')) names.set('THE MONSTERS', 'labubu');
  for (const [o, ip] of ipMap) {
    for (const item of collections[o].products) {
      const id = Number(item.id);
      const brand = names.get(item.brand?.trim().toUpperCase());
      if (!owner.has(id) || brand) owner.set(id, { ip: brand ?? ip, item });
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(ip);
    }
  }

  // 官网上不再列出的历史系列仍在图鉴中保留。
  for (const s of prev.series) {
    if (!owner.has(s.id)) owner.set(s.id, { ip: s.ip, item: { id: s.id, upTime: s.listedAt, coverImg: s.cover.origin } });
  }
  const selected = [];
  const rows = [];
  const order = new Map(ipMap.map(([, ip], i) => [ip, i]));
  for (const [id, { ip, item }] of owner) {
    const p = products[id];
    if (!p || Number(p.id) !== id || !Array.isArray(p.toys)) throw new Error(`商品 ${id} 详情缺失或异常，请重新采集`);
    const category = groups.has(id) ? classify(p, figurines.has(id)) : historical.get(id);
    const row = { id, ip, title: p.title, listedAsFigurine: figurines.has(id), groups: groups.get(id) ?? [], category, status: !category ? 'excluded' : groups.has(id) ? 'listed' : 'history' };
    rows.push(row);
    if (!category) continue;
    const f = fields(p.desc);
    const online = p.desc.match(/Online Release[^:：\n]*[:：][ \t]*([^\n]+)/i)?.[1]?.trim();
    const releaseText = f['release date'] ?? f['launch time'] ?? online;
    const releaseDate = parseDate(releaseText);
    const releaseAt = parseReleaseAt(releaseText, releaseDate);
    const time = releaseDate ? Date.parse(releaseDate) / 1000 : item.upTime ?? 0;
    const sortKey = time + (category === 'mega' ? 180 * 86400 : 0);
    const toys = variants(p);
    selected.push({ p, item, ip, category, f, releaseText, releaseDate, releaseAt, sortKey, toys });
  }
  selected.sort((a, b) => order.get(a.ip) - order.get(b.ip)
    || Number(b.toys.length > 1) - Number(a.toys.length > 1) || b.sortKey - a.sortKey || Number(b.p.id) - Number(a.p.id));
  return { selected, rows };
}

/** 同名或同一官方图优先复用旧链接，顺序变化不应影响收藏。 */
export function makeProducts(s, gallery, manifest, previous) {
  const { p, toys, ip } = s;
  const seriesId = Number(p.id);
  const multiple = /blind box|\bfigures\b|scene sets?|\bpop bean\b|figure set/i.test(p.title)
    || /whole set contains\s+\d+/i.test(p.desc);
  const items = toys.map((t) => ({
    ...variant(t),
    image: t.url ? manifest[t.url] : gallery[0],
    imagePending: !t.url || undefined,
  }));
  if (!toys.length && !multiple) items.push({ name: p.title, isSecret: false, image: gallery[0] });

  const normal = (name) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  const used = new Set(previous.map((x) => x.slug));
  const candidates = new Set(previous);
  function match(it, by) {
    const old = [...candidates].find(by);
    if (old) {
      it.slug = old.slug;
      candidates.delete(old);
    }
  }
  for (const it of items) match(it, (x) => normal(x.name) === normal(it.name));
  for (const it of items) {
    if (it.slug || it.imagePending) continue;
    match(it, (x) => !x.imagePending && x.image.origin === it.image.origin);
  }
  return items.map((it, i) => {
    let slug = it.slug;
    if (!slug) {
      slug = `${seriesId}-${slugify(it.name) || i + 1}`;
      while (used.has(slug)) slug += `-${i + 1}`;
      used.add(slug);
    }
    return {
      slug, seriesId, ip, name: it.name, isSecret: it.isSecret, index: i + 1, image: it.image,
      imagePending: it.imagePending,
    };
  });
}
