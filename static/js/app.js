const State = {
  user: null,
  currentView: "dashboard",
  pendingCounts: { interventions: 0, substitutions: 0, messages: 0, resources: 0 },
  chatHistory: [],
  attendanceDraft: [],
};

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function openModal(title, htmlContent) {
  document.getElementById("modal-title").textContent = title;
  document.getElementById("modal-body").innerHTML = htmlContent;
  document.getElementById("modal-backdrop").classList.remove("hidden");
}

function closeModal() {
  document.getElementById("modal-backdrop").classList.add("hidden");
  document.getElementById("modal-body").innerHTML = "";
}

function statusBadge(status) {
  const s = (status || "").toLowerCase();
  if (s.includes("approved") || s === "on track" || s === "present" || s === "submitted" || s === "resolved" || s === "available") {
    return `<span class="badge badge-success">${escapeHtml(status)}</span>`;
  }
  if (s.includes("pending") || s === "late" || s.includes("check-in")) {
    return `<span class="badge badge-warning">${escapeHtml(status)}</span>`;
  }
  if (s.includes("rejected") || s === "absent" || s === "missing" || s.includes("learning support") || s === "high" || s === "on leave") {
    return `<span class="badge badge-danger">${escapeHtml(status)}</span>`;
  }
  return `<span class="badge badge-info">${escapeHtml(status)}</span>`;
}

// ==================== NAVIGATION & SHELL ====================

function getNavItems(role) {
  if (role === "parent") {
    return [
      { section: "Parent Portal" },
      { id: "dashboard", icon: "🏠", label: t("nav_dashboard") },
      { id: "students", icon: "🎓", label: "My Child Profile" },
      { id: "attendance", icon: "📅", label: t("nav_attendance") },
      { id: "timetable", icon: "🕒", label: t("nav_timetable") },
      { id: "messages", icon: "💬", label: t("nav_messages") },
      { id: "assistant", icon: "✨", label: t("nav_assistant") },
    ];
  }
  return [
    { section: "Overview" },
    { id: "dashboard", icon: "📊", label: t("nav_dashboard") },
    { id: "assistant", icon: "✨", label: t("nav_assistant") },
    { section: "Core Modules" },
    { id: "attendance", icon: "✅", label: t("nav_attendance") },
    { id: "timetable", icon: "🗓️", label: t("nav_timetable") },
    { id: "substitution", icon: "🔄", label: t("nav_substitution"), countKey: "substitutions" },
    { id: "interventions", icon: "🧠", label: t("nav_interventions"), countKey: "interventions" },
    { id: "messages", icon: "📩", label: t("nav_messages"), countKey: "messages" },
    { id: "resources", icon: "🏫", label: t("nav_resources"), countKey: "resources" },
    { section: "Directory & Insights" },
    { id: "students", icon: "🎓", label: t("nav_students") },
    { id: "teachers", icon: "👩‍🏫", label: t("nav_teachers") },
    { id: "reports", icon: "📈", label: t("nav_reports") },
    { id: "guide", icon: "🏆", label: t("nav_guide") },
  ];
}

function renderSidebar() {
  const nav = document.getElementById("sidebar-nav");
  const items = getNavItems(State.user.role);
  nav.innerHTML = items
    .map((item) => {
      if (item.section) {
        return `<div class="nav-section-label">${escapeHtml(item.section)}</div>`;
      }
      const cnt = item.countKey ? State.pendingCounts[item.countKey] || 0 : 0;
      const badge = cnt > 0 ? `<span class="nav-count">${cnt}</span>` : "";
      const active = State.currentView === item.id ? "active" : "";
      return `
        <button type="button" class="nav-item ${active}" data-view="${item.id}">
          <span class="nav-item-left"><span>${item.icon}</span><span>${escapeHtml(item.label)}</span></span>
          ${badge}
        </button>
      `;
    })
    .join("");

  nav.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      navigateTo(btn.dataset.view);
      document.getElementById("sidebar").classList.remove("open");
    });
  });
}

async function refreshPendingCounts() {
  if (!State.user || State.user.role === "parent") return;
  try {
    const dash = await API.get("/api/dashboard");
    State.pendingCounts = {
      interventions: dash.kpis.pending_interventions || 0,
      substitutions: dash.kpis.pending_substitutions || 0,
      messages: dash.kpis.pending_messages || 0,
      resources: dash.kpis.pending_resources || 0,
    };
    renderSidebar();
  } catch (_) {}
}

function applyRoleVisibility() {
  const isStaff = State.user && State.user.role !== "parent";
  const isAdmin = State.user && State.user.role === "admin";
  document.querySelectorAll(".staff-only").forEach((el) => el.classList.toggle("hidden", !isStaff));
  document.querySelectorAll(".admin-only").forEach((el) => el.classList.toggle("hidden", !isAdmin));
}

async function navigateTo(view) {
  State.currentView = view;
  renderSidebar();
  const titles = {
    dashboard: ["Dashboard", "Live school metrics & Human-in-the-Loop approvals"],
    students: ["Student Management", "Profiles, attendance trends, marks & support plans"],
    teachers: ["Teacher Management", "Faculty roster, period workload & leave tracking"],
    attendance: ["Smart Attendance System", "Mark daily attendance & auto-detect frequent absences"],
    timetable: ["Smart Timetable Management", "Class/teacher schedules & live conflict detection"],
    substitution: ["Teacher Substitution Assistant", "AI-matched replacement suggestions awaiting Admin approval"],
    interventions: ["AI Student Intervention Assistant", "Explainable early warnings & teacher-approved support plans"],
    messages: ["Parent Communication Assistant", "Bilingual (EN / ಕನ್ನಡ) parent updates with staff approval"],
    resources: ["Smart Resource Management", "Classrooms, labs, projectors & conflict-free bookings"],
    reports: ["School Reports & Audit Log", "Attendance, academic analytics & CSV exports"],
    assistant: ["OneDesk Schools Chat", "Ask natural language questions backed by live school data"],
    guide: ["Hackathon Problem Statement & Demo Guide", "Complete Kannada/English overview & live demo checklist"],
  };
  const [title, sub] = titles[view] || ["OneDesk Schools", ""];
  document.getElementById("page-title").textContent = title;
  document.getElementById("page-subtitle").textContent = sub;

  const container = document.getElementById("main-content");
  container.innerHTML = `<div class="card"><p class="muted">Loading ${escapeHtml(title)}...</p></div>`;

  try {
    switch (view) {
      case "dashboard": await renderDashboard(container); break;
      case "students": await renderStudents(container); break;
      case "teachers": await renderTeachers(container); break;
      case "attendance": await renderAttendance(container); break;
      case "timetable": await renderTimetable(container); break;
      case "substitution": await renderSubstitutions(container); break;
      case "interventions": await renderInterventions(container); break;
      case "messages": await renderMessages(container); break;
      case "resources": await renderResources(container); break;
      case "reports": await renderReports(container); break;
      case "assistant": renderAssistant(container); break;
      case "guide": renderProblemGuide(container); break;
      default: await renderDashboard(container);
    }
  } catch (err) {
    container.innerHTML = `<div class="card"><p class="form-error">Error: ${escapeHtml(err.message)}</p></div>`;
  }
}

// ==================== VIEW: DASHBOARD ====================

