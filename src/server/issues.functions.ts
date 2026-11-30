import { createServerFn } from '@tanstack/react-start';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { addIssueCommentSchema, createIssueSchema, recordIdSchema, updateIssueSchema, workspaceIdSchema } from '../contracts/core';
import { issueComments, issues, projects, workspaceMembers, workspaces } from '../db/schema';
import { getAccessibleProjectIds, requireProjectAccess, requireWorkspaceAccess, requireWorkspaceWrite } from './authorization.server';
import { getDb } from './db.server';

const listIssuesSchema = z.object({
  workspaceId: workspaceIdSchema,
  projectId: recordIdSchema.optional(),
  status: z.enum(['backlog', 'todo', 'in_progress', 'in_review', 'done', 'cancelled']).optional(),
});

const issueLookupSchema = z.object({ workspaceId: workspaceIdSchema, issueId: recordIdSchema });

async function requireIssueAccess(workspaceId: string, issueId: string, mode: 'read' | 'write' = 'read') {
  const access = await requireWorkspaceAccess(workspaceId);
  if (mode === 'write') requireWorkspaceWrite(access);
  const [issue] = await getDb()
    .select({ id: issues.id, projectId: issues.projectId })
    .from(issues)
    .where(and(eq(issues.workspaceId, workspaceId), eq(issues.id, issueId)))
    .limit(1);
  if (!issue) throw new Error('Issue not found.');
  if (issue.projectId) await requireProjectAccess(access, issue.projectId, mode);
  return { access, issue };
}

export const listIssues = createServerFn({ method: 'GET' })
  .validator(listIssuesSchema)
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    const conditions = [eq(issues.workspaceId, data.workspaceId)];
    if (data.status) conditions.push(eq(issues.status, data.status));
    if (data.projectId) {
      await requireProjectAccess(access, data.projectId);
      conditions.push(eq(issues.projectId, data.projectId));
    } else {
      const accessibleIds = await getAccessibleProjectIds(access);
      conditions.push(accessibleIds.length > 0 ? or(isNull(issues.projectId), inArray(issues.projectId, accessibleIds))! : isNull(issues.projectId));
    }
    return getDb()
      .select()
      .from(issues)
      .where(and(...conditions))
      .orderBy(issues.dueDate, issues.createdAt);
  });

export const getIssue = createServerFn({ method: 'GET' })
  .validator(issueLookupSchema)
  .handler(async ({ data }) => {
    await requireIssueAccess(data.workspaceId, data.issueId);
    const [issue] = await getDb()
      .select()
      .from(issues)
      .where(and(eq(issues.workspaceId, data.workspaceId), eq(issues.id, data.issueId)))
      .limit(1);
    return issue ?? null;
  });

