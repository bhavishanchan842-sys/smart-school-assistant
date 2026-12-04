import fs from 'fs';
import path from 'path';
import { createInitialSeedState } from './seed';
import { ApprovalAction, AuditEntry, Role, SchoolState } from './types';

const DATA_DIR = path.join(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'school-state.json');

declare global {
  var __schoolState: SchoolState | undefined;
}

export function getSchoolState(): SchoolState {
  if (globalThis.__schoolState) {
    return globalThis.__schoolState;
  }

  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as SchoolState;
      globalThis.__schoolState = parsed;
      return parsed;
    }
  } catch {
    // Fallback to seed state if file is unreadable or corrupt
  }

  const seeded = createInitialSeedState();
  saveSchoolState(seeded);
  return seeded;
}

export function saveSchoolState(state: SchoolState): void {
  globalThis.__schoolState = state;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch {
    // In-memory state still persists for the running server process
  }
}

export function resetSchoolState(): SchoolState {
  const seeded = createInitialSeedState();
  saveSchoolState(seeded);
  return seeded;
}

export function appendAudit(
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

/**
 * Redacts sensitive fields from state based on the active viewer role.
 * Ensures teachers/general staff cannot view private counselor notes.
 */
export function filterStateForRole(state: SchoolState, role: Role): SchoolState {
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

export function applyApprovalDecision(
  state: SchoolState,
  approvalId: string,
  decision: 'approved' | 'edited_approved' | 'rejected',
  reviewerName: string,
  reviewerRole: Role,
  editedPayload?: ApprovalAction['proposedPayload']
): ApprovalAction | null {
  const target = state.approvals.find((a) => a.id === approvalId);
  if (!target || target.status !== 'pending') {
    return null;
  }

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
        const slot = state.timetable.find((t) => t.id === slotId);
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
      const inv = state.interventions.find(
        (i) => i.id === target.proposedPayload.interventionCaseId
      );
      if (inv) {
        inv.status = 'active';
      }
    }
  }

  appendAudit(
    state,
    reviewerName,
    reviewerRole,
    `${decision.toUpperCase()}_${target.actionType.toUpperCase()}`,
    `${target.title}${decision === 'edited_approved' ? ' (with staff edits)' : ''}`,
    target.privacyCheckPassed
  );

  saveSchoolState(state);
  return target;
}
