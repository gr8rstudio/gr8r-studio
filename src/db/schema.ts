import { sql } from 'drizzle-orm';
import { boolean, check, date, foreignKey, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid, varchar } from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const workspaceRoleEnum = pgEnum('workspace_role', ['owner', 'admin', 'member', 'guest']);
export const projectStatusEnum = pgEnum('project_status', ['planning', 'active', 'at_risk', 'on_hold', 'completed']);
export const projectVisibilityEnum = pgEnum('project_visibility', ['workspace', 'private']);
export const issueStatusEnum = pgEnum('issue_status', ['backlog', 'todo', 'in_progress', 'in_review', 'done', 'cancelled']);
export const issuePriorityEnum = pgEnum('issue_priority', ['none', 'low', 'medium', 'high', 'urgent']);
export const eventSourceEnum = pgEnum('event_source', ['manual', 'email', 'ics', 'meeting', 'issue_due_date']);
export const meetingStatusEnum = pgEnum('meeting_status', ['scheduled', 'completed', 'cancelled']);
export const emailTriageStatusEnum = pgEnum('email_triage_status', ['pending', 'action_needed', 'processed', 'ignored']);
export const agentRunStatusEnum = pgEnum('agent_run_status', ['queued', 'running', 'completed', 'failed']);

// Better Auth's Drizzle adapter uses these four model names by default.
export const user = pgTable('user', {
  id: text('id').primaryKey(),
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
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  table => ({ userIdIndex: index('session_user_id_idx').on(table.userId) }),
);

export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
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
  table => ({ userIdIndex: index('account_user_id_idx').on(table.userId) }),
);

export const verification = pgTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => ({ identifierIndex: index('verification_identifier_idx').on(table.identifier) }),
);

export const workspaces = pgTable(
  'workspaces',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 160 }).notNull(),
    slug: varchar('slug', { length: 80 }).notNull().unique(),
    key: varchar('key', { length: 12 }).notNull().unique(),
    plan: varchar('plan', { length: 32 }).notNull().default('free'),
    brandColor: varchar('brand_color', { length: 7 }).notNull().default('#1D1C1A'),
    nextIssueNumber: integer('next_issue_number').notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => ({ nameIndex: index('workspaces_name_idx').on(table.name) }),
);

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: workspaceRoleEnum('role').notNull().default('member'),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => ({
    workspaceUserUnique: unique('workspace_members_workspace_user_unique').on(table.workspaceId, table.userId),
    workspaceIdUnique: unique('workspace_members_workspace_id_unique').on(table.workspaceId, table.id),
    userIdIndex: index('workspace_members_user_id_idx').on(table.userId),
  }),
);

