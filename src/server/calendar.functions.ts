import { createServerFn } from '@tanstack/react-start';
import { and, eq, gte, inArray, isNotNull, isNull, lte, or } from 'drizzle-orm';
import { z } from 'zod';
import { createCalendarEventSchema, recordIdSchema, updateCalendarEventSchema, workspaceIdSchema } from '../contracts/core';
import { calendarEvents, meetings } from '../db/schema';
import { getAccessibleProjectIds, requireProjectAccess, requireWorkspaceAccess, requireWorkspaceWrite } from './authorization.server';
import { getDb } from './db.server';

const listCalendarEventsSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    projectId: recordIdSchema.optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
  })
  .refine(data => !data.from || !data.to || new Date(data.from) <= new Date(data.to), {
    path: ['to'],
    message: 'Calendar range end must not be before its start.',
  });

export const listCalendarEvents = createServerFn({ method: 'GET' })
  .validator(listCalendarEventsSchema)
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    const conditions = [eq(calendarEvents.workspaceId, data.workspaceId)];
    if (data.projectId) {
      await requireProjectAccess(access, data.projectId);
      conditions.push(eq(calendarEvents.projectId, data.projectId));
    } else {
      const accessibleIds = await getAccessibleProjectIds(access);
      conditions.push(
        accessibleIds.length > 0 ? or(isNull(calendarEvents.projectId), inArray(calendarEvents.projectId, accessibleIds))! : isNull(calendarEvents.projectId),
      );
    }
    if (data.from) {
      const from = new Date(data.from);
      conditions.push(or(gte(calendarEvents.startsAt, from), and(isNotNull(calendarEvents.endsAt), gte(calendarEvents.endsAt, from)))!);
    }
    if (data.to) conditions.push(lte(calendarEvents.startsAt, new Date(data.to)));
    return getDb()
      .select()
      .from(calendarEvents)
      .where(and(...conditions))
      .orderBy(calendarEvents.startsAt);
  });

export const createCalendarEvent = createServerFn({ method: 'POST' })
  .validator(createCalendarEventSchema)
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    requireWorkspaceWrite(access);
    if (data.projectId) await requireProjectAccess(access, data.projectId, 'write');
    const [event] = await getDb()
      .insert(calendarEvents)
      .values({
        workspaceId: data.workspaceId,
        projectId: data.projectId ?? null,
        title: data.title,
        description: data.description,
        startsAt: new Date(data.startsAt),
        endsAt: data.endsAt ? new Date(data.endsAt) : null,
        allDay: data.allDay,
        timezone: data.timezone,
        location: data.location,
        organizer: data.organizer,
        attendees: data.attendees,
        createdByUserId: access.userId,
      })
      .returning();
    return event;
  });

export const updateCalendarEvent = createServerFn({ method: 'POST' })
  .validator(updateCalendarEventSchema)
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    requireWorkspaceWrite(access);
    const [existing] = await getDb()
      .select({ id: calendarEvents.id, projectId: calendarEvents.projectId })
      .from(calendarEvents)
      .where(and(eq(calendarEvents.workspaceId, data.workspaceId), eq(calendarEvents.id, data.eventId)))
      .limit(1);
    if (!existing) throw new Error('Calendar event not found.');
    if (existing.projectId) await requireProjectAccess(access, existing.projectId, 'write');
    if (data.projectId) await requireProjectAccess(access, data.projectId, 'write');

    const { workspaceId, eventId, startsAt, endsAt, ...fields } = data;
    const changes = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<typeof calendarEvents.$inferInsert>;
    if (startsAt !== undefined) changes.startsAt = new Date(startsAt);
    if (endsAt !== undefined) changes.endsAt = endsAt ? new Date(endsAt) : null;
    changes.updatedAt = new Date();
    const [event] = await getDb()
      .update(calendarEvents)
      .set(changes)
      .where(and(eq(calendarEvents.workspaceId, workspaceId), eq(calendarEvents.id, eventId)))
      .returning();
    return event ?? null;
  });

export const deleteCalendarEvent = createServerFn({ method: 'POST' })
  .validator(z.object({ workspaceId: workspaceIdSchema, eventId: recordIdSchema }))
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    requireWorkspaceWrite(access);
    const [existing] = await getDb()
      .select({ id: calendarEvents.id, projectId: calendarEvents.projectId })
      .from(calendarEvents)
      .where(and(eq(calendarEvents.workspaceId, data.workspaceId), eq(calendarEvents.id, data.eventId)))
      .limit(1);
    if (!existing) return { deleted: false };
    if (existing.projectId) await requireProjectAccess(access, existing.projectId, 'write');
    const [linkedMeeting] = await getDb()
      .select({ id: meetings.id })
      .from(meetings)
      .where(and(eq(meetings.workspaceId, data.workspaceId), eq(meetings.calendarEventId, data.eventId)))
      .limit(1);
    if (linkedMeeting) throw new Error('A meeting calendar event cannot be deleted while its meeting exists.');
    await getDb()
      .delete(calendarEvents)
      .where(and(eq(calendarEvents.workspaceId, data.workspaceId), eq(calendarEvents.id, data.eventId)));
    return { deleted: true };
  });
