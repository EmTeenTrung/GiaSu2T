CREATE DATABASE IF NOT EXISTS giasu2t
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_as_ci;

USE giasu2t;

SET NAMES utf8mb4 COLLATE utf8mb4_0900_as_ci;
SET time_zone = '+07:00';

CREATE TABLE IF NOT EXISTS districts (
  id BIGINT NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  city VARCHAR(100) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_districts_city_name (city, name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS wards (
  id BIGINT NOT NULL AUTO_INCREMENT,
  district_id BIGINT NOT NULL,
  name VARCHAR(100) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wards_district_name (district_id, name),
  UNIQUE KEY uq_wards_id_district (id, district_id),
  CONSTRAINT fk_wards_district
    FOREIGN KEY (district_id) REFERENCES districts(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS subjects (
  id BIGINT NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  color VARCHAR(9) NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_subjects_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS settings (
  setting_key VARCHAR(100) NOT NULL,
  setting_value JSON NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_key)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT NOT NULL AUTO_INCREMENT,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(15) NULL,
  role ENUM('admin','tutor','parent') NOT NULL,
  status ENUM('active','pending','locked') NOT NULL DEFAULT 'active',
  avatar_url VARCHAR(500) NULL,
  must_change_password TINYINT(1) NOT NULL DEFAULT 0,
  failed_logins INT NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  admin_flag TINYINT GENERATED ALWAYS AS
    (IF(role = 'admin' AND deleted_at IS NULL, 1, NULL)) STORED,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_one_admin (admin_flag),
  KEY idx_users_role_status (role, status),
  CONSTRAINT chk_users_failed_logins CHECK (failed_logins >= 0),
  CONSTRAINT chk_users_phone CHECK (
    phone IS NULL OR phone REGEXP '^(0|[+]84)[0-9]{9}$'
  ),
  CONSTRAINT chk_users_admin_active CHECK (
    role <> 'admin' OR status = 'active'
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tutors (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id BIGINT NOT NULL,
  bio TEXT NULL,
  education VARCHAR(255) NULL,
  years_experience TINYINT UNSIGNED NOT NULL DEFAULT 0,
  grade_levels JSON NOT NULL,
  district_id BIGINT NOT NULL,
  ward_id BIGINT NOT NULL,
  hourly_rate DECIMAL(12,2) NOT NULL,
  pay_rate_per_hour DECIMAL(12,2) NOT NULL DEFAULT 0,
  teaching_modes JSON NOT NULL,
  gender ENUM('male','female','other') NULL,
  rating_avg DECIMAL(3,2) NOT NULL DEFAULT 0,
  rating_count INT NOT NULL DEFAULT 0,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  rejection_reason VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tutors_user (user_id),
  KEY idx_tutors_status (status),
  KEY idx_tutors_area (district_id, ward_id),
  CONSTRAINT fk_tutors_user
    FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_tutors_district
    FOREIGN KEY (district_id) REFERENCES districts(id),
  CONSTRAINT fk_tutors_ward
    FOREIGN KEY (ward_id, district_id) REFERENCES wards(id, district_id),
  CONSTRAINT chk_tutors_rate CHECK (
    hourly_rate >= 0 AND pay_rate_per_hour >= 0
  ),
  CONSTRAINT chk_tutors_rating CHECK (
    rating_avg BETWEEN 0 AND 5 AND rating_count >= 0
  ),
  CONSTRAINT chk_tutors_reject CHECK (
    status <> 'rejected' OR rejection_reason IS NOT NULL
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tutor_subjects (
  tutor_id BIGINT NOT NULL,
  subject_id BIGINT NOT NULL,
  PRIMARY KEY (tutor_id, subject_id),
  CONSTRAINT fk_tutor_subjects_tutor
    FOREIGN KEY (tutor_id) REFERENCES tutors(id),
  CONSTRAINT fk_tutor_subjects_subject
    FOREIGN KEY (subject_id) REFERENCES subjects(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tutor_availability (
  id BIGINT NOT NULL AUTO_INCREMENT,
  tutor_id BIGINT NOT NULL,
  weekday TINYINT NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_availability_start (tutor_id, weekday, start_time),
  CONSTRAINT fk_availability_tutor
    FOREIGN KEY (tutor_id) REFERENCES tutors(id),
  CONSTRAINT chk_availability_weekday CHECK (weekday BETWEEN 1 AND 7),
  CONSTRAINT chk_availability_time CHECK (start_time < end_time)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tutor_service_areas (
  id BIGINT NOT NULL AUTO_INCREMENT,
  tutor_id BIGINT NOT NULL,
  district_id BIGINT NOT NULL,
  ward_id BIGINT NULL,
  ward_key BIGINT GENERATED ALWAYS AS (IFNULL(ward_id, 0)) STORED,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_service_area (tutor_id, district_id, ward_key),
  KEY idx_service_area_ward (ward_id, district_id),
  CONSTRAINT fk_service_areas_tutor
    FOREIGN KEY (tutor_id) REFERENCES tutors(id),
  CONSTRAINT fk_service_areas_district
    FOREIGN KEY (district_id) REFERENCES districts(id),
  CONSTRAINT fk_service_areas_ward
    FOREIGN KEY (ward_id, district_id) REFERENCES wards(id, district_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS students (
  id BIGINT NOT NULL AUTO_INCREMENT,
  full_name VARCHAR(150) NOT NULL,
  birth_year SMALLINT NULL,
  grade TINYINT NOT NULL,
  school VARCHAR(200) NULL,
  district_id BIGINT NULL,
  ward_id BIGINT NULL,
  address VARCHAR(255) NULL,
  goal_tags JSON NULL,
  notes TEXT NULL,
  teaching_notes TEXT NULL,
  status ENUM('active','paused','dropped') NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_students_status (status),
  KEY idx_students_area (district_id, ward_id),
  CONSTRAINT fk_students_district
    FOREIGN KEY (district_id) REFERENCES districts(id),
  CONSTRAINT fk_students_ward
    FOREIGN KEY (ward_id, district_id) REFERENCES wards(id, district_id),
  CONSTRAINT chk_students_grade CHECK (grade BETWEEN 1 AND 12),
  CONSTRAINT chk_students_birth CHECK (
    birth_year IS NULL OR birth_year BETWEEN 1990 AND 2100
  ),
  CONSTRAINT chk_students_ward CHECK (
    ward_id IS NULL OR district_id IS NOT NULL
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS parent_student (
  id BIGINT NOT NULL AUTO_INCREMENT,
  parent_user_id BIGINT NOT NULL,
  student_id BIGINT NOT NULL,
  relation VARCHAR(50) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_parent_student_student (student_id),
  UNIQUE KEY uq_parent_student_pair (parent_user_id, student_id),
  CONSTRAINT fk_parent_student_parent
    FOREIGN KEY (parent_user_id) REFERENCES users(id),
  CONSTRAINT fk_parent_student_student
    FOREIGN KEY (student_id) REFERENCES students(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tuition_plans (
  id BIGINT NOT NULL AUTO_INCREMENT,
  name VARCHAR(150) NOT NULL,
  subject_id BIGINT NULL,
  grade_from TINYINT NOT NULL,
  grade_to TINYINT NOT NULL,
  mode ENUM('home','online') NOT NULL,
  kind ENUM('per_session','package') NOT NULL,
  sessions_count INT NULL,
  price DECIMAL(12,2) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  subject_key BIGINT GENERATED ALWAYS AS (IFNULL(subject_id, 0)) STORED,
  sessions_key INT GENERATED ALWAYS AS (IFNULL(sessions_count, 0)) STORED,
  active_subject_key BIGINT GENERATED ALWAYS AS
    (IF(active = 1, subject_key, NULL)) STORED,
  active_grade_from TINYINT GENERATED ALWAYS AS
    (IF(active = 1, grade_from, NULL)) STORED,
  active_grade_to TINYINT GENERATED ALWAYS AS
    (IF(active = 1, grade_to, NULL)) STORED,
  active_mode VARCHAR(10) GENERATED ALWAYS AS
    (IF(active = 1, mode, NULL)) STORED,
  active_kind VARCHAR(20) GENERATED ALWAYS AS
    (IF(active = 1, kind, NULL)) STORED,
  active_sessions_key INT GENERATED ALWAYS AS
    (IF(active = 1, sessions_key, NULL)) STORED,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tuition_active (
    active_subject_key,
    active_grade_from,
    active_grade_to,
    active_mode,
    active_kind,
    active_sessions_key
  ),
  KEY idx_tuition_lookup (subject_id, mode, active),
  CONSTRAINT fk_tuition_subject
    FOREIGN KEY (subject_id) REFERENCES subjects(id),
  CONSTRAINT chk_tuition_grade CHECK (
    grade_from BETWEEN 1 AND 12
    AND grade_to BETWEEN 1 AND 12
    AND grade_from <= grade_to
  ),
  CONSTRAINT chk_tuition_price CHECK (price >= 0),
  CONSTRAINT chk_tuition_package CHECK (
    (kind = 'package' AND sessions_count IS NOT NULL AND sessions_count > 0)
    OR
    (kind = 'per_session' AND sessions_count IS NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS classes (
  id BIGINT NOT NULL AUTO_INCREMENT,
  code VARCHAR(30) NOT NULL,
  match_suggestion_id BIGINT NULL,
  name VARCHAR(200) NOT NULL,
  subject_id BIGINT NOT NULL,
  tutor_id BIGINT NOT NULL,
  student_id BIGINT NOT NULL,
  mode ENUM('home','online') NOT NULL,
  meeting_url VARCHAR(500) NULL,
  grade TINYINT NOT NULL,
  tuition_plan_id BIGINT NULL,
  price_per_session DECIMAL(12,2) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NULL,
  status ENUM('draft','active','completed','cancelled') NOT NULL DEFAULT 'draft',
  confirmed_at DATETIME NULL,
  confirmed_by BIGINT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_classes_code (code),
  UNIQUE KEY uq_classes_match_suggestion (match_suggestion_id),
  UNIQUE KEY uq_classes_id_student (id, student_id),
  UNIQUE KEY uq_classes_id_tutor_student (id, tutor_id, student_id),
  KEY idx_classes_tutor_status (tutor_id, status),
  KEY idx_classes_student_status (student_id, status),
  KEY idx_classes_subject (subject_id),
  CONSTRAINT fk_classes_subject
    FOREIGN KEY (subject_id) REFERENCES subjects(id),
  CONSTRAINT fk_classes_tutor
    FOREIGN KEY (tutor_id) REFERENCES tutors(id),
  CONSTRAINT fk_classes_student
    FOREIGN KEY (student_id) REFERENCES students(id),
  CONSTRAINT fk_classes_plan
    FOREIGN KEY (tuition_plan_id) REFERENCES tuition_plans(id),
  CONSTRAINT fk_classes_confirm
    FOREIGN KEY (confirmed_by) REFERENCES users(id),
  CONSTRAINT chk_classes_grade CHECK (grade BETWEEN 1 AND 12),
  CONSTRAINT chk_classes_price CHECK (price_per_session >= 0),
  CONSTRAINT chk_classes_dates CHECK (
    end_date IS NULL OR end_date >= start_date
  ),
  CONSTRAINT chk_classes_mode_url CHECK (
    (mode = 'online' AND meeting_url IS NOT NULL AND meeting_url <> '')
    OR
    (mode = 'home' AND meeting_url IS NULL)
  ),
  CONSTRAINT chk_classes_confirmation CHECK (
    (status = 'draft' AND confirmed_at IS NULL AND confirmed_by IS NULL)
    OR
    (status IN ('active','completed')
      AND confirmed_at IS NOT NULL AND confirmed_by IS NOT NULL)
    OR
    (status = 'cancelled'
      AND (
        (confirmed_at IS NULL AND confirmed_by IS NULL)
        OR
        (confirmed_at IS NOT NULL AND confirmed_by IS NOT NULL)
      ))
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS schedule_rules (
  id BIGINT NOT NULL AUTO_INCREMENT,
  class_id BIGINT NOT NULL,
  weekday TINYINT NOT NULL,
  start_time TIME NOT NULL,
  duration_min SMALLINT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_schedule_rules (class_id, weekday, start_time),
  CONSTRAINT fk_schedule_rules_class
    FOREIGN KEY (class_id) REFERENCES classes(id),
  CONSTRAINT chk_schedule_rules_day CHECK (weekday BETWEEN 1 AND 7),
  CONSTRAINT chk_schedule_rules_duration CHECK (duration_min BETWEEN 30 AND 480),
  CONSTRAINT chk_schedule_rules_end CHECK (
    TIME_TO_SEC(start_time) + duration_min * 60 <= 86400
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sessions (
  id BIGINT NOT NULL AUTO_INCREMENT,
  class_id BIGINT NOT NULL,
  tutor_id BIGINT NOT NULL,
  student_id BIGINT NOT NULL,
  start_at DATETIME NOT NULL,
  end_at DATETIME NOT NULL,
  status ENUM('scheduled','done','cancelled') NOT NULL DEFAULT 'scheduled',
  cancel_reason VARCHAR(500) NULL,
  cancelled_by ENUM('tutor','parent','center') NULL,
  cancelled_at DATETIME NULL,
  makeup_of_session_id BIGINT NULL,
  content_bullets TEXT NULL,
  attendance_status ENUM('present','late','absent_excused','absent_unexcused') NULL,
  attendance_note VARCHAR(500) NULL,
  done_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  tutor_active_id BIGINT GENERATED ALWAYS AS
    (IF(status = 'cancelled', NULL, tutor_id)) STORED,
  student_active_id BIGINT GENERATED ALWAYS AS
    (IF(status = 'cancelled', NULL, student_id)) STORED,
  class_active_day DATE GENERATED ALWAYS AS
    (IF(status = 'cancelled', NULL, DATE(start_at))) STORED,
  active_makeup_of_session_id BIGINT GENERATED ALWAYS AS
    (IF(status = 'cancelled', NULL, makeup_of_session_id)) STORED,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sessions_id_class (id, class_id),
  UNIQUE KEY uq_sessions_id_student (id, student_id),
  UNIQUE KEY uq_sessions_active_makeup (active_makeup_of_session_id),
  UNIQUE KEY uq_sessions_tutor_slot (tutor_active_id, start_at),
  UNIQUE KEY uq_sessions_student_slot (student_active_id, start_at),
  UNIQUE KEY uq_sessions_class_day (class_id, class_active_day),
  UNIQUE KEY uq_sessions_id_tutor_student (id, tutor_id, student_id),
  KEY idx_sessions_tutor_status_start (tutor_id, status, start_at),
  KEY idx_sessions_student_status_start (student_id, status, start_at),
  KEY idx_sessions_class (class_id, start_at),
  CONSTRAINT fk_sessions_class_tutor_student
    FOREIGN KEY (class_id, tutor_id, student_id)
    REFERENCES classes(id, tutor_id, student_id),
  CONSTRAINT fk_sessions_makeup
    FOREIGN KEY (makeup_of_session_id, class_id) REFERENCES sessions(id, class_id),
  CONSTRAINT chk_sessions_time CHECK (end_at > start_at),
  CONSTRAINT chk_sessions_attendance CHECK (
    (status = 'done' AND done_at IS NOT NULL AND attendance_status IS NOT NULL)
    OR
    (status <> 'done' AND done_at IS NULL AND attendance_status IS NULL)
  ),
  CONSTRAINT chk_sessions_cancellation CHECK (
    (status = 'cancelled'
      AND cancel_reason IS NOT NULL
      AND cancel_reason <> ''
      AND cancelled_by IS NOT NULL
      AND cancelled_at IS NOT NULL)
    OR
    (status <> 'cancelled'
      AND cancel_reason IS NULL
      AND cancelled_by IS NULL
      AND cancelled_at IS NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS session_reports (
  id BIGINT NOT NULL AUTO_INCREMENT,
  session_id BIGINT NOT NULL,
  student_id BIGINT NOT NULL,
  tutor_id BIGINT NOT NULL,
  bullets TEXT NOT NULL,
  ai_draft TEXT NULL,
  final_text TEXT NULL,
  status ENUM('draft','approved','sent') NOT NULL DEFAULT 'draft',
  ai_mode ENUM('mock','live') NOT NULL DEFAULT 'mock',
  approved_at DATETIME NULL,
  approved_by BIGINT NULL,
  sent_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_session_reports_session (session_id),
  KEY idx_session_reports_student (student_id, status),
  CONSTRAINT fk_session_reports_session
    FOREIGN KEY (session_id, tutor_id, student_id)
    REFERENCES sessions(id, tutor_id, student_id),
  CONSTRAINT fk_session_reports_approver
    FOREIGN KEY (approved_by) REFERENCES users(id),
  CONSTRAINT chk_session_reports_approval CHECK (
    (status = 'draft' AND approved_at IS NULL AND approved_by IS NULL)
    OR
    (status IN ('approved','sent')
      AND final_text IS NOT NULL
      AND approved_at IS NOT NULL
      AND approved_by IS NOT NULL)
  ),
  CONSTRAINT chk_session_reports_sent CHECK (
    (status = 'sent' AND sent_at IS NOT NULL)
    OR
    (status <> 'sent' AND sent_at IS NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS change_requests (
  id BIGINT NOT NULL AUTO_INCREMENT,
  session_id BIGINT NOT NULL,
  requested_by_user_id BIGINT NOT NULL,
  type ENUM('absence','reschedule','makeup') NOT NULL,
  proposed_start_at DATETIME NULL,
  reason VARCHAR(500) NOT NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  handled_by BIGINT NULL,
  handled_note VARCHAR(500) NULL,
  handled_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_change_requests_status (status),
  KEY idx_change_requests_session (session_id),
  CONSTRAINT fk_change_requests_session
    FOREIGN KEY (session_id) REFERENCES sessions(id),
  CONSTRAINT fk_change_requests_user
    FOREIGN KEY (requested_by_user_id) REFERENCES users(id),
  CONSTRAINT fk_change_requests_handler
    FOREIGN KEY (handled_by) REFERENCES users(id),
  CONSTRAINT chk_change_requests_time CHECK (
    type = 'absence' OR proposed_start_at IS NOT NULL
  ),
  CONSTRAINT chk_change_requests_handled CHECK (
    (status = 'pending' AND handled_by IS NULL AND handled_at IS NULL)
    OR
    (status <> 'pending' AND handled_by IS NOT NULL AND handled_at IS NOT NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS invoices (
  id BIGINT NOT NULL AUTO_INCREMENT,
  code VARCHAR(30) NOT NULL,
  student_id BIGINT NOT NULL,
  parent_user_id BIGINT NOT NULL,
  class_id BIGINT NULL,
  description VARCHAR(500) NULL,
  amount DECIMAL(14,2) NOT NULL,
  issued_date DATE NOT NULL,
  due_date DATE NOT NULL,
  sessions_count INT NULL,
  status ENUM('unpaid','partial','paid','void') NOT NULL DEFAULT 'unpaid',
  void_reason VARCHAR(500) NULL,
  voided_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_invoices_code (code),
  UNIQUE KEY uq_invoices_id_student (id, student_id),
  KEY idx_invoices_student (student_id),
  KEY idx_invoices_parent_status (parent_user_id, status),
  KEY idx_invoices_due_status (due_date, status),
  CONSTRAINT fk_invoices_parent_student
    FOREIGN KEY (parent_user_id, student_id)
    REFERENCES parent_student(parent_user_id, student_id),
  CONSTRAINT fk_invoices_class
    FOREIGN KEY (class_id, student_id)
    REFERENCES classes(id, student_id),
  CONSTRAINT chk_invoices_amount CHECK (amount > 0),
  CONSTRAINT chk_invoices_dates CHECK (due_date >= issued_date),
  CONSTRAINT chk_invoices_void CHECK (
    (status = 'void' AND void_reason IS NOT NULL AND voided_at IS NOT NULL)
    OR
    (status <> 'void' AND void_reason IS NULL AND voided_at IS NULL)
  ),
  CONSTRAINT chk_invoices_sessions CHECK (
    sessions_count IS NULL OR sessions_count > 0
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS invoice_items (
  id BIGINT NOT NULL AUTO_INCREMENT,
  invoice_id BIGINT NOT NULL,
  session_id BIGINT NOT NULL,
  student_id BIGINT NOT NULL,
  description VARCHAR(500) NULL,
  amount DECIMAL(14,2) NOT NULL,
  status ENUM('active','void') NOT NULL DEFAULT 'active',
  void_reason VARCHAR(500) NULL,
  voided_at DATETIME NULL,
  voided_by BIGINT NULL,
  active_session_id BIGINT GENERATED ALWAYS AS
    (IF(status = 'active', session_id, NULL)) STORED,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_invoice_items_pair (invoice_id, session_id),
  UNIQUE KEY uq_invoice_items_active_session (active_session_id),
  KEY idx_invoice_items_invoice_status (invoice_id, status),
  CONSTRAINT fk_invoice_items_invoice_student
    FOREIGN KEY (invoice_id, student_id) REFERENCES invoices(id, student_id),
  CONSTRAINT fk_invoice_items_session_student
    FOREIGN KEY (session_id, student_id) REFERENCES sessions(id, student_id),
  CONSTRAINT fk_invoice_items_voided_by
    FOREIGN KEY (voided_by) REFERENCES users(id),
  CONSTRAINT chk_invoice_items_amount CHECK (amount >= 0),
  CONSTRAINT chk_invoice_items_void CHECK (
    (status = 'active'
      AND void_reason IS NULL AND voided_at IS NULL AND voided_by IS NULL)
    OR
    (status = 'void'
      AND void_reason IS NOT NULL AND CHAR_LENGTH(TRIM(void_reason)) > 0
      AND voided_at IS NOT NULL AND voided_by IS NOT NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payments (
  id BIGINT NOT NULL AUTO_INCREMENT,
  invoice_id BIGINT NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  method ENUM('cash','transfer') NOT NULL,
  paid_at DATETIME NOT NULL,
  note VARCHAR(500) NULL,
  voided_at DATETIME NULL,
  void_reason VARCHAR(500) NULL,
  voided_by BIGINT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_payments_invoice (invoice_id),
  KEY idx_payments_paid_at (paid_at),
  CONSTRAINT fk_payments_invoice
    FOREIGN KEY (invoice_id) REFERENCES invoices(id),
  CONSTRAINT fk_payments_voided_by
    FOREIGN KEY (voided_by) REFERENCES users(id),
  CONSTRAINT chk_payments_amount CHECK (amount > 0),
  CONSTRAINT chk_payments_void CHECK (
    (voided_at IS NULL AND void_reason IS NULL AND voided_by IS NULL)
    OR
    (voided_at IS NOT NULL AND void_reason IS NOT NULL AND voided_by IS NOT NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payroll_periods (
  id BIGINT NOT NULL AUTO_INCREMENT,
  period_month DATE NOT NULL,
  status ENUM('open','locked') NOT NULL DEFAULT 'open',
  locked_at DATETIME NULL,
  locked_by BIGINT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payroll_periods_month (period_month),
  CONSTRAINT fk_payroll_periods_user
    FOREIGN KEY (locked_by) REFERENCES users(id),
  CONSTRAINT chk_payroll_periods_month CHECK (DAY(period_month) = 1),
  CONSTRAINT chk_payroll_periods_lock CHECK (
    (status = 'open' AND locked_at IS NULL AND locked_by IS NULL)
    OR
    (status = 'locked' AND locked_at IS NOT NULL AND locked_by IS NOT NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payroll_items (
  id BIGINT NOT NULL AUTO_INCREMENT,
  period_id BIGINT NOT NULL,
  tutor_id BIGINT NOT NULL,
  sessions_count INT NOT NULL DEFAULT 0,
  total_minutes INT NOT NULL DEFAULT 0,
  rate DECIMAL(12,2) NOT NULL,
  gross DECIMAL(14,2) NOT NULL DEFAULT 0,
  adjustments DECIMAL(14,2) NOT NULL DEFAULT 0,
  note VARCHAR(500) NULL,
  net_amount DECIMAL(14,2) GENERATED ALWAYS AS (gross + adjustments) STORED,
  payment_status ENUM('pending','paid') NOT NULL DEFAULT 'pending',
  paid_at DATETIME NULL,
  paid_by BIGINT NULL,
  payment_method ENUM('cash','transfer') NULL,
  payment_reference VARCHAR(150) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payroll_items (period_id, tutor_id),
  KEY idx_payroll_items_tutor_period (tutor_id, period_id),
  KEY idx_payroll_items_payment (payment_status, period_id),
  CONSTRAINT fk_payroll_items_paid_by
    FOREIGN KEY (paid_by) REFERENCES users(id),
  CONSTRAINT fk_payroll_items_period
    FOREIGN KEY (period_id) REFERENCES payroll_periods(id),
  CONSTRAINT fk_payroll_items_tutor
    FOREIGN KEY (tutor_id) REFERENCES tutors(id),
  CONSTRAINT chk_payroll_items_nums CHECK (
    sessions_count >= 0
    AND total_minutes >= 0
    AND rate >= 0
    AND gross >= 0
  ),
  CONSTRAINT chk_payroll_items_net CHECK (gross + adjustments >= 0),
  CONSTRAINT chk_payroll_items_payment CHECK (
    (payment_status = 'pending'
      AND paid_at IS NULL AND paid_by IS NULL
      AND payment_method IS NULL AND payment_reference IS NULL)
    OR
    (payment_status = 'paid'
      AND paid_at IS NOT NULL AND paid_by IS NOT NULL
      AND payment_method IS NOT NULL
      AND payment_reference IS NOT NULL
      AND CHAR_LENGTH(TRIM(payment_reference)) > 0)
  ),
  CONSTRAINT chk_payroll_items_note CHECK (
    adjustments = 0 OR (note IS NOT NULL AND note <> '')
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payroll_item_details (
  id BIGINT NOT NULL AUTO_INCREMENT,
  payroll_item_id BIGINT NOT NULL,
  session_id BIGINT NOT NULL,
  earning_type ENUM('completed','late_parent_cancel') NOT NULL,
  minutes INT NOT NULL,
  rate DECIMAL(12,2) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  note VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payroll_detail_session (session_id),
  KEY idx_payroll_details_item (payroll_item_id),
  CONSTRAINT fk_payroll_details_item
    FOREIGN KEY (payroll_item_id) REFERENCES payroll_items(id),
  CONSTRAINT fk_payroll_details_session
    FOREIGN KEY (session_id) REFERENCES sessions(id),
  CONSTRAINT chk_payroll_details_values CHECK (
    minutes >= 0 AND rate >= 0 AND amount >= 0
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS leads (
  id BIGINT NOT NULL AUTO_INCREMENT,
  name VARCHAR(150) NOT NULL,
  phone VARCHAR(15) NOT NULL,
  email VARCHAR(190) NULL,
  need_text TEXT NULL,
  subject_id BIGINT NULL,
  grade TINYINT NULL,
  source ENUM('chatbot','form') NOT NULL,
  status ENUM('new','contacted','enrolled','lost') NOT NULL DEFAULT 'new',
  note VARCHAR(500) NULL,
  converted_user_id BIGINT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_leads_status (status),
  KEY idx_leads_phone (phone),
  CONSTRAINT fk_leads_subject
    FOREIGN KEY (subject_id) REFERENCES subjects(id),
  CONSTRAINT fk_leads_user
    FOREIGN KEY (converted_user_id) REFERENCES users(id),
  CONSTRAINT chk_leads_phone CHECK (
    phone REGEXP '^(0|[+]84)[0-9]{9}$'
  ),
  CONSTRAINT chk_leads_grade CHECK (
    grade IS NULL OR grade BETWEEN 1 AND 12
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS match_requests (
  id BIGINT NOT NULL AUTO_INCREMENT,
  created_by_user_id BIGINT NOT NULL,
  parent_user_id BIGINT NOT NULL,
  student_id BIGINT NOT NULL,
  subject_id BIGINT NOT NULL,
  grade TINYINT NOT NULL,
  district_id BIGINT NULL,
  ward_id BIGINT NULL,
  mode ENUM('home','online') NOT NULL,
  preferred_slots JSON NOT NULL,
  sessions_per_week TINYINT NOT NULL,
  budget_per_hour DECIMAL(12,2) NOT NULL,
  goal_tags JSON NULL,
  extras JSON NULL,
  status ENUM('new','matched','approved','rejected','closed') NOT NULL DEFAULT 'new',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_match_requests_status (status),
  KEY idx_match_requests_parent (parent_user_id),
  KEY idx_match_requests_student (student_id),
  CONSTRAINT fk_match_requests_creator
    FOREIGN KEY (created_by_user_id) REFERENCES users(id),
  CONSTRAINT fk_match_requests_parent_student
    FOREIGN KEY (parent_user_id, student_id)
    REFERENCES parent_student(parent_user_id, student_id),
  CONSTRAINT fk_match_requests_subject
    FOREIGN KEY (subject_id) REFERENCES subjects(id),
  CONSTRAINT fk_match_requests_district
    FOREIGN KEY (district_id) REFERENCES districts(id),
  CONSTRAINT fk_match_requests_ward
    FOREIGN KEY (ward_id, district_id) REFERENCES wards(id, district_id),
  CONSTRAINT chk_match_requests_grade CHECK (grade BETWEEN 1 AND 12),
  CONSTRAINT chk_match_requests_spw CHECK (sessions_per_week BETWEEN 1 AND 14),
  CONSTRAINT chk_match_requests_budget CHECK (budget_per_hour > 0),
  CONSTRAINT chk_match_requests_area CHECK (
    mode = 'online'
    OR (district_id IS NOT NULL AND ward_id IS NOT NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS match_suggestions (
  id BIGINT NOT NULL AUTO_INCREMENT,
  request_id BIGINT NOT NULL,
  tutor_id BIGINT NOT NULL,
  rank_no TINYINT NOT NULL,
  total_score DECIMAL(5,2) NOT NULL,
  breakdown JSON NOT NULL,
  ai_explanation TEXT NULL,
  ai_mode ENUM('mock','live') NOT NULL DEFAULT 'mock',
  status ENUM('proposed','approved','rejected') NOT NULL DEFAULT 'proposed',
  reviewed_at DATETIME NULL,
  reviewed_by BIGINT NULL,
  selected_at DATETIME NULL,
  confirmed_at DATETIME NULL,
  confirmed_by BIGINT NULL,
  selected_flag TINYINT GENERATED ALWAYS AS
    (IF(selected_at IS NOT NULL, 1, NULL)) STORED,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_match_suggestions_id_tutor (id, tutor_id),
  UNIQUE KEY uq_match_suggestions_rank (request_id, rank_no),
  UNIQUE KEY uq_match_suggestions_tutor (request_id, tutor_id),
  UNIQUE KEY uq_match_suggestions_one_selected (request_id, selected_flag),
  KEY idx_match_suggestions_request_status_rank (request_id, status, rank_no),
  CONSTRAINT fk_match_suggestions_request
    FOREIGN KEY (request_id) REFERENCES match_requests(id),
  CONSTRAINT fk_match_suggestions_tutor
    FOREIGN KEY (tutor_id) REFERENCES tutors(id),
  CONSTRAINT fk_match_suggestions_reviewer
    FOREIGN KEY (reviewed_by) REFERENCES users(id),
  CONSTRAINT fk_match_suggestions_confirmer
    FOREIGN KEY (confirmed_by) REFERENCES users(id),
  CONSTRAINT chk_match_suggestions_rank CHECK (rank_no BETWEEN 1 AND 3),
  CONSTRAINT chk_match_suggestions_score CHECK (total_score BETWEEN 0 AND 100),
  CONSTRAINT chk_match_suggestions_review CHECK (
    (reviewed_at IS NULL AND reviewed_by IS NULL)
    OR
    (reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL)
  ),
  CONSTRAINT chk_match_suggestions_select CHECK (
    selected_at IS NULL OR status = 'approved'
  ),
  CONSTRAINT chk_match_suggestions_confirm CHECK (
    (confirmed_at IS NULL AND confirmed_by IS NULL)
    OR
    (confirmed_at IS NOT NULL AND confirmed_by IS NOT NULL AND selected_at IS NOT NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reviews (
  id BIGINT NOT NULL AUTO_INCREMENT,
  tutor_id BIGINT NOT NULL,
  parent_user_id BIGINT NOT NULL,
  student_id BIGINT NOT NULL,
  session_id BIGINT NULL,
  rating TINYINT NOT NULL,
  comment TEXT NULL,
  period_month DATE NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reviews_parent_tutor_period (
    parent_user_id, tutor_id, period_month
  ),
  KEY idx_reviews_tutor (tutor_id),
  CONSTRAINT fk_reviews_tutor
    FOREIGN KEY (tutor_id) REFERENCES tutors(id),
  CONSTRAINT fk_reviews_parent_student
    FOREIGN KEY (parent_user_id, student_id)
    REFERENCES parent_student(parent_user_id, student_id),
  CONSTRAINT fk_reviews_session
    FOREIGN KEY (session_id, tutor_id, student_id)
    REFERENCES sessions(id, tutor_id, student_id),
  CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT chk_reviews_month CHECK (DAY(period_month) = 1)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS chat_sessions (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id BIGINT NULL,
  anon_token VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_chat_sessions_token (anon_token),
  KEY idx_chat_sessions_user (user_id),
  CONSTRAINT fk_chat_sessions_user
    FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT chk_chat_sessions_owner CHECK (
    (user_id IS NOT NULL AND anon_token IS NULL)
    OR
    (user_id IS NULL AND anon_token IS NOT NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS chat_messages (
  id BIGINT NOT NULL AUTO_INCREMENT,
  chat_session_id BIGINT NOT NULL,
  role ENUM('user','bot') NOT NULL,
  content VARCHAR(2000) NOT NULL,
  intent VARCHAR(30) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_chat_messages_session (chat_session_id, created_at),
  CONSTRAINT fk_chat_messages_session
    FOREIGN KEY (chat_session_id) REFERENCES chat_sessions(id),
  CONSTRAINT chk_chat_messages_length CHECK (
    (role = 'user' AND CHAR_LENGTH(content) <= 500)
    OR
    (role = 'bot' AND CHAR_LENGTH(content) <= 2000)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id BIGINT NOT NULL,
  type VARCHAR(50) NOT NULL,
  title VARCHAR(200) NOT NULL,
  body VARCHAR(1000) NULL,
  link VARCHAR(300) NULL,
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notifications_user_read_created (user_id, read_at, created_at),
  CONSTRAINT fk_notifications_user
    FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ai_usage (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id BIGINT NULL,
  anon_token VARCHAR(64) NULL,
  feature ENUM('report','match','chat') NOT NULL,
  usage_date DATE NOT NULL,
  used_count INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ai_usage_user (user_id, feature, usage_date),
  UNIQUE KEY uq_ai_usage_guest (anon_token, feature, usage_date),
  CONSTRAINT fk_ai_usage_user
    FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT chk_ai_usage_owner CHECK (
    (user_id IS NOT NULL AND anon_token IS NULL)
    OR
    (user_id IS NULL AND anon_token IS NOT NULL)
  ),
  CONSTRAINT chk_ai_usage_count CHECK (used_count >= 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS alert_contacts (
  id BIGINT NOT NULL AUTO_INCREMENT,
  student_id BIGINT NOT NULL,
  parent_user_id BIGINT NOT NULL,
  contacted_by BIGINT NOT NULL,
  risk_score SMALLINT NOT NULL,
  risk_level ENUM('low','medium','high') NOT NULL,
  contact_method ENUM('phone','sms','zalo','in_person','other') NOT NULL DEFAULT 'phone',
  note VARCHAR(500) NULL,
  contacted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_alert_contacts_student (student_id, contacted_at),
  CONSTRAINT fk_alert_contacts_parent_student
    FOREIGN KEY (parent_user_id, student_id)
    REFERENCES parent_student(parent_user_id, student_id),
  CONSTRAINT fk_alert_contacts_admin
    FOREIGN KEY (contacted_by) REFERENCES users(id),
  CONSTRAINT chk_alert_contacts_score CHECK (
    risk_score BETWEEN 0 AND 100
  ),
  CONSTRAINT chk_alert_contacts_level CHECK (
    (risk_score BETWEEN 0 AND 29 AND risk_level = 'low')
    OR
    (risk_score BETWEEN 30 AND 59 AND risk_level = 'medium')
    OR
    (risk_score BETWEEN 60 AND 100 AND risk_level = 'high')
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id BIGINT NULL,
  action VARCHAR(80) NOT NULL,
  entity VARCHAR(80) NOT NULL,
  entity_id BIGINT NULL,
  old_json JSON NULL,
  new_json JSON NULL,
  ip VARCHAR(45) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_audit_logs_user (user_id, created_at),
  KEY idx_audit_logs_entity (entity, entity_id),
  CONSTRAINT fk_audit_logs_user
    FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
BEFORE UPDATE ON audit_logs
FOR EACH ROW
SIGNAL SQLSTATE '45000'
  SET MESSAGE_TEXT = 'audit_logs chi duoc them, khong duoc sua';

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
BEFORE DELETE ON audit_logs
FOR EACH ROW
SIGNAL SQLSTATE '45000'
  SET MESSAGE_TEXT = 'audit_logs chi duoc them, khong duoc xoa';
SET @giasu2t_fk_exists = (
  SELECT COUNT(*) FROM information_schema.table_constraints
  WHERE constraint_schema = DATABASE()
    AND table_name = 'classes'
    AND constraint_name = 'fk_classes_match_suggestion_tutor'
    AND constraint_type = 'FOREIGN KEY'
);
SET @giasu2t_fk_sql = IF(@giasu2t_fk_exists = 0,
  'ALTER TABLE classes ADD CONSTRAINT fk_classes_match_suggestion_tutor FOREIGN KEY (match_suggestion_id, tutor_id) REFERENCES match_suggestions(id, tutor_id)',
  'SELECT ''Khóa ngoại đã tồn tại'' AS import_note'
);
PREPARE giasu2t_fk_stmt FROM @giasu2t_fk_sql;
EXECUTE giasu2t_fk_stmt;
DEALLOCATE PREPARE giasu2t_fk_stmt;
SELECT COUNT(*) AS table_count FROM information_schema.tables
WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE';
SELECT COUNT(*) AS trigger_count FROM information_schema.triggers
WHERE trigger_schema = DATABASE();

SELECT COUNT(*) AS match_foreign_key_count
FROM information_schema.table_constraints
WHERE constraint_schema = DATABASE()
  AND table_name = 'classes'
  AND constraint_name = 'fk_classes_match_suggestion_tutor'
  AND constraint_type = 'FOREIGN KEY';
