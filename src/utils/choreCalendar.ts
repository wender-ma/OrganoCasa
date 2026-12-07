import { HouseholdMember } from '../types';

export interface WeekDayInfo {
  dateKey: string; // YYYY-MM-DD
  dayNumber: number;
  monthIndex: number;
  year: number;
  shortLabel: string; // Seg, Ter, ...
  tinyLabel: string; // S, T, Q, ...
  fullLabel: string; // Segunda-feira, ...
  isToday: boolean;
}

export interface CalendarDayCell extends WeekDayInfo {
  inCurrentMonth: boolean;
}

export interface CalendarWeekRow {
  weekStartKey: string; // Monday YYYY-MM-DD
  weekEndKey: string; // Sunday YYYY-MM-DD
  rangeLabel: string; // e.g. "01/12 a 07/12"
  isCurrentWeek: boolean;
  days: CalendarDayCell[];
}

export interface ResolvedChoreMember {
  id: string;
  name: string;
  initials: string;
  color: string;
  avatarEmoji?: string;
  isDefault?: boolean;
  userId?: string;
}

export interface ChoreParticipant {
  memberId: string;
  memberName: string;
  memberInitials: string;
  memberColor: string;
}

export const CHORE_JOINT_SEPARATOR = '|';

export const CHORE_MEMBER_PALETTE = [
  '#10b981', // emerald
  '#3b82f6', // blue
  '#ec4899', // pink
  '#8b5cf6', // purple
  '#f59e0b', // amber
  '#06b6d4', // cyan
  '#ef4444', // red
  '#6366f1'  // indigo
];

export const DEFAULT_CHORE_SUGGESTIONS: Array<{ name: string; icon: string }> = [
  { name: 'Lavar louça', icon: '🍽️' },
  { name: 'Lavar roupa', icon: '👕' },
  { name: 'Limpar a casa', icon: '🧹' },
  { name: 'Fazer comida', icon: '🍳' },
  { name: 'Tirar o lixo', icon: '🗑️' },
  { name: 'Organizar cozinha', icon: '🧽' }
];

const SHORT_WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const TINY_WEEKDAYS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
const FULL_WEEKDAYS = [
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
  'Domingo'
];

const FULL_MONTHS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro'
];

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(dateKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateKey || '').trim());
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0);
  }
  const fallback = new Date(dateKey);
  return Number.isNaN(fallback.getTime()) ? new Date() : fallback;
}

export function addDays(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta, 12, 0, 0);
}

/**
 * Returns the Monday (Seg) of the week containing `date` in local time.
 */
export function getMondayOfWeek(date: Date): Date {
  const dayOfWeek = date.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  return addDays(date, diffToMonday);
}

export function getMondayKeyOfDate(date: Date): string {
  return toDateKey(getMondayOfWeek(date));
}

export function shiftWeekStartKey(weekStartKey: string, deltaWeeks: number): string {
  const monday = parseDateKey(weekStartKey);
  return toDateKey(addDays(monday, deltaWeeks * 7));
}

export function formatShortDayMonth(dateKey: string): string {
  const d = parseDateKey(dateKey);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

export function formatMonthYearTitle(year: number, monthIndex: number): string {
  const safeIdx = ((monthIndex % 12) + 12) % 12;
  return `${FULL_MONTHS[safeIdx]} de ${year}`;
}

/**
 * Builds the 7 days (Mon..Sun) for a week starting on `weekStartKey` (Monday).
 */
export function getWeekDays(weekStartKey: string, today = new Date()): WeekDayInfo[] {
  const monday = getMondayOfWeek(parseDateKey(weekStartKey));
  const todayKey = toDateKey(today);

  return Array.from({ length: 7 }, (_, idx) => {
    const d = addDays(monday, idx);
    const dateKey = toDateKey(d);
    return {
      dateKey,
      dayNumber: d.getDate(),
      monthIndex: d.getMonth(),
      year: d.getFullYear(),
      shortLabel: SHORT_WEEKDAYS[idx],
      tinyLabel: TINY_WEEKDAYS[idx],
      fullLabel: FULL_WEEKDAYS[idx],
      isToday: dateKey === todayKey
    };
  });
}

/**
 * Builds all Monday-to-Sunday week rows covering the given calendar month.
 */
export function buildMonthCalendarWeeks(
  year: number,
  monthIndex: number,
  today = new Date()
): CalendarWeekRow[] {
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0);
  const lastOfMonth = new Date(year, monthIndex + 1, 0, 12, 0, 0);

  const firstMonday = getMondayOfWeek(firstOfMonth);
  const lastMonday = getMondayOfWeek(lastOfMonth);
  const todayKey = toDateKey(today);
  const currentWeekStartKey = getMondayKeyOfDate(today);

  const weeks: CalendarWeekRow[] = [];
  let cursor = firstMonday;
  let guard = 0;

  while (cursor.getTime() <= lastMonday.getTime() && guard < 6) {
    const weekStartKey = toDateKey(cursor);
    const days: CalendarDayCell[] = Array.from({ length: 7 }, (_, idx) => {
      const d = addDays(cursor, idx);
      const dateKey = toDateKey(d);
      return {
        dateKey,
        dayNumber: d.getDate(),
        monthIndex: d.getMonth(),
        year: d.getFullYear(),
        shortLabel: SHORT_WEEKDAYS[idx],
        tinyLabel: TINY_WEEKDAYS[idx],
        fullLabel: FULL_WEEKDAYS[idx],
        isToday: dateKey === todayKey,
        inCurrentMonth: d.getMonth() === monthIndex && d.getFullYear() === year
      };
    });

    const weekEndKey = days[6].dateKey;
    weeks.push({
      weekStartKey,
      weekEndKey,
      rangeLabel: `${formatShortDayMonth(weekStartKey)} a ${formatShortDayMonth(weekEndKey)}`,
      isCurrentWeek: weekStartKey === currentWeekStartKey,
      days
    });

    cursor = addDays(cursor, 7);
    guard += 1;
  }

  return weeks;
}

