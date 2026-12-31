import assert from 'node:assert/strict';
import test from 'node:test';
import { classify, makeProducts, parseDate, selectSeries, variant, variants } from '../scripts/catalog-rules.mjs';
import { checkCatalog } from '../scripts/check-catalog.mjs';

test('保留多段标题中的品类，区分手办、挂卡和周边', () => {
  const cases = [
    ['Nyota Like a Cat Series - Soft-Face Plush Doll - Settle Slow', 'plush'],
    ["Zsiga Cherry Blossoms' Gift to the Earth Figure", 'figurine'],
    ['The Monsters Series-Vinyl Plush Hanging Card', 'plush'],
    ['Molly 19th Anniversary Statue', 'figurine'],
    ['MOLLY 20th Anniversary ｜ Art Toy', 'figurine'],
    ['MEGA SPACE MOLLY 1000%', 'mega'],
    ['MEGA SPACE MOLLY Art Rug', null],
    ['MEGA SPACE MOLLY 3D Painting', null],
    ['Summer Series Plush Doll Bag - Bear', null],
    ['HACIPUPU Series Figures-Computer Package', null],
    ['Blind Box Series - Phone Charm Blind Box', null],
    ['Series Plush Handbooks', null],
  ];
  for (const [title, category] of cases) assert.equal(classify({ title }), category, title);
  assert.equal(classify({ title: 'Bee Your Honey' }, true), 'figurine');
  assert.equal(classify({ title: 'Ball Club Series', desc: 'The whole set contains 12 non-repeating blind boxes.' }), 'figure');
});

test('隐藏款看类型和结尾标记，普通名称中的 Secret 不触发', () => {
  for (const name of ['Secret Garden', 'Our Secret', 'My Deepest Secret', 'Guard the Secret Base']) {
    assert.equal(variant({ name, type: 1 }).isSecret, false);
  }
  assert.equal(variant({ name: 'Milk（Secret）', type: 6 }).isSecret, true);
  assert.equal(variant({ name: 'META (Super Secret A)', type: 2 }).isSecret, true);
  assert.equal(variant({ name: 'Silent', type: '2' }).isSecret, true);
  assert.equal(variant({ name: 'Kiddie Ride (Secret)', type: 1 }).conflict, true);
  assert.equal(variant({ name: 'Alien (Special Ver.)', type: 2 }).conflict, true);
  assert.equal(variant({ name: 'Special (Special)', type: 7 }).isSecret, false);
});

test('发售日期支持月份缩写、缺空格、年月及有效闰日，不推断年份', () => {
  assert.equal(parseDate('Sep 3, 2026, 5:00 PM (PST)'), '2026-09-03');
  assert.equal(parseDate('June 20,2025'), '2025-06-20');
  assert.equal(parseDate('Septemnber 20, 2024'), '2024-09-20');
  assert.equal(parseDate('June 2025'), '2025-06');
  assert.equal(parseDate('2024/2/29'), '2024-02-29');
  assert.equal(parseDate('2025/2/29'), undefined);
  assert.equal(parseDate('September 3'), undefined);
});

const gallery = [{ origin: 'cover' }];
const manifest = { a: { origin: 'a' }, b: { origin: 'b' } };
const series = (toys) => ({ ip: 'a', p: { id: 42, title: 'A Series Figures', desc: 'The whole set contains 9 blind boxes.' }, toys });

test('不为缺少明细的套组虚构款式，保留缺图的具名隐藏款', () => {
  const toys = variants({ toys: [{ name: 'Whole Set' }, { name: 'Hangyodon (Secret)', type: 2, url: '' }] });
  const [one] = makeProducts(series(toys), gallery, manifest, []);
  assert.equal(one.name, 'Hangyodon');
  assert.equal(one.slug, '42-hangyodon');
  assert.equal(one.imagePending, true);
  assert.equal(one.isSecret, true);
  assert.equal(one.image, gallery[0]);
  assert.deepEqual(makeProducts(series([]), gallery, manifest, []), []);
});

test('改名、调序和图片换址后保留原链接，不让新款占用旧网址', () => {
  const old = makeProducts(series([{ name: 'A', url: 'a' }, { name: 'B', url: 'b' }]), gallery, manifest, []);
  const latest = makeProducts(series([{ name: 'Updated', url: 'b' }, { name: 'a', url: '' }, { name: 'A!', url: 'a' }]), gallery, manifest, old);
  assert.deepEqual(latest.map((p) => p.slug), ['42-b', '42-a', '42-a-3']);
});

test('全量保留符合品类的商品，跨合集去重，品牌为空时不误归属', () => {
  const products = Array.from({ length: 61 }, (_, i) => ({ id: i + 1, title: 'A Figure', brand: '', desc: '', toys: [] }));
  const raw = {
    collections: { a: { name: 'A', products }, b: { name: '', products: [products[0]] } },
    products: Object.fromEntries(products.map((p) => [p.id, p])),
  };
  const ipMap = [['a', 'a', 'rising'], ['b', 'b', 'rising']];
  const { selected } = selectSeries(raw, { series: [] }, ipMap);
  assert.equal(selected.length, 61);
  assert.ok(selected.every((s) => s.ip === 'a'));
  delete raw.products[1];
  assert.throws(() => selectSeries(raw, { series: [] }, ipMap), /详情缺失/);
});

test('不允许发布会破坏原有收藏链接的图鉴', () => {
  const empty = { collections: {}, series: [], products: [], legacySeries: [], legacyProducts: [] };
  assert.throws(() => checkCatalog(empty, [], { series: [], products: [{ slug: '42-old' }] }, []), /原单品链接丢失/);
});
