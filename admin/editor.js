import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { escapeText, extractText } from '../rich-text.mjs';
import { Spoiler, unwrapCurrentSpoiler } from './spoiler.mjs';
import { ABOUT, UNSORTED, UNTITLED, mergeArticles, numbering, planItems, sameDraft, whenText } from './articles.mjs';
import { SignedOut, api, connect, download, fork, imageData, local, session, syncDrafts, upload } from './store.mjs';

const $ = id => document.getElementById(id);
const on = (id, type, handler) => $(id).addEventListener(type, handler);
const emptyDocument = () => ({ type: 'doc', content: [{ type: 'paragraph' }] });
const today = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
const siteUrl = () => session.siteUrl || 'https://yschannel.github.io';

/* —— 提示和弹出的菜单 —— */
function notify(message) {
  $('toast-text').textContent = message; $('toast').hidden = false;
  clearTimeout(notify.timer); notify.timer = setTimeout(() => { $('toast').hidden = true; }, 4500);
}
const report = error => notify(error.message || '没有完成，再试一次');
function toggleMenu(id, open = $(id).hidden) {
  for (const name of ['list-menu', 'write-menu']) { const show = name === id && open; $(name).hidden = !show; $(`${name}-button`).setAttribute('aria-expanded', String(show)); }
  $('veil').hidden = !open;
}
const closeMenus = () => toggleMenu('list-menu', false);
on('veil', 'click', closeMenus);
on('list-menu-button', 'click', () => toggleMenu('list-menu'));
on('write-menu-button', 'click', () => toggleMenu('write-menu'));
for (const id of ['list-menu', 'write-menu']) on(id, 'click', closeMenus);

/* —— 明暗 —— */
function paintTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('theme').textContent = theme === 'dark' ? '换成亮色' : '换成暗色';
  document.querySelector('meta[name=theme-color]').content = theme === 'dark' ? '#2d3136' : '#eaeae9';
}
paintTheme(document.documentElement.dataset.theme);
on('theme', 'click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('theme', next); } catch { /* 隐私模式下只在这一页有效 */ }
  paintTheme(next);
});

/* —— 键盘弹出来时，写作台跟着变矮 —— */
const viewport = window.visualViewport;
function fitScreen() {
  if (!viewport || viewport.scale > 1.01) return;
  document.documentElement.style.setProperty('--screen', `${viewport.height}px`);
  document.documentElement.style.setProperty('--screen-top', `${viewport.offsetTop}px`);
}
viewport?.addEventListener('resize', fitScreen);
viewport?.addEventListener('scroll', fitScreen);
fitScreen();

