import { randomUUID } from 'node:crypto';
import ical from 'node-ical';

export type ImportedCalendarEvent = {
  uid: string | null;
  title: string;
  description: string | null;
  locationOrLink: string | null;
  startTime: Date;
  endTime: Date;
  timezone: string | null;
  attendees: string[];
  kind: 'meeting';
};

type ParsedVevent = {
  type?: unknown;
  uid?: unknown;
  summary?: unknown;
  description?: unknown;
  location?: unknown;
  attendee?: unknown;
  timezone?: unknown;
  start?: unknown;
  end?: unknown;
};

function dateValue(value: unknown): Date | null {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
  }
  return null;
}

function textValue(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\u0000/g, '').trim();
  return text ? text.slice(0, maxLength) : null;
}

function timezoneValue(value: unknown): string | null {
  if (typeof value === 'string') return textValue(value, 100);
  if (!value || typeof value !== 'object') return null;
  const item = value as { tz?: unknown; timezone?: unknown };
  return textValue(item.tz, 100) || textValue(item.timezone, 100);
}

function attendeeValues(value: unknown): string[] {
  const values = Array.isArray(value) ? value : value == null ? [] : [value];
  return values.flatMap(item => {
    if (typeof item === 'string') {
      const address = item.replace(/^mailto:/i, '').trim();
      return address ? [address.slice(0, 320)] : [];
    }
    if (item && typeof item === 'object') {
      const candidate = item as { val?: unknown; value?: unknown; params?: { CN?: unknown } };
      const address = textValue(candidate.val, 320) || textValue(candidate.value, 320);
      if (address) return [address.replace(/^mailto:/i, '')];
      const name = textValue(candidate.params?.CN, 160);
      return name ? [name] : [];
    }
    return [];
  }).slice(0, 80);
}

/** Parse every usable VEVENT from an ICS document. */
export function parseCalendarEvents(source: string): ImportedCalendarEvent[] {
  if (source.length > 1_000_000) throw new Error('Calendar attachment is too large to import.');
  const calendar = ical.sync.parseICS(source) as Record<string, unknown>;
  const events = Object.values(calendar) as ParsedVevent[];
  return events.flatMap(event => {
    if (event?.type !== 'VEVENT') return [];
    const startTime = dateValue(event.start);
    const endTime = dateValue(event.end);
    if (!startTime || !endTime || endTime <= startTime) return [];
    return [{
      uid: textValue(event.uid, 512),
      title: textValue(event.summary, 240) || 'Calendar invitation',
      description: textValue(event.description, 8_000),
      locationOrLink: textValue(event.location, 1_000),
      startTime,
      endTime,
      timezone: timezoneValue(event.timezone) || timezoneValue(event.start),
      attendees: attendeeValues(event.attendee),
      kind: 'meeting' as const,
    }];
  });
}

/** Convenience parser for callers that only need the first event. */
export function parseCalendarInvite(source: string): ImportedCalendarEvent | null {
  return parseCalendarEvents(source)[0] || null;
}

function escapeIcsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function utcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function eventLines(event: ImportedCalendarEvent): string[] {
  const uid = event.uid || `${randomUUID()}@zyt`;
  const lines = [
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(uid)}`,
    `DTSTAMP:${utcStamp(new Date())}`,
    `DTSTART:${utcStamp(event.startTime)}`,
    `DTEND:${utcStamp(event.endTime)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
  ];
  if (event.description) lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
  if (event.locationOrLink) lines.push(`LOCATION:${escapeIcsText(event.locationOrLink)}`);
  for (const attendee of event.attendees) {
    if (/^[^\s@]+@[^\s@]+$/.test(attendee)) lines.push(`ATTENDEE:mailto:${attendee}`);
  }
  lines.push('END:VEVENT');
  return lines;
}

/** Serialize several events as one portable UTC ICS calendar. */
export function formatIcsCalendar(events: ImportedCalendarEvent[]): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ZYT Workspace//Calendar 1.0//EN', 'CALSCALE:GREGORIAN'];
  for (const event of events) lines.push(...eventLines(event));
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

/** Serialize one event as a complete VCALENDAR document. */
export function formatIcsCalendarEvent(event: ImportedCalendarEvent): string {
  return formatIcsCalendar([event]);
}
