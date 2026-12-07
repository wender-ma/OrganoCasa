import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarCheck2,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eraser,
  GripVertical,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { ChoreTask } from '../../types';
import { useChores } from '../../hooks/useChores';
import {
  buildChoreLogId,
  buildMonthCalendarWeeks,
  ChoreParticipant,
  formatMonthYearTitle,
  formatShortDayMonth,
  getMondayKeyOfDate,
  getWeekDays,
  parseChoreLogParticipants,
  parseDateKey,
  ResolvedChoreMember,
  shiftWeekStartKey,
  WeekDayInfo
} from '../../utils/choreCalendar';
import { MemberManagerModal } from '../reminders/MemberManagerModal';

const CHORE_EMOJI_OPTIONS = [
  '🍽️',
  '👕',
  '🧹',
  '🍳',
  '🗑️',
  '🧽',
  '🚿',
  '🛏️',
  '🐾',
  '🌿',
  '🧺',
  '🚗'
];

interface ActiveCellState {
  task: ChoreTask;
  day: WeekDayInfo;
}

export const ChoresView: React.FC = () => {
  const {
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
  } = useChores();

  const today = useMemo(() => new Date(), []);
  const currentWeekStartKey = useMemo(() => getMondayKeyOfDate(today), [today]);

  const [calendarYear, setCalendarYear] = useState(today.getFullYear());
  const [calendarMonth, setCalendarMonth] = useState(today.getMonth());
  const [selectedWeekStartKey, setSelectedWeekStartKey] = useState(currentWeekStartKey);
  const [isCalendarExpanded, setIsCalendarExpanded] = useState(true);

  const [activeCell, setActiveCell] = useState<ActiveCellState | null>(null);
  const [isCustomJointMode, setIsCustomJointMode] = useState(false);
  const [customJointIds, setCustomJointIds] = useState<string[]>([]);
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [isReordering, setIsReordering] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Add / Edit Chore Task modal state
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<ChoreTask | null>(null);
  const [taskNameInput, setTaskNameInput] = useState('');
  const [taskIconInput, setTaskIconInput] = useState('🧹');
  const [confirmDeleteTask, setConfirmDeleteTask] = useState(false);

  const weeklyTableRef = useRef<HTMLDivElement>(null);
  const reorderListRef = useRef<HTMLDivElement>(null);

  const memberMap = useMemo(() => {
    const map = new Map<string, ResolvedChoreMember>();
    for (const m of resolvedMembers) {
      map.set(m.id, m);
    }
    return map;
  }, [resolvedMembers]);

  const monthWeeks = useMemo(
    () => buildMonthCalendarWeeks(calendarYear, calendarMonth, today),
    [calendarYear, calendarMonth, today]
  );

  const selectedWeekDays = useMemo(
    () => getWeekDays(selectedWeekStartKey, today),
    [selectedWeekStartKey, today]
  );

  const selectedWeekRangeLabel = useMemo(() => {
    if (selectedWeekDays.length < 7) return '';
    return `${formatShortDayMonth(selectedWeekDays[0].dateKey)} a ${formatShortDayMonth(
      selectedWeekDays[6].dateKey
    )}`;
  }, [selectedWeekDays]);

  const selectedWeekDateSet = useMemo(
    () => new Set(selectedWeekDays.map((d) => d.dateKey)),
    [selectedWeekDays]
  );

  const activeTaskIds = useMemo(() => new Set(tasks.map((t) => t.id)), [tasks]);

  // Weekly & monthly stats per member (joint chores credit every participant!)
  const { weekTotalCount, weekJointCount, weekMemberCounts, monthMemberCounts } = useMemo(() => {
    const weekCounts = new Map<string, number>();
    const monthCounts = new Map<string, number>();
    let weekTotal = 0;
    let weekJoint = 0;

    const monthPrefix = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-`;

    for (const log of logs) {
      if (!activeTaskIds.has(log.taskId)) continue;
      const participants = parseChoreLogParticipants(log);
      const isInWeek = selectedWeekDateSet.has(log.date);
      const isInMonth = log.date.startsWith(monthPrefix);

      if (isInWeek) {
        weekTotal += 1;
        if (participants.length > 1) weekJoint += 1;
        for (const p of participants) {
          weekCounts.set(p.memberId, (weekCounts.get(p.memberId) || 0) + 1);
        }
      }
      if (isInMonth) {
        for (const p of participants) {
          monthCounts.set(p.memberId, (monthCounts.get(p.memberId) || 0) + 1);
        }
      }
    }

    return {
      weekTotalCount: weekTotal,
      weekJointCount: weekJoint,
      weekMemberCounts: weekCounts,
      monthMemberCounts: monthCounts
    };
  }, [logs, activeTaskIds, selectedWeekDateSet, calendarYear, calendarMonth]);

  // Navigation handlers
  const handlePrevMonth = () => {
    if (calendarMonth === 0) {
      setCalendarYear((y) => y - 1);
      setCalendarMonth(11);
    } else {
      setCalendarMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calendarMonth === 11) {
      setCalendarYear((y) => y + 1);
      setCalendarMonth(0);
    } else {
      setCalendarMonth((m) => m + 1);
    }
  };

  const handleGoToToday = () => {
    const now = new Date();
    setCalendarYear(now.getFullYear());
    setCalendarMonth(now.getMonth());
    setSelectedWeekStartKey(getMondayKeyOfDate(now));
  };

  const handleSelectWeekFromCalendar = (weekStartKey: string) => {
    setSelectedWeekStartKey(weekStartKey);
    requestAnimationFrame(() => {
      weeklyTableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const handleShiftSelectedWeek = (deltaWeeks: number) => {
    const nextStartKey = shiftWeekStartKey(selectedWeekStartKey, deltaWeeks);
    setSelectedWeekStartKey(nextStartKey);
    // Keep monthly calendar synced to the Thursday (middle) of the selected week
    const midWeekDate = parseDateKey(nextStartKey);
    midWeekDate.setDate(midWeekDate.getDate() + 3);
    setCalendarYear(midWeekDate.getFullYear());
    setCalendarMonth(midWeekDate.getMonth());
  };

  // Task Modal handlers
  const openCreateTaskModal = () => {
    setEditingTask(null);
    setTaskNameInput('');
    setTaskIconInput('🧹');
    setConfirmDeleteTask(false);
    setIsTaskModalOpen(true);
  };

  const openEditTaskModal = (task: ChoreTask) => {
    setEditingTask(task);
    setTaskNameInput(task.name);
    setTaskIconInput(task.icon || '🧹');
    setConfirmDeleteTask(false);
    setIsTaskModalOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskNameInput.trim()) return;

    if (editingTask) {
      await updateTask(editingTask.id, {
        name: taskNameInput.trim(),
        icon: taskIconInput
      });
    } else {
      await addTask(taskNameInput.trim(), taskIconInput);
    }

    setIsTaskModalOpen(false);
    setEditingTask(null);
    setTaskNameInput('');
  };

  const handleDeleteTask = async () => {
    if (!editingTask) return;
    if (!confirmDeleteTask) {
      setConfirmDeleteTask(true);
      return;
    }
    await deleteTask(editingTask.id);
    setIsTaskModalOpen(false);
    setEditingTask(null);
    setConfirmDeleteTask(false);
  };

  // Cell assignment
  const activeCellLog = activeCell
    ? logsByCell.get(buildChoreLogId(activeCell.task.id, activeCell.day.dateKey))
    : undefined;

  const activeCellParticipants: ChoreParticipant[] = useMemo(
    () => (activeCellLog ? parseChoreLogParticipants(activeCellLog, memberMap) : []),
    [activeCellLog, memberMap]
  );

  const openCellPicker = (task: ChoreTask, day: WeekDayInfo) => {
    setIsCustomJointMode(false);
    setCustomJointIds([]);
    setActiveCell({ task, day });
  };

  const closeCellPicker = () => {
    setActiveCell(null);
    setIsCustomJointMode(false);
    setCustomJointIds([]);
  };

  const handleSelectMemberForCell = async (member: ResolvedChoreMember) => {
    if (!activeCell) return;
    if (
      activeCellParticipants.length === 1 &&
      activeCellParticipants[0].memberId === member.id
    ) {
      await clearChoreLog(activeCell.task.id, activeCell.day.dateKey);
    } else {
      await assignChoreLog(activeCell.task.id, activeCell.day.dateKey, member);
    }
    closeCellPicker();
  };

  const handleSelectAllMembersJoint = async () => {
    if (!activeCell || resolvedMembers.length < 2) return;
    const isAllAlreadySelected =
      activeCellParticipants.length === resolvedMembers.length &&
      resolvedMembers.every((m) => activeCellParticipants.some((p) => p.memberId === m.id));

    if (isAllAlreadySelected) {
      await clearChoreLog(activeCell.task.id, activeCell.day.dateKey);
    } else {
      await assignChoreLogMembers(activeCell.task.id, activeCell.day.dateKey, resolvedMembers);
    }
    closeCellPicker();
  };

  const handleToggleCustomJointMode = () => {
    if (!isCustomJointMode) {
      const existingIds = activeCellParticipants
        .map((p) => p.memberId)
        .filter((id) => memberMap.has(id));
      setCustomJointIds(existingIds);
      setIsCustomJointMode(true);
    } else {
      setIsCustomJointMode(false);
    }
  };

  const handleToggleCustomJointMember = (memberId: string) => {
    setCustomJointIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const handleConfirmCustomJoint = async () => {
    if (!activeCell) return;
    const chosen = resolvedMembers.filter((m) => customJointIds.includes(m.id));
    await assignChoreLogMembers(activeCell.task.id, activeCell.day.dateKey, chosen);
    closeCellPicker();
  };

  const handleClearActiveCell = async () => {
    if (!activeCell) return;
    await clearChoreLog(activeCell.task.id, activeCell.day.dateKey);
    closeCellPicker();
  };

  // Pointer drag-and-drop handlers for touch & desktop reordering
  const handleDragHandlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    index: number
  ) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragIndex(index);
    setDragOverIndex(index);
  };

  const handleDragHandlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragIndex === null || !reorderListRef.current) return;
    const rows = reorderListRef.current.querySelectorAll<HTMLElement>('[data-chore-index]');
    let targetIdx = dragOverIndex ?? dragIndex;

    for (let i = 0; i < rows.length; i += 1) {
      const rect = rows[i].getBoundingClientRect();
      const midpoint = rect.top + rect.height / 2;
      if (e.clientY < midpoint) {
        targetIdx = i;
        break;
      }
      targetIdx = i;
    }

    if (targetIdx !== dragOverIndex) {
      setDragOverIndex(targetIdx);
    }
  };

  const handleDragHandlePointerEnd = async (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragIndex === null) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const from = dragIndex;
    const to = dragOverIndex;
    setDragIndex(null);
    setDragOverIndex(null);

    if (to !== null && from !== to) {
      await moveTask(from, to);
    }
  };

  const isViewingCurrentWeek = selectedWeekStartKey === currentWeekStartKey;

  return (
    <div className="space-y-4 pb-16 w-full min-w-0">
      {/* Top Banner */}
      <div className="bg-gradient-to-br from-emerald-600 via-teal-600 to-cyan-600 rounded-3xl p-4 sm:p-5 text-white shadow-lg">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center space-x-2">
              <CalendarCheck2 className="w-5 h-5 text-emerald-100 shrink-0" />
              <h2 className="text-lg font-extrabold tracking-tight truncate">
                Tarefas Domésticas
              </h2>
            </div>
            <p className="text-xs text-emerald-100/95 mt-0.5 leading-snug">
              Toque em uma semana do calendário e marque quem fez cada tarefa.
            </p>
          </div>

          <div className="flex items-center space-x-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsMemberModalOpen(true)}
              className="px-2.5 py-1.5 bg-white/15 hover:bg-white/25 backdrop-blur-xs rounded-xl text-xs font-semibold flex items-center space-x-1 transition-colors"
              title="Gerenciar pessoas e cores"
            >
              <Users className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Membros</span>
            </button>
            <button
              type="button"
              onClick={openCreateTaskModal}
              className="px-2.5 py-1.5 bg-white text-emerald-700 hover:bg-emerald-50 rounded-xl text-xs font-bold flex items-center space-x-1 shadow-xs transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tarefa</span>
            </button>
          </div>
        </div>

        {/* Quick Weekly Summary Strip */}
        <div className="mt-3 pt-3 border-t border-white/15 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-emerald-50 font-medium">
            Semana <span className="font-bold text-white">{selectedWeekRangeLabel}</span>:{' '}
            <span className="font-extrabold text-white">{weekTotalCount}</span>{' '}
            {weekTotalCount === 1 ? 'feita' : 'feitas'}
            {weekJointCount > 0 && (
              <span className="ml-1.5 px-1.5 py-0.5 rounded-md bg-white/15 text-[10px] font-bold text-white">
                {weekJointCount} {weekJointCount === 1 ? 'juntos' : 'juntos'}
              </span>
            )}
          </div>

          {resolvedMembers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {resolvedMembers.map((member) => {
                const count = weekMemberCounts.get(member.id) || 0;
                return (
                  <div
                    key={member.id}
                    className="flex items-center space-x-1 bg-black/20 backdrop-blur-xs rounded-lg px-1.5 py-0.5"
                    title={`${member.name}: ${count} na semana`}
                  >
                    <span
                      className="w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-extrabold text-white shadow-2xs"
                      style={{ backgroundColor: member.color }}
                    >
                      {member.initials}
                    </span>
                    <span className="text-[11px] font-bold text-white pr-0.5">{count}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Monthly Calendar Card (Phone-Calendar Style) */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        {/* Calendar Header */}
        <div className="px-3.5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center space-x-1">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1.5 rounded-xl text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Mês anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center space-x-1.5 px-1">
              <CalendarDays className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white capitalize">
                {formatMonthYearTitle(calendarYear, calendarMonth)}
              </h3>
            </div>
            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1.5 rounded-xl text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Próximo mês"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center space-x-1.5">
            {!isViewingCurrentWeek && (
              <button
                type="button"
                onClick={handleGoToToday}
                className="px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors"
              >
                Hoje
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsCalendarExpanded((prev) => !prev)}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={isCalendarExpanded ? 'Recolher calendário' : 'Expandir calendário'}
            >
              {isCalendarExpanded ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Calendar Grid */}
        {isCalendarExpanded && (
          <div className="p-2.5 sm:p-3 space-y-1">
            {/* Weekday labels */}
            <div className="grid grid-cols-7 gap-0.5 px-1.5 pb-1">
              {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((label) => (
                <div
                  key={label}
                  className="text-center text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500"
                >
                  {label}
                </div>
              ))}
            </div>

            {/* Clickable Week Rows */}
            <div className="space-y-1">
              {monthWeeks.map((week) => {
                const isSelected = week.weekStartKey === selectedWeekStartKey;
                return (
                  <button
                    key={week.weekStartKey}
                    type="button"
                    onClick={() => handleSelectWeekFromCalendar(week.weekStartKey)}
                    className={`w-full grid grid-cols-7 gap-0.5 px-1.5 py-1.5 rounded-2xl transition-all text-left ${
                      isSelected
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/50 ring-2 ring-emerald-500/80 shadow-2xs'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                    aria-label={`Abrir semana de ${week.rangeLabel}`}
                  >
                    {week.days.map((day) => {
                      const dayLogs = (logsByDate.get(day.dateKey) || []).filter((l) =>
                        activeTaskIds.has(l.taskId)
                      );
                      // Show up to 4 colored dots across participants who completed chores on this day
                      const dotColors = dayLogs
                        .flatMap((l) => parseChoreLogParticipants(l, memberMap))
                        .slice(0, 4)
                        .map((p) => p.memberColor);

                      return (
                        <div
                          key={day.dateKey}
                          className="flex flex-col items-center justify-center py-0.5"
                        >
                          <span
                            className={`w-7 h-7 rounded-full flex items-center justify-center text-xs transition-colors ${
                              day.isToday
                                ? 'bg-emerald-600 text-white font-extrabold shadow-xs'
                                : day.inCurrentMonth
                                  ? isSelected
                                    ? 'text-emerald-950 dark:text-emerald-100 font-bold'
                                    : 'text-slate-800 dark:text-slate-200 font-semibold'
                                  : 'text-slate-300 dark:text-slate-600 font-medium'
                            }`}
                          >
                            {day.dayNumber}
                          </span>
                          <div className="h-2 mt-0.5 flex items-center justify-center gap-0.5">
                            {dotColors.map((dotColor, idx) => (
                              <span
                                key={`${day.dateKey}-dot-${idx}`}
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ backgroundColor: dotColor }}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] text-center text-slate-400 dark:text-slate-500 pt-1">
              Toque em qualquer semana acima para visualizar ou preencher a tabela abaixo.
            </p>
          </div>
        )}
      </div>

      {/* Weekly Chores Table Card */}
      <div
        ref={weeklyTableRef}
        className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden"
      >
        {/* Weekly Header */}
        <div className="px-3.5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center space-x-1 min-w-0">
            <button
              type="button"
              onClick={() => handleShiftSelectedWeek(-1)}
              className="p-1.5 rounded-xl text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
              aria-label="Semana anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center space-x-1.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {selectedWeekRangeLabel}
                </h3>
                {isViewingCurrentWeek && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                    Atual
                  </span>
                )}
              </div>
              <span className="text-[11px] text-slate-400 dark:text-slate-500 block">
                {isReordering
                  ? 'Arraste ou use as setas para mudar a ordem'
                  : 'Toque em um quadradinho para marcar quem fez'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleShiftSelectedWeek(1)}
              className="p-1.5 rounded-xl text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
              aria-label="Próxima semana"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center space-x-1.5 shrink-0">
            {tasks.length > 1 && (
              <button
                type="button"
                onClick={() => setIsReordering((prev) => !prev)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-1 transition-colors ${
                  isReordering
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
                title={isReordering ? 'Concluir organização' : 'Organizar ordem das tarefas'}
              >
                {isReordering ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Concluir</span>
                  </>
                ) : (
                  <>
                    <ArrowUpDown className="w-3.5 h-3.5" />
                    <span>Ordem</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={openCreateTaskModal}
              className="px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 text-xs font-bold flex items-center space-x-1 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova</span>
            </button>
          </div>
        </div>

        {/* Empty State, Reorder List, or Weekly Grid Table */}
        {tasks.length === 0 ? (
          <div className="p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-xs mx-auto">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Monte o quadro de tarefas da casa
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Comece com tarefas comuns do dia a dia ou crie sua própria lista personalizada.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={seedDefaultTasks}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm flex items-center justify-center space-x-1.5 transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>Carregar tarefas sugeridas</span>
              </button>
              <button
                type="button"
                onClick={openCreateTaskModal}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center space-x-1.5 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Criar primeira tarefa</span>
              </button>
            </div>
          </div>
        ) : isReordering ? (
          <div ref={reorderListRef} className="p-3 space-y-2">
            {tasks.map((task, idx) => {
              const isDragging = dragIndex === idx;
              const isDropTarget =
                dragIndex !== null && dragOverIndex === idx && dragIndex !== idx;

              return (
                <div
                  key={task.id}
                  data-chore-index={idx}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-2xl border transition-all ${
                    isDragging
                      ? 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/50 shadow-md scale-[1.01]'
                      : isDropTarget
                        ? 'border-emerald-400 border-dashed bg-emerald-50/40 dark:bg-emerald-950/30'
                        : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onPointerDown={(e) => handleDragHandlePointerDown(e, idx)}
                      onPointerMove={handleDragHandlePointerMove}
                      onPointerUp={handleDragHandlePointerEnd}
                      onPointerCancel={handleDragHandlePointerEnd}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing touch-none shrink-0"
                      aria-label={`Arrastar ${task.name}`}
                      title="Segure e arraste para reordenar"
                    >
                      <GripVertical className="w-4 h-4" />
                    </button>
                    <span className="w-5 text-center text-[11px] font-bold text-slate-400 dark:text-slate-500 shrink-0">
                      {idx + 1}
                    </span>
                    <span className="text-lg leading-none shrink-0">{task.icon || '🧹'}</span>
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {task.name}
                    </span>
                  </div>

                  <div className="flex items-center space-x-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveTask(idx, idx - 1)}
                      disabled={idx === 0}
                      className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:text-emerald-600 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                      aria-label={`Mover ${task.name} para cima`}
                      title="Mover para cima"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveTask(idx, idx + 1)}
                      disabled={idx === tasks.length - 1}
                      className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:text-emerald-600 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                      aria-label={`Mover ${task.name} para baixo`}
                      title="Mover para baixo"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-900 text-left py-2.5 pl-3.5 pr-2 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 min-w-[116px] sm:min-w-[155px] shadow-[2px_0_4px_-2px_rgba(15,23,42,0.06)]">
                    Tarefa
                  </th>
                  {selectedWeekDays.map((day) => (
                    <th
                      key={day.dateKey}
                      className={`py-2 px-1 text-center min-w-[38px] sm:min-w-[46px] ${
                        day.isToday ? 'bg-emerald-50/70 dark:bg-emerald-950/40' : ''
                      }`}
                    >
                      <span
                        className={`block text-[10px] font-bold uppercase tracking-tight ${
                          day.isToday
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {day.shortLabel}
                      </span>
                      <span
                        className={`inline-flex items-center justify-center text-[10px] font-bold mt-0.5 ${
                          day.isToday
                            ? 'w-5 h-5 rounded-full bg-emerald-600 text-white'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {day.dayNumber}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {tasks.map((task) => (
                  <tr key={task.id} className="group">
                    {/* Sticky Task Name Cell */}
                    <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 py-2.5 pl-3 pr-2 align-middle shadow-[2px_0_4px_-2px_rgba(15,23,42,0.06)]">
                      <button
                        type="button"
                        onClick={() => openEditTaskModal(task)}
                        className="w-full flex items-center space-x-2 text-left group/task rounded-xl py-0.5 px-1 -mx-1 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors"
                        title="Toque para editar ou excluir esta tarefa"
                      >
                        <span className="text-base leading-none shrink-0">{task.icon || '🧹'}</span>
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-tight line-clamp-2 flex-1 min-w-0">
                          {task.name}
                        </span>
                        <Pencil className="w-3 h-3 text-slate-300 dark:text-slate-600 opacity-0 group-hover/task:opacity-100 transition-opacity shrink-0 hidden sm:block" />
                      </button>
                    </td>

                    {/* 7 Day Cells */}
                    {selectedWeekDays.map((day) => {
                      const log = logsByCell.get(buildChoreLogId(task.id, day.dateKey));
                      const participants = log
                        ? parseChoreLogParticipants(log, memberMap)
                        : [];
                      const isJoint = participants.length > 1;
                      const namesLabel = participants.map((p) => p.memberName).join(' + ');

                      return (
                        <td
                          key={day.dateKey}
                          className={`py-2 px-0.5 text-center align-middle ${
                            day.isToday ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => openCellPicker(task, day)}
                            className={`w-8 h-8 sm:w-9 sm:h-9 mx-auto rounded-xl overflow-hidden flex items-center justify-center transition-transform active:scale-90 ${
                              log
                                ? 'text-white font-extrabold tracking-tight shadow-xs'
                                : day.isToday
                                  ? 'border border-dashed border-emerald-300 dark:border-emerald-700 bg-white/80 dark:bg-slate-800/60 hover:border-emerald-500'
                                  : 'border border-dashed border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 hover:border-emerald-400 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30'
                            }`}
                            style={
                              participants.length === 1
                                ? { backgroundColor: participants[0].memberColor }
                                : participants.length > 2
                                  ? {
                                      background: `linear-gradient(135deg, ${participants
                                        .map((p) => p.memberColor)
                                        .join(', ')})`
                                    }
                                  : undefined
                            }
                            title={
                              log
                                ? `${task.name} (${day.shortLabel} ${day.dayNumber}): ${
                                    isJoint ? `Juntos (${namesLabel})` : namesLabel
                                  }`
                                : `Marcar ${task.name} em ${day.shortLabel} ${day.dayNumber}`
                            }
                            aria-label={
                              log
                                ? `${task.name} em ${day.fullLabel}: feito por ${namesLabel}`
                                : `Marcar quem fez ${task.name} em ${day.fullLabel}`
                            }
                          >
                            {participants.length === 1 ? (
                              <span className="text-[11px] sm:text-xs leading-none">
                                {participants[0].memberInitials}
                              </span>
                            ) : participants.length === 2 ? (
                              <span className="w-full h-full flex flex-col">
                                <span
                                  className="flex-1 w-full flex items-center justify-center text-[9px] sm:text-[10px] font-extrabold leading-none text-white"
                                  style={{ backgroundColor: participants[0].memberColor }}
                                >
                                  {participants[0].memberInitials}
                                </span>
                                <span
                                  className="flex-1 w-full flex items-center justify-center text-[9px] sm:text-[10px] font-extrabold leading-none text-white border-t border-white/30"
                                  style={{ backgroundColor: participants[1].memberColor }}
                                >
                                  {participants[1].memberInitials}
                                </span>
                              </span>
                            ) : participants.length > 2 ? (
                              <span className="text-[10px] sm:text-[11px] font-extrabold leading-none drop-shadow-xs">
                                {participants.length}×
                              </span>
                            ) : null}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Member Legend & Scoreboard Card */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Legenda e Placar da Casa
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setIsMemberModalOpen(true)}
            className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
          >
            Editar cores / pessoas
          </button>
        </div>

        {resolvedMembers.length === 0 ? (
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Adicione os moradores da casa para marcar as tarefas com as iniciais e cores de cada um.
            </p>
            <button
              type="button"
              onClick={() => setIsMemberModalOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0"
            >
              + Pessoa
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {resolvedMembers.map((member) => {
              const wCount = weekMemberCounts.get(member.id) || 0;
              const mCount = monthMemberCounts.get(member.id) || 0;
              return (
                <div
                  key={member.id}
                  className="flex items-center justify-between p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 min-w-0"
                >
                  <div className="flex items-center space-x-2.5 min-w-0">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-extrabold text-white shadow-xs shrink-0"
                      style={{ backgroundColor: member.color }}
                    >
                      {member.initials}
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">
                        {member.name}
                      </span>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 block">
                        {mCount} no mês
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0 pl-2">
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white block leading-none">
                      {wCount}
                    </span>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">
                      semana
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 1-Tap Cell Member Assignment Modal (rendered via Portal to escape iOS <main> stacking context) */}
      {activeCell &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={closeCellPicker}
          >
            <div
              className="bg-white dark:bg-slate-900 rounded-3xl max-w-sm w-full max-h-[85dvh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center space-x-2.5 min-w-0">
                  <span className="text-2xl leading-none shrink-0">
                    {activeCell.task.icon || '🧹'}
                  </span>
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {activeCell.task.name}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {activeCell.day.fullLabel}, {formatShortDayMonth(activeCell.day.dateKey)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeCellPicker}
                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 space-y-2.5 overflow-y-auto flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {isCustomJointMode
                      ? 'Selecione quem fez junto:'
                      : 'Quem fez essa tarefa?'}
                  </p>
                  {resolvedMembers.length > 2 && (
                    <button
                      type="button"
                      onClick={handleToggleCustomJointMode}
                      className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      {isCustomJointMode ? 'Voltar (1 toque)' : 'Escolher vários'}
                    </button>
                  )}
                </div>

                {resolvedMembers.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 text-center space-y-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Nenhum morador cadastrado ainda. Adicione as pessoas da casa para marcar as tarefas.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        closeCellPicker();
                        setIsMemberModalOpen(true);
                      }}
                      className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center space-x-1.5"
                    >
                      <Users className="w-4 h-4" />
                      <span>Cadastrar Pessoas da Casa</span>
                    </button>
                  </div>
                ) : isCustomJointMode ? (
                  <div className="space-y-2">
                    {resolvedMembers.map((member) => {
                      const isChecked = customJointIds.includes(member.id);
                      return (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => handleToggleCustomJointMember(member.id)}
                          className={`w-full flex items-center justify-between p-2.5 rounded-2xl border transition-all active:scale-[0.99] ${
                            isChecked
                              ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/50'
                              : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="flex items-center space-x-3 min-w-0">
                            <span
                              className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-extrabold text-white shadow-xs shrink-0"
                              style={{ backgroundColor: member.color }}
                            >
                              {member.initials}
                            </span>
                            <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {member.name}
                            </span>
                          </div>

                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border ${
                              isChecked
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {isChecked && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={handleConfirmCustomJoint}
                      disabled={customJointIds.length === 0}
                      className="w-full py-2.5 mt-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 flex items-center justify-center space-x-1.5"
                    >
                      <Users className="w-4 h-4" />
                      <span>
                        Salvar ({customJointIds.length}{' '}
                        {customJointIds.length === 1 ? 'pessoa' : 'pessoas'})
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {resolvedMembers.map((member) => {
                      const isSelectedSolo =
                        activeCellParticipants.length === 1 &&
                        activeCellParticipants[0].memberId === member.id;
                      return (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => handleSelectMemberForCell(member)}
                          className={`w-full flex items-center justify-between p-2.5 rounded-2xl border transition-all active:scale-[0.99] ${
                            isSelectedSolo
                              ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/50'
                              : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="flex items-center space-x-3 min-w-0">
                            <span
                              className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-extrabold text-white shadow-xs shrink-0"
                              style={{ backgroundColor: member.color }}
                            >
                              {member.initials}
                            </span>
                            <div className="text-left min-w-0">
                              <span className="text-sm font-bold text-slate-900 dark:text-white block truncate">
                                {member.name}
                              </span>
                              {isSelectedSolo && (
                                <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  Marcado • toque novamente para desmarcar
                                </span>
                              )}
                            </div>
                          </div>

                          {isSelectedSolo && (
                            <span className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {/* 1-Tap Joint Action Option ("Os 2 juntos" / "Todos juntos") */}
                    {resolvedMembers.length >= 2 && (() => {
                      const isAllSelected =
                        activeCellParticipants.length === resolvedMembers.length &&
                        resolvedMembers.every((m) =>
                          activeCellParticipants.some((p) => p.memberId === m.id)
                        );
                      return (
                        <button
                          type="button"
                          onClick={handleSelectAllMembersJoint}
                          className={`w-full flex items-center justify-between p-2.5 rounded-2xl border transition-all active:scale-[0.99] ${
                            isAllSelected
                              ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/50'
                              : 'border-dashed border-emerald-400/80 dark:border-emerald-700 bg-emerald-50/35 dark:bg-emerald-950/25 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/45'
                          }`}
                        >
                          <div className="flex items-center space-x-3 min-w-0">
                            {resolvedMembers.length === 2 ? (
                              <span className="w-10 h-10 rounded-xl overflow-hidden flex flex-col shadow-xs shrink-0">
                                <span
                                  className="flex-1 w-full flex items-center justify-center text-[10px] font-extrabold leading-none text-white"
                                  style={{ backgroundColor: resolvedMembers[0].color }}
                                >
                                  {resolvedMembers[0].initials}
                                </span>
                                <span
                                  className="flex-1 w-full flex items-center justify-center text-[10px] font-extrabold leading-none text-white border-t border-white/30"
                                  style={{ backgroundColor: resolvedMembers[1].color }}
                                >
                                  {resolvedMembers[1].initials}
                                </span>
                              </span>
                            ) : (
                              <span
                                className="w-10 h-10 rounded-xl flex items-center justify-center text-xs font-extrabold text-white shadow-xs shrink-0"
                                style={{
                                  background: `linear-gradient(135deg, ${resolvedMembers
                                    .map((m) => m.color)
                                    .join(', ')})`
                                }}
                              >
                                {resolvedMembers.length}×
                              </span>
                            )}

                            <div className="text-left min-w-0">
                              <span className="text-sm font-bold text-slate-900 dark:text-white block truncate">
                                {resolvedMembers.length === 2
                                  ? 'Juntos (Os 2)'
                                  : `Juntos (Todos · ${resolvedMembers.length})`}
                              </span>
                              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 block truncate">
                                {isAllSelected
                                  ? 'Ação conjunta marcada • toque para desmarcar'
                                  : resolvedMembers.map((m) => m.name).join(' + ')}
                              </span>
                            </div>
                          </div>

                          {isAllSelected ? (
                            <span className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          ) : (
                            <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mr-1" />
                          )}
                        </button>
                      );
                    })()}
                  </div>
                )}

                {activeCellLog && !isCustomJointMode && (
                  <button
                    type="button"
                    onClick={handleClearActiveCell}
                    className="w-full py-2.5 mt-1 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100/80 dark:hover:bg-rose-950/60 text-xs font-bold flex items-center justify-center space-x-1.5 transition-colors"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    <span>Limpar marcação</span>
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Add / Edit Chore Task Modal (rendered via Portal) */}
      {isTaskModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setIsTaskModalOpen(false)}
          >
            <div
              className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full max-h-[85dvh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
                <h3 className="font-bold text-slate-900 dark:text-white text-base">
                  {editingTask ? 'Editar Tarefa Doméstica' : 'Nova Tarefa Doméstica'}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsTaskModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveTask} className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nome da Tarefa *
                  </label>
                  <input
                    type="text"
                    value={taskNameInput}
                    onChange={(e) => setTaskNameInput(e.target.value)}
                    placeholder="Ex: Lavar louça, Passar pano, Cuidar do pet..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    autoFocus
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Ícone
                  </label>
                  <div className="grid grid-cols-6 gap-2">
                    {CHORE_EMOJI_OPTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => setTaskIconInput(emoji)}
                        className={`h-10 rounded-xl flex items-center justify-center text-xl border transition-all ${
                          taskIconInput === emoji
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950 scale-105 shadow-2xs'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2">
                  {editingTask ? (
                    <button
                      type="button"
                      onClick={handleDeleteTask}
                      className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-colors ${
                        confirmDeleteTask
                          ? 'bg-rose-600 text-white hover:bg-rose-700'
                          : 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/70'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{confirmDeleteTask ? 'Confirmar exclusão' : 'Excluir'}</span>
                    </button>
                  ) : (
                    <div />
                  )}

                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => setIsTaskModalOpen(false)}
                      className="px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={!taskNameInput.trim()}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
                    >
                      {editingTask ? 'Salvar Alterações' : 'Adicionar Tarefa'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Member Manager Modal (with inline color customization) */}
      <MemberManagerModal
        isOpen={isMemberModalOpen}
        members={members}
        onClose={() => setIsMemberModalOpen(false)}
        onAddMember={addMember}
        onUpdateMember={updateMember}
        onDeleteMember={deleteMember}
      />
    </div>
  );
};
