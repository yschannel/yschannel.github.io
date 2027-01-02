// 草稿先存在这台设备（IndexedDB），再同步到后台。断网、登录过期都不丢字。
import { UNSORTED, UNTITLED, sameDraft } from './articles.mjs';

const open = () => new Promise((resolve, reject) => {
  const request = indexedDB.open('yschannel-writing-desk', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'id' });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const ready = open();
async function run(mode, action) {
  const database = await ready;
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('drafts', mode), request = action(transaction.objectStore('drafts'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}
export const local = {
  ready,
  all: () => run('readonly', store => store.getAll()),
  get: id => run('readonly', store => store.get(id)),
  put: draft => run('readwrite', store => store.put(draft)),
  remove: id => run('readwrite', store => store.delete(id))
};

export const session = { authenticated: false, configured: false, known: false };
export class SignedOut extends Error {}
export async function api(path, method = 'GET', data) {
  let response;
  try {
    response = await fetch(`/api/${path}`, { method, credentials: 'same-origin', headers: { ...(data ? { 'Content-Type': 'application/json' } : {}), ...(session.csrf ? { 'X-CSRF-Token': session.csrf } : {}) }, body: data ? JSON.stringify(data) : undefined });
  } catch { throw new Error('连不上后台，检查一下网络'); }
  const result = await response.json().catch(() => ({ error: '后台没有正常回应，稍后再试' }));
  if (response.status === 401) { Object.assign(session, { authenticated: false, configured: true }); throw new SignedOut('登录过期了'); }
  if (!response.ok) throw Object.assign(new Error(result.error || '没有完成，再试一次'), { status: response.status });
  return result;
}
export async function connect() {
  try { Object.assign(session, await api('session'), { known: true }); }
  catch { session.known = false; }
}

const forServer = draft => ({ id: draft.id, title: draft.title || UNTITLED, tag: draft.tag || UNSORTED, slug: draft.slug, publishedAt: draft.publishedAt, intro: draft.intro, content: draft.content, revision: draft.revision });
export async function download(id) {
  const { draft } = await api(`drafts/${id}`);
  await local.put({ ...draft, unsynced: false });
  return { ...draft, unsynced: false };
}
// 传一份草稿上去。等待期间本机又改了的话，只更新修订号，新内容留给下一次。
export async function upload(draft) {
  const { draft: saved } = await api('drafts', 'PUT', forServer(draft));
  const latest = await local.get(draft.id);
  const moved = latest && latest.updatedAt !== draft.updatedAt;
  const next = moved ? { ...latest, revision: saved.revision, unsynced: true } : { ...draft, title: saved.title, tag: saved.tag, revision: saved.revision, updatedAt: saved.updatedAt, unsynced: false };
  await local.put(next);
  return next;
}
// 另一台设备改过同一篇：这边的内容另存一份，谁的都不覆盖
export async function fork(draft) {
  const id = crypto.randomUUID();
  const copy = { ...structuredClone(draft), id, slug: `${draft.slug.slice(0, 92)}-${id.slice(0, 8)}`, title: `${draft.title === UNTITLED ? '' : draft.title}（另一份）`, tag: draft.id === 'about' ? '' : draft.tag, revision: 0, unsynced: true, updatedAt: new Date().toISOString() };
  await local.put(copy);
  return copy;
}

// 和后台对一遍草稿。skip 是正开着的那篇，由编辑器自己同步。
export async function syncDrafts(skip) {
  const { drafts } = await api('drafts');
  const remote = new Map(drafts.map(meta => [meta.id, meta]));
  for (const meta of drafts) {
    if (meta.id === skip) continue;
    const mine = await local.get(meta.id);
    if (meta.purged) { if (!mine?.purged) await local.put({ id: meta.id, purged: true, revision: meta.revision, updatedAt: meta.updatedAt }); continue; }
    // 旧版写作台留下的记录没有同步标记，比一下内容再决定
    if (mine?.content && mine.unsynced === undefined) {
      const { draft } = await api(`drafts/${meta.id}`);
      const keep = mine.revision === draft.revision && mine.updatedAt > draft.updatedAt && !sameDraft(mine, draft);
      await local.put(keep ? { ...mine, unsynced: true } : { ...draft, unsynced: false });
      continue;
    }
    if (mine && mine.revision >= meta.revision) continue;
    if (mine?.unsynced && mine.content && !meta.deletedAt) await fork(mine);
    // 先只记标题，点开时再下载正文
    if (meta.slug) await local.put({ ...meta, unsynced: false });
    else await download(meta.id).catch(error => { if (error instanceof SignedOut) throw error; });
  }
  for (const mine of await local.all()) {
    if (mine.id === skip || mine.purged || mine.deletedAt || !mine.content) continue;
    if (!mine.unsynced && remote.has(mine.id)) continue;
    if (!mine.unsynced && mine.revision) continue;
    try { await upload(mine); }
    catch (error) { if (error.status !== 409) throw error; await fork(mine); await download(mine.id).catch(() => local.remove(mine.id)); }
  }
}

// 手机照片常有好几兆，先缩到网页够用的大小
export async function imageData(file) {
  const types = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  const limit = 2 * 1024 * 1024;
  const read = blob => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('图片读不出来')); reader.readAsDataURL(blob); });
  if (types.includes(file.type) && file.size <= (file.type === 'image/gif' ? limit : 600 * 1024)) return read(file);
  if (file.type === 'image/gif') throw new Error('动图太大了，要在 2 MB 以内');
  let bitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error('这种图片格式用不了，换成 JPG 或 PNG 试试'); }
  const canvas = document.createElement('canvas');
  for (const [edge, quality] of [[1800, 0.86], [1600, 0.78], [1200, 0.72]]) {
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // 不支持 WebP 的浏览器会退回 PNG，那就改用 JPEG
    let blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
    if (blob?.type !== 'image/webp') blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size <= limit) return read(blob);
  }
  throw new Error('图片太大了，先裁小一点');
}
