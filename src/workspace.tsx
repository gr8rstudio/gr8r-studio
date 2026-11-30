import { createContext, useContext, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  currentMemberId,
  previewWorkspace,
  type EmailMessage,
  type Issue,
  type IssueComment,
  type IssueStatus,
  type Mailbox,
  type WorkspaceData,
} from './data/fixtures';

const queryKey = ['workspace'] as const;

interface Snapshot {
  data: WorkspaceData;
  source: 'server' | 'preview';
  issue?: string;
}

interface NewMailbox {
  label: string;
  emailAddress: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  username: string;
  password: string;
}

interface NewTeam {
  name: string;
  key: string;
  description?: string;
}

interface NewMember {
  name: string;
  email: string;
  title?: string;
  teamId?: string | null;
}

interface NewProject {
  name: string;
  key: string;
  description?: string;
  teamId?: string | null;
}

interface WorkspaceContextValue {
  data: WorkspaceData;
  currentMemberId: string;
  source: Snapshot['source'];
  connectionIssue?: string;
  updateIssue: (id: string, patch: Partial<Issue>) => void;
  createIssue: (issue: Pick<Issue, 'title' | 'projectId' | 'priority' | 'status' | 'dueDate'>) => void;
  addMailbox: (input: NewMailbox) => void;
  syncMailbox: (mailboxId: string) => void;
  importCalendar: (contents: string) => Promise<{ imported: number; error?: string }>;
  sendDraft: (email: EmailMessage) => void;
  dismissDraft: (email: EmailMessage) => void;
  generateBrief: (meetingId: string) => void;
  saveMeetingTranscript: (meetingId: string, transcriptText: string) => Promise<void>;
  extractMeetingActions: (meetingId: string, transcriptText?: string) => Promise<string | null>;
  addIssueComment: (issueId: string, bodyText: string) => void;
  createTeam: (input: NewTeam) => void;
  createMember: (input: NewMember) => void;
  createProject: (input: NewProject) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function readLocalWorkspace(): WorkspaceData {
  try {
    const stored = localStorage.getItem('zyt.workspace');
    if (stored) {
      const data = JSON.parse(stored) as WorkspaceData;
      return { ...data, issueComments: data.issueComments ?? [] };
    }
  } catch {
    localStorage.removeItem('zyt.workspace');
  }
  return previewWorkspace;
}

async function loadWorkspace(): Promise<Snapshot> {
  try {
    const response = await fetch('/api/bootstrap', { credentials: 'include' });
    if (!response.ok) {
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      throw new Error(result?.error || `API returned ${response.status}`);
    }
    const data = (await response.json()) as WorkspaceData;
    return { data, source: 'server' };
  } catch (error) {
    return {
      data: readLocalWorkspace(),
      source: 'preview',
      issue: error instanceof Error ? error.message : 'The server could not be reached.',
    };
  }
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey,
    queryFn: loadWorkspace,
    initialData: { data: readLocalWorkspace(), source: 'preview' as const },
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });
  const snapshot = query.data;
  const activeMemberId = snapshot.data.currentMemberId || currentMemberId;

  useEffect(() => {
    if (snapshot.source === 'preview') localStorage.setItem('zyt.workspace', JSON.stringify(snapshot.data));
  }, [snapshot.data, snapshot.source]);

  const update = (mutator: (current: WorkspaceData) => WorkspaceData) => {
    queryClient.setQueryData<Snapshot>(queryKey, current => ({
      ...(current ?? snapshot),
      data: mutator((current ?? snapshot).data),
    }));
  };

  const request = async (path: string, init: RequestInit) => {
    try {
      const response = await fetch(path, { ...init, credentials: 'include' });
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as { error?: string } | null;
        void queryClient.invalidateQueries({ queryKey });
        return result?.error || `Request failed (${response.status}).`;
      }
      void queryClient.invalidateQueries({ queryKey });
      return null;
    } catch {
      // The preview remains usable without a server connection.
      return 'The API could not be reached.';
    }
  };

  const newId = () => crypto.randomUUID();

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      data: snapshot.data,
      currentMemberId: activeMemberId,
      source: snapshot.source,
      connectionIssue: snapshot.issue,
      updateIssue: (id, patch) => {
        update(data => ({
          ...data,
          issues: data.issues.map(issue => (issue.id === id ? { ...issue, ...patch } : issue)),
        }));
        void request(`/api/issues/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
      },
      createIssue: input => {
        const issue: Issue = {
          ...input,
          id: crypto.randomUUID(),
          identifier: `ZYT-${Math.floor(1000 + Math.random() * 8999)}`,
          description: '',
          assigneeId: activeMemberId,
          labels: [],
        };
        update(data => ({ ...data, issues: [issue, ...data.issues] }));
        void request('/api/issues', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(issue),
        });
      },
      addMailbox: input => {
        const mailbox: Mailbox = {
          id: newId(),
          label: input.label,
          emailAddress: input.emailAddress,
          enabled: true,
          lastSyncedAt: null,
        };
        update(data => ({ ...data, mailboxes: [mailbox, ...data.mailboxes] }));
        void request('/api/mailboxes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
      },
      syncMailbox: mailboxId => {
        void request(`/api/mailboxes/${encodeURIComponent(mailboxId)}/sync`, { method: 'POST' });
      },
      importCalendar: async contents => {
        try {
          const response = await fetch('/api/calendar/import', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
            body: contents,
          });
          if (!response.ok) {
            const result = (await response.json().catch(() => null)) as { error?: string } | null;
            return { imported: 0, error: result?.error || `Calendar import failed (${response.status}).` };
          }
          const result = (await response.json()) as { imported?: number };
          await queryClient.invalidateQueries({ queryKey });
          return { imported: result.imported ?? 0 };
        } catch {
          return { imported: 0, error: 'The API could not be reached.' };
        }
      },
      sendDraft: email => {
        void request(`/api/emails/${encodeURIComponent(email.id)}/send-draft`, { method: 'POST' });
        update(data => ({
          ...data,
          emails: data.emails.map(item => (item.id === email.id ? { ...item, draftReply: null } : item)),
        }));
      },
      dismissDraft: email => {
        void request(`/api/emails/${encodeURIComponent(email.id)}/dismiss-draft`, { method: 'POST' });
        update(data => ({
          ...data,
          emails: data.emails.map(item => (item.id === email.id ? { ...item, draftReply: null } : item)),
        }));
      },
      generateBrief: meetingId => {
        void request(`/api/meetings/${encodeURIComponent(meetingId)}/brief`, { method: 'POST' });
        update(data => ({
          ...data,
          meetings: data.meetings.map(meeting =>
            meeting.id === meetingId
              ? { ...meeting, preBriefMarkdown: 'Your meeting brief is being prepared. Refresh in a moment to see the latest notes.' }
              : meeting,
          ),
        }));
      },
      saveMeetingTranscript: async (meetingId, transcriptText) => {
        update(data => ({
          ...data,
          meetings: data.meetings.map(meeting => (meeting.id === meetingId ? { ...meeting, transcriptText } : meeting)),
        }));
        await request(`/api/meetings/${encodeURIComponent(meetingId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ transcriptText }),
        });
      },
      extractMeetingActions: async (meetingId, transcriptText) => {
        if (transcriptText?.trim()) {
          const saveError = await request(`/api/meetings/${encodeURIComponent(meetingId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ transcriptText }),
          });
          if (saveError) return saveError;
        }
        return request(`/api/meetings/${encodeURIComponent(meetingId)}/extract-actions`, { method: 'POST' });
      },
      addIssueComment: (issueId, bodyText) => {
        const comment: IssueComment = {
          id: newId(),
          issueId,
          authorMemberId: activeMemberId,
          bodyText,
          createdAt: new Date().toISOString(),
        };
        update(data => ({ ...data, issueComments: [...(data.issueComments ?? []), comment] }));
        void request(`/api/issues/${encodeURIComponent(issueId)}/comments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bodyText }),
        });
      },
      createTeam: input => {
        const team = { ...input, id: newId() };
        update(data => ({ ...data, teams: [...data.teams, team] }));
        void request('/api/teams', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      },
      createMember: input => {
        const member = { ...input, id: newId(), role: 'Member' };
        update(data => ({ ...data, members: [...data.members, member] }));
        void request('/api/members', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      },
      createProject: input => {
        const project = { ...input, id: newId(), status: 'active', defaultView: 'board' as const };
        update(data => ({ ...data, projects: [...data.projects, project] }));
        void request('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      },
    }),
    [snapshot, queryClient, activeMemberId],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return value;
}

export function useWorkspaceQuery() {
  return useQuery({ queryKey, queryFn: loadWorkspace, retry: false });
}

export type { NewMailbox, IssueStatus };
