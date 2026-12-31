import { main as scrape } from './scrape-official.mjs';
import { build } from './build-data.mjs';

try {
  await scrape();
  await build();
} catch (err) {
  console.error(`更新未完成：${err.message}`);
  process.exitCode = 1;
}
