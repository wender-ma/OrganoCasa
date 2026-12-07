import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/dexie';
import { ChoreLog, ChoreTask, HouseholdMember } from '../types';
import {
  buildChoreLogId,
  DEFAULT_CHORE_SUGGESTIONS,
  encodeChoreLogParticipants,
  getMemberInitials,
  parseChoreLogParticipants,
  reorderChoreTasks,
  ResolvedChoreMember,
  resolveChoreMembers
} from '../utils/choreCalendar';
import {
  deleteSingleChoreLog,
  deleteSingleChoreTask,
  deleteSingleMember,
  pushSingleChoreLog,
  pushSingleChoreTask,
  pushSingleMember
} from '../services/supabaseSync';

export function useChores() {
  const rawTasks = useLiveQuery(() => db.choreTasks.orderBy('sortOrder').toArray()) || [];
  const logs = useLiveQuery(() => db.choreLogs.toArray()) || [];
  const rawMembers = useLiveQuery(() => db.householdMembers.toArray()) || [];

  const members = useMemo(
    () =>
      rawMembers.filter(
        (m) => !m.id.startsWith('seed-') && m.id !== 'member-1' && m.id !== 'member-2'
      ),
    [rawMembers]
  );

  const resolvedMembers: ResolvedChoreMember[] = useMemo(
    () => resolveChoreMembers(members),
    [members]
  );

  const tasks = useMemo(
    () =>
      [...rawTasks].sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.createdAt.localeCompare(b.createdAt);
      }),
    [rawTasks]
  );

  const logsByCell = useMemo(() => {
    const map = new Map<string, ChoreLog>();
    for (const log of logs) {
      map.set(buildChoreLogId(log.taskId, log.date), log);
    }
    return map;
  }, [logs]);

  const logsByDate = useMemo(() => {
    const map = new Map<string, ChoreLog[]>();
    for (const log of logs) {
      const existing = map.get(log.date);
      if (existing) {
        existing.push(log);
      } else {
        map.set(log.date, [log]);
      }
    }
    return map;
  }, [logs]);

  async function addTask(name: string, icon: string = '🧹') {
    const trimmed = name.trim();
    if (!trimmed) return null;

    const currentTasks = await db.choreTasks.toArray();
    const maxSortOrder = currentTasks.reduce((max, t) => Math.max(max, t.sortOrder ?? 0), -1);
    const now = new Date().toISOString();

    const newTask: ChoreTask = {
      id: `chore-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: trimmed,
      icon: icon || '🧹',
      sortOrder: maxSortOrder + 1,
      createdAt: now,
      updatedAt: now
    };

    await db.choreTasks.add(newTask);
    pushSingleChoreTask(newTask).catch(console.warn);
    return newTask;
  }

  async function updateTask(id: string, changes: Partial<Pick<ChoreTask, 'name' | 'icon' | 'sortOrder'>>) {
    const updatedAt = new Date().toISOString();
    const sanitized: Partial<ChoreTask> = { ...changes, updatedAt };
    if (typeof sanitized.name === 'string') {
      sanitized.name = sanitized.name.trim();
    }

    await db.choreTasks.update(id, sanitized);
    const updated = await db.choreTasks.get(id);
    if (updated) {
      pushSingleChoreTask(updated).catch(console.warn);
    }
  }

  async function deleteTask(id: string) {
    const relatedLogs = await db.choreLogs.where('taskId').equals(id).toArray();
    await db.transaction('rw', [db.choreTasks, db.choreLogs], async () => {
      await db.choreTasks.delete(id);
      if (relatedLogs.length > 0) {
        await db.choreLogs.bulkDelete(relatedLogs.map((l) => l.id));
      }
    });

    deleteSingleChoreTask(id).catch(console.warn);
    for (const log of relatedLogs) {
      deleteSingleChoreLog(log.id).catch(console.warn);
    }
  }

  async function moveTask(fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex) return;
    const reordered = reorderChoreTasks(tasks, fromIndex, toIndex);
    if (reordered === tasks) return;

    const now = new Date().toISOString();
    const changed: ChoreTask[] = [];
    const oldOrderById = new Map(tasks.map((t) => [t.id, t.sortOrder]));

    for (const task of reordered) {
      if (oldOrderById.get(task.id) !== task.sortOrder) {
        changed.push({ ...task, updatedAt: now });
      }
    }

    if (changed.length === 0) return;

    await db.choreTasks.bulkPut(changed);
    for (const updatedTask of changed) {
      pushSingleChoreTask(updatedTask).catch(console.warn);
    }
  }

  async function seedDefaultTasks() {
    const existing = await db.choreTasks.toArray();
    if (existing.length > 0) return;

    const now = Date.now();
    const created: ChoreTask[] = DEFAULT_CHORE_SUGGESTIONS.map((item, idx) => {
      const iso = new Date(now + idx).toISOString();
      return {
        id: `chore-${now}-${idx}-${Math.random().toString(36).substring(2, 5)}`,
        name: item.name,
        icon: item.icon,
        sortOrder: idx,
        createdAt: iso,
        updatedAt: iso
      };
    });

    await db.choreTasks.bulkPut(created);
    for (const task of created) {
      pushSingleChoreTask(task).catch(console.warn);
    }
  }

  async function assignChoreLogMembers(
    taskId: string,
    dateKey: string,
    selectedMembers: ResolvedChoreMember[]
  ) {
    if (selectedMembers.length === 0) {
      await clearChoreLog(taskId, dateKey);
      return null;
    }

    const now = new Date().toISOString();
    const id = buildChoreLogId(taskId, dateKey);
    const encoded = encodeChoreLogParticipants(selectedMembers);

    const log: ChoreLog = {
      id,
      taskId,
      date: dateKey,
      memberId: encoded.memberId,
      memberName: encoded.memberName,
      memberInitials: encoded.memberInitials,
      memberColor: encoded.memberColor,
      completedAt: now,
      updatedAt: now
    };

    await db.choreLogs.put(log);
    pushSingleChoreLog(log).catch(console.warn);
    return log;
  }

  async function assignChoreLog(taskId: string, dateKey: string, member: ResolvedChoreMember) {
    return assignChoreLogMembers(taskId, dateKey, [member]);
  }

  async function clearChoreLog(taskId: string, dateKey: string) {
    const id = buildChoreLogId(taskId, dateKey);
    await db.choreLogs.delete(id);
    deleteSingleChoreLog(id).catch(console.warn);
  }

  async function addMember(name: string, color: string, avatarEmoji: string = '👤') {
    const newMember: HouseholdMember = {
      id: `member-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: name.trim(),
      color,
      avatarEmoji
    };
    await db.householdMembers.add(newMember);
    pushSingleMember(newMember).catch(console.warn);
    return newMember;
  }

  async function updateMember(id: string, changes: Partial<HouseholdMember>) {
    await db.householdMembers.update(id, changes);
    const updated = await db.householdMembers.get(id);
    if (updated) {
      pushSingleMember(updated).catch(console.warn);

      // Keep existing chore squares (both solo and joint) aligned with updated color/name
      const allLogs = await db.choreLogs.toArray();
      const affectedLogs = allLogs.filter((l) =>
        parseChoreLogParticipants(l).some((p) => p.memberId === id)
      );

      if (affectedLogs.length > 0) {
        const now = new Date().toISOString();
        const nextInitials = getMemberInitials(updated.name);
        const refreshedLogs: ChoreLog[] = affectedLogs.map((l) => {
          const participants = parseChoreLogParticipants(l).map((p) =>
            p.memberId === id
              ? {
                  id: p.memberId,
                  name: updated.name,
                  initials: nextInitials,
                  color: updated.color || p.memberColor
                }
              : {
                  id: p.memberId,
                  name: p.memberName,
                  initials: p.memberInitials,
                  color: p.memberColor
                }
          );
          const encoded = encodeChoreLogParticipants(participants);
          return {
            ...l,
            memberId: encoded.memberId,
            memberName: encoded.memberName,
            memberInitials: encoded.memberInitials,
            memberColor: encoded.memberColor,
            updatedAt: now
          };
        });
        await db.choreLogs.bulkPut(refreshedLogs);
        for (const refreshed of refreshedLogs) {
          pushSingleChoreLog(refreshed).catch(console.warn);
        }
      }
    }
  }

  async function deleteMember(id: string) {
    await db.householdMembers.delete(id);
    deleteSingleMember(id).catch(console.warn);
  }

  return {
    tasks,
    logs,
    logsByCell,
    logsByDate,
    members,
    resolvedMembers,
    addTask,
    updateTask,
    deleteTask,
    moveTask,
    seedDefaultTasks,
    assignChoreLog,
    assignChoreLogMembers,
    clearChoreLog,
    addMember,
    updateMember,
    deleteMember
  };
}
