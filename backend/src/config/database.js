import mysql from "mysql2/promise";

function databaseTls() {
  const mode = process.env.DB_TLS_MODE || "off";
  if (mode === "off") {
    if (process.env.VERCEL === "1") throw new Error("Vercel yêu cầu bật xác minh TLS MySQL qua DB_TLS_MODE");
    return undefined;
  }
  if (mode !== "verify-ca" && mode !== "verify-identity") {
    throw new Error("DB_TLS_MODE phải là off, verify-ca hoặc verify-identity");
  }
  const ca = Buffer.from(process.env.DB_TLS_CA_BASE64 || "", "base64").toString("utf8");
  if (!ca.includes("-----BEGIN CERTIFICATE-----")) throw new Error("Thiếu CA MySQL hợp lệ trong DB_TLS_CA_BASE64");

  return { ca, rejectUnauthorized: true, verifyIdentity: mode === "verify-identity", minVersion: "TLSv1.2" };
}

export function createPool(options = {}) {
  return mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: databaseTls(),
    waitForConnections: true,
    connectionLimit: process.env.VERCEL === "1" ? 3 : 10,
    queueLimit: 0,
    ...options,
  });
}
