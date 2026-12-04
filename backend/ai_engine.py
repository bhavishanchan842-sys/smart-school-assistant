import json
from datetime import date, datetime, timedelta
from backend.db import rows_to_dicts, row_to_dict


def get_day_name(date_str=None):
    """Return weekday name (Monday..Saturday) for a YYYY-MM-DD date."""
    if date_str:
        dt = datetime.strptime(date_str, "%Y-%m-%d")
    else:
        dt = datetime.now()
    day = dt.strftime("%A")
    return "Monday" if day == "Sunday" else day


def build_bilingual_parent_draft(student, reason_type, details_en, details_kn):
    """Create supportive, respectful English and Kannada parent message drafts."""
    parent = student["parent_name"]
    name = student["name"]
    cls = student["class_name"]

    if reason_type == "Attendance":
        subject_line = f"Attendance Check-In for {name} ({cls})"
        msg_en = (
            f"Dear {parent}, we noticed {name} ({cls}) has had {details_en}. "
            f"We care about {name}'s regular learning and wellbeing. "
            f"Could we connect briefly this week to check if any support is needed? "
            f"- Class Teacher & EduAssist Team"
        )
        msg_kn = (
            f"ಆತ್ಮೀಯ {parent} ಅವರಿಗೆ, {cls} ತರಗತಿಯ {name} ಅವರ ಹಾಜರಾತಿಯಲ್ಲಿ {details_kn} ಗಮನಿಸಲಾಗಿದೆ. "
            f"ವಿದ್ಯಾರ್ಥಿಯ ಕಲಿಕೆ ಮತ್ತು ಕ್ಷೇಮಕ್ಕೆ ನಾವು ಆದ್ಯತೆ ನೀಡುತ್ತೇವೆ. "
            f"ಯಾವುದೇ ಸಹಾಯ ಅಗತ್ಯವಿದೆಯೇ ಎಂದು ತಿಳಿಯಲು ಈ ವಾರ ಶಿಕ್ಷಕರೊಂದಿಗೆ ಮಾತನಾಡಲು ವಿನಂತಿ. "
            f"- ತರಗತಿ ಶಿಕ್ಷಕರು"
        )
    elif reason_type == "Academic":
        subject_line = f"Learning Support Update for {name} ({cls})"
        msg_en = (
            f"Dear {parent}, {name} ({cls}) recently showed a dip in marks ({details_en}). "
            f"Our teacher has suggested a supportive remedial plan to build confidence. "
            f"Please encourage {name} at home and let us schedule a quick review next week."
        )
        msg_kn = (
            f"ಆತ್ಮೀಯ {parent} ಅವರಿಗೆ, {cls} ತರಗತಿಯ {name} ಅವರ ಅಂಕಗಳಲ್ಲಿ ಇತ್ತೀಚೆಗೆ ಇಳಿಕೆ ({details_kn}) ಕಂಡುಬಂದಿದೆ. "
            f"ಆತ್ಮವಿಶ್ವಾಸ ಹೆಚ್ಚಿಸಲು ಶಿಕ್ಷಕರು ವಿಶೇಷ ಕಲಿಕಾ ಬೆಂಬಲ (Remedial Class) ಸೂಚಿಸಿದ್ದಾರೆ. "
            f"ಮನೆಯಲ್ಲಿಯೂ ಪ್ರೋತ್ಸಾಹ ನೀಡಿ, ಮುಂದಿನ ವಾರ ಪ್ರಗತಿ ಪರಿಶೀಲನೆಗೆ ಸಹಕರಿಸಿ."
        )
    else:
        subject_line = f"Homework & Study Support for {name} ({cls})"
        msg_en = (
            f"Dear {parent}, {name} ({cls}) has {details_en}. "
            f"We want to help {name} stay on track comfortably. Kindly check their study planner today."
        )
        msg_kn = (
            f"ಆತ್ಮೀಯ {parent} ಅವರಿಗೆ, {cls} ತರಗತಿಯ {name} ಅವರ {details_kn}. "
            f"ಕಲಿಕೆಯಲ್ಲಿ ಹಿಂದುಳಿಯದಂತೆ ಸಹಾಯ ಮಾಡಲು ಇಂದು ಮನೆಪಾಠದ ಪುಸ್ತಕವನ್ನು ಪರಿಶೀಲಿಸಲು ವಿನಂತಿ."
        )

    return subject_line, msg_en, msg_kn


