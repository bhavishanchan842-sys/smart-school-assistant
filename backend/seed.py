from datetime import date, timedelta
from werkzeug.security import generate_password_hash
from backend.db import get_connection, init_db
from backend.ai_engine import (
    analyze_student_interventions,
    generate_substitution_suggestions,
    get_day_name,
)


def seed_database(force=False):
    """Populate database with realistic hackathon demo data if empty (or when forced)."""
    init_db()
    conn = get_connection()
    try:
        existing_students = conn.execute("SELECT COUNT(*) as c FROM students").fetchone()["c"]
        if existing_students > 0 and not force:
            return False

        if force:
            for tbl in [
                "audit_logs",
                "resource_bookings",
                "resources",
                "parent_messages",
                "interventions",
                "substitutions",
                "timetable",
                "homework",
                "marks",
                "attendance",
                "users",
                "students",
                "teachers",
            ]:
                conn.execute(f"DELETE FROM {tbl}")
            conn.commit()

        today = date.today()
        today_str = today.isoformat()
        today_day = get_day_name(today_str)

        # 1. Seed Teachers
        teachers_data = [
            ("T-101", "Mrs. Kavitha Rao", "kavitha@eduassist.edu", "9845011101", "Science", "Mathematics", "9th Standard", 6, 1, today_str, "Medical Leave"),
            ("T-102", "Mr. Rajesh Sharma", "rajesh@eduassist.edu", "9845011102", "Mathematics", "Science", "8th Standard", 6, 0, None, None),
            ("T-103", "Mr. Suresh Gowda", "suresh@eduassist.edu", "9845011103", "Science", "Kannada", "10th Standard", 6, 0, None, None),
            ("T-104", "Ms. Priya Nair", "priya@eduassist.edu", "9845011104", "English", "Social Studies", None, 6, 0, None, None),
            ("T-105", "Mr. Mahesh Kulkarni", "mahesh@eduassist.edu", "9845011105", "Kannada", "Social Studies", None, 6, 0, None, None),
            ("T-106", "Ms. Deepa Shetty", "deepa@eduassist.edu", "9845011106", "Computer Science", "Mathematics", None, 6, 0, None, None),
        ]
        conn.executemany(
            """
            INSERT INTO teachers
            (employee_code, name, email, phone, primary_subject, secondary_subject, class_assigned, max_periods_per_day, is_on_leave, leave_date, leave_reason)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            teachers_data,
        )

        # Map teacher IDs
        t_rows = conn.execute("SELECT id, name FROM teachers").fetchall()
        t_map = {r["name"]: r["id"] for r in t_rows}

        # 2. Seed Students
        students_data = [
            ("8A-01", "Rahul", "8th Standard", "A", "Mr. Ramesh Kumar", "9880012301", "ramesh.parent@mail.com", "On Track"),
            ("8A-02", "Ananya", "8th Standard", "A", "Mrs. Lakshmi Devi", "9880012302", "lakshmi.parent@mail.com", "On Track"),
            ("8A-03", "Meera", "8th Standard", "A", "Mr. Prakash Hegde", "9880012303", "prakash.parent@mail.com", "On Track"),
            ("8A-04", "Karthik", "8th Standard", "A", "Mrs. Sumathi Bhat", "9880012304", "sumathi@mail.com", "On Track"),
            ("8A-05", "Sneha", "8th Standard", "A", "Mr. Girish Acharya", "9880012305", "girish@mail.com", "On Track"),
            ("8A-06", "Vikram", "8th Standard", "A", "Mrs. Nandini Pai", "9880012306", "nandini@mail.com", "On Track"),
            ("9A-01", "Aarav", "9th Standard", "A", "Mr. Vivek Joshi", "9880012307", "vivek@mail.com", "On Track"),
            ("9A-02", "Divya", "9th Standard", "A", "Mrs. Asha Shenoy", "9880012308", "asha@mail.com", "On Track"),
            ("10A-01", "Nikhil", "10th Standard", "A", "Mr. Mohan Desai", "9880012309", "mohan@mail.com", "On Track"),
            ("10A-02", "Pooja", "10th Standard", "A", "Mrs. Rekha Kamath", "9880012310", "rekha@mail.com", "On Track"),
        ]
        conn.executemany(
            """
            INSERT INTO students
            (roll_no, name, class_name, section, parent_name, parent_phone, parent_email, support_status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            students_data,
        )

        s_rows = conn.execute("SELECT id, name FROM students").fetchall()
        s_map = {r["name"]: r["id"] for r in s_rows}

        # 3. Seed Users (Admin, Teacher, Parents)
        users_data = [
            ("admin", generate_password_hash("admin123"), "admin", "Dr. Suma Deshpande (Principal)", "principal@eduassist.edu", "9845000001", None, None),
            ("teacher", generate_password_hash("teacher123"), "teacher", "Mr. Rajesh Sharma", "rajesh@eduassist.edu", "9845011102", t_map["Mr. Rajesh Sharma"], None),
            ("parent_rahul", generate_password_hash("parent123"), "parent", "Mr. Ramesh Kumar", "ramesh.parent@mail.com", "9880012301", None, s_map["Rahul"]),
            ("parent_ananya", generate_password_hash("parent123"), "parent", "Mrs. Lakshmi Devi", "lakshmi.parent@mail.com", "9880012302", None, s_map["Ananya"]),
        ]
        conn.executemany(
            """
            INSERT INTO users (username, password_hash, role, full_name, email, phone, linked_teacher_id, linked_student_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            users_data,
        )

        # 4. Seed 10 days of Attendance
        # Scenario 1: Rahul absent 4 days out of last 10 school days (including today!)
        rahul_pattern = ["Absent", "Present", "Absent", "Present", "Present", "Absent", "Present", "Present", "Present", "Absent"]
        karthik_pattern = ["Present", "Late", "Present", "Present", "Present", "Present", "Present", "Present", "Present", "Present"]

        for offset in range(10):
            d_str = (today - timedelta(days=offset)).isoformat()
            for stu_name, sid in s_map.items():
                if stu_name == "Rahul":
                    status = rahul_pattern[offset]
                elif stu_name == "Karthik":
                    status = karthik_pattern[offset]
                elif stu_name == "Aarav" and offset == 0:
                    status = "Absent"
                else:
                    status = "Present"
                conn.execute(
                    """
                    INSERT INTO attendance (student_id, date, status, marked_by, notes)
                    VALUES (?, ?, ?, 'Mr. Rajesh Sharma', ?)
                    """,
                    (sid, d_str, status, "Sick leave note pending" if status == "Absent" else ""),
                )

        # 5. Seed Marks (Scenario 2: Ananya Math 85 -> 65 -> 40)
        marks_data = [
            # Ananya declining Mathematics marks
            (s_map["Ananya"], "Mathematics", "First Test", 1, 85, 100, (today - timedelta(days=45)).isoformat(), "Mr. Rajesh Sharma"),
            (s_map["Ananya"], "Mathematics", "Second Test", 2, 65, 100, (today - timedelta(days=25)).isoformat(), "Mr. Rajesh Sharma"),
            (s_map["Ananya"], "Mathematics", "Third Test", 3, 40, 100, (today - timedelta(days=5)).isoformat(), "Mr. Rajesh Sharma"),
            (s_map["Ananya"], "Science", "First Test", 1, 78, 100, (today - timedelta(days=45)).isoformat(), "Mrs. Kavitha Rao"),
            (s_map["Ananya"], "Science", "Second Test", 2, 76, 100, (today - timedelta(days=25)).isoformat(), "Mrs. Kavitha Rao"),
            # Rahul steady marks
            (s_map["Rahul"], "Mathematics", "First Test", 1, 74, 100, (today - timedelta(days=45)).isoformat(), "Mr. Rajesh Sharma"),
            (s_map["Rahul"], "Mathematics", "Second Test", 2, 70, 100, (today - timedelta(days=25)).isoformat(), "Mr. Rajesh Sharma"),
            (s_map["Rahul"], "Science", "First Test", 1, 72, 100, (today - timedelta(days=45)).isoformat(), "Mrs. Kavitha Rao"),
            # Other students
            (s_map["Meera"], "English", "First Test", 1, 82, 100, (today - timedelta(days=45)).isoformat(), "Ms. Priya Nair"),
            (s_map["Karthik"], "Mathematics", "First Test", 1, 88, 100, (today - timedelta(days=45)).isoformat(), "Mr. Rajesh Sharma"),
            (s_map["Sneha"], "Mathematics", "First Test", 1, 92, 100, (today - timedelta(days=45)).isoformat(), "Mr. Rajesh Sharma"),
            (s_map["Aarav"], "Science", "First Test", 1, 79, 100, (today - timedelta(days=45)).isoformat(), "Mrs. Kavitha Rao"),
            (s_map["Nikhil"], "Computer Science", "First Test", 1, 94, 100, (today - timedelta(days=45)).isoformat(), "Ms. Deepa Shetty"),
        ]
        conn.executemany(
            """
            INSERT INTO marks (student_id, subject, exam_name, exam_order, score, max_score, exam_date, recorded_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            marks_data,
        )

        # 6. Seed Homework (Meera missing multiple homework submissions)
        hw_data = [
            (s_map["Meera"], "Mathematics", "Linear Equations Worksheet", (today - timedelta(days=4)).isoformat(), "Missing"),
            (s_map["Meera"], "Science", "Cell Structure Lab Record", (today - timedelta(days=2)).isoformat(), "Missing"),
            (s_map["Meera"], "English", "Essay Draft", (today - timedelta(days=1)).isoformat(), "Submitted"),
            (s_map["Rahul"], "Mathematics", "Linear Equations Worksheet", (today - timedelta(days=4)).isoformat(), "Late"),
            (s_map["Ananya"], "Mathematics", "Practice Set 4", (today - timedelta(days=2)).isoformat(), "Submitted"),
            (s_map["Karthik"], "Mathematics", "Practice Set 4", (today - timedelta(days=2)).isoformat(), "Submitted"),
        ]
        conn.executemany(
            "INSERT INTO homework (student_id, subject, title, due_date, status) VALUES (?, ?, ?, ?, ?)",
            hw_data,
        )

        # 7. Seed Timetable across Monday..Saturday so today's weekday always has classes
        weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
        periods = [
            (1, "09:00 - 09:45"),
            (2, "09:50 - 10:35"),
            (3, "10:50 - 11:35"),
            (4, "11:40 - 12:25"),
            (5, "13:15 - 14:00"),
            (6, "14:05 - 14:50"),
        ]

        # Standard schedule templates per class
        # Note: Kavitha Rao teaches Science in Period 2 (8th Std) and Period 4 (9th Std)
        # while Suresh Gowda is FREE in Period 2 and Period 4 so AI recommends Suresh cleanly!
        schedule_8th = [
            ("Mathematics", t_map["Mr. Rajesh Sharma"], "Room 101"),
            ("Science", t_map["Mrs. Kavitha Rao"], "Room 101"),
            ("English", t_map["Ms. Priya Nair"], "Room 101"),
            ("Kannada", t_map["Mr. Mahesh Kulkarni"], "Room 101"),
            ("Computer Science", t_map["Ms. Deepa Shetty"], "Computer Lab 1"),
            ("Social Studies", t_map["Ms. Priya Nair"], "Room 101"),
        ]
        schedule_9th = [
            ("English", t_map["Ms. Priya Nair"], "Room 102"),
            ("Kannada", t_map["Mr. Mahesh Kulkarni"], "Room 102"),
            ("Mathematics", t_map["Mr. Rajesh Sharma"], "Room 102"),
            ("Science", t_map["Mrs. Kavitha Rao"], "Room 102"),
            ("Science", t_map["Mr. Suresh Gowda"], "Science Lab"),
            ("Computer Science", t_map["Ms. Deepa Shetty"], "Room 102"),
        ]
        schedule_10th = [
            ("Science", t_map["Mr. Suresh Gowda"], "Room 103"),
            ("Mathematics", t_map["Mr. Rajesh Sharma"], "Room 103"),
            ("Kannada", t_map["Mr. Mahesh Kulkarni"], "Room 103"),
            ("English", t_map["Ms. Priya Nair"], "Room 103"),
            ("Mathematics", t_map["Mr. Rajesh Sharma"], "Room 103"),
            ("Science", t_map["Mr. Suresh Gowda"], "Room 103"),
        ]

        tt_rows = []
        for day in weekdays:
            for (p_num, p_time), (subj, tid, room) in zip(periods, schedule_8th):
                tt_rows.append(("8th Standard", day, p_num, p_time, subj, tid, room))
            for (p_num, p_time), (subj, tid, room) in zip(periods, schedule_9th):
                tt_rows.append(("9th Standard", day, p_num, p_time, subj, tid, room))
            for (p_num, p_time), (subj, tid, room) in zip(periods, schedule_10th):
                tt_rows.append(("10th Standard", day, p_num, p_time, subj, tid, room))

        conn.executemany(
            """
            INSERT INTO timetable (class_name, day_of_week, period_number, time_slot, subject, teacher_id, room_name)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            tt_rows,
        )

        # 8. Seed Resources & Bookings
        resources_data = [
            ("Room 101", "Classroom", 40, "Ground Floor - East Wing", "Available"),
            ("Room 102", "Classroom", 40, "First Floor - East Wing", "Available"),
            ("Computer Lab 1", "Lab", 30, "Second Floor - Block B", "Available"),
            ("Science Lab", "Lab", 32, "First Floor - Block B", "Available"),
            ("Smart Projector #1", "Projector", 1, "AV Inventory Room", "Available"),
            ("Central Library Hall", "Library", 60, "Ground Floor - West Wing", "Available"),
        ]
        conn.executemany(
            "INSERT INTO resources (name, resource_type, capacity, location, status) VALUES (?, ?, ?, ?, ?)",
            resources_data,
        )
        res_map = {
            r["name"]: r["id"]
            for r in conn.execute("SELECT id, name FROM resources").fetchall()
        }

        bookings_data = [
            (res_map["Computer Lab 1"], "Ms. Deepa Shetty", "8th Standard", "Python Coding Practical", today_str, 5, "Approved", "", "Dr. Suma Deshpande"),
            (res_map["Smart Projector #1"], "Mr. Rajesh Sharma", "8th Standard", "Geometry Visual Demo", today_str, 1, "Pending Approval", "", None),
            (res_map["Science Lab"], "Mr. Suresh Gowda", "10th Standard", "Chemistry Titration Lab", (today + timedelta(days=1)).isoformat(), 3, "Pending Approval", "", None),
        ]
        conn.executemany(
            """
            INSERT INTO resource_bookings
            (resource_id, requested_by, class_name, purpose, booking_date, period_number, status, conflict_note, approved_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            bookings_data,
        )

        # 9. Seed an Approved Parent Message so Parent Login sees communication right away
        conn.execute(
            """
            INSERT INTO parent_messages
            (student_id, message_type, subject_line, message_en, message_kn, status, drafted_by, approved_by, sent_at)
            VALUES (?, 'PTM', 'Monthly Parent-Teacher Meeting Reminder',
                    'Dear Mr. Ramesh Kumar, our monthly Parent-Teacher Meeting is scheduled for this Saturday from 10:00 AM to 12:30 PM. We look forward to discussing Rahul''s progress.',
                    'ಆತ್ಮೀಯ ರಮೇಶ್ ಕುಮಾರ್ ಅವರಿಗೆ, ಈ ಶನಿವಾರ ಬೆಳಿಗ್ಗೆ 10:00 ರಿಂದ 12:30 ರವರೆಗೆ ಪೋಷಕ-ಶಿಕ್ಷಕರ ಸಭೆ (PTM) ನಡೆಯಲಿದೆ. ರಾಹುಲ್ ಅವರ ಪ್ರಗತಿಯ ಬಗ್ಗೆ ಚರ್ಚಿಸಲು ದಯವಿಟ್ಟು ಭಾಗವಹಿಸಿ.',
                    'Approved & Sent', 'Mr. Rajesh Sharma', 'Dr. Suma Deshpande', ?)
            """,
            (s_map["Rahul"], today_str),
        )

        conn.commit()

        # 10. Run AI Engine to populate initial Pending Approval Alerts & Substitutions!
        analyze_student_interventions(conn)
        generate_substitution_suggestions(conn, t_map["Mrs. Kavitha Rao"], today_str)

        return True
    finally:
        conn.close()


if __name__ == "__main__":
    seed_database(force=True)
    print("EduAssist AI database seeded successfully.")
