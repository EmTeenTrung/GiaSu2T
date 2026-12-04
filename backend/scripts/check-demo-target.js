import { assert } from '../src/utils/apiUtils.js';

export function checkDemoTarget(env = process.env) {
  const isLoopback = ['localhost', '127.0.0.1', '::1'].includes(env.DB_HOST);
  const isCompose = env.GIASU_COMPOSE_DB === '1' && env.DB_HOST === 'mysql' &&
    env.DB_PORT === '3306' && env.DB_NAME === 'giasu2t';
  // Bật riêng trên máy chạy script và ghim đúng TCP Proxy của database demo.
  const isRailwayDemo = Boolean(env.GIASU_RAILWAY_DEMO_HOST) &&
    env.DB_HOST === env.GIASU_RAILWAY_DEMO_HOST && /^[a-z0-9-]+\.proxy\.rlwy\.net$/i.test(env.DB_HOST) &&
    env.DB_NAME === 'giasu2t' && ['verify-ca', 'verify-identity'].includes(env.DB_TLS_MODE);

  const allowed = env.GIASU_RAILWAY_DEMO_HOST ? isRailwayDemo : isLoopback || isCompose;
  assert(allowed,
    'Chỉ cho phép MySQL local, Compose hoặc database demo Railway đã xác nhận host và TLS');
  assert(['giasu2t', 'giasu2t_dev', 'giasu2t_final_test'].includes(env.DB_NAME), 'Sai database demo hoặc phát triển');
}
