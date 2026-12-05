import csv
import io
import json
import os
from datetime import date, datetime
from functools import wraps

from flask import Flask, jsonify, render_template, request, session, Response
from flask_cors import CORS
from werkzeug.security import check_password_hash, generate_password_hash

from backend.db import get_connection, log_audit, row_to_dict, rows_to_dicts
from backend.seed import seed_database
from backend.ai_engine import (
    analyze_student_interventions,
    answer_school_query,
    build_bilingual_parent_draft,
    check_resource_conflict,
    detect_timetable_conflicts,
    generate_substitution_suggestions,
    get_day_name,
)

app = Flask(__name__, template_folder="templates", static_folder="static")
app.secret_key = os.environ.get("EDUASSIST_SECRET_KEY", "eduassist-ai-hackathon-dev-secret-2026")
CORS(app, supports_credentials=True)

# Ensure DB exists and is seeded on startup
seed_database(force=False)


def current_user():
    uid = session.get("user_id")
    if not uid:
        return None
    conn = get_connection()
    try:
        user = row_to_dict(
            conn.execute(
                "SELECT id, username, role, full_name, email, phone, linked_teacher_id, linked_student_id FROM users WHERE id = ?",
                (uid,),
            ).fetchone()
        )
        return user
    finally:
        conn.close()


def login_required(roles=None):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = current_user()
            if not user:
                return jsonify({"error": "Authentication required"}), 401
            if roles and user["role"] not in roles:
                return jsonify({"error": "Forbidden: insufficient role permissions"}), 403
            return fn(user, *args, **kwargs)

        return wrapper

    return decorator


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/health")
def health():
    return jsonify({"status": "ok", "app": "EduAssist AI", "date": date.today().isoformat()})


# -------------------- AUTHENTICATION --------------------

@app.route("/api/auth/login", methods=["POST"])
def api_login():
    data = request.get_json(silent=True) or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""

    conn = get_connection()
    try:
        user = row_to_dict(
            conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        )
        if not user or not check_password_hash(user["password_hash"], password):
            return jsonify({"error": "Invalid username or password"}), 401

        session["user_id"] = user["id"]
        safe_user = {k: v for k, v in user.items() if k != "password_hash"}
        return jsonify({"user": safe_user})
    finally:
        conn.close()


@app.route("/api/auth/register", methods=["POST"])
def api_register():
    data = request.get_json(silent=True) or {}
    full_name = (data.get("full_name") or "").strip()
    username = (data.get("username") or "").strip().lower()
    password = data.get("password") or ""
    role = (data.get("role") or "teacher").strip().lower()
    email = (data.get("email") or "").strip() or None
    phone = (data.get("phone") or "").strip() or None

    if not full_name or len(username) < 3 or " " in username:
        return jsonify({"error": "Provide a full name and a username (min 3 characters, no spaces)."}), 400
    if not phone or sum(c.isdigit() for c in phone) < 10:
        return jsonify({"error": "Please enter a valid phone number (at least 10 digits)."}), 400
    if len(password) < 6:
        return jsonify({"error": "Password must be at least 6 characters."}), 400
    if role not in ("admin", "teacher", "parent"):
        return jsonify({"error": "Role must be admin, teacher, or parent."}), 400

    conn = get_connection()
    try:
        existing = conn.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
        if existing:
            return jsonify({"error": "Username is already taken. Please choose another."}), 409

        linked_teacher_id = None
        linked_student_id = None

        if role == "teacher":
            emp_code = f"TCH-{abs(hash(username)) % 9000 + 1000}"
            cur_t = conn.execute(
                """
                INSERT INTO teachers (employee_code, name, email, phone, primary_subject, class_assigned)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (emp_code, full_name, email, phone, "General Studies", "Grade 8A"),
            )
            linked_teacher_id = cur_t.lastrowid
        elif role == "parent":
            first_student = conn.execute("SELECT id FROM students ORDER BY id ASC LIMIT 1").fetchone()
            if first_student:
                linked_student_id = first_student["id"]

        cur_u = conn.execute(
            """
            INSERT INTO users (username, password_hash, role, full_name, email, phone, linked_teacher_id, linked_student_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                username,
                generate_password_hash(password),
                role,
                full_name,
                email,
                phone,
                linked_teacher_id,
                linked_student_id,
            ),
        )
        new_uid = cur_u.lastrowid
        log_audit(conn, full_name, role, "CREATE_PROFILE", "user", new_uid, f"New {role} profile created ({username})")
        conn.commit()

        user = row_to_dict(
            conn.execute(
                "SELECT id, username, role, full_name, email, phone, linked_teacher_id, linked_student_id FROM users WHERE id = ?",
                (new_uid,),
            ).fetchone()
        )
        session["user_id"] = new_uid
        return jsonify({"user": user}), 201
    finally:
        conn.close()


@app.route("/api/auth/logout", methods=["POST"])
def api_logout():
    session.clear()
    return jsonify({"message": "Logged out"})


@app.route("/api/auth/me", methods=["GET"])
def api_me():
    user = current_user()
    if not user:
        return jsonify({"error": "Not authenticated"}), 401
    return jsonify({"user": user})


# -------------------- DASHBOARD --------------------

