import { createPool, isTiDB } from "../config/database.js";

// Giữ ngày và số lớn ở dạng chuỗi để JavaScript không tự đổi múi giờ hoặc làm tròn ID.
export const pool = createPool({
  dateStrings: true,
  supportBigNumbers: true,
  bigNumberStrings: true,
  timezone: "+07:00",
});
pool.on("connection", (connection) =>
  connection.query(`
    SET
      time_zone = '+07:00'
  `),
);

export async function transaction(work, source = pool) {
  // Mọi thao tác của work dùng cùng connection để giữ khóa đến lúc commit hoặc rollback.
  const db = await source.getConnection();
  try {
    await db.query(`
      SET TRANSACTION ISOLATION LEVEL READ COMMITTED
    `);
    if (isTiDB()) await db.query('BEGIN PESSIMISTIC');
    else await db.beginTransaction();
    const result = await work(db);
    await db.commit();
    return result;
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}
