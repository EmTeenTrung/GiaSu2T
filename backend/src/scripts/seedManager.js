import "dotenv/config";
import bcrypt from "bcryptjs";
import db from "../config/database.js";
import { writeAuditLog } from "../models/userModel.js";

const seedInitialManager = async () => {
  const username = process.env.MANAGER_USERNAME;
  const password = process.env.MANAGER_PASSWORD;
  const fullName = process.env.MANAGER_FULL_NAME || "System Manager";
  const email = process.env.MANAGER_EMAIL || null;

  if (!username || !password) {
    throw new Error(
      "Vui lòng cung cấp biến môi trường MANAGER_USERNAME và MANAGER_PASSWORD",
    );
  }

  if (password.length < 8) {
    throw new Error("MANAGER_PASSWORD phải có ít nhất 8 ký tự");
  }

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [existingManagers] = await connection.execute(
      `
        SELECT u.user_id, u.username
        FROM users u
        JOIN user_roles ur ON u.user_id = ur.user_id
        JOIN roles r ON ur.role_id = r.role_id
        WHERE r.role_name = 'MANAGER'
        LIMIT 1
        FOR UPDATE
      `,
    );

    if (existingManagers.length > 0) {
      await connection.rollback();
      console.log(
        `Đã tồn tại tài khoản MANAGER (${existingManagers[0].username}), bỏ qua seed.`,
      );
      return;
    }

    const [roleRows] = await connection.execute(
      "SELECT role_id FROM roles WHERE role_name = 'MANAGER' LIMIT 1",
    );
    if (roleRows.length === 0) {
      throw new Error("Role MANAGER chưa tồn tại trong bảng roles");
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const [userRes] = await connection.execute(
      `
        INSERT INTO users (
          username,
          email,
          password_hash,
          full_name,
          status,
          must_change_password
        )
        VALUES (?, ?, ?, ?, 'ACTIVE', FALSE)
      `,
      [username.trim(), email, passwordHash, fullName.trim()],
    );

    const userId = userRes.insertId;

    await connection.execute(
      "INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, NULL)",
      [userId, roleRows[0].role_id],
    );

    await writeAuditLog(connection, {
      userId,
      action: "SEED_INITIAL_MANAGER",
      entityType: "USER",
      entityId: userId,
      newValues: { username: username.trim(), roles: ["MANAGER"] },
    });

    await connection.commit();
    console.log(`Đã khởi tạo tài khoản MANAGER đầu tiên: ${username.trim()} (userId=${userId})`);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
    await db.end();
  }
};

seedInitialManager().catch((error) => {
  console.error("SEED_MANAGER_ERROR:", error.message);
  process.exit(1);
});
