import { pool, transaction } from "../models/database.js";
import * as model from "../models/catalogModel.js";
import { audit } from "../models/auditModel.js";
import {
  assert,
  found,
  permit,
  id,
  nullableId,
  integer,
  text,
  choice,
  jsonArray,
  cents,
  decimal,
  pagination,
  listed,
  same,
} from "../utils/apiUtils.js";

const modes = ["home", "online"];

export const tags = (value) =>
  value == null ? null : jsonArray(value, (entry) => text(entry, "tag", 80), 30);

export const grade = (value) => integer(value, "grade", 12);

export const mode = (value) => choice(value, modes, "mode");
const boolean = (value) => {
  assert(typeof value === "boolean", "active phải là boolean");
  return value;
};

export const listCatalog =
  (table) =>
  async ({ actor, query }) => {
    const page = pagination(query);
    const result = await model.listCatalog(
      pool,
      table,
      nullableId(query.district_id),
      actor?.role === "admin",
      page,
      query.scope === "selection",
    );
    return listed(result.rows, page, result.total);
  };

export const saveCatalog =
  (table) =>
  ({ actor, params, body }) => {
    permit(actor, "admin");
    const recordId = nullableId(params.id),
      name = text(body.name, "name", table === "tuition_plans" ? 150 : 100);
    return transaction(async (conn) => {
      let values;
      if (table === "subjects") {
        assert(
          body.color == null || /^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/.test(body.color),
          "Màu không hợp lệ",
        );
        values = [name, body.color ?? null, boolean(body.active ?? true)];
      } else if (table === "districts") values = [name, text(body.city, "city", 100)];
      else if (table === "wards") values = [id(body.district_id), name];
      else {
        // Các khoảng khối lớp có thể chồng nhau dù UNIQUE không trùng chính xác.
        // Khóa admin duy nhất để hai lần lưu gói cùng lúc kiểm tra lần lượt.
        await conn.execute("SELECT id FROM users WHERE id = ? FOR UPDATE", [actor.id]);
        const from = grade(body.grade_from),
          to = grade(body.grade_to),
          subject = nullableId(body.subject_id);
        const kind = choice(body.kind, ["per_session", "package"], "kind"),
          planMode = mode(body.mode),
          active = boolean(body.active ?? true);
        const count = kind === "package" ? integer(body.sessions_count, "sessions_count", 200) : null;
        const price = decimal(cents(body.price));
        if (recordId) {
          const { plan, used } = await model.lockPlan(conn, recordId);
          found(plan);
          assert(
            !used ||
              (plan.price === price &&
                plan.mode === planMode &&
                plan.kind === kind &&
                plan.grade_from === from &&
                plan.grade_to === to &&
                plan.sessions_count === count &&
                ((plan.subject_id === null && subject === null) || same(plan.subject_id, subject))),
            "Bảng giá đã gắn lớp. Tạo bảng giá mới khi muốn đổi điều kiện hoặc đơn giá",
            409,
            "PLAN_IN_USE",
          );
        }
        assert(from <= to, "Khoảng khối lớp không hợp lệ");
        if (subject) found(await model.activeSubject(conn, subject));
        if (active)
          assert(
            !(await model.overlappingPlan(conn, recordId, subject, from, to, planMode, kind, count)),
            "Khoảng khối lớp chồng với bảng giá đang bật",
            409,
            "PLAN_OVERLAP",
          );
        values = [name, subject, from, to, planMode, kind, count, price, active];
      }
      const saved = found(await model.saveCatalog(conn, table, recordId, values));
      await audit(conn, actor, "catalog.saved", table, saved);
      return { id: saved };
    });
  };

export const deleteCatalog =
  (table) =>
  ({ actor, params }) => {
    permit(actor, "admin");
    const recordId = id(params.id);
    return transaction(async (conn) => {
      found(await model.removeCatalog(conn, table, recordId));
      await audit(conn, actor, "catalog.deleted", table, recordId);
      return { deleted: true };
    });
  };