@app.route("/api/dashboard", methods=["GET"])
@login_required()
def api_dashboard(user):
    conn = get_connection()
    try:
        today_str = date.today().isoformat()

        if user["role"] == "parent":
            sid = user["linked_student_id"]
            stu = row_to_dict(conn.execute("SELECT * FROM students WHERE id = ?", (sid,)).fetchone())
            att = rows_to_dicts(
                conn.execute(
                    "SELECT date, status FROM attendance WHERE student_id = ? ORDER BY date DESC LIMIT 10",
                    (sid,),
                ).fetchall()
            )
            marks = rows_to_dicts(
                conn.execute(
                    "SELECT subject, exam_name, score, max_score, exam_date FROM marks WHERE student_id = ? ORDER BY exam_order ASC",
                    (sid,),
                ).fetchall()
            )
            homework = rows_to_dicts(
                conn.execute("SELECT * FROM homework WHERE student_id = ? ORDER BY due_date DESC", (sid,)).fetchall()
            )
            messages = rows_to_dicts(
                conn.execute(
                    "SELECT * FROM parent_messages WHERE student_id = ? AND status = 'Approved & Sent' ORDER BY id DESC",
                    (sid,),
                ).fetchall()
            )
            interventions = rows_to_dicts(
                conn.execute(
                    "SELECT * FROM interventions WHERE student_id = ? AND status IN ('Approved', 'Resolved') ORDER BY id DESC",
                    (sid,),
                ).fetchall()
            )
            present_cnt = sum(1 for a in att if a["status"] == "Present")
            att_rate = round((present_cnt / len(att)) * 100, 1) if att else 100.0
            return jsonify(
                {
                    "role": "parent",
                    "student": stu,
                    "kpis": {
                        "attendance_rate": att_rate,
                        "present_days": present_cnt,
                        "total_days": len(att),
                        "approved_messages": len(messages),
                        "active_support_plans": len(interventions),
                    },
                    "attendance": att,
                    "marks": marks,
                    "homework": homework,
                    "messages": messages,
                    "interventions": interventions,
                }
            )

        total_students = conn.execute("SELECT COUNT(*) as c FROM students").fetchone()["c"]
        total_teachers = conn.execute("SELECT COUNT(*) as c FROM teachers").fetchone()["c"]
        teachers_on_leave = conn.execute("SELECT COUNT(*) as c FROM teachers WHERE is_on_leave = 1").fetchone()["c"]

        today_att = rows_to_dicts(
            conn.execute("SELECT status FROM attendance WHERE date = ?", (today_str,)).fetchall()
        )
        present_today = sum(1 for a in today_att if a["status"] == "Present")
        absent_today = sum(1 for a in today_att if a["status"] == "Absent")
        late_today = sum(1 for a in today_att if a["status"] == "Late")
        today_rate = round((present_today / len(today_att)) * 100, 1) if today_att else 0.0

        pending_interventions = conn.execute(
            "SELECT COUNT(*) as c FROM interventions WHERE status = 'Pending Approval'"
        ).fetchone()["c"]
        pending_substitutions = conn.execute(
            "SELECT COUNT(*) as c FROM substitutions WHERE status = 'Pending'"
        ).fetchone()["c"]
        pending_messages = conn.execute(
            "SELECT COUNT(*) as c FROM parent_messages WHERE status = 'Pending Approval'"
        ).fetchone()["c"]
        pending_resources = conn.execute(
            "SELECT COUNT(*) as c FROM resource_bookings WHERE status = 'Pending Approval'"
        ).fetchone()["c"]

        # Last 7 days attendance trend
        trend_rows = rows_to_dicts(
            conn.execute(
                """
                SELECT date,
                       SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) as present_count,
                       SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) as absent_count,
                       COUNT(*) as total_count
                FROM attendance
                GROUP BY date
                ORDER BY date DESC
                LIMIT 7
                """
            ).fetchall()
        )
        trend_rows.reverse()

        support_breakdown = rows_to_dicts(
            conn.execute(
                "SELECT support_status, COUNT(*) as count FROM students GROUP BY support_status"
            ).fetchall()
        )

        recent_alerts = rows_to_dicts(
            conn.execute(
                """
                SELECT i.*, s.name as student_name, s.class_name
                FROM interventions i
                JOIN students s ON s.id = i.student_id
                ORDER BY i.id DESC LIMIT 5
                """
            ).fetchall()
        )
        for item in recent_alerts:
            try:
                item["recommended_plan"] = json.loads(item["recommended_plan"])
            except Exception:
                item["recommended_plan"] = [item["recommended_plan"]]

        recent_logs = rows_to_dicts(
            conn.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 6").fetchall()
        )
        conflicts = detect_timetable_conflicts(conn)

        return jsonify(
            {
                "role": user["role"],
                "today": today_str,
                "kpis": {
                    "total_students": total_students,
                    "total_teachers": total_teachers,
                    "teachers_on_leave": teachers_on_leave,
                    "today_attendance_rate": today_rate,
                    "present_today": present_today,
                    "absent_today": absent_today,
                    "late_today": late_today,
                    "pending_interventions": pending_interventions,
                    "pending_substitutions": pending_substitutions,
                    "pending_messages": pending_messages,
                    "pending_resources": pending_resources,
                    "total_pending_approvals": (
                        pending_interventions + pending_substitutions + pending_messages + pending_resources
                    ),
                    "timetable_conflicts": len(conflicts),
                },
                "attendance_trend": trend_rows,
                "support_breakdown": support_breakdown,
                "recent_alerts": recent_alerts,
                "recent_logs": recent_logs,
            }
        )
    finally:
        conn.close()


# -------------------- STUDENTS --------------------

