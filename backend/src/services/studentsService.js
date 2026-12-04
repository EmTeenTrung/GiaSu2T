import { pool, transaction } from "../models/database.js";
import * as model from "../models/studentsModel.js";
import { verifyArea } from "../models/catalogModel.js";
import { audit } from "../models/auditModel.js";
import { tags, grade } from "./catalogService.js";
import {
  assert,
  found,
  permit,
  id,
  nullableId,
  integer,
  text,
  optional,
  choice,
  pagination,
  listed,
} from "../utils/apiUtils.js";

export async function listStudents({ actor, query }) {
  permit(actor, "parent", "admin");
  const page = pagination(query);
  const { rows, total } = await model.listStudents(pool, actor.role === "admin", actor.id, page);
  return listed(rows, page, total);
}

export async function getStudent({ actor, params }) {
  permit(actor, "parent", "admin");
  return found(await model.student(pool, id(params.id), actor.role === "admin", actor.id));
}

export function archiveStudent({ actor, params }) {
  permit(actor, "admin", "parent");
  return transaction(async (conn) => {
    const student = found(await model.student(conn, id(params.id), actor.role === "admin", actor.id, true));
    await model.archiveStudent(conn, student.id);
    await audit(conn, actor, "student.archived", "student", student.id);
    return { id: student.id, archived: true };
  });
}

export function saveStudent({ actor, params, body }) {
  permit(actor, "parent", "admin");
  return transaction(async (conn) => {
    const studentId = nullableId(params.id);
    const previous = studentId
      ? found(await model.student(conn, studentId, actor.role === "admin", actor.id, true))
      : null;
    const profile = { ...previous, ...body };
    const district = nullableId(profile.district_id),
      ward = nullableId(profile.ward_id);
    assert(await verifyArea(conn, district, ward), "Phường không thuộc quận hoặc địa bàn không tồn tại");
    const parentId =
      previous?.parent_user_id ?? (actor.role === "parent" ? actor.id : id(body.parent_user_id));
    found(await model.validParent(conn, parentId));
    const birth = profile.birth_year == null ? null : integer(profile.birth_year, "birth_year", 2100);
    assert(birth === null || birth >= 1990, "Năm sinh không hợp lệ");
    const values = [
      text(profile.full_name, "full_name", 150),
      birth,
      grade(profile.grade),
      optional(profile.school, "school", 200),
      district,
      ward,
      optional(profile.address, "address", 255),
      JSON.stringify(tags(profile.goal_tags)),
      optional(profile.notes, "notes", 5000),
      choice(profile.status ?? "active", ["active", "paused", "dropped"], "status"),
    ];
    const saved = await model.saveStudent(
      conn,
      studentId,
      values,
      parentId,
      optional(profile.relation, "relation", 50),
    );
    await audit(conn, actor, studentId ? "student.updated" : "student.created", "student", saved);
    return { id: saved };
  });
}
