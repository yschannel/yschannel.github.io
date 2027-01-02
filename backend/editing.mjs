import { validateDraft, mergePublication, preparePublication } from './content.mjs';
import { readPublic, writePublic, putKV } from './repository.mjs';
import { activePosts } from './management.mjs';

// 「关于我」和文章共用一套草稿，只是编号固定，发布时写进 content/about.json
export const ABOUT_ID = 'about';
export const draftMetadata = draft => ({ id: draft.id, title: draft.title, tag: draft.tag, slug: draft.slug, publishedAt: draft.publishedAt, updatedAt: draft.updatedAt, revision: draft.revision, deletedAt: draft.deletedAt ?? null });

const paragraphs = lines => ({ type: 'doc', content: lines.map(text => ({ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) })) });
const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);

// 打开一篇文章来改。已有草稿就用草稿；草稿删过、清过或从来没有，就用博客上的内容重建一份。
export async function openForEditing(session, env, { slug, about }) {
  const state = await readPublic(session, env);
  let source;
  if (about) {
    source = { id: ABOUT_ID, slug: 'about', title: '关于我', tag: '关于我', publishedAt: today(), updatedAt: state.about?.updatedAt, richDoc: state.about?.richDoc ?? paragraphs(['']) };
  } else {
    if (!/^[a-z0-9][a-z0-9-]{0,100}$/.test(slug ?? '')) throw new Error('文章链接无效');
    source = activePosts(state).find(post => post.slug === slug) ?? (await env.DRAFTS.get(`article:${slug}`, { type: 'json' }))?.post;
    if (!source) throw new Error('没有找到这篇文章，请刷新后重试');
    if (!source.richDoc && !source.body?.length) throw new Error('这是网站自带的示例文章，不能在这里改');
  }
  const id = source.id ?? crypto.randomUUID(), key = `draft:${id}`;
  const existing = await env.DRAFTS.get(key, { type: 'json' });
  if (existing && !existing.deletedAt && !existing.purged) return existing;
  const draft = validateDraft({ ...source, id, content: source.richDoc ?? paragraphs(source.body) });
  draft.revision = (existing?.revision ?? 0) + 1;
  // 沿用发布时间，这样不会显示成「有改动没更新」
  if (source.updatedAt) draft.updatedAt = source.updatedAt;
  await putKV(env.DRAFTS, key, JSON.stringify(draft), { metadata: draftMetadata(draft) });
  return draft;
}

export async function publishDraft(session, env, draft) {
  const state = await readPublic(session, env);
  const { post, files } = await preparePublication(draft);
  const site = env.PUBLIC_SITE_URL || 'https://yschannel.github.io';
  const mode = env.LOCAL_CONTENT ? 'local' : 'github';
  if (draft.id === ABOUT_ID) {
    const about = { updatedAt: post.updatedAt, richDoc: post.richDoc };
    const commit = await writePublic(session, env, state, { posts: state.posts, hiddenSlugs: state.hiddenSlugs, about }, files, '更新「关于我」');
    return { commit, mode, url: `${site}/#/about` };
  }
  if (draft.tag === '未分类') throw new Error('请先选一个分类');
  if (draft.title === '未命名草稿') throw new Error('请先起个标题');
  const posts = mergePublication(state.posts, post);
  const hiddenSlugs = state.hiddenSlugs.filter(item => item !== draft.slug);
  const commit = await writePublic(session, env, state, { posts, hiddenSlugs }, files, `Publish article: ${draft.title}`);
  return { slug: draft.slug, commit, mode, url: `${site}/#/posts/${draft.slug}` };
}