async function renderDashboard(container) {
  const data = await API.get("/api/dashboard");

  if (data.role === "parent") {
    const stu = data.student;
    container.innerHTML = `
      <div class="hitl-banner">
        <div>
          <strong>🔒 Parent Privacy Mode Active</strong>
          <div class="muted">You are viewing strictly <strong>${escapeHtml(stu.name)} (${escapeHtml(stu.class_name)})</strong>. Other students' data is isolated.</div>
        </div>
        ${statusBadge(stu.support_status)}
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Child Attendance Rate</div>
          <div class="kpi-value">${data.kpis.attendance_rate}%</div>
          <div class="kpi-sub">${data.kpis.present_days} of ${data.kpis.total_days} recorded days</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Approved School Messages</div>
          <div class="kpi-value">${data.kpis.approved_messages}</div>
          <div class="kpi-sub">Teacher-reviewed notifications</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Active Support Plans</div>
          <div class="kpi-value">${data.kpis.active_support_plans}</div>
          <div class="kpi-sub">Teacher-approved plans</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Roll Number &amp; Class</div>
          <div class="kpi-value" style="font-size:1.35rem;">${escapeHtml(stu.roll_no)}</div>
          <div class="kpi-sub">${escapeHtml(stu.class_name)} • Sec ${escapeHtml(stu.section)}</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3>Recent Attendance</h3></div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${data.attendance
              .map((a) => `<div style="padding:8px 10px; border:1px solid var(--border); border-radius:8px; font-size:0.8rem;"><div>${a.date.slice(5)}</div>${statusBadge(a.status)}</div>`)
              .join("")}
          </div>
        </div>
        <div class="card">
          <div class="card-header"><h3>Marks Progress</h3></div>
          <div id="parent-marks-chart"></div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3>Teacher-Approved Messages for ${escapeHtml(stu.name)}</h3></div>
        ${
          data.messages.length
            ? data.messages
                .map(
                  (m) => `
                <div class="alert-card" style="margin-bottom:10px;">
                  <div class="alert-card-head">
                    <strong>${escapeHtml(m.subject_line)}</strong>
                    ${statusBadge(m.status)}
                  </div>
                  <p>${escapeHtml(m.message_en)}</p>
                  <p class="muted"><strong>ಕನ್ನಡ:</strong> ${escapeHtml(m.message_kn)}</p>
                </div>`
                )
                .join("")
            : `<p class="muted">No approved messages yet.</p>`
        }
      </div>
    `;
    Charts.renderMarksTrajectory(document.getElementById("parent-marks-chart"), data.marks);
    return;
  }

  const k = data.kpis;
  State.pendingCounts = {
    interventions: k.pending_interventions,
    substitutions: k.pending_substitutions,
    messages: k.pending_messages,
    resources: k.pending_resources,
  };
  renderSidebar();

  container.innerHTML = `
    <div class="hitl-banner">
      <div>
        <strong>🛡️ ${escapeHtml(t("hitl_note"))}</strong>
        <div class="muted">${k.total_pending_approvals} item(s) awaiting staff review across Interventions, Substitutions, Parent Drafts, and Resources.</div>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" onclick="navigateTo('interventions')">Review Alerts (${k.pending_interventions})</button>
        <button class="btn btn-outline btn-sm" onclick="navigateTo('substitution')">Substitutions (${k.pending_substitutions})</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Total Students</div>
        <div class="kpi-value">${k.total_students}</div>
        <div class="kpi-sub">Across 8th, 9th &amp; 10th Standard</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Today's Attendance</div>
        <div class="kpi-value">${k.today_attendance_rate}%</div>
        <div class="kpi-sub">Present: ${k.present_today} • Absent: ${k.absent_today} • Late: ${k.late_today}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Faculty Status</div>
        <div class="kpi-value">${k.total_teachers - k.teachers_on_leave}/${k.total_teachers}</div>
        <div class="kpi-sub">${k.teachers_on_leave} teacher(s) on leave today</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Pending Approvals</div>
        <div class="kpi-value" style="color:var(--danger);">${k.total_pending_approvals}</div>
        <div class="kpi-sub">Conflicts detected: ${k.timetable_conflicts}</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3>7-Day School Attendance Trend</h3>
          <span class="badge badge-info">Live DB</span>
        </div>
        <div id="dash-att-chart"></div>
      </div>
      <div class="card">
        <div class="card-header">
          <h3>Student Support Status Distribution</h3>
          <span class="badge badge-purple">Non-Stigmatizing Labels</span>
        </div>
        <div id="dash-support-chart"></div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3>Latest AI Intervention Alerts</h3>
          <button class="btn btn-outline btn-sm" onclick="navigateTo('interventions')">View All</button>
        </div>
        ${
          data.recent_alerts.length
            ? data.recent_alerts
                .map(
                  (a) => `
              <div style="padding:10px 0; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; gap:10px;">
                <div>
                  <strong>${escapeHtml(a.student_name)} (${escapeHtml(a.class_name)})</strong>
                  <div class="muted">${escapeHtml(a.explanation)}</div>
                </div>
                <div style="text-align:right; flex-shrink:0;">
                  ${statusBadge(a.status)}
                </div>
              </div>`
                )
                .join("")
            : `<p class="muted">No active alerts.</p>`
        }
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Human Approval Audit Trail</h3>
          <button class="btn btn-outline btn-sm" onclick="navigateTo('reports')">Full Log</button>
        </div>
        ${
          data.recent_logs.length
            ? data.recent_logs
                .map(
                  (l) => `
              <div style="padding:9px 0; border-bottom:1px solid var(--border); font-size:0.84rem;">
                <strong>${escapeHtml(l.actor_name)}</strong> <span class="badge badge-neutral">${escapeHtml(l.action)}</span>
                <div class="muted">${escapeHtml(l.details)}</div>
              </div>`
                )
                .join("")
            : `<p class="muted">Actions approved by staff appear here for accountability.</p>`
        }
      </div>
    </div>
  `;

  Charts.renderAttendanceTrend(document.getElementById("dash-att-chart"), data.attendance_trend);
  Charts.renderSupportBreakdown(document.getElementById("dash-support-chart"), data.support_breakdown);
}

// ==================== VIEW: STUDENTS ====================

