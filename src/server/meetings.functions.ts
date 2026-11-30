import { createServerFn } from '@tanstack/react-start';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { createMeetingSchema, recordIdSchema, updateMeetingSchema, workspaceIdSchema } from '../contracts/core';
import { calendarEvents, meetings } from '../db/schema';
import { getAccessibleProjectIds, requireProjectAccess, requireWorkspaceAccess, requireWorkspaceWrite } from './authorization.server';
import { getDb } from './db.server';

export const listMeetings = createServerFn({ method: 'GET' })
  .validator(workspaceIdSchema)
  .handler(async ({ data: workspaceId }) => {
    const access = await requireWorkspaceAccess(workspaceId);
    const ids = await getAccessibleProjectIds(access);
    const visibleProjects = ids.length > 0 ? inArray(meetings.projectId, ids) : isNull(meetings.projectId);
    return getDb()
      .select({
        meeting: meetings,
        event: {
          title: calendarEvents.title,
          description: calendarEvents.description,
          timezone: calendarEvents.timezone,
          location: calendarEvents.location,
        },
      })
      .from(meetings)
      .innerJoin(calendarEvents, and(eq(calendarEvents.workspaceId, meetings.workspaceId), eq(calendarEvents.id, meetings.calendarEventId)))
      .where(and(eq(meetings.workspaceId, workspaceId), or(isNull(meetings.projectId), visibleProjects)))
      .orderBy(meetings.startsAt);
  });

export const getMeeting = createServerFn({ method: 'GET' })
  .validator(z.object({ workspaceId: workspaceIdSchema, meetingId: recordIdSchema }))
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    const [row] = await getDb()
      .select({ meeting: meetings, event: calendarEvents })
      .from(meetings)
      .innerJoin(calendarEvents, and(eq(calendarEvents.workspaceId, meetings.workspaceId), eq(calendarEvents.id, meetings.calendarEventId)))
      .where(and(eq(meetings.workspaceId, data.workspaceId), eq(meetings.id, data.meetingId)))
      .limit(1);
    if (!row) return null;
    if (row.meeting.projectId) await requireProjectAccess(access, row.meeting.projectId);
    return row;
  });

export const createMeeting = createServerFn({ method: 'POST' })
  .validator(createMeetingSchema)
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    requireWorkspaceWrite(access);
    if (data.projectId) await requireProjectAccess(access, data.projectId, 'write');
    return getDb().transaction(async tx => {
      const [event] = await tx
        .insert(calendarEvents)
        .values({
          workspaceId: data.workspaceId,
          projectId: data.projectId ?? null,
          source: 'meeting',
          title: data.title,
          description: data.description,
          startsAt: new Date(data.startsAt),
          endsAt: data.endsAt ? new Date(data.endsAt) : null,
          timezone: data.timezone,
          location: data.location,
          attendees: data.attendees,
          createdByUserId: access.userId,
        })
        .returning();
      const [meeting] = await tx
        .insert(meetings)
        .values({
          workspaceId: data.workspaceId,
          calendarEventId: event.id,
          projectId: data.projectId ?? null,
          startsAt: new Date(data.startsAt),
          endsAt: data.endsAt ? new Date(data.endsAt) : null,
          agenda: data.agenda,
          attendees: data.attendees,
          meetingUrl: data.meetingUrl,
          createdByUserId: access.userId,
        })
        .returning();
      return { meeting, event };
    });
  });

export const updateMeeting = createServerFn({ method: 'POST' })
  .validator(updateMeetingSchema)
  .handler(async ({ data }) => {
    const access = await requireWorkspaceAccess(data.workspaceId);
    requireWorkspaceWrite(access);
    const [existing] = await getDb()
      .select({ id: meetings.id, calendarEventId: meetings.calendarEventId, projectId: meetings.projectId })
      .from(meetings)
      .where(and(eq(meetings.workspaceId, data.workspaceId), eq(meetings.id, data.meetingId)))
      .limit(1);
    if (!existing) throw new Error('Meeting not found.');
    if (existing.projectId) await requireProjectAccess(access, existing.projectId, 'write');
    if (data.projectId) await requireProjectAccess(access, data.projectId, 'write');

    const { workspaceId, meetingId, title, description, startsAt, endsAt, timezone, location, ...meetingFields } = data;
    const meetingChanges = Object.fromEntries(Object.entries(meetingFields).filter(([, value]) => value !== undefined)) as Partial<
      typeof meetings.$inferInsert
    >;
    if (startsAt !== undefined) meetingChanges.startsAt = new Date(startsAt);
    if (endsAt !== undefined) meetingChanges.endsAt = endsAt ? new Date(endsAt) : null;
    meetingChanges.updatedAt = new Date();

    const eventChanges: Partial<typeof calendarEvents.$inferInsert> = { updatedAt: new Date() };
    if (title !== undefined) eventChanges.title = title;
    if (description !== undefined) eventChanges.description = description;
    if (startsAt !== undefined) eventChanges.startsAt = new Date(startsAt);
    if (endsAt !== undefined) eventChanges.endsAt = endsAt ? new Date(endsAt) : null;
    if (timezone !== undefined) eventChanges.timezone = timezone;
    if (location !== undefined) eventChanges.location = location;
    if (data.projectId !== undefined) eventChanges.projectId = data.projectId;
    if (data.attendees !== undefined) eventChanges.attendees = data.attendees;

    return getDb().transaction(async tx => {
      const [meeting] = await tx
        .update(meetings)
        .set(meetingChanges)
        .where(and(eq(meetings.workspaceId, workspaceId), eq(meetings.id, meetingId)))
        .returning();
      const [event] = await tx
        .update(calendarEvents)
        .set(eventChanges)
        .where(and(eq(calendarEvents.workspaceId, workspaceId), eq(calendarEvents.id, existing.calendarEventId)))
        .returning();
      return { meeting, event };
    });
  });
