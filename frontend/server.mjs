import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../public/', import.meta.url)).replace(/[\\/]$/, '');
const port = Number(process.env.FRONTEND_PORT ?? 5500);
const host = process.env.FRONTEND_HOST ?? 'localhost';
const apiBaseUrl = new URL(process.env.API_BASE_URL ?? 'http://localhost:3000/api');
if (!['http:', 'https:'].includes(apiBaseUrl.protocol) || apiBaseUrl.username || apiBaseUrl.password || apiBaseUrl.search || apiBaseUrl.hash) {
  throw new Error('API_BASE_URL phải là địa chỉ HTTP(S) của API, không kèm thông tin đăng nhập.');
}
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};

const server = createServer(async (request, response) => {
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  try {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    const type = types[extname(file)];
    if (!file.startsWith(root + sep) || !type) {
      response.writeHead(404).end('Không tìm thấy trang');
      return;
    }
    if (path === '/assets/js/config/runtime.config.js') {
      response.writeHead(200, { 'Content-Type': types['.js'], 'Cache-Control': 'no-store' });
      response.end(request.method === 'HEAD' ? undefined : 'export const API_BASE_URL = ' + JSON.stringify(apiBaseUrl.href) + ';');
      return;
    }
    const info = await stat(file);
    if (!info.isFile()) {
      response.writeHead(404).end('Không tìm thấy trang');
      return;
    }
    response.writeHead(200, { 'Content-Type': type, 'Content-Length': info.size });
    if (request.method === 'HEAD') response.end();
    else createReadStream(file).on('error', () => response.destroy()).pipe(response);
  } catch {
    response.writeHead(404).end('Không tìm thấy trang');
  }
});

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? 'Cổng frontend ' + port + ' đang được sử dụng.' : error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => console.log('Frontend Gia sư 2T tại http://' + host + ':' + port));