def analyze_student_interventions(conn, student_id=None):
    """
    Explainable AI Rules Engine:
    Evaluates attendance, marks trajectory, and homework submissions.
    Creates Pending Approval interventions + parent message drafts without auto-labeling/punishing.
    """
    if student_id:
        students = rows_to_dicts(
            conn.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchall()
        )
    else:
        students = rows_to_dicts(conn.execute("SELECT * FROM students").fetchall())

    created_alerts = []

    for stu in students:
        sid = stu["id"]
        # 1. Attendance check (last 10 recorded school days)
        att_rows = rows_to_dicts(
            conn.execute(
                """
                SELECT date, status FROM attendance
                WHERE student_id = ?
                ORDER BY date DESC LIMIT 10
                """,
                (sid,),
            ).fetchall()
        )
        absent_count = sum(1 for r in att_rows if r["status"] == "Absent")
        late_count = sum(1 for r in att_rows if r["status"] == "Late")
        total_days = len(att_rows)

        if total_days >= 5 and absent_count >= 3:
            existing = conn.execute(
                """
                SELECT id FROM interventions
                WHERE student_id = ? AND alert_type = 'Attendance'
                AND status IN ('Pending Approval', 'Approved')
                """,
                (sid,),
            ).fetchone()
            if not existing:
                plan = [
                    "Review recent attendance pattern and health/travel reasons",
                    "Speak warmly with the Class Teacher for context",
                    "Send approved supportive message to parent/guardian",
                    "Schedule a brief Student Support Meeting if absences continue",
                ]
                explanation = (
                    f"Absent {absent_count} out of last {total_days} recorded school days "
                    f"(plus {late_count} late arrivals). Early check-in helps prevent learning gaps."
                )
                cur = conn.execute(
                    """
                    INSERT INTO interventions
                    (student_id, alert_type, severity, title, explanation, recommended_plan, reminder_date, status)
                    VALUES (?, 'Attendance', ?, ?, ?, ?, ?, 'Pending Approval')
                    """,
                    (
                        sid,
                        "High" if absent_count >= 4 else "Medium",
                        f"Student Attendance Warning — {stu['name']} ({stu['class_name']})",
                        explanation,
                        json.dumps(plan),
                        (date.today() + timedelta(days=7)).isoformat(),
                    ),
                )
                alert_id = cur.lastrowid
                created_alerts.append(alert_id)

                conn.execute(
                    "UPDATE students SET support_status = 'Attendance Check-In' WHERE id = ? AND support_status = 'On Track'",
                    (sid,),
                )

                subj, msg_en, msg_kn = build_bilingual_parent_draft(
                    stu,
                    "Attendance",
                    f"{absent_count} absences in the last {total_days} school days",
                    f"ಕಳೆದ {total_days} ಶಾಲಾ ದಿನಗಳಲ್ಲಿ {absent_count} ದಿನ ಗೈರುಹಾಜರಿ",
                )
                conn.execute(
                    """
                    INSERT INTO parent_messages
                    (student_id, message_type, subject_line, message_en, message_kn, status, drafted_by)
                    VALUES (?, 'Attendance', ?, ?, ?, 'Pending Approval', 'EduAssist AI')
                    """,
                    (sid, subj, msg_en, msg_kn),
                )

        # 2. Marks decline check across subjects
        subjects = rows_to_dicts(
            conn.execute(
                "SELECT DISTINCT subject FROM marks WHERE student_id = ?", (sid,)
            ).fetchall()
        )
        for srow in subjects:
            subj_name = srow["subject"]
            scores = rows_to_dicts(
                conn.execute(
                    """
                    SELECT exam_name, score, max_score FROM marks
                    WHERE student_id = ? AND subject = ?
                    ORDER BY exam_order ASC
                    """,
                    (sid, subj_name),
                ).fetchall()
            )
            if len(scores) >= 2:
                first_score = scores[0]["score"]
                latest_score = scores[-1]["score"]
                drop = first_score - latest_score
                is_declining = all(
                    scores[i]["score"] > scores[i + 1]["score"]
                    for i in range(len(scores) - 1)
                )
                if (is_declining and drop >= 15) or latest_score < 45:
                    existing = conn.execute(
                        """
                        SELECT id FROM interventions
                        WHERE student_id = ? AND alert_type = 'Academic'
                        AND status IN ('Pending Approval', 'Approved')
                        """,
                        (sid,),
                    ).fetchone()
                    if not existing:
                        trail = " → ".join(
                            f"{m['exam_name']}: {int(m['score'])}" for m in scores
                        )
                        plan = [
                            f"Assign {subj_name} Remedial Class (2 sessions this week)",
                            f"Teacher 1-on-1 supportive conversation with {stu['name']}",
                            "Share practice worksheet & gentle parent progress update",
                            "Review progress again in 7 days (automated reminder set)",
                        ]
                        explanation = (
                            f"{subj_name} marks show a downward trend ({trail}), a drop of {int(drop)} points. "
                            f"Classified respectfully as 'Learning Support Needed' — requires teacher approval."
                        )
                        cur = conn.execute(
                            """
                            INSERT INTO interventions
                            (student_id, alert_type, severity, title, explanation, recommended_plan, reminder_date, status)
                            VALUES (?, 'Academic', 'High', ?, ?, ?, ?, 'Pending Approval')
                            """,
                            (
                                sid,
                                f"Learning Support Needed ({subj_name}) — {stu['name']}",
                                explanation,
                                json.dumps(plan),
                                (date.today() + timedelta(days=7)).isoformat(),
                            ),
                        )
                        created_alerts.append(cur.lastrowid)
                        conn.execute(
                            "UPDATE students SET support_status = 'Learning Support Needed' WHERE id = ?",
                            (sid,),
                        )
                        subj_line, msg_en, msg_kn = build_bilingual_parent_draft(
                            stu,
                            "Academic",
                            f"{subj_name}: {trail}",
                            f"{subj_name}: {trail}",
                        )
                        conn.execute(
                            """
                            INSERT INTO parent_messages
                            (student_id, message_type, subject_line, message_en, message_kn, status, drafted_by)
                            VALUES (?, 'Academic', ?, ?, ?, 'Pending Approval', 'EduAssist AI')
                            """,
                            (sid, subj_line, msg_en, msg_kn),
                        )

        # 3. Missing Homework check
        missing_hw = rows_to_dicts(
            conn.execute(
                """
                SELECT subject, title FROM homework
                WHERE student_id = ? AND status = 'Missing'
                """,
                (sid,),
            ).fetchall()
        )
        if len(missing_hw) >= 2:
            existing = conn.execute(
                """
                SELECT id FROM interventions
                WHERE student_id = ? AND alert_type = 'Homework'
                AND status IN ('Pending Approval', 'Approved')
                """,
                (sid,),
            ).fetchone()
            if not existing:
                hw_list = ", ".join(f"{h['subject']} ({h['title']})" for h in missing_hw)
                plan = [
                    "Check whether student needs clarification on homework instructions",
                    "Offer 15-minute after-class guided homework catch-up",
                    "Notify parents gently via approved homework reminder",
                ]
                explanation = (
                    f"{len(missing_hw)} homework submissions currently marked Missing: {hw_list}. "
                    f"Combining workload check with supportive follow-up."
                )
                cur = conn.execute(
                    """
                    INSERT INTO interventions
                    (student_id, alert_type, severity, title, explanation, recommended_plan, reminder_date, status)
                    VALUES (?, 'Homework', 'Medium', ?, ?, ?, ?, 'Pending Approval')
                    """,
                    (
                        sid,
                        f"Homework Follow-Up Needed — {stu['name']} ({stu['class_name']})",
                        explanation,
                        json.dumps(plan),
                        (date.today() + timedelta(days=5)).isoformat(),
                    ),
                )
                created_alerts.append(cur.lastrowid)
                conn.execute(
                    "UPDATE students SET support_status = 'Learning Support Needed' WHERE id = ? AND support_status = 'On Track'",
                    (sid,),
                )

    conn.commit()
    return created_alerts


