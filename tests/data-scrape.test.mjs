import assert from 'node:assert/strict';
import test from 'node:test';
import { scrapeCollection } from '../scripts/scrape-official.mjs';

const product = (id) => ({ itemType: 0, type: 'normal', id: String(id), title: '商品 ' + id });

function mockPages(t, total, getItems) {
  const requests = [];
  t.mock.method(globalThis, 'setTimeout', (fn) => queueMicrotask(fn));
  t.mock.method(globalThis, 'fetch', async (url) => {
    const page = Number(new URL(url).searchParams.get('page'));
    requests.push(page);
    const pageProps = {
      serverRequestParams: { page },
      serverCollectionRaw: { total, productData: getItems(page, requests.length) },
    };
    return new Response('<script id="__NEXT_DATA__">' + JSON.stringify({ props: { pageProps } }) + '</script>');
  });
  return requests;
}

test('60 + 50 条记录只抓两页，活动入口与商品同 ID 时保留真正的商品', async (t) => {
  const rows = Array.from({ length: 109 }, (_, index) => product(index + 1));
  rows.splice(9, 0, { itemType: 1, id: '9', title: '潮玩商店-US' });
  const requests = mockPages(t, 110, (page) => rows.slice((page - 1) * 60, page * 60));
  const result = await scrapeCollection('the-monsters');
  assert.deepEqual(requests, [1, 2]);
  assert.equal(result.products.length, 109);
  assert.equal(result.products.find((p) => p.id === '9').title, '商品 9');
  assert.equal(result.products.at(-1).id, '109');
});

test('旧版数据没有 itemType 时仍可抓取，跨页去重并保留 certificate 商品', async (t) => {
  const requests = mockPages(t, 4, (page) => page === 1
    ? [product(1), product(2)]
    : [product(2), { type: 'certificate', id: '3', title: '商品 3' }]);
  const result = await scrapeCollection('dimoo');
  assert.deepEqual(requests, [1, 2]);
  assert.deepEqual(result.products.map((p) => p.id), ['1', '2', '3']);
});

test('总数为零时允许空合集', async (t) => {
  const requests = mockPages(t, 0, () => null);
  assert.deepEqual((await scrapeCollection('empty')).products, []);
  assert.deepEqual(requests, [1]);
});

test('未收齐就遇到 null 时重试同一页', async (t) => {
  const requests = mockPages(t, 2, (page, attempt) => attempt === 2 ? null : [product(page)]);
  const result = await scrapeCollection('molly');
  assert.deepEqual(requests, [1, 2, 2]);
  assert.equal(result.products.length, 2);
});

test('连续空页时指出具体页码和进度，不返回残缺的合集', async (t) => {
  const requests = mockPages(t, 2, (page) => page === 1 ? [product(1)] : []);
  await assert.rejects(scrapeCollection('molly'), /molly\?page=2.*1\/2/);
  assert.deepEqual(requests, [1, 2, 2, 2]);
});

test('官网分页返回同一批完整商品时阻止静默截断', async (t) => {
  mockPages(t, 4, () => [product(1), product(2)]);
  await assert.rejects(scrapeCollection('repeated'), /重复/);
});
