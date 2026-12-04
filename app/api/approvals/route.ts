import { NextRequest, NextResponse } from 'next/server';
import { applyApprovalDecision, filterStateForRole, getSchoolState } from '@/lib/store';
import { ProposedPayload, Role } from '@/lib/types';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      approvalId,
      decision,
      reviewerName,
      reviewerRole,
      editedPayload,
    } = body as {
      approvalId: string;
      decision: 'approved' | 'edited_approved' | 'rejected';
      reviewerName: string;
      reviewerRole: Role;
      editedPayload?: ProposedPayload;
    };

    if (!approvalId || !decision) {
      return NextResponse.json({ error: 'approvalId and decision are required' }, { status: 400 });
    }

    const state = getSchoolState();
    const updated = applyApprovalDecision(
      state,
      approvalId,
      decision,
      reviewerName || 'Staff Member',
      reviewerRole || 'coordinator',
      editedPayload
    );

    if (!updated) {
      return NextResponse.json({ error: 'Approval action not found or already resolved' }, { status: 404 });
    }

    return NextResponse.json({
      updated,
      state: filterStateForRole(state, reviewerRole || 'coordinator'),
    });
  } catch {
    return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 });
  }
}