/* —— 列表 —— */
let posts = null, aboutInfo = null, listVersion = null, filter = 'all', sure = '', notice = '';
try { const cached = JSON.parse(localStorage.getItem('desk-posts')); if (cached) ({ posts, about: aboutInfo } = cached); } catch { /* 没有缓存就等后台 */ }
async function catalog() {
  const { rows, about } = mergeArticles(await local.all(), posts ?? [], aboutInfo);
  return { rows, about, numbers: numbering(rows) };
}
async function renderList() {
  const { rows, about, numbers } = await catalog();
  const trash = route.view === 'trash', waiting = session.authenticated && !posts;
  const groups = { draft: rows.filter(row => row.state === 'draft'), live: rows.filter(row => row.state === 'live'), trash: rows.filter(row => row.state === 'trash') };
  const shown = trash ? groups.trash : filter === 'all' ? [...groups.draft, ...groups.live] : groups[filter];
  $('list-title').textContent = trash ? '回收站' : '写作台';
  $('leave-trash').hidden = !trash; $('list-menu-button').hidden = trash; $('filters').hidden = trash; $('create').closest('.bottom').hidden = trash;
  $('open-trash').textContent = groups.trash.length ? `回收站（${groups.trash.length}）` : '回收站';
  $('logout').hidden = !session.authenticated || session.mode === 'local'; $('open-site').href = `${siteUrl()}/`;
  $('filters').innerHTML = [['all', '全部', groups.draft.length + groups.live.length], ['draft', '草稿', groups.draft.length], ['live', '已发布', groups.live.length]]
    .map(([key, name, count]) => `<button type="button" class="chip${filter === key ? ' on' : ''}" aria-pressed="${filter === key}" data-filter="${key}"><span>${name}</span><span class="mono">${count}</span></button>`).join('');
  const line = (key, { slot, hash }, title, sub) => `<div class="strip"><div class="sheet"><div class="col"><button type="button" class="entry" data-open="${escapeText(key)}"><span class="entry-id"><b>${slot}</b>-${hash}</span><span class="entry-text"><span class="name">${escapeText(title)}</span><span class="sub">${escapeText(sub)}</span></span></button></div></div></div>`;
  const name = row => row.title || '还没起名字';
  const describe = row => row.state === 'draft' ? ['草稿', row.tag, whenText(row.updatedAt)] : ['已发布', row.tag, row.dirty ? '有改动没更新' : row.publishedAt.replaceAll('-', '.')];
  const html = waiting ? [] : trash
    ? shown.map(row => `<div class="strip"><div class="sheet"><div class="col binned"><span class="name">${escapeText(name(row))}</span><button type="button" class="chip" data-restore="${escapeText(row.key)}">恢复</button><button type="button" class="chip" data-purge="${escapeText(row.key)}">${sure === row.key ? '真的删掉？' : '彻底删除'}</button></div></div></div>`)
    : shown.map(row => line(row.key, numbers.of(row), name(row), describe(row).filter(Boolean).join(' · ')));
  if (!trash && !waiting && filter === 'all') html.push(line(ABOUT, numbers.about, '关于我', about.dirty ? '有改动没更新' : '固定在最后一张'));
  $('rows').innerHTML = html.join('');
  const empty = trash ? '回收站是空的。' : filter === 'draft' ? '没有草稿。' : filter === 'live' ? '还没有发布过文章。' : '';
  const login = '<a href="/auth/login">用 GitHub 登录</a>';
  $('list-note').innerHTML = waiting ? '正在读取…' : !session.known ? '连不上后台。写的东西会先存在这台设备上。' : !session.authenticated ? (session.configured ? `${login}，才能看到全部文章、同步和发布。` : '后台还没有配置登录，写的东西只存在这台设备上。') : escapeText(notice || (shown.length ? '' : empty));
}
let refreshing = null, refreshedAt = 0;
async function refresh() {
  if (!session.known) await connect();
  if (!session.authenticated) return isList() ? renderList() : paintWriting();
  refreshing ??= (async () => {
    try {
      const [articles] = await Promise.all([api('posts'), syncDrafts(current?.id)]);
      posts = articles.posts; aboutInfo = articles.about; listVersion = articles.version; notice = ''; refreshedAt = Date.now();
      try { localStorage.setItem('desk-posts', JSON.stringify({ posts, about: aboutInfo })); } catch { /* 缓存满了不影响使用 */ }
    } catch (error) { if (!(error instanceof SignedOut)) notice = `${error.message}。现在看到的可能不是最新的。`; posts ??= []; }
    finally { refreshing = null; }
    if (isList()) await renderList(); else if (current) paintWriting();
  })();
  return refreshing;
}
const findRow = async key => (await catalog()).rows.find(row => row.key === key);
async function manage(row, action) {
  if (!session.authenticated) throw new Error('要先登录');
  // 还没传上去的草稿先存一份，才能进回收站
  if (action === 'delete' && row.draft && (row.draft.unsynced || !row.draft.revision)) row = { ...row, draft: await upload(await local.get(row.draft.id)) };
  const items = planItems(row, action);
  if (!items.length) return;
  const version = (await api('posts')).version;
  const result = await api('manage/batch', 'POST', { action, items, version, ...(action === 'purge' ? { confirmation: '永久删除' } : {}) });
  for (const item of result.results) if (item.draft) await local.put({ ...item.draft, unsynced: false });
  const failed = result.results.find(item => !item.ok);
  if (failed) throw new Error(failed.error);
}
let managing = false;
async function act(task, done) {
  if (managing) return;
  managing = true;
  try { await task(); if (done) notify(done); } catch (error) { report(error); }
  managing = false;
  await refresh();
}
on('filters', 'click', event => { const key = event.target.closest('[data-filter]')?.dataset.filter; if (key) { filter = key; renderList(); } });
on('rows', 'click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  const { open, restore, purge } = button.dataset;
  if (open) { if (button.disabled) return; button.disabled = true; try { go(`#/edit/${await ensureDraft(open)}`); } catch (error) { report(error); } button.disabled = false; }
  if (restore) act(async () => manage(await findRow(restore), 'restore'), '放回草稿了');
  if (purge && sure !== purge) { sure = purge; renderList(); }
  else if (purge) { sure = ''; act(async () => manage(await findRow(purge), 'purge'), '删掉了'); }
});
on('create', 'click', () => { const draft = newDraft(); pending.set(draft.id, draft); go(`#/edit/${draft.id}`); });
on('open-trash', 'click', () => go('#/trash'));
on('leave-trash', 'click', () => up('#/'));
on('logout', 'click', async () => { try { await flush(); await api('logout', 'POST', {}); } catch { /* 退出失败时刷新也能看出来 */ } try { localStorage.removeItem('desk-posts'); } catch {} location.reload(); });