def generate_substitution_suggestions(conn, absent_teacher_id, target_date=None):
    """
    Find uncovered periods for an absent teacher on target_date,
    evaluate available teachers by subject match & daily workload,
    and insert Pending substitution recommendations for Admin approval.
    """
    if not target_date:
        target_date = date.today().isoformat()
    day_name = get_day_name(target_date)

    absent_teacher = row_to_dict(
        conn.execute("SELECT * FROM teachers WHERE id = ?", (absent_teacher_id,)).fetchone()
    )
    if not absent_teacher:
        return []

    affected_periods = rows_to_dicts(
        conn.execute(
            """
            SELECT * FROM timetable
            WHERE teacher_id = ? AND day_of_week = ?
            ORDER BY period_number ASC
            """,
            (absent_teacher_id, day_name),
        ).fetchall()
    )

    all_teachers = rows_to_dicts(
        conn.execute(
            "SELECT * FROM teachers WHERE id != ? AND is_on_leave = 0",
            (absent_teacher_id,),
        ).fetchall()
    )

    created = []
    for slot in affected_periods:
        # Skip if a Pending/Approved substitution already exists for this date/period/class
        existing = conn.execute(
            """
            SELECT id FROM substitutions
            WHERE date = ? AND period_number = ? AND class_name = ? AND absent_teacher_id = ?
            AND status IN ('Pending', 'Approved')
            """,
            (target_date, slot["period_number"], slot["class_name"], absent_teacher_id),
        ).fetchone()
        if existing:
            continue

        candidates = []
        for t in all_teachers:
            busy = conn.execute(
                """
                SELECT id FROM timetable
                WHERE day_of_week = ? AND period_number = ?
                AND (teacher_id = ? OR (substitute_teacher_id = ? AND substitution_date = ?))
                """,
                (day_name, slot["period_number"], t["id"], t["id"], target_date),
            ).fetchone()
            if busy:
                continue

            daily_load = conn.execute(
                """
                SELECT COUNT(*) as cnt FROM timetable
                WHERE day_of_week = ? AND teacher_id = ?
                """,
                (day_name, t["id"]),
            ).fetchone()["cnt"]

            if daily_load >= t["max_periods_per_day"]:
                continue

            score = 0
            match_reason = "General availability"
            if t["primary_subject"].lower() == slot["subject"].lower():
                score += 50
                match_reason = f"Primary subject match ({t['primary_subject']})"
            elif (t["secondary_subject"] or "").lower() == slot["subject"].lower():
                score += 30
                match_reason = f"Secondary subject match ({t['secondary_subject']})"

            # Prefer teachers with lower daily workload
            score += max(0, (t["max_periods_per_day"] - daily_load) * 10)
            candidates.append((score, daily_load, match_reason, t))

        candidates.sort(key=lambda x: (-x[0], x[1]))

        if candidates:
            best_score, best_load, best_reason, best_t = candidates[0]
            ai_reason = (
                f"Recommended {best_t['name']}: {best_reason}; free in Period {slot['period_number']} ({slot['time_slot']}); "
                f"current workload {best_load}/{best_t['max_periods_per_day']} periods."
            )
            workload_summary = f"{best_load}/{best_t['max_periods_per_day']} periods on {day_name}"
            suggested_id = best_t["id"]
        else:
            ai_reason = (
                f"No free subject-matched teacher available in Period {slot['period_number']}. "
                f"Recommend combining supervised study or Library session pending Admin approval."
            )
            workload_summary = "No free teacher"
            suggested_id = None

        cur = conn.execute(
            """
            INSERT INTO substitutions
            (date, day_of_week, period_number, time_slot, class_name, subject,
             absent_teacher_id, suggested_teacher_id, ai_reason, workload_summary, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
            """,
            (
                target_date,
                day_name,
                slot["period_number"],
                slot["time_slot"],
                slot["class_name"],
                slot["subject"],
                absent_teacher_id,
                suggested_id,
                ai_reason,
                workload_summary,
            ),
        )
        created.append(cur.lastrowid)

    conn.commit()
    return created


