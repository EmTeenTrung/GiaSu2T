import dotenv from 'dotenv';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import mysql from 'mysql2/promise';

// Máy chủ kiểm thử giao diện dùng Docker tạm, tuyệt đối không nối database phát triển.
dotenv.config({ path: '.env.giasu2t', quiet: true });
dotenv.config({ quiet: true });
const password = randomBytes(32).toString('hex');
const docker = (...args) => execFileSync('docker', args, {
  encoding: 'utf8', env: { ...process.env, MYSQL_ROOT_PASSWORD: password }, stdio: 'pipe',
}).trim();
let container, database, pool, server;
async function cleanup() {
  if (server) await new Promise(resolve => server.close(resolve));
  if (pool) await pool.end();
  if (database) await database.end();
  if (container) docker('stop', '-t', '1', container);
}
try {
  if (!process.env.SEED_PASSWORD) throw Error('Cần SEED_PASSWORD local');
  const schemaPath = process.env.GIASU_FINAL_SCHEMA || new URL('../GiaSu2T_Final.sql', import.meta.url);
  const source = await readFile(schemaPath, 'utf8');
  const sql = source.replace(/^CREATE DATABASE IF NOT EXISTS giasu2t\b/m, 'CREATE DATABASE IF NOT EXISTS giasu2t_final_test')
    .replace(/^USE giasu2t;/m, 'USE giasu2t_final_test;');
  if (sql === source) throw Error('Không đổi được tên schema test');
  container = docker('run', '--pull', 'never', '-d', '--rm', '--name', 'giasu2t-browser-test-' + randomUUID(),
    '--tmpfs', '/var/lib/mysql', '-p', '127.0.0.1::3306', '-e', 'MYSQL_ROOT_PASSWORD', '-e', 'MYSQL_ROOT_HOST=%', 'mysql:8.4');
  const port = Number(docker('port', container, '3306/tcp').split(':').at(-1));
  if (!port || port === 3308) throw Error('Sai cổng test');
  for (let attempt = 0; attempt < 80; attempt++) {
    try { database = await mysql.createConnection({host:'127.0.0.1',port,user:'root',password,multipleStatements:true}); break; }
    catch { await delay(500); }
  }
  if (!database) throw Error('MySQL test chưa sẵn sàng');
  await database.query(sql);
  Object.assign(process.env, { DB_HOST:'127.0.0.1', DB_PORT:String(port), DB_USER:'root', DB_PASSWORD:password,
    DB_NAME:'giasu2t_final_test', JWT_SECRET:randomBytes(48).toString('hex'), AI_MODE:'mock',
    ADMIN_EMAIL:'review.admin@example.test', ADMIN_PASSWORD:process.env.SEED_PASSWORD });
  for (const script of ['create-admin', 'seed-address-catalog', 'seed-demo']) {
    execFileSync(process.execPath, ['scripts/' + script + '.js'], { env:process.env, stdio:'pipe' });
  }
  const { saveCatalog } = await import('../src/services/catalogService.js');
  for (const [kind, count, price] of [['per_session',null,'150000'],['package',4,'560000']]) {
    await saveCatalog('tuition_plans')({ actor:{id:'1',role:'admin'},params:{},body:{
      name:kind === 'package' ? 'Gói 4 buổi test' : 'Theo buổi test', grade_from:6,grade_to:9,mode:'home',kind,sessions_count:count,price,
    }});
  }
  ({ pool } = await import('../src/models/database.js'));
  const { default: app } = await import('../src/app.js');
  server = app.listen(3101, '127.0.0.1');
  await new Promise((resolve,reject) => { server.once('listening',resolve); server.once('error',reject); });
  console.log('Test riêng tại http://localhost:3101/ ; admin review.admin@example.test ; dùng SEED_PASSWORD local. Gửi stop để dừng.');
  await new Promise(resolve => {
    process.stdin.resume();
    process.stdin.once('data',resolve);
    process.once('SIGINT',resolve);
    process.once('SIGTERM',resolve);
  });
} catch(error) {
  console.error('Không mở được môi trường test: ' + (error.code || error.message));
  process.exitCode = 1;
} finally {
  await cleanup();
  process.stdin.pause();
}
