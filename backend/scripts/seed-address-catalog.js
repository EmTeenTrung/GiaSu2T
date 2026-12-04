import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { addressCity, addressDistricts } from "../src/config/addressCatalog.js";

dotenv.config({ path: fileURLToPath(new URL("../.env.giasu2t", import.meta.url)), quiet: true });
dotenv.config({ quiet: true });

const { pool, transaction } = await import("../src/models/database.js");
const { listCatalog } = await import("../src/models/catalogModel.js");

try {
  const summary = await transaction(async (conn) => {
    const [[target]] = await conn.execute("SELECT DATABASE() AS database_name");
    for (const district of addressDistricts) {
      // Các UNIQUE key hiện có giúp chạy lại an toàn và giữ nguyên ID đã lưu.
      await conn.execute(
        `
          INSERT INTO districts (name, city)
          VALUES (?, ?)
          ON DUPLICATE KEY UPDATE id = id
        `,
        [district.name, addressCity],
      );
      const [[savedDistrict]] = await conn.execute(
        "SELECT id FROM districts WHERE city = ? AND name = ?",
        [addressCity, district.name],
      );
      for (const wardName of district.wards) {
        await conn.execute(
          `
            INSERT INTO wards (district_id, name)
            VALUES (?, ?)
            ON DUPLICATE KEY UPDATE id = id
          `,
          [savedDistrict.id, wardName],
        );
      }
    }

    const page = { page_size: 100, offset: 0 };
    const districts = await listCatalog(conn, "districts", null, false, page, true);
    if (Number(districts.total) !== 2) throw new Error("Danh mục phải có đúng hai quận.");
    const counts = [];
    for (const district of addressDistricts) {
      const saved = districts.rows.find((row) => row.name === district.name);
      const wards = await listCatalog(conn, "wards", saved.id, false, page, true);
      const names = new Set(wards.rows.map((row) => row.name));
      if (names.size !== district.wards.length || !district.wards.every((name) => names.has(name))) {
        throw new Error("Danh sách phường chưa khớp cho " + district.name);
      }
      counts.push({ name: district.name, wards: names.size });
    }
    return { database: target.database_name, districts: counts };
  });
  console.log(JSON.stringify(summary));
} catch (error) {
  console.error("Không thể cập nhật danh mục địa chỉ:", error.code ?? error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