export const createIssue = createServerFn({ method: 'POST' })
  .validator(createIssueSchema)
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    requireWorkspaceWrite(access);

    if (data.projectId) await requireProjectAccess(access, data.projectId, 'write');

    if (data.parentIssueId) {
      const [parent] = await getDb()
        .select({ id: issues.id, projectId: issues.projectId })
        .from(issues)
        .where(and(eq(issues.workspaceId, data.workspaceId), eq(issues.id, data.parentIssueId)))
        .limit(1);
      if (!parent) throw new Error('Parent issue not found.');
      if (parent.projectId) await requireProjectAccess(access, parent.projectId, 'write');
    }

    if (data.assigneeUserId) {
      const [assignee] = await getDb()
        .select({ userId: workspaceMembers.userId })
        .from(workspaceMembers)
        .where(and(eq(workspaceMembers.workspaceId, data.workspaceId), eq(workspaceMembers.userId, data.assigneeUserId)))
        .limit(1);
      if (!assignee) throw new Error('Assignee must be a member of this workspace.');
    }

    return getDb().transaction(async tx => {
      let identifierPrefix: string;
      let issueNumber: number;
      if (data.projectId) {
        const [project] = await tx
          .update(projects)
          .set({ nextIssueNumber: sql`${projects.nextIssueNumber} + 1` })
          .where(and(eq(projects.workspaceId, data.workspaceId), eq(projects.id, data.projectId)))
          .returning({ key: projects.key, nextIssueNumber: projects.nextIssueNumber });
        if (!project) throw new Error('Project not found.');
        identifierPrefix = project.key;
        issueNumber = project.nextIssueNumber - 1;
      } else {
        const [workspace] = await tx
          .update(workspaces)
          .set({ nextIssueNumber: sql`${workspaces.nextIssueNumber} + 1` })
          .where(eq(workspaces.id, data.workspaceId))
          .returning({ key: workspaces.key, nextIssueNumber: workspaces.nextIssueNumber });
        if (!workspace) throw new Error('Workspace not found.');
        identifierPrefix = workspace.key;
        issueNumber = workspace.nextIssueNumber - 1;
      }

      const identifier = `${identifierPrefix}-${issueNumber}`;
      const [issue] = await tx
        .insert(issues)
        .values({
          workspaceId: data.workspaceId,
          identifier,
          projectId: data.projectId ?? null,
          parentIssueId: data.parentIssueId ?? null,
          title: data.title,
          description: data.description,
          status: data.status,
          priority: data.priority,
          assigneeUserId: data.assigneeUserId ?? null,
          createdByUserId: access.userId,
          startDate: data.startDate ?? null,
          dueDate: data.dueDate ?? null,
          completedAt: data.status === 'done' ? new Date() : null,
          labels: data.labels,
          estimateMinutes: data.estimateMinutes ?? null,
        })
        .returning();
      return issue;
    });
  });

export const updateIssue = createServerFn({ method: 'POST' })
  .validator(updateIssueSchema)
  .handler(async ({ data }) => {
    const { access } = await requireIssueAccess(data.workspaceId, data.issueId, 'write');
    if (data.projectId) await requireProjectAccess(access, data.projectId, 'write');
    if (data.parentIssueId) {
      if (data.parentIssueId === data.issueId) throw new Error('An issue cannot be its own parent.');
      const [parent] = await getDb()
        .select({ projectId: issues.projectId })
        .from(issues)
        .where(and(eq(issues.workspaceId, data.workspaceId), eq(issues.id, data.parentIssueId)))
        .limit(1);
      if (!parent) throw new Error('Parent issue not found.');
      if (parent.projectId) await requireProjectAccess(access, parent.projectId, 'write');
    }
    if (data.assigneeUserId) {
      const [assignee] = await getDb()
        .select({ userId: workspaceMembers.userId })
        .from(workspaceMembers)
        .where(and(eq(workspaceMembers.workspaceId, data.workspaceId), eq(workspaceMembers.userId, data.assigneeUserId)))
        .limit(1);
      if (!assignee) throw new Error('Assignee must be a member of this workspace.');
    }

    const { workspaceId, issueId, ...fields } = data;
    const changes = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<typeof issues.$inferInsert>;
    if (data.status !== undefined) changes.completedAt = data.status === 'done' ? new Date() : null;
    changes.updatedAt = new Date();
    const [updated] = await getDb()
      .update(issues)
      .set(changes)
      .where(and(eq(issues.workspaceId, workspaceId), eq(issues.id, issueId)))
      .returning();

    return updated ?? null;
  });

export const listIssueComments = createServerFn({ method: 'GET' })
  .validator(issueLookupSchema)
  .handler(async ({ data }) => {
    await requireIssueAccess(data.workspaceId, data.issueId);
    return getDb()
      .select()
      .from(issueComments)
      .where(and(eq(issueComments.workspaceId, data.workspaceId), eq(issueComments.issueId, data.issueId)))
      .orderBy(issueComments.createdAt);
  });

export const addIssueComment = createServerFn({ method: 'POST' })
  .validator(addIssueCommentSchema)
  .handler(async ({ data }) => {
    const { access } = await requireIssueAccess(data.workspaceId, data.issueId, 'write');
    const [comment] = await getDb()
      .insert(issueComments)
      .values({
        workspaceId: data.workspaceId,
        issueId: data.issueId,
        authorUserId: access.userId,
        body: data.body,
      })
      .returning();
    return comment;
  });
