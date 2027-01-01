// 首页的归档编号。编号写成「格子-哈希」，例如 6-A4C9：
// 前一位是分类所在的格子，后四位来自文章链接（slug），改标题或正文都不会变。

// 固定分类。已经发过文章的分类不要改名，改名会换格子，编号的前一位也跟着变。
// 后台新写的分类不用登记，会按首次出现的日期自动排在后面。
export const CATEGORIES = ['动漫', '项目', '随笔'];

// FNV-1a，32 位
export function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash;
}
export const hex = (value, width = 1) => value.toString(16).toUpperCase().padStart(width, '0');

// 哈希表：取余落格，撞上就往后找空位（线性探测）。0 号格留给「关于我」。
// 分类多到装不下时整张表翻倍，避免找不到空位。
export function buildTable(names) {
  let size = 16;
  while (names.length > size * 0.75) size *= 2;
  const slots = Array(size).fill(null);
  for (const name of names) {
    let slot = fnv1a(name) % size;
    while (slot === 0 || slots[slot]) slot = (slot + 1) % size;
    slots[slot] = name;
  }
  return slots;
}

export function categoryNames(posts, fixed = CATEGORIES) {
  const firstSeen = new Map();
  for (const post of posts) {
    if (fixed.includes(post.tag)) continue;
    const known = firstSeen.get(post.tag);
    if (!known || post.publishedAt < known) firstSeen.set(post.tag, post.publishedAt);
  }
  const found = [...firstSeen].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])).map(([name]) => name);
  return [...fixed, ...found];
}

export function buildCatalog(posts, fixed = CATEGORIES) {
  const names = categoryNames(posts, fixed);
  const slots = buildTable(names);
  const full = posts.map(post => hex(fnv1a(post.slug), 8));
  // 先取 4 位，有重复就全体加长一位
  let width = 4;
  while (width < 8 && new Set(full.map(value => value.slice(0, width))).size < posts.length) width += 1;
  const entries = posts.map((post, index) => {
    const slot = hex(slots.indexOf(post.tag));
    const hash = full[index].slice(0, width);
    return { post, slot, hash, id: `${slot}-${hash}` };
  }).sort((a, b) => b.post.publishedAt.localeCompare(a.post.publishedAt));
  const categories = names.map(name => ({
    name,
    hash: hex(fnv1a(name), 8),
    home: fnv1a(name) % slots.length,
    slot: slots.indexOf(name),
    count: posts.filter(post => post.tag === name).length
  }));
  return { slots, entries, categories, aboutId: `0-${'0'.repeat(width)}` };
}
