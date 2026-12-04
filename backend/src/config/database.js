import mysql from "mysql2/promise";

export const isTiDB = () => process.env.DB_ENGINE === "tidb";

export function createPool(options = {}) {
  return mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    // TiDB Cloud dùng chứng chỉ theo hostname và CA tin cậy của Node.js.
    ssl: process.env.DB_TLS === "1" || process.env.VERCEL === "1"
      ? { rejectUnauthorized: true, verifyIdentity: true }
      : undefined,
    waitForConnections: true,
    connectionLimit: process.env.VERCEL === "1" ? 3 : 10,
    queueLimit: 0,
    ...options,
  });
}
