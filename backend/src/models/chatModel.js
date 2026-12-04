import { sqlPage } from './sqlPage.js';

export async function createChat(conn, userId, token) {
  const [result] = await conn.execute(
    `
      INSERT INTO chat_sessions (user_id, anon_token)
      VALUES (?, ?)
    `,
    [userId, token],
  );

  return String(result.insertId);
}

export async function chat(conn, id, userId, token, lock = false) {
  const [[row]] = await conn.execute(
    `
      SELECT id
      FROM chat_sessions
      WHERE
        id = ?
        AND (
          (
            user_id IS NOT NULL
            AND user_id = ?
          )
          OR (
            user_id IS NULL
            AND anon_token = ?
          )
        )
      ${lock ? "FOR UPDATE" : ""}
    `,
    [id, userId, token],
  );

  return row;
}

export async function chatMessages(conn, id, page) {
  const [[{ total }]] = await conn.execute(
    `
      SELECT
        COUNT(*) total
      FROM chat_messages
      WHERE
        chat_session_id = ?
    `,
    [id],
  );

  const [rows] = await conn.execute(
    `
      SELECT
        *
      FROM chat_messages
      WHERE
        chat_session_id = ?
      ORDER BY id DESC
      ${sqlPage(page)}
    `,
    [id],
  );

  return { rows, total };
}

export async function insertChatMessages(conn, sessionId, content, reply, mode) {
  await conn.execute(
    `
      INSERT INTO chat_messages (chat_session_id, role, content, intent)
      VALUES (?, 'user', ?, NULL),
        (?, 'bot', ?, ?)
    `,
    [sessionId, content, sessionId, reply, mode],
  );
}
