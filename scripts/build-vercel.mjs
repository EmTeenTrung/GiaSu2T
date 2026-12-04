import { cp, mkdir, readdir } from 'node:fs/promises';

const frontend = new URL('../frontend/', import.meta.url);
const publicDir = new URL('../public/', import.meta.url);
await mkdir(publicDir, { recursive: true });

// Chỉ đưa trang HTML và tài nguyên của giao diện lên CDN.
for (const entry of await readdir(frontend, { withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith('.html')) {
    await cp(new URL(entry.name, frontend), new URL(entry.name, publicDir));
  }
}

for (const folder of ['assets/', 'pages/']) {
  await cp(new URL(folder, frontend), new URL(folder, publicDir), {
    recursive: true,
    filter: (source) => !/(?:^|[/\\])\.(?!\.?[/\\])[^/\\]+(?:[/\\]|$)/.test(source),
  });
}

console.log('Đã sao chép giao diện sang public/.');
