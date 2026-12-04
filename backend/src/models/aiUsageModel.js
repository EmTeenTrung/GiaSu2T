export async function reserveUsage(conn, userId, token, feature, limit) {
  await conn.execute(
    `
      INSERT INTO ai_usage (user_id, anon_token, feature, usage_date, used_count)
      VALUES (?, ?, ?, CURRENT_DATE, 0)
      ON DUPLICATE KEY UPDATE
        id = id
    `,
    [userId, token, feature],
  );
  const [result] = await conn.execute(
    `
      UPDATE ai_usage
      SET
        used_count = used_count + 1
      WHERE
        user_id <=> ?
        AND anon_token <=> ?
        AND feature = ?
        AND usage_date = CURRENT_DATE
        AND used_count < ?
    `,
    [userId, token, feature, limit],
  );

  return result.affectedRows;
}

export async function priorAiAttempt(conn, userId, entity, entityId, key) {
  const [[row]] = await conn.execute(
    `
      SELECT id
      FROM audit_logs
      WHERE
        user_id <=> ?
        AND entity = ?
        AND entity_id = ?
        AND action = 'ai.reserved'
        AND JSON_UNQUOTE(JSON_EXTRACT(new_json, '$.key')) = ?
      LIMIT 1
    `,
    [userId, entity, entityId, key],
  );

  return row;
}