async function renderStudents(container) {
  const isStaff = State.user.role !== "parent";
  const res = await API.get("/api/students");
  let students = res.students || [];

  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-group">
          <input type="text" id="stu-search" placeholder="Search by name or roll no..." />
          ${
            isStaff
              ? `<select id="stu-class-filter">
                  <option value="All">All Classes</option>
                  <option value="8th Standard">8th Standard</option>
                  <option value="9th Standard">9th Standard</option>
                  <option value="10th Standard">10th Standard</option>
                </select>`
              : ""
          }
        </div>
        ${isStaff ? `<button class="btn btn-primary btn-sm" id="add-student-btn">+ Add Student</button>` : ""}
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Roll No</th>
              <th>Student Name</th>
              <th>Class</th>
              <th>Parent</th>
              <th>Attendance</th>
              <th>Avg Marks</th>
              <th>Support Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody id="students-tbody"></tbody>
        </table>
      </div>
    </div>
  `;

  const renderRows = () => {
    const q = (document.getElementById("stu-search").value || "").toLowerCase();
    const cls = document.getElementById("stu-class-filter") ? document.getElementById("stu-class-filter").value : "All";
    const filtered = students.filter((s) => {
      const matchQ = s.name.toLowerCase().includes(q) || s.roll_no.toLowerCase().includes(q);
      const matchC = cls === "All" || s.class_name === cls;
      return matchQ && matchC;
    });
    document.getElementById("students-tbody").innerHTML = filtered
      .map(
        (s) => `
      <tr>
        <td><strong>${escapeHtml(s.roll_no)}</strong></td>
        <td>${escapeHtml(s.name)}</td>
        <td>${escapeHtml(s.class_name)}</td>
        <td>${escapeHtml(s.parent_name)}</td>
        <td>${s.attendance_pct}% <span class="muted">(${s.absent_count} absent)</span></td>
        <td>${s.avg_marks !== null ? s.avg_marks + "%" : "—"}</td>
        <td>${statusBadge(s.support_status)}</td>
        <td><button class="btn btn-outline btn-sm view-stu-btn" data-id="${s.id}">View Profile</button></td>
      </tr>`
      )
      .join("");

    document.querySelectorAll(".view-stu-btn").forEach((btn) => {
      btn.addEventListener("click", () => openStudentProfile(Number(btn.dataset.id)));
    });
  };

  renderRows();
  document.getElementById("stu-search").addEventListener("input", renderRows);
  const clsSel = document.getElementById("stu-class-filter");
  if (clsSel) clsSel.addEventListener("change", renderRows);

  const addBtn = document.getElementById("add-student-btn");
  if (addBtn) {
    addBtn.addEventListener("click", () => {
      openModal(
        "Add New Student",
        `
        <form id="new-stu-form" class="stack-form">
          <div class="grid-2">
            <div class="form-group"><label>Roll No</label><input name="roll_no" placeholder="e.g. 8A-07" required /></div>
            <div class="form-group"><label>Full Name</label><input name="name" placeholder="Student name" required /></div>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Class</label>
              <select name="class_name">
                <option>8th Standard</option>
                <option>9th Standard</option>
                <option>10th Standard</option>
              </select>
            </div>
            <div class="form-group"><label>Parent Name</label><input name="parent_name" placeholder="Parent / Guardian" required /></div>
          </div>
          <div class="grid-2">
            <div class="form-group"><label>Parent Phone</label><input name="parent_phone" placeholder="98xxxxxxxx" /></div>
            <div class="form-group"><label>Parent Email</label><input name="parent_email" placeholder="parent@mail.com" /></div>
          </div>
          <button type="submit" class="btn btn-primary">Save Student</button>
        </form>
      `
      );
      document.getElementById("new-stu-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await API.post("/api/students", Object.fromEntries(fd.entries()));
        closeModal();
        showToast("Student added successfully", "success");
        await renderStudents(container);
      });
    });
  }
}

async function openStudentProfile(studentId) {
  const data = await API.get(`/api/students/${studentId}`);
  const stu = data.student;
  const isStaff = State.user.role !== "parent";

  openModal(
    `${stu.name} — ${stu.class_name} (${stu.roll_no})`,
    `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
      <div><strong>Parent:</strong> ${escapeHtml(stu.parent_name)} (${escapeHtml(stu.parent_phone || "N/A")})</div>
      ${statusBadge(stu.support_status)}
    </div>

    <div class="card" style="padding:14px;">
      <h4 style="margin-bottom:8px;">Marks Trajectory</h4>
      <div id="modal-marks-traj"></div>
      ${
        isStaff
          ? `<form id="quick-mark-form" style="display:flex; gap:8px; flex-wrap:wrap; margin-top:12px; padding-top:10px; border-top:1px solid var(--border);">
              <input name="subject" placeholder="Subject (e.g. Mathematics)" required style="flex:1; min-width:120px; padding:6px 10px; border:1px solid var(--border-strong); border-radius:6px;" />
              <input name="exam_name" placeholder="Exam (e.g. Fourth Test)" required style="flex:1; min-width:120px; padding:6px 10px; border:1px solid var(--border-strong); border-radius:6px;" />
              <input name="score" type="number" min="0" max="100" placeholder="Score" required style="width:90px; padding:6px 10px; border:1px solid var(--border-strong); border-radius:6px;" />
              <button type="submit" class="btn btn-primary btn-sm">+ Record Score</button>
            </form>`
          : ""
      }
    </div>

    <div class="card" style="padding:14px;">
      <h4 style="margin-bottom:8px;">Recent Attendance (Last 15 Days)</h4>
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        ${data.attendance
          .map((a) => `<span class="badge ${a.status === "Present" ? "badge-success" : a.status === "Absent" ? "badge-danger" : "badge-warning"}">${a.date.slice(5)}: ${a.status}</span>`)
          .join("")}
      </div>
    </div>

    <div class="card" style="padding:14px;">
      <h4 style="margin-bottom:8px;">Homework Submissions</h4>
      ${
        data.homework.length
          ? data.homework
              .map((h) => `<div style="display:flex; justify-content:space-between; padding:5px 0;"><span>${escapeHtml(h.subject)}: ${escapeHtml(h.title)}</span>${statusBadge(h.status)}</div>`)
              .join("")
          : `<p class="muted">No homework entries recorded.</p>`
      }
    </div>
  `
  );
  Charts.renderMarksTrajectory(document.getElementById("modal-marks-traj"), data.marks);

  const qmForm = document.getElementById("quick-mark-form");
  if (qmForm) {
    qmForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const res = await API.post("/api/marks", {
        student_id: studentId,
        subject: fd.get("subject"),
        exam_name: fd.get("exam_name"),
        score: Number(fd.get("score")),
      });
      showToast(
        res.new_ai_alerts > 0
          ? `Marks saved! AI flagged ${res.new_ai_alerts} new support alert for teacher review.`
          : "Marks recorded!",
        res.new_ai_alerts > 0 ? "warning" : "success"
      );
      await refreshPendingCounts();
      await openStudentProfile(studentId);
    });
  }
}

// ==================== VIEW: TEACHERS ====================

async function renderTeachers(container) {
  const res = await API.get("/api/teachers");
  const teachers = res.teachers || [];

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3>Faculty Roster &amp; Today's Workload (${escapeHtml(res.today_day)})</h3>
        ${State.user.role === "admin" ? `<button class="btn btn-primary btn-sm" id="add-teacher-btn">+ Add Teacher</button>` : ""}
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Teacher</th>
              <th>Primary / Secondary Subject</th>
              <th>Today's Workload</th>
              <th>Status</th>
              <th>Leave Action (Triggers Substitution AI)</th>
            </tr>
          </thead>
          <tbody>
            ${teachers
              .map((t) => {
                const pct = Math.min(100, Math.round((t.today_periods / t.max_periods_per_day) * 100));
                return `
              <tr>
                <td><strong>${escapeHtml(t.employee_code)}</strong></td>
                <td>
                  <strong>${escapeHtml(t.name)}</strong>
                  <div class="muted">${escapeHtml(t.class_assigned || "Subject Faculty")}</div>
                </td>
                <td>${escapeHtml(t.primary_subject)} <span class="muted">/ ${escapeHtml(t.secondary_subject || "—")}</span></td>
                <td style="min-width:150px;">
                  <div style="font-size:0.8rem; margin-bottom:4px;">${t.today_periods} / ${t.max_periods_per_day} periods</div>
                  <div class="progress-track"><div class="progress-fill" style="width:${pct}%;"></div></div>
                </td>
                <td>${t.is_on_leave ? statusBadge("On Leave") : statusBadge("Available")}</td>
                <td>
                  <button class="btn btn-sm ${t.is_on_leave ? "btn-success" : "btn-outline"} toggle-leave-btn"
                          data-id="${t.id}" data-leave="${t.is_on_leave ? "1" : "0"}">
                    ${t.is_on_leave ? "Mark Available" : "Mark On Leave"}
                  </button>
                </td>
              </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.querySelectorAll(".toggle-leave-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      const currentlyOnLeave = btn.dataset.leave === "1";
      const resLeave = await API.post(`/api/teachers/${id}/leave`, {
        is_on_leave: !currentlyOnLeave,
        leave_reason: "Leave recorded by staff",
      });
      if (!currentlyOnLeave && resLeave.generated_substitutions > 0) {
        showToast(
          `Teacher marked on leave. AI generated ${resLeave.generated_substitutions} substitute suggestion(s) for Admin Approval!`,
          "warning"
        );
      } else {
        showToast("Teacher availability updated.", "success");
      }
      await refreshPendingCounts();
      await renderTeachers(container);
    });
  });

  const addTeacherBtn = document.getElementById("add-teacher-btn");
  if (addTeacherBtn) {
    addTeacherBtn.addEventListener("click", () => {
      openModal(
        "Add Faculty Member",
        `
        <form id="new-teacher-form" class="stack-form">
          <div class="grid-2">
            <div class="form-group"><label>Employee Code</label><input name="employee_code" placeholder="T-107" required /></div>
            <div class="form-group"><label>Full Name</label><input name="name" placeholder="Mrs. Anita Hegde" required /></div>
          </div>
          <div class="grid-2">
            <div class="form-group"><label>Primary Subject</label><input name="primary_subject" placeholder="Mathematics" required /></div>
            <div class="form-group"><label>Secondary Subject</label><input name="secondary_subject" placeholder="Science" /></div>
          </div>
          <div class="grid-2">
            <div class="form-group"><label>Class Assigned</label><input name="class_assigned" placeholder="Optional" /></div>
            <div class="form-group"><label>Max Periods/Day</label><input name="max_periods_per_day" type="number" value="6" /></div>
          </div>
          <button type="submit" class="btn btn-primary">Save Teacher</button>
        </form>
      `
      );
      document.getElementById("new-teacher-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await API.post("/api/teachers", Object.fromEntries(fd.entries()));
        closeModal();
        showToast("Teacher added successfully", "success");
        await renderTeachers(container);
      });
    });
  }
}

// ==================== VIEW: ATTENDANCE (MODULE 1) ====================

