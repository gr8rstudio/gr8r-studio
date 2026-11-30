import { and, eq, gte, isNull, lte, ne } from 'drizzle-orm';
import { db } from '../db/index.js';
import { agentRuns, issues, meetings, workspaceMembers } from '../db/schema.js';
import { extractMeetingActions, generateMeetingBrief } from '../lib/llm.js';

function identifier() {
  return `ZYT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

export async function prepareMeetingBrief(input: { meetingId: string; workspaceId: string }) {
  const [meeting] = await db
    .select()
    .from(meetings)
    .where(and(eq(meetings.id, input.meetingId), eq(meetings.workspaceId, input.workspaceId)))
    .limit(1);
  if (!meeting) throw new Error('Meeting not found.');

  const openIssues = meeting.projectId
    ? await db
        .select()
        .from(issues)
        .where(and(eq(issues.projectId, meeting.projectId), ne(issues.status, 'done')))
        .limit(25)
    : [];
  const briefInput = {
    title: meeting.title,
    agenda: meeting.agenda || 'No agenda has been added.',
    attendees: meeting.attendees,
    openIssues: openIssues.map(issue => `${issue.identifier}: ${issue.title} (${issue.status})`),
  };
  let brief: string;
  try {
    brief = await generateMeetingBrief(briefInput);
  } catch (error) {
    if (process.env.LLM_API_KEY) throw error;
    brief = [
      `## ${meeting.title}`,
      '',
      meeting.agenda || 'No agenda has been added yet.',
      '',
      openIssues.length
        ? '### Open project issues\n' + openIssues.map(issue => `- ${issue.identifier}: ${issue.title}`).join('\n')
        : 'No open project issues were found.',
    ].join('\n');
  }

  await db
    .update(meetings)
    .set({
      preBriefMarkdown: brief,
      preBriefGeneratedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(meetings.id, meeting.id));
  await db.insert(agentRuns).values({
    id: crypto.randomUUID(),
    workspaceId: meeting.workspaceId,
    runKind: 'meeting_brief',
    status: 'success',
    summary: `Prepared a pre-meeting brief for ${meeting.title}`,
    startedAt: new Date(),
    finishedAt: new Date(),
  });
}

export async function generateUpcomingPreMeetingBriefs() {
  const now = new Date();
  const horizon = new Date(now.getTime() + 15 * 60 * 1000);
  const upcoming = await db
    .select()
    .from(meetings)
    .where(and(gte(meetings.startsAt, now), lte(meetings.startsAt, horizon), isNull(meetings.preBriefGeneratedAt)));
  for (const meeting of upcoming) {
    try {
      await prepareMeetingBrief({ meetingId: meeting.id, workspaceId: meeting.workspaceId });
    } catch (error) {
      await db.insert(agentRuns).values({
        id: crypto.randomUUID(),
        workspaceId: meeting.workspaceId,
        runKind: 'meeting_brief',
        status: 'failed',
        summary: `Could not prepare a brief for ${meeting.title}`,
        errorMessage: error instanceof Error ? error.message.slice(0, 500) : 'Unknown meeting error',
        startedAt: new Date(),
        finishedAt: new Date(),
      });
    }
  }
}

export async function extractTasksFromMeetingTranscript(input: { meetingId: string; workspaceId: string }) {
  const [meeting] = await db
    .select()
    .from(meetings)
    .where(and(eq(meetings.id, input.meetingId), eq(meetings.workspaceId, input.workspaceId)))
    .limit(1);
  if (!meeting?.transcriptText) throw new Error('Add a transcript before extracting action items.');

  const result = await extractMeetingActions({ title: meeting.title, transcript: meeting.transcriptText });
  const members = await db.select().from(workspaceMembers).where(eq(workspaceMembers.workspaceId, input.workspaceId));
  let created = 0;
  for (const item of result.actionItems) {
    const assignee = item.assignee
      ? members.find(member => member.name.toLowerCase() === item.assignee?.toLowerCase() || member.email.toLowerCase() === item.assignee?.toLowerCase())
      : undefined;
    await db.insert(issues).values({
      id: crypto.randomUUID(),
      workspaceId: input.workspaceId,
      projectId: meeting.projectId,
      identifier: identifier(),
      title: item.title,
      description: item.description || `Action from meeting: ${meeting.title}`,
      status: 'todo',
      priority: item.priority,
      assigneeId: assignee?.id ?? null,
      sourceType: 'meeting',
      sourceRefId: meeting.id,
    });
    created += 1;
  }

  await db.update(meetings).set({ summaryMarkdown: result.summaryMarkdown, updatedAt: new Date() }).where(eq(meetings.id, meeting.id));
  await db.insert(agentRuns).values({
    id: crypto.randomUUID(),
    workspaceId: input.workspaceId,
    runKind: 'transcript_extract',
    status: 'success',
    summary: `Created ${created} issue${created === 1 ? '' : 's'} from ${meeting.title}`,
    startedAt: new Date(),
    finishedAt: new Date(),
  });
}
