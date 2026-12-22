import React, { useEffect, useMemo, useState } from 'react';
import { AttachmentFile, Meeting, MeetingEmailDispatchLog, Member, SmsDispatchLog, isCommitteeRole } from '../types';
import {
  Calendar,
  CheckCircle2,
  Plus,
  MapPin,
  FileText,
  Upload,
  Eye,
  Download,
  UserCheck,
  AlertCircle,
  CheckSquare,
  Square,
  BellRing,
  Clock,
  Mail,
  Send,
  RefreshCw,
  BarChart3,
  ClipboardList,
  Edit2,
  MessageSquare,
  QrCode,
  Radio,
  Phone,
  Sparkles,
  X,
  Check,
  Trash2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { downloadAttachmentDocument, readFileAsAttachment } from '../utils/pdfExport';
import { scanUpcomingMeetingsWithin24Hours } from '../services/meetingReminderService';
import { computeMemberAttendanceScore } from '../utils/memberScoring';

interface MeetingsTabProps {
  meetings: Meeting[];
  members: Member[];
  currentMember?: Member | null;
  authToken?: string | null;
  isCommittee?: boolean;
  meetingEmailLogs?: MeetingEmailDispatchLog[];
  smsLogs?: SmsDispatchLog[];
  onAddMeeting: (newMeeting: Meeting) => void;
  onUpdateMeeting?: (meetingId: string, updates: Partial<Meeting>) => Promise<boolean> | void;
  onDeleteMeeting?: (meetingId: string) => Promise<boolean> | void;
  onSendCommitteeAlert?: (meetingId: string, customNote?: string) => Promise<boolean> | void;
  onSendMemberSmsReminder?: (meetingId: string, customNote?: string) => Promise<number | null> | void;
  onSendCustomSms?: (memberId: string, message: string) => Promise<number | null> | void;
  onScan24hAlerts?: () => Promise<{
    scannedCount: number;
    triggeredCount: number;
    triggeredMeetingIds: string[];
  } | null>;
}

function getMeetingTimingInfo(dateStr: string, timeStr = '14:00') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { isUpcoming: false, isWithin24h: false, countdownLabel: 'Scheduled' };
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = /^\d{2}:\d{2}$/.test(timeStr) ? timeStr.split(':').map(Number) : [14, 0];
  const target = new Date(y, m - 1, d, hh, mm, 0, 0);
  const diffMs = target.getTime() - Date.now();
  if (diffMs <= 0) {
    return { isUpcoming: false, isWithin24h: false, countdownLabel: 'Past / Concluded' };
  }
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  const countdownLabel =
    days > 0 ? `In ${days}d ${hours}h` : hours > 0 ? `In ${hours}h ${mins}m` : `In ${mins}m`;
  return {
    isUpcoming: true,
    isWithin24h: diffMs <= 24 * 60 * 60 * 1000,
    countdownLabel,
  };
}

