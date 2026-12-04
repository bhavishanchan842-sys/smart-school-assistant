-- EduAssist AI - SQLite Database Schema
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'teacher', 'parent')),
    full_name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    linked_teacher_id INTEGER,
    linked_student_id INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS teachers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    primary_subject TEXT NOT NULL,
    secondary_subject TEXT,
    class_assigned TEXT,
    max_periods_per_day INTEGER DEFAULT 6,
    is_on_leave INTEGER DEFAULT 0,
    leave_date TEXT,
    leave_reason TEXT
);

CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    roll_no TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    section TEXT DEFAULT 'A',
    parent_name TEXT NOT NULL,
    parent_phone TEXT,
    parent_email TEXT,
    support_status TEXT DEFAULT 'On Track' CHECK(support_status IN ('On Track', 'Attendance Check-In', 'Learning Support Needed'))
);

CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('Present', 'Absent', 'Late')),
    marked_by TEXT NOT NULL,
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(student_id, date),
    FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS marks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    subject TEXT NOT NULL,
    exam_name TEXT NOT NULL,
    exam_order INTEGER NOT NULL,
    score REAL NOT NULL,
    max_score REAL DEFAULT 100,
    exam_date TEXT NOT NULL,
    recorded_by TEXT NOT NULL,
    FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS homework (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    subject TEXT NOT NULL,
    title TEXT NOT NULL,
    due_date TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('Submitted', 'Missing', 'Late')),
    FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS timetable (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_name TEXT NOT NULL,
    day_of_week TEXT NOT NULL,
    period_number INTEGER NOT NULL,
    time_slot TEXT NOT NULL,
    subject TEXT NOT NULL,
    teacher_id INTEGER NOT NULL,
    room_name TEXT NOT NULL,
    substitute_teacher_id INTEGER,
    substitution_date TEXT,
    FOREIGN KEY(teacher_id) REFERENCES teachers(id),
    FOREIGN KEY(substitute_teacher_id) REFERENCES teachers(id)
);

CREATE TABLE IF NOT EXISTS substitutions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    day_of_week TEXT NOT NULL,
    period_number INTEGER NOT NULL,
    time_slot TEXT NOT NULL,
    class_name TEXT NOT NULL,
    subject TEXT NOT NULL,
    absent_teacher_id INTEGER NOT NULL,
    suggested_teacher_id INTEGER,
    ai_reason TEXT NOT NULL,
    workload_summary TEXT,
    status TEXT DEFAULT 'Pending' CHECK(status IN ('Pending', 'Approved', 'Rejected')),
    approved_by TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT,
    FOREIGN KEY(absent_teacher_id) REFERENCES teachers(id),
    FOREIGN KEY(suggested_teacher_id) REFERENCES teachers(id)
);

CREATE TABLE IF NOT EXISTS interventions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    alert_type TEXT NOT NULL CHECK(alert_type IN ('Attendance', 'Academic', 'Homework', 'Combined')),
    severity TEXT NOT NULL CHECK(severity IN ('High', 'Medium', 'Low')),
    title TEXT NOT NULL,
    explanation TEXT NOT NULL,
    recommended_plan TEXT NOT NULL,
    reminder_date TEXT,
    status TEXT DEFAULT 'Pending Approval' CHECK(status IN ('Pending Approval', 'Approved', 'Rejected', 'Resolved')),
    approved_by TEXT,
    teacher_notes TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS parent_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    message_type TEXT NOT NULL CHECK(message_type IN ('Attendance', 'Academic', 'Homework', 'PTM', 'Intervention')),
    subject_line TEXT NOT NULL,
    message_en TEXT NOT NULL,
    message_kn TEXT NOT NULL,
    status TEXT DEFAULT 'Pending Approval' CHECK(status IN ('Pending Approval', 'Approved & Sent', 'Rejected')),
    drafted_by TEXT DEFAULT 'EduAssist AI',
    approved_by TEXT,
    sent_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS resources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    resource_type TEXT NOT NULL CHECK(resource_type IN ('Classroom', 'Lab', 'Projector', 'Library')),
    capacity INTEGER DEFAULT 40,
    location TEXT NOT NULL,
    status TEXT DEFAULT 'Available' CHECK(status IN ('Available', 'Maintenance'))
);

CREATE TABLE IF NOT EXISTS resource_bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    resource_id INTEGER NOT NULL,
    requested_by TEXT NOT NULL,
    class_name TEXT NOT NULL,
    purpose TEXT NOT NULL,
    booking_date TEXT NOT NULL,
    period_number INTEGER NOT NULL,
    status TEXT DEFAULT 'Pending Approval' CHECK(status IN ('Pending Approval', 'Approved', 'Rejected')),
    conflict_note TEXT DEFAULT '',
    approved_by TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(resource_id) REFERENCES resources(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id INTEGER,
    details TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