/* —— 打开一篇 —— */
const pending = new Map(); // 刚点「写一篇」、还没写字的，不存
function newDraft() {
  const id = crypto.randomUUID();
  return { id, title: '', tag: '', slug: `article-${today()}-${id.slice(0, 8)}`, publishedAt: today(), intro: '', content: emptyDocument(), revision: 0, unsynced: true, updatedAt: new Date().toISOString() };
}
// 列表里的一行可能只有博客上的文章，没有草稿；打开之前先补一份。返回草稿的 id。
async function ensureDraft(key) {
  const mine = await local.get(key);
  if (mine && !mine.deletedAt && !mine.purged) { if (!mine.content) await download(key); return key; }
  if (!mine && session.authenticated && !key.startsWith('post:') && key !== ABOUT) try { return (await download(key)).id; } catch (error) { if (error.status !== 404) throw error; }
  const row = key === ABOUT ? null : await findRow(key);
  if (key !== ABOUT && !row?.post) throw new Error('没有找到这篇');
  if (!session.authenticated) throw new Error('要先登录');
  const { draft } = key === ABOUT ? await api('about/edit', 'POST', {}) : await api('posts/edit', 'POST', { slug: row.post.slug });
  await local.put({ ...draft, unsynced: false });
  return draft.id;
}
let current = null, editor = null, composing = false, version = 0, savedVersion = 0, localTimer, cloudTimer, saving = false;
const PostImage = Image.extend({
  // 已发布的图片存的是博客上的相对路径，写作台里要补全网址才看得到
  renderHTML({ HTMLAttributes }) { const src = HTMLAttributes.src ?? ''; return ['img', { ...HTMLAttributes, src: src.startsWith('assets/') ? `${siteUrl()}/${src}` : src }]; }
}).configure({ allowBase64: true });
function mountEditor(content) {
  editor?.destroy();
  composing = false;
  // 每篇文章用一个新的编辑器，撤销不会退到上一篇里去
  editor = new Editor({
    element: $('editor'), content,
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false } }), PostImage, Spoiler],
    editorProps: {
      attributes: { 'aria-label': '正文', role: 'textbox', 'aria-multiline': 'true' },
      handleDOMEvents: {
        compositionstart() { composing = true; clearTimeout(localTimer); clearTimeout(cloudTimer); return false; },
        compositionend() { composing = false; setTimeout(() => { if (!editor.isDestroyed) { touch(); paintTools(); } }, 0); return false; }
      },
      handlePaste(view, event) { return takeImages(event.clipboardData?.files, event); },
      handleDrop(view, event, slice, moved) { return !moved && takeImages(event.dataTransfer?.files, event); }
    },
    onUpdate: () => touch(), onSelectionUpdate: () => paintTools(), onTransaction: () => paintTools()
  });
}
function load(draft) {
  current = { ...draft, title: draft.title === UNTITLED ? '' : draft.title, tag: draft.tag === UNSORTED ? '' : draft.tag };
  version = savedVersion = 0;
  const about = current.id === ABOUT;
  $('title').value = current.title; $('title').readOnly = about;
  $('published-at').value = current.publishedAt; $('intro').value = current.intro ?? ''; $('slug').value = current.slug;
  $('slug-field').hidden = true; $('open-slug').hidden = false;
  $('write-menu-button').hidden = about;
  $('more-tools').hidden = true; $('toggle-tools').textContent = '更多'; $('toggle-tools').setAttribute('aria-expanded', 'false');
  mountEditor(structuredClone(current.content));
  current.content = editor.getJSON();
  paintWriting(); paintTools();
  requestAnimationFrame(growTitle);
  $('write-scroll').scrollTop = 0;
}