/**
 * Extracts crisp 1-2 character initials from a member's name or username
 * (e.g., "Wender Ma" -> "WM", "wender_ma" -> "WM", "paulasilva-01" -> "PA").
 */
export function getMemberInitials(name: string): string {
  const cleaned = (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_\-.]+/g, ' ')
    .replace(/[^a-zA-Z\s]/g, ' ')
    .trim();

  if (!cleaned) return '??';

  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

/**
 * Ensures every household member gets a distinct color even when created with the default `#10b981`.
 */
export function resolveChoreMembers(members: HouseholdMember[]): ResolvedChoreMember[] {
  const usedColors = new Set<string>();

  return members.map((m, idx) => {
    const rawColor = (m.color || '').trim().toLowerCase();
    let finalColor = m.color || CHORE_MEMBER_PALETTE[idx % CHORE_MEMBER_PALETTE.length];

    if (!rawColor || usedColors.has(rawColor)) {
      const nextAvailable = CHORE_MEMBER_PALETTE.find((c) => !usedColors.has(c.toLowerCase()));
      finalColor = nextAvailable || CHORE_MEMBER_PALETTE[idx % CHORE_MEMBER_PALETTE.length];
    }

    usedColors.add(finalColor.toLowerCase());

    return {
      id: m.id,
      name: m.name,
      initials: getMemberInitials(m.name),
      color: finalColor,
      avatarEmoji: m.avatarEmoji,
      isDefault: m.isDefault,
      userId: m.userId
    };
  });
}

export function buildChoreLogId(taskId: string, dateKey: string): string {
  return `${taskId}__${dateKey}`;
}

/**
 * Encodes one or multiple members into the backward-compatible ChoreLog columns
 * so joint actions ("os 2 fizeram juntos") sync seamlessly without schema changes.
 */
export function encodeChoreLogParticipants(
  members: Array<{ id: string; name: string; initials: string; color: string }>
): {
  memberId: string;
  memberName: string;
  memberInitials: string;
  memberColor: string;
} {
  const unique: Array<{ id: string; name: string; initials: string; color: string }> = [];
  const seen = new Set<string>();
  for (const m of members) {
    if (!m.id || seen.has(m.id)) continue;
    seen.add(m.id);
    unique.push(m);
  }

  return {
    memberId: unique.map((m) => m.id).join(CHORE_JOINT_SEPARATOR),
    memberName: unique.map((m) => m.name).join(' + '),
    memberInitials: unique.map((m) => m.initials).join('+'),
    memberColor: unique.map((m) => m.color).join(CHORE_JOINT_SEPARATOR)
  };
}

/**
 * Parses a ChoreLog (solo or joint) into individual participants,
 * preferring live color/name/initials from `memberMap` when available.
 */
export function parseChoreLogParticipants(
  log: {
    memberId: string;
    memberName: string;
    memberInitials: string;
    memberColor: string;
  },
  memberMap?: Map<string, ResolvedChoreMember>
): ChoreParticipant[] {
  const rawIds = (log.memberId || '')
    .split(CHORE_JOINT_SEPARATOR)
    .map((s) => s.trim())
    .filter(Boolean);

  if (rawIds.length <= 1) {
    const id = rawIds[0] || log.memberId;
    const live = memberMap?.get(id);
    return [
      {
        memberId: id,
        memberName: live?.name || log.memberName,
        memberInitials: live?.initials || log.memberInitials,
        memberColor: live?.color || log.memberColor
      }
    ];
  }

  const rawNames = (log.memberName || '').split(' + ').map((s) => s.trim());
  const rawInitials = (log.memberInitials || '').split('+').map((s) => s.trim());
  const rawColors = (log.memberColor || '').split(CHORE_JOINT_SEPARATOR).map((s) => s.trim());

  return rawIds.map((id, idx) => {
    const live = memberMap?.get(id);
    const fallbackName = rawNames[idx] || log.memberName;
    const fallbackInitials = rawInitials[idx] || getMemberInitials(fallbackName);
    const fallbackColor =
      rawColors[idx] || CHORE_MEMBER_PALETTE[idx % CHORE_MEMBER_PALETTE.length];

    return {
      memberId: id,
      memberName: live?.name || fallbackName,
      memberInitials: live?.initials || fallbackInitials,
      memberColor: live?.color || fallbackColor
    };
  });
}

export function isJointChoreLog(log: { memberId: string }): boolean {
  return (log.memberId || '').includes(CHORE_JOINT_SEPARATOR);
}

/**
 * Reorders a chore task list by moving the item at `fromIndex` to `toIndex`,
 * returning a new array with sequential `sortOrder` (0..n-1).
 */
export function reorderChoreTasks<T extends { id: string; sortOrder: number }>(
  tasks: T[],
  fromIndex: number,
  toIndex: number
): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= tasks.length ||
    toIndex >= tasks.length
  ) {
    return tasks;
  }

  const next = [...tasks];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next.map((task, idx) => ({
    ...task,
    sortOrder: idx
  }));
}
