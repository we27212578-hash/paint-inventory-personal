// 檢查每一份色表：格式、重複，以及品牌與系列名稱和索引、預設系列對得上
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { SEED_BRANDS } from '../js/constants.js';

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const index = read('./index.json');

test('索引和檔案一一對應', () => {
  const files = readdirSync(new URL('.', import.meta.url)).filter((f) => f.endsWith('.json') && f !== 'index.json').sort();
  assert.deepEqual(Object.values(index).sort(), files);
});

test('系列名稱和預設系列一致', () => {
  const seeds = new Set(SEED_BRANDS.flatMap((b) => b.series.map(([s]) => `${b.name}|${s}`.toLowerCase())));
  for (const key of Object.keys(index)) assert.ok(seeds.has(key), key);
});

for (const [key, file] of Object.entries(index)) {
  test(file, () => {
    const c = read(`./${file}`);
    assert.equal(`${c.brand}|${c.series}`.toLowerCase(), key);
    const seen = new Set();
    for (const it of c.items) {
      const id = (it.code || it.name).toLowerCase().replace(/[\s\-_.]/g, '');
      assert.ok(it.name && !seen.has(id), `重複或缺名稱：${id}`);
      seen.add(id);
      assert.equal(Boolean(it.hex), Boolean(it.src), `${id} 的色票沒有來源`);
      if (it.hex) {
        assert.match(it.hex, /^#[0-9A-F]{6}$/);
        assert.ok(c.swatch_sources[it.src], `${id} 的來源沒有說明`);
      }
    }
  });
}
