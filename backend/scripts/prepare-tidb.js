import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { makeTiDBGrants, makeTiDBSchema } from './tidb-schema.js';

const user = process.argv[2];
if (!user) throw new Error('Cách dùng: npm run prepare:tidb -- PREFIX.giasu2t_app');
const source = await readFile(new URL('../GiaSu2T_Final.sql', import.meta.url), 'utf8');
const schema = makeTiDBSchema(source);
const grants = makeTiDBGrants(schema, user);
const output = new URL('../build/tidb/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL('GiaSu2T_TiDB.sql', output), schema);
await writeFile(new URL('grants.sql', output), grants);
console.log('Đã tạo build/tidb/GiaSu2T_TiDB.sql và build/tidb/grants.sql');
