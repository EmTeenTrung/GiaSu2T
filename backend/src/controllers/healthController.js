import { checkSchemaConnection } from "../models/healthModel.js";

export function getStatus(req, res) {
  res.json({ message: "Gia sư 2T API", schema: "giasu2t-final", status: "Running" });
}

export async function getDatabaseStatus(req, res) {
  await checkSchemaConnection();
  res.json({ status: "Connected", schema: "giasu2t-final" });
}
