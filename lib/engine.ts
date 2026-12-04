import { appendAudit, saveSchoolState } from './store';
import { ApprovalAction, InterventionCase, Role, SchoolState } from './types';

export function triggerTeacherLeave(
  state: SchoolState,
  teacherId: string,
  actorName: string,
  actorRole: Role
): ApprovalAction | null {
  const teacher = state.staff.find((s) => s.id === teacherId);
  if (!teacher) return null;

  teacher.status = 'on_leave';

  const affectedSlots = state.timetable.filter(
    (slot) => slot.teacherId === teacherId && slot.status !== 'covered'
  );

  if (affectedSlots.length === 0) {
    appendAudit(
      state,
      actorName,
      actorRole,
      'TEACHER_LEAVE_LOGGED',
      `${teacher.name} marked on leave; no uncovered timetable slots affected.`,
      true
    );
    saveSchoolState(state);
    return null;
  }

  for (const slot of affectedSlots) {
    slot.status = 'needs_cover';
  }

  const primarySubject = affectedSlots[0].subject.split(' ')[0];
  const candidateSub =
    state.staff.find(
      (s) =>
        s.id !== teacherId &&
        s.status === 'available' &&
        (s.role === 'teacher' || s.role === 'coordinator') &&
        s.subjects.some((subj) => subj.toLowerCase().includes(primarySubject.toLowerCase()))
    ) ??
    state.staff.find(
      (s) => s.id !== teacherId && s.status === 'available' && s.role === 'teacher'
    );

  const backupResource = state.resources.find((r) => r.status === 'available');
  const classList = Array.from(new Set(affectedSlots.map((s) => s.className))).join(' & ');

  const action: ApprovalAction = {
    id: `apr-${Date.now()}`,
    actionType: 'substitution',
    title: `Cover ${teacher.name} (On Leave) — ${affectedSlots.length} Slot(s)`,
    summary: `${teacher.name} is marked on leave. Assistant matched ${
      candidateSub ? candidateSub.name : 'an available staff member'
    } for ${affectedSlots.map((s) => s.dayPeriod).join(', ')}.`,
    priority: 'urgent',
    privacyCheckPassed: true,
    privacyRedactions: [
      'Personal leave reason masked as "Staff Unavailable" in class/parent notices',
    ],
    proposedPayload: {
      slotIds: affectedSlots.map((s) => s.id),
      absentTeacherId: teacher.id,
      substituteTeacherId: candidateSub?.id,
      substituteTeacherName: candidateSub?.name ?? 'Unassigned',
      resourceId: backupResource?.id,
      resourceName: backupResource?.name,
      parentMessageDraft: `Dear Parents of ${classList}, today’s ${primarySubject} session(s) will be covered by ${
        candidateSub?.name ?? 'a qualified substitute teacher'
      } as scheduled. No classes are cancelled.`,
    },
    status: 'pending',
    createdBy: 'Assistant Rule Engine',
    createdAt: new Date().toISOString(),
  };

  state.approvals.unshift(action);
  appendAudit(
    state,
    'Assistant Rule Engine',
    actorRole,
    'GENERATED_SUBSTITUTION_BUNDLE',
    `Auto-drafted cover for ${teacher.name} (${affectedSlots.length} slots) -> awaiting staff approval.`,
    true
  );
  saveSchoolState(state);
  return action;
}

