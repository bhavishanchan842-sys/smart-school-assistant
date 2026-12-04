import { NextRequest, NextResponse } from 'next/server';
import { parseGroupChat } from '@/lib/engine';
import { filterStateForRole, getSchoolState } from '@/lib/store';
import { Role } from '@/lib/types';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { rawText, actorName, actorRole } = body as {
      rawText: string;
      actorName?: string;
      actorRole?: Role;
    };

    if (!rawText || !rawText.trim()) {
      return NextResponse.json({ error: 'rawText is required' }, { status: 400 });
    }

    const role: Role = actorRole || 'coordinator';
    const state = getSchoolState();
    const created = parseGroupChat(state, rawText.trim(), actorName || 'Staff Member', role);

    return NextResponse.json({
      createdCount: created.length,
      state: filterStateForRole(state, role),
    });
  } catch {
    return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 });
  }
}
