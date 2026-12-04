import {
  ApprovalAction,
  AuditEntry,
  InterventionCase,
  ProposedPayload,
  Role,
  SchoolState,
} from './types';

export function appendAuditEntry(
  state: SchoolState,
  actor: string,
  actorRole: Role,
  action: string,
  details: string,
  privacyRedacted = true
): void {
  const entry: AuditEntry = {
    id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    actor,
    actorRole,
    action,
    details,
    privacyRedacted,
  };
  state.auditLog.unshift(entry);
}

export function filterStateForRoleView(state: SchoolState, role: Role): SchoolState {
  const canViewSensitive = role === 'counselor' || role === 'admin';
  return {
    ...state,
    students: state.students.map((s) => ({
      ...s,
      counselorNotesPrivate: canViewSensitive
        ? s.counselorNotesPrivate
        : '[REDACTED: Restricted to Counselor & Admin]',
    })),
    interventions: state.interventions.map((inv) => ({
      ...inv,
      sensitiveNotes: canViewSensitive
        ? inv.sensitiveNotes
        : '[REDACTED: Restricted to Counselor & Admin]',
    })),
  };
}

export function applyDecisionToState(
  state: SchoolState,
  approvalId: string,
  decision: 'approved' | 'edited_approved' | 'rejected',
  reviewerName: string,
  reviewerRole: Role,
  editedPayload?: ProposedPayload
): SchoolState {
  const next: SchoolState = JSON.parse(JSON.stringify(state));
  const target = next.approvals.find((a) => a.id === approvalId);
  if (!target || target.status !== 'pending') return next;

  if (editedPayload) {
    target.proposedPayload = {
      ...target.proposedPayload,
      ...editedPayload,
    };
  }

  target.status = decision;
  target.reviewedBy = reviewerName;
  target.reviewedAt = new Date().toISOString();

  if (decision === 'approved' || decision === 'edited_approved') {
    if (target.actionType === 'substitution' && target.proposedPayload.slotIds) {
      for (const slotId of target.proposedPayload.slotIds) {
        const slot = next.timetable.find((t) => t.id === slotId);
        if (slot) {
          slot.substituteTeacherId = target.proposedPayload.substituteTeacherId;
          if (target.proposedPayload.resourceId) {
            slot.resourceId = target.proposedPayload.resourceId;
          }
          slot.status = 'covered';
        }
      }
    }

    if (target.actionType === 'intervention' && target.proposedPayload.interventionCaseId) {
      const inv = next.interventions.find(
        (i) => i.id === target.proposedPayload.interventionCaseId
      );
      if (inv) {
        inv.status = 'active';
      }
    }

    if (target.proposedPayload.parentMessageDraft) {
      const student = target.proposedPayload.studentId
        ? next.students.find((s) => s.id === target.proposedPayload.studentId)
        : undefined;
      next.sentNotices.unshift({
        id: `ntc-${Date.now()}`,
        recipientLabel: student
          ? `${student.guardianName} (Guardian of ${student.name})`
          : target.actionType === 'substitution'
          ? 'Affected Class Guardians'
          : 'Internal Department Dispatch',
        contactMasked: student ? student.guardianContactMasked : 'Class Broadcast (Masked)',
        message: target.proposedPayload.parentMessageDraft,
        approvedBy: `${reviewerName} (${reviewerRole})`,
        sentAt: new Date().toISOString(),
        privacyVerified: target.privacyCheckPassed,
      });
    }
  }

  appendAuditEntry(
    next,
    reviewerName,
    reviewerRole,
    `${decision.toUpperCase()}_${target.actionType.toUpperCase()}`,
    `${target.title}${decision === 'edited_approved' ? ' (with staff edits)' : ''}`,
    target.privacyCheckPassed
  );

  return next;
}