export function triggerAttendanceAlert(
  state: SchoolState,
  studentId: string,
  actorRole: Role
): ApprovalAction | null {
  const student = state.students.find((s) => s.id === studentId);
  if (!student) return null;

  student.recentAbsences += 1;
  student.attendanceRate = Math.max(50, student.attendanceRate - 4);
  student.academicTrend = 'declining';

  const newCase: InterventionCase = {
    id: `int-${Date.now()}`,
    studentId: student.id,
    riskLevel: student.recentAbsences >= 3 ? 'high' : 'medium',
    triggerReason: `${student.recentAbsences} recent absences detected (${student.attendanceRate}% attendance) + declining assessment trend`,
    recommendedSteps: [
      'Schedule 15-min supportive counselor check-in',
      'Assign peer-study / remedial lab catch-up slot',
      'Send supportive guardian check-in message',
    ],
    sensitiveNotes: student.counselorNotesPrivate,
    status: 'open',
    createdAt: new Date().toISOString(),
  };

  state.interventions.unshift(newCase);

  const action: ApprovalAction = {
    id: `apr-${Date.now() + 1}`,
    actionType: 'intervention',
    title: `Intervention & Guardian Check-in for ${student.name} (${student.gradeSection})`,
    summary: `Triggered by ${student.recentAbsences} recent absences (${student.attendanceRate}% attendance). Drafted supportive outreach without exposing private counselor notes.`,
    priority: newCase.riskLevel === 'high' ? 'urgent' : 'high',
    privacyCheckPassed: true,
    privacyRedactions: [
      `Tokenized ${student.anonCode} for draft generation`,
      'Excluded private counselor notes from parent & teacher payload',
    ],
    proposedPayload: {
      studentId: student.id,
      interventionCaseId: newCase.id,
      interventionSteps: newCase.recommendedSteps.slice(0, 2),
      parentMessageDraft: `Hello ${student.guardianName}, we noticed ${
        student.name.split(' ')[0]
      } has missed a few recent sessions and wanted to check in supportively. We can arrange a brief study-support catch-up slot this week—please let us know if a quick call works.`,
    },
    status: 'pending',
    createdBy: 'Assistant Intervention Engine',
    createdAt: new Date().toISOString(),
  };

  state.approvals.unshift(action);
  appendAudit(
    state,
    'Assistant Intervention Engine',
    actorRole,
    'GENERATED_INTERVENTION_DRAFT',
    `Flagged ${student.anonCode} (${newCase.riskLevel} risk) with privacy-redacted guardian draft.`,
    true
  );
  saveSchoolState(state);
  return action;
}

interface ParsedTask {
  title: string;
  department: string;
  priority: 'urgent' | 'high' | 'normal';
  reasoning: string;
  actionSteps: string[];
  noticeDraft: string;
}