/* —— 保存：先存本机，停一会儿再同步 —— */
const snapshot = () => ({ ...current, title: $('title').value.replace(/\s*\n\s*/g, ' ').trim(), slug: $('slug').value.trim(), publishedAt: $('published-at').value || current.publishedAt, intro: $('intro').value, content: editor.getJSON() });
function touch() {
  if (!current) return;
  version += 1;
  if (composing) return;
  clearTimeout(localTimer); localTimer = setTimeout(() => saveLocal().catch(() => notify('这台设备存不下了，先导出一份备份')), 400);
  clearTimeout(cloudTimer); cloudTimer = setTimeout(() => saveCloud().catch(() => paintStatus()), 15000);
  $('editor').classList.toggle('blank', editor.isEmpty);
}
async function saveLocal() {
  if (!current || composing || version === savedVersion) return;
  clearTimeout(localTimer);
  const mark = version, next = snapshot();
  // 编辑器自己补空段落也会触发更新，内容没变就不算改动
  if (sameDraft(next, current)) { savedVersion = Math.max(savedVersion, mark); return; }
  const draft = { ...next, updatedAt: new Date().toISOString(), unsynced: true };
  const id = draft.id;
  current = draft; savedVersion = Math.max(savedVersion, mark); pending.delete(id);
  await local.put(draft);
  if (current?.id === id) paintWriting();
}
let uploading = Promise.resolve();
// 一次只传一份，排队进行
function saveCloud() {
  const run = async () => {
    await saveLocal();
    clearTimeout(cloudTimer);
    if (!current?.unsynced || pending.has(current.id) || !session.authenticated) return;
    const draft = current;
    saving = true; paintStatus();
    try {
      const saved = await upload(draft);
      if (current?.id === draft.id) current = { ...current, revision: saved.revision, ...(current.updatedAt === draft.updatedAt ? { updatedAt: saved.updatedAt, unsynced: false } : {}) };
    } catch (error) {
      if (error.status !== 409) throw error;
      const copy = await fork(draft);
      await download(draft.id).catch(() => local.remove(draft.id));
      if (current?.id === draft.id) { current = { ...current, id: copy.id, slug: copy.slug, title: copy.title, tag: copy.tag, revision: 0, unsynced: true }; $('title').value = copy.title; $('title').readOnly = false; $('slug').value = copy.slug; $('write-menu-button').hidden = false; trail[trail.length - 1] = `#/edit/${copy.id}`; route = { ...route, id: copy.id }; history.replaceState(null, '', trail.at(-1)); paintWriting(); }
      notify('别的设备也改过这篇。你这份另存成了一篇新草稿。');
    } finally { saving = false; paintStatus(); }
  };
  const result = uploading.then(run, run);
  uploading = result.catch(() => {});
  return result;
}
const flush = async () => { try { await saveLocal(); await saveCloud(); } catch { /* 本机已经有了，下次打开列表会再传 */ } };
function paintStatus() {
  if (!current) return;
  const words = extractText(current.content).replace(/\s/g, '').length, count = words ? ` · ${words} 字` : '';
  const live = liveRow && liveRow.state === 'live';
  const status = $('save-status');
  if (saving) status.textContent = '正在保存…';
  else if (session.known && !session.authenticated && session.configured) status.innerHTML = '存在这台设备了，<a href="/auth/login">登录</a>后同步';
  else if (live && (current.unsynced || version !== savedVersion || liveRow.dirty)) status.textContent = '已保存，博客上还是旧的';
  else status.textContent = current.unsynced && !pending.has(current.id) && !session.known ? '存在这台设备了' : pending.has(current.id) ? '' : `已保存${count}`;
}
let liveRow = null, numbers = null;
// 顶栏、编号、发布页上跟着文章变的东西
async function paintWriting() {
  const id = current?.id;
  if (!id) return;
  const found = await catalog();
  if (current?.id !== id) return;
  const about = id === ABOUT;
  liveRow = about ? { state: 'live', dirty: found.about.dirty } : found.rows.find(row => row.key === id) ?? null;
  numbers = found.numbers;
  const live = liveRow?.state === 'live', { slot, hash } = about ? numbers.about : numbers.of(current), title = current.title || '还没起名字';
  $('write-id').textContent = `${slot}-${hash}`;
  $('to-send').textContent = live ? '更新' : '发布';
  $('withdraw').hidden = !live;
  $('send-slot').textContent = slot; $('send-hash').textContent = `-${hash}`; $('send-title').textContent = title;
  const placed = numbers.categories.some(item => item.name === current.tag);
  $('seam').classList.toggle('lit', placed);
  $('categories').innerHTML = numbers.categories.map(item => `<button type="button" class="chip${item.name === current.tag ? ' on' : ''}" aria-pressed="${item.name === current.tag}" data-category="${escapeText(item.name)}"><b class="mono">${item.slot}</b><span>${escapeText(item.name)}</span></button>`).join('');
  const slugOk = /^[a-z0-9][a-z0-9-]{0,100}$/.test($('slug').value);
  $('send').disabled = sending || !current.title || !placed || !slugOk || !session.authenticated;
  $('send').textContent = sending ? '正在发…' : !session.authenticated ? '登录后才能发布' : !current.title ? '先回去起个标题' : !placed ? '先选一格' : !slugOk ? '链接还不能用' : live ? '更新这篇' : '发布';
  $('editor').classList.toggle('blank', editor.isEmpty);
  paintStatus();
}