@app.route("/api/students", methods=["GET", "POST"])
@login_required()
def api_students(user):
    conn = get_connection()
    try:
        if request.method == "GET":
            if user["role"] == "parent":
                students = rows_to_dicts(
                    conn.execute("SELECT * FROM students WHERE id = ?", (user["linked_student_id"],)).fetchall()
                )
            else:
                class_filter = request.args.get("class_name")
                if class_filter and class_filter != "All":
                    students = rows_to_dicts(
                        conn.execute(
                            "SELECT * FROM students WHERE class_name = ? ORDER BY roll_no",
                            (class_filter,),
                        ).fetchall()
                    )
                else:
                    students = rows_to_dicts(
                        conn.execute("SELECT * FROM students ORDER BY class_name, roll_no").fetchall()
                    )

            for s in students:
                att_stats = conn.execute(
                    """
                    SELECT COUNT(*) as total,
                           SUM(CASE WHEN status='Present' THEN 1 ELSE 0 END) as present,
                           SUM(CASE WHEN status='Absent' THEN 1 ELSE 0 END) as absent
                    FROM attendance WHERE student_id = ?
                    """,
                    (s["id"],),
                ).fetchone()
                total = att_stats["total"] or 0
                present = att_stats["present"] or 0
                s["attendance_pct"] = round((present / total) * 100, 1) if total else 100.0
                s["absent_count"] = att_stats["absent"] or 0

                avg_row = conn.execute(
                    "SELECT AVG(score) as avg_score FROM marks WHERE student_id = ?", (s["id"],)
                ).fetchone()
                s["avg_marks"] = round(avg_row["avg_score"], 1) if avg_row and avg_row["avg_score"] is not None else None

            return jsonify({"students": students})

        if user["role"] not in ("admin", "teacher"):
            return jsonify({"error": "Only Admin or Teacher can add students"}), 403

        data = request.get_json(silent=True) or {}
        required = ["roll_no", "name", "class_name", "parent_name"]
        if any(not (data.get(k) or "").strip() for k in required):
            return jsonify({"error": "roll_no, name, class_name, and parent_name are required"}), 400

        cur = conn.execute(
            """
            INSERT INTO students (roll_no, name, class_name, section, parent_name, parent_phone, parent_email)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["roll_no"].strip(),
                data["name"].strip(),
                data["class_name"].strip(),
                (data.get("section") or "A").strip(),
                data["parent_name"].strip(),
                (data.get("parent_phone") or "").strip(),
                (data.get("parent_email") or "").strip(),
            ),
        )
        log_audit(conn, user["full_name"], user["role"], "CREATE_STUDENT", "student", cur.lastrowid, f"Added {data['name']}")
        conn.commit()
        return jsonify({"id": cur.lastrowid, "message": "Student added"}), 201
    finally:
        conn.close()


@app.route("/api/students/<int:student_id>", methods=["GET"])
@login_required()
def api_student_detail(user, student_id):
    if user["role"] == "parent" and user["linked_student_id"] != student_id:
        return jsonify({"error": "Privacy protection: Parents can only view their own child's record"}), 403

    conn = get_connection()
    try:
        stu = row_to_dict(conn.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchone())
        if not stu:
            return jsonify({"error": "Student not found"}), 404

        attendance = rows_to_dicts(
            conn.execute(
                "SELECT * FROM attendance WHERE student_id = ? ORDER BY date DESC LIMIT 15",
                (student_id,),
            ).fetchall()
        )
        marks = rows_to_dicts(
            conn.execute(
                "SELECT * FROM marks WHERE student_id = ? ORDER BY subject, exam_order ASC",
                (student_id,),
            ).fetchall()
        )
        homework = rows_to_dicts(
            conn.execute(
                "SELECT * FROM homework WHERE student_id = ? ORDER BY due_date DESC",
                (student_id,),
            ).fetchall()
        )
        interventions = rows_to_dicts(
            conn.execute(
                "SELECT * FROM interventions WHERE student_id = ? ORDER BY id DESC",
                (student_id,),
            ).fetchall()
        )
        if user["role"] == "parent":
            interventions = [i for i in interventions if i["status"] in ("Approved", "Resolved")]
        for i in interventions:
            try:
                i["recommended_plan"] = json.loads(i["recommended_plan"])
            except Exception:
                i["recommended_plan"] = [i["recommended_plan"]]

        return jsonify(
            {
                "student": stu,
                "attendance": attendance,
                "marks": marks,
                "homework": homework,
                "interventions": interventions,
            }
        )
    finally:
        conn.close()


# -------------------- TEACHERS & LEAVE --------------------

@app.route("/api/teachers", methods=["GET", "POST"])
@login_required(roles=["admin", "teacher"])
def api_teachers(user):
    conn = get_connection()
    try:
        if request.method == "GET":
            today_day = get_day_name(date.today().isoformat())
            teachers = rows_to_dicts(conn.execute("SELECT * FROM teachers ORDER BY id").fetchall())
            for t in teachers:
                cnt = conn.execute(
                    "SELECT COUNT(*) as c FROM timetable WHERE teacher_id = ? AND day_of_week = ?",
                    (t["id"], today_day),
                ).fetchone()["c"]
                t["today_periods"] = cnt
            return jsonify({"teachers": teachers, "today_day": today_day})

        if user["role"] != "admin":
            return jsonify({"error": "Only Admin can add teachers"}), 403

        data = request.get_json(silent=True) or {}
        if not data.get("name") or not data.get("primary_subject") or not data.get("employee_code"):
            return jsonify({"error": "employee_code, name, and primary_subject required"}), 400

        cur = conn.execute(
            """
            INSERT INTO teachers (employee_code, name, email, phone, primary_subject, secondary_subject, class_assigned, max_periods_per_day)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["employee_code"].strip(),
                data["name"].strip(),
                data.get("email", ""),
                data.get("phone", ""),
                data["primary_subject"].strip(),
                data.get("secondary_subject", ""),
                data.get("class_assigned", ""),
                int(data.get("max_periods_per_day", 6)),
            ),
        )
        log_audit(conn, user["full_name"], user["role"], "CREATE_TEACHER", "teacher", cur.lastrowid, f"Added {data['name']}")
        conn.commit()
        return jsonify({"id": cur.lastrowid, "message": "Teacher added"}), 201
    finally:
        conn.close()


