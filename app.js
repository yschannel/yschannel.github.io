import { aboutDoc, posts, resolveRoute } from './readings.mjs?v=20270102c';
import { buildCatalog, hex } from './catalog.mjs?v=20270102';
import { createBreech } from './breech.mjs?v=20270102';
import { escapeText as escapeHTML, renderRichNode, sectionsFromRichDoc } from './rich-text.mjs?v=20270102';

const SITE = '昼夜不息，盈科而后进';
const ABOUT = {
  title: '关于我', signature: 'Issui',
  // 正文在写作台里改，存在 content/about.json。这两句只在读不到那份文件时用。
  body: [
    '网名：壹水 / Issui / Kagami',
    '这个博客用来记录我的经历和思考。'
  ],
  links: [['GitHub', 'https://github.com/yschannel'], ['X', 'https://x.com/HitomiKagami_']]
};

const $ = id => document.getElementById(id);
const papers = $('papers'), stack = $('stack'), head = $('head'), reader = $('reader');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const catalog = buildCatalog(posts);
const breech = createBreech({ papers, stack, machine: $('machine'), glow: $('glow') });
const dots = date => date.replaceAll('-', '.');

/* —— 明暗 —— */
const themeButton = $('theme');
function paintTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeButton.setAttribute('aria-label', theme === 'dark' ? '换成亮色' : '换成暗色');
  themeButton.title = themeButton.getAttribute('aria-label');
  document.querySelector('meta[name=theme-color]').content = theme === 'dark' ? '#2d3136' : '#eaeae9';
}
paintTheme(document.documentElement.dataset.theme);
themeButton.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('theme', next); } catch { /* 隐私模式下只在这一页有效 */ }
  if (document.startViewTransition && !calm.matches) document.startViewTransition(() => paintTheme(next));
  else paintTheme(next);
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', event => {
  let saved = null;
  try { saved = localStorage.getItem('theme'); } catch { /* 同上 */ }
  if (!saved) paintTheme(event.matches ? 'dark' : 'light');
});

/* —— 首页 —— */
function rowHTML({ href, slot, hash, title, note }, index) {
  return `<div class="row item" data-href="${href}" style="--away:${index % 2 ? 102 : -102}vw"><span class="light" aria-hidden="true"></span><div class="plate"><a href="${href}"><span class="wrap entry"><span class="entry-id"><b>${slot}</b>-${hash}</span><span class="entry-title">${escapeHTML(title)}</span><span class="entry-date">${note}</span></span></a></div></div>`;
}
const rows = catalog.entries.map(({ post, slot, hash }) => ({ href: `#/posts/${post.slug}`, slot, hash, title: post.title, note: `${post.isDemo ? '示例 ' : ''}${dots(post.publishedAt)}` }));
rows.push({ href: '#/about', slot: '0', hash: catalog.aboutId.slice(2), title: ABOUT.title, note: ABOUT.signature });
$('foot').insertAdjacentHTML('beforebegin', rows.map(rowHTML).join(''));
const items = [...stack.querySelectorAll('.item')];
const rowFor = href => items.find(item => item.dataset.href === href);

$('rail').innerHTML = `<button type="button" class="slot all" data-category="">全部</button><a class="slot" href="#/about" data-from-head><b>0</b>关于我</a>` + catalog.slots.slice(1).map((name, index) => name
  ? `<button type="button" class="slot" data-category="${escapeHTML(name)}"><b>${hex(index + 1)}</b>${escapeHTML(name)}</button>`
  : `<span class="vacant" aria-hidden="true">${hex(index + 1)}</span>`).join('');

