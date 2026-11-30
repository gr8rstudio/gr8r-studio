import {
  createIssueFn,
  createIssueCommentFn,
  createProjectFn,
  createTeamFn,
  extractMeetingActionsFn,
  exportCalendarIcsFn,
  getActivityFn,
  getCalendarEventsFn,
  getInboxFn,
  getIssueCommentsFn,
  getMeetingsFn,
  getMailboxesFn,
  getMembersFn,
  getMyIssuesFn,
  getOverviewFn,
  getProjectFn,
  getProjectIssuesFn,
  getProjectsFn,
  getTeamsFn,
  importCalendarIcsFn,
  removeMemberFn,
  saveMailboxFn,
  saveMeetingFn,
  sendDraftFn,
  syncMailboxFn,
  triageEmailFn,
  updateMeetingFn,
  updateMemberRoleFn,
  updateIssueFn,
} from '../server/functions';

export type ISODate = string;

export interface Workspace {
  id: string;
  name: string;
  slug: string;
}

export interface Project {
  id: string;
  key: string;
  name: string;
  description: string | null;
  status: string;
  defaultView: string;
  teamId: string | null;
  startDate: ISODate | null;
  targetDate: ISODate | null;
  issueCount?: number;
}

export interface Issue {
  id: string;
  identifier: string;
  projectId: string | null;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  assigneeId: string | null;
  assigneeName: string | null;
  dueDate: ISODate | null;
  sourceType: string;
  position: number;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface Mailbox {
  id: string;
  label: string;
  emailAddress: string;
  isActive: boolean;
  autoCreateIssue: boolean;
  autoSyncSchedule: boolean;
  autoDraftReply: boolean;
  lastSyncedAt: ISODate | null;
}

export interface Email {
  id: string;
  mailboxId: string;
  mailboxLabel: string;
  messageId: string;
  subject: string;
  fromAddress: string;
  toAddresses: string[];
  bodyText: string | null;
  hasIcsInvite: boolean;
  triageCategory: string | null;
  draftReply: string | null;
  linkedIssueId: string | null;
  linkedMeetingId: string | null;
  receivedAt: ISODate;
}

export interface Meeting {
  id: string;
  projectId: string | null;
  calendarEventId: string | null;
  sourceEmailId: string | null;
  title: string;
  agenda: string | null;
  meetingUrl: string | null;
  startTime: ISODate;
  endTime: ISODate;
  attendees: string[];
  preBriefMarkdown: string | null;
  preBriefGeneratedAt: ISODate | null;
  transcriptText: string | null;
  summaryMarkdown: string | null;
}

export interface CalendarEvent {
  id: string;
  projectId: string | null;
  kind: string;
  title: string;
  description: string | null;
  locationOrLink: string | null;
  timezone: string | null;
  startTime: ISODate;
  endTime: ISODate;
}

export interface WorkspaceMember {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  teamId: string | null;
}

export interface Team {
  id: string;
  name: string;
  key: string;
  description: string | null;
}

export interface ActivityRun {
  id: string;
  runKind: string;
  status: string;
  summary: string;
  startedAt: ISODate;
  finishedAt: ISODate | null;
}

export interface IssueComment {
  id: string;
  issueId: string;
  userId: string;
  authorName: string;
  body: string;
  createdAt: ISODate;
}

export interface WorkspaceOverview {
  workspace: Workspace;
  projects: Project[];
  myIssues: Issue[];
  upcomingEvents: CalendarEvent[];
  counts: {
    openIssues: number;
    overdue: number;
    completedThisWeek: number;
  };
}

export const getOverview = () => getOverviewFn();
export const getProjects = () => getProjectsFn();
export const getProject = (projectId: string) => getProjectFn({ data: { projectId } });
export const getProjectIssues = (projectId: string) => getProjectIssuesFn({ data: { projectId } });
export const getMyIssues = () => getMyIssuesFn();
export const createIssue = (input: { projectId?: string | null; title: string; description?: string; priority?: string; status?: string; dueDate?: ISODate | null }) => createIssueFn({ data: input });
export const updateIssue = (id: string, patch: Partial<Pick<Issue, 'title' | 'description' | 'status' | 'priority' | 'assigneeId' | 'dueDate' | 'position'>>) => updateIssueFn({ data: { id, ...patch } });
export const getInbox = () => getInboxFn();
export const getMeetings = () => getMeetingsFn();
export const saveMeeting = (input: { id?: string; projectId?: string | null; title: string; agenda?: string | null; meetingUrl?: string | null; startTime: ISODate; endTime: ISODate; attendees?: string[]; timezone?: string | null }) => saveMeetingFn({ data: input });
export const updateMeeting = (id: string, patch: { agenda?: string | null; transcriptText?: string | null; summaryMarkdown?: string | null }) => updateMeetingFn({ data: { id, ...patch } });
export const extractMeetingActions = (meetingId: string) => extractMeetingActionsFn({ data: { meetingId } });
export const getMailboxes = () => getMailboxesFn();
export const saveMailbox = (input: { id?: string; projectId?: string | null; label: string; emailAddress: string; imapHost: string; imapPort: number; imapSecure: boolean; smtpHost: string; smtpPort: number; smtpSecure: boolean; username: string; password?: string; autoCreateIssue?: boolean; autoSyncSchedule?: boolean; autoDraftReply?: boolean }) => saveMailboxFn({ data: input });
export const sendDraft = (emailId: string) => sendDraftFn({ data: { emailId } });
export const syncMailbox = (mailboxId: string) => syncMailboxFn({ data: { mailboxId } });
export const triageEmail = (emailId: string, action: 'create_issue' | 'draft_reply' | 'dismiss') => triageEmailFn({ data: { emailId, action } });
export const getCalendarEvents = (projectId?: string) => getCalendarEventsFn({ data: { projectId } });
export const importCalendarIcs = (source: string, projectId?: string | null) => importCalendarIcsFn({ data: { source, projectId } });
export const exportCalendarIcs = (projectId?: string) => exportCalendarIcsFn({ data: { projectId } });
export const getMembers = () => getMembersFn();
export const updateMemberRole = (userId: string, role: 'admin' | 'member' | 'guest') => updateMemberRoleFn({ data: { userId, role } });
export const removeMember = (userId: string) => removeMemberFn({ data: { userId } });
export const getTeams = () => getTeamsFn();
export const createTeam = (input: { name: string; key: string; description?: string }) => createTeamFn({ data: input });
export const createProject = (input: { name: string; key: string; teamId?: string | null; description?: string; defaultView?: string }) => createProjectFn({ data: input });
export const getActivity = () => getActivityFn();
export const getIssueComments = (issueId: string) => getIssueCommentsFn({ data: { issueId } });
export const createIssueComment = (issueId: string, body: string) => createIssueCommentFn({ data: { issueId, body } });