@app.route("/api/teachers/<int:teacher_id>/leave", methods=["POST"])
@login_required(roles=["admin", "teacher"])
def api_teacher_leave(user, teacher_id):
    data = request.get_json(silent=True) or {}
    is_on_leave = 1 if data.get("is_on_leave", True) else 0
    leave_date = data.get("leave_date") or date.today().isoformat()
    leave_reason = data.get("leave_reason") or "Personal / Medical Leave"

    conn = get_connection()
    try:
        teacher = row_to_dict(conn.execute("SELECT * FROM teachers WHERE id = ?", (teacher_id,)).fetchone())
        if not teacher:
            return jsonify({"error": "Teacher not found"}), 404

        conn.execute(
            """
            UPDATE teachers
            SET is_on_leave = ?, leave_date = ?, leave_reason = ?
            WHERE id = ?
            """,
            (is_on_leave, leave_date if is_on_leave else None, leave_reason if is_on_leave else None, teacher_id),
        )
        created_subs = []
        if is_on_leave:
            conn.commit()
            created_subs = generate_substitution_suggestions(conn, teacher_id, leave_date)
            log_audit(
                conn,
                user["full_name"],
                user["role"],
                "MARK_TEACHER_LEAVE",
                "teacher",
                teacher_id,
                f"{teacher['name']} marked on leave ({leave_date}). Generated {len(created_subs)} AI substitute suggestions.",
            )
        else:
            log_audit(
                conn,
                user["full_name"],
                user["role"],
                "CLEAR_TEACHER_LEAVE",
                "teacher",
                teacher_id,
                f"{teacher['name']} marked available.",
            )
        conn.commit()
        return jsonify(
            {
                "message": "Leave status updated",
                "is_on_leave": bool(is_on_leave),
                "generated_substitutions": len(created_subs),
            }
        )
    finally:
        conn.close()


# -------------------- ATTENDANCE --------------------

@app.route("/api/attendance", methods=["GET", "POST"])
@login_required()
def api_attendance(user):
    conn = get_connection()
    try:
        if request.method == "GET":
            target_date = request.args.get("date") or date.today().isoformat()
            class_name = request.args.get("class_name") or "8th Standard"

            if user["role"] == "parent":
                records = rows_to_dicts(
                    conn.execute(
                        """
                        SELECT a.*, s.name as student_name, s.roll_no, s.class_name
                        FROM attendance a
                        JOIN students s ON s.id = a.student_id
                        WHERE a.student_id = ?
                        ORDER BY a.date DESC LIMIT 20
                        """,
                        (user["linked_student_id"],),
                    ).fetchall()
                )
                return jsonify({"records": records, "date": target_date})

            students = rows_to_dicts(
                conn.execute(
                    """
                    SELECT s.id as student_id, s.roll_no, s.name, s.class_name, s.support_status,
                           COALESCE(a.status, 'Present') as status,
                           COALESCE(a.notes, '') as notes
                    FROM students s
                    LEFT JOIN attendance a ON a.student_id = s.id AND a.date = ?
                    WHERE (? = 'All' OR s.class_name = ?)
                    ORDER BY s.class_name, s.roll_no
                    """,
                    (target_date, class_name, class_name),
                ).fetchall()
            )
            return jsonify({"date": target_date, "class_name": class_name, "records": students})

        if user["role"] not in ("admin", "teacher"):
            return jsonify({"error": "Only Admin or Teacher can mark attendance"}), 403

        data = request.get_json(silent=True) or {}
        target_date = data.get("date") or date.today().isoformat()
        entries = data.get("entries") or []
        if not entries:
            return jsonify({"error": "No attendance entries provided"}), 400

        for entry in entries:
            sid = entry.get("student_id")
            status = entry.get("status", "Present")
            notes = entry.get("notes", "")
            conn.execute(
                """
                INSERT INTO attendance (student_id, date, status, marked_by, notes)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(student_id, date) DO UPDATE SET
                    status = excluded.status,
                    marked_by = excluded.marked_by,
                    notes = excluded.notes
                """,
                (sid, target_date, status, user["full_name"], notes),
            )

        log_audit(
            conn,
            user["full_name"],
            user["role"],
            "MARK_ATTENDANCE",
            "attendance",
            None,
            f"Recorded attendance for {len(entries)} students on {target_date}",
        )
        conn.commit()

        # Run AI intervention analysis right after attendance update!
        new_alerts = analyze_student_interventions(conn)
        return jsonify(
            {
                "message": f"Attendance saved for {target_date}",
                "new_ai_alerts": len(new_alerts),
            }
        )
    finally:
        conn.close()


# -------------------- MARKS & HOMEWORK --------------------

