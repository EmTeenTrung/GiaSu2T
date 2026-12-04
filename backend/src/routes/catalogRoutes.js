import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth, requireAdmin } from "../middlewares/authMiddleware.js";
import * as catalog from "../services/catalogService.js";

const router = Router();
const member = auth();

for (const [path, table] of [
  ["subjects", "subjects"],
  ["districts", "districts"],
  ["wards", "wards"],
  ["tuition-plans", "tuition_plans"],
]) {
  router.get("/" + path, endpoint(catalog.listCatalog(table)));
  router.get("/admin/" + path, member, requireAdmin, endpoint(catalog.listCatalog(table)));
  router.post("/admin/" + path, member, endpoint(catalog.saveCatalog(table), 201));
  router.put("/admin/" + path + "/:id", member, endpoint(catalog.saveCatalog(table)));
  router.delete("/admin/" + path + "/:id", member, endpoint(catalog.deleteCatalog(table)));
}

export default router;
