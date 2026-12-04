import express from "express";
import cors from "cors";
import { fileURLToPath } from "node:url";
import apiRoutes from "./routes/index.js";
import { getStatus, getDatabaseStatus } from "./controllers/healthController.js";
import { handleError } from "./middlewares/errorHandler.js";

const frontendDirectory = fileURLToPath(new URL("../../frontend/", import.meta.url));

const app = express();
app.disable("x-powered-by");
// Chỉ bật ở cấu hình HTTPS, nơi Caddy là proxy duy nhất và app không publish cổng.
if (process.env.TRUST_CADDY_PROXY === "1") app.set("trust proxy", 1);
app.use(
  cors({
    origin(origin, callback) {
      const allowed = (process.env.FRONTEND_ORIGIN ?? "http://localhost:3000")
        .split(",")
        .map((value) => value.trim());
      callback(null, !origin || allowed.includes(origin));
    },
  }),
);
app.use(express.json({ limit: "64kb" }));
app.get("/health", getStatus);
app.get(["/ready", "/api/health/db"], getDatabaseStatus);
app.use("/api", apiRoutes);
if (process.env.VERCEL !== "1") {
  app.use("/demo", express.static(frontendDirectory));
  app.use(express.static(frontendDirectory));
}
app.use((req, res) => res.status(404).json({ error: { code: "NOT_FOUND", message: "Không tìm thấy API" } }));
app.use(handleError);

export default app;
