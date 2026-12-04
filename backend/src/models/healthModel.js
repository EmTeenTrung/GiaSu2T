import { pool } from "./database.js";
import { assert } from "../utils/apiUtils.js";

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
      Number(result.triggers_found) === 2 &&
      Number(result.final_fk) === 1,
    "Database chưa khớp schema Final hoặc thiếu quyền xem metadata",
    503,
    "SCHEMA_MISMATCH",
  );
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
