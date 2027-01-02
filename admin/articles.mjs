// 把草稿、已发布的文章、撤回和删除的记录合成一份列表：一篇文章只占一行。
import { CATEGORIES, buildCatalog, categoryNames, buildTable, fnv1a, hex } from '../catalog.mjs';

// 后台要求标题和分类不能空，还没填时用这两个词占位，界面上不显示
export const UNTITLED = '未命名草稿';
export const UNSORTED = '未分类';
export const ABOUT = 'about';

const alive = draft => !!draft && !draft.deletedAt && !draft.purged;
const binned = draft => !!draft?.deletedAt && !draft.purged;

export function mergeArticles(drafts, posts = [], about = null) {
  const byId = new Map(drafts.map(draft => [draft.id, draft]));
  const bySlug = new Map(drafts.filter(draft => draft.slug && !draft.purged).map(draft => [draft.slug, draft]));
  const used = new Set([ABOUT]), rows = [];
  const add = (draft, post) => {
    const live = post?.status === 'published';
    const state = live ? 'live' : alive(draft) || post?.status === 'unpublished' ? 'draft' : binned(draft) || post?.status === 'deleted' ? 'trash' : null;
    if (!state) return;
    const dirty = live && alive(draft) && (!!draft.unsynced || !!post.updatedAt && draft.updatedAt > post.updatedAt);
    const shown = alive(draft) || !post ? draft : post;
    rows.push({
      key: draft?.id ?? `post:${post.slug}`, state, dirty, draft: draft ?? null, post: post ?? null,
      title: shown.title === UNTITLED ? '' : shown.title, tag: shown.tag === UNSORTED ? '' : shown.tag,
      slug: shown.slug ?? post?.slug ?? '', publishedAt: shown.publishedAt ?? post?.publishedAt ?? '', updatedAt: draft?.updatedAt ?? post?.updatedAt ?? ''
    });
  };
  for (const post of posts) {
    // 收起来的示例文章不算草稿
    if (post.isDemo && post.status === 'unpublished' && !alive(byId.get(post.id) ?? bySlug.get(post.slug))) continue;
    const draft = byId.get(post.id) ?? bySlug.get(post.slug);
    if (draft && used.has(draft.id)) continue;
    if (draft) used.add(draft.id);
    add(draft, post);
  }
  for (const draft of drafts) if (!used.has(draft.id)) add(draft, null);
  const order = { draft: 0, live: 1, trash: 2 };
  rows.sort((a, b) => order[a.state] - order[b.state] || (a.state === 'live' ? b.publishedAt.localeCompare(a.publishedAt) : b.updatedAt.localeCompare(a.updatedAt)));
  const own = drafts.find(draft => draft.id === ABOUT && alive(draft)) ?? null;
  return { rows, about: { key: ABOUT, draft: own, dirty: !!own && (!!own.unsynced || !!about && own.updatedAt > about.updatedAt) } };
}

// 编号和博客首页用同一张哈希表，所以发布之前就能看到它会是几号
export function numbering(rows) {
  const live = rows.filter(row => row.state === 'live').map(row => row.post);
  const names = categoryNames(live), slots = buildTable(names), width = buildCatalog(live).aboutId.length - 2;
  return {
    categories: names.map(name => ({ name, slot: hex(slots.indexOf(name)) })),
    about: { slot: '0', hash: '0'.repeat(width) },
    of: ({ tag, slug }) => ({ slot: names.includes(tag) ? hex(slots.indexOf(tag)) : '?', hash: hex(fnv1a(slug || ''), 8).slice(0, width) })
  };
}
export { CATEGORIES };

// 一行文章里可能有两份东西：博客上的文章和它的草稿，要一起处理
export function planItems(row, action) {
  const post = row.post && { kind: 'post', slug: row.post.slug };
  const draft = row.draft && { kind: 'draft', id: row.draft.id, revision: row.draft.revision };
  const status = row.post?.status;
  if (action === 'unpublish') return status === 'published' ? [post] : [];
  if (action === 'delete') return [...(status === 'published' || status === 'unpublished' ? [post] : []), ...(alive(row.draft) ? [draft] : [])];
  return [...(status === 'deleted' ? [post] : []), ...(binned(row.draft) ? [draft] : [])];
}

export function whenText(iso, now = new Date()) {
  const date = new Date(iso);
  if (!iso || Number.isNaN(+date)) return '';
  const day = value => new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const days = Math.round((day(now) - day(date)) / 864e5);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  if (days === 0) return `今天 ${time}`;
  if (days === 1) return `昨天 ${time}`;
  return `${date.getFullYear() === now.getFullYear() ? '' : `${date.getFullYear()} 年 `}${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

// 编辑器会补一些没有意义的默认属性，比较之前只留真正的内容，和后台保存时的规则一致
function plain(node) {
  const attrs = { heading: ['level'], image: ['src', 'alt', 'title'], spoiler: ['label'] }[node.type] ?? [];
  return [node.type, node.text ?? '', attrs.map(name => node.attrs?.[name] ?? ''), (node.marks ?? []).map(mark => [mark.type, mark.attrs?.href ?? '']), (node.content ?? []).map(plain)];
}
// 两份草稿是否一样，忽略末尾的空段落
export function sameDraft(a, b) {
  const trim = doc => { const content = [...(doc?.content ?? [])]; while (content.length > 1 && content.at(-1).type === 'paragraph' && !content.at(-1).content?.length) content.pop(); return content.map(plain); };
  const pick = draft => JSON.stringify([draft.title || UNTITLED, draft.tag || UNSORTED, draft.slug, draft.publishedAt, draft.intro ?? '', trim(draft.content)]);
  return pick(a) === pick(b);
}