def detect_timetable_conflicts(conn):
    """Detect teacher double-bookings, room double-bookings, and unaddressed teacher leaves."""
    conflicts = []

    # 1. Teacher double-booking
    teacher_dups = rows_to_dicts(
        conn.execute(
            """
            SELECT tt.day_of_week, tt.period_number, tt.time_slot, t.name as teacher_name,
                   GROUP_CONCAT(tt.class_name || ' (' || tt.subject || ')', ' & ') as classes,
                   COUNT(*) as cnt
            FROM timetable tt
            JOIN teachers t ON t.id = tt.teacher_id
            GROUP BY tt.day_of_week, tt.period_number, tt.teacher_id
            HAVING cnt > 1
            """
        ).fetchall()
    )
    for d in teacher_dups:
        conflicts.append(
            {
                "type": "Teacher Double-Booking",
                "severity": "High",
                "day": d["day_of_week"],
                "period": d["period_number"],
                "time_slot": d["time_slot"],
                "details": f"{d['teacher_name']} is scheduled simultaneously for {d['classes']}.",
                "suggestion": "Reassign one class to another subject teacher or swap periods.",
            }
        )

    # 2. Room double-booking
    room_dups = rows_to_dicts(
        conn.execute(
            """
            SELECT day_of_week, period_number, time_slot, room_name,
                   GROUP_CONCAT(class_name || ' (' || subject || ')', ' & ') as classes,
                   COUNT(*) as cnt
            FROM timetable
            GROUP BY day_of_week, period_number, room_name
            HAVING cnt > 1
            """
        ).fetchall()
    )
    for r in room_dups:
        conflicts.append(
            {
                "type": "Room Double-Booking",
                "severity": "Medium",
                "day": r["day_of_week"],
                "period": r["period_number"],
                "time_slot": r["time_slot"],
                "details": f"{r['room_name']} is assigned to both {r['classes']}.",
                "suggestion": "Move one session to an available classroom or lab.",
            }
        )

    # 3. Uncovered slots for teachers on leave
    today_str = date.today().isoformat()
    today_day = get_day_name(today_str)
    uncovered = rows_to_dicts(
        conn.execute(
            """
            SELECT tt.day_of_week, tt.period_number, tt.time_slot, tt.class_name, tt.subject,
                   t.name as teacher_name
            FROM timetable tt
            JOIN teachers t ON t.id = tt.teacher_id
            WHERE t.is_on_leave = 1
              AND tt.day_of_week = ?
              AND (tt.substitute_teacher_id IS NULL OR tt.substitution_date != ?)
            """,
            (today_day, today_str),
        ).fetchall()
    )
    for u in uncovered:
        conflicts.append(
            {
                "type": "Teacher Leave Gap",
                "severity": "High",
                "day": u["day_of_week"],
                "period": u["period_number"],
                "time_slot": u["time_slot"],
                "details": f"{u['teacher_name']} is on leave; {u['class_name']} {u['subject']} needs approved substitute.",
                "suggestion": "Review AI Substitute Suggestion in Substitution Assistant and approve.",
            }
        )

    return conflicts


