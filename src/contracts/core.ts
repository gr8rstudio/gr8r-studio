import { z } from 'zod';

export const workspaceIdSchema = z.string().uuid();
export const recordIdSchema = z.string().uuid();
const dateOnly = z.iso.date();
const instant = z.string().datetime({ offset: true });
const projectKey = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9]{1,11}$/, 'Use 2–12 uppercase letters or numbers.');

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(160),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(80),
  key: projectKey,
  brandColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default('#1D1C1A'),
});

export const createProjectSchema = z.object({
  workspaceId: workspaceIdSchema,
  key: projectKey,
  name: z.string().trim().min(1).max(180),
  description: z.string().max(20_000).nullable().optional(),
  icon: z.string().trim().min(1).max(48).default('folder'),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default('#5A67D8'),
  status: z.enum(['planning', 'active', 'at_risk', 'on_hold', 'completed']).default('planning'),
  visibility: z.enum(['workspace', 'private']).default('workspace'),
  teamId: recordIdSchema.nullable().optional(),
  leadUserId: z.string().min(1).nullable().optional(),
  startDate: dateOnly.nullable().optional(),
  dueDate: dateOnly.nullable().optional(),
});

export const updateProjectSchema = createProjectSchema
  .omit({ workspaceId: true })
  .partial()
  .extend({ workspaceId: workspaceIdSchema, projectId: recordIdSchema })
  .refine(data => Object.keys(data).some(key => !['workspaceId', 'projectId'].includes(key)), {
    message: 'Provide at least one project field to update.',
  });

export const createIssueSchema = z.object({
  workspaceId: workspaceIdSchema,
  projectId: recordIdSchema.nullable().optional(),
  parentIssueId: recordIdSchema.nullable().optional(),
  title: z.string().trim().min(1).max(300),
  description: z.string().max(100_000).nullable().optional(),
  status: z.enum(['backlog', 'todo', 'in_progress', 'in_review', 'done', 'cancelled']).default('todo'),
  priority: z.enum(['none', 'low', 'medium', 'high', 'urgent']).default('none'),
  assigneeUserId: z.string().min(1).nullable().optional(),
  startDate: dateOnly.nullable().optional(),
  dueDate: dateOnly.nullable().optional(),
  labels: z.array(z.string().trim().min(1).max(48)).max(30).default([]),
  estimateMinutes: z.number().int().min(1).max(100_000).nullable().optional(),
});

export const updateIssueSchema = createIssueSchema
  .omit({ workspaceId: true })
  .partial()
  .extend({ workspaceId: workspaceIdSchema, issueId: recordIdSchema })
  .refine(data => Object.keys(data).some(key => !['workspaceId', 'issueId'].includes(key)), {
    message: 'Provide at least one issue field to update.',
  });

export const addIssueCommentSchema = z.object({
  workspaceId: workspaceIdSchema,
  issueId: recordIdSchema,
  body: z.string().trim().min(1).max(20_000),
});

const attendeeSchema = z.object({
  email: z.email().max(255),
  name: z.string().trim().max(120).optional(),
});

export const createCalendarEventSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    projectId: recordIdSchema.nullable().optional(),
    title: z.string().trim().min(1).max(240),
    description: z.string().max(20_000).nullable().optional(),
    startsAt: instant,
    endsAt: instant.nullable().optional(),
    allDay: z.boolean().default(false),
    timezone: z.string().trim().min(1).max(64).default('UTC'),
    location: z.string().trim().max(500).nullable().optional(),
    organizer: z.email().max(255).nullable().optional(),
    attendees: z.array(attendeeSchema).max(200).default([]),
  })
  .refine(data => !data.endsAt || new Date(data.endsAt) >= new Date(data.startsAt), {
    path: ['endsAt'],
    message: 'Event end must be after its start.',
  });

export const updateCalendarEventSchema = createCalendarEventSchema
  .omit({ workspaceId: true })
  .partial()
  .extend({ workspaceId: workspaceIdSchema, eventId: recordIdSchema })
  .refine(data => Object.keys(data).some(key => !['workspaceId', 'eventId'].includes(key)), {
    message: 'Provide at least one event field to update.',
  });

