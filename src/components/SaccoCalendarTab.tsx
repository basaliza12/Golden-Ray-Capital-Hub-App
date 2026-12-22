import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  Clock,
  MapPin,
  Award,
  Filter,
  Trash2,
} from 'lucide-react';
import { Member, Meeting, CalendarCustomEvent } from '../types';
import { getSaccoFinancialYearSchedule } from '../utils/financialYear';

interface SaccoCalendarTabProps {
  currentMember: Member;
  isCommittee: boolean;
  isSystemAdmin?: boolean;
  meetings: Meeting[];
  customEvents?: CalendarCustomEvent[];
  dismissedEventIds?: string[];
  saccoStartDate?: string;
  onAddCalendarEvent?: (event: {
    title: string;
    date: string;
    category: CalendarCustomEvent['category'];
    description: string;
    location: string;
  }) => Promise<boolean> | void;
  onDeleteCalendarEvent?: (eventId: string) => Promise<boolean> | void;
  onDeleteMeeting?: (meetingId: string) => Promise<boolean> | void;
  onDismissCalendarEvent?: (eventId: string) => Promise<boolean> | void;
}

interface CompiledCalendarEvent {
  id: string;
  rawId: string;
  sourceKind: 'custom' | 'meeting' | 'generated';
  title: string;
  date: string;
  category: string;
  description: string;
  location: string;
}