/* —— 标题 —— */
function growTitle() { const title = $('title'); title.style.height = 'auto'; title.style.height = `${title.scrollHeight}px`; }
on('title', 'input', () => { growTitle(); touch(); });
on('title', 'keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); editor.commands.setTextSelection(1); editor.view.focus(); } });
window.addEventListener('resize', growTitle);

/* —— 格式栏 —— */
const commands = {
  heading: chain => chain.toggleHeading({ level: 2 }), bold: chain => chain.toggleBold(), italic: chain => chain.toggleItalic(), underline: chain => chain.toggleUnderline(),
  blockquote: chain => chain.toggleBlockquote(), bulletList: chain => chain.toggleBulletList(), orderedList: chain => chain.toggleOrderedList(), codeBlock: chain => chain.toggleCodeBlock(),
  undo: chain => chain.undo(), redo: chain => chain.redo(), spoiler: chain => chain.wrapIn('spoiler')
};
const tools = document.querySelector('.tools');
// 点按钮时光标留在正文里，手机键盘不会收起来
tools.addEventListener('mousedown', event => { if (event.target.closest('button')) event.preventDefault(); });
tools.addEventListener('click', event => {
  const command = event.target.closest('[data-command]')?.dataset.command;
  if (!command || composing) return;
  if (command === 'image') $('image-file').click();
  else if (command === 'link') openLink();
  else commands[command](editor.chain().focus()).run();
});
on('toggle-tools', 'click', () => { const open = $('more-tools').hidden; $('more-tools').hidden = !open; $('toggle-tools').textContent = open ? '收起' : '更多'; $('toggle-tools').setAttribute('aria-expanded', String(open)); });
function spoilerInSelection() {
  let found = editor.isActive('spoiler');
  if (!found) editor.state.doc.nodesBetween(editor.state.selection.from, editor.state.selection.to, node => { if (node.type.name === 'spoiler') found = true; });
  return found;
}
function paintTools() {
  if (composing || !editor || editor.isDestroyed) return;
  for (const button of document.querySelectorAll('.tool-row [aria-pressed]')) button.setAttribute('aria-pressed', String(editor.isActive(button.dataset.command)));
  document.querySelector('[data-command=undo]').disabled = !editor.can().undo();
  document.querySelector('[data-command=redo]').disabled = !editor.can().redo();
  document.querySelector('[data-command=spoiler]').disabled = spoilerInSelection();
  const image = editor.isActive('image'), spoiler = !image && editor.isActive('spoiler');
  $('image-bar').hidden = !image; $('spoiler-bar').hidden = !spoiler;
  if (image && document.activeElement !== $('image-caption')) $('image-caption').value = editor.getAttributes('image').title ?? '';
  if (spoiler && document.activeElement !== $('spoiler-label')) $('spoiler-label').value = editor.getAttributes('spoiler').label;
}
on('image-caption', 'input', () => { const title = $('image-caption').value; editor.commands.updateAttributes('image', { title, alt: title || '文章配图' }); });
on('remove-image', 'click', () => editor.chain().focus().deleteSelection().run());
on('spoiler-label', 'input', () => editor.commands.updateAttributes('spoiler', { label: $('spoiler-label').value.slice(0, 120) }));
on('unwrap-spoiler', 'click', () => editor.chain().focus().command(unwrapCurrentSpoiler).run());
on('remove-spoiler', 'click', () => { if (editor.state.selection.node?.type.name === 'spoiler') editor.chain().focus().deleteSelection().run(); else editor.chain().focus().deleteNode('spoiler').run(); });

async function insertImages(files) {
  for (const file of files) {
    try {
      if (editor.isActive('image')) editor.commands.setTextSelection(editor.state.selection.to);
      editor.chain().focus().insertContent([{ type: 'image', attrs: { src: await imageData(file), alt: '文章配图' } }, { type: 'paragraph' }]).run();
    } catch (error) { report(error); }
  }
}
function takeImages(files, event) {
  const images = [...(files ?? [])].filter(file => file.type.startsWith('image/'));
  if (!images.length) return false;
  event.preventDefault(); insertImages(images);
  return true;
}
on('image-file', 'change', async () => { const files = [...$('image-file').files]; $('image-file').value = ''; await insertImages(files); });

function openLink() { $('link-url').value = editor.getAttributes('link').href ?? ''; $('unlink').hidden = !editor.isActive('link'); $('link-dialog').showModal(); $('link-url').focus(); }
on('cancel-link', 'click', () => $('link-dialog').close());
on('unlink', 'click', () => { $('link-dialog').close(); editor.chain().focus().extendMarkRange('link').unsetLink().run(); });
on('link-form', 'submit', event => {
  event.preventDefault();
  const typed = $('link-url').value.trim(), href = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
  if (!URL.canParse(href) || !typed) { notify('网址好像不对'); return; }
  $('link-dialog').close();
  const chain = editor.chain().focus();
  // 没选中文字就把网址本身放进去
  if (editor.state.selection.empty && !editor.isActive('link')) chain.insertContent({ type: 'text', text: typed, marks: [{ type: 'link', attrs: { href } }] }).run();
  else chain.extendMarkRange('link').setLink({ href }).run();
});

/* —— 这篇文章的操作 —— */
on('to-list', 'click', () => up('#/'));
on('to-send', 'click', async () => { await saveLocal(); if (current.id === ABOUT) await send(); else go(`#/edit/${current.id}/send`); });
on('export-draft', 'click', () => {
  const href = URL.createObjectURL(new Blob([JSON.stringify({ format: 'yschannel-draft-v1', draft: snapshot() }, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = href; link.download = `${$('slug').value || 'draft'}.json`; link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
});
on('import-draft', 'click', () => $('import-file').click());
on('import-file', 'change', async () => {
  const file = $('import-file').files[0]; $('import-file').value = '';
  if (!file) return;
  try {
    const payload = JSON.parse(await file.text());
    if (payload.format !== 'yschannel-draft-v1' || payload.draft?.content?.type !== 'doc') throw new Error();
    const fresh = newDraft(), { title, tag, intro, publishedAt, content } = payload.draft;
    await local.put({ ...fresh, title: title || '', tag: tag || '', intro: intro || '', publishedAt: publishedAt || fresh.publishedAt, content });
    go(`#/edit/${fresh.id}`);
  } catch { notify('这不是写作台导出的备份'); }
});
on('withdraw', 'click', () => act(async () => { await saveCloud(); await manage(await findRow(current.id), 'unpublish'); }, '撤回了，文章变回草稿'));
const moveToTrash = () => { $('bin-dialog').close(); return act(async () => {
  const id = current.id;
  if (pending.has(id)) { pending.delete(id); leave(); up('#/'); return; }
  await saveLocal();
  const row = await findRow(id);
  await saveCloud();
  await manage({ ...row, draft: await local.get(id) }, 'delete');
  leave(); up('#/');
}, '放进回收站了'); };
on('bin', 'click', () => { if (liveRow?.state === 'live') $('bin-dialog').showModal(); else moveToTrash(); });
on('cancel-bin', 'click', () => $('bin-dialog').close());
on('confirm-bin', 'click', moveToTrash);

/* —— 发布 —— */
let sending = false;
on('back-to-write', 'click', () => up(`#/edit/${current.id}`));
on('categories', 'click', event => { const name = event.target.closest('[data-category]')?.dataset.category; if (!name) return; chooseCategory(name); });
function chooseCategory(tag) { const before = current; current = { ...current, tag }; touchField(before); }
// 发布页上的改动马上存，编号要跟着变
async function touchField(before = current) {
  const next = { ...snapshot(), tag: current.tag };
  if (sameDraft(next, before)) return paintWriting();
  current = { ...next, updatedAt: new Date().toISOString(), unsynced: true }; pending.delete(current.id); savedVersion = version;
  const painting = paintWriting();
  await local.put(current).catch(report);
  clearTimeout(cloudTimer); cloudTimer = setTimeout(() => saveCloud().catch(() => {}), 15000);
  return painting;
}
for (const id of ['published-at', 'intro', 'slug']) on(id, 'input', () => { if (id === 'slug') $('slug').value = $('slug').value.toLowerCase().replace(/[^a-z0-9-]/g, ''); touchField(); });
on('open-slug', 'click', () => { $('slug-field').hidden = false; $('open-slug').hidden = true; $('slug').focus(); });
on('send', 'click', () => send());
async function send() {
  if (sending) return;
  if (!session.authenticated) { notify('要先登录'); return; }
  const update = liveRow?.state === 'live';
  sending = true; paintWriting(); $('to-send').disabled = true;
  try {
    await saveCloud();
    if (current.unsynced) throw new Error('刚才又有新改动，再点一次');
    const result = await api('publish', 'POST', { id: current.id, revision: current.revision });
    $('done-id').innerHTML = `<span>${$('write-id').textContent.split('-')[0]}</span>-${$('write-id').textContent.split('-')[1]}`;
    $('done-title').textContent = current.title;
    $('done-text').textContent = result.mode === 'local' ? '发到本机预览了。' : update ? '更新了，博客上一两分钟后换成新的。' : '发出去了，博客上一两分钟后能看到。';
    $('done-open').href = result.url;
    go('#/done', { replace: route.view === 'send' });
    refresh();
  } catch (error) { report(error); }
  sending = false; $('to-send').disabled = false; paintWriting();
}
on('done-back', 'click', () => up('#/'));

/* —— 在几个画面之间走。用网址的 # 部分，手机的返回手势才管用 —— */
const trail = [];
let route = { view: 'list' };
const isList = () => route.view === 'list' || route.view === 'trash';
function parse(hash) {
  const edit = hash.match(/^#\/edit\/([a-zA-Z0-9-]{1,80})(\/send)?$/);
  if (edit) return { view: edit[2] ? 'send' : 'write', id: edit[1] };
  return { view: hash === '#/trash' ? 'trash' : hash === '#/done' ? 'done' : 'list' };
}
function go(hash, { replace = false } = {}) { if (replace) { trail.pop(); location.replace(hash); } else location.hash = hash; }
// 要去的地方之前来过，就退回那一步，不然历史会越堆越长，返回键会在几篇文章之间打转
function up(hash) {
  const index = trail.lastIndexOf(hash), steps = trail.length - 1 - index;
  if (index < 0) go(hash, { replace: true });
  else if (steps) { trail.length = index + 1; history.go(-steps); }
}
function leave() { clearTimeout(localTimer); clearTimeout(cloudTimer); current = null; liveRow = null; editor?.destroy(); editor = null; }
let arriving = 0;
async function arrive() {
  const hash = location.hash || '#/', turn = ++arriving;
  if (trail.at(-1) !== hash) { if (trail.at(-2) === hash) trail.pop(); else trail.push(hash); }
  const next = parse(hash);
  closeMenus();
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  if (next.view === 'done' && !$('done-open').href) { up('#/'); return; }
  if (next.id && current?.id !== next.id) {
    await flush();
    if (turn !== arriving) return;
    leave();
    try {
      const draft = pending.get(next.id) ?? await local.get(await ensureDraft(next.id));
      if (turn !== arriving) return;
      load(draft);
    } catch (error) { if (turn !== arriving) return; report(error); up('#/'); return; }
  }
  if (!next.id && current) {
    const closing = current.id;
    await saveLocal().catch(report);
    if (turn !== arriving) return;
    if (next.view !== 'done') { const sync = saveCloud().catch(() => {}); await Promise.race([sync, new Promise(resolve => setTimeout(resolve, 1200))]); if (turn !== arriving) return; }
    pending.delete(closing);
    leave();
  }
  const before = route.view;
  route = next;
  for (const [id, show] of [['list-view', isList()], ['write-view', next.view === 'write'], ['send-view', next.view === 'send'], ['done-view', next.view === 'done']]) $(id).hidden = !show;
  document.title = next.view === 'write' || next.view === 'send' ? `${current.title || '新文章'} · 写作台` : next.view === 'trash' ? '回收站 · 写作台' : '写作台';
  if (isList()) { sure = ''; await renderList(); if (Date.now() - refreshedAt > 8000) refresh(); }
  if (next.view === 'write') { growTitle(); if (before !== 'send' && pending.has(next.id)) $('title').focus(); }
  if (next.view === 'send') { await paintWriting(); document.querySelector('#send-view .scroll').scrollTop = 0; $('send-title').focus({ preventScroll: true }); }
  if (next.view === 'done') $('done-title').focus({ preventScroll: true });
}
window.addEventListener('hashchange', () => arrive());
window.addEventListener('keydown', event => {
  if (event.isComposing || event.keyCode === 229 || composing) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); if (current) saveCloud().catch(report); }
  if (event.key === 'Escape' && !$('veil').hidden) closeMenus();
});
// 切到别的应用或锁屏时，手机随时可能把网页关掉，先存
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flush();
  else if (isList() && Date.now() - refreshedAt > 8000) refresh();
});
// 断网后恢复，把攒着的内容传上去
window.addEventListener('online', async () => { await refresh(); if (current) saveCloud().catch(() => {}); });
window.addEventListener('pagehide', () => { saveLocal().catch(() => {}); });
window.addEventListener('beforeunload', event => { if (current && version > savedVersion && !sameDraft(snapshot(), current)) event.preventDefault(); });

try { await local.ready; } catch { notify('这个浏览器存不了草稿，检查一下是不是无痕模式'); }
await connect();
await arrive();