export const MeetingsTab: React.FC<MeetingsTabProps> = ({
  meetings,
  members,
  currentMember,
  authToken = null,
  isCommittee = false,
  meetingEmailLogs = [],
  smsLogs = [],
  onAddMeeting,
  onUpdateMeeting,
  onDeleteMeeting,
  onSendCommitteeAlert,
  onSendMemberSmsReminder,
  onSendCustomSms,
  onScan24hAlerts,
}) => {
  const selectableMembers = members.filter((m) => !m.isConfidentialMasked);
  const resolvedCurrentMember =
    currentMember || selectableMembers[0] || members[0];
  const committeeMembers = selectableMembers.filter(
    (m) => isCommitteeRole(m.role) && m.status === 'Active'
  );
  const totalMembersCount = members.length;
  const quorumRequired = Math.floor(totalMembersCount / 2) + 1; // 50% plus one

  const [generatingAiSummaryId, setGeneratingAiSummaryId] = useState<string | null>(null);
  const [aiSummaryModalResult, setAiSummaryModalResult] = useState<{ title: string; summary: string } | null>(null);
  const [copiedAiSummary, setCopiedAiSummary] = useState(false);

  // Schedule Meeting Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [time, setTime] = useState('14:00');
  const [mode, setMode] = useState<'Physical' | 'Online'>('Physical');
  const [location, setLocation] = useState('Najjera Hub Offices, Kampala');
  const [committeeReminderEnabled, setCommitteeReminderEnabled] = useState(true);
  const [selectedAttendeeIds, setSelectedAttendeeIds] = useState<string[]>(() =>
    selectableMembers.map((m) => m.id)
  );
  const [agenda, setAgenda] = useState('');
  const [notes, setNotes] = useState('');
  const [minutesAttachment, setMinutesAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Per-Meeting Alert Trigger Feedback State
  const [sendingAlertId, setSendingAlertId] = useState<string | null>(null);
  const [sendingSmsMeetingId, setSendingSmsMeetingId] = useState<string | null>(null);
  const [smsTargetMemberId, setSmsTargetMemberId] = useState<string>('ALL_ACTIVE');
  const [customSmsText, setCustomSmsText] = useState<string>('');
  const [sendingCustomSms, setSendingCustomSms] = useState<boolean>(false);
  const [smsNotice, setSmsNotice] = useState<string | null>(null);
  const [alertCustomNoteId, setAlertCustomNoteId] = useState<string | null>(null);
  const [alertCustomNote, setAlertCustomNote] = useState('');
  const [scanningAlerts, setScanningAlerts] = useState(false);
  const [scanSummary, setScanSummary] = useState<string | null>(null);

  const pendingWithin24h = scanUpcomingMeetingsWithin24Hours(meetings);

  useEffect(() => {
    if (!isCommittee || !onScan24hAlerts || pendingWithin24h.length === 0) return;
    let active = true;
    (async () => {
      const res = await onScan24hAlerts();
      if (active && res && res.triggeredCount > 0) {
        setScanSummary(
          `Automated 24h scan triggered committee alerts for ${res.triggeredCount} upcoming meeting(s): ${res.triggeredMeetingIds.join(', ')}.`
        );
      }
    })();
    return () => {
      active = false;
    };
  }, [isCommittee, pendingWithin24h.length]);

  // Per-Meeting Inline Attendance & Agenda Editor State
  const [editingAttendanceId, setEditingAttendanceId] = useState<string | null>(null);
  const [draftAttendeeIds, setDraftAttendeeIds] = useState<string[]>([]);
  const [qrScanInput, setQrScanInput] = useState<string>('');
  const [qrScanFeedback, setQrScanFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [editingAgendaId, setEditingAgendaId] = useState<string | null>(null);
  const [draftAgenda, setDraftAgenda] = useState('');
  const [cardError, setCardError] = useState<{ meetingId: string; message: string } | null>(null);
  const [confirmDeleteMeetingId, setConfirmDeleteMeetingId] = useState<string | null>(null);
  const [deletingMeetingId, setDeletingMeetingId] = useState<string | null>(null);

  // Minutes PDF Preview Modal State
  const [previewMinutes, setPreviewMinutes] = useState<{
    title: string;
    date: string;
    attachment?: AttachmentFile;
  } | null>(null);

  // Last 5 Meetings Attendance Rate Data for Recharts BarChart
  const attendanceChartData = useMemo(() => {
    const safeTotal = totalMembersCount > 0 ? totalMembersCount : 1;
    const recentFive = [...meetings]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .slice(0, 5)
      .reverse();

    return recentFive.map((m) => {
      let shortDate = m.date;
      if (/^\d{4}-\d{2}-\d{2}$/.test(m.date)) {
        const [y, mo, d] = m.date.split('-').map(Number);
        shortDate = new Date(y, mo - 1, d).toLocaleDateString('en-US', {
          month: 'short',
          day: '2-digit',
        });
      }
      const attendanceRate = Math.min(100, Math.round((m.attendeesCount / safeTotal) * 100));
      return {
        id: m.id,
        label: shortDate,
        fullDate: m.date,
        fullTitle: m.title,
        attendanceRate,
        attendeesCount: m.attendeesCount,
        totalMembersCount: safeTotal,
        quorumMet: m.quorumMet,
      };
    });
  }, [meetings, totalMembersCount]);

  const averageAttendanceRate = useMemo(() => {
    if (attendanceChartData.length === 0) return 0;
    const total = attendanceChartData.reduce((sum, item) => sum + item.attendanceRate, 0);
    return Math.round(total / attendanceChartData.length);
  }, [attendanceChartData]);

  const attendeesCount = selectedAttendeeIds.length;
  const isQuorumMet = attendeesCount >= quorumRequired;

  const openScheduleModal = () => {
    setSelectedAttendeeIds(selectableMembers.map((m) => m.id));
    setMinutesAttachment(undefined);
    setCommitteeReminderEnabled(true);
    setTime('14:00');
    setAgenda('');
    setNotes('');
    setUploadError(null);
    setShowAddModal(true);
  };

  const toggleNewAttendee = (memberId: string) => {
    setSelectedAttendeeIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const toggleDraftAttendee = (memberId: string) => {
    setDraftAttendeeIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const validateAndReadPdf = async (file: File): Promise<AttachmentFile | null> => {
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      return null;
    }
    const attachment = await readFileAsAttachment(file, 'Meeting Minutes PDF');
    return {
      ...attachment,
      mimeType: 'application/pdf',
    };
  };

  const handleModalMinutesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    try {
      const pdf = await validateAndReadPdf(file);
      if (!pdf) {
        setUploadError('Only PDF documents (.pdf) are permitted for meeting minutes.');
        e.target.value = '';
        return;
      }
      setMinutesAttachment(pdf);
    } catch {
      setUploadError('Unable to read the selected PDF file.');
    }
  };

  const handleAttachMinutesToMeeting = async (
    meetingId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !onUpdateMeeting) return;
    setCardError(null);
    try {
      const pdf = await validateAndReadPdf(file);
      if (!pdf) {
        setCardError({
          meetingId,
          message: 'Only PDF documents (.pdf) can be attached as official meeting minutes.',
        });
        e.target.value = '';
        return;
      }
      await onUpdateMeeting(meetingId, { minutesAttachment: pdf });
    } catch {
      setCardError({
        meetingId,
        message: 'Failed to read the selected PDF file.',
      });
    }
  };

  const handleSubmitMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCommittee) return;
    const trimmedAgenda = agenda.trim();
    const trimmedNotes = notes.trim();
    const newMeet: Meeting = {
      id: `MEET-${Date.now().toString().slice(-4)}`,
      title: title || 'Weekly Friday General Meeting',
      date,
      time: time || '14:00',
      mode,
      location,
      quorumMet: isQuorumMet,
      attendeesCount,
      finedMembersCount: Math.max(0, totalMembersCount - attendeesCount),
      attendeeMemberIds: selectedAttendeeIds,
      agenda:
        trimmedAgenda ||
        '1. Opening prayer & member roll call\n2. Weekly savings mobilization & contribution review\n3. Loan requests & Any Other Business (A.O.B.)',
      notes: trimmedNotes || 'Regular savings mobilization and loan reviews.',
      minutesAttachment,
      committeeReminderEnabled,
    };

    onAddMeeting(newMeet);
    setShowAddModal(false);
    setTitle('');
    setAgenda('');
    setNotes('');
    setMinutesAttachment(undefined);
    setUploadError(null);
  };

  const handleTriggerCommitteeAlert = async (meetingId: string, note?: string) => {
    if (!onSendCommitteeAlert || !isCommittee) return;
    setSendingAlertId(meetingId);
    try {
      await onSendCommitteeAlert(meetingId, note);
      setAlertCustomNoteId(null);
      setAlertCustomNote('');
    } finally {
      setSendingAlertId(null);
    }
  };

  const startEditingAttendance = (m: Meeting) => {
    setEditingAttendanceId(m.id);
    setQrScanInput('');
    setQrScanFeedback(null);
    setCardError(null);
    if (Array.isArray(m.attendeeMemberIds)) {
      setDraftAttendeeIds(m.attendeeMemberIds);
    } else {
      setDraftAttendeeIds(selectableMembers.slice(0, m.attendeesCount).map((mem) => mem.id));
    }
  };

  const handleQrMemberCheckIn = () => {
    const raw = qrScanInput.trim();
    if (!raw) return;
    const lower = raw.toLowerCase();
    const matched = selectableMembers.find(
      (mem) =>
        mem.id.toLowerCase() === lower ||
        (mem.admissionNo && mem.admissionNo.toLowerCase() === lower) ||
        mem.name.toLowerCase() === lower
    );
    if (!matched) {
      setQrScanFeedback({ ok: false, text: `No member matched QR / ID "${raw}".` });
      return;
    }
    setDraftAttendeeIds((prev) => (prev.includes(matched.id) ? prev : [...prev, matched.id]));
    setQrScanFeedback({ ok: true, text: `Checked in ${matched.name} (${matched.id}) via QR / Member ID.` });
    setQrScanInput('');
  };

  const saveAttendanceForMeeting = async (meetingId: string) => {
    if (!onUpdateMeeting) return;
    await onUpdateMeeting(meetingId, { attendeeMemberIds: draftAttendeeIds });
    setEditingAttendanceId(null);
    setQrScanFeedback(null);
  };

  const startEditingAgenda = (m: Meeting) => {
    setEditingAgendaId(m.id);
    setDraftAgenda(m.agenda || '');
    setCardError(null);
  };

  const saveAgendaForMeeting = async (meetingId: string) => {
    if (!onUpdateMeeting) return;
    await onUpdateMeeting(meetingId, { agenda: draftAgenda.trim() });
    setEditingAgendaId(null);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
            <Calendar className="w-5 h-5 mr-2 text-amber-500" />
            Meetings, Attendance &amp; Minutes Archive
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Regular meeting day is Friday. Quorum is 50% plus one ({quorumRequired} out of {totalMembersCount} members). Unexcused absence attracts a UGX 500/= fine.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isCommittee && onScan24hAlerts && (
            <button
              type="button"
              disabled={scanningAlerts}
              onClick={async () => {
                setScanningAlerts(true);
                try {
                  const result = await onScan24hAlerts();
                  if (result) {
                    setScanSummary(
                      result.triggeredCount > 0
                        ? `Scanned ${result.scannedCount} meeting(s) — triggered ${result.triggeredCount} automated 24h committee alert(s) (${result.triggeredMeetingIds.join(', ')}).`
                        : `Scanned ${result.scannedCount} meeting(s) — no pending armed meetings within the next 24 hours.`
                    );
                  }
                } finally {
                  setScanningAlerts(false);
                }
              }}
              className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold px-3.5 py-2 rounded-lg text-xs sm:text-sm flex items-center space-x-1.5 transition disabled:opacity-60"
              title="Scan scheduled meetings within 24 hours and send committee notifications & email alerts"
            >
              <RefreshCw className={`w-4 h-4 text-amber-500 ${scanningAlerts ? 'animate-spin' : ''}`} />
              <span>
                {scanningAlerts ? 'Scanning 24h Window...' : 'Scan 24h Alerts'}
              </span>
              {pendingWithin24h.length > 0 && (
                <span className="ml-1 px-1.5 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-black tabular-nums">
                  {pendingWithin24h.length}
                </span>
              )}
            </button>
          )}

          {isCommittee && (
            <button
              type="button"
              onClick={openScheduleModal}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2 rounded-lg text-xs sm:text-sm shadow-sm flex items-center space-x-1.5 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Schedule Meeting</span>
            </button>
          )}
        </div>
      </div>

      {isCommittee && scanSummary && (
        <div className="bg-indigo-500/10 border border-indigo-500/30 text-indigo-800 dark:text-indigo-300 px-4 py-3 rounded-xl text-xs flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <BellRing className="w-4 h-4 text-indigo-600 dark:text-indigo-400 flex-shrink-0" />
            <span>{scanSummary}</span>
          </div>
          <button
            type="button"
            onClick={() => setScanSummary(null)}
            className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-900 dark:hover:text-white font-bold px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Member Attendance Rate Bar Chart (Last 5 Meetings) */}
      <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-amber-500" />
              <span>Member Attendance Rate (Last {attendanceChartData.length} Meetings)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tracks member turnout percentage across the most recent 5 SACCO meetings (quorum threshold: {Math.round((quorumRequired / (totalMembersCount || 1)) * 100)}%).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
              Quorum Met
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
              Below Quorum
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold text-slate-900 dark:text-amber-400">
              Avg: {averageAttendanceRate}%
            </span>
          </div>
        </div>

        {attendanceChartData.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 italic py-6 text-center">
            No meetings recorded yet to calculate attendance trends.
          </p>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={attendanceChartData} margin={{ top: 10, right: 16, left: -10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="#94a3b8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  stroke="#94a3b8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(val) => `${val}%`}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                  formatter={(value: any, _name: any, props: any) => [
                    `${value}% (${props?.payload?.attendeesCount ?? 0}/${props?.payload?.totalMembersCount ?? totalMembersCount} present)`,
                    'Attendance Rate',
                  ]}
                  labelFormatter={(_label: any, payload: any) => {
                    const row = payload?.[0]?.payload;
                    return row ? `${row.fullTitle} (${row.fullDate})` : String(_label);
                  }}
                />
                <Bar dataKey="attendanceRate" name="Attendance Rate" radius={[8, 8, 0, 0]} maxBarSize={56}>
                  {attendanceChartData.map((entry) => (
                    <Cell
                      key={entry.id}
                      fill={entry.quorumMet ? '#10b981' : '#f59e0b'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Meetings List */}
      <div className="grid grid-cols-1 gap-5">
        {meetings.map((m) => {
          const isEditingThisAttendance = editingAttendanceId === m.id;
          const isEditingThisAgenda = editingAgendaId === m.id;
          const recordedIds = m.attendeeMemberIds || [];
          const presentNames = isCommittee
            ? selectableMembers.filter((mem) => recordedIds.includes(mem.id)).map((mem) => mem.name)
            : [];
          const timing = getMeetingTimingInfo(m.date, m.time || '14:00');
          const committeeEmails = committeeMembers.map((cm) => cm.email).filter(Boolean).join(',');
          const mailSubject = encodeURIComponent(
            `[SACCO Committee Alert] ${m.title} (${m.date} at ${m.time || '14:00'})`
          );
          const mailBody = encodeURIComponent(
            `Dear Leadership Committee,\n\nReminder for scheduled SACCO meeting:\n- Meeting: ${m.title}\n- Date & Time: ${m.date} at ${m.time || '14:00'}\n- Mode & Location: ${m.mode} (${m.location})\n- Agenda:\n${m.agenda || m.notes}\n\nGolden Ray Capital Hub SACCO`
          );
          const mailtoHref = committeeEmails ? `mailto:${committeeEmails}?subject=${mailSubject}&body=${mailBody}` : undefined;

          return (
            <div
              key={m.id}
              className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4"
            >
              <div className="flex flex-col lg:flex-row justify-between items-start gap-4">
                <div className="space-y-2.5 flex-1 w-full">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs font-bold px-2.5 py-0.5 rounded-full">
                      {m.mode} Meeting
                    </span>
                    <span className="text-xs text-slate-400 font-medium inline-flex items-center">
                      <Clock className="w-3 h-3 mr-1 text-amber-500" />
                      {m.date} • {m.time || '14:00'}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">#{m.id}</span>
                    {timing.isUpcoming && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
                        {timing.countdownLabel}
                      </span>
                    )}
                    {onDeleteMeeting && (
                      <div className="ml-auto flex items-center space-x-1.5">
                        {confirmDeleteMeetingId === m.id ? (
                          <>
                            <button
                              type="button"
                              disabled={deletingMeetingId === m.id}
                              onClick={async () => {
                                setDeletingMeetingId(m.id);
                                try {
                                  await onDeleteMeeting(m.id);
                                  setConfirmDeleteMeetingId(null);
                                } finally {
                                  setDeletingMeetingId(null);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition disabled:opacity-60"
                            >
                              {deletingMeetingId === m.id ? 'Deleting...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              disabled={deletingMeetingId === m.id}
                              onClick={() => setConfirmDeleteMeetingId(null)}
                              className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMeetingId(m.id)}
                            title="System Admin: Delete Meeting"
                            className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-[11px] font-bold transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">{m.title}</h3>
                  <p className="text-xs text-slate-500 flex items-center">
                    <MapPin className="w-3.5 h-3.5 mr-1 text-amber-500" /> {m.location}
                  </p>

                  {/* Meeting Agenda Display & Inline Editor */}
                  <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3.5 border border-slate-200/80 dark:border-slate-700/80 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                        <ClipboardList className="w-3.5 h-3.5" />
                        <span>Meeting Agenda</span>
                      </span>
                      {isCommittee && onUpdateMeeting && !isEditingThisAgenda && (
                        <button
                          type="button"
                          onClick={() => startEditingAgenda(m)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-amber-500 transition"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>{m.agenda ? 'Edit Agenda' : 'Add Agenda'}</span>
                        </button>
                      )}
                    </div>

                    {isEditingThisAgenda ? (
                      <div className="space-y-2">
                        <textarea
                          rows={3}
                          value={draftAgenda}
                          onChange={(e) => setDraftAgenda(e.target.value)}
                          placeholder="Enter numbered agenda items (e.g. 1. Opening & Quorum Roll Call...)"
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingAgendaId(null)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => saveAgendaForMeeting(m.id)}
                            className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-[11px] inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Save Agenda</span>
                          </button>
                        </div>
                      </div>
                    ) : m.agenda ? (
                      <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                        {m.agenda}
                      </p>
                    ) : (
                      <p className="text-xs text-slate-400 italic">No agenda items added yet.</p>
                    )}

                    {m.notes && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 italic pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                        Notes: {m.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl w-full lg:w-auto lg:min-w-[275px] space-y-1.5 text-xs">
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-500">Scheduled Date:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {m.date} ({m.time || '14:00'})
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-500">Quorum Status:</span>
                    <span className={`font-bold ${m.quorumMet ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {m.quorumMet
                        ? `✓ Met (${m.attendeesCount}/${totalMembersCount})`
                        : `✗ Not Met (${m.attendeesCount}/${totalMembersCount})`}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-500">Attendance Fines (UGX 500):</span>
                    <span className="font-bold text-amber-600">
                      {m.finedMembersCount} absent (UGX {(m.finedMembersCount * 500).toLocaleString()})
                    </span>
                  </div>
                  <div className="flex justify-between gap-4 pt-1 border-t border-slate-200 dark:border-slate-700">
                    <span className="text-slate-500">Minutes PDF:</span>
                    <span className={`font-semibold truncate max-w-[160px] ${m.minutesAttachment ? 'text-emerald-500' : 'text-slate-400'}`}>
                      {m.minutesAttachment ? m.minutesAttachment.name : 'Pending Upload'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 24-Hour Automated Committee Alert & Email Dispatch Banner */}
              {(timing.isUpcoming || m.reminder24hSentAt || isCommittee) && (
                <div className="bg-slate-50 dark:bg-slate-800/40 rounded-xl px-4 py-3 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-start space-x-2.5 text-xs">
                    <BellRing
                      className={`w-4 h-4 mt-0.5 flex-shrink-0 ${
                        m.reminder24hSentAt
                          ? 'text-emerald-500'
                          : timing.isUpcoming && m.committeeReminderEnabled !== false
                            ? 'text-amber-500'
                            : 'text-slate-400'
                      }`}
                    />
                    <div>
                      {m.reminder24hSentAt ? (
                        <>
                          <p className="font-bold text-emerald-500">
                            ✓ 24h Committee Notification &amp; Email Alert Sent
                            {m.reminder24hTriggerType === 'Auto_24h' ? ' (Automated 24h Trigger)' : ' (Committee Dispatch)'}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Dispatched {new Date(m.reminder24hSentAt).toLocaleString()}
                            {isCommittee && m.reminder24hRecipients?.length
                              ? ` • Recipients: ${m.reminder24hRecipients.join(', ')}`
                              : ''}
                          </p>
                        </>
                      ) : timing.isUpcoming && m.committeeReminderEnabled !== false ? (
                        <>
                          <p className="font-bold text-amber-500">
                            Automated 24-Hour Committee Alert Armed ({timing.countdownLabel})
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            All active Executive Committee members receive an in-app notification &amp; email alert 24h prior to {m.date} {m.time || '14:00'}.
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="font-semibold text-slate-500 dark:text-slate-400">
                            {timing.isUpcoming ? '24h Committee Auto-Alert Paused' : '24h Pre-Meeting Alert Status: Concluded / Manual Dispatch Available'}
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  {isCommittee && (
                    <div className="flex flex-wrap items-center gap-2">
                      {timing.isUpcoming && onUpdateMeeting && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateMeeting(m.id, {
                              committeeReminderEnabled: m.committeeReminderEnabled === false,
                            })
                          }
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                            m.committeeReminderEnabled !== false
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
                              : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-amber-500/40'
                          }`}
                        >
                          {m.committeeReminderEnabled !== false ? 'Pause 24h Auto-Alert' : 'Arm 24h Auto-Alert'}
                        </button>
                      )}

                      {onSendCommitteeAlert && (
                        <button
                          type="button"
                          disabled={sendingAlertId === m.id}
                          onClick={() =>
                            alertCustomNoteId === m.id
                              ? setAlertCustomNoteId(null)
                              : setAlertCustomNoteId(m.id)
                          }
                          className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shadow-sm transition disabled:opacity-60"
                        >
                          <Send className="w-3 h-3" />
                          <span>{m.reminder24hSentAt ? 'Resend Committee Alert' : 'Notify Committee Now'}</span>
                        </button>
                      )}

                      {onSendMemberSmsReminder && (
                        <button
                          type="button"
                          disabled={sendingSmsMeetingId === m.id}
                          onClick={async () => {
                            setSendingSmsMeetingId(m.id);
                            try {
                              const count = await onSendMemberSmsReminder(m.id);
                              if (count) {
                                setSmsNotice(`Automated SMS meeting reminder sent to ${count} active members for "${m.title}".`);
                                setTimeout(() => setSmsNotice(null), 5000);
                              }
                            } finally {
                              setSendingSmsMeetingId(null);
                            }
                          }}
                          className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 text-emerald-400 hover:text-slate-950 border border-emerald-500/30 text-[11px] font-bold shadow-sm transition disabled:opacity-60"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>
                            {sendingSmsMeetingId === m.id
                              ? 'Sending SMS...'
                              : m.smsReminderSentAt
                                ? 'Resend Member SMS'
                                : 'SMS All Members'}
                          </span>
                        </button>
                      )}

                      {mailtoHref && (
                        <a
                          href={mailtoHref}
                          className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-amber-500 hover:text-slate-950 text-[11px] font-semibold transition"
                          title="Open pre-filled committee alert in your email client"
                        >
                          <Mail className="w-3 h-3" />
                          <span>Email Client</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}

              {m.smsReminderSentAt && (
                <div className="text-[11px] text-emerald-400 font-semibold flex items-center space-x-1.5 px-1">
                  <MessageSquare className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>
                    Member SMS Meeting Reminder dispatched {new Date(m.smsReminderSentAt).toLocaleString()} (complementing in-app notifications).
                  </span>
                </div>
              )}

              {isCommittee && alertCustomNoteId === m.id && onSendCommitteeAlert && (
                <div className="bg-indigo-950/30 border border-indigo-500/30 rounded-xl p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 text-xs">
                  <input
                    type="text"
                    value={alertCustomNote}
                    onChange={(e) => setAlertCustomNote(e.target.value)}
                    placeholder="Optional note for Committee (e.g. Bring audited Q4 loan ledger)..."
                    className="flex-1 px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white text-xs"
                  />
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      disabled={sendingAlertId === m.id}
                      onClick={() => handleTriggerCommitteeAlert(m.id, alertCustomNote)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-xs flex items-center space-x-1"
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      <span>{sendingAlertId === m.id ? 'Dispatching...' : `Send to ${committeeMembers.length} Committee`}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAlertCustomNoteId(null);
                        setAlertCustomNote('');
                      }}
                      className="px-2 py-1.5 text-slate-400 hover:text-white text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Action Toolbar: Attendance Checklist & Meeting Minutes PDF */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={generatingAiSummaryId === m.id}
                    onClick={async () => {
                      setGeneratingAiSummaryId(m.id);
                      try {
                        const res = await fetch('/api/meetings/summarize-ai', {
                          method: 'POST',
                          headers: {
                            'Content-Type': 'application/json',
                            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
                          },
                          body: JSON.stringify({
                            title: m.title,
                            date: m.date,
                            location: m.location,
                            mode: m.mode,
                            agenda: m.agenda,
                            notes: m.notes,
                            attendeesCount: m.attendeeMemberIds?.length || m.attendeesCount,
                            totalMembers: totalMembersCount,
                          }),
                        });
                        const data = await res.json();
                        if (data && data.summary) {
                          setAiSummaryModalResult({ title: m.title, summary: data.summary });
                        }
                      } catch {
                        // ignore
                      } finally {
                        setGeneratingAiSummaryId(null);
                      }
                    }}
                    className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-60"
                    title="Automatically generate meeting minutes summary using Gemini AI based on attendance list and saved notes"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>{generatingAiSummaryId === m.id ? 'Generating AI Summary...' : 'AI Generate Summary'}</span>
                  </button>
                  {m.minutesAttachment && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewMinutes({
                            title: m.minutesAttachment?.name || `${m.title}_Minutes.pdf`,
                            date: m.date,
                            attachment: m.minutesAttachment,
                          })
                        }
                        className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-amber-600 dark:text-amber-300 hover:bg-amber-500 hover:text-slate-950 text-xs font-semibold transition"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Preview Minutes PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadAttachmentDocument({
                            title: m.title,
                            type: 'Official Meeting Minutes (PDF)',
                            applicantName: 'SACCO Secretary — Official Record',
                            date: m.date,
                            attachment: m.minutesAttachment,
                          })
                        }
                        className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500 hover:text-slate-950 text-xs font-bold transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Minutes PDF</span>
                      </button>
                    </>
                  )}

                  {isCommittee && onUpdateMeeting && (
                    <label className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-500 hover:bg-amber-500 hover:text-slate-950 text-xs font-bold cursor-pointer transition">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{m.minutesAttachment ? 'Replace Minutes PDF' : 'Attach Minutes PDF'}</span>
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        onChange={(e) => handleAttachMinutesToMeeting(m.id, e)}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>

                {isCommittee && onUpdateMeeting && (
                  <button
                    type="button"
                    onClick={() =>
                      isEditingThisAttendance ? setEditingAttendanceId(null) : startEditingAttendance(m)
                    }
                    className={`inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                      isEditingThisAttendance
                        ? 'bg-slate-700 text-slate-200 hover:bg-slate-600'
                        : 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>{isEditingThisAttendance ? 'Close Attendance Roll' : 'Mark Member Attendance'}</span>
                  </button>
                )}
              </div>

              {cardError && cardError.meetingId === m.id && (
                <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs px-3 py-2 rounded-lg flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{cardError.message}</span>
                </div>
              )}

              {/* Committee-visible Attendance Summary Badges (when not editing) */}
              {isCommittee && !isEditingThisAttendance && presentNames.length > 0 && (
                <div className="bg-slate-50 dark:bg-slate-800/40 rounded-xl p-3 border border-slate-100 dark:border-slate-800 text-xs">
                  <span className="font-bold text-slate-500 dark:text-slate-400 mr-2">
                    Present Members ({presentNames.length}):
                  </span>
                  <span className="text-slate-700 dark:text-slate-200">{presentNames.join(', ')}</span>
                </div>
              )}

              {/* Inline Member Attendance Checkbox Roll */}
              {isCommittee && isEditingThisAttendance && (
                <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl p-4 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                        Member Attendance Roll Call ({draftAttendeeIds.length}/{selectableMembers.length} Present)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Check each member present. Unchecked members incur a UGX 500 absence fine.
                      </p>
                    </div>
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={() => setDraftAttendeeIds(selectableMembers.map((mem) => mem.id))}
                        className="text-[11px] font-semibold px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-amber-500 hover:text-slate-950 flex items-center space-x-1"
                      >
                        <CheckSquare className="w-3 h-3" />
                        <span>All Present</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftAttendeeIds([])}
                        className="text-[11px] font-semibold px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-600 flex items-center space-x-1"
                      >
                        <Square className="w-3 h-3" />
                        <span>Clear</span>
                      </button>
                    </div>
                  </div>

                  {/* QR Code / Member ID Quick Check-In */}
                  <div className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-slate-200 dark:border-slate-700 space-y-2">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <QrCode className="w-4 h-4 text-amber-500 absolute left-3 top-2.5 pointer-events-none" />
                        <input
                          type="text"
                          value={qrScanInput}
                          onChange={(e) => setQrScanInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleQrMemberCheckIn();
                            }
                          }}
                          placeholder="Scan QR Digital ID or enter Member ID (e.g. GRCH-001) & press Enter..."
                          className="w-full pl-9 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 font-mono"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleQrMemberCheckIn}
                        className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs whitespace-nowrap transition"
                      >
                        Check In ID
                      </button>
                    </div>
                    {qrScanFeedback && (
                      <p
                        className={`text-[11px] font-semibold ${
                          qrScanFeedback.ok ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {qrScanFeedback.text}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {selectableMembers.map((mem) => {
                      const isPresent = draftAttendeeIds.includes(mem.id);
                      const attSummary = computeMemberAttendanceScore(mem.id, meetings);
                      return (
                        <label
                          key={mem.id}
                          className={`flex items-center space-x-2.5 p-2.5 rounded-lg border cursor-pointer transition text-xs ${
                            isPresent
                              ? 'bg-emerald-500/10 border-emerald-500/40 text-slate-900 dark:text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isPresent}
                            onChange={() => toggleDraftAttendee(mem.id)}
                            className="w-4 h-4 rounded accent-amber-500"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-bold truncate flex items-center justify-between gap-1">
                              <span className="truncate">{mem.name}</span>
                              {attSummary.totalMeetings > 0 && (
                                <span className="text-[10px] font-mono text-amber-500 flex-shrink-0">
                                  {attSummary.attendanceScore}%
                                </span>
                              )}
                            </p>
                            <p className="text-[10px] text-slate-400 font-mono">
                              {mem.id} • {mem.role}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-700">
                    <span
                      className={`text-xs font-bold ${
                        draftAttendeeIds.length >= quorumRequired ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {draftAttendeeIds.length >= quorumRequired
                        ? `✓ Quorum Met (${draftAttendeeIds.length}/${selectableMembers.length} >= ${quorumRequired})`
                        : `✗ Quorum Not Met (Needs ${quorumRequired})`}
                      {' • '}Absent/Fined: {Math.max(0, selectableMembers.length - draftAttendeeIds.length)}
                    </span>
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={() => setEditingAttendanceId(null)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => saveAttendanceForMeeting(m.id)}
                        className="px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-600 text-slate-950 shadow flex items-center space-x-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Save Attendance</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Committee 24h Notification & Email Alert Dispatch Log */}
      {isCommittee && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center space-x-2">
                <Mail className="w-4 h-4 text-amber-500" />
                <span>Committee 24-Hour Alert &amp; Email Dispatch Log</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Audit trail of automated 24h pre-meeting notifications and email alerts sent to Leadership Committee officers ({committeeMembers.length} active officers).
              </p>
            </div>
            <span className="text-[11px] font-mono text-amber-500 bg-amber-500/10 px-2.5 py-1 rounded-full self-start sm:self-center">
              {meetingEmailLogs.length} Dispatched
            </span>
          </div>

          {meetingEmailLogs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 italic bg-slate-50 dark:bg-slate-800/40 rounded-xl p-4 border border-slate-100 dark:border-slate-800">
              No 24-hour committee alerts have been dispatched yet. Alerts trigger automatically 24 hours before any armed scheduled meeting, or immediately via &quot;Notify Committee Now&quot;.
            </p>
          ) : (
            <div className="space-y-3">
              {meetingEmailLogs.map((log) => (
                <div
                  key={log.id}
                  className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-4 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">{log.subject}</span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500">
                      {log.triggerType === 'Auto_24h' ? 'Auto 24h Trigger' : 'Manual Committee Dispatch'} • {log.deliveryChannel}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Sent: {new Date(log.sentAt).toLocaleString()} • Recipients ({log.recipientCount}): {log.recipientEmails.join(', ')}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    {log.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Automated SMS Notification Service: Meeting Reminders & Broadcasts */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center space-x-2">
              <MessageSquare className="w-4 h-4 text-emerald-500" />
              <span>Automated SMS Meeting Reminders &amp; Member Dispatch</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isCommittee
                ? 'Automatically sends SMS reminders 24h before scheduled meetings, complementing in-app notifications.'
                : 'Your personal SACCO SMS delivery log for meeting reminders and notices.'}
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-emerald-400">
            {smsLogs.filter((s) => s.eventType !== 'Payment_Receipt').length} Dispatched
          </span>
        </div>

        {smsNotice && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-semibold px-4 py-2.5 rounded-xl">
            {smsNotice}
          </div>
        )}

        {isCommittee && onSendCustomSms && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!customSmsText.trim()) return;
              setSendingCustomSms(true);
              try {
                const count = await onSendCustomSms(smsTargetMemberId, customSmsText.trim());
                if (count) {
                  setSmsNotice(`SMS notification delivered to ${count} recipient(s) + in-app alert.`);
                  setCustomSmsText('');
                  setTimeout(() => setSmsNotice(null), 5000);
                }
              } finally {
                setSendingCustomSms(false);
              }
            }}
            className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-4 border border-slate-200 dark:border-slate-700 space-y-3 text-xs"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  SMS Recipient(s)
                </label>
                <select
                  value={smsTargetMemberId}
                  onChange={(e) => setSmsTargetMemberId(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl"
                >
                  <option value="ALL_ACTIVE">All Active Members ({selectableMembers.filter((m) => m.status === 'Active').length})</option>
                  {selectableMembers
                    .filter((m) => m.status === 'Active')
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.phone})
                      </option>
                    ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Custom Meeting / SACCO SMS Reminder *
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    maxLength={320}
                    value={customSmsText}
                    onChange={(e) => setCustomSmsText(e.target.value)}
                    placeholder="e.g. Reminder: Friday SACCO assembly starts at 2:00 PM at Najjera Hub Offices."
                    className="flex-1 px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                  <button
                    type="submit"
                    disabled={sendingCustomSms}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold flex items-center justify-center space-x-1.5 whitespace-nowrap disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sendingCustomSms ? 'Sending...' : 'Send SMS + In-App'}</span>
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}

        {smsLogs.filter((s) => s.eventType !== 'Payment_Receipt').length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 italic">
            No SMS meeting reminders dispatched yet. Click &quot;SMS All Members&quot; on any meeting above or send a custom SMS notice.
          </p>
        ) : (
          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {smsLogs
              .filter((s) => s.eventType !== 'Payment_Receipt')
              .slice(0, 12)
              .map((sms) => (
                <div
                  key={sms.id}
                  className="bg-slate-50 dark:bg-slate-800/40 rounded-xl p-3 border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {sms.recipientName}{' '}
                      <span className="font-mono text-slate-400 font-normal">· {sms.recipientPhone}</span>
                    </span>
                    <span className="text-[11px] font-mono text-emerald-400 font-semibold">
                      {sms.status} · {sms.eventType.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{sms.message}</p>
                  <p className="text-[10px] text-slate-400 font-mono">
                    {new Date(sms.sentAt).toLocaleString()} · {sms.deliveryChannel}
                  </p>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Add Meeting Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1">
              Schedule Meeting, Attendance Roll &amp; Minutes PDF
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Ensure quorum of 50%+1 ({quorumRequired} members) is reached.
            </p>

            <form onSubmit={handleSubmitMeeting} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Meeting Title
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Weekly Friday General Meeting & Savings Mobilization"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Time</label>
                  <input
                    type="time"
                    required
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Mode</label>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as 'Physical' | 'Online')}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                  >
                    <option value="Physical">Physical (Najjera Hub)</option>
                    <option value="Online">Online / Zoom</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Location
                  </label>
                  <input
                    type="text"
                    required
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                  />
                </div>
              </div>

              {/* Automated 24-Hour Committee Alert Checkbox */}
              <label className="flex items-start space-x-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={committeeReminderEnabled}
                  onChange={(e) => setCommitteeReminderEnabled(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-amber-500"
                />
                <div>
                  <span className="font-bold text-slate-900 dark:text-amber-300 flex items-center space-x-1.5">
                    <BellRing className="w-3.5 h-3.5 text-amber-500" />
                    <span>Enable Automated 24-Hour Committee Notification &amp; Email Alert</span>
                  </span>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                    Automatically alerts all {committeeMembers.length} Executive Committee members ({committeeMembers.map((cm) => cm.role).join(', ')}) 24 hours before {date} {time}. Scheduling within 24 hours triggers the alert immediately.
                  </p>
                </div>
              </label>

              {/* Member Attendance Checkbox List */}
              <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Member Attendance Checkbox List ({attendeesCount}/{selectableMembers.length} Present)
                  </label>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => setSelectedAttendeeIds(selectableMembers.map((m) => m.id))}
                      className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 hover:bg-amber-500 hover:text-slate-950"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedAttendeeIds([])}
                      className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 hover:bg-slate-600"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                  {selectableMembers.map((mem) => {
                    const checked = selectedAttendeeIds.includes(mem.id);
                    return (
                      <label
                        key={mem.id}
                        className={`flex items-center space-x-2 p-2 rounded-lg border cursor-pointer text-xs ${
                          checked
                            ? 'bg-emerald-500/10 border-emerald-500/40 text-slate-900 dark:text-white'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleNewAttendee(mem.id)}
                          className="w-4 h-4 accent-amber-500"
                        />
                        <span className="font-semibold truncate">{mem.name}</span>
                        <span className="text-[10px] font-mono text-slate-400 ml-auto">{mem.id}</span>
                      </label>
                    );
                  })}
                </div>

                <p className={`text-[11px] font-bold ${isQuorumMet ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {isQuorumMet
                    ? `✓ Quorum met (${attendeesCount}/${totalMembersCount} >= ${quorumRequired})`
                    : `✗ Quorum NOT met (Needs at least ${quorumRequired} members)`}
                  {' • '}Absent Members Fined: {Math.max(0, totalMembersCount - attendeesCount)}
                </p>
              </div>

              {/* Meeting Minutes PDF Upload */}
              <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                  Attach Meeting Minutes (PDF Document Only)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={handleModalMinutesUpload}
                    className="text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-amber-500/15 file:text-amber-500 file:font-bold hover:file:bg-amber-500/25"
                  />
                  {minutesAttachment && (
                    <span className="inline-flex items-center space-x-1 text-xs font-semibold text-emerald-500">
                      <FileText className="w-3.5 h-3.5" />
                      <span>
                        {minutesAttachment.name} ({minutesAttachment.size})
                      </span>
                    </span>
                  )}
                </div>
                {uploadError && (
                  <p className="text-xs text-rose-500 font-semibold flex items-center space-x-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{uploadError}</span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Meeting Agenda
                </label>
                <textarea
                  rows={3}
                  value={agenda}
                  onChange={(e) => setAgenda(e.target.value)}
                  placeholder={'1. Opening Prayer & Quorum Roll Call\n2. Weekly Savings & Contribution Review\n3. Loan Applications & A.O.B.'}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Summary Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Enter key meeting notes or action highlights..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-sm font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-md"
                >
                  Create Meeting Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Minutes PDF Modal */}
      {previewMinutes && (
        <DocumentPreviewModal
          isOpen={true}
          onClose={() => setPreviewMinutes(null)}
          documentTitle={previewMinutes.title}
          documentType="Official SACCO Meeting Minutes (PDF)"
          applicantName="SACCO Secretary — Official Archive"
          date={previewMinutes.date}
          attachment={previewMinutes.attachment}
        />
      )}

      {/* AI Meeting Minutes Summary Modal */}
      {aiSummaryModalResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-indigo-950/20">
              <div className="flex items-center space-x-2.5">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-indigo-400" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    AI Meeting Minutes Summary — {aiSummaryModalResult.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Automatically generated by Gemini AI based on attendance list and saved notes
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAiSummaryModalResult(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 flex-1 overflow-y-auto">
              <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed font-mono">
                {aiSummaryModalResult.summary}
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900">
              <span className="text-xs text-slate-500">
                Official Golden Ray Capital Hub SACCO AI Report
              </span>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(aiSummaryModalResult.summary);
                    setCopiedAiSummary(true);
                    window.setTimeout(() => setCopiedAiSummary(false), 2500);
                  }}
                  className={`inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold transition ${
                    copiedAiSummary
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {copiedAiSummary && <Check className="w-3.5 h-3.5" />}
                  <span>{copiedAiSummary ? 'Copied to Clipboard' : 'Copy Summary'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAiSummaryModalResult(null)}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-md transition"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