export const SaccoCalendarTab: React.FC<SaccoCalendarTabProps> = ({
  isCommittee,
  isSystemAdmin = false,
  meetings,
  customEvents,
  dismissedEventIds = [],
  saccoStartDate = '2025-01-01',
  onAddCalendarEvent,
  onDeleteCalendarEvent,
  onDeleteMeeting,
  onDismissCalendarEvent,
}) => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<'day' | 'month' | 'year'>('month');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('All');
  const [selectedDateFilter, setSelectedDateFilter] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Local fallback stores if parent callbacks aren't supplied
  const [localCustomEvents, setLocalCustomEvents] = useState<CalendarCustomEvent[]>([]);
  const [localDismissedIds, setLocalDismissedIds] = useState<string[]>([]);

  const effectiveCustomEvents = customEvents ?? localCustomEvents;
  const effectiveDismissedIds = useMemo(
    () => Array.from(new Set([...dismissedEventIds, ...localDismissedIds])),
    [dismissedEventIds, localDismissedIds]
  );

  // Inline delete confirmation state (never uses window.confirm)
  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(null);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventDate, setNewEventDate] = useState(new Date().toISOString().split('T')[0]);
  const [newEventCategory, setNewEventCategory] = useState<CalendarCustomEvent['category']>('Meeting');
  const [newEventDesc, setNewEventDesc] = useState('');
  const [newEventLocation, setNewEventLocation] = useState('Najjera Headquarters');

  const canDeleteAnyEvent =
    isSystemAdmin && Boolean(onDeleteCalendarEvent || onDeleteMeeting || onDismissCalendarEvent);

  // Compute SACCO financial schedule based on saccoStartDate
  const fySchedule = getSaccoFinancialYearSchedule(new Date(), saccoStartDate);

  // Date navigation
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const day = currentDate.getDate();

  const formatYmd = (y: number, mZero: number, d: number) =>
    `${y}-${String(mZero + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const todayStr = formatYmd(
    new Date().getFullYear(),
    new Date().getMonth(),
    new Date().getDate()
  );
  const activeDayStr = formatYmd(year, month, day);

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const weekdayNames = [
    'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
  ];

  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const goPrev = () => {
    setSelectedDateFilter(null);
    if (viewMode === 'day') {
      setCurrentDate(new Date(year, month, day - 1));
    } else if (viewMode === 'year') {
      setCurrentDate(new Date(year - 1, month, 1));
    } else {
      setCurrentDate(new Date(year, month - 1, 1));
    }
  };

  const goNext = () => {
    setSelectedDateFilter(null);
    if (viewMode === 'day') {
      setCurrentDate(new Date(year, month, day + 1));
    } else if (viewMode === 'year') {
      setCurrentDate(new Date(year + 1, month, 1));
    } else {
      setCurrentDate(new Date(year, month + 1, 1));
    }
  };

  const goToday = () => {
    const now = new Date();
    setSelectedDateFilter(null);
    setCurrentDate(now);
  };

  // Compile all events for Day, Month, or Year view
  const allEvents = useMemo<CompiledCalendarEvent[]>(() => {
    // 1. Weekly Fridays (full year when in year view, active month otherwise)
    const fridayEvents: CompiledCalendarEvent[] = [];
    const startMonth = viewMode === 'year' ? 0 : month;
    const endMonth = viewMode === 'year' ? 11 : month;
    for (let mIdx = startMonth; mIdx <= endMonth; mIdx++) {
      const mDays = new Date(year, mIdx + 1, 0).getDate();
      for (let d = 1; d <= mDays; d++) {
        const testDate = new Date(year, mIdx, d);
        if (testDate.getDay() === 5) {
          const dateStr = formatYmd(year, mIdx, d);
          fridayEvents.push({
            id: `fri-${dateStr}`,
            rawId: `fri-${dateStr}`,
            sourceKind: 'generated',
            title: 'Weekly Friday Contribution & Meeting (Deadline 12:00 Noon)',
            date: dateStr,
            category: 'Financial',
            description: 'Weekly share contribution deadline (12:00 Noon), 24h meeting reminder, and weekly review.',
            location: 'Najjera Office & Online Live Meeting Room',
          });
        }
      }
    }

    // 2. Scheduled meetings
    const meetingEvents: CompiledCalendarEvent[] = meetings.map((m) => ({
      id: `m-${m.id}`,
      rawId: m.id,
      sourceKind: 'meeting',
      title: m.title,
      date: m.date,
      category: 'Meeting',
      description: m.agenda || m.notes || 'SACCO Executive / Member Meeting',
      location: m.location || 'Online / Najjera',
    }));

    // 3. Dynamic financial year milestones
    const milestoneEvents: CompiledCalendarEvent[] = [];
    const matchesRange = (dateStr: string) => {
      const parts = dateStr.split('-');
      const yNum = Number(parts[0]);
      const mNum = Number(parts[1]);
      if (yNum !== year) return false;
      return viewMode === 'year' ? true : mNum === month + 1;
    };

    if (matchesRange(fySchedule.fyStartDate)) {
      milestoneEvents.push({
        id: `ms-start-${fySchedule.fyStartDate}`,
        rawId: `ms-start-${fySchedule.fyStartDate}`,
        sourceKind: 'generated',
        title: 'Start of SACCO Financial Year',
        date: fySchedule.fyStartDate,
        category: 'Governance',
        description: 'New financial year commences. Committee active term begins.',
        location: 'Golden Ray Capital Hub',
      });
    }
    if (matchesRange(fySchedule.votingDate)) {
      milestoneEvents.push({
        id: `ms-vote-${fySchedule.votingDate}`,
        rawId: `ms-vote-${fySchedule.votingDate}`,
        sourceKind: 'generated',
        title: 'Annual Committee Elections & Voting',
        date: fySchedule.votingDate,
        category: 'Governance',
        description: 'Voting opens for Executive Committee members (two weeks prior to FY end).',
        location: 'Digital Secure Portal',
      });
    }
    if (matchesRange(fySchedule.fyEndDate)) {
      milestoneEvents.push({
        id: `ms-end-${fySchedule.fyEndDate}`,
        rawId: `ms-end-${fySchedule.fyEndDate}`,
        sourceKind: 'generated',
        title: 'End of SACCO Financial Year & AGM',
        date: fySchedule.fyEndDate,
        category: 'Governance',
        description: 'Financial Year closes. Net ROI profit distribution and Annual Reconciliation report generated.',
        location: 'Najjera Headquarters',
      });
    }

    // 4. Custom calendar events
    const mappedCustomEvents: CompiledCalendarEvent[] = effectiveCustomEvents.map((ev) => ({
      id: ev.id,
      rawId: ev.id,
      sourceKind: 'custom',
      title: ev.title,
      date: ev.date,
      category: ev.category,
      description: ev.description,
      location: ev.location,
    }));

    return [...fridayEvents, ...meetingEvents, ...milestoneEvents, ...mappedCustomEvents].filter(
      (ev) => !effectiveDismissedIds.includes(ev.id)
    );
  }, [
    viewMode,
    year,
    month,
    meetings,
    fySchedule.fyStartDate,
    fySchedule.votingDate,
    fySchedule.fyEndDate,
    effectiveCustomEvents,
    effectiveDismissedIds,
  ]);

  const monthFilteredEvents = useMemo(() => {
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
    return allEvents.filter((ev) => {
      const inCurrentMonth = ev.date.startsWith(monthPrefix);
      if (!inCurrentMonth && ev.sourceKind !== 'custom' && ev.sourceKind !== 'meeting') {
        return false;
      }
      if (selectedCategoryFilter !== 'All' && ev.category.toLowerCase() !== selectedCategoryFilter.toLowerCase()) {
        return false;
      }
      if (selectedDateFilter && ev.date !== selectedDateFilter) {
        return false;
      }
      return true;
    });
  }, [allEvents, year, month, selectedCategoryFilter, selectedDateFilter]);

  const gridEventsByCategory = useMemo(
    () =>
      allEvents.filter((ev) => {
        if (selectedCategoryFilter === 'All') return true;
        return ev.category.toLowerCase() === selectedCategoryFilter.toLowerCase();
      }),
    [allEvents, selectedCategoryFilter]
  );

  const dayFilteredEvents = useMemo(
    () => gridEventsByCategory.filter((ev) => ev.date === activeDayStr),
    [gridEventsByCategory, activeDayStr]
  );

  const yearFilteredEvents = useMemo(
    () => gridEventsByCategory.filter((ev) => ev.date.startsWith(`${year}-`)),
    [gridEventsByCategory, year]
  );

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventTitle.trim() || !newEventDate) return;
    const payload = {
      title: newEventTitle.trim(),
      date: newEventDate,
      category: newEventCategory,
      description: newEventDesc.trim() || 'Scheduled SACCO event.',
      location: newEventLocation.trim() || 'Najjera Headquarters',
    };
    if (onAddCalendarEvent) {
      await onAddCalendarEvent(payload);
    } else {
      setLocalCustomEvents((prev) => [{ id: `custom-${Date.now()}`, ...payload }, ...prev]);
    }
    setStatusMessage({ type: 'success', text: `Calendar event "${payload.title}" added.` });
    setTimeout(() => setStatusMessage(null), 4000);
    setNewEventTitle('');
    setNewEventDesc('');
    setIsAddModalOpen(false);
  };

  const handleConfirmDeleteEvent = async (ev: CompiledCalendarEvent) => {
    if (!canDeleteAnyEvent) return;
    setDeletingEventId(ev.id);
    setStatusMessage(null);
    try {
      let ok = true;
      if (ev.sourceKind === 'meeting' && onDeleteMeeting) {
        const res = await onDeleteMeeting(ev.rawId);
        ok = res !== false;
      } else if (ev.sourceKind === 'custom') {
        if (onDeleteCalendarEvent) {
          const res = await onDeleteCalendarEvent(ev.rawId);
          ok = res !== false;
        } else {
          setLocalCustomEvents((prev) => prev.filter((item) => item.id !== ev.rawId));
        }
      } else {
        if (onDismissCalendarEvent) {
          const res = await onDismissCalendarEvent(ev.id);
          ok = res !== false;
        } else {
          setLocalDismissedIds((prev) => (prev.includes(ev.id) ? prev : [...prev, ev.id]));
        }
      }

      if (ok) {
        setConfirmDeleteEventId(null);
        setStatusMessage({ type: 'success', text: `Calendar event "${ev.title}" removed.` });
        setTimeout(() => setStatusMessage(null), 4000);
      } else {
        setStatusMessage({ type: 'error', text: `Could not delete "${ev.title}". Please try again.` });
      }
    } finally {
      setDeletingEventId(null);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center space-x-2">
            <CalendarIcon className="w-6 h-6 text-amber-500" />
            <span>SACCO Master Calendar &amp; Schedule</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Track weekly Friday contribution deadlines, executive meetings, voting windows, AGM, welfare reviews, and financial year milestones.
          </p>
        </div>
        <div className="flex items-center space-x-3">
          {isCommittee && (
            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="inline-flex items-center space-x-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs shadow transition"
            >
              <Plus className="w-4 h-4" />
              <span>Add Event</span>
            </button>
          )}
        </div>
      </div>

      {statusMessage && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-bold ${
            statusMessage.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Financial Year Schedule Banner */}
      <div className="bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-500/30 rounded-2xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Current Financial Year: {fySchedule.financialYear}
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Start Date: <strong className="text-slate-900 dark:text-white">{fySchedule.fyStartDate}</strong> | Voting Date: <strong className="text-slate-900 dark:text-white">{fySchedule.votingDate}</strong> | Year End: <strong className="text-slate-900 dark:text-white">{fySchedule.fyEndDate}</strong>
            </p>
          </div>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800">
          Committee Term: 1 Year (Elections 2 weeks prior to FY end)
        </div>
      </div>

      {/* Filters, View Toggle (Day / Month / Year) & Navigator */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={goPrev}
              className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition"
              aria-label={`Previous ${viewMode}`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white min-w-[170px] text-center tabular-nums">
              {viewMode === 'day'
                ? `${weekdayNames[currentDate.getDay()]}, ${monthNames[month]} ${day}, ${year}`
                : viewMode === 'year'
                  ? `${year} Annual Calendar`
                  : `${monthNames[month]} ${year}`}
            </h3>
            <button
              type="button"
              onClick={goNext}
              className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition"
              aria-label={`Next ${viewMode}`}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="px-3 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition whitespace-nowrap shrink-0"
            >
              Today
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Calendar view mode"
            className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit"
          >
            {(['day', 'month', 'year'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={viewMode === mode}
                onClick={() => {
                  if (mode === 'day' && selectedDateFilter) {
                    const [sy, sm, sd] = selectedDateFilter.split('-').map(Number);
                    if (sy && sm && sd) setCurrentDate(new Date(sy, sm - 1, sd));
                  }
                  setViewMode(mode);
                }}
                className={`px-3.5 min-h-[34px] rounded-lg text-xs font-bold capitalize transition whitespace-nowrap shrink-0 ${
                  viewMode === mode
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center space-x-2 overflow-x-auto pt-2 border-t border-slate-100 dark:border-slate-800 pb-1 sm:pb-0">
          <Filter className="w-4 h-4 text-slate-400 shrink-0" />
          {['All', 'Meeting', 'Financial', 'Governance', 'Social', 'Deadline'].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                selectedCategoryFilter === cat
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* DAY VIEW */}
      {viewMode === 'day' && (
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                {weekdayNames[currentDate.getDay()]}, {monthNames[month]} {day}, {year}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {dayFilteredEvents.length} scheduled event{dayFilteredEvents.length === 1 ? '' : 's'}
                {activeDayStr === todayStr ? ' · Today' : ''}
              </p>
            </div>
            {isCommittee && (
              <button
                type="button"
                onClick={() => {
                  setNewEventDate(activeDayStr);
                  setIsAddModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add on this day</span>
              </button>
            )}
          </div>

          {dayFilteredEvents.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
              <p>
                No SACCO events scheduled for {activeDayStr} matching &quot;{selectedCategoryFilter}&quot;.
              </p>
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
              >
                Back to Month view
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {dayFilteredEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">{ev.title}</h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {ev.category} · {ev.location}
                      </p>
                    </div>
                    {canDeleteAnyEvent && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {confirmDeleteEventId === ev.id ? (
                          <>
                            <button
                              type="button"
                              disabled={deletingEventId === ev.id}
                              onClick={() => handleConfirmDeleteEvent(ev)}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition disabled:opacity-60"
                            >
                              {deletingEventId === ev.id ? 'Removing...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              disabled={deletingEventId === ev.id}
                              onClick={() => setConfirmDeleteEventId(null)}
                              className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteEventId(ev.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-semibold transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {ev.description}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* YEAR VIEW */}
      {viewMode === 'year' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 px-1 tabular-nums">
            <span>
              Total scheduled events in {year}: <strong className="text-slate-900 dark:text-white">{yearFilteredEvents.length}</strong>
            </span>
            <span>Click any month to expand, or click a date to open Day view.</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {monthNames.map((mName, mIdx) => {
              const mPrefix = `${year}-${String(mIdx + 1).padStart(2, '0')}`;
              const mEvents = yearFilteredEvents.filter((ev) => ev.date.startsWith(mPrefix));
              const mFirstDay = new Date(year, mIdx, 1).getDay();
              const mDays = new Date(year, mIdx + 1, 0).getDate();
              const isCurrentMonth =
                new Date().getFullYear() === year && new Date().getMonth() === mIdx;

              return (
                <div
                  key={mName}
                  className={`rounded-2xl border p-4 bg-white dark:bg-slate-900 space-y-3 ${
                    isCurrentMonth
                      ? 'border-amber-500/60'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentDate(new Date(year, mIdx, 1));
                      setSelectedDateFilter(null);
                      setViewMode('month');
                    }}
                    className="w-full flex items-center justify-between text-left group"
                  >
                    <span className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-amber-500 transition">
                      {mName}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {mEvents.length} event{mEvents.length === 1 ? '' : 's'}
                    </span>
                  </button>

                  <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-slate-400">
                    <span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span className="text-amber-500">F</span><span>S</span>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center text-[11px] tabular-nums">
                    {Array.from({ length: mFirstDay }).map((_, idx) => (
                      <div key={`ye-${mIdx}-${idx}`} className="h-6" />
                    ))}
                    {Array.from({ length: mDays }).map((_, idx) => {
                      const dNum = idx + 1;
                      const dStr = formatYmd(year, mIdx, dNum);
                      const hasEv = mEvents.some((ev) => ev.date === dStr);
                      const isTodayCell = dStr === todayStr;
                      return (
                        <button
                          key={dStr}
                          type="button"
                          onClick={() => {
                            setCurrentDate(new Date(year, mIdx, dNum));
                            setViewMode('day');
                          }}
                          className={`h-6 rounded-md flex items-center justify-center transition ${
                            isTodayCell
                              ? 'bg-amber-500 text-slate-950 font-black'
                              : hasEv
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold hover:bg-emerald-500/30'
                                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {dNum}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MONTH VIEW: Calendar Grid & Events List */}
      {viewMode === 'month' && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Visual Calendar Grid (2 cols) */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold text-slate-500 dark:text-slate-400 pb-2 border-b border-slate-100 dark:border-slate-800">
            <span>Sun</span>
            <span>Mon</span>
            <span>Tue</span>
            <span>Wed</span>
            <span>Thu</span>
            <span className="text-amber-500 font-extrabold">Fri</span>
            <span>Sat</span>
          </div>

          <div className="grid grid-cols-7 gap-2">
            {/* Blank padding days for start of month */}
            {Array.from({ length: firstDayOfMonth }).map((_, idx) => (
              <div key={`empty-${idx}`} className="h-24 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 opacity-40" />
            ))}

            {/* Days of month */}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const dayNum = idx + 1;
              const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
              const dayEvents = gridEventsByCategory.filter((ev) => ev.date === dateStr);
              const isToday = new Date().toISOString().split('T')[0] === dateStr;
              const isSelectedDay = selectedDateFilter === dateStr;

              return (
                <div
                  key={dateStr}
                  onClick={() => setSelectedDateFilter((prev) => (prev === dateStr ? null : dateStr))}
                  className={`h-24 rounded-xl p-2 border flex flex-col justify-between overflow-hidden transition cursor-pointer ${
                    isSelectedDay
                      ? 'border-sky-500 ring-2 ring-sky-500/30 bg-sky-500/5 dark:bg-sky-500/10'
                      : isToday
                        ? 'border-amber-500 bg-amber-500/5 dark:bg-amber-500/10'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-bold ${isToday ? 'text-amber-600 dark:text-amber-400' : 'text-slate-800 dark:text-slate-200'}`}>
                      {dayNum}
                    </span>
                    {dayEvents.length > 0 && (
                      <span className="text-[10px] font-extrabold bg-amber-500 text-slate-950 px-1.5 py-0.5 rounded-full">
                        {dayEvents.length}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 overflow-y-auto max-h-[50px] scrollbar-thin">
                    {dayEvents.map((ev) => (
                      <div
                        key={ev.id}
                        title={ev.title}
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded truncate ${
                          ev.category === 'Financial'
                            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                            : ev.category === 'Governance'
                            ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                            : ev.category === 'Meeting'
                            ? 'bg-blue-500/20 text-blue-700 dark:text-blue-300'
                            : 'bg-purple-500/20 text-purple-700 dark:text-purple-300'
                        }`}
                      >
                        {ev.title}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Upcoming Events Agenda (1 col) */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 space-y-4 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center space-x-2">
              <Clock className="w-4 h-4 text-amber-500" />
              <span>Scheduled Agenda ({monthFilteredEvents.length})</span>
            </h3>
            {selectedDateFilter && (
              <button
                type="button"
                onClick={() => setSelectedDateFilter(null)}
                className="text-[11px] font-bold text-sky-500 hover:text-sky-400"
              >
                Show All ({selectedDateFilter})
              </button>
            )}
          </div>

          <div className="space-y-3 overflow-y-auto max-h-[420px] pr-1">
            {monthFilteredEvents.length === 0 ? (
              <div className="text-center py-12 text-xs text-slate-400">
                No events found for {selectedDateFilter || `${monthNames[month]} ${year}`} matching &quot;{selectedCategoryFilter}&quot;.
              </div>
            ) : (
              monthFilteredEvents.map((ev) => {
                const isConfirmingDelete = confirmDeleteEventId === ev.id;
                const isDeletingThis = deletingEventId === ev.id;
                return (
                  <div
                    key={ev.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2 hover:border-amber-500/50 transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                        {ev.title}
                      </h4>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          ev.category === 'Financial'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                            : ev.category === 'Governance'
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                            : ev.category === 'Meeting'
                            ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30'
                            : 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30'
                        }`}
                      >
                        {ev.category}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      {ev.description}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-700/60">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="flex items-center space-x-1">
                          <CalendarIcon className="w-3 h-3 text-amber-500" />
                          <span>{ev.date}</span>
                        </span>
                        <span className="flex items-center space-x-1">
                          <MapPin className="w-3 h-3 text-sky-500" />
                          <span>{ev.location}</span>
                        </span>
                      </div>

                      {canDeleteAnyEvent && (
                        <div className="flex items-center space-x-1.5">
                          {isConfirmingDelete ? (
                            <>
                              <button
                                type="button"
                                disabled={isDeletingThis}
                                onClick={() => handleConfirmDeleteEvent(ev)}
                                className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] transition disabled:opacity-60"
                              >
                                {isDeletingThis ? 'Removing...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                disabled={isDeletingThis}
                                onClick={() => setConfirmDeleteEventId(null)}
                                className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[10px] transition"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteEventId(ev.id)}
                              title="System Admin: Delete Calendar Event"
                              className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 font-bold text-[10px] transition"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
      )}

      {/* Add Custom Event Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                <CalendarIcon className="w-5 h-5 text-amber-500" />
                <span>Add New SACCO Calendar Event</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateEvent} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Event Title *</label>
                <input
                  type="text"
                  required
                  value={newEventTitle}
                  onChange={(e) => setNewEventTitle(e.target.value)}
                  placeholder="e.g. Special Executive Review & Budgeting"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={newEventDate}
                    onChange={(e) => setNewEventDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Category *</label>
                  <select
                    value={newEventCategory}
                    onChange={(e) => setNewEventCategory(e.target.value as CalendarCustomEvent['category'])}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    <option value="Meeting">Meeting</option>
                    <option value="Financial">Financial</option>
                    <option value="Governance">Governance</option>
                    <option value="Social">Social</option>
                    <option value="Deadline">Deadline</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Location / Venue</label>
                <input
                  type="text"
                  value={newEventLocation}
                  onChange={(e) => setNewEventLocation(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Description</label>
                <textarea
                  rows={3}
                  value={newEventDesc}
                  onChange={(e) => setNewEventDesc(e.target.value)}
                  placeholder="Enter detailed description..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow transition"
                >
                  Schedule Event
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
