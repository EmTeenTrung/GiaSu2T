import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

dotenv.config({ path: fileURLToPath(new URL("../.env.giasu2t", import.meta.url)), quiet: true });
dotenv.config({ quiet: true });
if (!process.env.DB_HOST || !process.env.DB_PORT || !process.env.DB_NAME || !process.env.DB_USER)
  throw new Error("Thiếu cấu hình MySQL trong .env.giasu2t hoặc biến môi trường");
const { default: app } = await import("./app.js");
const { pool } = await import("./models/database.js");

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT);
server.on("listening", () => {
  console.log(`Gia sư 2T đang chạy tại http://localhost:${server.address().port}`);
});
server.on("error", async (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Cổng ${PORT} đã được sử dụng. Kiểm tra website http://localhost:${PORT} và cửa sổ backend đang chạy.`);
  } else {
    console.error("Không thể mở máy chủ: " + (error.code || "UNKNOWN"));
  }
  await pool.end();
  process.exitCode = 1;
});
