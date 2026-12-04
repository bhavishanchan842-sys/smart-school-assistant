import { NextRequest, NextResponse } from 'next/server';
import { filterStateForRole, getSchoolState } from '@/lib/store';
import { Role } from '@/lib/types';

const VALID_ROLES: Role[] = ['admin', 'coordinator', 'teacher', 'counselor'];

export async function GET(request: NextRequest) {
  const roleParam = request.nextUrl.searchParams.get('role') as Role | null;
  const role: Role = roleParam && VALID_ROLES.includes(roleParam) ? roleParam : 'coordinator';

  const state = getSchoolState();
  const filtered = filterStateForRole(state, role);
  return NextResponse.json(filtered);
}
