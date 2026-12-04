'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  EyeOff,
  History,
  Lock,
  MessageSquareText,
  RotateCcw,
  Shield,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { ProposedPayload, Role, SchoolState } from '@/lib/types';
import { ApprovalCard } from './ApprovalCard';

type Tab = 'approvals' | 'timetable' | 'interventions' | 'parser' | 'audit';

const ROLE_META: Record<Role, { label: string; user: string; accessDesc: string }> = {
  coordinator: {
    label: 'Coordinator',
    user: 'Dr. Meera Nair',
    accessDesc: 'Approves substitutions & resources; counselor notes masked',
  },
  teacher: {
    label: 'Teacher',
    user: 'Ms. Ananya Verma',
    accessDesc: 'Views schedule & general support; counselor notes masked',
  },
  counselor: {
    label: 'Counselor',
    user: 'Ms. Priya Kulkarni',
    accessDesc: 'Full access to confidential student welfare notes',
  },
  admin: {
    label: 'Principal / Admin',
    user: 'Mr. Vikram Rao',
    accessDesc: 'Full oversight, approvals, and audit governance',
  },
};

export function CommandCenter() {
  const [role, setRole] = useState<Role>('coordinator');
  const [tab, setTab] = useState<Tab>('approvals');
  const [state, setState] = useState<SchoolState | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const fetchState = useCallback(async (activeRole: Role) => {
    const res = await fetch(`/api/state?role=${activeRole}`, { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as SchoolState;
      setState(data);
    }
  }, []);

  useEffect(() => {
    fetchState(role);
  }, [role, fetchState]);

  const handleDecision = async (
    approvalId: string,
    decision: 'approved' | 'edited_approved' | 'rejected',
    editedPayload?: ProposedPayload
  ) => {
    setBusy(true);
    try {
      const res = await fetch('/api/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approvalId,
          decision,
          reviewerName: ROLE_META[role].user,
          reviewerRole: role,
          editedPayload,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setState(data.state);
        showToast(
          decision === 'rejected'
            ? 'Action dismissed and logged.'
            : 'Action approved, executed, and logged!'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSimulate = async (
    type: 'teacher_leave' | 'attendance_alert' | 'reset',
    targetId?: string
  ) => {
    setBusy(true);
    try {
      const res = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          targetId,
          actorName: ROLE_META[role].user,
          actorRole: role,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setState(data.state);
        if (type === 'reset') showToast('Demo state reset to morning baseline.');
        if (type === 'teacher_leave') {
          setTab('approvals');
          showToast('Teacher leave simulated -> Substitution bundle queued for approval!');
        }
        if (type === 'attendance_alert') {
          setTab('approvals');
          showToast('Attendance drop simulated -> Privacy-safe intervention queued!');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleParseChat = async () => {
    if (!chatInput.trim()) {
      showToast('Please paste a staff message or load a sample.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/parse-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: chatInput,
          actorName: ROLE_META[role].user,
          actorRole: role,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setState(data.state);
        setTab('approvals');
        showToast(
          `Extracted ${data.createdCount} action card(s) into the Approval Queue!`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  if (!state) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
        Loading School Command Center...
      </div>
    );
  }

  const pendingApprovals = state.approvals.filter((a) => a.status === 'pending');
  const resolvedApprovals = state.approvals.filter((a) => a.status !== 'pending');
  const uncoveredCount = state.timetable.filter((t) => t.status === 'needs_cover').length;
  const openInterventions = state.interventions.filter((i) => i.status !== 'resolved').length;
  const estMinutesSaved = 18 + resolvedApprovals.length * 14;

  const staffNameById = (id?: string) =>
    state.staff.find((s) => s.id === id)?.name || 'Unassigned';
  const resourceNameById = (id?: string) =>
    state.resources.find((r) => r.id === id)?.name || 'TBD';
  const studentById = (id: string) => state.students.find((s) => s.id === id);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                  OneDesk <span className="font-semibold text-teal-600">Schools</span>
                </h1>
                <span className="rounded-md bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-teal-700 ring-1 ring-teal-200">
                  Ops
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Fragmented Registers → Clear Actions · 100% Staff Approval &amp; Privacy
              </p>
            </div>
          </div>

          {/* Role Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Active Role:</span>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
              {(Object.keys(ROLE_META) as Role[]).map((r) => (
                <button
                  key={r}
                  onClick={() => setRole(r)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    role === r
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ROLE_META[r].label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Role Banner + Live Demo Simulator Bar */}
        <div className="border-t border-slate-200 bg-slate-50">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 text-xs sm:px-6">
            <div className="flex items-center gap-2 text-slate-700">
              <Lock className="h-3.5 w-3.5 text-teal-600" />
              <span>
                Signed in as <strong>{ROLE_META[role].user}</strong> ({ROLE_META[role].label}) —{' '}
                <span className="text-slate-500">{ROLE_META[role].accessDesc}</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                disabled={busy}
                onClick={() => handleSimulate('teacher_leave', 'stf-4')}
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 font-medium text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Simulate Teacher Leave
              </button>
              <button
                disabled={busy}
                onClick={() => handleSimulate('attendance_alert', 'stu-104')}
                className="inline-flex items-center gap-1.5 rounded-md border border-sky-300 bg-sky-50 px-2.5 py-1 font-medium text-sky-800 transition hover:bg-sky-100 disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Simulate Attendance Drop
              </button>
              <button
                disabled={busy}
                onClick={() => handleSimulate('reset')}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3" />
                Reset Demo
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-lg border border-teal-200 bg-white px-4 py-2.5 text-sm font-medium text-teal-800 shadow-lg">
          {toast}
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* KPI Strip */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Pending Staff Approvals</span>
              <ClipboardList className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{pendingApprovals.length}</div>
            <div className="mt-1 text-xs text-amber-700">Human sign-off required</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Uncovered Classes Today</span>
              <AlertTriangle
                className={`h-4 w-4 ${uncoveredCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}
              />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{uncoveredCount}</div>
            <div className="mt-1 text-xs text-slate-500">
              {uncoveredCount === 0 ? 'All periods covered' : 'Drafted & waiting in queue'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Active Support Cases</span>
              <Users className="h-4 w-4 text-sky-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{openInterventions}</div>
            <div className="mt-1 text-xs text-slate-500">Early-warning interventions</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Est. Admin Time Saved</span>
              <Clock className="h-4 w-4 text-teal-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-teal-700">~{estMinutesSaved} mins</div>
            <div className="mt-1 text-xs text-slate-500">Across registers &amp; parent comms</div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {[
            { id: 'approvals', label: `Approval Queue (${pendingApprovals.length})`, icon: CheckCircle2 },
            { id: 'timetable', label: 'Timetable & Resources', icon: Calendar },
            { id: 'interventions', label: 'Student Interventions', icon: Users },
            { id: 'parser', label: 'Group Chat Parser', icon: MessageSquareText },
            { id: 'audit', label: `Audit Log (${state.auditLog.length})`, icon: History },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id as Tab)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-teal-50 text-teal-800 ring-1 ring-teal-200'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        <div className="mt-6">
          {tab === 'approvals' && (
            <div className="space-y-6">
              <div>
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">
                  Awaiting Staff Approval ({pendingApprovals.length})
                </h2>
                {pendingApprovals.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                    All caught up! Use the <strong>Simulate</strong> buttons above to trigger a new
                    teacher leave or attendance alert.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {pendingApprovals.map((action) => (
                      <ApprovalCard
                        key={action.id}
                        action={action}
                        staff={state.staff}
                        resources={state.resources}
                        onDecision={handleDecision}
                        busy={busy}
                      />
                    ))}
                  </div>
                )}
              </div>

              {resolvedApprovals.length > 0 && (
                <div>
                  <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">
                    Recently Reviewed ({resolvedApprovals.length})
                  </h2>
                  <div className="space-y-4 opacity-90">
                    {resolvedApprovals.map((action) => (
                      <ApprovalCard
                        key={action.id}
                        action={action}
                        staff={state.staff}
                        resources={state.resources}
                        onDecision={handleDecision}
                        busy={busy}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'timetable' && (
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
                <h2 className="mb-4 text-base font-semibold text-slate-900">
                  Today’s Live Timetable &amp; Substitutions
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                        <th className="pb-2.5 pr-4">Period</th>
                        <th className="pb-2.5 pr-4">Class &amp; Subject</th>
                        <th className="pb-2.5 pr-4">Assigned / Cover</th>
                        <th className="pb-2.5 pr-4">Room / Lab</th>
                        <th className="pb-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {state.timetable.map((slot) => (
                        <tr key={slot.id} className="text-slate-700">
                          <td className="py-3 pr-4">
                            <div className="font-medium text-slate-900">{slot.dayPeriod}</div>
                            <div className="text-xs text-slate-500">{slot.timeLabel}</div>
                          </td>
                          <td className="py-3 pr-4">
                            <div className="font-medium text-slate-900">{slot.subject}</div>
                            <div className="text-xs text-slate-500">Class {slot.className}</div>
                          </td>
                          <td className="py-3 pr-4">
                            {slot.substituteTeacherId ? (
                              <div>
                                <div className="font-medium text-teal-700">
                                  {staffNameById(slot.substituteTeacherId)} (Sub)
                                </div>
                                <div className="text-xs text-slate-400 line-through">
                                  {staffNameById(slot.teacherId)}
                                </div>
                              </div>
                            ) : (
                              <span>{staffNameById(slot.teacherId)}</span>
                            )}
                          </td>
                          <td className="py-3 pr-4 text-xs">{resourceNameById(slot.resourceId)}</td>
                          <td className="py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                slot.status === 'needs_cover'
                                  ? 'bg-rose-50 text-rose-700'
                                  : slot.status === 'covered'
                                  ? 'bg-teal-50 text-teal-700'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {slot.status.replace('_', ' ')}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="mb-4 text-base font-semibold text-slate-900">School Resources</h2>
                <div className="space-y-3">
                  {state.resources.map((res) => (
                    <div
                      key={res.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3"
                    >
                      <div>
                        <div className="text-sm font-medium text-slate-900">{res.name}</div>
                        <div className="text-xs text-slate-500">
                          {res.type} · Cap {res.capacity}
                        </div>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          res.status === 'available'
                            ? 'bg-emerald-50 text-emerald-700'
                            : res.status === 'maintenance'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {res.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'interventions' && (
            <div className="grid gap-4 md:grid-cols-2">
              {state.interventions.map((inv) => {
                const student = studentById(inv.studentId);
                const isRedacted = inv.sensitiveNotes.startsWith('[REDACTED');
                return (
                  <div
                    key={inv.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                              inv.riskLevel === 'high'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {inv.riskLevel} risk
                          </span>
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
                            {inv.status}
                          </span>
                        </div>
                        <h3 className="mt-2 text-base font-semibold text-slate-900">
                          {student?.name} ({student?.gradeSection}) ·{' '}
                          <span className="text-xs font-normal text-slate-500">
                            {student?.anonCode}
                          </span>
                        </h3>
                      </div>
                      <div className="text-right text-xs text-slate-500">
                        <div>Attendance: {student?.attendanceRate}%</div>
                        <div>Recent absences: {student?.recentAbsences}</div>
                      </div>
                    </div>

                    <p className="mt-2 text-sm text-slate-700">{inv.triggerReason}</p>

                    <div className="mt-3">
                      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Recommended Support Steps
                      </div>
                      <ul className="mt-1 list-disc pl-5 text-xs text-slate-600">
                        {inv.recommendedSteps.map((s, idx) => (
                          <li key={idx}>{s}</li>
                        ))}
                      </ul>
                    </div>

                    <div
                      className={`mt-4 rounded-lg border p-3 text-xs ${
                        isRedacted
                          ? 'border-slate-200 bg-slate-50 text-slate-500'
                          : 'border-amber-200 bg-amber-50 text-amber-900'
                      }`}
                    >
                      <div className="mb-1 flex items-center gap-1.5 font-semibold">
                        {isRedacted ? (
                          <EyeOff className="h-3.5 w-3.5 text-slate-500" />
                        ) : (
                          <Lock className="h-3.5 w-3.5 text-amber-700" />
                        )}
                        Counselor Confidential Notes ({ROLE_META[role].label} View)
                      </div>
                      <p>{inv.sensitiveNotes}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'parser' && (
            <div className="max-w-4xl space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Messy Staff Group Chat → Structured Actions
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Paste an unstructured WhatsApp/messaging thread. The assistant redacts phone
                    numbers, extracts department tasks, and routes them to the Approval Queue.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setChatInput(
                        "Hey everyone, projector in Room 204 is completely dead again before P3!! Also transport team please share the bus list for Friday's science museum field trip by 2pm. Oh and 8C needs 6 extra lab coats for chemistry practicals today. Call me at 98450-12345 if urgent."
                      )
                    }
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                  >
                    Sample 1: Facilities &amp; Field Trip
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setChatInput(
                        "Urgent: Auditorium mic batteries are dead for tomorrow's assembly. Also need 40 extra printed math Olympiad sheets for 10A & 10B, and the drinking water cooler on Floor 2 is leaking."
                      )
                    }
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                  >
                    Sample 2: Exam Hall &amp; Audio
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-600">
                  <MessageSquareText className="h-4 w-4 text-emerald-600" />
                  <span>#Staff-Coordination-Group (Unstructured Dump)</span>
                </div>
                <textarea
                  rows={5}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Paste messy staff messages here..."
                  className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <Lock className="h-3.5 w-3.5 text-emerald-600" />
                  Phone numbers &amp; personal contact digits are auto-redacted before parsing.
                </span>
                <button
                  disabled={busy}
                  onClick={handleParseChat}
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-700 disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  Extract Action Cards to Approval Queue
                </button>
              </div>
            </div>
          )}

          {tab === 'audit' && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-base font-semibold text-slate-900">
                Immutable Human Oversight &amp; Privacy Audit Log
              </h2>
              <div className="space-y-3">
                {state.auditLog.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-white px-2 py-0.5 font-mono font-semibold text-teal-700 ring-1 ring-slate-200">
                          {entry.action}
                        </span>
                        <span className="text-slate-700">
                          by <strong>{entry.actor}</strong> ({entry.actorRole})
                        </span>
                        {entry.privacyRedacted && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
                            <Lock className="h-3 w-3" />
                            Privacy-Checked
                          </span>
                        )}
                      </div>
                      <p className="text-slate-600">{entry.details}</p>
                    </div>
                    <span className="font-mono text-slate-500">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
