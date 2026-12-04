import unittest
from app import app
from backend.seed import seed_database


class EduAssistAPITestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        seed_database(force=True)

    def setUp(self):
        self.client = app.test_client()

    def login(self, username, password):
        return self.client.post(
            "/api/auth/login",
            json={"username": username, "password": password},
        )

    def test_01_health_and_unauthenticated_blocked(self):
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        res2 = self.client.get("/api/dashboard")
        self.assertEqual(res2.status_code, 401)

    def test_02_admin_dashboard_and_seeded_scenarios(self):
        self.assertEqual(self.login("admin", "admin123").status_code, 200)
        dash = self.client.get("/api/dashboard").get_json()
        self.assertGreaterEqual(dash["kpis"]["total_students"], 10)
        self.assertGreaterEqual(dash["kpis"]["pending_interventions"], 2)
        self.assertGreaterEqual(dash["kpis"]["pending_substitutions"], 1)

    def test_03_parent_privacy_isolation(self):
        self.assertEqual(self.login("parent_rahul", "parent123").status_code, 200)
        students = self.client.get("/api/students").get_json()["students"]
        self.assertEqual(len(students), 1)
        self.assertEqual(students[0]["name"], "Rahul")
        rahul_id = students[0]["id"]

        # Parent cannot view another student (e.g. id != rahul_id)
        other_id = rahul_id + 1
        forbidden = self.client.get(f"/api/students/{other_id}")
        self.assertEqual(forbidden.status_code, 403)

        # Parent cannot access teachers or reports
        self.assertEqual(self.client.get("/api/teachers").status_code, 403)
        self.assertEqual(self.client.get("/api/reports").status_code, 403)

    def test_04_human_in_the_loop_substitution_approval(self):
        self.assertEqual(self.login("admin", "admin123").status_code, 200)
        subs = self.client.get("/api/substitutions").get_json()["substitutions"]
        pending = [s for s in subs if s["status"] == "Pending"]
        self.assertGreaterEqual(len(pending), 1)
        sub_id = pending[0]["id"]

        res = self.client.post(
            f"/api/substitutions/{sub_id}/decision",
            json={"decision": "Approved"},
        )
        self.assertEqual(res.status_code, 200)

        # Verify timetable reflects approved substitute
        tt = self.client.get("/api/timetable?class_name=All").get_json()["slots"]
        substituted = [s for s in tt if s["substitute_teacher_name"]]
        self.assertGreaterEqual(len(substituted), 1)

    def test_05_intervention_and_parent_message_approval(self):
        self.assertEqual(self.login("teacher", "teacher123").status_code, 200)
        ints = self.client.get("/api/interventions").get_json()["interventions"]
        pending_int = [i for i in ints if i["status"] == "Pending Approval"]
        self.assertGreaterEqual(len(pending_int), 1)

        res = self.client.post(
            f"/api/interventions/{pending_int[0]['id']}/decision",
            json={"decision": "Approved", "teacher_notes": "Spoke with student"},
        )
        self.assertEqual(res.status_code, 200)

        msgs = self.client.get("/api/messages").get_json()["messages"]
        pending_msg = [m for m in msgs if m["status"] == "Pending Approval"]
        self.assertGreaterEqual(len(pending_msg), 1)

        res_msg = self.client.post(
            f"/api/messages/{pending_msg[0]['id']}/decision",
            json={"decision": "Approved & Sent"},
        )
        self.assertEqual(res_msg.status_code, 200)

    def test_06_resource_conflict_detection(self):
        self.assertEqual(self.login("admin", "admin123").status_code, 200)
        resources = self.client.get("/api/resources").get_json()
        existing = resources["bookings"][0]
        # Try booking same resource on same date and period -> 409 Conflict
        res = self.client.post(
            "/api/resources/bookings",
            json={
                "resource_id": existing["resource_id"],
                "booking_date": existing["booking_date"],
                "period_number": existing["period_number"],
                "class_name": "9th Standard",
                "purpose": "Duplicate booking test",
            },
        )
        self.assertEqual(res.status_code, 409)

    def test_07_ai_assistant_live_queries(self):
        self.assertEqual(self.login("admin", "admin123").status_code, 200)
        q1 = self.client.post("/api/assistant/chat", json={"query": "Which students need attention today?"}).get_json()
        self.assertIn("intervention", q1["answer"].lower())
        q2 = self.client.post("/api/assistant/chat", json={"query": "How many students are absent today?"}).get_json()
        self.assertIn("absent", q2["answer"].lower())
        q3 = self.client.post("/api/assistant/chat", json={"query": "Draft a message to Rahul's parents"}).get_json()
        self.assertIn("rahul", q3["answer"].lower())


if __name__ == "__main__":
    unittest.main(verbosity=2)
