import { createServerFn } from '@tanstack/react-start';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { createProjectSchema, updateProjectSchema, workspaceIdSchema } from '../contracts/core';
import { issues, projectMembers, projects, workspaces } from '../db/schema';
import { getAccessibleProjectIds, requireProjectAccess, requireWorkspaceAccess, requireWorkspaceWrite } from './authorization.server';
import { getDb } from './db.server';

export const listProjects = createServerFn({ method: 'GET' })
  .validator(workspaceIdSchema)
  .handler(async ({ data: workspaceId }) => {
    const access = await requireWorkspaceAccess(workspaceId);
    const ids = await getAccessibleProjectIds(access);
    if (ids.length === 0) return [];
    return getDb()
      .select()
      .from(projects)
      .where(and(eq(projects.workspaceId, workspaceId), inArray(projects.id, ids)))
      .orderBy(projects.name);
  });

export const getProject = createServerFn({ method: 'GET' })
  .validator(z.object({ workspaceId: workspaceIdSchema, projectId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    await requireProjectAccess(access, data.projectId);
    const [project] = await getDb()
      .select()
      .from(projects)
      .where(and(eq(projects.workspaceId, data.workspaceId), eq(projects.id, data.projectId)))
      .limit(1);
    return project ?? null;
  });

export const createProject = createServerFn({ method: 'POST' })
  .validator(createProjectSchema)
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    requireWorkspaceWrite(access);
    const [workspace] = await getDb().select({ key: workspaces.key }).from(workspaces).where(eq(workspaces.id, data.workspaceId)).limit(1);
    if (workspace?.key === data.key) {
      throw new Error('Project key must differ from the workspace key.');
    }

    return getDb().transaction(async tx => {
      const [project] = await tx
        .insert(projects)
        .values({
          workspaceId: data.workspaceId,
          key: data.key,
          name: data.name,
          description: data.description,
          icon: data.icon,
          color: data.color,
          status: data.status,
          visibility: data.visibility,
          teamId: data.teamId,
          leadUserId: data.leadUserId,
          startDate: data.startDate,
          dueDate: data.dueDate,
          createdByUserId: access.userId,
        })
        .returning();

      if (project.visibility === 'private') {
        await tx.insert(projectMembers).values({
          workspaceId: data.workspaceId,
          projectId: project.id,
          userId: access.userId,
        });
      }
      return project;
    });
  });

export const updateProject = createServerFn({ method: 'POST' })
  .validator(updateProjectSchema)
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    await requireProjectAccess(access, data.projectId, 'write');
    const [existing] = await getDb()
      .select({ key: projects.key })
      .from(projects)
      .where(and(eq(projects.workspaceId, data.workspaceId), eq(projects.id, data.projectId)))
      .limit(1);
    if (!existing) throw new Error('Project not found.');
    if (data.key !== undefined && data.key !== existing.key) {
      const [workspace] = await getDb().select({ key: workspaces.key }).from(workspaces).where(eq(workspaces.id, data.workspaceId)).limit(1);
      if (data.key === workspace?.key) {
        throw new Error('Project key must differ from the workspace key.');
      }
      const [existingIssue] = await getDb()
        .select({ id: issues.id })
        .from(issues)
        .where(and(eq(issues.workspaceId, data.workspaceId), eq(issues.projectId, data.projectId)))
        .limit(1);
      if (existingIssue) {
        throw new Error('A project key cannot change after issues have been created.');
      }
    }
    const { workspaceId, projectId, ...changes } = data;
    return getDb().transaction(async tx => {
      const [project] = await tx
        .update(projects)
        .set({ ...changes, updatedAt: new Date() })
        .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
        .returning();
      if (project?.visibility === 'private') {
        await tx.insert(projectMembers).values({ workspaceId, projectId, userId: access.userId }).onConflictDoNothing();
      }
      return project ?? null;
    });
  });
