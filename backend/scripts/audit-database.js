import dotenv from "dotenv";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

dotenv.config({ path: fileURLToPath(new URL("../.env.giasu2t", import.meta.url)), quiet: true });
dotenv.config({ quiet: true });
const { pool } = await import("../src/models/database.js");
const { checkSchemaConnection } = await import("../src/models/healthModel.js");
const { isTiDB } = await import('../src/config/database.js');
const quote = (name) => '`' + name.replaceAll('`', '``') + '`';

// Chỉ SELECT metadata và đếm lỗi, không in hồ sơ, hash, token hoặc khóa cấu hình.
try {
  await checkSchemaConnection();
  const schemaPath = process.env.GIASU_FINAL_SCHEMA || new URL('../GiaSu2T_Final.sql', import.meta.url);
  const source = await readFile(schemaPath, 'utf8');
  const [[target]] = await pool.execute('SELECT DATABASE() AS database_name');
  const [columns] = await pool.execute(`SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
    FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()`);
  const [constraints] = await pool.execute(`SELECT TABLE_NAME, CONSTRAINT_NAME, CONSTRAINT_TYPE
    FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE()`);
  const [indexes] = await pool.execute(`SELECT DISTINCT TABLE_NAME, INDEX_NAME
    FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE()`);
  const schemaIssues = [];
  const counts = {};
  for (const block of source.matchAll(/CREATE TABLE IF NOT EXISTS (\w+) \(([\s\S]*?)\) ENGINE=InnoDB;/g)) {
    const [, table, definition] = block;
    const [[row]] = await pool.query('SELECT COUNT(*) AS total FROM ' + quote(table));
    counts[table] = Number(row.total);
    const expectedColumns = [];
    for (const column of definition.matchAll(/^  (\w+) ((?:BIGINT|INT|TINYINT|SMALLINT|VARCHAR\(\d+\)|DECIMAL\(\d+,\d+\)|DATETIME|DATE|TIME|TEXT|JSON|ENUM\([^\n]+?\))(?: UNSIGNED)?)/gm)) {
      const [, name, type] = column;
      expectedColumns.push(name);
      const actual = columns.find(item => item.TABLE_NAME === table && item.COLUMN_NAME === name);
      const normalize = value => value.toLowerCase().replace(/\s/g, '').replace(/tinyint\(1\)/g, 'tinyint');
      if (!actual || normalize(actual.COLUMN_TYPE) !== normalize(type)) schemaIssues.push(`${table}.${name}: thiếu hoặc khác kiểu`);
    }
    for (const actual of columns.filter(item => item.TABLE_NAME === table)) {
      if (!expectedColumns.includes(actual.COLUMN_NAME)) schemaIssues.push(`${table}.${actual.COLUMN_NAME}: cột ngoài SQL tham chiếu`);
    }
    let tidbChecks = [];
    if (isTiDB() && /\bCHECK\s*\(/.test(definition)) {
      // TiDB 8.5 không liệt kê CHECK trong TABLE_CONSTRAINTS.
      const [[row]] = await pool.query('SHOW CREATE TABLE ' + quote(table));
      tidbChecks = row['Create Table'].split('\n').filter(line => !/NOT ENFORCED/i.test(line))
        .join('\n').match(/CONSTRAINT\s+`?\w+`?\s+CHECK\b/gi) ?? [];
    }
    for (const [, name, type] of definition.matchAll(/CONSTRAINT (\w+)\s+(CHECK|FOREIGN KEY)/g)) {
      const exists = isTiDB() && type === 'CHECK'
        ? tidbChecks.some(line => line.replaceAll('`', '').split(/\s+/)[1] === name)
        : constraints.some(item => item.TABLE_NAME === table && item.CONSTRAINT_NAME === name);
      if (!exists) schemaIssues.push(`${table}: thiếu ${name}`);
    }
    for (const match of definition.matchAll(/(?:UNIQUE )?KEY (\w+)/g)) {
      if (!indexes.some(item => item.TABLE_NAME === table && item.INDEX_NAME === match[1])) schemaIssues.push(`${table}: thiếu index ${match[1]}`);
    }
  }
  const [keys] = await pool.execute(`
    SELECT TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL
    ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION
  `);
  const groups = new Map();
  for (const key of keys) {
    const name = key.TABLE_NAME + '.' + key.CONSTRAINT_NAME;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(key);
  }
  const orphanCounts = {};
  for (const [name, fields] of groups) {
    const child = fields[0].TABLE_NAME;
    const parent = fields[0].REFERENCED_TABLE_NAME;
    const nonNull = fields.map(field => `c.${quote(field.COLUMN_NAME)} IS NOT NULL`).join(' AND ');
    const joined = fields.map(field => `p.${quote(field.REFERENCED_COLUMN_NAME)} = c.${quote(field.COLUMN_NAME)}`).join(' AND ');
    const [[row]] = await pool.query(`SELECT COUNT(*) AS total FROM ${quote(child)} c
      WHERE ${nonNull} AND NOT EXISTS (SELECT 1 FROM ${quote(parent)} p WHERE ${joined})`);
    if (Number(row.total)) orphanCounts[name] = Number(row.total);
  }
  const checks = {
    invoice_totals: `SELECT COUNT(*) AS total FROM invoices i WHERE i.status <> 'void' AND
      i.amount <> (SELECT COALESCE(SUM(amount),0) FROM invoice_items WHERE invoice_id=i.id AND status='active')`,
    invoice_status: `SELECT COUNT(*) AS total FROM invoices i WHERE
      (i.status='paid' AND i.amount <> (SELECT COALESCE(SUM(amount),0) FROM payments WHERE invoice_id=i.id AND voided_at IS NULL)) OR
      (i.status IN ('unpaid','void') AND EXISTS(SELECT 1 FROM payments WHERE invoice_id=i.id AND voided_at IS NULL)) OR
      (i.status='partial' AND NOT ((SELECT COALESCE(SUM(amount),0) FROM payments WHERE invoice_id=i.id AND voided_at IS NULL) BETWEEN 0.01 AND i.amount-0.01))`,
    payroll_totals: `SELECT COUNT(*) AS total FROM payroll_items i WHERE
      i.gross <> (SELECT COALESCE(SUM(amount),0) FROM payroll_item_details WHERE payroll_item_id=i.id) OR
      i.sessions_count <> (SELECT COUNT(*) FROM payroll_item_details WHERE payroll_item_id=i.id) OR
      i.total_minutes <> (SELECT COALESCE(SUM(minutes),0) FROM payroll_item_details WHERE payroll_item_id=i.id)`,
    payroll_source: `SELECT COUNT(*) AS total FROM payroll_item_details d JOIN payroll_items i ON i.id=d.payroll_item_id
      JOIN payroll_periods p ON p.id=i.period_id JOIN sessions s ON s.id=d.session_id
      WHERE s.tutor_id<>i.tutor_id OR s.status<>'done' OR s.attendance_status NOT IN ('present','late')
        OR s.start_at<p.period_month OR s.start_at>=DATE_ADD(p.period_month, INTERVAL 1 MONTH)`,
    overlapping_sessions: `SELECT COUNT(*) AS total FROM sessions a JOIN sessions b ON a.id<b.id
      AND (a.tutor_id=b.tutor_id OR a.student_id=b.student_id)
      AND a.start_at<b.end_at AND a.end_at>b.start_at WHERE a.status<>'cancelled' AND b.status<>'cancelled'`,
  };
  const businessIssues = {};
  for (const [name, sql] of Object.entries(checks)) {
    const [[row]] = await pool.execute(sql);
    businessIssues[name] = Number(row.total);
  }
  console.log(JSON.stringify({ target: { host: process.env.DB_HOST, port: process.env.DB_PORT, ...target },
    counts, schemaIssues, foreignKeysChecked: groups.size, orphanCounts, businessIssues }, null, 2));
  if (schemaIssues.length || Object.keys(orphanCounts).length || Object.values(businessIssues).some(Boolean)) process.exitCode = 1;
} catch (error) {
  console.error('Không hoàn tất đối chiếu database: ' + (error.code || error.name));
  process.exitCode = 1;
} finally {
  await pool.end();
}
