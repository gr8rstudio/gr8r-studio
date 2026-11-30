import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true }).defaultNow().notNull();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).defaultNow().notNull();

export const users = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').default(false).notNull(),
  image: text('image'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  table => [index('session_user_id_idx').on(table.userId)],
);

export const accounts = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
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
  table => [index('account_user_id_idx').on(table.userId), uniqueIndex('account_provider_account_idx').on(table.providerId, table.accountId)],
);

export const verifications = pgTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => [index('verification_identifier_idx').on(table.identifier)],
);

export const workspaces = pgTable('workspaces', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const teams = pgTable(
  'teams',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    key: text('key').notNull(),
    description: text('description'),
    createdAt: createdAt(),
  },
  table => [uniqueIndex('teams_workspace_key_idx').on(table.workspaceId, table.key)],
);

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    teamId: text('team_id').references(() => teams.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    email: text('email').notNull(),
    role: text('role').notNull().default('member'),
    title: text('title'),
    createdAt: createdAt(),
  },
  table => [
    uniqueIndex('workspace_members_email_idx').on(table.workspaceId, table.email),
    uniqueIndex('workspace_members_user_idx').on(table.workspaceId, table.userId),
  ],
);

export const projects = pgTable(
  'projects',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    teamId: text('team_id').references(() => teams.id, { onDelete: 'set null' }),
    leadMemberId: text('lead_member_id').references(() => workspaceMembers.id, {
      onDelete: 'set null',
    }),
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
  table => [uniqueIndex('projects_workspace_key_idx').on(table.workspaceId, table.key)],
);

export const issues = pgTable(
  'issues',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: text('project_id').references(() => projects.id, { onDelete: 'set null' }),
    identifier: text('identifier').notNull().unique(),
    title: text('title').notNull(),
    description: text('description'),
    status: text('status').notNull().default('todo'),
    priority: text('priority').notNull().default('medium'),
    assigneeId: text('assignee_id').references(() => workspaceMembers.id, {
      onDelete: 'set null',
    }),
    parentIssueId: text('parent_issue_id'),
    labels: jsonb('labels')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    dueDate: timestamp('due_date', { withTimezone: true }),
    sourceType: text('source_type'),
    sourceRefId: text('source_ref_id'),
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => [
    index('issues_workspace_status_idx').on(table.workspaceId, table.status),
    index('issues_project_idx').on(table.projectId),
    index('issues_due_date_idx').on(table.dueDate),
  ],
);

export const issueComments = pgTable(
  'issue_comments',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    issueId: text('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    authorMemberId: text('author_member_id')
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: 'cascade' }),
    bodyText: text('body_text').notNull(),
    createdAt: createdAt(),
  },
  table => [index('issue_comments_workspace_issue_created_idx').on(table.workspaceId, table.issueId, table.createdAt)],
);

export const calendarEvents = pgTable(
  'calendar_events',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: text('project_id').references(() => projects.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description'),
    location: text('location'),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    sourceType: text('source_type').notNull().default('manual'),
    sourceRefId: text('source_ref_id'),
    icsUid: text('ics_uid'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => [
    index('calendar_workspace_start_idx').on(table.workspaceId, table.startsAt),
    uniqueIndex('calendar_workspace_ics_uid_idx').on(table.workspaceId, table.icsUid),
  ],
);

export const meetings = pgTable(
  'meetings',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: text('project_id').references(() => projects.id, { onDelete: 'set null' }),
    calendarEventId: text('calendar_event_id').references(() => calendarEvents.id, {
      onDelete: 'set null',
    }),
    sourceEmailId: text('source_email_id'),
    title: text('title').notNull(),
    agenda: text('agenda'),
    meetingUrl: text('meeting_url'),
    attendees: text('attendees')
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    transcriptText: text('transcript_text'),
    summaryMarkdown: text('summary_markdown'),
    preBriefMarkdown: text('pre_brief_markdown'),
    preBriefGeneratedAt: timestamp('pre_brief_generated_at', { withTimezone: true }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => [index('meetings_workspace_start_idx').on(table.workspaceId, table.startsAt), uniqueIndex('meetings_calendar_event_idx').on(table.calendarEventId)],
);

export const mailboxes = pgTable(
  'mailboxes',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: text('project_id').references(() => projects.id, { onDelete: 'set null' }),
    label: text('label').notNull(),
    emailAddress: text('email_address').notNull(),
    imapHost: text('imap_host').notNull(),
    imapPort: integer('imap_port').notNull().default(993),
    smtpHost: text('smtp_host').notNull(),
    smtpPort: integer('smtp_port').notNull().default(465),
    username: text('username').notNull(),
    encryptedPassword: text('encrypted_password').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    autoCreateIssue: boolean('auto_create_issue').notNull().default(false),
    autoDraftReply: boolean('auto_draft_reply').notNull().default(true),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => [index('mailboxes_workspace_enabled_idx').on(table.workspaceId, table.enabled)],
);

export const emails = pgTable(
  'emails',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    mailboxId: text('mailbox_id')
      .notNull()
      .references(() => mailboxes.id, { onDelete: 'cascade' }),
    messageId: text('message_id').notNull(),
    subject: text('subject').notNull().default('(no subject)'),
    fromAddress: text('from_address').notNull(),
    toAddresses: text('to_addresses')
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    bodyText: text('body_text').notNull().default(''),
    bodyHtml: text('body_html'),
    hasIcsInvite: boolean('has_ics_invite').notNull().default(false),
    triageCategory: text('triage_category').notNull().default('needs_review'),
    draftReply: text('draft_reply'),
    linkedIssueId: text('linked_issue_id').references(() => issues.id, { onDelete: 'set null' }),
    linkedMeetingId: text('linked_meeting_id').references(() => meetings.id, {
      onDelete: 'set null',
    }),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  table => [
    uniqueIndex('emails_mailbox_message_idx').on(table.mailboxId, table.messageId),
    index('emails_workspace_received_idx').on(table.workspaceId, table.receivedAt),
  ],
);

export const agentRuns = pgTable(
  'agent_runs',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    runKind: text('run_kind').notNull(),
    status: text('status').notNull().default('queued'),
    summary: text('summary'),
    details: jsonb('details').$type<Record<string, unknown>>(),
    errorMessage: text('error_message'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  table => [index('agent_runs_workspace_created_idx').on(table.workspaceId, table.createdAt)],
);