async function renderAttendance(container) {
  if (State.user.role === "parent") {
    const res = await API.get("/api/attendance");
    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Child Attendance History</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Status</th><th>Marked By</th><th>Notes</th></tr></thead>
            <tbody>
              ${res.records
                .map(
                  (r) => `<tr><td>${r.date}</td><td>${statusBadge(r.status)}</td><td>${escapeHtml(r.marked_by)}</td><td>${escapeHtml(r.notes || "—")}</td></tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
    return;
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-group">
          <label><strong>Date:</strong> <input type="date" id="att-date" value="${todayStr}" /></label>
          <label><strong>Class:</strong>
            <select id="att-class">
              <option value="8th Standard">8th Standard</option>
              <option value="9th Standard">9th Standard</option>
              <option value="10th Standard">10th Standard</option>
              <option value="All">All Classes</option>
            </select>
          </label>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-outline btn-sm" id="mark-all-present-btn">Mark All Present</button>
          <button type="button" class="btn btn-primary" id="save-att-btn">Save Attendance &amp; Run AI Check</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Roll No</th>
              <th>Student</th>
              <th>Class</th>
              <th>Support Status</th>
              <th>Attendance</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody id="att-tbody"></tbody>
        </table>
      </div>
    </div>
  `;

  async function loadSheet() {
    const d = document.getElementById("att-date").value;
    const c = document.getElementById("att-class").value;
    const data = await API.get(`/api/attendance?date=${encodeURIComponent(d)}&class_name=${encodeURIComponent(c)}`);
    State.attendanceDraft = data.records.map((r) => ({ ...r }));

    const tbody = document.getElementById("att-tbody");
    tbody.innerHTML = State.attendanceDraft
      .map(
        (r, idx) => `
      <tr>
        <td><strong>${escapeHtml(r.roll_no)}</strong></td>
        <td>${escapeHtml(r.name)}</td>
        <td>${escapeHtml(r.class_name)}</td>
        <td>${statusBadge(r.support_status)}</td>
        <td>
          <div class="att-toggle-group" data-idx="${idx}">
            ${["Present", "Absent", "Late"]
              .map(
                (st) => `<button type="button" class="att-pill ${r.status === st ? "active-" + st : ""}" data-status="${st}">${st}</button>`
              )
              .join("")}
          </div>
        </td>
        <td>
          <input type="text" class="att-note-input" data-idx="${idx}" value="${escapeHtml(r.notes || "")}" placeholder="Optional note..." style="padding:6px 10px; border:1px solid var(--border-strong); border-radius:6px; width:100%; min-width:140px;" />
        </td>
      </tr>`
      )
      .join("");

    tbody.querySelectorAll(".att-toggle-group").forEach((grp) => {
      const idx = Number(grp.dataset.idx);
      grp.querySelectorAll(".att-pill").forEach((pill) => {
        pill.addEventListener("click", () => {
          State.attendanceDraft[idx].status = pill.dataset.status;
          grp.querySelectorAll(".att-pill").forEach((p) => {
            p.className = "att-pill" + (p.dataset.status === pill.dataset.status ? ` active-${p.dataset.status}` : "");
          });
        });
      });
    });

    tbody.querySelectorAll(".att-note-input").forEach((inp) => {
      inp.addEventListener("input", () => {
        State.attendanceDraft[Number(inp.dataset.idx)].notes = inp.value;
      });
    });
  }

  await loadSheet();
  document.getElementById("att-date").addEventListener("change", loadSheet);
  document.getElementById("att-class").addEventListener("change", loadSheet);

  document.getElementById("mark-all-present-btn").addEventListener("click", () => {
    State.attendanceDraft.forEach((r) => (r.status = "Present"));
    document.querySelectorAll(".att-toggle-group").forEach((grp) => {
      grp.querySelectorAll(".att-pill").forEach((p) => {
        p.className = "att-pill" + (p.dataset.status === "Present" ? " active-Present" : "");
      });
    });
  });

  document.getElementById("save-att-btn").addEventListener("click", async () => {
    const d = document.getElementById("att-date").value;
    const entries = State.attendanceDraft.map((r) => ({
      student_id: r.student_id,
      status: r.status,
      notes: r.notes || "",
    }));
    const res = await API.post("/api/attendance", { date: d, entries });
    showToast(
      res.new_ai_alerts > 0
        ? `Attendance saved! AI generated ${res.new_ai_alerts} new attendance alert(s) for teacher review.`
        : "Attendance saved successfully.",
      res.new_ai_alerts > 0 ? "warning" : "success"
    );
    await refreshPendingCounts();
    await loadSheet();
  });
}

// ==================== VIEW: TIMETABLE (MODULE 2) ====================

async function renderTimetable(container) {
  const isStaff = State.user.role !== "parent";
  const teachersData = isStaff ? await API.get("/api/teachers") : { teachers: [] };
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const todayDay = new Date().toLocaleDateString("en-US", { weekday: "long" });
  const defaultDay = days.includes(todayDay) ? todayDay : "Monday";

  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-group">
          ${
            isStaff
              ? `<select id="tt-class">
                  <option value="8th Standard">8th Standard</option>
                  <option value="9th Standard">9th Standard</option>
                  <option value="10th Standard">10th Standard</option>
                  <option value="All">All Classes</option>
                </select>`
              : ""
          }
          <select id="tt-day">
            ${days.map((d) => `<option value="${d}" ${d === defaultDay ? "selected" : ""}>${d}</option>`).join("")}
          </select>
          ${
            isStaff
              ? `<select id="tt-teacher">
                  <option value="All">All Teachers</option>
                  ${teachersData.teachers.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join("")}
                </select>`
              : ""
          }
        </div>
        ${State.user.role === "admin" ? `<button class="btn btn-primary btn-sm" id="add-tt-btn">+ Add Period Slot</button>` : ""}
      </div>
    </div>

    <div id="tt-conflicts-box"></div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Class</th>
              <th>Period</th>
              <th>Time</th>
              <th>Subject</th>
              <th>Assigned Teacher</th>
              <th>Room</th>
              <th>Substitution Status</th>
            </tr>
          </thead>
          <tbody id="tt-tbody"></tbody>
        </table>
      </div>
    </div>
  `;

  async function loadSchedule() {
    const cls = document.getElementById("tt-class") ? document.getElementById("tt-class").value : "";
    const day = document.getElementById("tt-day").value;
    const tid = document.getElementById("tt-teacher") ? document.getElementById("tt-teacher").value : "All";
    const data = await API.get(
      `/api/timetable?class_name=${encodeURIComponent(cls)}&day=${encodeURIComponent(day)}&teacher_id=${encodeURIComponent(tid)}`
    );

    const cBox = document.getElementById("tt-conflicts-box");
    if (isStaff && data.conflicts && data.conflicts.length > 0) {
      cBox.innerHTML = `
        <div class="alert-card sev-High">
          <div class="alert-card-head">
            <strong>⚠️ Timetable Conflict Detection (${data.conflicts.length} issue(s) found)</strong>
            <span class="badge badge-danger">Needs Attention</span>
          </div>
          ${data.conflicts
            .map(
              (c) => `
            <div style="font-size:0.86rem; padding-top:6px; border-top:1px solid var(--border);">
              <strong>[${escapeHtml(c.type)}]</strong> ${escapeHtml(c.day)} Period ${c.period}: ${escapeHtml(c.details)}
              <div class="muted">💡 ${escapeHtml(c.suggestion)}</div>
            </div>`
            )
            .join("")}
        </div>
      `;
    } else if (isStaff) {
      cBox.innerHTML = `<div class="hitl-banner"><span>✅ No timetable room or teacher double-booking conflicts detected.</span></div>`;
    }

    document.getElementById("tt-tbody").innerHTML = data.slots
      .map((s) => {
        let subCol = `<span class="badge badge-success">Regular Schedule</span>`;
        if (s.substitute_teacher_name) {
          subCol = `<span class="badge badge-purple">Sub: ${escapeHtml(s.substitute_teacher_name)}</span>`;
        } else if (s.teacher_on_leave) {
          subCol = `<span class="badge badge-warning">Teacher On Leave — Needs Approval</span>`;
        }
        return `
          <tr>
            <td><strong>${escapeHtml(s.class_name)}</strong></td>
            <td>Period ${s.period_number}</td>
            <td>${escapeHtml(s.time_slot)}</td>
            <td><strong>${escapeHtml(s.subject)}</strong></td>
            <td>${escapeHtml(s.teacher_name)}</td>
            <td>${escapeHtml(s.room_name)}</td>
            <td>${subCol}</td>
          </tr>
        `;
      })
      .join("");
  }

  await loadSchedule();
  ["tt-class", "tt-day", "tt-teacher"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("change", loadSchedule);
  });

  const addTtBtn = document.getElementById("add-tt-btn");
  if (addTtBtn) {
    addTtBtn.addEventListener("click", () => {
      openModal(
        "Add Timetable Period Slot",
        `
        <form id="new-tt-form" class="stack-form">
          <div class="grid-2">
            <div class="form-group">
              <label>Class</label>
              <select name="class_name">
                <option>8th Standard</option><option>9th Standard</option><option>10th Standard</option>
              </select>
            </div>
            <div class="form-group">
              <label>Day</label>
              <select name="day_of_week">
                ${days.map((d) => `<option ${d === defaultDay ? "selected" : ""}>${d}</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Period Number (1-6)</label>
              <input name="period_number" type="number" min="1" max="6" value="1" required />
            </div>
            <div class="form-group"><label>Subject</label><input name="subject" placeholder="e.g. Science" required /></div>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Teacher</label>
              <select name="teacher_id">
                ${teachersData.teachers.map((t) => `<option value="${t.id}">${escapeHtml(t.name)} (${escapeHtml(t.primary_subject)})</option>`).join("")}
              </select>
            </div>
            <div class="form-group"><label>Room</label><input name="room_name" value="Room 101" required /></div>
          </div>
          <button type="submit" class="btn btn-primary">Add Slot &amp; Check Conflicts</button>
        </form>
      `
      );
      document.getElementById("new-tt-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const res = await API.post("/api/timetable", Object.fromEntries(fd.entries()));
        closeModal();
        showToast(
          res.conflicts.length ? `Slot added — ${res.conflicts.length} conflict(s) detected!` : "Timetable slot added cleanly.",
          res.conflicts.length ? "warning" : "success"
        );
        await loadSchedule();
      });
    });
  }
}

