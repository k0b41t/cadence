import type { TaskMessage } from '../types/kanban';
import { LIMITS } from '../types/kanban';

/** Someone who can be @mentioned in a task chat. */
export interface MentionPerson {
  uid: string;
  name: string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mentionPattern(name: string): RegExp {
  // "@Name" not followed by another letter/digit, case-insensitive.
  return new RegExp(`@${escapeRegExp(name)}(?![\\p{L}\\p{N}_])`, 'iu');
}

/** UIDs of the people whose "@Name" appears in the text (longest names first). */
export function extractMentionUids(text: string, people: MentionPerson[]): string[] {
  const found: string[] = [];
  const sorted = [...people].filter((p) => p.name.trim()).sort((a, b) => b.name.length - a.name.length);
  let remaining = text;
  for (const person of sorted) {
    const pattern = mentionPattern(person.name);
    if (pattern.test(remaining)) {
      if (!found.includes(person.uid)) found.push(person.uid);
      remaining = remaining.replace(new RegExp(pattern.source, 'giu'), ' ');
    }
    if (found.length >= LIMITS.MESSAGE_MENTIONS_MAX) break;
  }
  return found;
}

/** The partial name after a trailing "@" while typing, or null. */
export function activeMentionQuery(text: string): string | null {
  const match = /(?:^|\s)@([\p{L}\p{N}_.' -]{0,30})$/u.exec(text);
  if (!match) return null;
  // Stop suggesting once the user typed two spaces or a sentence end.
  if (/\s{2}|[.!?]$/.test(match[1])) return null;
  return match[1];
}

/** Replaces the trailing "@partial" with "@Full Name ". */
export function insertMention(text: string, person: MentionPerson): string {
  return text.replace(/@([\p{L}\p{N}_.' -]{0,30})$/u, `@${person.name} `);
}

export interface TextSegment {
  text: string;
  mention: boolean;
}

/** Splits text so known "@Name" mentions can be highlighted. */
export function splitMentions(text: string, names: string[]): TextSegment[] {
  const clean = names.filter((n) => n.trim()).sort((a, b) => b.length - a.length);
  if (clean.length === 0) return [{ text, mention: false }];
  const pattern = new RegExp(`(@(?:${clean.map(escapeRegExp).join('|')}))(?![\\p{L}\\p{N}_])`, 'giu');
  const segments: TextSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > last) segments.push({ text: text.slice(last, start), mention: false });
    segments.push({ text: match[0], mention: true });
    last = start + match[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last), mention: false });
  return segments;
}

/** Messages from the last `days` days that mention `uid`, newest first. */
export function mentionsOf(messages: TaskMessage[], uid: string, days = 14): TaskMessage[] {
  const since = Date.now() - days * 86400000;
  return messages
    .filter(
      (m) =>
        m.senderId !== uid &&
        Array.isArray(m.mentions) &&
        m.mentions.includes(uid) &&
        (m.createdAt?.toMillis?.() ?? Date.now()) >= since
    )
    .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
}

const seenKey = (uid: string) => `cadence:mentionsSeenAt:${uid}`;

export function getMentionsSeenAt(uid: string): number {
  try {
    return Number(localStorage.getItem(seenKey(uid)) || 0);
  } catch {
    return 0;
  }
}

export function markMentionsSeen(uid: string): void {
  try {
    localStorage.setItem(seenKey(uid), String(Date.now()));
  } catch {
    // Private mode or storage disabled: the badge just stays.
  }
}
