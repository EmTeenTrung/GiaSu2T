// Tạo bản TiDB từ schema chuẩn, giữ nguyên bảng, CHECK, UNIQUE và khóa ngoại.
export function makeTiDBSchema(mysqlSchema) {
  const mysqlAudit = /^CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_(update|delete)\b[^;]+;\s*/gm;
  const triggerCount = [...mysqlSchema.matchAll(mysqlAudit)].length;
  if (triggerCount !== 2) throw new Error('Không nhận diện được hai trigger audit của schema chuẩn');

  return '-- Dùng trên cluster TiDB riêng cho GiaSu2T. Quyền audit cấp theo từng bảng.\n' +
    'SET GLOBAL tidb_enable_check_constraint = ON;\n' +
    mysqlSchema.replace(mysqlAudit, '').replaceAll('utf8mb4_0900_as_ci', 'utf8mb4_0900_ai_ci');
}

export function makeTiDBGrants(schema, user, database = 'giasu2t') {
  if (!/^[a-zA-Z0-9_.-]+$/.test(user) || !/^\w+$/.test(database)) throw new Error('Tên user hoặc database không hợp lệ');
  const tables = [...schema.matchAll(/^CREATE TABLE IF NOT EXISTS (\w+)/gm)].map(match => match[1]);
  if (tables.length !== 33 || !tables.includes('audit_logs')) throw new Error('Schema phải có đủ 33 bảng GiaSu2T');
  return tables.map(table => {
    const privileges = table === 'audit_logs' ? 'SELECT, INSERT' : 'SELECT, INSERT, UPDATE, DELETE';
    return `GRANT ${privileges} ON \`${database}\`.\`${table}\` TO '${user}'@'%';`;
  }).join('\n') + '\n';
}