// ==================== VIEW: SUBSTITUTION ASSISTANT (MODULE 3) ====================

async function renderSubstitutions(container) {
  const data = await API.get("/api/substitutions");
  const subs = data.substitutions || [];
  const avail = data.available_teachers || [];
  const isAdmin = State.user.role === "admin";

  container.innerHTML = `
    <div class="hitl-banner">
      <div>
        <strong>🔄 AI Teacher Substitution Assistant</strong>
        <div class="muted">Identifies uncovered periods when a teacher takes leave, checks subject match &amp; workload, and awaits Admin approval before updating the timetable.</div>
      </div>
      <button class="btn btn-outline btn-sm" onclick="navigateTo('teachers')">Manage Teacher Leave</button>
    </div>

    ${
      subs.length
        ? subs
            .map(
              (s) => `
          <div class="alert-card ${s.status === "Pending" ? "sev-Medium" : "sev-Low"}">
            <div class="alert-card-head">
              <div>
                <strong>${escapeHtml(s.class_name)} — Period ${s.period_number} (${escapeHtml(s.time_slot)}) • ${escapeHtml(s.subject)}</strong>
                <div class="muted">Absent Teacher: <strong>${escapeHtml(s.absent_teacher_name)}</strong> • Date: ${escapeHtml(s.date)} (${escapeHtml(s.day_of_week)})</div>
              </div>
              ${statusBadge(s.status)}
            </div>
            <div style="background:var(--bg-subtle); padding:10px 12px; border-radius:8px; font-size:0.86rem;">
              <div><strong>🤖 Explainable AI Recommendation:</strong> ${escapeHtml(s.ai_reason)}</div>
              <div class="muted" style="margin-top:4px;">Workload Check: ${escapeHtml(s.workload_summary || "Checked")}</div>
            </div>
            ${
              s.status === "Pending" && isAdmin
                ? `<div class="approval-actions">
                    <label style="font-size:0.82rem; font-weight:600;">Substitute Teacher:
                      <select class="sub-override-select" data-id="${s.id}" style="margin-left:6px; padding:6px 10px; border:1px solid var(--border-strong); border-radius:6px;">
                        ${avail
                          .map(
                            (t) => `<option value="${t.id}" ${t.id === s.suggested_teacher_id ? "selected" : ""}>${escapeHtml(t.name)} (${escapeHtml(t.primary_subject)})</option>`
                          )
                          .join("")}
                      </select>
                    </label>
                    <button class="btn btn-success btn-sm approve-sub-btn" data-id="${s.id}">✓ Approve &amp; Update Timetable</button>
                    <button class="btn btn-danger btn-sm reject-sub-btn" data-id="${s.id}">✕ Reject</button>
                  </div>`
                : s.status === "Pending"
                ? `<div class="muted">⏳ Awaiting Admin approval.</div>`
                : `<div class="muted">Decision by ${escapeHtml(s.approved_by || "Admin")} • Assigned: <strong>${escapeHtml(s.suggested_teacher_name || "N/A")}</strong></div>`
            }
          </div>`
            )
            .join("")
        : `<div class="card"><p class="muted">No substitution requests currently. Mark a teacher on leave in the Teachers tab to generate AI recommendations.</p></div>`
    }
  `;

  container.querySelectorAll(".approve-sub-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      const sel = container.querySelector(`.sub-override-select[data-id="${id}"]`);
      await API.post(`/api/substitutions/${id}/decision`, {
        decision: "Approved",
        substitute_teacher_id: sel ? Number(sel.value) : null,
      });
      showToast("Substitution approved and Timetable updated!", "success");
      await refreshPendingCounts();
      await renderSubstitutions(container);
    });
  });

  container.querySelectorAll(".reject-sub-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      await API.post(`/api/substitutions/${id}/decision`, { decision: "Rejected" });
      showToast("Substitution suggestion rejected.", "info");
      await refreshPendingCounts();
      await renderSubstitutions(container);
    });
  });
}

// ==================== VIEW: AI INTERVENTIONS (MODULE 5) ====================

async function renderInterventions(container) {
  const data = await API.get("/api/interventions");
  const list = data.interventions || [];

  container.innerHTML = `
    <div class="hitl-banner">
      <div>
        <strong>🧠 Early Warning &amp; Student Intervention Assistant</strong>
        <div class="muted">AI explains why each alert was triggered and proposes a supportive plan. Students are never labeled "Weak" or penalized automatically — Teacher/Admin approval is always required.</div>
      </div>
      <button class="btn btn-primary btn-sm" id="run-ai-scan-btn">⚡ Run AI Scan Now</button>
    </div>

    ${
      list.length
        ? list
            .map(
              (item) => `
          <div class="alert-card sev-${escapeHtml(item.severity)}">
            <div class="alert-card-head">
              <div>
                <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:4px;">
                  <span class="badge badge-info">${escapeHtml(item.alert_type)}</span>
                  <span class="badge ${item.severity === "High" ? "badge-danger" : "badge-warning"}">${escapeHtml(item.severity)} Priority</span>
                  ${statusBadge(item.status)}
                </div>
                <strong style="font-size:1rem;">${escapeHtml(item.title)}</strong>
              </div>
              <button class="btn btn-outline btn-sm" onclick="openStudentProfile(${item.student_id})">View Student</button>
            </div>

            <div style="background:var(--bg-subtle); padding:10px 12px; border-radius:8px; font-size:0.87rem;">
              <strong>🔍 Explainable AI Reason:</strong> ${escapeHtml(item.explanation)}
            </div>

            <div>
              <strong style="font-size:0.86rem;">AI Recommended Support Plan (7-Day Review Reminder: ${escapeHtml(item.reminder_date || "Scheduled")}):</strong>
              <ul class="plan-list" style="margin-top:4px;">
                ${(item.recommended_plan || []).map((step) => `<li>${escapeHtml(step)}</li>`).join("")}
              </ul>
            </div>

            ${
              item.status === "Pending Approval"
                ? `<div class="approval-actions">
                    <input type="text" class="int-note-inp" data-id="${item.id}" placeholder="Add teacher observation / plan note..." style="flex:1; min-width:200px; padding:7px 10px; border:1px solid var(--border-strong); border-radius:6px;" />
                    <button class="btn btn-success btn-sm int-decision-btn" data-id="${item.id}" data-decision="Approved">✓ Approve Plan</button>
                    <button class="btn btn-danger btn-sm int-decision-btn" data-id="${item.id}" data-decision="Rejected">✕ Reject</button>
                  </div>`
                : item.status === "Approved"
                ? `<div class="approval-actions">
                    <span class="muted">Approved by ${escapeHtml(item.approved_by || "Staff")} ${item.teacher_notes ? "• Note: " + escapeHtml(item.teacher_notes) : ""}</span>
                    <button class="btn btn-outline btn-sm int-decision-btn" data-id="${item.id}" data-decision="Resolved">✓ Mark Progress Resolved</button>
                  </div>`
                : `<div class="muted">Status: ${escapeHtml(item.status)} by ${escapeHtml(item.approved_by || "Staff")}</div>`
            }
          </div>`
            )
            .join("")
        : `<div class="card"><p class="muted">No student intervention alerts right now.</p></div>`
    }
  `;

  document.getElementById("run-ai-scan-btn").addEventListener("click", async () => {
    const res = await API.post("/api/interventions/scan", {});
    showToast(res.message, "info");
    await refreshPendingCounts();
    await renderInterventions(container);
  });

  container.querySelectorAll(".int-decision-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      const decision = btn.dataset.decision;
      const inp = container.querySelector(`.int-note-inp[data-id="${id}"]`);
      await API.post(`/api/interventions/${id}/decision`, {
        decision,
        teacher_notes: inp ? inp.value : "",
      });
      showToast(`Intervention plan ${decision.toLowerCase()}.`, "success");
      await refreshPendingCounts();
      await renderInterventions(container);
    });
  });
}

