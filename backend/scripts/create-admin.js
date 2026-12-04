import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { checkDemoTarget } from './check-demo-target.js';

dotenv.config({ path: fileURLToPath(new URL("../.env.giasu2t", import.meta.url)), quiet: true });
dotenv.config({ quiet: true });
const { pool, transaction } = await import("../src/models/database.js");
const { hashPassword } = await import("../src/services/authService.js");
const { createAccount, findAdmin } = await import("../src/models/authModel.js");
const { audit } = await import("../src/models/auditModel.js");
const { checkSchemaConnection } = await import("../src/models/healthModel.js");
const { assert, text } = await import("../src/utils/apiUtils.js");

// Công cụ local riêng; không được import từ route và không thay mật khẩu admin hiện có.
try {
  checkDemoTarget();
  await checkSchemaConnection();
  assert(!(await findAdmin(pool)), "Đã có admin. Không tạo thêm hoặc ghi đè tài khoản.");
  const email = text(process.env.ADMIN_EMAIL, "ADMIN_EMAIL", 190).toLowerCase();
  assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "ADMIN_EMAIL không hợp lệ");
  const hash = await hashPassword(process.env.ADMIN_PASSWORD);
  const name = text(process.env.ADMIN_NAME || "Quản trị viên", "ADMIN_NAME", 150);
  const id = await transaction(async (conn) => {
    assert(!(await findAdmin(conn)), "Đã có admin");
    // UNIQUE admin_flag trong SQL còn chặn hai lần chạy đồng thời.
    const userId = await createAccount(conn, email, hash, name, "admin");
    await audit(conn, { id: userId }, "account.created_local", "user", userId);
    return userId;
  });
  console.log("Đã tạo admin #" + id);
} catch (error) {
  console.error(error.name === "ValidationError" ? error.message : "Không thể tạo admin; mã lỗi: " + (error.code || "UNKNOWN"));
  process.exitCode = 1;
} finally {
  await pool.end();
}
