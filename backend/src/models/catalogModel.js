import { sqlPage } from './sqlPage.js';

import { addressCity, addressDistricts } from "../config/addressCatalog.js";

// Các bảng và cột động bên dưới chỉ lấy từ cấu hình do backend khai báo.
export const catalogs = {
  subjects: { fields: "id,name,color,active", columns: ["name", "color", "active"], where: "active=1" },
  districts: { fields: "id,name,city", columns: ["name", "city"], where: "1=1" },
  wards: {
    fields: "id,district_id,name",
    columns: ["district_id", "name"],
    where: "(? IS NULL OR district_id=?)",
  },
  tuition_plans: {
    fields: "id,name,subject_id,grade_from,grade_to,mode,kind,sessions_count,price,active",
    columns: [
      "name",
      "subject_id",
      "grade_from",
      "grade_to",
      "mode",
      "kind",
      "sessions_count",
      "price",
      "active",
    ],
    where: "active=1",
  },
};

function selectionCondition(table) {
  if (table === "districts") {
    const names = addressDistricts.map(({ name }) => name);
    return {
      sql: `(city = ? AND name IN (${names.map(() => "?").join(", ")}))`,
      values: [addressCity, ...names],
    };
  }
  if (table !== "wards") return null;

  const groups = addressDistricts.map(({ wards }) =>
    `(district.name = ? AND wards.name IN (${wards.map(() => "?").join(", ")}))`,
  );
  return {
    sql: `EXISTS (
      SELECT 1
      FROM districts AS district
      WHERE district.id = wards.district_id
        AND district.city = ?
        AND (${groups.join(" OR ")})
    )`,
    values: [addressCity, ...addressDistricts.flatMap(({ name, wards }) => [name, ...wards])],
  };
}

export async function listCatalog(conn, table, districtId, includeInactive, page, onlySelectable = false) {
  const spec = catalogs[table];
  let filter = includeInactive && table !== "wards" ? "1=1" : spec.where;
  const filterParams = table === "wards" ? [districtId, districtId] : [];
  const selection = selectionCondition(table);
  if (onlySelectable && selection) {
    filter += " AND " + selection.sql;
    filterParams.push(...selection.values);
  }
  // API mặc định vẫn trả cả địa chỉ cũ để màn hình chỉnh sửa đọc lại đúng tên từ ID.
  const fields = selection ? `${spec.fields}, ${selection.sql} AS selectable` : spec.fields;

  const [[{ total }]] = await conn.execute(
    `
      SELECT
        COUNT(*) total
      FROM ${table}
      WHERE
        ${filter}
    `,
    filterParams,
  );

  const [rows] = await conn.execute(
    `
      SELECT
        ${fields}
      FROM ${table}
      WHERE
        ${filter}
      ORDER BY id
      ${sqlPage(page)}
    `,
    [...(selection?.values ?? []), ...filterParams],
  );

  return {
    rows: selection ? rows.map((row) => ({ ...row, selectable: Number(row.selectable) })) : rows,
    total,
  };
}

export async function saveCatalog(conn, table, id, values) {
  const { columns } = catalogs[table];

  if (id) {
    const assignments = columns.map((column) => column + " = ?").join(", ");

    const [result] = await conn.execute(
      `
        UPDATE ${table}
        SET
          ${assignments}
        WHERE
          id = ?
      `,
      [...values, id],
    );

    return result.affectedRows ? id : null;
  }

  const columnNames = columns.join(", ");
  const placeholders = columns.map(() => "?").join(", ");

  const [result] = await conn.execute(
    `
      INSERT INTO ${table} (${columnNames})
      VALUES (${placeholders})
    `,
    values,
  );

  return String(result.insertId);
}

export async function removeCatalog(conn, table, id) {
  const [result] = await conn.execute(
    `
      DELETE FROM ${table}
      WHERE
        id = ?
    `,
    [id],
  );
  return result.affectedRows;
}

export async function verifyArea(conn, districtId, wardId) {
  if (wardId) {
    const [[row]] = await conn.execute(
      `
        SELECT id
        FROM wards
        WHERE
          id = ?
          AND district_id = ?
      `,
      [wardId, districtId],
    );
    return row;
  }
  if (!districtId) return true;
  const [[row]] = await conn.execute(
    `
      SELECT id
      FROM districts
      WHERE
        id = ?
    `,
    [districtId],
  );
  return row;
}

export async function activeSubject(conn, id) {
  const [[row]] = await conn.execute(
    `
      SELECT id
      FROM subjects
      WHERE
        id = ?
        AND active = 1
    `,
    [id],
  );
  return row;
}

export async function overlappingPlan(conn, id, subject, from, to, mode, kind, count) {
  const [[row]] = await conn.execute(
    `
      SELECT id
      FROM tuition_plans
      WHERE
        active = 1
        AND subject_id <=> ?
        AND mode = ?
        AND kind = ?
        AND sessions_count <=> ?
        AND grade_from <= ?
        AND grade_to >= ?
        AND (
          ? IS NULL
          OR id <> ?
        )
      LIMIT 1
    `,
    [subject, mode, kind, count, to, from, id, id],
  );

  return row;
}

export async function lockPlan(conn, planId) {
  const [[plan]] = await conn.execute(
    `
      SELECT
        *
      FROM tuition_plans
      WHERE
        id = ?
      FOR UPDATE
    `,
    [planId],
  );
  const [[used]] = await conn.execute(
    `
      SELECT id
      FROM classes
      WHERE
        tuition_plan_id = ?
      LIMIT 1
    `,
    [planId],
  );
  return { plan, used: Boolean(used) };
}
