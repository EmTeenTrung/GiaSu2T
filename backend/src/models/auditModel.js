export async function audit(conn, actor, action, entity, entityId, before = null, after = null) {
  await conn.execute(
    `
      INSERT INTO audit_logs (user_id, action, entity, entity_id, old_json, new_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
    [actor?.id ?? null, action, entity, entityId, JSON.stringify(before), JSON.stringify(after)],
  );
}

export async function notify(conn, userId, type, title, link) {
  if (userId)
    await conn.execute(
      `
        INSERT INTO notifications (user_id, type, title, link)
        VALUES (?, ?, ?, ?)
      `,
      [userId, type, title, link],
    );
}
