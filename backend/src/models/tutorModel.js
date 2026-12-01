import db from "../config/database.js";

// Lấy danh sách gia sư
const getAllTutors = async () => {
  const sql = `
    SELECT
      t.tutor_id,
      u.username,
      u.full_name,
      u.email,
      u.phone,
      t.qualification,
      t.experience_years,
      t.hourly_rate,
      t.latitude,
      t.longitude,
      t.status
    FROM tutors t
    JOIN users u ON t.user_id = u.user_id
    WHERE t.deleted_at IS NULL
      AND u.deleted_at IS NULL
    ORDER BY t.tutor_id DESC
  `;

  const [rows] = await db.execute(sql);

  return rows;
};

// Lấy thông tin gia sư theo ID
const getTutorById = async (tutorId) => {
  const sql = `
    SELECT
      t.tutor_id,
      u.username,
      u.full_name,
      u.email,
      u.phone,
      t.date_of_birth,
      t.qualification,
      t.experience_years,
      t.introduction,
      t.hourly_rate,
      t.gender,
      t.status,
      t.district_id,
      t.latitude,
      t.longitude,
      t.max_travel_km,
      t.rating_avg,
      t.rating_count
    FROM tutors t
    JOIN users u ON t.user_id = u.user_id
    WHERE t.tutor_id = ?
      AND t.deleted_at IS NULL
      AND u.deleted_at IS NULL
    LIMIT 1
  `;

  const [rows] = await db.execute(sql, [tutorId]);

  return rows[0];
};

// Thêm gia sư
const createTutor = async (tutorData) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // Tạo tài khoản gia sư
    const [userResult] = await connection.execute(
      `
        INSERT INTO users (
          role_id,
          username,
          password_hash,
          full_name,
          email,
          phone,
          status
        )
        VALUES (3, ?, ?, ?, ?, ?, 'ACTIVE')
      `,
      [
        tutorData.username,
        tutorData.passwordHash,
        tutorData.fullName,
        tutorData.email || null,
        tutorData.phone || null,
      ],
    );

    const userId = userResult.insertId;

    // Tạo hồ sơ gia sư
    const [tutorResult] = await connection.execute(
      `
        INSERT INTO tutors (
          user_id,
          date_of_birth,
          qualification,
          experience_years,
          introduction,
          hourly_rate,
          gender,
          district_id,
          latitude,
          longitude,
          max_travel_km
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        userId,
        tutorData.dateOfBirth || null,
        tutorData.qualification || null,
        tutorData.experienceYears ?? 0,
        tutorData.introduction || null,
        tutorData.hourlyRate ?? 0,
        tutorData.gender || null,
        tutorData.districtId || null,
        tutorData.latitude ?? null,
        tutorData.longitude ?? null,
        tutorData.maxTravelKm ?? 0,
      ],
    );

    await connection.commit();

    return tutorResult.insertId;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Cập nhật thông tin gia sư
const updateTutor = async (tutorId, tutorData) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // Cập nhật thông tin tài khoản
    await connection.execute(
      `
        UPDATE users u
        JOIN tutors t ON u.user_id = t.user_id
        SET
          u.full_name = COALESCE(?, u.full_name),
          u.email = COALESCE(?, u.email),
          u.phone = COALESCE(?, u.phone)
        WHERE t.tutor_id = ?
          AND t.deleted_at IS NULL
      `,
      [
        tutorData.fullName ?? null,
        tutorData.email ?? null,
        tutorData.phone ?? null,
        tutorId,
      ],
    );

    // Cập nhật hồ sơ gia sư
    await connection.execute(
      `
        UPDATE tutors
        SET
          date_of_birth = COALESCE(?, date_of_birth),
          qualification = COALESCE(?, qualification),
          experience_years = COALESCE(?, experience_years),
          introduction = COALESCE(?, introduction),
          hourly_rate = COALESCE(?, hourly_rate),
          gender = COALESCE(?, gender),
          district_id = COALESCE(?, district_id),
          latitude = COALESCE(?, latitude),
          longitude = COALESCE(?, longitude),
          max_travel_km = COALESCE(?, max_travel_km),
          status = COALESCE(?, status)
        WHERE tutor_id = ?
          AND deleted_at IS NULL
      `,
      [
        tutorData.dateOfBirth ?? null,
        tutorData.qualification ?? null,
        tutorData.experienceYears ?? null,
        tutorData.introduction ?? null,
        tutorData.hourlyRate ?? null,
        tutorData.gender ?? null,
        tutorData.districtId ?? null,
        tutorData.latitude ?? null,
        tutorData.longitude ?? null,
        tutorData.maxTravelKm ?? null,
        tutorData.status ?? null,
        tutorId,
      ],
    );

    await connection.commit();

    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Xóa gia sư (Soft Delete)
const deleteTutor = async (tutorId) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // Lấy user_id của gia sư
    const [rows] = await connection.execute(
      `
        SELECT user_id
        FROM tutors
        WHERE tutor_id = ?
          AND deleted_at IS NULL
      `,
      [tutorId],
    );

    if (rows.length === 0) {
      await connection.rollback();
      return false;
    }

    const userId = rows[0].user_id;

    // Xóa mềm hồ sơ gia sư
    await connection.execute(
      `
        UPDATE tutors
        SET deleted_at = NOW()
        WHERE tutor_id = ?
      `,
      [tutorId],
    );

    // Xóa mềm tài khoản đăng nhập
    await connection.execute(
      `
        UPDATE users
        SET deleted_at = NOW()
        WHERE user_id = ?
      `,
      [userId],
    );

    await connection.commit();

    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export { getAllTutors, getTutorById, createTutor, updateTutor, deleteTutor };
