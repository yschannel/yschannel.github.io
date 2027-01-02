import { build } from 'esbuild';
import { copyFile, mkdir, readdir } from 'node:fs/promises';

await mkdir('admin/dist/fonts', { recursive: true });
await build({ entryPoints: ['admin/editor.js'], bundle: true, format: 'esm', target: 'es2022', minify: true, outfile: 'admin/dist/editor.js', legalComments: 'eof' });
for (const file of ['index.html', 'editor.css']) await copyFile(`admin/${file}`, `admin/dist/${file}`);
// 写作台部署在另一个网址，字体和图标各带一份
for (const file of await readdir('assets/fonts')) if (/\.(woff2|css|txt)$/.test(file)) await copyFile(`assets/fonts/${file}`, `admin/dist/fonts/${file}`);
await copyFile('assets/icon.svg', 'admin/dist/icon.svg');
console.log('Editor built in admin/dist');
