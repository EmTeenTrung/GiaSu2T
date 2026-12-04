import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

dotenv.config({ path: fileURLToPath(new URL("../.env.giasu2t", import.meta.url)), quiet: true });
dotenv.config({ quiet: true });
const { pool, transaction } = await import("../src/models/database.js");
const { hashPassword } = await import("../src/services/authService.js");
const { audit } = await import("../src/models/auditModel.js");
const { checkSchemaConnection } = await import("../src/models/healthModel.js");
const { assert, localSql } = await import("../src/utils/apiUtils.js");

const seedAction = "demo.seeded.v1";
const dayAfter = (day, offset) => new Date(Date.parse(day + "T00:00:00Z") + offset * 86400000).toISOString().slice(0, 10);

async function seedDemo() {
  const isComposeDatabase = process.env.GIASU_COMPOSE_DB === "1" &&
    process.env.DB_HOST === "mysql" && process.env.DB_PORT === "3306" && process.env.DB_NAME === "giasu2t";
  assert(isComposeDatabase || ["127.0.0.1", "localhost", "::1"].includes(process.env.DB_HOST), "Seed chỉ chạy trên MySQL local hoặc stack Compose của dự án");
  assert(["giasu2t", "giasu2t_dev", "giasu2t_final_test"].includes(process.env.DB_NAME), "Sai database phát triển");
  await checkSchemaConnection();
  const [[target]] = await pool.execute("SELECT DATABASE() AS name");
  assert(target.name === process.env.DB_NAME, "Database kết nối không khớp cấu hình");
  console.log(`Database demo: ${process.env.DB_HOST}:${process.env.DB_PORT}/${target.name}`);
  const passwordHash = await hashPassword(process.env.SEED_PASSWORD);

  // Khóa admin hiện có để hai lần chạy seed không chèn cùng bộ mẫu.
  // Chỉ INSERT: nếu lỗi, rollback toàn bộ; không sửa dữ liệu người dùng đã nhập.
  return transaction(async (conn) => {
    const [[admin]] = await conn.execute("SELECT id FROM users WHERE admin_flag = 1 FOR UPDATE");
    assert(admin, "Cần tạo admin local trước bằng npm run admin:create");
    const [[previous]] = await conn.execute("SELECT new_json FROM audit_logs WHERE action = ? LIMIT 1", [seedAction]);
    if (previous) return { already_seeded: true, ...previous.new_json };
    const emails = ["demo.parent1@example.test", "demo.parent2@example.test", "demo.tutor1@example.test", "demo.tutor2@example.test"];
    const [collisions] = await conn.execute("SELECT id FROM users WHERE email IN (?, ?, ?, ?)", emails);
    assert(!collisions.length, "Email demo đã được dùng nhưng thiếu dấu seed; dừng để không ghi đè");

    async function insert(sql, values = []) {
      const [result] = await conn.execute(sql, values);
      return String(result.insertId);
    }
    const today = localSql(Date.now()).slice(0, 10);
    const currentMonth = today.slice(0, 7) + "-01";
    // Chọn tháng trước còn trống để không chốt kỳ hoặc trộn lương của dữ liệu hiện có.
    let historicalMonth = dayAfter(currentMonth, -1).slice(0, 7) + "-01";
    for (let attempt = 0; attempt < 24; attempt++) {
      const [[busy]] = await conn.execute(`
        SELECT EXISTS(SELECT 1 FROM payroll_periods WHERE period_month = ?) OR
          EXISTS(SELECT 1 FROM sessions WHERE start_at >= ? AND start_at < DATE_ADD(?, INTERVAL 1 MONTH)) AS occupied
      `, [historicalMonth, historicalMonth, historicalMonth]);
      if (Number(busy.occupied) === 0) break;
      assert(attempt < 23, "Không tìm thấy tháng trống để tạo mẫu lương; chưa ghi dữ liệu");
      historicalMonth = dayAfter(historicalMonth, -1).slice(0, 7) + "-01";
    }
    const [areas] = await conn.execute(`
      SELECT d.id AS district_id, w.id AS ward_id
      FROM districts d JOIN wards w ON w.district_id = d.id
      WHERE (d.name = 'Quận Hà Đông (cũ)' AND w.name = 'Phường Văn Quán')
         OR (d.name = 'Quận Thanh Xuân (cũ)' AND w.name = 'Phường Nhân Chính')
      ORDER BY d.name
    `);
    assert(areas.length === 2, "Chạy seed:addresses trước để có đúng địa bàn cũ");
    let [[subject]] = await conn.execute("SELECT id, active FROM subjects WHERE name = 'Toán'");
    if (!subject) subject = { id: await insert("INSERT INTO subjects (name, color) VALUES ('Toán', '#2144B5')"), active: 1 };
    assert(subject.active, "Môn Toán đang ẩn; seed không tự đổi trạng thái danh mục");
    const period = await insert(`
      INSERT INTO payroll_periods (period_month, status, locked_at, locked_by)
      VALUES (?, 'locked', NOW(), ?)
    `, [historicalMonth, admin.id]);
    const fixtures = [];
    for (let index = 0; index < 2; index++) {
      const number = index + 1;
      const area = areas[index];
      const parent = await insert(`
        INSERT INTO users (email, password_hash, full_name, role)
        VALUES (?, ?, ?, 'parent')
      `, [emails[index], passwordHash, `Phụ huynh Demo ${number}`]);
      const tutorUser = await insert(`
        INSERT INTO users (email, password_hash, full_name, role)
        VALUES (?, ?, ?, 'tutor')
      `, [emails[index + 2], passwordHash, `Gia sư Demo ${number}`]);
      const rate = index === 0 ? 100000 : 80000;
      const tutor = await insert(`
        INSERT INTO tutors (user_id, bio, education, years_experience, grade_levels,
          district_id, ward_id, hourly_rate, pay_rate_per_hour, teaching_modes, status)
        VALUES (?, 'Hồ sơ hư cấu phục vụ demo môn học', 'Sinh viên demo', 2,
          JSON_ARRAY(6,7,8,9), ?, ?, 100000, ?, JSON_ARRAY('home'), 'approved')
      `, [tutorUser, area.district_id, area.ward_id, rate]);
      await insert("INSERT INTO tutor_subjects (tutor_id, subject_id) VALUES (?, ?)", [tutor, subject.id]);
      await insert("INSERT INTO tutor_service_areas (tutor_id, district_id) VALUES (?, ?)", [tutor, area.district_id]);
      for (const weekday of [1, 2, 3, 4, 5, 6, 7]) {
        await insert(`INSERT INTO tutor_availability (tutor_id, weekday, start_time, end_time)
          VALUES (?, ?, '17:00', '21:00')`, [tutor, weekday]);
      }
      const student = await insert(`
        INSERT INTO students (full_name, grade, school, district_id, ward_id, address, notes)
        VALUES (?, 8, 'Trường THCS Demo', ?, ?, 'Địa chỉ hư cấu dùng để trình diễn', 'Dữ liệu demo')
      `, [`Học sinh Demo ${number}`, area.district_id, area.ward_id]);
      await insert("INSERT INTO parent_student (parent_user_id, student_id, relation) VALUES (?, ?, 'Phụ huynh')", [parent, student]);
      const requestValues = [parent, parent, student, subject.id, area.district_id, area.ward_id];
      const requestSql = `
        INSERT INTO match_requests (created_by_user_id, parent_user_id, student_id,
          subject_id, grade, district_id, ward_id, mode, preferred_slots, sessions_per_week, budget_per_hour, status)
        VALUES (?, ?, ?, ?, 8, ?, ?, 'home', JSON_ARRAY(), 2, 150000, ?)
      `;
      const request = await insert(requestSql, [...requestValues, 'closed']);
      const suggestion = await insert(`
        INSERT INTO match_suggestions (request_id, tutor_id, rank_no, total_score, breakdown,
          ai_explanation, ai_mode, status, reviewed_at, reviewed_by, selected_at, confirmed_at, confirmed_by)
        VALUES (?, ?, 1, 76, JSON_OBJECT('eligibility',60,'experience',6,'budget',10),
          '[Mô phỏng] Hồ sơ mẫu cùng môn, khối và địa bàn.', 'mock', 'approved', NOW(), ?, NOW(), NOW(), ?)
      `, [request, tutor, admin.id, tutorUser]);
      const classroom = await insert(`
        INSERT INTO classes (code, match_suggestion_id, name, subject_id, tutor_id, student_id,
          mode, grade, price_per_session, start_date, status, confirmed_at, confirmed_by)
        VALUES (?, ?, ?, ?, ?, ?, 'home', 8, 150000, ?, 'active', NOW(), ?)
      `, [`DEMO-CLS-${number}`, suggestion, `Demo Toán 8 - ${number}`, subject.id, tutor, student, historicalMonth, admin.id]);
      // Mẫu có cả nhu cầu mới để trình diễn thao tác ghép trên giao diện.
      await insert(requestSql, [...requestValues, 'new']);
      const futureDay = dayAfter(today, 2 + index);
      const weekday = new Date(futureDay + "T00:00:00Z").getUTCDay() || 7;
      await insert(`INSERT INTO schedule_rules (class_id, weekday, start_time, duration_min)
        VALUES (?, ?, '18:00', 90)`, [classroom, weekday]);

      const completedSessions = [];
      for (const offset of [7, 14]) {
        const day = dayAfter(historicalMonth, offset);
        const session = await insert(`
          INSERT INTO sessions (class_id, tutor_id, student_id, start_at, end_at, status,
            content_bullets, attendance_status, done_at)
          VALUES (?, ?, ?, ?, ?, 'done', 'Demo: ôn phương trình, luyện bài tập', 'present', ?)
        `, [classroom, tutor, student, day + ' 18:00:00', day + ' 19:30:00', day + ' 19:30:00']);
        completedSessions.push(session);
        const sent = offset === 7;
        await insert(`
          INSERT INTO session_reports (session_id, student_id, tutor_id, bullets, final_text,
            status, approved_at, approved_by, sent_at)
          VALUES (?, ?, ?, 'Demo: ôn phương trình', 'Demo: học sinh hiểu bài, cần luyện thêm bài vận dụng',
            ?, ?, ?, ?)
        `, [session, student, tutor, sent ? 'sent' : 'draft', sent ? day + ' 20:00:00' : null,
          sent ? admin.id : null, sent ? day + ' 20:01:00' : null]);
      }
      const futureSession = await insert(`
        INSERT INTO sessions (class_id, tutor_id, student_id, start_at, end_at)
        VALUES (?, ?, ?, ?, ?)
      `, [classroom, tutor, student, futureDay + ' 18:00:00', futureDay + ' 19:30:00']);
      await insert(`INSERT INTO sessions (class_id, tutor_id, student_id, start_at, end_at)
        VALUES (?, ?, ?, ?, ?)`, [classroom, tutor, student, dayAfter(futureDay, 7) + ' 18:00:00', dayAfter(futureDay, 7) + ' 19:30:00']);
      // Buổi đã kết thúc nhưng chưa điểm danh để gia sư thao tác thực tế khi demo.
      const yesterday = dayAfter(today, -1);
      const [[locked]] = await conn.execute("SELECT id FROM payroll_periods WHERE period_month = ? AND status = 'locked'", [yesterday.slice(0, 7) + '-01']);
      if (!locked) {
        await insert(`INSERT INTO sessions (class_id, tutor_id, student_id, start_at, end_at)
          VALUES (?, ?, ?, ?, ?)`, [classroom, tutor, student, yesterday + ' 18:00:00', yesterday + ' 19:30:00']);
      }
      const paid = index === 0;
      const invoice = await insert(`
        INSERT INTO invoices (code, student_id, parent_user_id, class_id, description, amount,
          issued_date, due_date, sessions_count, status)
        VALUES (?, ?, ?, ?, ?, 300000, ?, ?, 2, ?)
      `, [`DEMO-INV-${number}`, student, parent, classroom, 'Demo học phí tháng ' + historicalMonth.slice(0, 7),
        historicalMonth, dayAfter(historicalMonth, 27), paid ? 'paid' : 'partial']);
      for (const session of completedSessions) {
        await insert(`INSERT INTO invoice_items (invoice_id, session_id, student_id, description, amount)
          VALUES (?, ?, ?, 'Buổi học demo 90 phút', 150000)`, [invoice, session, student]);
      }
      await insert(`INSERT INTO payments (invoice_id, amount, method, paid_at, note)
        VALUES (?, ?, 'cash', ?, 'Dữ liệu demo: phiếu thu hư cấu, không có giao dịch thật')`,
      [invoice, paid ? 300000 : 150000, dayAfter(historicalMonth, 20) + ' 10:00:00']);
      const futureInvoice = await insert(`
        INSERT INTO invoices (code, student_id, parent_user_id, class_id, description, amount,
          issued_date, due_date, sessions_count)
        VALUES (?, ?, ?, ?, 'Demo học phí buổi sắp tới', 150000, ?, ?, 1)
      `, [`DEMO-INV-NEXT-${number}`, student, parent, classroom, today, futureDay]);
      await insert(`INSERT INTO invoice_items (invoice_id, session_id, student_id, amount)
        VALUES (?, ?, ?, 150000)`, [futureInvoice, futureSession, student]);
      const payroll = await insert(`
        INSERT INTO payroll_items (period_id, tutor_id, sessions_count, total_minutes, rate,
          gross, note, payment_status, paid_at, paid_by, payment_method, payment_reference)
        VALUES (?, ?, 2, 180, ?, ?, 'Dữ liệu lương demo', ?, ?, ?, ?, ?)
      `, [period, tutor, rate, rate * 3, paid ? 'paid' : 'pending', paid ? today + ' 00:00:00' : null,
        paid ? admin.id : null, paid ? 'cash' : null, paid ? `DEMO-PAID-${number}` : null]);
      for (const session of completedSessions) {
        await insert(`
          INSERT INTO payroll_item_details (payroll_item_id, session_id, earning_type, minutes, rate, amount)
          VALUES (?, ?, 'completed', 90, ?, ?)
        `, [payroll, session, rate, rate * 1.5]);
      }
      await insert(`INSERT INTO change_requests (session_id, requested_by_user_id, type, reason)
        VALUES (?, ?, 'absence', 'Demo: xin nghỉ vì có việc gia đình')`, [futureSession, parent]);
      for (const [owner, type, title] of [[parent, 'report.sent', 'Demo: có báo cáo học tập mới'], [tutorUser, 'match.selected', 'Demo: lớp đã mở, xem lịch dạy']]) {
        await insert("INSERT INTO notifications (user_id, type, title) VALUES (?, ?, ?)", [owner, type, title]);
      }
      fixtures.push({ parent, tutor_user: tutorUser, tutor, student, class_id: classroom, invoice, future_invoice: futureInvoice, payroll });
    }
    const result = { emails, historical_month: historicalMonth, created_on: today, fixtures };
    await audit(conn, { id: admin.id }, seedAction, "database", null, null, result);
    return result;
  });
}

try {
  console.log(JSON.stringify(await seedDemo(), null, 2));
} catch (error) {
  console.error(error.name === "ValidationError" ? error.message : "Seed thất bại; toàn bộ lần ghi được rollback. Mã: " + (error.code || "UNKNOWN"));
  process.exitCode = 1;
} finally {
  await pool.end();
}
