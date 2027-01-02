import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from './worker.mjs';

function environment(initial = {}) {
  const data = new Map(); let count = 0;
  let state = { posts: [], hiddenSlugs: [], about: null, head: 'v0', ...initial };
  return {
    LOCAL_SESSION: { id: 'session', csrf: 'csrf', login: 'yschannel' }, data, inspect: () => structuredClone(state),
    DRAFTS: {
      async get(key, { type } = {}) { const entry = data.get(key); return entry ? (type === 'json' ? JSON.parse(entry.value) : entry.value) : null; },
      async put(key, value, options = {}) { data.set(key, { value, metadata: options.metadata }); },
      async delete(key) { data.delete(key); },
      async list({ prefix }) { return { keys: [...data].filter(([name]) => name.startsWith(prefix)).map(([name, entry]) => ({ name, metadata: entry.metadata })), list_complete: true }; }
    },
    LOCAL_CONTENT: { async read() { return structuredClone(state); }, async write(previous, next) { assert.equal(previous.head, state.head); state = { ...state, ...structuredClone(next), head: `v${++count}` }; return state.head; } },
    ASSETS: { fetch: () => new Response('editor') }
  };
}
const call = async (env, path, method = 'GET', body, headers = {}) => { const response = await handleRequest(new Request(`http://127.0.0.1:4175/api/${path}`, { method, headers: { Cookie: 'ysc_local_session=session', Origin: 'http://127.0.0.1:4175', 'X-CSRF-Token': 'csrf', ...headers }, body: body ? JSON.stringify(body) : undefined }), env); return { status: response.status, ...await response.json() }; };
const doc = (...lines) => ({ type: 'doc', content: lines.map(text => text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' }) });
const draft = { id: 'sample', title: '测试文章', slug: 'sample', tag: '随笔', publishedAt: '2027-01-01', content: doc('正文', '') };

test('editing endpoints reject requests without the right session, origin or token', async () => {
  for (const path of ['posts/edit', 'about/edit']) {
    assert.equal((await call(environment(), path, 'POST', {}, { Cookie: '' })).status, 401);
    assert.equal((await call(environment(), path, 'POST', {}, { Origin: 'https://other.example' })).status, 403);
    assert.equal((await call(environment(), path, 'POST', {}, { 'X-CSRF-Token': 'wrong' })).status, 403);
  }
});
test('a published article can be edited again after its draft was deleted or purged', async () => {
  const env = environment();
  const { draft: saved } = await call(env, 'drafts', 'PUT', draft);
  assert.equal((await call(env, 'publish', 'POST', { id: 'sample', revision: saved.revision })).status, 200);
  assert.equal(env.inspect().posts[0].richDoc.content.length, 1, 'trailing blank paragraph is dropped');
  assert.equal((await call(env, 'posts/edit', 'POST', { slug: 'sample' })).draft.revision, 1, 'a live draft is returned untouched');
  for (const action of ['delete', 'purge']) {
    const current = await env.DRAFTS.get('draft:sample', { type: 'json' });
    const { version } = await call(env, 'posts');
    assert.equal((await call(env, 'manage/batch', 'POST', { action, version, confirmation: '永久删除', items: [{ kind: 'draft', id: 'sample', revision: current.revision }] })).ok, true);
  }
  const { draft: rebuilt } = await call(env, 'posts/edit', 'POST', { slug: 'sample' });
  assert.equal(rebuilt.id, 'sample'); assert.equal(rebuilt.revision, 4, 'older copies on other devices stay out of date');
  assert.equal(rebuilt.updatedAt, env.inspect().posts[0].updatedAt);
  const edited = await call(env, 'drafts', 'PUT', { ...rebuilt, title: '改过' });
  assert.equal((await call(env, 'publish', 'POST', { id: 'sample', revision: edited.draft.revision })).status, 200);
  assert.deepEqual(env.inspect().posts.map(post => post.title), ['改过']);
});
test('about is edited as a draft and published to its own file, never into the article list', async () => {
  const env = environment({ about: { updatedAt: '2027-01-01T00:00:00.000Z', richDoc: doc('网名') } });
  const { draft: about } = await call(env, 'about/edit', 'POST', {});
  assert.equal(about.content.content[0].content[0].text, '网名');
  const saved = await call(env, 'drafts', 'PUT', { ...about, content: doc('新的介绍') });
  const result = await call(env, 'publish', 'POST', { id: 'about', revision: saved.draft.revision });
  assert.match(result.url, /#\/about$/);
  assert.equal(env.inspect().posts.length, 0);
  assert.equal(env.inspect().about.richDoc.content[0].content[0].text, '新的介绍');
  assert.equal((await call(env, 'posts')).about.updatedAt, env.inspect().about.updatedAt);
});
test('drafts without a title or category can be saved but not published', async () => {
  const env = environment();
  const { draft: saved } = await call(env, 'drafts', 'PUT', { ...draft, tag: '未分类' });
  const refused = await call(env, 'publish', 'POST', { id: 'sample', revision: saved.revision });
  assert.equal(refused.status, 400); assert.match(refused.error, /分类/); assert.equal(env.inspect().posts.length, 0);
});
test('publishing about through GitHub commits about.json next to the untouched article list', async () => {
  const env = environment(); delete env.LOCAL_CONTENT;
  Object.assign(env, { GITHUB_REPOSITORY: 'owner/site', GITHUB_BRANCH: 'main' });
  env.LOCAL_SESSION.githubToken = 'token';
  const encode = value => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))));
  const blobs = { posts: [{ id: 'a', slug: 'a', title: '旧文章', publishedAt: '2026-01-01', richDoc: doc('x') }], visibility: { hiddenSlugs: [] } };
  const sent = [], original = globalThis.fetch;
  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    const path = new URL(url).pathname.replace('/repos/owner/site/git/', '');
    if (method !== 'GET') { const data = JSON.parse(body); sent.push([path, data]); return Response.json({ sha: path === 'commits' ? 'new-commit' : 'sha' }); }
    if (path.startsWith('ref/')) return Response.json({ object: { sha: 'head' } });
    if (path.startsWith('commits/')) return Response.json({ tree: { sha: 'tree' } });
    if (path.startsWith('trees/')) return Response.json({ truncated: false, tree: [{ path: 'index.html' }, { path: 'content/published.json', sha: 'posts' }, { path: 'content/visibility.json', sha: 'visibility' }] });
    return Response.json({ content: encode(blobs[path.replace('blobs/', '')]) });
  };
  try {
    const { draft: about } = await call(env, 'about/edit', 'POST', {});
    const saved = await call(env, 'drafts', 'PUT', { ...about, content: doc('介绍') });
    const result = await call(env, 'publish', 'POST', { id: 'about', revision: saved.draft.revision });
    assert.equal(result.mode, 'github');
    const tree = sent.find(([path]) => path === 'trees')[1].tree;
    assert.deepEqual(tree.map(file => file.path), ['content/published.json', 'content/visibility.json', 'content/about.json']);
    assert.deepEqual(JSON.parse(tree[0].content), blobs.posts);
    assert.equal(JSON.parse(tree[2].content).richDoc.content[0].content[0].text, '介绍');
    assert.deepEqual(sent.at(-1), ['refs/heads/main', { sha: 'new-commit', force: false }]);
  } finally { globalThis.fetch = original; }
});