export const createMeetingSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    projectId: recordIdSchema.nullable().optional(),
    title: z.string().trim().min(1).max(240),
    description: z.string().max(20_000).nullable().optional(),
    startsAt: instant,
    endsAt: instant.nullable().optional(),
    timezone: z.string().trim().min(1).max(64).default('UTC'),
    location: z.string().trim().max(500).nullable().optional(),
    agenda: z.string().max(20_000).nullable().optional(),
    attendees: z.array(attendeeSchema).max(200).default([]),
    meetingUrl: z.url().max(2_000).nullable().optional(),
  })
  .refine(data => !data.endsAt || new Date(data.endsAt) >= new Date(data.startsAt), {
    path: ['endsAt'],
    message: 'Meeting end must be after its start.',
  });

export const updateMeetingSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    meetingId: recordIdSchema,
    title: z.string().trim().min(1).max(240).optional(),
    description: z.string().max(20_000).nullable().optional(),
    projectId: recordIdSchema.nullable().optional(),
    status: z.enum(['scheduled', 'completed', 'cancelled']).optional(),
    startsAt: instant.optional(),
    endsAt: instant.nullable().optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    location: z.string().trim().max(500).nullable().optional(),
    agenda: z.string().max(20_000).nullable().optional(),
    attendees: z.array(attendeeSchema).max(200).optional(),
    meetingUrl: z.url().max(2_000).nullable().optional(),
  })
  .refine(data => Object.keys(data).some(key => !['workspaceId', 'meetingId'].includes(key)), {
    message: 'Provide at least one meeting field to update.',
  });

const mailboxConfig = {
  name: z.string().trim().min(1).max(120),
  emailAddress: z.email().max(255),
  username: z.string().trim().min(1).max(255),
  imapHost: z.string().trim().min(1).max(255),
  imapPort: z.number().int().min(1).max(65_535).default(993),
  imapSecure: z.boolean().default(true),
  smtpHost: z.string().trim().min(1).max(255),
  smtpPort: z.number().int().min(1).max(65_535).default(465),
  smtpSecure: z.boolean().default(true),
  pollingIntervalMinutes: z.number().int().min(1).max(1_440).default(5),
  autoTriage: z.boolean().default(false),
  isActive: z.boolean().default(true),
};

export const createMailboxSchema = z.object({
  workspaceId: workspaceIdSchema,
  ...mailboxConfig,
  credential: z.string().min(1).max(4_096),
});

export const updateMailboxSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    mailboxId: recordIdSchema,
    name: mailboxConfig.name.optional(),
    emailAddress: mailboxConfig.emailAddress.optional(),
    username: mailboxConfig.username.optional(),
    imapHost: mailboxConfig.imapHost.optional(),
    imapPort: mailboxConfig.imapPort.optional(),
    imapSecure: mailboxConfig.imapSecure.optional(),
    smtpHost: mailboxConfig.smtpHost.optional(),
    smtpPort: mailboxConfig.smtpPort.optional(),
    smtpSecure: mailboxConfig.smtpSecure.optional(),
    pollingIntervalMinutes: mailboxConfig.pollingIntervalMinutes.optional(),
    autoTriage: mailboxConfig.autoTriage.optional(),
    isActive: mailboxConfig.isActive.optional(),
    credential: z.string().min(1).max(4_096).optional(),
  })
  .refine(data => Object.keys(data).some(key => !['workspaceId', 'mailboxId'].includes(key)), {
    message: 'Provide at least one mailbox field to update.',
  });

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type CreateIssueInput = z.infer<typeof createIssueSchema>;
export type UpdateIssueInput = z.infer<typeof updateIssueSchema>;
export type CreateCalendarEventInput = z.infer<typeof createCalendarEventSchema>;
export type UpdateCalendarEventInput = z.infer<typeof updateCalendarEventSchema>;
export type CreateMeetingInput = z.infer<typeof createMeetingSchema>;
export type UpdateMeetingInput = z.infer<typeof updateMeetingSchema>;
export type CreateMailboxInput = z.infer<typeof createMailboxSchema>;
export type UpdateMailboxInput = z.infer<typeof updateMailboxSchema>;
