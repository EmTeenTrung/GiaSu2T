import { assert } from '../src/utils/apiUtils.js';

export function checkDemoTarget(env = process.env) {
  const localhost = ['localhost', '127.0.0.1', '::1'].includes(env.DB_HOST);
  if (env.GIASU_TIDB_DEMO_HOST) {
    assert(env.DB_ENGINE === 'tidb' && env.DB_TLS === '1' && env.DB_NAME === 'giasu2t' &&
      env.DB_HOST === env.GIASU_TIDB_DEMO_HOST && /^[a-z0-9.-]+\.tidbcloud\.com$/i.test(env.DB_HOST),
    'Cần cấu hình đúng host TiDB Cloud demo, tên giasu2t và bật TLS');
    return;
  }
  assert(localhost && ['giasu2t', 'giasu2t_dev', 'giasu2t_final_test'].includes(env.DB_NAME),
    'Chỉ dùng database local hoặc khai báo GIASU_TIDB_DEMO_HOST cho TiDB Cloud demo');
}