export const teams = pgTable(
  'teams',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    slug: varchar('slug', { length: 80 }).notNull(),
    description: text('description'),
    color: varchar('color', { length: 7 }).notNull().default('#3B82C4'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => ({
    workspaceSlugUnique: unique('teams_workspace_slug_unique').on(table.workspaceId, table.slug),
    workspaceIdUnique: unique('teams_workspace_id_unique').on(table.workspaceId, table.id),
    workspaceIdIndex: index('teams_workspace_id_idx').on(table.workspaceId),
  }),
);

export const teamMembers = pgTable(
  'team_members',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    teamId: uuid('team_id').notNull(),
    userId: text('user_id').notNull(),
    createdAt: createdAt(),
  },
  table => ({
    teamUserUnique: unique('team_members_team_user_unique').on(table.teamId, table.userId),
    workspaceTeamForeignKey: foreignKey({
      columns: [table.workspaceId, table.teamId],
      foreignColumns: [teams.workspaceId, teams.id],
      name: 'team_members_workspace_team_fk',
    }).onDelete('cascade'),
    workspaceMemberForeignKey: foreignKey({
      columns: [table.workspaceId, table.userId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
      name: 'team_members_workspace_member_fk',
    }).onDelete('cascade'),
    userIdIndex: index('team_members_user_id_idx').on(table.userId),
  }),
);

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    key: varchar('key', { length: 12 }).notNull(),
    name: varchar('name', { length: 180 }).notNull(),
    description: text('description'),
    icon: varchar('icon', { length: 48 }).notNull().default('folder'),
    color: varchar('color', { length: 7 }).notNull().default('#5A67D8'),
    status: projectStatusEnum('status').notNull().default('planning'),
    visibility: projectVisibilityEnum('visibility').notNull().default('workspace'),
    teamId: uuid('team_id'),
    leadUserId: text('lead_user_id'),
    startDate: date('start_date', { mode: 'string' }),
    dueDate: date('due_date', { mode: 'string' }),
    nextIssueNumber: integer('next_issue_number').notNull().default(1),
    createdByUserId: text('created_by_user_id').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => ({
    workspaceKeyUnique: unique('projects_workspace_key_unique').on(table.workspaceId, table.key),
    workspaceIdUnique: unique('projects_workspace_id_unique').on(table.workspaceId, table.id),
    workspaceTeamForeignKey: foreignKey({
      columns: [table.workspaceId, table.teamId],
      foreignColumns: [teams.workspaceId, teams.id],
      name: 'projects_workspace_team_fk',
    }).onDelete('restrict'),
    workspaceLeadForeignKey: foreignKey({
      columns: [table.workspaceId, table.leadUserId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
      name: 'projects_workspace_lead_fk',
    }).onDelete('restrict'),
    workspaceCreatorForeignKey: foreignKey({
      columns: [table.workspaceId, table.createdByUserId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
      name: 'projects_workspace_creator_fk',
    }).onDelete('restrict'),
    workspaceStatusIndex: index('projects_workspace_status_idx').on(table.workspaceId, table.status),
    workspaceDueDateIndex: index('projects_workspace_due_date_idx').on(table.workspaceId, table.dueDate),
  }),
);

export const projectMembers = pgTable(
  'project_members',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').notNull(),
    userId: text('user_id').notNull(),
    createdAt: createdAt(),
  },
  table => ({
    projectUserUnique: unique('project_members_project_user_unique').on(table.projectId, table.userId),
    workspaceProjectForeignKey: foreignKey({
      columns: [table.workspaceId, table.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
      name: 'project_members_workspace_project_fk',
    }).onDelete('cascade'),
    workspaceMemberForeignKey: foreignKey({
      columns: [table.workspaceId, table.userId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
      name: 'project_members_workspace_member_fk',
    }).onDelete('cascade'),
    userIdIndex: index('project_members_user_id_idx').on(table.userId),
  }),
);

export const issues = pgTable(
  'issues',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    identifier: varchar('identifier', { length: 32 }).notNull(),
    projectId: uuid('project_id'),
    parentIssueId: uuid('parent_issue_id'),
    title: varchar('title', { length: 300 }).notNull(),
    description: text('description'),
    status: issueStatusEnum('status').notNull().default('todo'),
    priority: issuePriorityEnum('priority').notNull().default('none'),
    assigneeUserId: text('assignee_user_id'),
    createdByUserId: text('created_by_user_id').notNull(),
    startDate: date('start_date', { mode: 'string' }),
    dueDate: date('due_date', { mode: 'string' }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    labels: jsonb('labels').$type<string[]>().notNull().default([]),
    estimateMinutes: integer('estimate_minutes'),
    sourceType: varchar('source_type', { length: 24 }),
    sourceId: text('source_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => ({
    workspaceIdentifierUnique: unique('issues_workspace_identifier_unique').on(table.workspaceId, table.identifier),
    workspaceIdUnique: unique('issues_workspace_id_unique').on(table.workspaceId, table.id),
    workspaceProjectForeignKey: foreignKey({
      columns: [table.workspaceId, table.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
      name: 'issues_workspace_project_fk',
    }).onDelete('restrict'),
    workspaceParentForeignKey: foreignKey({
      columns: [table.workspaceId, table.parentIssueId],
      foreignColumns: [table.workspaceId, table.id],
      name: 'issues_workspace_parent_fk',
    }).onDelete('restrict'),
    workspaceAssigneeForeignKey: foreignKey({
      columns: [table.workspaceId, table.assigneeUserId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
      name: 'issues_workspace_assignee_fk',
    }).onDelete('restrict'),
    workspaceCreatorForeignKey: foreignKey({
      columns: [table.workspaceId, table.createdByUserId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
      name: 'issues_workspace_creator_fk',
    }).onDelete('restrict'),
    workspaceProjectStatusIndex: index('issues_workspace_project_status_idx').on(table.workspaceId, table.projectId, table.status),
    workspaceStatusDueIndex: index('issues_workspace_status_due_date_idx').on(table.workspaceId, table.status, table.dueDate),
    workspaceAssigneeStatusIndex: index('issues_workspace_assignee_status_idx').on(table.workspaceId, table.assigneeUserId, table.status),
    parentIssueIndex: index('issues_parent_issue_id_idx').on(table.parentIssueId),
    issueDescriptionSizeCheck: check('issues_description_size_check', sql`char_length(coalesce(${table.description}, '')) <= 100000`),
  }),
);

export const issueComments = pgTable(
  'issue_comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id').notNull(),
    authorUserId: text('author_user_id').notNull(),
    body: text('body').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => ({
    workspaceIssueForeignKey: foreignKey({
      columns: [table.workspaceId, table.issueId],
      foreignColumns: [issues.workspaceId, issues.id],
      name: 'issue_comments_workspace_issue_fk',
    }).onDelete('cascade'),
    workspaceAuthorForeignKey: foreignKey({
      columns: [table.workspaceId, table.authorUserId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
      name: 'issue_comments_workspace_author_fk',
    }).onDelete('restrict'),
    workspaceIssueCreatedIndex: index('issue_comments_workspace_issue_created_idx').on(table.workspaceId, table.issueId, table.createdAt),
    commentBodySizeCheck: check('issue_comments_body_size_check', sql`char_length(${table.body}) <= 20000`),
  }),
);

export const activities = pgTable(
  'activities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    actorUserId: text('actor_user_id'),
    action: varchar('action', { length: 64 }).notNull(),
    summary: varchar('summary', { length: 500 }).notNull(),
    issueId: uuid('issue_id'),
    projectId: uuid('project_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  table => ({
    workspaceCreatedIndex: index('activities_workspace_created_idx').on(table.workspaceId, table.createdAt),
    workspaceIssueIndex: index('activities_workspace_issue_idx').on(table.workspaceId, table.issueId),
  }),
);

export const userPreferences = pgTable(
  'user_preferences',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    preferences: jsonb('preferences').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => ({
    workspaceUserUnique: unique('user_preferences_workspace_user_unique').on(table.workspaceId, table.userId),
    workspaceMemberForeignKey: foreignKey({
      columns: [table.workspaceId, table.userId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
      name: 'user_preferences_workspace_member_fk',
    }).onDelete('cascade'),
  }),
);

export const savedViews = pgTable(
  'saved_views',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
    projectId: uuid('project_id'),
    name: varchar('name', { length: 120 }).notNull(),
    viewType: varchar('view_type', { length: 24 }).notNull(),
    configuration: jsonb('configuration').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => ({
    workspaceMemberForeignKey: foreignKey({
      columns: [table.workspaceId, table.userId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
      name: 'saved_views_workspace_member_fk',
    }).onDelete('cascade'),
    workspaceProjectForeignKey: foreignKey({
      columns: [table.workspaceId, table.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
      name: 'saved_views_workspace_project_fk',
    }).onDelete('restrict'),
    workspaceUserIndex: index('saved_views_workspace_user_idx').on(table.workspaceId, table.userId),
  }),
);

export const calendarEvents = pgTable(
  'calendar_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id'),
    source: eventSourceEnum('source').notNull().default('manual'),
    sourceId: text('source_id'),
    title: varchar('title', { length: 240 }).notNull(),
    description: text('description'),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    allDay: boolean('all_day').notNull().default(false),
    timezone: varchar('timezone', { length: 64 }).notNull().default('UTC'),
    location: varchar('location', { length: 500 }),
    organizer: varchar('organizer', { length: 255 }),
    attendees: jsonb('attendees').$type<Array<{ email: string; name?: string }>>().notNull().default([]),
    createdByUserId: text('created_by_user_id').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => ({
    workspaceIdUnique: unique('calendar_events_workspace_id_unique').on(table.workspaceId, table.id),
    workspaceProjectForeignKey: foreignKey({
      columns: [table.workspaceId, table.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
      name: 'calendar_events_workspace_project_fk',
    }).onDelete('restrict'),
    workspaceCreatorForeignKey: foreignKey({
      columns: [table.workspaceId, table.createdByUserId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
      name: 'calendar_events_workspace_creator_fk',
    }).onDelete('restrict'),
    workspaceStartIndex: index('calendar_events_workspace_start_idx').on(table.workspaceId, table.startsAt),
    workspaceProjectStartIndex: index('calendar_events_workspace_project_start_idx').on(table.workspaceId, table.projectId, table.startsAt),
  }),
);

export const meetings = pgTable(
  'meetings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    calendarEventId: uuid('calendar_event_id').notNull(),
    projectId: uuid('project_id'),
    sourceEmailId: uuid('source_email_id'),
    status: meetingStatusEnum('status').notNull().default('scheduled'),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    agenda: text('agenda'),
    attendees: jsonb('attendees').$type<Array<{ email: string; name?: string }>>().notNull().default([]),
    meetingUrl: text('meeting_url'),
    transcript: text('transcript'),
    brief: text('brief'),
    summary: text('summary'),
    createdByUserId: text('created_by_user_id').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => ({
    workspaceCalendarEventUnique: unique('meetings_workspace_calendar_event_unique').on(table.workspaceId, table.calendarEventId),
    workspaceIdUnique: unique('meetings_workspace_id_unique').on(table.workspaceId, table.id),
    workspaceCalendarEventForeignKey: foreignKey({
      columns: [table.workspaceId, table.calendarEventId],
      foreignColumns: [calendarEvents.workspaceId, calendarEvents.id],
      name: 'meetings_workspace_calendar_event_fk',
    }).onDelete('restrict'),
    workspaceProjectForeignKey: foreignKey({
      columns: [table.workspaceId, table.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
      name: 'meetings_workspace_project_fk',
    }).onDelete('restrict'),
    workspaceCreatorForeignKey: foreignKey({
      columns: [table.workspaceId, table.createdByUserId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
      name: 'meetings_workspace_creator_fk',
    }).onDelete('restrict'),
    workspaceStartsAtIndex: index('meetings_workspace_starts_at_idx').on(table.workspaceId, table.startsAt),
    workspaceProjectStartsAtIndex: index('meetings_workspace_project_starts_at_idx').on(table.workspaceId, table.projectId, table.startsAt),
  }),
);

export const mailboxes = pgTable(
  'mailboxes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    emailAddress: varchar('email_address', { length: 255 }).notNull(),
    username: varchar('username', { length: 255 }).notNull(),
    imapHost: varchar('imap_host', { length: 255 }).notNull(),
    imapPort: integer('imap_port').notNull().default(993),
    imapSecure: boolean('imap_secure').notNull().default(true),
    smtpHost: varchar('smtp_host', { length: 255 }).notNull(),
    smtpPort: integer('smtp_port').notNull().default(465),
    smtpSecure: boolean('smtp_secure').notNull().default(true),
    encryptedCredential: text('encrypted_credential').notNull(),
    credentialIv: varchar('credential_iv', { length: 32 }).notNull(),
    credentialAuthTag: varchar('credential_auth_tag', { length: 32 }).notNull(),
    syncCursor: text('sync_cursor'),
    pollingIntervalMinutes: integer('polling_interval_minutes').notNull().default(5),
    autoTriage: boolean('auto_triage').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    lastErrorSummary: varchar('last_error_summary', { length: 500 }),
    createdByUserId: text('created_by_user_id').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => ({
    workspaceEmailUnique: unique('mailboxes_workspace_email_unique').on(table.workspaceId, table.emailAddress),
    workspaceIdUnique: unique('mailboxes_workspace_id_unique').on(table.workspaceId, table.id),
    workspaceCreatorForeignKey: foreignKey({
      columns: [table.workspaceId, table.createdByUserId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
      name: 'mailboxes_workspace_creator_fk',
    }).onDelete('restrict'),
    workspaceActiveIndex: index('mailboxes_workspace_active_idx').on(table.workspaceId, table.isActive),
    imapPortRangeCheck: check('mailboxes_imap_port_range_check', sql`${table.imapPort} between 1 and 65535`),
    smtpPortRangeCheck: check('mailboxes_smtp_port_range_check', sql`${table.smtpPort} between 1 and 65535`),
    pollingIntervalRangeCheck: check('mailboxes_polling_interval_range_check', sql`${table.pollingIntervalMinutes} between 1 and 1440`),
  }),
);

export const emails = pgTable(
  'emails',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    mailboxId: uuid('mailbox_id').notNull(),
    messageId: varchar('message_id', { length: 998 }).notNull(),
    fromAddress: varchar('from_address', { length: 255 }).notNull(),
    toAddresses: jsonb('to_addresses').$type<string[]>().notNull().default([]),
    ccAddresses: jsonb('cc_addresses').$type<string[]>().notNull().default([]),
    subject: varchar('subject', { length: 998 }).notNull().default(''),
    bodyText: text('body_text'),
    bodyHtml: text('body_html'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
    triageStatus: emailTriageStatusEnum('triage_status').notNull().default('pending'),
    triageResult: jsonb('triage_result').$type<Record<string, unknown>>(),
    draftReply: text('draft_reply'),
    linkedIssueId: uuid('linked_issue_id'),
    linkedMeetingId: uuid('linked_meeting_id'),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  table => ({
    mailboxMessageUnique: unique('emails_mailbox_message_id_unique').on(table.mailboxId, table.messageId),
    workspaceIdUnique: unique('emails_workspace_id_unique').on(table.workspaceId, table.id),
    workspaceMailboxForeignKey: foreignKey({
      columns: [table.workspaceId, table.mailboxId],
      foreignColumns: [mailboxes.workspaceId, mailboxes.id],
      name: 'emails_workspace_mailbox_fk',
    }).onDelete('cascade'),
    workspaceIssueForeignKey: foreignKey({
      columns: [table.workspaceId, table.linkedIssueId],
      foreignColumns: [issues.workspaceId, issues.id],
      name: 'emails_workspace_issue_fk',
    }).onDelete('restrict'),
    workspaceMeetingForeignKey: foreignKey({
      columns: [table.workspaceId, table.linkedMeetingId],
      foreignColumns: [meetings.workspaceId, meetings.id],
      name: 'emails_workspace_meeting_fk',
    }).onDelete('restrict'),
    workspaceReceivedIndex: index('emails_workspace_received_idx').on(table.workspaceId, table.receivedAt),
    workspaceTriageIndex: index('emails_workspace_triage_idx').on(table.workspaceId, table.triageStatus),
    emailBodySizeCheck: check(
      'emails_body_size_check',
      sql`char_length(coalesce(${table.bodyText}, '')) <= 100000 and char_length(coalesce(${table.bodyHtml}, '')) <= 100000 and char_length(coalesce(${table.draftReply}, '')) <= 100000`,
    ),
  }),
);

export const agentRuns = pgTable(
  'agent_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    jobKind: varchar('job_kind', { length: 64 }).notNull(),
    sourceType: varchar('source_type', { length: 32 }),
    sourceId: text('source_id'),
    status: agentRunStatusEnum('status').notNull().default('queued'),
    summary: text('summary'),
    safeErrorSummary: varchar('safe_error_summary', { length: 500 }),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  table => ({
    workspaceStatusCreatedIndex: index('agent_runs_workspace_status_created_idx').on(table.workspaceId, table.status, table.createdAt),
    workspaceSourceIndex: index('agent_runs_workspace_source_idx').on(table.workspaceId, table.sourceType, table.sourceId),
  }),
);