// ==================== VIEW: PARENT MESSAGES (MODULE 4) ====================

async function renderMessages(container) {
  const isStaff = State.user.role !== "parent";
  const data = await API.get("/api/messages");
  const msgs = data.messages || [];
  const stuData = isStaff ? await API.get("/api/students") : { students: [] };

  container.innerHTML = `
    <div class="hitl-banner">
      <div>
        <strong>📩 Parent Communication Assistant (English &amp; ಕನ್ನಡ)</strong>
        <div class="muted">${isStaff ? "AI drafts supportive bilingual updates. Teachers/Admins can edit before clicking Approve & Send." : "Showing teacher-approved updates for your child."}</div>
      </div>
      ${isStaff ? `<button class="btn btn-primary btn-sm" id="new-msg-draft-btn">+ Draft AI Parent Message</button>` : ""}
    </div>

    ${
      msgs.length
        ? msgs
            .map(
              (m) => `
          <div class="alert-card ${m.status === "Pending Approval" ? "sev-Medium" : "sev-Low"}">
            <div class="alert-card-head">
              <div>
                <span class="badge badge-info">${escapeHtml(m.message_type)}</span>
                <strong style="margin-left:6px;">${escapeHtml(m.subject_line)}</strong>
                <div class="muted">Student: ${escapeHtml(m.student_name)} (${escapeHtml(m.class_name)}) ${m.parent_name ? "• Parent: " + escapeHtml(m.parent_name) : ""}</div>
              </div>
              ${statusBadge(m.status)}
            </div>

            ${
              m.status === "Pending Approval" && isStaff
                ? `<div class="grid-2">
                    <div class="form-group">
                      <label>English Draft (Editable)</label>
                      <textarea class="msg-edit-en" data-id="${m.id}" rows="3">${escapeHtml(m.message_en)}</textarea>
                    </div>
                    <div class="form-group">
                      <label>Kannada Draft (ಕನ್ನಡ — Editable)</label>
                      <textarea class="msg-edit-kn" data-id="${m.id}" rows="3">${escapeHtml(m.message_kn)}</textarea>
                    </div>
                  </div>
                  <div class="approval-actions">
                    <button class="btn btn-success btn-sm approve-msg-btn" data-id="${m.id}">✓ Approve &amp; Send to Parent</button>
                    <button class="btn btn-danger btn-sm reject-msg-btn" data-id="${m.id}">✕ Reject Draft</button>
                  </div>`
                : `<div class="grid-2">
                    <div><strong>English:</strong><p style="margin-top:4px;">${escapeHtml(m.message_en)}</p></div>
                    <div><strong>ಕನ್ನಡ:</strong><p style="margin-top:4px;">${escapeHtml(m.message_kn)}</p></div>
                  </div>
                  <div class="muted">Drafted by ${escapeHtml(m.drafted_by)} ${m.approved_by ? "• Approved by " + escapeHtml(m.approved_by) : ""}</div>`
            }
          </div>`
            )
            .join("")
        : `<div class="card"><p class="muted">No messages found.</p></div>`
    }
  `;

  if (!isStaff) return;

  container.querySelectorAll(".approve-msg-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      const en = container.querySelector(`.msg-edit-en[data-id="${id}"]`).value;
      const kn = container.querySelector(`.msg-edit-kn[data-id="${id}"]`).value;
      await API.post(`/api/messages/${id}/decision`, {
        decision: "Approved & Sent",
        message_en: en,
        message_kn: kn,
      });
      showToast("Message approved and delivered to Parent Portal!", "success");
      await refreshPendingCounts();
      await renderMessages(container);
    });
  });

  container.querySelectorAll(".reject-msg-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      await API.post(`/api/messages/${id}/decision`, { decision: "Rejected" });
      showToast("Message draft rejected.", "info");
      await refreshPendingCounts();
      await renderMessages(container);
    });
  });

  document.getElementById("new-msg-draft-btn").addEventListener("click", () => {
    openModal(
      "Draft Bilingual Parent Message",
      `
      <form id="new-msg-form" class="stack-form">
        <div class="grid-2">
          <div class="form-group">
            <label>Student</label>
            <select name="student_id">
              ${stuData.students.map((s) => `<option value="${s.id}">${escapeHtml(s.name)} (${escapeHtml(s.class_name)})</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label>Message Type</label>
            <select name="message_type">
              <option value="Attendance">Attendance Update</option>
              <option value="Academic">Exam Marks &amp; Support</option>
              <option value="Homework">Homework Notification</option>
              <option value="PTM">PTM Reminder</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>Key Note / Context (AI generates English &amp; Kannada)</label>
          <input name="topic" placeholder="e.g. Great improvement in Science practicals / PTM on Saturday 10 AM" required />
        </div>
        <button type="submit" class="btn btn-primary">Generate Bilingual Draft for Approval</button>
      </form>
    `
    );
    document.getElementById("new-msg-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await API.post("/api/messages", {
        student_id: Number(fd.get("student_id")),
        message_type: fd.get("message_type"),
        topic: fd.get("topic"),
        topic_kn: fd.get("topic"),
        use_ai_draft: true,
      });
      closeModal();
      showToast("Bilingual draft created and queued for approval!", "success");
      await refreshPendingCounts();
      await renderMessages(container);
    });
  });
}

// ==================== VIEW: RESOURCES (MODULE 6) ====================

async function renderResources(container) {
  const data = await API.get("/api/resources");
  const todayStr = new Date().toISOString().slice(0, 10);
  const isAdmin = State.user.role === "admin";

  container.innerHTML = `
    <div class="grid-3">
      ${data.resources
        .map(
          (r) => `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
            <span class="badge badge-info">${escapeHtml(r.resource_type)}</span>
            ${statusBadge(r.status)}
          </div>
          <strong>${escapeHtml(r.name)}</strong>
          <div class="muted">${escapeHtml(r.location)} • Capacity: ${r.capacity}</div>
        </div>`
        )
        .join("")}
    </div>

    <div class="card">
      <div class="card-header"><h3>Request Resource Booking (With Conflict Detection)</h3></div>
      <form id="booking-form" class="toolbar">
        <div class="toolbar-group" style="flex:1;">
          <select name="resource_id" required>
            ${data.resources.map((r) => `<option value="${r.id}">${escapeHtml(r.name)} (${escapeHtml(r.resource_type)})</option>`).join("")}
          </select>
          <input type="date" name="booking_date" value="${todayStr}" required />
          <select name="period_number" required>
            ${[1, 2, 3, 4, 5, 6].map((p) => `<option value="${p}">Period ${p}</option>`).join("")}
          </select>
          <select name="class_name">
            <option>8th Standard</option><option>9th Standard</option><option>10th Standard</option>
          </select>
          <input type="text" name="purpose" placeholder="Purpose (e.g. Science Demo)" required />
        </div>
        <button type="submit" class="btn btn-primary btn-sm">Request Booking</button>
      </form>
      <p id="booking-conflict-msg" class="form-error hidden" style="margin-top:10px;"></p>
    </div>

    <div class="card">
      <div class="card-header"><h3>Resource Bookings &amp; Admin Confirmation</h3></div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Resource</th><th>Date &amp; Period</th><th>Class</th><th>Purpose</th><th>Requested By</th><th>Status</th><th>Action</th></tr>
          </thead>
          <tbody>
            ${data.bookings
              .map(
                (b) => `
              <tr>
                <td><strong>${escapeHtml(b.resource_name)}</strong><div class="muted">${escapeHtml(b.location)}</div></td>
                <td>${escapeHtml(b.booking_date)} • Period ${b.period_number}</td>
                <td>${escapeHtml(b.class_name)}</td>
                <td>${escapeHtml(b.purpose)}</td>
                <td>${escapeHtml(b.requested_by)}</td>
                <td>${statusBadge(b.status)}</td>
                <td>
                  ${
                    b.status === "Pending Approval" && isAdmin
                      ? `<button class="btn btn-success btn-sm bk-dec-btn" data-id="${b.id}" data-dec="Approved">Approve</button>
                         <button class="btn btn-danger btn-sm bk-dec-btn" data-id="${b.id}" data-dec="Rejected">Reject</button>`
                      : `<span class="muted">${escapeHtml(b.approved_by || "—")}</span>`
                  }
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("booking-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("booking-conflict-msg");
    errEl.classList.add("hidden");
    const fd = new FormData(e.target);
    try {
      await API.post("/api/resources/bookings", Object.fromEntries(fd.entries()));
      showToast("Booking request submitted for Admin confirmation!", "success");
      await refreshPendingCounts();
      await renderResources(container);
    } catch (err) {
      errEl.textContent = "⚠️ " + err.message;
      errEl.classList.remove("hidden");
      showToast(err.message, "error");
    }
  });

  container.querySelectorAll(".bk-dec-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await API.post(`/api/resources/bookings/${btn.dataset.id}/decision`, { decision: btn.dataset.dec });
      showToast(`Resource booking ${btn.dataset.dec.toLowerCase()}.`, "success");
      await refreshPendingCounts();
      await renderResources(container);
    });
  });
}

// ==================== VIEW: REPORTS ====================

async function renderReports(container) {
  const data = await API.get("/api/reports");

  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div>
          <h3>School Academic &amp; Attendance Analytics</h3>
          <p class="muted">Actionable overview with Human-in-the-Loop traceability.</p>
        </div>
        <a href="/api/reports/export" class="btn btn-primary btn-sm" download>⬇ Export CSV Report</a>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h3>Class-wise Attendance Summary</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Class</th><th>Present</th><th>Absent</th><th>Late</th><th>Attendance %</th></tr></thead>
            <tbody>
              ${data.class_attendance
                .map((c) => {
                  const pct = c.total_records ? Math.round((c.present_count / c.total_records) * 100) : 0;
                  return `<tr><td><strong>${escapeHtml(c.class_name)}</strong></td><td>${c.present_count}</td><td>${c.absent_count}</td><td>${c.late_count}</td><td><strong>${pct}%</strong></td></tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3>Subject Performance Averages</h3></div>
        ${data.subject_averages
          .map(
            (s) => `
          <div style="margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; font-size:0.86rem; font-weight:600; margin-bottom:4px;">
              <span>${escapeHtml(s.subject)}</span>
              <span>${s.avg_score}% (${s.exam_entries} tests)</span>
            </div>
            <div class="progress-track"><div class="progress-fill" style="width:${s.avg_score}%; background:${s.avg_score < 65 ? "var(--warning)" : "var(--success)"};"></div></div>
          </div>`
          )
          .join("")}
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h3>Complete Staff Action &amp; Approval Audit Log</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Timestamp</th><th>Actor</th><th>Role</th><th>Action</th><th>Details</th></tr></thead>
          <tbody>
            ${data.audit_logs
              .map(
                (l) => `<tr><td>${escapeHtml(l.created_at)}</td><td><strong>${escapeHtml(l.actor_name)}</strong></td><td>${escapeHtml(l.actor_role)}</td><td><span class="badge badge-neutral">${escapeHtml(l.action)}</span></td><td>${escapeHtml(l.details)}</td></tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// ==================== VIEW: AI CHAT ASSISTANT ====================

function renderAssistant(container) {
  if (State.chatHistory.length === 0) {
    State.chatHistory.push({
      sender: "ai",
      text:
        State.user.role === "parent"
          ? "Hello! Ask me about your child's recent attendance, marks, or approved school messages."
          : "Hello! I am OneDesk Schools Assistant — connected live to your school database. Ask me about student alerts, today's absences, substitute teachers, or parent message drafts.",
      kn:
        State.user.role === "parent"
          ? "ನಮಸ್ಕಾರ! ನಿಮ್ಮ ಮಗುವಿನ ಹಾಜರಾತಿ, ಅಂಕಗಳು ಮತ್ತು ಶಾಲಾ ಸಂದೇಶಗಳ ಬಗ್ಗೆ ಕೇಳಿ."
          : "ನಮಸ್ಕಾರ! ಇಂದಿನ ಗೈರುಹಾಜರಿ, ಪರ್ಯಾಯ ಶಿಕ್ಷಕರು ಅಥವಾ ವಿದ್ಯಾರ್ಥಿ ಬೆಂಬಲದ ಬಗ್ಗೆ ಪ್ರಶ್ನೆ ಕೇಳಿ.",
    });
  }

  const chips =
    State.user.role === "parent"
      ? ["How is my child's attendance and marks?", "Show recent updates"]
      : [
          "Which students need attention today?",
          "How many students are absent today?",
          "Find available substitute teachers",
          "Draft a message to Rahul's parents",
          "Generate weekly attendance report",
        ];

  container.innerHTML = `
    <div class="chat-panel">
      <div class="chat-header">
        <div>
          <strong>OneDesk Schools</strong>
          <div style="font-size:0.78rem; color:#94a3b8;"><span class="chat-status-dot"></span>School Assistant Online • Database-Backed</div>
        </div>
        <span class="badge badge-info">Bilingual EN / ಕನ್ನಡ</span>
      </div>
      <div class="chat-messages" id="chat-messages"></div>
      <div class="chat-chips">
        ${chips.map((c) => `<button type="button" class="chat-chip">${escapeHtml(c)}</button>`).join("")}
      </div>
      <form class="chat-input-bar" id="chat-form">
        <input type="text" id="chat-input" placeholder="Ask your school assistant..." required />
        <button type="submit" class="btn btn-primary">Send</button>
      </form>
    </div>
  `;

  const paintChat = () => {
    const box = document.getElementById("chat-messages");
    box.innerHTML = State.chatHistory
      .map(
        (m) => `
      <div class="chat-bubble ${m.sender}">
        <div>${escapeHtml(m.text)}</div>
        ${m.kn ? `<div class="chat-kn-box"><strong>ಕನ್ನಡ ಸಾರಾಂಶ:</strong> ${escapeHtml(m.kn)}</div>` : ""}
      </div>`
      )
      .join("");
    box.scrollTop = box.scrollHeight;
  };
  paintChat();

  async function sendQuery(q) {
    State.chatHistory.push({ sender: "user", text: q });
    paintChat();
    const res = await API.post("/api/assistant/chat", { query: q });
    State.chatHistory.push({ sender: "ai", text: res.answer, kn: res.kannada_summary });
    paintChat();
    await refreshPendingCounts();
  }

  document.getElementById("chat-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const inp = document.getElementById("chat-input");
    const q = inp.value.trim();
    if (!q) return;
    inp.value = "";
    await sendQuery(q);
  });

  container.querySelectorAll(".chat-chip").forEach((chip) => {
    chip.addEventListener("click", () => sendQuery(chip.textContent));
  });
}

// ==================== VIEW: PROBLEM STATEMENT & DEMO GUIDE ====================

function renderProblemGuide(container) {
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3>🏆 Hackathon Problem Statement &amp; Live Demo Walkthrough</h3>
        <span class="badge badge-info">ಕನ್ನಡ + English</span>
      </div>
      <p style="margin-bottom:10px;">
        <strong>ಮುಖ್ಯ ಉದ್ದೇಶ (Core Goal):</strong> ಶಾಲೆಯ ಎಲ್ಲಾ ಕೆಲಸಗಳನ್ನು ಒಂದೇ Smart System ಮೂಲಕ ನಿರ್ವಹಿಸುವುದು ಮತ್ತು ವಿದ್ಯಾರ್ಥಿಗಳಿಗೆ ಸಮಸ್ಯೆ ಎದುರಾದಾಗ ಶಿಕ್ಷಕರಿಗೆ ಮುಂಚಿತವಾಗಿ ತಿಳಿಸಿ, <strong>Human Approval</strong> ಮೂಲಕ ಸರಿಯಾದ ಕ್ರಮ ತೆಗೆದುಕೊಳ್ಳಲು ಸಹಾಯ ಮಾಡುವುದು.
      </p>
      <div class="grid-3" style="margin-top:14px;">
        <div class="card" style="padding:14px;"><strong>1. Early Warning System</strong><p class="muted">Detects frequent absences, declining marks (85→65→40), and missing homework early.</p></div>
        <div class="card" style="padding:14px;"><strong>2. Explainable AI</strong><p class="muted">Shows exact evidence &amp; reasoning — never labels students "Weak".</p></div>
        <div class="card" style="padding:14px;"><strong>3. Human-in-the-Loop</strong><p class="muted">Without removing staff approval: Teachers &amp; Admins approve every action.</p></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h3>🎬 6-Step Live Hackathon Demo Script</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Step</th><th>Scenario</th><th>What to Show</th><th>Quick Jump</th></tr></thead>
          <tbody>
            <tr><td><strong>Step 1</strong></td><td>Admin Dashboard</td><td>Show Total Students, Today's Attendance %, and Pending Approvals count.</td><td><button class="btn btn-outline btn-sm" onclick="navigateTo('dashboard')">Open Dashboard</button></td></tr>
            <tr><td><strong>Step 2</strong></td><td>Smart Attendance</td><td>Mark a student Absent/Present and watch AI auto-check run instantly.</td><td><button class="btn btn-outline btn-sm" onclick="navigateTo('attendance')">Open Attendance</button></td></tr>
            <tr><td><strong>Step 3</strong></td><td>AI Student Intervention</td><td>Inspect Rahul (4 absences in 10d) &amp; Ananya (Math 85→65→40) with Remedial Plan.</td><td><button class="btn btn-outline btn-sm" onclick="navigateTo('interventions')">Open Interventions</button></td></tr>
            <tr><td><strong>Step 4</strong></td><td>Teacher Substitution</td><td>Mrs. Kavitha Rao is on leave → AI recommends Mr. Suresh Gowda with workload check.</td><td><button class="btn btn-outline btn-sm" onclick="navigateTo('substitution')">Open Substitution</button></td></tr>
            <tr><td><strong>Step 5</strong></td><td>Admin Approval &amp; Parent Draft</td><td>Approve substitution (updates Timetable) &amp; approve bilingual EN/ಕನ್ನಡ Parent Message.</td><td><button class="btn btn-outline btn-sm" onclick="navigateTo('messages')">Open Messages</button></td></tr>
            <tr><td><strong>Step 6</strong></td><td>Privacy Isolation</td><td>Sign out and log in as <strong>Parent (Rahul)</strong> to prove strict child-only access!</td><td><button class="btn btn-outline btn-sm" onclick="document.getElementById('logout-btn').click()">Switch to Parent</button></td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// ==================== AUTH & BOOTSTRAP ====================

function enterApp(user) {
  State.user = user;
  State.chatHistory = [];
  document.getElementById("login-view").classList.add("hidden");
  document.getElementById("app-shell").classList.remove("hidden");
  document.getElementById("user-display-name").textContent = user.full_name;
  document.getElementById("user-role-badge").textContent = user.role;
  document.getElementById("user-avatar").textContent = (user.full_name || "U")[0].toUpperCase();
  applyRoleVisibility();
  renderSidebar();
  navigateTo("dashboard");
}

function exitApp() {
  State.user = null;
  document.getElementById("app-shell").classList.add("hidden");
  document.getElementById("login-view").classList.remove("hidden");
}

async function performLogin(username, password) {
  const errEl = document.getElementById("login-error");
  errEl.classList.add("hidden");
  try {
    const res = await API.post("/api/auth/login", { username, password });
    enterApp(res.user);
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  applyTranslations();

  document.getElementById("login-form").addEventListener("submit", (e) => {
    e.preventDefault();
    performLogin(
      document.getElementById("login-username").value.trim(),
      document.getElementById("login-password").value
    );
  });

  const tabSignIn = document.getElementById("tab-signin-btn");
  const tabRegister = document.getElementById("tab-register-btn");
  const signInPane = document.getElementById("signin-pane");
  const registerPane = document.getElementById("register-pane");

  if (tabSignIn && tabRegister && signInPane && registerPane) {
    tabSignIn.addEventListener("click", () => {
      tabSignIn.classList.add("active");
      tabRegister.classList.remove("active");
      signInPane.classList.remove("hidden");
      registerPane.classList.add("hidden");
    });
    tabRegister.addEventListener("click", () => {
      tabRegister.classList.add("active");
      tabSignIn.classList.remove("active");
      registerPane.classList.remove("hidden");
      signInPane.classList.add("hidden");
    });
  }

  const regForm = document.getElementById("register-form");
  if (regForm) {
    regForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("reg-error");
      errEl.classList.add("hidden");
      try {
        const res = await API.post("/api/auth/register", {
          full_name: document.getElementById("reg-fullname").value.trim(),
          role: document.getElementById("reg-role").value,
          username: document.getElementById("reg-username").value.trim(),
          email: document.getElementById("reg-email").value.trim(),
          phone: document.getElementById("reg-phone").value.trim(),
          password: document.getElementById("reg-password").value,
        });
        showToast("Profile created! Welcome to OneDesk Schools.", "success");
        enterApp(res.user);
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove("hidden");
      }
    });
  }

  document.querySelectorAll(".demo-role-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("login-username").value = btn.dataset.user;
      document.getElementById("login-password").value = btn.dataset.pass;
      performLogin(btn.dataset.user, btn.dataset.pass);
    });
  });

  document.getElementById("logout-btn").addEventListener("click", async () => {
    await API.post("/api/auth/logout", {});
    exitApp();
  });

  document.getElementById("modal-close-btn").addEventListener("click", closeModal);
  document.getElementById("modal-backdrop").addEventListener("click", (e) => {
    if (e.target.id === "modal-backdrop") closeModal();
  });

  document.getElementById("mobile-menu-btn").addEventListener("click", () => {
    document.getElementById("sidebar").classList.add("open");
  });
  document.getElementById("mobile-close-sidebar").addEventListener("click", () => {
    document.getElementById("sidebar").classList.remove("open");
  });

  document.getElementById("open-ai-quick-btn").addEventListener("click", () => navigateTo("assistant"));
  document.getElementById("reset-demo-btn").addEventListener("click", async () => {
    await API.post("/api/demo/reset", {});
    showToast("Demo database reset to initial hackathon scenario!", "success");
    await refreshPendingCounts();
    navigateTo(State.currentView);
  });

  document.getElementById("login-lang-toggle").addEventListener("click", () => toggleLanguage());
  document.getElementById("app-lang-toggle").addEventListener("click", () => {
    toggleLanguage(() => {
      if (State.user) renderSidebar();
    });
  });

  // Auto-restore session if logged in
  try {
    const me = await API.get("/api/auth/me");
    if (me && me.user) enterApp(me.user);
  } catch (_) {}
});
