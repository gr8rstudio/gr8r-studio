import { getRequestHeaders } from '@tanstack/react-start/server';
import { and, eq, or } from 'drizzle-orm';
import { getAuth } from './auth.server';
import { getDb } from './db.server';
import { projectMembers, projects, workspaceMembers } from '../db/schema';

export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'guest';

export type WorkspaceAccess = {
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
};

export async function requireSession() {
  const session = await getAuth().api.getSession({ headers: getRequestHeaders() });
  if (!session) {
    throw new Error('Authentication required.');
  }
  return session;
}

export async function requireWorkspaceAccess(workspaceId: string): Promise<WorkspaceAccess> {
  const session = await requireSession();
  const [membership] = await getDb()
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, session.user.id)))
    .limit(1);

  if (!membership) {
    throw new Error('Workspace access denied.');
  }

  return { workspaceId, userId: session.user.id, role: membership.role };
}

export function requireWorkspaceWrite(access: WorkspaceAccess): void {
  if (access.role === 'guest') {
    throw new Error('Workspace write access denied.');
  }
}

export function requireWorkspaceAdmin(access: WorkspaceAccess): void {
  if (access.role !== 'owner' && access.role !== 'admin') {
    throw new Error('Workspace administrator access required.');
  }
}

export async function getAccessibleProjectIds(access: WorkspaceAccess): Promise<string[]> {
  const db = getDb();
  if (access.role === 'owner' || access.role === 'admin') {
    const rows = await db.select({ id: projects.id }).from(projects).where(eq(projects.workspaceId, access.workspaceId));
    return rows.map(row => row.id);
  }

  const rows = await db
    .select({ id: projects.id })
    .from(projects)
    .leftJoin(
      projectMembers,
      and(eq(projectMembers.workspaceId, projects.workspaceId), eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, access.userId)),
    )
    .where(
      and(
        eq(projects.workspaceId, access.workspaceId),
        or(eq(projects.visibility, 'workspace'), eq(projects.leadUserId, access.userId), eq(projectMembers.userId, access.userId)),
      ),
    );
  return rows.map(row => row.id);
}

export async function requireProjectAccess(access: WorkspaceAccess, projectId: string, mode: 'read' | 'write' = 'read') {
  if (mode === 'write') requireWorkspaceWrite(access);
  const [project] = await getDb()
    .select({ id: projects.id, visibility: projects.visibility, leadUserId: projects.leadUserId })
    .from(projects)
    .where(and(eq(projects.workspaceId, access.workspaceId), eq(projects.id, projectId)))
    .limit(1);

  if (!project) {
    throw new Error('Project not found.');
  }

  if (project.visibility === 'private') {
    if (access.role === 'owner' || access.role === 'admin' || project.leadUserId === access.userId) {
      return project;
    }
    const [membership] = await getDb()
      .select({ projectId: projectMembers.projectId })
      .from(projectMembers)
      .where(and(eq(projectMembers.workspaceId, access.workspaceId), eq(projectMembers.projectId, project.id), eq(projectMembers.userId, access.userId)))
      .limit(1);
    if (!membership) {
      throw new Error('Project access denied.');
    }
  }
  return project;
}
