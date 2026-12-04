import { spawnSync } from 'node:child_process';
import { access, readdir, readFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../public/', import.meta.url));
const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && ['.js', '.mjs', '.html', '.css'].includes(extname(entry.name)))
  .map((entry) => resolve(entry.parentPath, entry.name));
for (const file of files) {
  const source = await readFile(file, 'utf8');
  if (/\.m?js$/.test(file)) {
    const result = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' });
    if (result.status !== 0) throw new Error('Lỗi cú pháp: ' + file);
  }
  const linkPattern = file.endsWith('.html')
    ? /(?:src|href)=["'](\.{1,2}\/[^"'?#]+)["']/g
    : /from\s+["'](\.{1,2}\/[^"'?#]+)["']/g;
  const references = source.matchAll(linkPattern);
  for (const [, reference] of references) await access(resolve(dirname(file), reference));
}
console.log('Đã kiểm tra cú pháp và đường dẫn nội bộ của ' + files.length + ' tệp.');
