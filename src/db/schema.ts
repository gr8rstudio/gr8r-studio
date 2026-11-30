import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const id = (name = 'id') => uuid(name).defaultRandom().primaryKey();
const createdAt = () => timestamp('created_at', { withTimezone: true }).defaultNow().notNull();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).defaultNow().notNull();

// Better Auth core tables. Keep the conventional singular names and fields so
// the built-in Drizzle adapter can use the schema without custom field maps.
export const user = pgTable('user', {
  id: id(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = pgTable(
  'session',
  {
    id: id(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  table => [index('session_user_id_idx').on(table.userId)],
);

export const account = pgTable(
  'account',
  {
    id: id(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => [
    index('account_user_id_idx').on(table.userId),
    uniqueIndex('account_provider_account_uidx').on(table.providerId, table.accountId),
  ],
);

export const verification = pgTable(
  'verification',
  {
    id: id(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => [index('verification_identifier_idx').on(table.identifier)],
);

export const authSchema = { user, session, account, verification };

export const workspaces = pgTable('workspaces', {
  id: id(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    teamId: uuid('team_id').references(() => teams.id, { onDelete: 'set null' }),
    role: text('role').$type<'owner' | 'admin' | 'member' | 'guest'>().notNull().default('member'),
    invitedAt: timestamp('invited_at', { withTimezone: true }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow(),
    createdAt: createdAt(),
  },
  table => [
    uniqueIndex('workspace_members_workspace_user_uidx').on(table.workspaceId, table.userId),
    index('workspace_members_user_id_idx').on(table.userId),
  ],
);

export const teams = pgTable(
  'teams',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    key: text('key').notNull(),
    description: text('description'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => [
    uniqueIndex('teams_workspace_key_uidx').on(table.workspaceId, table.key),
    index('teams_workspace_id_idx').on(table.workspaceId),
  ],
);

export const teamMembers = pgTable(
  'team_members',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    teamId: uuid('team_id')
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  table => [
    uniqueIndex('team_members_team_user_uidx').on(table.teamId, table.userId),
    index('team_members_workspace_id_idx').on(table.workspaceId),
  ],
);

export const projects = pgTable(
  'projects',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    teamId: uuid('team_id').references(() => teams.id, { onDelete: 'set null' }),
    key: text('key').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    status: text('status').notNull().default('active'),
    defaultView: text('default_view').notNull().default('board'),
    startDate: timestamp('start_date', { withTimezone: true }),
    targetDate: timestamp('target_date', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => [
    uniqueIndex('projects_workspace_key_uidx').on(table.workspaceId, table.key),
    index('projects_workspace_status_idx').on(table.workspaceId, table.status),
  ],
);

export const projectMembers = pgTable(
  'project_members',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  table => [
    uniqueIndex('project_members_project_user_uidx').on(table.projectId, table.userId),
    index('project_members_workspace_id_idx').on(table.workspaceId),
  ],
);

export const issues = pgTable(
  'issues',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    identifier: text('identifier').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    status: text('status').notNull().default('todo'),
    priority: text('priority').notNull().default('medium'),
    assigneeId: uuid('assignee_id').references(() => user.id, { onDelete: 'set null' }),
    assigneeName: text('assignee_name'),
    dueDate: timestamp('due_date', { withTimezone: true }),
    sourceType: text('source_type').notNull().default('manual'),
    sourceRefId: uuid('source_ref_id'),
    labels: text('labels').array().notNull().default(sql`ARRAY[]::text[]`),
    position: integer('position').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => [
    uniqueIndex('issues_workspace_identifier_uidx').on(table.workspaceId, table.identifier),
    index('issues_workspace_status_idx').on(table.workspaceId, table.status),
    index('issues_workspace_project_status_idx').on(table.workspaceId, table.projectId, table.status),
    index('issues_workspace_due_date_idx').on(table.workspaceId, table.dueDate),
  ],
);

export const issueComments = pgTable(
  'issue_comments',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id').references(() => user.id, { onDelete: 'set null' }),
    body: text('body').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => [index('issue_comments_issue_created_idx').on(table.issueId, table.createdAt)],
);

export const activityEvents = pgTable(
  'activity_events',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => user.id, { onDelete: 'set null' }),
    actorType: text('actor_type').notNull().default('member'),
    eventType: text('event_type').notNull(),
    summary: text('summary').notNull(),
    entityType: text('entity_type'),
    entityId: uuid('entity_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  table => [index('activity_events_workspace_created_idx').on(table.workspaceId, table.createdAt)],
);

export const calendarEvents = pgTable(
  'calendar_events',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    kind: text('kind').notNull().default('meeting'),
    title: text('title').notNull(),
    description: text('description'),
    locationOrLink: text('location_or_link'),
    startTime: timestamp('start_time', { withTimezone: true }).notNull(),
    endTime: timestamp('end_time', { withTimezone: true }).notNull(),
    timezone: text('timezone'),
    icsUid: text('ics_uid'),
    sourceEmailId: uuid('source_email_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => [
    index('calendar_events_workspace_start_idx').on(table.workspaceId, table.startTime),
    index('calendar_events_project_start_idx').on(table.projectId, table.startTime),
    uniqueIndex('calendar_events_workspace_ics_uid_uidx')
      .on(table.workspaceId, table.icsUid)
      .where(sql`${table.icsUid} is not null`),
  ],
);

export const meetings = pgTable(
  'meetings',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    calendarEventId: uuid('calendar_event_id').references(() => calendarEvents.id, {
      onDelete: 'set null',
    }),
    sourceEmailId: uuid('source_email_id'),
    title: text('title').notNull(),
    agenda: text('agenda'),
    meetingUrl: text('meeting_url'),
    startTime: timestamp('start_time', { withTimezone: true }).notNull(),
    endTime: timestamp('end_time', { withTimezone: true }).notNull(),
    attendees: jsonb('attendees').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    preBriefMarkdown: text('pre_brief_markdown'),
    preBriefGeneratedAt: timestamp('pre_brief_generated_at', { withTimezone: true }),
    transcriptText: text('transcript_text'),
    summaryMarkdown: text('summary_markdown'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => [
    index('meetings_workspace_start_idx').on(table.workspaceId, table.startTime),
    index('meetings_project_start_idx').on(table.projectId, table.startTime),
  ],
);

export const mailboxes = pgTable(
  'mailboxes',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    label: text('label').notNull(),
    emailAddress: text('email_address').notNull(),
    imapHost: text('imap_host').notNull(),
    imapPort: integer('imap_port').notNull().default(993),
    imapSecure: boolean('imap_secure').notNull().default(true),
    smtpHost: text('smtp_host').notNull(),
    smtpPort: integer('smtp_port').notNull().default(465),
    smtpSecure: boolean('smtp_secure').notNull().default(true),
    username: text('username').notNull(),
    encryptedPassword: text('encrypted_password').notNull(),
    autoCreateIssue: boolean('auto_create_issue').notNull().default(true),
    autoSyncSchedule: boolean('auto_sync_schedule').notNull().default(true),
    autoDraftReply: boolean('auto_draft_reply').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    lastUid: integer('last_uid').notNull().default(0),
    uidValidity: text('uid_validity'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => [
    index('mailboxes_workspace_active_idx').on(table.workspaceId, table.isActive),
    uniqueIndex('mailboxes_workspace_address_uidx').on(table.workspaceId, table.emailAddress),
  ],
);

export const emails = pgTable(
  'emails',
  {
    id: id(),
    mailboxId: uuid('mailbox_id')
      .notNull()
      .references(() => mailboxes.id, { onDelete: 'cascade' }),
    messageId: text('message_id').notNull(),
    subject: text('subject').notNull().default('(No subject)'),
    fromAddress: text('from_address').notNull(),
    toAddresses: text('to_addresses').array().notNull().default(sql`ARRAY[]::text[]`),
    bodyText: text('body_text'),
    hasIcsInvite: boolean('has_ics_invite').notNull().default(false),
    triageCategory: text('triage_category').notNull().default('unprocessed'),
    draftReply: text('draft_reply'),
    linkedIssueId: uuid('linked_issue_id').references(() => issues.id, { onDelete: 'set null' }),
    linkedMeetingId: uuid('linked_meeting_id').references(() => meetings.id, { onDelete: 'set null' }),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  table => [
    uniqueIndex('emails_mailbox_message_uidx').on(table.mailboxId, table.messageId),
    index('emails_mailbox_received_idx').on(table.mailboxId, table.receivedAt),
    index('emails_linked_issue_idx').on(table.linkedIssueId),
    index('emails_linked_meeting_idx').on(table.linkedMeetingId),
  ],
);

export const agentRuns = pgTable(
  'agent_runs',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    runKind: text('run_kind').notNull(),
    status: text('status').notNull().default('running'),
    summary: text('summary').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  table => [index('agent_runs_workspace_started_idx').on(table.workspaceId, table.startedAt)],
);

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  memberships: many(workspaceMembers),
}));

export const workspaceRelations = relations(workspaces, ({ many }) => ({
  members: many(workspaceMembers),
  teams: many(teams),
  projects: many(projects),
  issues: many(issues),
  events: many(calendarEvents),
  meetings: many(meetings),
  mailboxes: many(mailboxes),
  agentRuns: many(agentRuns),
}));

export const workspaceMemberRelations = relations(workspaceMembers, ({ one }) => ({
  workspace: one(workspaces, { fields: [workspaceMembers.workspaceId], references: [workspaces.id] }),
  user: one(user, { fields: [workspaceMembers.userId], references: [user.id] }),
}));

export const issueRelations = relations(issues, ({ one, many }) => ({
  workspace: one(workspaces, { fields: [issues.workspaceId], references: [workspaces.id] }),
  project: one(projects, { fields: [issues.projectId], references: [projects.id] }),
  assignee: one(user, { fields: [issues.assigneeId], references: [user.id] }),
  comments: many(issueComments),
}));

export const meetingRelations = relations(meetings, ({ one, many }) => ({
  workspace: one(workspaces, { fields: [meetings.workspaceId], references: [workspaces.id] }),
  project: one(projects, { fields: [meetings.projectId], references: [projects.id] }),
  calendarEvent: one(calendarEvents, {
    fields: [meetings.calendarEventId],
    references: [calendarEvents.id],
  }),
  emails: many(emails),
}));
