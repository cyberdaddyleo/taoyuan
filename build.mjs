// 构建：把 src/ 下的源码（含 three.js）打包成一个可直接打开的单文件 index.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'fs';

const r = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2019'],
  write: false,
  legalComments: 'none',
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const parts = readFileSync('src/template.html', 'utf8').split('/*BUNDLE*/');
const out = parts[0] + js + parts[1];
writeFileSync('index.html', out);
console.log('index.html built,', (out.length / 1024).toFixed(0) + ' KB');
