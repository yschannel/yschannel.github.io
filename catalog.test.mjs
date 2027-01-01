import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, buildCatalog, buildTable, categoryNames, fnv1a, hex } from './catalog.mjs';

const post = (slug, tag, publishedAt = '2026-10-24') => ({ slug, tag, publishedAt, title: slug });

test('hash matches the published FNV-1a 32-bit test vectors', () => {
  assert.equal(hex(fnv1a(''), 8), '811C9DC5');
  assert.equal(hex(fnv1a('a'), 8), 'E40C292C');
  assert.equal(hex(fnv1a('foobar'), 8), 'BF9CF968');
});
test('fixed categories keep their slots, and slot 0 is never given to a category', () => {
  const slots = buildTable(CATEGORIES);
  assert.deepEqual(CATEGORIES.map(name => slots.indexOf(name)), [1, 6, 8]);
  const many = Array.from({ length: 12 }, (_, index) => `分类${index}`);
  const full = buildTable(many);
  assert.equal(full[0], null);
  assert.equal(full.filter(Boolean).length, 12);
});
test('colliding categories move to the next free slot', () => {
  assert.equal(fnv1a('随笔') % 16, fnv1a('日常') % 16);
  const slots = buildTable(['随笔', '日常']);
  assert.equal(slots.indexOf('随笔'), 8);
  assert.equal(slots.indexOf('日常'), 9);
});
test('the table grows instead of looping forever when categories run out of room', () => {
  const names = Array.from({ length: 40 }, (_, index) => `分类${index}`);
  const slots = buildTable(names);
  assert.equal(slots.length, 64);
  assert.ok(names.every(name => slots.includes(name)));
});
test('new categories follow the fixed ones by first appearance, so later ones do not move earlier ones', () => {
  const before = [post('a', '音乐', '2026-11-01'), post('b', '动漫')];
  const after = [...before, post('c', '读书', '2027-02-01')];
  assert.deepEqual(categoryNames(before), [...CATEGORIES, '音乐']);
  assert.deepEqual(categoryNames(after), [...CATEGORIES, '音乐', '读书']);
  const slotOf = (items, name) => buildCatalog(items).categories.find(item => item.name === name).slot;
  assert.equal(slotOf(before, '音乐'), slotOf(after, '音乐'));
});
test('article ids depend on the link only, and posts are listed newest first', () => {
  const first = buildCatalog([post('building-a-personal-blog', '项目'), post('later', '动漫', '2027-01-02')]);
  assert.deepEqual(first.entries.map(entry => entry.post.slug), ['later', 'building-a-personal-blog']);
  assert.equal(first.entries[1].id, '6-A4C9');
  const renamed = buildCatalog([{ ...post('building-a-personal-blog', '项目'), title: '换了标题' }]);
  assert.equal(renamed.entries[0].id, '6-A4C9');
  assert.equal(first.aboutId, '0-0000');
});
test('ids get longer when two links share the first four digits', () => {
  const seen = new Map();
  let pair;
  for (let index = 0; !pair; index += 1) {
    const slug = `p-${index}`, short = hex(fnv1a(slug), 8).slice(0, 4);
    if (seen.has(short)) pair = [seen.get(short), slug]; else seen.set(short, slug);
  }
  const { entries } = buildCatalog(pair.map(slug => post(slug, '随笔')));
  assert.notEqual(entries[0].id, entries[1].id);
  assert.ok(entries.every(entry => entry.hash.length > 4));
});