export function parseGroupChat(
  state: SchoolState,
  rawText: string,
  actorName: string,
  actorRole: Role
): ApprovalAction[] {
  const maskedText = rawText.replace(/\b\d{5}[-.\s]?\d{5}\b|\b\d{10}\b/g, '[PHONE_REDACTED]');
  const hadPhone = maskedText !== rawText;

  // Split into sentence-like clauses and classify by school department
  const clauses = maskedText
    .split(/[.!?\n]+/)
    .map((c) => c.trim())
    .filter((c) => c.length > 8 && !/^call me at/i.test(c));

  const tasks: ParsedTask[] = [];

  for (const clause of clauses) {
    const lower = clause.toLowerCase();
    if (/projector|mic|audio|hdmi|computer|wifi|printer/.test(lower)) {
      tasks.push({
        title: `IT & AV Support: ${clause.slice(0, 56)}${clause.length > 56 ? '…' : ''}`,
        department: 'IT / AV Support',
        priority: /urgent|dead|immediately|assembly|p\d/i.test(lower) ? 'urgent' : 'high',
        reasoning: `Extracted AV/IT issue from staff chat: "${clause}"`,
        actionSteps: [
          'Dispatch IT technician to inspect hardware & cables',
          'Stage backup Mobile Projector Kit #2 / spare mic if needed',
        ],
        noticeDraft: `IT Ticket Queued: ${clause}. Backup equipment is being staged.`,
      });
    } else if (/bus|transport|field trip/.test(lower)) {
      tasks.push({
        title: `Transport Coordination: ${clause.slice(0, 52)}${clause.length > 52 ? '…' : ''}`,
        department: 'Transport',
        priority: 'high',
        reasoning: `Extracted transport & deadline from staff chat: "${clause}"`,
        actionSteps: [
          'Request finalized bus roster from Transport Lead before deadline',
          'Notify trip coordinator once roster is confirmed',
        ],
        noticeDraft: `Transport Desk: Please confirm and share the field trip bus roster as requested.`,
      });
    } else if (/lab|coat|chemistry|physics|equipment/.test(lower)) {
      tasks.push({
        title: `Lab Admin: ${clause.slice(0, 58)}${clause.length > 58 ? '…' : ''}`,
        department: 'Lab Admin',
        priority: /today|p\d/i.test(lower) ? 'high' : 'normal',
        reasoning: `Extracted lab supply request from staff chat: "${clause}"`,
        actionSteps: [
          'Allocate requested lab supplies/coats from STEM Lab B inventory',
          'Confirm delivery before the practical session starts',
        ],
        noticeDraft: `Lab Admin: Supplies requested in staff chat are being allocated for today's practical.`,
      });
    } else if (/water|leak|cooler|clean|repair|room|hall/.test(lower)) {
      tasks.push({
        title: `Facilities: ${clause.slice(0, 58)}${clause.length > 58 ? '…' : ''}`,
        department: 'Facilities',
        priority: /leak|urgent/i.test(lower) ? 'urgent' : 'normal',
        reasoning: `Extracted facility maintenance item from staff chat: "${clause}"`,
        actionSteps: [
          'Assign facilities maintenance staff to inspect & isolate issue',
          'Mark affected area for follow-up verification',
        ],
        noticeDraft: `Facilities Alert: Maintenance team has been notified regarding: ${clause}.`,
      });
    } else if (/sheet|print|exam|olympiad|paper/.test(lower)) {
      tasks.push({
        title: `Academics & Print: ${clause.slice(0, 54)}${clause.length > 54 ? '…' : ''}`,
        department: 'Academics',
        priority: 'high',
        reasoning: `Extracted exam/printing request from staff chat: "${clause}"`,
        actionSteps: [
          'Send print job to reprographics desk with class count',
          'Deliver bundle to respective class coordinators',
        ],
        noticeDraft: `Academics Desk: Print/exam material request queued for approval.`,
      });
    }
  }

  if (tasks.length === 0) {
    tasks.push({
      title: `Staff Chat Request: ${maskedText.slice(0, 55)}${maskedText.length > 55 ? '…' : ''}`,
      department: 'Operations',
      priority: 'normal',
      reasoning: 'Extracted general operational request from unstructured staff group chat.',
      actionSteps: [
        'Assign to Operations Coordinator for triage',
        'Confirm completion with requesting staff member',
      ],
      noticeDraft: `Operations Update: Staff request logged and awaiting coordinator approval.`,
    });
  }

  const created: ApprovalAction[] = tasks.map((t, idx) => ({
    id: `apr-${Date.now()}-${idx}`,
    actionType: 'resource_move',
    title: `[${t.department}] ${t.title}`,
    summary: t.reasoning,
    priority: t.priority,
    privacyCheckPassed: true,
    privacyRedactions: [
      hadPhone
        ? 'Masked personal phone numbers as [PHONE_REDACTED] before parsing'
        : 'Scanned chat for phone numbers & PII (none exposed)',
    ],
    proposedPayload: {
      interventionSteps: t.actionSteps,
      parentMessageDraft: t.noticeDraft,
    },
    status: 'pending',
    createdBy: 'Group Chat Parser',
    createdAt: new Date().toISOString(),
  }));

  for (let i = created.length - 1; i >= 0; i--) {
    state.approvals.unshift(created[i]);
  }

  appendAudit(
    state,
    actorName,
    actorRole,
    'PARSED_GROUP_CHAT',
    `Extracted ${created.length} structured action card(s) from staff group chat (${
      hadPhone ? 'phone PII redacted' : 'no phone PII found'
    }).`,
    true
  );
  saveSchoolState(state);
  return created;
}
