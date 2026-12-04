import { NextRequest, NextResponse } from 'next/server';
import { triggerAttendanceAlert, triggerTeacherLeave } from '@/lib/engine';
import { filterStateForRole, getSchoolState, resetSchoolState } from '@/lib/store';
import { Role } from '@/lib/types';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { type, targetId, actorName, actorRole } = body as {
      type: 'teacher_leave' | 'attendance_alert' | 'reset';
      targetId?: string;
      actorName?: string;
      actorRole?: Role;
    };

    const role: Role = actorRole || 'coordinator';

    if (type === 'reset') {
      const fresh = resetSchoolState();
      return NextResponse.json({ state: filterStateForRole(fresh, role) });
    }

    const state = getSchoolState();

    if (type === 'teacher_leave' && targetId) {
      triggerTeacherLeave(state, targetId, actorName || 'Dr. Meera Nair', role);
    } else if (type === 'attendance_alert' && targetId) {
      triggerAttendanceAlert(state, targetId, role);
    } else {
      return NextResponse.json({ error: 'Invalid simulation parameters' }, { status: 400 });
    }

    return NextResponse.json({ state: filterStateForRole(state, role) });
  } catch {
    return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 });
  }
}
