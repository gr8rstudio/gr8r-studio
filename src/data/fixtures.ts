export type IssueStatus = 'backlog' | 'todo' | 'in_progress' | 'in_review' | 'done';
export type IssuePriority = 'urgent' | 'high' | 'medium' | 'low';
export type ProjectView = 'board' | 'list' | 'table' | 'calendar' | 'timeline';

export interface Workspace {
  id: string;
  name: string;
  slug: string;
}

export interface Team {
  id: string;
  name: string;
  key: string;
  description?: string | null;
}

export interface Member {
  id: string;
  name: string;
  email: string;
  role: string;
  title?: string | null;
  teamId?: string | null;
}

export interface Project {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  status: string;
  defaultView: ProjectView;
  teamId?: string | null;
  leadMemberId?: string | null;
  startDate?: string | null;
  targetDate?: string | null;
}

export interface Issue {
  id: string;
  identifier: string;
  title: string;
  description?: string | null;
  projectId?: string | null;
  status: IssueStatus;
  priority: IssuePriority;
  assigneeId?: string | null;
  dueDate?: string | null;
  labels: string[];
  sourceType?: string | null;
}

export interface IssueComment {
  id: string;
  issueId: string;
  authorMemberId: string;
  bodyText: string;
  createdAt: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description?: string | null;
  projectId?: string | null;
  startsAt: string;
  endsAt: string;
  sourceType: string;
}

export interface Meeting {
  id: string;
  title: string;
  agenda?: string | null;
  projectId?: string | null;
  calendarEventId?: string | null;
  startsAt: string;
  endsAt: string;
  attendees: string[];
  transcriptText?: string | null;
  summaryMarkdown?: string | null;
  preBriefMarkdown?: string | null;
}

export interface Mailbox {
  id: string;
  label: string;
  emailAddress: string;
  projectId?: string | null;
  enabled: boolean;
  lastSyncedAt?: string | null;
}

export interface EmailMessage {
  id: string;
  subject: string;
  fromAddress: string;
  bodyText: string;
  receivedAt: string;
  triageCategory: string;
  draftReply?: string | null;
  linkedIssueId?: string | null;
  linkedMeetingId?: string | null;
  readAt?: string | null;
}

export interface AgentRun {
  id: string;
  runKind: string;
  status: string;
  summary?: string | null;
  createdAt: string;
  finishedAt?: string | null;
}

export interface WorkspaceData {
  workspace: Workspace;
  currentMemberId?: string;
  teams: Team[];
  members: Member[];
  projects: Project[];
  issues: Issue[];
  issueComments: IssueComment[];
  calendarEvents: CalendarEvent[];
  meetings: Meeting[];
  mailboxes: Mailbox[];
  emails: EmailMessage[];
  agentRuns: AgentRun[];
}

const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
const daysFromNow = (days: number, hour = 10) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
};

