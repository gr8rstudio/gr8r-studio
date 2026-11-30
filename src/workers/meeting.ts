import { randomUUID } from 'node:crypto';
import { and, eq, gt, isNull, lt, ne } from 'drizzle-orm';
import { db } from '../db';
import { agentRuns, issues, meetings } from '../db/schema';
import { extractActionItemsLLM, generateMeetingBriefLLM } from '../lib/llm';

export async function generateMeetingBrief(meetingId: string): Promise<boolean> {
  const [meeting] = await db.select().from(meetings).where(eq(meetings.id, meetingId)).limit(1);
  if (!meeting || meeting.preBriefGeneratedAt) return false;
  const now = Date.now();
  if (meeting.startTime.getTime() <= now || meeting.startTime.getTime() > now + 16 * 60_000) return false;

  const openIssues = meeting.projectId
    ? await db
        .select({ identifier: issues.identifier, title: issues.title, status: issues.status })
        .from(issues)
        .where(and(eq(issues.projectId, meeting.projectId), ne(issues.status, 'done')))
    : [];

  try {
    const brief = await generateMeetingBriefLLM({
      meetingTitle: meeting.title,
      agenda: meeting.agenda || '',
      attendees: Array.isArray(meeting.attendees) ? meeting.attendees : [],
      openIssues: openIssues.map(item => `${item.identifier}: ${item.title} (${item.status})`),
    });
    const generatedAt = new Date();
    const updated = await db
      .update(meetings)
      .set({ preBriefMarkdown: brief, preBriefGeneratedAt: generatedAt, updatedAt: generatedAt })
      .where(and(eq(meetings.id, meeting.id), isNull(meetings.preBriefGeneratedAt)))
      .returning({ id: meetings.id });
    if (updated.length === 0) return false;

    await db.insert(agentRuns).values({
      id: randomUUID(),
      workspaceId: meeting.workspaceId,
      runKind: 'meeting_brief',
      status: 'success',
      summary: `Generated a pre-meeting brief for “${meeting.title.slice(0, 120)}”.`,
      metadata: { meetingId: meeting.id },
      finishedAt: generatedAt,
    });
    return true;
  } catch {
    await db.insert(agentRuns).values({
      id: randomUUID(),
      workspaceId: meeting.workspaceId,
      runKind: 'meeting_brief',
      status: 'failed',
      summary: `Could not generate a pre-meeting brief for “${meeting.title.slice(0, 120)}”.`,
      metadata: { meetingId: meeting.id },
      finishedAt: new Date(),
    });
    throw new Error('Meeting brief generation failed.');
  }
}

/** Fallback scan used by the worker schedule if an individual meeting job was missed. */
export async function generateUpcomingPreMeetingBriefs(): Promise<number> {
  const now = new Date();
  const in15Minutes = new Date(now.getTime() + 15 * 60_000);
  const upcoming = await db
    .select({ id: meetings.id })
    .from(meetings)
    .where(and(gt(meetings.startTime, now), lt(meetings.startTime, in15Minutes), isNull(meetings.preBriefGeneratedAt)));

  let generated = 0;
  for (const meeting of upcoming) {
    if (await generateMeetingBrief(meeting.id)) generated += 1;
  }
  return generated;
}

export async function extractTasksFromMeetingTranscript(meetingId: string): Promise<number> {
  const [meeting] = await db.select().from(meetings).where(eq(meetings.id, meetingId)).limit(1);
  if (!meeting?.transcriptText?.trim() || meeting.summaryMarkdown) return 0;

  const extraction = await extractActionItemsLLM({ title: meeting.title, transcript: meeting.transcriptText });
  const extractedAt = new Date();

  return db.transaction(async tx => {
    // Claim extraction in the same transaction as issue creation so job retries cannot duplicate tasks.
    const claimed = await tx
      .update(meetings)
      .set({ summaryMarkdown: extraction.summaryMarkdown, updatedAt: extractedAt })
      .where(and(eq(meetings.id, meeting.id), isNull(meetings.summaryMarkdown)))
      .returning({ id: meetings.id });
    if (claimed.length === 0) return 0;

    for (const item of extraction.actionItems) {
      const issueId = randomUUID();
      await tx.insert(issues).values({
        id: issueId,
        workspaceId: meeting.workspaceId,
        projectId: meeting.projectId,
        identifier: `ZYT-${issueId.slice(0, 8).toUpperCase()}`,
        title: item.title,
        description: item.description,
        status: 'todo',
        priority: item.priority,
        assigneeName: item.assignee,
        sourceType: 'meeting',
        sourceRefId: meeting.id,
      });
    }

    await tx.insert(agentRuns).values({
      id: randomUUID(),
      workspaceId: meeting.workspaceId,
      runKind: 'transcript_extract',
      status: 'success',
      summary: `Extracted ${extraction.actionItems.length} action item(s) from “${meeting.title.slice(0, 120)}”.`,
      metadata: { meetingId: meeting.id, actionItemCount: extraction.actionItems.length },
      finishedAt: extractedAt,
    });
    return extraction.actionItems.length;
  });
}
