import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { main, planDetails, readCharacters, scrapeProduct } from '../scripts/scrape-official.mjs';
import { readJSON, writeAtomic } from '../scripts/data-io.mjs';
import { allIPs, siteSlugFor } from '../scripts/ips.mjs';
import { checkStories, draftStory, storyQueue } from '../scripts/stories.mjs';

function scratch(t) {
  const root = process.cwd();
  const dir = mkdtempSync(path.join(os.tmpdir(), 'pop-test-'));
  process.chdir(dir);
  t.after(() => {
    process.chdir(root);
    rmSync(dir, { recursive: true, force: true });
  });
}

const card = (id) => ({ id, title: 'Item ' + id, type: 'normal' });
const respond = (pageProps) => new Response('<script type="application/json" id="__NEXT_DATA__">' + JSON.stringify({ props: { pageProps } }) + '</script>');

test('增量采集同时找出新增、变更、最久未复查的详情，并去重', () => {
  const cards = ['1', '2', '3', '4'].map(card);
  const old = [{ products: cards.slice(1) }];
  const products = Object.fromEntries(cards.slice(1).map((p) => [p.id, { ...p, toys: [], banners: [] }]));
  const updated = [...cards, { ...cards[1], coverImg: 'new' }];
  const plan = planDetails(old, [{ products: updated }], products, { 4: 20, 3: 10 }, 1);
  assert.deepEqual(plan.needed.map((p) => p.id), ['1', '2']);
  assert.deepEqual(plan.recheck.map((p) => p.id), ['3']);
  assert.equal(planDetails(old, old, products, {}, Infinity).recheck.length, 3);
  assert.equal(planDetails(old, old, products, {}, 0).recheck.length, 0);
});

test('采集中断不发布残缺快照，重复执行可以续采且无变更时不改时间戳', async (t) => {
  scratch(t);
  t.mock.method(globalThis, 'setTimeout', (fn) => queueMicrotask(fn));
  const file = 'data/official/raw.json';
  const before = JSON.stringify({ fetchedAt: 'initial', collections: {}, products: {} });
  writeAtomic(file, before);
  let fail = true;
  const ids = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.includes('/collection/')) return respond({ serverCollectionRaw: { total: 2, productData: ['1', '2'].map(card) } });
    const id = url.split('/').at(-1);
    ids.push(id);
    if (id === '2' && fail) return new Response('', { status: 429 });
    return respond({ serverSeoData: { commonInfo: { mainSpuID: id, title: card(id).title } } });
  });
  await assert.rejects(main(['molly']), /429/);
  assert.equal(readFileSync(file, 'utf8'), before);
  fail = false;
  await main(['molly']);
  const complete = readFileSync(file, 'utf8');
  assert.equal(Object.keys(JSON.parse(complete).products).length, 2);
  await main(['molly', '--recheck=0']);
  assert.deepEqual(ids, ['1', '2', '2']);
  assert.equal(readFileSync(file, 'utf8'), complete);
});

test('拒绝商品串页和损坏的本地 JSON', async (t) => {
  scratch(t);
  writeFileSync('broken.json', '{');
  assert.throws(() => readJSON('broken.json', {}), /无法读取/);
  t.mock.method(globalThis, 'setTimeout', (fn) => queueMicrotask(fn));
  t.mock.method(globalThis, 'fetch', async () => respond({ serverSeoData: { commonInfo: { mainSpuID: 53, title: 'X' } } }));
  await assert.rejects(scrapeProduct('42'), /编号不匹配/);
});

test('导航排除 ALL 和重复入口，冲突时使用独立网址', () => {
  const menu = (slug) => ({ title: slug.toUpperCase(), webUrl: '/us/collection/' + slug + '?page=1' });
  const got = readCharacters([{ title: 'CHARACTERS', jsonData: { secondMenu: ['characters-all', 'new-ip', 'new-ip'].map(menu) } }]);
  assert.deepEqual(got, [{ name: 'NEW-IP', slug: 'new-ip' }]);
  assert.equal(siteSlugFor('new-ip', new Set(['new-ip'])), 'new-ip-ip');
});

test('补写后清除对应待办，手写示例单列，禁止改网址或重复登记', () => {
  const a = { official: 'sample-a', slug: 'a', name: 'A' };
  const b = { official: 'sample-b', slug: 'b', name: 'B' };
  const manual = [{ officialSlug: a.official, slug: a.slug, verification: 'partial' }, { officialSlug: 'c', slug: 'c', verification: 'sample' }];
  const queue = storyQueue([a, b], manual);
  assert.deepEqual(queue.pending, [b]);
  assert.deepEqual(queue.samples, [manual[1]]);
  assert.deepEqual(allIPs([a, b], [['sample-a', 'a', 'core']]), [['sample-a', 'a', 'core'], ['sample-b', 'b', 'rising']]);
  assert.throws(() => allIPs([a], [['sample-a', 'renamed', 'core']]), /保留原网址/);
  assert.throws(() => allIPs([a, a], []), /重复/);
  assert.throws(() => allIPs([{ ...b, slug: 'a' }], [['sample-a', 'a', 'core']]), /重复/);
});

test('故事草稿只能新建，未完成的故事和无效引用会被拦截', (t) => {
  scratch(t);
  mkdirSync('src/content/ips', { recursive: true });
  const auto = { slug: 'new-ip', officialSlug: 'test', name: 'Name "A"', theme: {} };
  draftStory(auto);
  assert.throws(() => draftStory(auto), { code: 'EEXIST' });
  const text = readFileSync('src/content/ips/new-ip.ts', 'utf8');
  const story = JSON.parse(text.split('IPContent = ')[1].trim().slice(0, -1));
  const catalog = { series: [], products: [] };
  assert.throws(() => checkStories(catalog, [story]), /基础资料/);
  Object.assign(story, { intro: '简介', tagline: '短句', epithet: '称谓', artist: { name: '作者', bio: '简介' } });
  assert.throws(() => checkStories(catalog, [story]), /章节/);
  story.story = { origin: ['起源'], world: ['背景'], personality: ['性格'] };
  checkStories(catalog, [story]);
  assert.throws(() => checkStories(catalog, [{ ...story, sources: [] }]), /缺少资料来源/);
  assert.throws(() => checkStories(catalog, [{ ...story, coverSeries: 22 }]), /封面系列/);
  assert.throws(() => checkStories(catalog, [{ ...story, milestones: [{ title: '首次亮相' }] }]), /里程碑/);
});

test('轮查优先核对潮玩，同时覆盖此前未收录的商品', () => {
  const cards = Array.from({ length: 30 }, (_, i) => ({ ...card(String(i + 1)), title: i < 16 ? 'A Figure' : 'A Mug' }));
  const source = [{ products: cards }];
  const products = Object.fromEntries(cards.map((p) => [p.id, { ...p, toys: [], banners: [] }]));
  const { recheck } = planDetails(source, source, products, {}, 20);
  assert.equal(recheck.filter((p) => p.title === 'A Figure').length, 16);
  assert.equal(new Set(recheck.map((p) => p.id)).size, 20);
});