def check_resource_conflict(conn, resource_id, booking_date, period_number):
    """Return conflict message if resource is in maintenance or already booked."""
    res = row_to_dict(
        conn.execute("SELECT * FROM resources WHERE id = ?", (resource_id,)).fetchone()
    )
    if not res:
        return "Resource not found."
    if res["status"] != "Available":
        return f"{res['name']} is currently under {res['status']}."

    existing = row_to_dict(
        conn.execute(
            """
            SELECT * FROM resource_bookings
            WHERE resource_id = ? AND booking_date = ? AND period_number = ?
              AND status IN ('Pending Approval', 'Approved')
            """,
            (resource_id, booking_date, period_number),
        ).fetchone()
    )
    if existing:
        return (
            f"Conflict detected: {res['name']} is already {existing['status'].lower()} "
            f"for {existing['class_name']} ({existing['purpose']}) on {booking_date} Period {period_number}."
        )
    return ""


def answer_school_query(conn, query, user_role="admin", linked_student_id=None):
    """
    Database-backed Natural Language AI Assistant.
    Enforces strict role privacy (parents only see their linked child).
    """
    q = (query or "").strip()
    ql = q.lower()
    today_str = date.today().isoformat()

    if user_role == "parent" and linked_student_id:
        stu = row_to_dict(
            conn.execute("SELECT * FROM students WHERE id = ?", (linked_student_id,)).fetchone()
        )
        if not stu:
            return {"answer": "Student profile not found.", "highlights": [], "kannada_summary": ""}
        att = rows_to_dicts(
            conn.execute(
                "SELECT date, status FROM attendance WHERE student_id = ? ORDER BY date DESC LIMIT 10",
                (linked_student_id,),
            ).fetchall()
        )
        present_cnt = sum(1 for a in att if a["status"] == "Present")
        absent_cnt = sum(1 for a in att if a["status"] == "Absent")
        marks = rows_to_dicts(
            conn.execute(
                "SELECT subject, exam_name, score, max_score FROM marks WHERE student_id = ? ORDER BY exam_order DESC LIMIT 4",
                (linked_student_id,),
            ).fetchall()
        )
        approved_msgs = conn.execute(
            "SELECT COUNT(*) as c FROM parent_messages WHERE student_id = ? AND status = 'Approved & Sent'",
            (linked_student_id,),
        ).fetchone()["c"]
        marks_str = ", ".join(f"{m['subject']} ({m['exam_name']}: {int(m['score'])}/{int(m['max_score'])})" for m in marks)
        return {
            "answer": (
                f"Here is {stu['name']}'s ({stu['class_name']}) latest update:\n"
                f"• Recent Attendance: {present_cnt} Present, {absent_cnt} Absent (last {len(att)} days)\n"
                f"• Recent Marks: {marks_str or 'No marks recorded yet'}\n"
                f"• Approved Teacher Messages: {approved_msgs}\n"
                f"• Support Status: {stu['support_status']}"
            ),
            "kannada_summary": (
                f"{stu['name']} ({stu['class_name']}) ಅವರ ಇತ್ತೀಚಿನ ಮಾಹಿತಿ: "
                f"ಕಳೆದ {len(att)} ದಿನಗಳಲ್ಲಿ {present_cnt} ಹಾಜರಿ, {absent_cnt} ಗೈರುಹಾಜರಿ."
            ),
            "highlights": [f"Status: {stu['support_status']}", f"Absences (last {len(att)}d): {absent_cnt}"],
        }

    # Staff / Admin queries
    if any(k in ql for k in ["attention", "intervention", "support", "alert", "risk", "ಗಮನ", "ಸಮಸ್ಯೆ"]):
        alerts = rows_to_dicts(
            conn.execute(
                """
                SELECT i.*, s.name as student_name, s.class_name
                FROM interventions i
                JOIN students s ON s.id = i.student_id
                WHERE i.status IN ('Pending Approval', 'Approved')
                ORDER BY CASE i.severity WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END, i.id DESC
                """
            ).fetchall()
        )
        if not alerts:
            return {
                "answer": "All students are currently on track with no active intervention alerts.",
                "kannada_summary": "ಪ್ರಸ್ತುತ ಎಲ್ಲಾ ವಿದ್ಯಾರ್ಥಿಗಳು ಉತ್ತಮ ಪ್ರಗತಿಯಲ್ಲಿದ್ದಾರೆ.",
                "highlights": ["0 active alerts"],
            }
        lines = [f"{len(alerts)} intervention alert(s) require or have teacher review based on attendance, marks, and homework records:"]
        highlights = []
        for a in alerts[:6]:
            lines.append(f"• {a['student_name']} ({a['class_name']}) — {a['alert_type']}: {a['explanation']} [{a['status']}]")
            highlights.append(f"{a['student_name']} ({a['alert_type']} - {a['status']})")
        lines.append("All recommendations preserve Human Approval — review and click Approve or Reject in the AI Intervention tab.")
        return {
            "answer": "\n".join(lines),
            "kannada_summary": f"ಒಟ್ಟು {len(alerts)} ವಿದ್ಯಾರ್ಥಿಗಳಿಗೆ ಶಿಕ್ಷಕರ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ. ಶಿಕ್ಷಕರ ಅನುಮೋದನೆಯ ನಂತರ ಕ್ರಮ ಕೈಗೊಳ್ಳಬಹುದು.",
            "highlights": highlights,
        }

    if any(k in ql for k in ["absent", "attendance", "present", "ಗೈರು", "ಹಾಜರಾತಿ"]):
        today_att = rows_to_dicts(
            conn.execute(
                """
                SELECT a.status, s.name, s.class_name
                FROM attendance a
                JOIN students s ON s.id = a.student_id
                WHERE a.date = ?
                """,
                (today_str,),
            ).fetchall()
        )
        if not today_att:
            latest_date_row = conn.execute("SELECT MAX(date) as d FROM attendance").fetchone()
            target_d = latest_date_row["d"] if latest_date_row and latest_date_row["d"] else today_str
            today_att = rows_to_dicts(
                conn.execute(
                    """
                    SELECT a.status, s.name, s.class_name
                    FROM attendance a
                    JOIN students s ON s.id = a.student_id
                    WHERE a.date = ?
                    """,
                    (target_d,),
                ).fetchall()
            )
            date_label = target_d
        else:
            date_label = today_str

        absent_list = [r for r in today_att if r["status"] == "Absent"]
        late_list = [r for r in today_att if r["status"] == "Late"]
        present_list = [r for r in today_att if r["status"] == "Present"]
        absent_names = ", ".join(f"{r['name']} ({r['class_name']})" for r in absent_list) or "None"
        return {
            "answer": (
                f"Attendance Summary for {date_label}:\n"
                f"• Present: {len(present_list)} | Absent: {len(absent_list)} | Late: {len(late_list)}\n"
                f"• Absent Students: {absent_names}"
            ),
            "kannada_summary": f"{date_label} ಹಾಜರಾತಿ: ಹಾಜರ್ {len(present_list)}, ಗೈರು {len(absent_list)}, ತಡ {len(late_list)}.",
            "highlights": [f"Present: {len(present_list)}", f"Absent: {len(absent_list)}", f"Late: {len(late_list)}"],
        }

    if any(k in ql for k in ["substitute", "unavailable", "leave", "teacher", "ಶಿಕ್ಷಕ", "ರಜೆ", "ಪರ್ಯಾಯ"]):
        on_leave = rows_to_dicts(
            conn.execute("SELECT * FROM teachers WHERE is_on_leave = 1").fetchall()
        )
        pending_subs = rows_to_dicts(
            conn.execute(
                """
                SELECT sub.*, t1.name as absent_name, t2.name as suggested_name
                FROM substitutions sub
                JOIN teachers t1 ON t1.id = sub.absent_teacher_id
                LEFT JOIN teachers t2 ON t2.id = sub.suggested_teacher_id
                WHERE sub.status = 'Pending'
                """
            ).fetchall()
        )
        free_teachers = rows_to_dicts(
            conn.execute("SELECT name, primary_subject, secondary_subject FROM teachers WHERE is_on_leave = 0").fetchall()
        )
        lines = []
        if on_leave:
            lines.append("Teachers currently on leave: " + ", ".join(f"{t['name']} ({t['primary_subject']})" for t in on_leave))
        else:
            lines.append("All teachers are currently marked available today.")
        if pending_subs:
            lines.append(f"{len(pending_subs)} substitute suggestion(s) awaiting Admin Approval:")
            for s in pending_subs:
                lines.append(
                    f"• {s['class_name']} Period {s['period_number']} ({s['subject']}): "
                    f"Suggested {s['suggested_name'] or 'Study Hall'} — {s['ai_reason']}"
                )
        else:
            lines.append(
                "Available teachers for substitution pool: "
                + ", ".join(f"{t['name']} ({t['primary_subject']})" for t in free_teachers[:5])
            )
        return {
            "answer": "\n".join(lines),
            "kannada_summary": f"ರಜೆಯಲ್ಲಿರುವ ಶಿಕ್ಷಕರು: {len(on_leave)}. ಅನುಮೋದನೆಗೆ ಬಾಕಿ ಇರುವ ಪರ್ಯಾಯ ಸೂಚನೆಗಳು: {len(pending_subs)}.",
            "highlights": [f"On Leave: {len(on_leave)}", f"Pending Approvals: {len(pending_subs)}"],
        }

    if any(k in ql for k in ["draft", "message", "parent", "ಪೋಷಕ", "ಸಂದೇಶ"]):
        students = rows_to_dicts(conn.execute("SELECT * FROM students").fetchall())
        matched = next((s for s in students if s["name"].lower() in ql), None)
        if matched:
            subj, msg_en, msg_kn = build_bilingual_parent_draft(
                matched,
                "Attendance",
                "recent attendance/progress updates that would benefit from a quick check-in",
                "ಇತ್ತೀಚಿನ ಹಾಜರಾತಿ ಮತ್ತು ಕಲಿಕಾ ಪ್ರಗತಿಯ ಬಗ್ಗೆ ಚರ್ಚಿಸಲು",
            )
            cur = conn.execute(
                """
                INSERT INTO parent_messages
                (student_id, message_type, subject_line, message_en, message_kn, status, drafted_by)
                VALUES (?, 'PTM', ?, ?, ?, 'Pending Approval', 'EduAssist AI Chat')
                """,
                (matched["id"], subj, msg_en, msg_kn),
            )
            conn.commit()
            return {
                "answer": (
                    f"I drafted a bilingual parent message for {matched['name']} ({matched['class_name']}) "
                    f"and queued it for Teacher/Admin approval (Draft #{cur.lastrowid}):\n\n"
                    f"English: {msg_en}\n\nKannada: {msg_kn}"
                ),
                "kannada_summary": f"{matched['name']} ಪೋಷಕರಿಗೆ ಸಂದೇಶ ಕರಡು (Draft) ಸಿದ್ಧಪಡಿಸಲಾಗಿದೆ. ಶಿಕ್ಷಕರ ಅನುಮೋದನೆಯ ನಂತರ ಕಳುಹಿಸಬಹುದು.",
                "highlights": [f"Draft #{cur.lastrowid} Created", "Requires Human Approval"],
            }

        pending_msgs = conn.execute(
            "SELECT COUNT(*) as c FROM parent_messages WHERE status = 'Pending Approval'"
        ).fetchone()["c"]
        return {
            "answer": (
                f"There are currently {pending_msgs} AI-drafted parent messages waiting for Teacher/Admin approval in Parent Communication. "
                f"Tip: Ask me 'Draft a message to Rahul's parents' to generate a new bilingual draft."
            ),
            "kannada_summary": f"ಅನುಮೋದನೆಗೆ ಬಾಕಿ ಇರುವ ಪೋಷಕರ ಸಂದೇಶಗಳು: {pending_msgs}.",
            "highlights": [f"Pending Parent Drafts: {pending_msgs}"],
        }

    if any(k in ql for k in ["report", "weekly", "summary", "ವರದಿ"]):
        total_students = conn.execute("SELECT COUNT(*) as c FROM students").fetchone()["c"]
        total_att = conn.execute("SELECT COUNT(*) as c FROM attendance").fetchone()["c"]
        present_att = conn.execute("SELECT COUNT(*) as c FROM attendance WHERE status = 'Present'").fetchone()["c"]
        rate = round((present_att / total_att) * 100, 1) if total_att else 0
        pending_int = conn.execute("SELECT COUNT(*) as c FROM interventions WHERE status = 'Pending Approval'").fetchone()["c"]
        return {
            "answer": (
                f"Weekly School Snapshot:\n"
                f"• Total Enrolled Students: {total_students}\n"
                f"• Overall Attendance Rate: {rate}% ({present_att}/{total_att} records)\n"
                f"• Pending AI Intervention Approvals: {pending_int}\n"
                f"Open the Reports tab to download CSV exports."
            ),
            "kannada_summary": f"ವಾರದ ಶಾಲಾ ವರದಿ: ಒಟ್ಟು ವಿದ್ಯಾರ್ಥಿಗಳು {total_students}, ಹಾಜರಾತಿ ದರ {rate}%, ಬಾಕಿ ಇರುವ AI ಎಚ್ಚರಿಕೆಗಳು {pending_int}.",
            "highlights": [f"Attendance Rate: {rate}%", f"Students: {total_students}", f"Pending Alerts: {pending_int}"],
        }

    # Default smart overview
    total_students = conn.execute("SELECT COUNT(*) as c FROM students").fetchone()["c"]
    total_teachers = conn.execute("SELECT COUNT(*) as c FROM teachers").fetchone()["c"]
    pending_int = conn.execute("SELECT COUNT(*) as c FROM interventions WHERE status = 'Pending Approval'").fetchone()["c"]
    pending_sub = conn.execute("SELECT COUNT(*) as c FROM substitutions WHERE status = 'Pending'").fetchone()["c"]
    pending_msg = conn.execute("SELECT COUNT(*) as c FROM parent_messages WHERE status = 'Pending Approval'").fetchone()["c"]
    return {
        "answer": (
            f"EduAssist AI is monitoring {total_students} students and {total_teachers} teachers.\n"
            f"Pending Human Approvals: {pending_int} Student Interventions, {pending_sub} Teacher Substitutions, "
            f"and {pending_msg} Parent Messages.\n"
            f"Try asking: 'Which students need attention today?', 'Find available substitute teachers', or 'Generate weekly attendance report'."
        ),
        "kannada_summary": (
            f"EduAssist AI {total_students} ವಿದ್ಯಾರ್ಥಿಗಳು ಮತ್ತು {total_teachers} ಶಿಕ್ಷಕರ ಮಾಹಿತಿಯನ್ನು ಪರಿಶೀಲಿಸುತ್ತಿದೆ. "
            f"ಅನುಮೋದನೆಗೆ ಬಾಕಿ: {pending_int} ವಿದ್ಯಾರ್ಥಿ ಎಚ್ಚರಿಕೆಗಳು, {pending_sub} ಪರ್ಯಾಯ ಶಿಕ್ಷಕರು, {pending_msg} ಪೋಷಕರ ಸಂದೇಶಗಳು."
        ),
        "highlights": [
            f"Interventions Pending: {pending_int}",
            f"Substitutions Pending: {pending_sub}",
            f"Messages Pending: {pending_msg}",
        ],
    }
