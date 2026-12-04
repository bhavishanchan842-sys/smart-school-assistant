-- EduAssist AI - PostgreSQL / Supabase Migration Schema
-- Use this file when deploying to Supabase PostgreSQL in production.

CREATE TABLE IF NOT EXISTS teachers (
    id BIGSERIAL PRIMARY KEY,
    employee_code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    primary_subject TEXT NOT NULL,
    secondary_subject TEXT,
    class_assigned TEXT,
    max_periods_per_day INT DEFAULT 6,
    is_on_leave BOOLEAN DEFAULT FALSE,
    leave_date DATE,
    leave_reason TEXT
);

CREATE TABLE IF NOT EXISTS students (
    id BIGSERIAL PRIMARY KEY,
    roll_no TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    section TEXT DEFAULT 'A',
    parent_name TEXT NOT NULL,
    parent_phone TEXT,
    parent_email TEXT,
    support_status TEXT DEFAULT 'On Track' CHECK (support_status IN ('On Track', 'Attendance Check-In', 'Learning Support Needed'))
);

CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'teacher', 'parent')),
    full_name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    linked_teacher_id BIGINT REFERENCES teachers(id),
    linked_student_id BIGINT REFERENCES students(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendance (
    id BIGSERIAL PRIMARY KEY,
    student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'Late')),
    marked_by TEXT NOT NULL,
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (student_id, date)
);

CREATE TABLE IF NOT EXISTS marks (
    id BIGSERIAL PRIMARY KEY,
    student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    subject TEXT NOT NULL,
    exam_name TEXT NOT NULL,
    exam_order INT NOT NULL,
    score NUMERIC(5,2) NOT NULL,
    max_score NUMERIC(5,2) DEFAULT 100,
    exam_date DATE NOT NULL,
    recorded_by TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS homework (
    id BIGSERIAL PRIMARY KEY,
    student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    subject TEXT NOT NULL,
    title TEXT NOT NULL,
    due_date DATE NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('Submitted', 'Missing', 'Late'))
);

CREATE TABLE IF NOT EXISTS timetable (
    id BIGSERIAL PRIMARY KEY,
    class_name TEXT NOT NULL,
    day_of_week TEXT NOT NULL,
    period_number INT NOT NULL,
    time_slot TEXT NOT NULL,
    subject TEXT NOT NULL,
    teacher_id BIGINT NOT NULL REFERENCES teachers(id),
    room_name TEXT NOT NULL,
    substitute_teacher_id BIGINT REFERENCES teachers(id),
    substitution_date DATE
);

CREATE TABLE IF NOT EXISTS substitutions (
    id BIGSERIAL PRIMARY KEY,
    date DATE NOT NULL,
    day_of_week TEXT NOT NULL,
    period_number INT NOT NULL,
    time_slot TEXT NOT NULL,
    class_name TEXT NOT NULL,
    subject TEXT NOT NULL,
    absent_teacher_id BIGINT NOT NULL REFERENCES teachers(id),
    suggested_teacher_id BIGINT REFERENCES teachers(id),
    ai_reason TEXT NOT NULL,
    workload_summary TEXT,
    status TEXT DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
    approved_by TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS interventions (
    id BIGSERIAL PRIMARY KEY,
    student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    alert_type TEXT NOT NULL CHECK (alert_type IN ('Attendance', 'Academic', 'Homework', 'Combined')),
    severity TEXT NOT NULL CHECK (severity IN ('High', 'Medium', 'Low')),
    title TEXT NOT NULL,
    explanation TEXT NOT NULL,
    recommended_plan JSONB NOT NULL,
    reminder_date DATE,
    status TEXT DEFAULT 'Pending Approval' CHECK (status IN ('Pending Approval', 'Approved', 'Rejected', 'Resolved')),
    approved_by TEXT,
    teacher_notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS parent_messages (
    id BIGSERIAL PRIMARY KEY,
    student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    message_type TEXT NOT NULL CHECK (message_type IN ('Attendance', 'Academic', 'Homework', 'PTM', 'Intervention')),
    subject_line TEXT NOT NULL,
    message_en TEXT NOT NULL,
    message_kn TEXT NOT NULL,
    status TEXT DEFAULT 'Pending Approval' CHECK (status IN ('Pending Approval', 'Approved & Sent', 'Rejected')),
    drafted_by TEXT DEFAULT 'EduAssist AI',
    approved_by TEXT,
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS resources (
    id BIGSERIAL PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    resource_type TEXT NOT NULL CHECK (resource_type IN ('Classroom', 'Lab', 'Projector', 'Library')),
    capacity INT DEFAULT 40,
    location TEXT NOT NULL,
    status TEXT DEFAULT 'Available' CHECK (status IN ('Available', 'Maintenance'))
);

CREATE TABLE IF NOT EXISTS resource_bookings (
    id BIGSERIAL PRIMARY KEY,
    resource_id BIGINT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
    requested_by TEXT NOT NULL,
    class_name TEXT NOT NULL,
    purpose TEXT NOT NULL,
    booking_date DATE NOT NULL,
    period_number INT NOT NULL,
    status TEXT DEFAULT 'Pending Approval' CHECK (status IN ('Pending Approval', 'Approved', 'Rejected')),
    conflict_note TEXT DEFAULT '',
    approved_by TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