let category = '';
let timers = [];
function showCategory(name, { roll = false } = {}) {
  timers.forEach(clearTimeout);
  timers = [];
  category = name;
  const entry = catalog.categories.find(item => item.name === name);
  const count = entry ? entry.count : posts.length;
  const sum = digits => `hash("${name}") = ${digits}`;
  const settle = () => {
    stack.classList.add('refit');
    // 最后一张是「关于我」，不属于任何分类，只在「全部」里出现
    items.forEach((item, index) => item.classList.toggle('gone', !!name && catalog.entries[index]?.post.tag !== name));
    document.querySelectorAll('.slot[data-category]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.category === name)));
    $('found').textContent = count ? `${count} 篇` : '这一格还空着';
    const size = catalog.slots.length;
    $('calc').textContent = entry ? `${sum(entry.hash)} % ${size} = ${hex(entry.home)}${entry.slot !== entry.home ? `，已占用 → ${hex(entry.slot)}` : ''}` : '';
    $('status').textContent = `${name || '全部文章'}，${count} 篇`;
    timers.push(setTimeout(() => stack.classList.remove('refit'), 320));
  };
  if (!entry || !roll || calm.matches) { settle(); return; }
  // 哈希值一位一位算出来，算完纸条才动
  for (let digit = 0; digit < 8; digit += 1) {
    timers.push(setTimeout(() => {
      $('calc').textContent = sum([...entry.hash].map((char, place) => place < digit ? char : hex((parseInt(char, 16) * 7 + digit * 5 + place) % 16)).join(''));
    }, digit * 26));
  }
  timers.push(setTimeout(settle, 8 * 26));
}
$('rail').addEventListener('click', event => {
  const button = event.target.closest('[data-category]');
  if (!button) return;
  const name = button.dataset.category;
  if (name || category) showCategory(name === category ? '' : name, { roll: true });
});

/* —— 文章 —— */
function renderBlock(block) {
  if (block.type === 'rich') return renderRichNode(block.node);
  if (block.type === 'image') return `<figure><button type="button" class="article-image" data-image="${escapeHTML(block.src)}" data-caption="${escapeHTML(block.caption)}" aria-label="放大图片：${escapeHTML(block.alt)}"><img src="${escapeHTML(block.src)}" alt="${escapeHTML(block.alt)}" width="${block.width}" height="${block.height}" loading="lazy" decoding="async"></button><figcaption>${escapeHTML(block.caption)}</figcaption></figure>`;
  if (block.type === 'quote') return `<blockquote><p>${escapeHTML(block.text)}</p></blockquote>`;
  if (block.type === 'list') return `<ul>${block.items.map(item => `<li>${escapeHTML(item)}</li>`).join('')}</ul>`;
  if (block.type === 'code') return `<pre><code>${escapeHTML(block.text)}</code></pre>`;
  if (block.type === 'spoiler') return `<details class="spoiler"><summary>${escapeHTML(block.title)}</summary><p>${escapeHTML(block.text)}</p></details>`;
  return `<p>${escapeHTML(block.text)}</p>`;
}
const back = '<a class="back" href="#/">← 合上</a>';
function articleHTML({ post, id }) {
  const sections = post.sections ?? (post.richDoc ? sectionsFromRichDoc(post.richDoc) : [{ id: 'main-text', title: '正文', blocks: [...post.body.map(text => ({ type: 'p', text })), ...(post.spoiler ? [{ type: 'spoiler', title: '剧透提示 · 点击展开', text: post.spoiler }] : [])] }]);
  const titled = sections.filter(section => post.sections || section.blocks[0]?.node?.type === 'heading');
  const toc = titled.length > 2 ? `<details class="toc"><summary>目录</summary><ol>${titled.map(section => `<li><button type="button" data-section="${section.id}">${escapeHTML(section.title)}</button></li>`).join('')}</ol></details>` : '';
  return `${back}<article><p class="reader-id">${id}</p><h1 tabindex="-1">${escapeHTML(post.title)}</h1><p class="meta"><span>${escapeHTML(post.tag)}</span><time datetime="${post.publishedAt}">${dots(post.publishedAt)}</time>${post.isDemo ? '<span>示例文章，用来试排版</span>' : ''}</p>${post.intro ? `<p class="lead">${escapeHTML(post.intro)}</p>` : ''}${toc}<div class="prose">${sections.map(section => `<section id="${section.id}">${post.sections ? `<h2>${escapeHTML(section.title)}</h2>` : ''}${section.blocks.map(renderBlock).join('')}</section>`).join('')}</div></article><p class="reader-end">${back}</p>`;
}
const aboutHTML = () => `${back}<article><p class="reader-id">${catalog.aboutId}</p><h1 tabindex="-1">${ABOUT.title}</h1><div class="prose">${aboutDoc ? renderRichNode(aboutDoc) : ABOUT.body.map(text => `<p>${escapeHTML(text)}</p>`).join('')}<p class="links">${ABOUT.links.map(([name, url]) => `<a href="${url}" rel="me">${name}</a>`).join('')}</p></div></article>`;
const missingHTML = () => `${back}<article><h1 tabindex="-1">没有这篇文章</h1><div class="prose"><p>它可能改了链接，或者已经撤下了。</p></div></article>`;

reader.addEventListener('click', event => {
  const jump = event.target.closest('[data-section]');
  if (jump) $(jump.dataset.section)?.scrollIntoView({ behavior: calm.matches ? 'instant' : 'smooth', block: 'start' });
  const image = event.target.closest('[data-image]');
  if (image) {
    $('viewer-image').src = image.dataset.image;
    $('viewer-image').alt = image.querySelector('img').alt;
    $('viewer-caption').textContent = image.dataset.caption;
    $('image-viewer').showModal();
  }
});
$('close-image').addEventListener('click', () => $('image-viewer').close());

/* —— 路由：首页和文章之间的开合 —— */
function resolve(hash) {
  if (hash === '#/about') return { kind: 'about', href: hash, title: `${ABOUT.title} · ${SITE}`, html: aboutHTML };
  const route = resolveRoute(hash);
  if (route.kind === 'post') return { kind: 'post', href: hash, title: `${route.post.title} · ${SITE}`, html: () => articleHTML(catalog.entries.find(entry => entry.post === route.post)) };
  if (route.kind === 'home') return { kind: 'home', title: SITE };
  return { kind: 'missing', title: `没有这篇文章 · ${SITE}`, html: missingHTML };
}
let current = null;
let cut = null;        // 从哪张纸下面裂开
let nextCut = null;
let homeScroll = 0;

// 首页临时钉在屏幕上，下面的文章才能提前排好版、不跳动
function liftPapers() {
  papers.classList.add('flying');
  stack.style.marginTop = `${-homeScroll}px`;
  papers.hidden = false;
  papers.inert = true;
  themeButton.classList.toggle('away', homeScroll > 40); // 首页滚下去时按钮本来就不在屏幕里
}
function landPapers(visible) {
  papers.classList.remove('flying');
  stack.style.marginTop = '';
  papers.hidden = !visible;
  papers.inert = !visible;
  themeButton.classList.remove('away');
}
const scrollPage = top => window.scrollTo({ top, behavior: 'instant' });

async function openReader(route) {
  homeScroll = window.scrollY;
  cut = nextCut ?? rowFor(route.href) ?? head;
  liftPapers();
  reader.innerHTML = route.html();
  reader.hidden = false;
  document.documentElement.classList.add('reading');
  scrollPage(0);
  reader.querySelector('h1').focus({ preventScroll: true });
  if (!calm.matches && !await breech.open(cut)) return;
  landPapers(false);
}
async function closeReader() {
  if (category && cut?.classList.contains('gone')) showCategory('');
  cut ??= head;
  liftPapers();
  // 直接打开文章链接再返回时，让那张纸出现在屏幕里
  const top = cut.offsetTop, limit = Math.max(0, stack.offsetHeight - innerHeight);
  if (top + cut.offsetHeight < homeScroll + 80 || top > homeScroll + innerHeight - 80) homeScroll = cut === head ? 0 : Math.min(limit, Math.max(0, top - innerHeight / 2));
  stack.style.marginTop = `${-homeScroll}px`;
  if (!calm.matches && !await breech.close(cut)) return;
  reader.hidden = true;
  reader.replaceChildren();
  document.documentElement.classList.remove('reading');
  landPapers(true);
  scrollPage(homeScroll);
  (cut === head ? $('rail').querySelector('[data-from-head]') : cut.querySelector('a')).focus({ preventScroll: true });
}
function go(hash, { animate = true } = {}) {
  const route = resolve(hash), from = current;
  current = route;
  document.title = route.title;
  const wasHome = !from || from.kind === 'home';
  breech.stop();
  if (route.kind === 'home') {
    if (!wasHome) closeReader();
    else landPapers(true);
  } else if (wasHome && animate) {
    if (papers.classList.contains('flying')) { landPapers(true); scrollPage(homeScroll); } // 正在合上时又点开
    openReader(route);
  } else {
    cut = rowFor(route.href) ?? head;
    landPapers(false);
    reader.innerHTML = route.html();
    reader.hidden = false;
    document.documentElement.classList.add('reading');
    scrollPage(0);
  }
  nextCut = null;
}
document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#/"]');
  if (link && papers.contains(link)) nextCut = link.hasAttribute('data-from-head') ? head : link.closest('.row');
});
window.addEventListener('hashchange', () => go(location.hash));
window.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || $('image-viewer').open || current.kind === 'home') return;
  event.preventDefault();
  location.hash = '#/';
});
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
showCategory('');
stack.classList.remove('refit');
go(location.hash, { animate: false });