@app.route("/api/marks", methods=["GET", "POST"])
@login_required()
def api_marks(user):
    conn = get_connection()
    try:
        if request.method == "GET":
            if user["role"] == "parent":
                rows = rows_to_dicts(
                    conn.execute(
                        """
                        SELECT m.*, s.name as student_name, s.class_name
                        FROM marks m JOIN students s ON s.id = m.student_id
                        WHERE m.student_id = ?
                        ORDER BY m.subject, m.exam_order
                        """,
                        (user["linked_student_id"],),
                    ).fetchall()
                )
            else:
                rows = rows_to_dicts(
                    conn.execute(
                        """
                        SELECT m.*, s.name as student_name, s.class_name
                        FROM marks m JOIN students s ON s.id = m.student_id
                        ORDER BY s.class_name, s.name, m.subject, m.exam_order
                        """
                    ).fetchall()
                )
            return jsonify({"marks": rows})

        if user["role"] not in ("admin", "teacher"):
            return jsonify({"error": "Only Admin or Teacher can record marks"}), 403

        data = request.get_json(silent=True) or {}
        sid = int(data["student_id"])
        subject = data["subject"].strip()
        exam_name = data["exam_name"].strip()
        score = float(data["score"])
        max_score = float(data.get("max_score", 100))
        existing_cnt = conn.execute(
            "SELECT COUNT(*) as c FROM marks WHERE student_id = ? AND subject = ?",
            (sid, subject),
        ).fetchone()["c"]

        conn.execute(
            """
            INSERT INTO marks (student_id, subject, exam_name, exam_order, score, max_score, exam_date, recorded_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (sid, subject, exam_name, existing_cnt + 1, score, max_score, date.today().isoformat(), user["full_name"]),
        )
        log_audit(conn, user["full_name"], user["role"], "RECORD_MARKS", "student", sid, f"{subject} {exam_name}: {score}/{max_score}")
        conn.commit()
        new_alerts = analyze_student_interventions(conn, student_id=sid)
        return jsonify({"message": "Marks recorded", "new_ai_alerts": len(new_alerts)}), 201
    finally:
        conn.close()


@app.route("/api/homework", methods=["POST"])
@login_required(roles=["admin", "teacher"])
def api_homework(user):
    data = request.get_json(silent=True) or {}
    sid = int(data["student_id"])
    subject = data["subject"].strip()
    title = data["title"].strip()
    status = data.get("status", "Missing")
    due_date = data.get("due_date") or date.today().isoformat()

    conn = get_connection()
    try:
        conn.execute(
            "INSERT INTO homework (student_id, subject, title, due_date, status) VALUES (?, ?, ?, ?, ?)",
            (sid, subject, title, due_date, status),
        )
        log_audit(conn, user["full_name"], user["role"], "RECORD_HOMEWORK", "student", sid, f"{subject} - {title}: {status}")
        conn.commit()
        new_alerts = analyze_student_interventions(conn, student_id=sid)
        return jsonify({"message": "Homework logged", "new_ai_alerts": len(new_alerts)}), 201
    finally:
        conn.close()


# -------------------- TIMETABLE & SUBSTITUTIONS --------------------

@app.route("/api/timetable", methods=["GET", "POST"])
@login_required()
def api_timetable(user):
    conn = get_connection()
    try:
        if request.method == "GET":
            class_name = request.args.get("class_name")
            day = request.args.get("day") or get_day_name(date.today().isoformat())
            teacher_id = request.args.get("teacher_id")

            if user["role"] == "parent":
                stu = row_to_dict(conn.execute("SELECT class_name FROM students WHERE id = ?", (user["linked_student_id"],)).fetchone())
                class_name = stu["class_name"] if stu else "8th Standard"

            query = """
                SELECT tt.*, t.name as teacher_name, t.is_on_leave as teacher_on_leave,
                       sub_t.name as substitute_teacher_name
                FROM timetable tt
                JOIN teachers t ON t.id = tt.teacher_id
                LEFT JOIN teachers sub_t ON sub_t.id = tt.substitute_teacher_id
                WHERE 1=1
            """
            params = []
            if class_name and class_name != "All":
                query += " AND tt.class_name = ?"
                params.append(class_name)
            if day and day != "All":
                query += " AND tt.day_of_week = ?"
                params.append(day)
            if teacher_id and teacher_id != "All":
                query += " AND tt.teacher_id = ?"
                params.append(int(teacher_id))

            query += " ORDER BY tt.class_name, tt.day_of_week, tt.period_number"
            slots = rows_to_dicts(conn.execute(query, params).fetchall())
            conflicts = detect_timetable_conflicts(conn) if user["role"] != "parent" else []
            return jsonify({"slots": slots, "conflicts": conflicts, "active_day": day})

        if user["role"] != "admin":
            return jsonify({"error": "Only Admin can modify timetable"}), 403

        data = request.get_json(silent=True) or {}
        periods_map = {
            1: "09:00 - 09:45",
            2: "09:50 - 10:35",
            3: "10:50 - 11:35",
            4: "11:40 - 12:25",
            5: "13:15 - 14:00",
            6: "14:05 - 14:50",
        }
        p_num = int(data["period_number"])
        t_slot = data.get("time_slot") or periods_map.get(p_num, "09:00 - 09:45")
        cur = conn.execute(
            """
            INSERT INTO timetable (class_name, day_of_week, period_number, time_slot, subject, teacher_id, room_name)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["class_name"],
                data["day_of_week"],
                p_num,
                t_slot,
                data["subject"],
                int(data["teacher_id"]),
                data["room_name"],
            ),
        )
        log_audit(conn, user["full_name"], user["role"], "ADD_TIMETABLE_SLOT", "timetable", cur.lastrowid, f"{data['class_name']} {data['day_of_week']} P{p_num}")
        conn.commit()
        conflicts = detect_timetable_conflicts(conn)
        return jsonify({"id": cur.lastrowid, "conflicts": conflicts}), 201
    finally:
        conn.close()


@app.route("/api/substitutions", methods=["GET"])
@login_required(roles=["admin", "teacher"])
def api_substitutions(user):
    conn = get_connection()
    try:
        subs = rows_to_dicts(
            conn.execute(
                """
                SELECT s.*,
                       t1.name as absent_teacher_name, t1.primary_subject as absent_teacher_subject,
                       t2.name as suggested_teacher_name, t2.primary_subject as suggested_teacher_subject
                FROM substitutions s
                JOIN teachers t1 ON t1.id = s.absent_teacher_id
                LEFT JOIN teachers t2 ON t2.id = s.suggested_teacher_id
                ORDER BY CASE s.status WHEN 'Pending' THEN 1 WHEN 'Approved' THEN 2 ELSE 3 END, s.id DESC
                """
            ).fetchall()
        )
        available_teachers = rows_to_dicts(
            conn.execute("SELECT id, name, primary_subject, secondary_subject FROM teachers WHERE is_on_leave = 0").fetchall()
        )
        return jsonify({"substitutions": subs, "available_teachers": available_teachers})
    finally:
        conn.close()


