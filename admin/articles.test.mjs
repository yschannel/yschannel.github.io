import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeArticles, numbering, planItems, sameDraft, whenText } from './articles.mjs';

const draft = (id, more = {}) => ({ id, slug: id, title: id, tag: '随笔', publishedAt: '2027-01-01', updatedAt: '2027-01-01T00:00:00Z', revision: 1, ...more });
const post = (id, more = {}) => ({ id, slug: id, title: id, tag: '随笔', publishedAt: '2027-01-01', updatedAt: '2027-01-01T00:00:05Z', status: 'published', ...more });

test('an article with both a draft and a published post takes one row', () => {
  const { rows } = mergeArticles([draft('a'), draft('b')], [post('a')]);
  assert.deepEqual(rows.map(row => [row.key, row.state, row.dirty]), [['b', 'draft', false], ['a', 'live', false]]);
});
test('edits made after publishing are flagged, including ones not uploaded yet', () => {
  assert.equal(mergeArticles([draft('a', { updatedAt: '2027-01-02T00:00:00Z' })], [post('a')]).rows[0].dirty, true);
  assert.equal(mergeArticles([draft('a', { unsynced: true })], [post('a')]).rows[0].dirty, true);
});
test('published posts without a draft stay visible, retired samples do not', () => {
  const { rows } = mergeArticles([], [post('a'), post('sample', { isDemo: true, status: 'unpublished' })]);
  assert.deepEqual(rows.map(row => row.key), ['post:a']);
});
test('older records without an id are matched to their draft by link', () => {
  const { rows } = mergeArticles([draft('x', { slug: 'a' })], [post(undefined, { slug: 'a', status: 'deleted' })]);
  assert.deepEqual(rows.map(row => [row.key, row.state]), [['x', 'draft']]);
});
test('about is kept out of the article rows and placeholders are hidden', () => {
  const { rows, about } = mergeArticles([draft('about', { updatedAt: '2027-01-03T00:00:00Z' }), draft('a', { title: '未命名草稿', tag: '未分类' })], [], { updatedAt: '2027-01-02T00:00:00Z' });
  assert.deepEqual(rows.map(row => [row.title, row.tag]), [['', '']]);
  assert.equal(about.dirty, true);
});
test('trash, restore and purge act on whichever halves exist', () => {
  const [live] = mergeArticles([draft('a')], [post('a')]).rows;
  assert.deepEqual(planItems(live, 'delete').map(item => item.kind), ['post', 'draft']);
  const [binned] = mergeArticles([draft('a', { deletedAt: 'now', revision: 4 })], [post('a', { status: 'deleted' })]).rows;
  assert.equal(binned.state, 'trash');
  assert.deepEqual(planItems(binned, 'restore'), [{ kind: 'post', slug: 'a' }, { kind: 'draft', id: 'a', revision: 4 }]);
  assert.deepEqual(mergeArticles([draft('a', { purged: true })], []).rows, []);
});
test('numbers match the public site, and an unsorted draft shows a question mark', () => {
  const { rows } = mergeArticles([draft('b', { tag: '未分类' })], [post('article-2026-11-04-093f0bac')]);
  const numbers = numbering(rows);
  assert.deepEqual(numbers.of(rows[1]), { slot: '8', hash: '7C40' });
  assert.equal(numbers.of(rows[0]).slot, '?');
  assert.deepEqual(numbers.categories.map(item => item.slot + item.name), ['1动漫', '6项目', '8随笔']);
});
test('editor defaults and trailing blank lines do not count as changes', () => {
  const text = [{ type: 'text', text: '字' }], base = { title: 'a', slug: 'a', publishedAt: '2027-01-01' };
  const a = { ...base, tag: '', content: { type: 'doc', content: [{ type: 'paragraph', content: text }] } };
  const b = { ...base, tag: '未分类', intro: '', content: { type: 'doc', content: [{ type: 'paragraph', attrs: { class: null }, content: text }, { type: 'paragraph' }] } };
  assert.ok(sameDraft(a, b));
  assert.ok(!sameDraft(a, { ...b, title: 'c' }));
});
test('times read naturally', () => {
  const now = new Date(2027, 0, 2, 12);
  assert.equal(whenText(new Date(2027, 0, 2, 1, 5).toISOString(), now), '今天 01:05');
  assert.equal(whenText(new Date(2027, 0, 1, 23).toISOString(), now), '昨天 23:00');
  assert.equal(whenText(new Date(2026, 11, 20).toISOString(), now), '2026 年 12 月 20 日');
});
