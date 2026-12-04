import { pool } from "./database.js";
import { assert } from "../utils/apiUtils.js";
import { isTiDB } from "../config/database.js";

async function checkTiDBAuditPermissions() {
  // Điều kiện luôn sai. Chỉ kiểm tra quyền, không sửa dữ liệu nhật ký.
  for (const sql of ['UPDATE audit_logs SET id = id WHERE 1 = 0', 'DELETE FROM audit_logs WHERE 1 = 0']) {
    let denied = false;
    try {
      await pool.execute(sql);
    } catch (error) {
      if (![1142, 1143, 8121].includes(error.errno)) throw error;
      denied = true;
    }
    assert(denied, 'Tài khoản TiDB của ứng dụng không được có quyền sửa hoặc xóa audit_logs', 503, 'SCHEMA_MISMATCH');
  }
}

export async function checkSchemaConnection() {
  const [[result]] = await pool.execute(`
    SELECT
      (
        SELECT
          COUNT(*)
        FROM information_schema.tables
        WHERE
          table_schema = DATABASE()
          AND table_type = 'BASE TABLE'
      ) tables_found,
      (
        SELECT
          COUNT(*)
        FROM information_schema.triggers
        WHERE
          trigger_schema = DATABASE()
          AND trigger_name IN ('trg_audit_logs_no_update', 'trg_audit_logs_no_delete')
      ) triggers_found,
      (
        SELECT
          COUNT(*)
        FROM information_schema.table_constraints
        WHERE
          constraint_schema = DATABASE()
          AND table_name = 'classes'
          AND constraint_name = 'fk_classes_match_suggestion_tutor'
          AND constraint_type = 'FOREIGN KEY'
      ) final_fk
  `);
  assert(
    Number(result.tables_found) === 33 &&
      (isTiDB() || Number(result.triggers_found) === 2) &&
      Number(result.final_fk) === 1,
    "Database chưa khớp schema Final hoặc thiếu quyền xem metadata",
    503,
    "SCHEMA_MISMATCH",
  );
  if (isTiDB()) {
    const [[features]] = await pool.execute(`SELECT VERSION() AS version,
      @@GLOBAL.tidb_enable_check_constraint AS checks_enabled, @@SESSION.foreign_key_checks AS fk_enabled`);
    assert(/TiDB/i.test(features.version) && Number(features.checks_enabled) === 1 && Number(features.fk_enabled) === 1,
      'TiDB cần bật CHECK và kiểm tra khóa ngoại', 503, 'SCHEMA_MISMATCH');
    await checkTiDBAuditPermissions();
  }
  await pool.execute(`
    SELECT
      password_hash,
      role
    FROM users
    LIMIT 0
  `);
  await pool.execute(`
    SELECT active_session_id
    FROM invoice_items
    LIMIT 0
  `);
  return result;
}