@app.route("/api/substitutions/<int:sub_id>/decision", methods=["POST"])
@login_required(roles=["admin"])
def api_substitution_decision(user, sub_id):
    data = request.get_json(silent=True) or {}
    decision = data.get("decision")  # Approved or Rejected
    override_teacher_id = data.get("substitute_teacher_id")

    if decision not in ("Approved", "Rejected"):
        return jsonify({"error": "decision must be 'Approved' or 'Rejected'"}), 400

    conn = get_connection()
    try:
        sub = row_to_dict(conn.execute("SELECT * FROM substitutions WHERE id = ?", (sub_id,)).fetchone())
        if not sub:
            return jsonify({"error": "Substitution request not found"}), 404

        chosen_teacher_id = int(override_teacher_id) if override_teacher_id else sub["suggested_teacher_id"]
        now_str = datetime.now().isoformat(timespec="seconds")

        conn.execute(
            """
            UPDATE substitutions
            SET status = ?, suggested_teacher_id = ?, approved_by = ?, updated_at = ?
            WHERE id = ?
            """,
            (decision, chosen_teacher_id, user["full_name"], now_str, sub_id),
        )

        if decision == "Approved" and chosen_teacher_id:
            conn.execute(
                """
                UPDATE timetable
                SET substitute_teacher_id = ?, substitution_date = ?
                WHERE class_name = ? AND day_of_week = ? AND period_number = ? AND teacher_id = ?
                """,
                (
                    chosen_teacher_id,
                    sub["date"],
                    sub["class_name"],
                    sub["day_of_week"],
                    sub["period_number"],
                    sub["absent_teacher_id"],
                ),
            )

        log_audit(
            conn,
            user["full_name"],
            user["role"],
            f"SUBSTITUTION_{decision.upper()}",
            "substitution",
            sub_id,
            f"{sub['class_name']} Period {sub['period_number']} ({sub['subject']}) -> {decision}",
        )
        conn.commit()
        return jsonify({"message": f"Substitution {decision.lower()} successfully"})
    finally:
        conn.close()


# -------------------- AI INTERVENTIONS (HITL) --------------------

@app.route("/api/interventions", methods=["GET"])
@login_required()
def api_interventions(user):
    conn = get_connection()
    try:
        if user["role"] == "parent":
            rows = rows_to_dicts(
                conn.execute(
                    """
                    SELECT i.*, s.name as student_name, s.class_name, s.roll_no
                    FROM interventions i
                    JOIN students s ON s.id = i.student_id
                    WHERE i.student_id = ? AND i.status IN ('Approved', 'Resolved')
                    ORDER BY i.id DESC
                    """,
                    (user["linked_student_id"],),
                ).fetchall()
            )
        else:
            rows = rows_to_dicts(
                conn.execute(
                    """
                    SELECT i.*, s.name as student_name, s.class_name, s.roll_no, s.parent_name
                    FROM interventions i
                    JOIN students s ON s.id = i.student_id
                    ORDER BY CASE i.status WHEN 'Pending Approval' THEN 1 WHEN 'Approved' THEN 2 ELSE 3 END, i.id DESC
                    """
                ).fetchall()
            )
        for r in rows:
            try:
                r["recommended_plan"] = json.loads(r["recommended_plan"])
            except Exception:
                r["recommended_plan"] = [r["recommended_plan"]]
        return jsonify({"interventions": rows})
    finally:
        conn.close()


@app.route("/api/interventions/scan", methods=["POST"])
@login_required(roles=["admin", "teacher"])
def api_interventions_scan(user):
    conn = get_connection()
    try:
        created = analyze_student_interventions(conn)
        log_audit(conn, user["full_name"], user["role"], "AI_SCAN", "interventions", None, f"Manual AI scan created {len(created)} new alerts")
        conn.commit()
        return jsonify({"created_count": len(created), "message": f"AI scan complete: {len(created)} new alert(s) queued for human review."})
    finally:
        conn.close()


@app.route("/api/interventions/<int:int_id>/decision", methods=["POST"])
@login_required(roles=["admin", "teacher"])
def api_intervention_decision(user, int_id):
    data = request.get_json(silent=True) or {}
    decision = data.get("decision")  # Approved, Rejected, Resolved
    teacher_notes = data.get("teacher_notes", "")
    if decision not in ("Approved", "Rejected", "Resolved"):
        return jsonify({"error": "Invalid decision"}), 400

    conn = get_connection()
    try:
        item = row_to_dict(conn.execute("SELECT * FROM interventions WHERE id = ?", (int_id,)).fetchone())
        if not item:
            return jsonify({"error": "Intervention not found"}), 404

        conn.execute(
            """
            UPDATE interventions
            SET status = ?, approved_by = ?, teacher_notes = ?
            WHERE id = ?
            """,
            (decision, user["full_name"], teacher_notes, int_id),
        )

        if decision in ("Rejected", "Resolved"):
            other_open = conn.execute(
                """
                SELECT COUNT(*) as c FROM interventions
                WHERE student_id = ? AND id != ? AND status IN ('Pending Approval', 'Approved')
                """,
                (item["student_id"], int_id),
            ).fetchone()["c"]
            if other_open == 0:
                conn.execute("UPDATE students SET support_status = 'On Track' WHERE id = ?", (item["student_id"],))

        log_audit(
            conn,
            user["full_name"],
            user["role"],
            f"INTERVENTION_{decision.upper()}",
            "intervention",
            int_id,
            f"{item['title']} marked {decision}",
        )
        conn.commit()
        return jsonify({"message": f"Intervention marked {decision}"})
    finally:
        conn.close()


