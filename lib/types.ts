export type Role = 'admin' | 'coordinator' | 'teacher' | 'counselor';

export interface StaffMember {
  id: string;
  name: string;
  role: Role;
  subjects: string[];
  department: string;
  status: 'available' | 'on_leave' | 'in_class';
}

export interface Student {
  id: string;
  anonCode: string;
  name: string;
  gradeSection: string;
  guardianName: string;
  guardianContactMasked: string;
  attendanceRate: number;
  recentAbsences: number;
  todayStatus?: 'present' | 'absent' | 'late' | 'unmarked';
  academicTrend: 'stable' | 'declining' | 'improving';
  counselorNotesPrivate: string;
}

export interface Resource {
  id: string;
  name: string;
  type: 'classroom' | 'lab' | 'equipment';
  capacity: number;
  status: 'available' | 'occupied' | 'maintenance';
}

export interface TimetableSlot {
  id: string;
  dayPeriod: string;
  timeLabel: string;
  className: string;
  subject: string;
  teacherId: string;
  resourceId: string;
  substituteTeacherId?: string;
  status: 'scheduled' | 'needs_cover' | 'covered';
}

export interface InterventionCase {
  id: string;
  studentId: string;
  riskLevel: 'low' | 'medium' | 'high';
  triggerReason: string;
  recommendedSteps: string[];
  sensitiveNotes: string;
  status: 'open' | 'active' | 'resolved';
  createdAt: string;
}

export interface ProposedPayload {
  slotIds?: string[];
  absentTeacherId?: string;
  substituteTeacherId?: string;
  substituteTeacherName?: string;
  resourceId?: string;
  resourceName?: string;
  studentId?: string;
  interventionCaseId?: string;
  interventionSteps?: string[];
  parentMessageDraft?: string;
  internalNote?: string;
}

export interface ApprovalAction {
  id: string;
  actionType: 'substitution' | 'parent_msg' | 'resource_move' | 'intervention';
  title: string;
  summary: string;
  priority: 'urgent' | 'high' | 'normal';
  privacyCheckPassed: boolean;
  privacyRedactions: string[];
  proposedPayload: ProposedPayload;
  status: 'pending' | 'approved' | 'edited_approved' | 'rejected';
  createdBy: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorRole: Role;
  action: string;
  details: string;
  privacyRedacted: boolean;
}

export interface SentNotice {
  id: string;
  recipientLabel: string;
  contactMasked: string;
  message: string;
  approvedBy: string;
  sentAt: string;
  privacyVerified: boolean;
}

export interface SchoolState {
  staff: StaffMember[];
  students: Student[];
  resources: Resource[];
  timetable: TimetableSlot[];
  interventions: InterventionCase[];
  approvals: ApprovalAction[];
  sentNotices: SentNotice[];
  auditLog: AuditEntry[];
}
