import { createServerFn } from '@tanstack/react-start';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { createWorkspaceSchema } from '../contracts/core';
import { workspaceMembers, workspaces } from '../db/schema';
import { requireSession, requireWorkspaceAccess } from './authorization.server';
import { getDb } from './db.server';

export const listWorkspaces = createServerFn({ method: 'GET' }).handler(async () => {
  const session = await requireSession();
  return getDb()
    .select({
      id: workspaces.id,
      name: workspaces.name,
      slug: workspaces.slug,
      key: workspaces.key,
      brandColor: workspaces.brandColor,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.userId, session.user.id))
    .orderBy(workspaces.name);
});

export const getWorkspace = createServerFn({ method: 'GET' })
  .validator(z.object({ workspaceId: z.string().uuid() }))
  .handler(async ({ data }) => {
    await requireWorkspaceAccess(data.workspaceId);
    const [workspace] = await getDb()
      .select({
        id: workspaces.id,
        name: workspaces.name,
        slug: workspaces.slug,
        key: workspaces.key,
        plan: workspaces.plan,
        brandColor: workspaces.brandColor,
      })
      .from(workspaces)
      .where(eq(workspaces.id, data.workspaceId))
      .limit(1);
    return workspace ?? null;
  });

export const createWorkspace = createServerFn({ method: 'POST' })
  .validator(createWorkspaceSchema)
  .handler(async ({ data }) => {
    const session = await requireSession();
    return getDb().transaction(async tx => {
      const [workspace] = await tx
        .insert(workspaces)
        .values({
          name: data.name,
          slug: data.slug,
          key: data.key,
          brandColor: data.brandColor,
        })
        .returning();
      await tx.insert(workspaceMembers).values({
        workspaceId: workspace.id,
        userId: session.user.id,
        role: 'owner',
      });
      return { ...workspace, role: 'owner' as const };
    });
  });