# -------------------- PARENT COMMUNICATION --------------------

@app.route("/api/messages", methods=["GET", "POST"])
@login_required()
def api_messages(user):
    conn = get_connection()
    try:
        if request.method == "GET":
            if user["role"] == "parent":
                msgs = rows_to_dicts(
                    conn.execute(
                        """
                        SELECT pm.*, s.name as student_name, s.class_name
                        FROM parent_messages pm
                        JOIN students s ON s.id = pm.student_id
                        WHERE pm.student_id = ? AND pm.status = 'Approved & Sent'
                        ORDER BY pm.id DESC
                        """,
                        (user["linked_student_id"],),
                    ).fetchall()
                )
            else:
                msgs = rows_to_dicts(
                    conn.execute(
                        """
                        SELECT pm.*, s.name as student_name, s.class_name, s.parent_name, s.parent_phone
                        FROM parent_messages pm
                        JOIN students s ON s.id = pm.student_id
                        ORDER BY CASE pm.status WHEN 'Pending Approval' THEN 1 WHEN 'Approved & Sent' THEN 2 ELSE 3 END, pm.id DESC
                        """
                    ).fetchall()
                )
            return jsonify({"messages": msgs})

        if user["role"] not in ("admin", "teacher"):
            return jsonify({"error": "Only Admin or Teacher can draft messages"}), 403

        data = request.get_json(silent=True) or {}
        sid = int(data["student_id"])
        stu = row_to_dict(conn.execute("SELECT * FROM students WHERE id = ?", (sid,)).fetchone())
        if not stu:
            return jsonify({"error": "Student not found"}), 404

        msg_type = data.get("message_type", "PTM")
        if data.get("use_ai_draft"):
            subj, msg_en, msg_kn = build_bilingual_parent_draft(
                stu,
                msg_type,
                data.get("topic", "recent classroom updates"),
                data.get("topic_kn", "ಇತ್ತೀಚಿನ ತರಗತಿ ಪ್ರಗತಿಯ ಬಗ್ಗೆ"),
            )
        else:
            subj = data.get("subject_line") or f"School Update for {stu['name']}"
            msg_en = data.get("message_en") or ""
            msg_kn = data.get("message_kn") or msg_en

        cur = conn.execute(
            """
            INSERT INTO parent_messages (student_id, message_type, subject_line, message_en, message_kn, status, drafted_by)
            VALUES (?, ?, ?, ?, ?, 'Pending Approval', ?)
            """,
            (sid, msg_type, subj, msg_en, msg_kn, user["full_name"]),
        )
        log_audit(conn, user["full_name"], user["role"], "DRAFT_PARENT_MESSAGE", "parent_message", cur.lastrowid, f"Drafted for {stu['name']}")
        conn.commit()
        return jsonify({"id": cur.lastrowid, "message": "Draft queued for Human Approval"}), 201
    finally:
        conn.close()


@app.route("/api/messages/<int:msg_id>/decision", methods=["POST"])
@login_required(roles=["admin", "teacher"])
def api_message_decision(user, msg_id):
    data = request.get_json(silent=True) or {}
    decision = data.get("decision")  # Approved & Sent or Rejected
    if decision not in ("Approved & Sent", "Rejected"):
        return jsonify({"error": "decision must be 'Approved & Sent' or 'Rejected'"}), 400

    conn = get_connection()
    try:
        msg = row_to_dict(conn.execute("SELECT * FROM parent_messages WHERE id = ?", (msg_id,)).fetchone())
        if not msg:
            return jsonify({"error": "Message not found"}), 404

        msg_en = data.get("message_en") or msg["message_en"]
        msg_kn = data.get("message_kn") or msg["message_kn"]
        sent_at = datetime.now().isoformat(timespec="seconds") if decision == "Approved & Sent" else None

        conn.execute(
            """
            UPDATE parent_messages
            SET status = ?, message_en = ?, message_kn = ?, approved_by = ?, sent_at = ?
            WHERE id = ?
            """,
            (decision, msg_en, msg_kn, user["full_name"], sent_at, msg_id),
        )
        log_audit(conn, user["full_name"], user["role"], "PARENT_MESSAGE_DECISION", "parent_message", msg_id, f"{msg['subject_line']} -> {decision}")
        conn.commit()
        return jsonify({"message": f"Parent message marked {decision}"})
    finally:
        conn.close()


# -------------------- RESOURCES --------------------

@app.route("/api/resources", methods=["GET"])
@login_required(roles=["admin", "teacher"])
def api_resources(user):
    conn = get_connection()
    try:
        resources = rows_to_dicts(conn.execute("SELECT * FROM resources ORDER BY id").fetchall())
        bookings = rows_to_dicts(
            conn.execute(
                """
                SELECT rb.*, r.name as resource_name, r.resource_type, r.location
                FROM resource_bookings rb
                JOIN resources r ON r.id = rb.resource_id
                ORDER BY CASE rb.status WHEN 'Pending Approval' THEN 1 WHEN 'Approved' THEN 2 ELSE 3 END, rb.booking_date DESC
                """
            ).fetchall()
        )
        return jsonify({"resources": resources, "bookings": bookings})
    finally:
        conn.close()


