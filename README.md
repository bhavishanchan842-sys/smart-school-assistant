# EduAssist AI — Smart School Management & Intervention Assistant

An AI-powered, Human-in-the-Loop (HITL) school operations and early student support platform built for hackathons and real-world schools.

## 6 Core Modules
1. **Smart Attendance System**: Daily Present / Absent / Late marking, automatic detection of frequent absences, and instant bilingual parent draft generation.
2. **Smart Timetable Management**: Class-wise and Teacher-wise views, live **Timetable Conflict Detection** (teacher/room double-booking and uncovered teacher leave slots).
3. **Teacher Substitution Assistant**: Detects uncovered periods when a teacher takes leave, evaluates subject match and daily workload, and recommends the best substitute teacher pending **Admin Approval**.
4. **Parent Communication Assistant**: AI-drafted supportive updates in **English & Kannada (ಕನ್ನಡ)** that remain queued until reviewed/edited and approved by Teachers/Admin.
5. **AI Student Intervention Assistant**: Explainable multi-signal early warning engine (Attendance + Declining Marks + Missing Homework) with supportive remedial plans (never labels students "Weak") and mandatory **Teacher Approval**.
6. **Smart Resource Management**: Classrooms, Computer Lab, Science Lab, Projectors, and Library booking with automated conflict prevention and Admin confirmation.

## Tech Stack
- **Frontend**: HTML5, CSS3, Vanilla JavaScript, SVG Analytics Charts, Bilingual English/Kannada UI
- **Backend**: Python 3, Flask, REST API
- **Database**: SQLite (zero-setup local run) + `database/supabase_schema.sql` (PostgreSQL / Supabase ready)
- **AI Engine**: Explainable Python Rules & Analytics Engine + Natural Language DB Assistant

## Folder Structure
```text
eduassist-ai/
├── app.py                     # Flask application & REST API endpoints
├── requirements.txt           # Python dependencies
├── start.bat                  # Windows one-click launcher
├── backend/
│   ├── __init__.py
│   ├── db.py                  # SQLite connection, schema init & audit logger
│   ├── ai_engine.py           # Explainable AI interventions, substitutions & chat
│   └── seed.py                # Pre-loaded Hackathon Demo scenarios
├── database/
│   ├── schema.sql             # SQLite schema
│   └── supabase_schema.sql    # PostgreSQL / Supabase migration schema
├── static/
│   ├── css/styles.css         # Responsive Academic SaaS design system
│   └── js/
│       ├── api.js             # Fetch API client
│       ├── charts.js          # SVG charts
│       ├── i18n.js            # English / Kannada translations
│       └── app.js             # Interactive SPA views & HITL workflows
├── templates/
│   └── index.html             # Single-page application shell
└── tests/
    └── test_api.py            # Automated end-to-end API & privacy tests
```

## Quick Start
```powershell
cd C:\Users\ASUS\.gemini\antigravity\scratch\eduassist-ai
python app.py
```
Then open **http://127.0.0.1:5000** in your browser (or double-click `start.bat`).

## Demo Accounts (1-Click on Login Page)
| Role | Username | Password | Scope |
|------|----------|----------|-------|
| **Admin / Principal** | `admin` | `admin123` | Full school management, approvals & reports |
| **Class Teacher** | `teacher` | `teacher123` | Attendance, marks, interventions & parent drafts |
| **Parent (Rahul)** | `parent_rahul` | `parent123` | Strictly Rahul's attendance, marks & approved messages |
| **Parent (Ananya)** | `parent_ananya` | `parent123` | Strictly Ananya's attendance, marks & approved messages |