export function reportTeacherLeaveInState(
  state: SchoolState,
  teacherId: string,
  actorName: string,
  actorRole: Role,
  leaveReason?: string
): SchoolState {
  const next: SchoolState = JSON.parse(JSON.stringify(state));
  const teacher = next.staff.find((s) => s.id === teacherId);
  if (!teacher) return next;

  teacher.status = 'on_leave';

  const affectedSlots = next.timetable.filter(
    (slot) => slot.teacherId === teacherId && slot.status !== 'covered'
  );

  if (affectedSlots.length === 0) {
    appendAuditEntry(
      next,
      actorName,
      actorRole,
      'TEACHER_LEAVE_LOGGED',
      `${teacher.name} marked on leave; no uncovered timetable slots affected.`,
      true
    );
    return next;
  }

  for (const slot of affectedSlots) {
    slot.status = 'needs_cover';
  }

  const primarySubject = affectedSlots[0].subject.split(' ')[0];
  const candidateSub =
    next.staff.find(
      (s) =>
        s.id !== teacherId &&
        s.status === 'available' &&
        (s.role === 'teacher' || s.role === 'coordinator') &&
        s.subjects.some((subj) => subj.toLowerCase().includes(primarySubject.toLowerCase()))
    ) ??
    next.staff.find(
      (s) => s.id !== teacherId && s.status === 'available' && s.role === 'teacher'
    );

  const backupResource = next.resources.find((r) => r.status === 'available');
  const classList = Array.from(new Set(affectedSlots.map((s) => s.className))).join(' & ');

  const action: ApprovalAction = {
    id: `apr-${Date.now()}`,
    actionType: 'substitution',
    title: `Cover ${teacher.name} (On Leave) — ${affectedSlots.length} Slot(s)`,
    summary: `${teacher.name} is marked on leave${
      leaveReason ? ' (private reason masked)' : ''
    }. Assistant matched ${candidateSub ? candidateSub.name : 'an available staff member'} for ${affectedSlots
      .map((s) => s.dayPeriod)
      .join(', ')}.`,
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

  next.approvals.unshift(action);
  appendAuditEntry(
    next,
    actorName,
    actorRole,
    'GENERATED_SUBSTITUTION_BUNDLE',
    `Leave reported for ${teacher.name} (${affectedSlots.length} slots) -> queued for staff approval.`,
    true
  );

  return next;
}

export function markAttendanceInState(
  state: SchoolState,
  studentId: string,
  status: 'present' | 'late' | 'absent',
  actorName: string,
  actorRole: Role
): { state: SchoolState; triggeredIntervention: boolean } {
  const next: SchoolState = JSON.parse(JSON.stringify(state));
  const student = next.students.find((s) => s.id === studentId);
  if (!student) return { state: next, triggeredIntervention: false };

  const prevStatus = student.todayStatus;
  student.todayStatus = status;

  if (status === 'absent' && prevStatus !== 'absent') {
    student.recentAbsences += 1;
    student.attendanceRate = Math.max(50, student.attendanceRate - 3);
  } else if (status === 'present' && prevStatus === 'absent') {
    student.recentAbsences = Math.max(0, student.recentAbsences - 1);
    student.attendanceRate = Math.min(100, student.attendanceRate + 2);
  }

  let triggeredIntervention = false;
  const alreadyPending = next.approvals.some(
    (a) => a.status === 'pending' && a.proposedPayload.studentId === student.id
  );

  if ((status === 'absent' || status === 'late') && student.recentAbsences >= 2 && !alreadyPending) {
    triggeredIntervention = true;
    student.academicTrend = 'declining';

    const newCase: InterventionCase = {
      id: `int-${Date.now()}`,
      studentId: student.id,
      riskLevel: student.recentAbsences >= 3 ? 'high' : 'medium',
      triggerReason: `${student.recentAbsences} recent absences detected (${student.attendanceRate}% attendance) after today's ${status} mark`,
      recommendedSteps: [
        'Schedule 15-min supportive counselor check-in',
        'Assign peer-study / remedial lab catch-up slot',
        'Send supportive guardian check-in message',
      ],
      sensitiveNotes: student.counselorNotesPrivate,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    next.interventions.unshift(newCase);

    const action: ApprovalAction = {
      id: `apr-${Date.now() + 1}`,
      actionType: 'intervention',
      title: `Intervention & Guardian Check-in for ${student.name} (${student.gradeSection})`,
      summary: `Triggered by attendance register (${student.recentAbsences} recent absences, ${student.attendanceRate}% rate). Drafted supportive outreach without exposing private counselor notes.`,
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
      createdBy: 'Attendance & Intervention Engine',
      createdAt: new Date().toISOString(),
    };
    next.approvals.unshift(action);
  }

  appendAuditEntry(
    next,
    actorName,
    actorRole,
    'MARKED_ATTENDANCE',
    `Marked ${student.anonCode} as ${status.toUpperCase()}${
      triggeredIntervention ? ' -> auto-drafted intervention card' : ''
    }.`,
    true
  );

  return { state: next, triggeredIntervention };
}

export function toggleResourceInState(
  state: SchoolState,
  resourceId: string,
  actorName: string,
  actorRole: Role
): SchoolState {
  const next: SchoolState = JSON.parse(JSON.stringify(state));
  const res = next.resources.find((r) => r.id === resourceId);
  if (!res) return next;

  res.status = res.status === 'maintenance' ? 'available' : 'maintenance';
  appendAuditEntry(
    next,
    actorName,
    actorRole,
    'UPDATED_RESOURCE_STATUS',
    `${res.name} set to ${res.status.toUpperCase()}.`,
    true
  );
  return next;
}

export function parseGroupChatInState(
  state: SchoolState,
  rawText: string,
  actorName: string,
  actorRole: Role
): { state: SchoolState; createdCount: number } {
  const next: SchoolState = JSON.parse(JSON.stringify(state));
  const maskedText = rawText.replace(/\b\d{5}[-.\s]?\d{5}\b|\b\d{10}\b/g, '[PHONE_REDACTED]');
  const hadPhone = maskedText !== rawText;

  const clauses = maskedText
    .split(/[.!?\n]+/)
    .map((c) => c.trim())
    .filter((c) => c.length > 8 && !/^call me at/i.test(c));

  const tasks: Array<{
    title: string;
    department: string;
    priority: 'urgent' | 'high' | 'normal';
    reasoning: string;
    actionSteps: string[];
    noticeDraft: string;
  }> = [];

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
    next.approvals.unshift(created[i]);
  }

  appendAuditEntry(
    next,
    actorName,
    actorRole,
    'PARSED_GROUP_CHAT',
    `Extracted ${created.length} structured action card(s) from staff group chat (${
      hadPhone ? 'phone PII redacted' : 'no phone PII found'
    }).`,
    true
  );

  return { state: next, createdCount: created.length };
}