@app.route("/api/resources/bookings", methods=["POST"])
@login_required(roles=["admin", "teacher"])
def api_create_booking(user):
    data = request.get_json(silent=True) or {}
    resource_id = int(data["resource_id"])
    booking_date = data.get("booking_date") or date.today().isoformat()
    period_number = int(data["period_number"])
    class_name = data.get("class_name", "8th Standard")
    purpose = data.get("purpose", "Classroom Activity")

    conn = get_connection()
    try:
        conflict = check_resource_conflict(conn, resource_id, booking_date, period_number)
        if conflict:
            return jsonify({"error": conflict, "conflict": True}), 409

        cur = conn.execute(
            """
            INSERT INTO resource_bookings (resource_id, requested_by, class_name, purpose, booking_date, period_number, status)
            VALUES (?, ?, ?, ?, ?, ?, 'Pending Approval')
            """,
            (resource_id, user["full_name"], class_name, purpose, booking_date, period_number),
        )
        log_audit(conn, user["full_name"], user["role"], "REQUEST_RESOURCE", "resource_booking", cur.lastrowid, f"{purpose} on {booking_date} P{period_number}")
        conn.commit()
        return jsonify({"id": cur.lastrowid, "message": "Booking request created (Pending Admin Approval)"}), 201
    finally:
        conn.close()


@app.route("/api/resources/bookings/<int:booking_id>/decision", methods=["POST"])
@login_required(roles=["admin"])
def api_booking_decision(user, booking_id):
    data = request.get_json(silent=True) or {}
    decision = data.get("decision")
    if decision not in ("Approved", "Rejected"):
        return jsonify({"error": "decision must be 'Approved' or 'Rejected'"}), 400

    conn = get_connection()
    try:
        bk = row_to_dict(conn.execute("SELECT * FROM resource_bookings WHERE id = ?", (booking_id,)).fetchone())
        if not bk:
            return jsonify({"error": "Booking not found"}), 404

        conn.execute(
            "UPDATE resource_bookings SET status = ?, approved_by = ? WHERE id = ?",
            (decision, user["full_name"], booking_id),
        )
        log_audit(conn, user["full_name"], user["role"], f"RESOURCE_{decision.upper()}", "resource_booking", booking_id, f"Booking #{booking_id} -> {decision}")
        conn.commit()
        return jsonify({"message": f"Resource booking {decision.lower()}"})
    finally:
        conn.close()


# -------------------- REPORTS & AI ASSISTANT --------------------

@app.route("/api/reports", methods=["GET"])
@login_required(roles=["admin", "teacher"])
def api_reports(user):
    conn = get_connection()
    try:
        class_attendance = rows_to_dicts(
            conn.execute(
                """
                SELECT s.class_name,
                       COUNT(a.id) as total_records,
                       SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) as present_count,
                       SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) as absent_count,
                       SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END) as late_count
                FROM students s
                LEFT JOIN attendance a ON a.student_id = s.id
                GROUP BY s.class_name
                ORDER BY s.class_name
                """
            ).fetchall()
        )
        subject_averages = rows_to_dicts(
            conn.execute(
                """
                SELECT subject, ROUND(AVG(score), 1) as avg_score, COUNT(*) as exam_entries
                FROM marks
                GROUP BY subject
                ORDER BY avg_score ASC
                """
            ).fetchall()
        )
        intervention_summary = rows_to_dicts(
            conn.execute(
                """
                SELECT status, COUNT(*) as count
                FROM interventions
                GROUP BY status
                """
            ).fetchall()
        )
        audit_logs = rows_to_dicts(
            conn.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 20").fetchall()
        )
        return jsonify(
            {
                "class_attendance": class_attendance,
                "subject_averages": subject_averages,
                "intervention_summary": intervention_summary,
                "audit_logs": audit_logs,
            }
        )
    finally:
        conn.close()


@app.route("/api/reports/export", methods=["GET"])
@login_required(roles=["admin", "teacher"])
def api_export_csv(user):
    conn = get_connection()
    try:
        rows = rows_to_dicts(
            conn.execute(
                """
                SELECT s.roll_no, s.name, s.class_name, s.support_status,
                       COUNT(a.id) as days_recorded,
                       SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) as present_days,
                       SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) as absent_days,
                       ROUND(AVG(m.score), 1) as avg_score
                FROM students s
                LEFT JOIN attendance a ON a.student_id = s.id
                LEFT JOIN marks m ON m.student_id = s.id
                GROUP BY s.id
                ORDER BY s.class_name, s.roll_no
                """
            ).fetchall()
        )
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["Roll No", "Student Name", "Class", "Support Status", "Days Recorded", "Present Days", "Absent Days", "Avg Marks"])
        for r in rows:
            writer.writerow([
                r["roll_no"], r["name"], r["class_name"], r["support_status"],
                r["days_recorded"], r["present_days"], r["absent_days"], r["avg_score"] or "N/A",
            ])
        return Response(
            output.getvalue(),
            mimetype="text/csv",
            headers={"Content-Disposition": "attachment; filename=eduassist_school_report.csv"},
        )
    finally:
        conn.close()


@app.route("/api/assistant/chat", methods=["POST"])
@login_required()
def api_assistant_chat(user):
    data = request.get_json(silent=True) or {}
    query = data.get("query") or ""
    if not query.strip():
        return jsonify({"error": "Please enter a question for EduAssist AI"}), 400

    conn = get_connection()
    try:
        reply = answer_school_query(
            conn,
            query,
            user_role=user["role"],
            linked_student_id=user["linked_student_id"],
        )
        return jsonify(reply)
    finally:
        conn.close()


@app.route("/api/demo/reset", methods=["POST"])
@login_required(roles=["admin"])
def api_demo_reset(user):
    seed_database(force=True)
    return jsonify({"message": "Demo data reset to initial hackathon scenario state."})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
