'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Lock,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { ApprovalAction, ProposedPayload, Resource, StaffMember } from '@/lib/types';

interface ApprovalCardProps {
  action: ApprovalAction;
  staff: StaffMember[];
  resources: Resource[];
  onDecision: (
    approvalId: string,
    decision: 'approved' | 'edited_approved' | 'rejected',
    editedPayload?: ProposedPayload
  ) => Promise<void>;
  busy: boolean;
}

export function ApprovalCard({
  action,
  staff,
  resources,
  onDecision,
  busy,
}: ApprovalCardProps) {
  const [editing, setEditing] = useState(false);
  const [subId, setSubId] = useState(action.proposedPayload.substituteTeacherId || '');
  const [resId, setResId] = useState(action.proposedPayload.resourceId || '');
  const [msgDraft, setMsgDraft] = useState(action.proposedPayload.parentMessageDraft || '');

  const isPending = action.status === 'pending';

  const priorityColors: Record<ApprovalAction['priority'], string> = {
    urgent: 'bg-rose-50 text-rose-700 border-rose-200',
    high: 'bg-amber-50 text-amber-700 border-amber-200',
    normal: 'bg-sky-50 text-sky-700 border-sky-200',
  };

  const statusBadge: Record<ApprovalAction['status'], string> = {
    pending: 'bg-amber-50 text-amber-700 border-amber-200',
    approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    edited_approved: 'bg-teal-50 text-teal-700 border-teal-200',
    rejected: 'bg-slate-100 text-slate-600 border-slate-200',
  };

  const handleSaveAndApprove = async () => {
    const selectedTeacher = staff.find((s) => s.id === subId);
    const selectedResource = resources.find((r) => r.id === resId);
    await onDecision(action.id, 'edited_approved', {
      substituteTeacherId: subId || action.proposedPayload.substituteTeacherId,
      substituteTeacherName: selectedTeacher?.name || action.proposedPayload.substituteTeacherName,
      resourceId: resId || action.proposedPayload.resourceId,
      resourceName: selectedResource?.name || action.proposedPayload.resourceName,
      parentMessageDraft: msgDraft,
    });
    setEditing(false);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${priorityColors[action.priority]}`}
            >
              <Sparkles className="h-3 w-3" />
              {action.priority} · {action.actionType.replace('_', ' ')}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusBadge[action.status]}`}
            >
              {action.status.replace('_', ' ')}
            </span>
            {action.privacyCheckPassed && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                Privacy Check Passed
              </span>
            )}
          </div>
          <h3 className="text-base font-semibold text-slate-900">{action.title}</h3>
          <p className="text-sm text-slate-600">{action.summary}</p>
        </div>
      </div>

      {/* Privacy Redactions */}
      {action.privacyRedactions.length > 0 && (
        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
            <Lock className="h-3.5 w-3.5" />
            Privacy Guardrails Applied
          </div>
          <ul className="mt-1 list-disc pl-5 text-xs text-emerald-700">
            {action.privacyRedactions.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Proposed Payload Preview or Editor */}
      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm">
        {editing ? (
          <div className="space-y-3">
            {action.actionType === 'substitution' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Substitute Teacher
                  </label>
                  <select
                    value={subId}
                    onChange={(e) => setSubId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    {staff
                      .filter((s) => s.status !== 'on_leave')
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.subjects.join(', ')})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Assigned Room / Lab
                  </label>
                  <select
                    value={resId}
                    onChange={(e) => setResId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    {resources
                      .filter((r) => r.status !== 'maintenance')
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} (Cap {r.capacity})
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Parent / Guardian Message Draft (Staff-Editable)
              </label>
              <textarea
                rows={3}
                value={msgDraft}
                onChange={(e) => setMsgDraft(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                disabled={busy}
                onClick={handleSaveAndApprove}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                Save Edits & Approve
              </button>
              <button
                disabled={busy}
                onClick={() => setEditing(false)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {action.proposedPayload.substituteTeacherName && (
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                <span className="inline-flex items-center gap-1.5">
                  <UserCheck className="h-4 w-4 text-teal-600" />
                  <strong>Substitute:</strong> {action.proposedPayload.substituteTeacherName}
                </span>
                {action.proposedPayload.resourceName && (
                  <span>
                    <strong>Room/Lab:</strong> {action.proposedPayload.resourceName}
                  </span>
                )}
              </div>
            )}

            {action.proposedPayload.interventionSteps && (
              <div className="text-xs text-slate-700">
                <strong className="text-slate-900">Proposed Support Steps:</strong>
                <ul className="mt-1 list-disc pl-5 text-slate-600">
                  {action.proposedPayload.interventionSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
              </div>
            )}

            {action.proposedPayload.parentMessageDraft && (
              <div className="rounded-md border border-slate-200 bg-white p-2.5">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-sky-700">
                  <MessageSquare className="h-3.5 w-3.5" />
                  Drafted Guardian Notice (Will NOT send without approval)
                </div>
                <p className="text-xs leading-relaxed text-slate-700">
                  “{action.proposedPayload.parentMessageDraft}”
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Action Buttons */}
      {isPending && !editing ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-500">
            Generated by {action.createdBy} · Awaiting human sign-off
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              disabled={busy}
              onClick={() => onDecision(action.id, 'rejected')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <XCircle className="h-3.5 w-3.5 text-rose-600" />
              Dismiss
            </button>
            <button
              disabled={busy}
              onClick={() => setEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <Edit3 className="h-3.5 w-3.5 text-sky-600" />
              Edit & Approve
            </button>
            <button
              disabled={busy}
              onClick={() => onDecision(action.id, 'approved')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Approve & Execute
            </button>
          </div>
        </div>
      ) : !isPending ? (
        <div className="mt-3 text-xs text-slate-500">
          Reviewed by <strong className="text-slate-800">{action.reviewedBy}</strong>
        </div>
      ) : null}
    </div>
  );
}