export const previewWorkspace: WorkspaceData = {
  workspace: { id: 'workspace-preview', name: 'ZYT Studio', slug: 'zyt-studio' },
  teams: [
    { id: 'team-product', key: 'PROD', name: 'Product', description: 'Product strategy and delivery' },
    { id: 'team-engineering', key: 'ENG', name: 'Engineering', description: 'Platform and application engineering' },
    { id: 'team-design', key: 'DES', name: 'Design', description: 'Research, systems, and product design' },
  ],
  members: [
    { id: 'member-amina', name: 'Amina Rahman', email: 'amina@zyt.tools', role: 'Owner', title: 'Product lead', teamId: 'team-product' },
    { id: 'member-jun', name: 'Jun Park', email: 'jun@zyt.tools', role: 'Admin', title: 'Engineering lead', teamId: 'team-engineering' },
    { id: 'member-maya', name: 'Maya Okafor', email: 'maya@zyt.tools', role: 'Member', title: 'Product designer', teamId: 'team-design' },
    { id: 'member-elliot', name: 'Elliot Ward', email: 'elliot@zyt.tools', role: 'Member', title: 'Full-stack engineer', teamId: 'team-engineering' },
    { id: 'member-samira', name: 'Samira Noor', email: 'samira@zyt.tools', role: 'Member', title: 'Customer operations', teamId: 'team-product' },
  ],
  projects: [
    {
      id: 'project-workspace',
      key: 'CORE',
      name: 'Workspace foundation',
      description: 'Lay the groundwork for a calmer, more connected way to plan and deliver work.',
      status: 'active',
      defaultView: 'board',
      teamId: 'team-engineering',
      leadMemberId: 'member-jun',
      startDate: daysFromNow(-28),
      targetDate: daysFromNow(18),
    },
    {
      id: 'project-onboarding',
      key: 'ONB',
      name: 'Customer onboarding',
      description: 'Make the first week in ZYT useful from the first sign-in.',
      status: 'active',
      defaultView: 'list',
      teamId: 'team-product',
      leadMemberId: 'member-amina',
      startDate: daysFromNow(-10),
      targetDate: daysFromNow(34),
    },
    {
      id: 'project-launch',
      key: 'LCH',
      name: 'Winter release',
      description: 'Coordinate product, documentation, and customer updates for the next release.',
      status: 'planning',
      defaultView: 'timeline',
      teamId: 'team-design',
      leadMemberId: 'member-maya',
      startDate: daysFromNow(-4),
      targetDate: daysFromNow(42),
    },
  ],
  issues: [
    {
      id: 'issue-218',
      identifier: 'CORE-218',
      title: 'Unify project and meeting timelines',
      description: 'Bring project deadlines and scheduled meetings into one date model.',
      projectId: 'project-workspace',
      status: 'in_progress',
      priority: 'high',
      assigneeId: 'member-jun',
      dueDate: daysFromNow(1),
      labels: ['calendar', 'platform'],
    },
    {
      id: 'issue-217',
      identifier: 'CORE-217',
      title: 'Review the workspace invitation flow',
      description: 'Confirm the first-run path for invited members and workspace owners.',
      projectId: 'project-workspace',
      status: 'in_review',
      priority: 'medium',
      assigneeId: 'member-amina',
      dueDate: daysFromNow(2),
      labels: ['onboarding'],
    },
    {
      id: 'issue-214',
      identifier: 'CORE-214',
      title: 'Connect inbox triage to project work',
      description: 'Turn useful email into a linked issue or meeting without losing its source.',
      projectId: 'project-workspace',
      status: 'todo',
      priority: 'high',
      assigneeId: 'member-elliot',
      dueDate: daysFromNow(3),
      labels: ['mail', 'automation'],
    },
    {
      id: 'issue-212',
      identifier: 'CORE-212',
      title: 'Add a compact timeline view',
      projectId: 'project-workspace',
      status: 'todo',
      priority: 'low',
      assigneeId: 'member-maya',
      dueDate: daysFromNow(5),
      labels: ['views'],
    },
    {
      id: 'issue-209',
      identifier: 'CORE-209',
      title: 'Document mailbox connection settings',
      projectId: 'project-workspace',
      status: 'done',
      priority: 'medium',
      assigneeId: 'member-samira',
      dueDate: daysFromNow(-1),
      labels: ['mail', 'docs'],
    },
    {
      id: 'issue-206',
      identifier: 'CORE-206',
      title: 'Confirm transcript retention controls',
      projectId: 'project-workspace',
      status: 'backlog',
      priority: 'medium',
      assigneeId: 'member-amina',
      dueDate: daysFromNow(8),
      labels: ['meetings', 'privacy'],
    },
    {
      id: 'issue-194',
      identifier: 'ONB-194',
      title: 'Draft the welcome checklist',
      projectId: 'project-onboarding',
      status: 'in_progress',
      priority: 'medium',
      assigneeId: 'member-samira',
      dueDate: daysFromNow(2),
      labels: ['first week'],
    },
    {
      id: 'issue-191',
      identifier: 'ONB-191',
      title: 'Add workspace setup examples',
      projectId: 'project-onboarding',
      status: 'todo',
      priority: 'low',
      assigneeId: 'member-maya',
      dueDate: daysFromNow(6),
      labels: ['content'],
    },
    {
      id: 'issue-184',
      identifier: 'LCH-184',
      title: 'Prepare release notes',
      projectId: 'project-launch',
      status: 'todo',
      priority: 'high',
      assigneeId: 'member-samira',
      dueDate: daysFromNow(7),
      labels: ['release'],
    },
    {
      id: 'issue-180',
      identifier: 'LCH-180',
      title: 'Approve the launch checklist',
      projectId: 'project-launch',
      status: 'in_review',
      priority: 'medium',
      assigneeId: 'member-amina',
      dueDate: daysFromNow(11),
      labels: ['release', 'review'],
    },
  ],
  issueComments: [],
  calendarEvents: [
    {
      id: 'event-design-review',
      title: 'Workspace design review',
      description: 'Review the project navigation and timeline interaction.',
      projectId: 'project-workspace',
      startsAt: hoursFromNow(3),
      endsAt: hoursFromNow(4),
      sourceType: 'manual',
    },
    {
      id: 'event-customer-checkin',
      title: 'Onboarding customer check-in',
      description: 'Walk through the first-week checklist with Samira.',
      projectId: 'project-onboarding',
      startsAt: daysFromNow(1, 14),
      endsAt: daysFromNow(1, 14.75),
      sourceType: 'email_ics',
    },
  ],
  meetings: [
    {
      id: 'meeting-design',
      title: 'Workspace design review',
      agenda: 'Navigation, project views, and issue detail panel.',
      projectId: 'project-workspace',
      calendarEventId: 'event-design-review',
      startsAt: hoursFromNow(3),
      endsAt: hoursFromNow(4),
      attendees: ['Amina Rahman', 'Jun Park', 'Maya Okafor'],
      preBriefMarkdown: '## Before the review\n\nConfirm the navigation model and agree on the first project view to ship.',
    },
    {
      id: 'meeting-onboarding',
      title: 'Onboarding customer check-in',
      agenda: 'First week experience, mailbox setup, and open questions.',
      projectId: 'project-onboarding',
      calendarEventId: 'event-customer-checkin',
      startsAt: daysFromNow(1, 14),
      endsAt: daysFromNow(1, 14.75),
      attendees: ['Samira Noor', 'Amina Rahman'],
    },
  ],
  mailboxes: [{ id: 'mailbox-ops', label: 'Operations inbox', emailAddress: 'ops@zyt.tools', enabled: true, lastSyncedAt: hoursFromNow(-1) }],
  emails: [
    {
      id: 'email-42',
      subject: 'Notes from the onboarding review',
      fromAddress: 'samira@zyt.tools',
      bodyText: 'I captured the main first-week questions. Can we add the mailbox connection checklist to the next review?',
      receivedAt: hoursFromNow(-2),
      triageCategory: 'actionable_task',
      draftReply: 'Thanks, Samira. I’ll add the mailbox checklist to the next review and share an updated draft beforehand.',
    },
    {
      id: 'email-41',
      subject: 'Customer check-in · Thursday',
      fromAddress: 'lena@northstar.example',
      bodyText: 'Sending a calendar hold for our onboarding check-in. Please add any setup questions to the agenda.',
      receivedAt: hoursFromNow(-5),
      triageCategory: 'meeting_invite',
      linkedMeetingId: 'meeting-onboarding',
    },
    {
      id: 'email-39',
      subject: 'Re: Release notes outline',
      fromAddress: 'elliot@zyt.tools',
      bodyText: 'The API changes are documented. I left two comments where the mail triage behavior needs a product decision.',
      receivedAt: hoursFromNow(-24),
      triageCategory: 'needs_review',
      linkedIssueId: 'issue-184',
      readAt: hoursFromNow(-20),
    },
  ],
  agentRuns: [
    {
      id: 'run-01',
      runKind: 'mail_sync',
      status: 'success',
      summary: 'Synced 3 new messages from Operations inbox',
      createdAt: hoursFromNow(-1),
      finishedAt: hoursFromNow(-1),
    },
    {
      id: 'run-02',
      runKind: 'meeting_brief',
      status: 'success',
      summary: 'Prepared a brief for Workspace design review',
      createdAt: hoursFromNow(-2),
      finishedAt: hoursFromNow(-2),
    },
    { id: 'run-03', runKind: 'transcript_extract', status: 'queued', summary: 'Waiting for the next meeting transcript', createdAt: hoursFromNow(-10) },
  ],
};

export const currentMemberId = 'member-amina';
