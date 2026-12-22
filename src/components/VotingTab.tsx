import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FormattedNumberInput } from './FormattedNumberInput';
import {
  ElectoralCommitteeMember,
  Member,
  NoticeBoardPost,
  SACCONotification,
  SmsDispatchLog,
} from '../types';
import { MemberAutocompleteInput } from './MemberAutocompleteInput';
import {
  Vote,
  CheckCircle2,
  ShieldCheck,
  Users,
  BarChart3,
  Clock,
  Printer,
  Download,
  Upload,
  AlertTriangle,
  Bell,
  Lock,
  Eye,
  FileText,
  Check,
  HelpCircle,
  FileCheck,
  ShieldAlert,
  CheckCheck,
  Activity,
  RefreshCw,
  FileSearch,
  ClipboardCheck,
  UserPlus,
  UserCheck,
  Trash2,
  Copy,
  Fingerprint,
  Scale,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  CartesianGrid,
} from 'recharts';
import confetti from 'canvas-confetti';
import { downloadBallotPaperPdf, downloadElectionResultsPdf } from '../utils/pdfExport';
import {
  ElectionTransparencyPanel,
  AnonymizedBallotChainEntry,
  ElectionTransparencySummary,
  PersonalBallotReceipt,
} from './ElectionTransparencyPanel';

export interface CandidateSeconder {
  memberId: string;
  memberName: string;
  secondedAt: string;
}

export interface Candidate {
  id: string;
  position: 'Chairperson' | 'Vice Chairperson' | 'Secretary' | 'Treasurer' | 'Coordinator';
  candidateName: string;
  candidateId: string;
  nominator: string;
  nominatorId?: string;
  seconder: string;
  seconders?: CandidateSeconder[];
  status?: 'Pending Seconding' | 'Confirmed' | 'Disqualified';
  manifesto: string;
  votesCount: number;
}

export interface PhysicalBallotUpload {
  id: string;
  memberId: string;
  memberName: string;
  fileName: string;
  fileMimeType?: string;
  fileDataUrl?: string;
  fileSha256?: string;
  uploadedAt: string;
  verifiedBy: string;
  physicalStampAt?: string;
  intakeNote?: string;
  status: 'Pending Scrutiny' | 'Verified & Tallied' | 'Rejected / Void';
  scrutineerName?: string;
  inspectedAt?: string;
  rejectionReason?: string;
  verifiedVotes?: Record<string, string>; // position -> candidateId (local pre-commit only)
  officesTalliedCount?: number;
  ballotSerial?: string;
  receiptCode?: string;
  chainHash?: string;
}

interface IntegrityAnomaly {
  id: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  type:
    | 'DUPLICATE_BALLOT_ID'
    | 'DUPLICATE_VOTER_HASH'
    | 'OUTSIDE_VOTING_WINDOW'
    | 'TALLY_RECONCILIATION_MISMATCH'
    | 'DUPLICATE_FILE_HASH'
    | 'HASH_CHAIN_TAMPERED';
  ballotId: string;
  timestamp: string;
  description: string;
}

interface SystemIntegrityReport {
  reportId: string;
  runAt: string;
  nextScheduledRunAt: string;
  triggerType: 'Scheduled_Daily_24h' | 'Manual_Admin_Scan';
  electionDate: string;
  votingStartTime: string;
  votingClosingTime: string;
  totalRecordsScanned: number;
  validRecordsCount: number;
  anomaliesCount: number;
  integrityStatus: 'PASS' | 'WARNING' | 'CRITICAL';
  duplicateBallotIdsCount: number;
  outOfWindowVotesCount: number;
  reconciliationDelta: number;
  chainValid?: boolean;
  latestChainHash?: string;
  anomalies: IntegrityAnomaly[];
  summary: string;
}

interface BallotAuditReceipt {
  ballotId: string;
  receiptCode?: string;
  verifiedAt: string;
  talliedPositionsCount: number;
  verifiedBy: string;
  scrutineerName?: string;
  anonymityConfirmed: boolean;
}

interface VotingTabProps {
  members: Member[];
  currentMember: Member;
  isCommittee: boolean;
  authToken?: string | null;
  onDispatchNotification?: (notification: SACCONotification) => void;
  onDispatchSmsLog?: (log: SmsDispatchLog) => void;
  noticeBoardPosts?: NoticeBoardPost[];
  eligibleVotersCount?: number;
  onCreateNoticePost?: (
    payload: Omit<NoticeBoardPost, 'id' | 'authorId' | 'authorName' | 'authorRole' | 'postedAt'>
  ) => Promise<boolean>;
  onVoteNoticePoll?: (postId: string, optionId: string) => Promise<boolean>;
  onToggleNoticePollClosed?: (postId: string, isClosed: boolean) => Promise<boolean>;
  initialSubTab?: 'ballot' | 'agm_polls';
  onOpenMailbox?: () => void;
}

const POSITION_COLORS: Record<string, string> = {
  Chairperson: '#f59e0b',
  'Vice Chairperson': '#3b82f6',
  Secretary: '#10b981',
  Treasurer: '#8b5cf6',
  Coordinator: '#ec4899',
};

export function buildConstitutionalCommission(
  membersList: Member[],
  todayDate: string = '2026-01-01'
): ElectoralCommitteeMember[] {
  const chair =
    membersList.find((m) => m.role === 'Chairperson' && m.status === 'Active') ||
    membersList.find((m) => m.role === 'Chairperson');
  const sec =
    membersList.find((m) => m.role === 'Secretary' && m.status === 'Active') ||
    membersList.find((m) => m.role === 'Secretary');
  const treas =
    membersList.find((m) => m.role === 'Treasurer' && m.status === 'Active') ||
    membersList.find((m) => m.role === 'Treasurer');
  const coord =
    membersList.find((m) => m.role === 'Coordinator' && m.status === 'Active') ||
    membersList.find((m) => m.role === 'Coordinator');

  const commission: ElectoralCommitteeMember[] = [];
  if (chair) {
    commission.push({
      memberId: chair.id,
      name: `${chair.name} (Chairperson)`,
      role: 'Returning Officer',
      appointedAt: todayDate,
      appointedBy: 'SACCO Constitution (Ex-Officio Returning Officer)',
      phone: chair.phone,
      email: chair.email,
    });
  }
  if (sec) {
    commission.push({
      memberId: sec.id,
      name: `${sec.name} (Secretary)`,
      role: 'Secretary',
      appointedAt: todayDate,
      appointedBy: 'SACCO Constitution (Ex-Officio Committee Secretary)',
      phone: sec.phone,
      email: sec.email,
    });
  }
  if (treas) {
    commission.push({
      memberId: treas.id,
      name: `${treas.name} (Treasurer)`,
      role: 'Scrutineer',
      appointedAt: todayDate,
      appointedBy: 'SACCO Constitution (Ex-Officio Independent Scrutineer)',
      phone: treas.phone,
      email: treas.email,
    });
  }
  if (coord) {
    commission.push({
      memberId: coord.id,
      name: `${coord.name} (Coordinator/Publicity Officer)`,
      role: 'Member',
      appointedAt: todayDate,
      appointedBy: 'SACCO Constitution (Ex-Officio Electoral Committee Member)',
      phone: coord.phone,
      email: coord.email,
    });
  }
  return commission;
}

export const VotingTab: React.FC<VotingTabProps> = ({
  members,
  currentMember,
  isCommittee,
  authToken,
  onDispatchNotification,
  onDispatchSmsLog,
  noticeBoardPosts = [],
  eligibleVotersCount,
  onCreateNoticePost,
  onVoteNoticePoll,
  onToggleNoticePollClosed,
  initialSubTab,
  onOpenMailbox,
}) => {
  const todayStr = new Date().toISOString().split('T')[0];
  const isAdmin = currentMember.role === 'System Admin' || currentMember.id === 'SYSADMIN';

  // Election Schedule & Configuration (Admin-managed)
  const [votingDate, setVotingDate] = useState<string>(todayStr);
  const [startTime, setStartTime] = useState<string>('08:00');
  const [closingTime, setClosingTime] = useState<string>('18:00');
  const [showConfigModal, setShowConfigModal] = useState<boolean>(false);

  const treasurerOfficerName = members.find((m) => m.role === 'Treasurer')?.name;
  const defaultScrutineerLabel = treasurerOfficerName
    ? `${treasurerOfficerName} (Scrutineer)`
    : 'Independent Scrutineer';

  // Nominated Candidates List (Admin-managed)
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [confirmDeleteCandidateId, setConfirmDeleteCandidateId] = useState<string | null>(null);

  // Candidate Nomination Form State (Admin Only)
  const [newPos, setNewPos] = useState<Candidate['position']>('Chairperson');
  const [newCandName, setNewCandName] = useState('');
  const [newCandId, setNewCandId] = useState('');
  const [newNominator, setNewNominator] = useState('');
  const [newSeconder, setNewSeconder] = useState('');
  const [newManifesto, setNewManifesto] = useState('');

  // 1-Vote per position per member tracking
  const [votedPositions, setVotedPositions] = useState<Record<string, boolean>>({});

  // Secret Ballot Turnout Tracking (Stores WHO has cast a ballot, NOT who they voted for!)
  const [turnoutMemberIds, setTurnoutMemberIds] = useState<string[]>([]);

  // Physical Ballot Paper Uploads State
  const [physicalUploads, setPhysicalUploads] = useState<PhysicalBallotUpload[]>([]);
  const [showUploadModal, setShowUploadModal] = useState<boolean>(false);
  const [uploadMemberId, setUploadMemberId] = useState<string>('');
  const [uploadMemberName, setUploadMemberName] = useState<string>('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadBallotSerial, setUploadBallotSerial] = useState<string>('');
  const [uploadPhysicalStampAt, setUploadPhysicalStampAt] = useState<string>('');
  const [uploadIntakeNote, setUploadIntakeNote] = useState<string>('');
  const [uploadSubmitting, setUploadSubmitting] = useState<boolean>(false);
  const [confirmDeleteUploadId, setConfirmDeleteUploadId] = useState<string | null>(null);

  // Scrutineer & Inspector State
  const [inspectingBallot, setInspectingBallot] = useState<PhysicalBallotUpload | null>(null);
  const [scrutinyVotes, setScrutinyVotes] = useState<Record<string, string>>({});
  const [isVoidToggle, setIsVoidToggle] = useState<boolean>(false);
  const [voidReason, setVoidReason] = useState<string>('Over-voted: multiple selections in single office');
  const [scrutineerInput, setScrutineerInput] = useState<string>('');
  const [fairnessAttested, setFairnessAttested] = useState<boolean>(false);
  const [showAdvisoryGuide, setShowAdvisoryGuide] = useState<boolean>(false);
  const [validatedUploadedBallotIds, setValidatedUploadedBallotIds] = useState<Set<string>>(new Set());

  // Public Transparency Ledger & Personal Ballot Receipts
  const [ballotChainLedger, setBallotChainLedger] = useState<AnonymizedBallotChainEntry[]>([]);
  const [transparencySummary, setTransparencySummary] = useState<ElectionTransparencySummary | null>(null);
  const [myBallotReceipts, setMyBallotReceipts] = useState<PersonalBallotReceipt[]>([]);
  const [copiedReceiptCode, setCopiedReceiptCode] = useState<string | null>(null);

  // Active View Tab
  const [activeSubTab, setActiveSubTab] = useState<
    'ballot' | 'agm_polls' | 'chart' | 'transparency' | 'turnout' | 'audit' | 'integrity' | 'election_committee'
  >(initialSubTab || 'ballot');

  useEffect(() => {
    if (initialSubTab === 'agm_polls' || initialSubTab === 'ballot') {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  // AGM Resolution Voting Polls State (synced with NoticeBoardPost polls)
  const [showCreateAgmPoll, setShowCreateAgmPoll] = useState(false);
  const [agmSessionTitle, setAgmSessionTitle] = useState('2026 Annual General Meeting');
  const [agmAgendaItem, setAgmAgendaItem] = useState('');
  const [agmQuestion, setAgmQuestion] = useState('');
  const [agmDescription, setAgmDescription] = useState('');
  const [agmOptions, setAgmOptions] = useState<string[]>([
    'Approve Resolution',
    'Reject Resolution',
    'Abstain',
  ]);
  const [agmQuorumTargetPct, setAgmQuorumTargetPct] = useState<number>(50);
  const [agmAllowChange, setAgmAllowChange] = useState(true);
  const [agmClosesAt, setAgmClosesAt] = useState('');
  const [agmPinToTop, setAgmPinToTop] = useState(true);
  const [agmSubmitting, setAgmSubmitting] = useState(false);
  const [votingAgmPostId, setVotingAgmPostId] = useState<string | null>(null);
  const [togglingAgmPostId, setTogglingAgmPostId] = useState<string | null>(null);

  const effectiveEligibleVoters = useMemo(() => {
    if (typeof eligibleVotersCount === 'number' && eligibleVotersCount > 0) {
      return eligibleVotersCount;
    }
    const activeNonAdmin = members.filter(
      (m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin' && m.status === 'Active'
    ).length;
    return activeNonAdmin > 0 ? activeNonAdmin : 1;
  }, [eligibleVotersCount, members]);

  const agmPollPosts = useMemo(
    () =>
      noticeBoardPosts.filter(
        (p) => Boolean(p.poll) && (Boolean(p.poll?.isAgmPoll) || p.category === 'AGM & Meeting Notice')
      ),
    [noticeBoardPosts]
  );

  const handlePublishAgmPollFromTab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateNoticePost) return;
    setAlertError(null);
    const question = agmQuestion.trim();
    const validChoices = agmOptions.map((o) => o.trim()).filter(Boolean);
    const uniqueChoices = Array.from(new Set(validChoices.map((c) => c.toLowerCase()))).map(
      (lower) => validChoices.find((c) => c.toLowerCase() === lower)!
    );
    if (!question) {
      setAlertError('Please enter an AGM motion or voting question.');
      return;
    }
    if (uniqueChoices.length < 2) {
      setAlertError('Please provide at least 2 distinct AGM voting choices.');
      return;
    }

    setAgmSubmitting(true);
    try {
      const nowKey = Date.now().toString(36).toUpperCase();
      const ok = await onCreateNoticePost({
        title: `AGM Motion Poll: ${question}`.slice(0, 160),
        category: 'AGM & Meeting Notice',
        priority: 'Urgent',
        content:
          agmDescription.trim() ||
          `Official AGM Resolution Poll (${agmSessionTitle.trim() || 'Annual General Meeting'}). Cast your verified member vote below; results tally in real time.`,
        pinned: agmPinToTop,
        poll: {
          question,
          options: uniqueChoices.map((label, idx) => ({
            id: `OPT-${nowKey}-${idx + 1}`,
            label,
            voterIds: [],
          })),
          allowChangeVote: agmAllowChange,
          closesAt: agmClosesAt || undefined,
          isAgmPoll: true,
          agmSessionTitle: agmSessionTitle.trim() || 'Annual General Meeting',
          agendaItem: agmAgendaItem.trim() || undefined,
          quorumTargetPct: Math.max(10, Math.min(100, Number(agmQuorumTargetPct) || 50)),
        },
      });
      if (ok) {
        setAgmQuestion('');
        setAgmDescription('');
        setAgmAgendaItem('');
        setAgmOptions(['Approve Resolution', 'Reject Resolution', 'Abstain']);
        setAgmClosesAt('');
        setShowCreateAgmPoll(false);
        setAlertSuccess('AGM Voting Poll published to Notice Board & Live Governance Tally.');
        setTimeout(() => setAlertSuccess(null), 5000);
      } else {
        setAlertError('Unable to publish AGM voting poll.');
      }
    } finally {
      setAgmSubmitting(false);
    }
  };

  // Appointed Electoral Committee (Admin & Constitutional Sitting Officers)
  const [electoralCommittee, setElectoralCommittee] = useState<ElectoralCommitteeMember[]>(() =>
    buildConstitutionalCommission(members, todayStr)
  );

  useEffect(() => {
    if (electoralCommittee.length === 0 && members.length > 0) {
      setElectoralCommittee(buildConstitutionalCommission(members, todayStr));
    }
  }, [members, todayStr, electoralCommittee.length]);

  const [showAppointCommitteeModal, setShowAppointCommitteeModal] = useState<boolean>(false);
  const [selectedAppointeeMemberId, setSelectedAppointeeMemberId] = useState<string>('');
  const [selectedAppointeeMemberName, setSelectedAppointeeMemberName] = useState<string>('');
  const [selectedAppointeeRole, setSelectedAppointeeRole] = useState<ElectoralCommitteeMember['role']>('Returning Officer');
  const [committeeDraft, setCommitteeDraft] = useState<ElectoralCommitteeMember[]>([]);
  const [savingCommittee, setSavingCommittee] = useState<boolean>(false);

  // Member Nomination Modal State
  const currentAccountNominator = useMemo(() => {
    if (!currentMember) return 'SACCO Member';
    const roleLabel = currentMember.role && currentMember.role !== 'Member' ? currentMember.role : undefined;
    const idLabel = currentMember.admissionNo || currentMember.id;
    if (roleLabel && idLabel) {
      return `${currentMember.name} (${roleLabel} • ${idLabel})`;
    }
    if (roleLabel) {
      return `${currentMember.name} (${roleLabel})`;
    }
    return `${currentMember.name} (${idLabel})`;
  }, [currentMember]);

  const [showNominationModal, setShowNominationModal] = useState<boolean>(false);
  const [nomineePosition, setNomineePosition] = useState<Candidate['position']>('Chairperson');
  const [nomineeName, setNomineeName] = useState('');
  const [nomineeId, setNomineeId] = useState('');
  const [nomineeNominator, setNomineeNominator] = useState<string>(currentAccountNominator);
  const [nomineeSeconder, setNomineeSeconder] = useState('');
  const [nomineeManifesto, setNomineeManifesto] = useState('');

  useEffect(() => {
    setNomineeNominator(currentAccountNominator);
  }, [currentAccountNominator]);

  const handleOpenNominationModal = () => {
    setNomineeNominator(currentAccountNominator);
    setNomineeName('');
    setNomineeId('');
    setNomineeSeconder('');
    setNomineeManifesto('');
    setShowNominationModal(true);
  };

  const handleMemberNominate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCandName = nomineeName.trim();
    const cleanCandId = nomineeId.trim() || `GRCH-CAND-${Date.now().toString().slice(-3)}`;
    const cleanNominator = (nomineeNominator || currentAccountNominator).trim();
    const cleanManifesto = nomineeManifesto.trim() || 'Pledged to serve the SACCO with utmost transparency and financial integrity.';

    if (!cleanCandName) {
      setAlertError('Please select a member to nominate for this office.');
      return;
    }
    if (!cleanNominator) {
      setAlertError('Nominator could not be identified from active account session.');
      return;
    }

    const newCand: Candidate = {
      id: `CAND-${Date.now().toString().slice(-4)}`,
      position: nomineePosition,
      candidateName: cleanCandName,
      candidateId: cleanCandId,
      nominator: cleanNominator,
      nominatorId: currentMember.id,
      seconder: 'Awaiting Seconders (0/2)',
      seconders: [],
      status: 'Pending Seconding',
      manifesto: cleanManifesto,
      votesCount: 0,
    };

    setCandidates((prev) => [...prev, newCand]);
    setShowNominationModal(false);
    setNomineeName('');
    setNomineeId('');
    setNomineeSeconder('');
    setNomineeManifesto('');

    // Once nominator has submitted election nomination, a notification is sent to all members who will be prompted to second
    const broadcastNotif: SACCONotification = {
      id: `NOTIF-PROMPT-SECOND-${Date.now()}`,
      title: '🗳️ Action Required: Second Candidate Nomination',
      message: `Member ${cleanNominator} has nominated ${cleanCandName} (${cleanCandId}) for the office of ${nomineePosition}. Active members in good standing are prompted to second this nomination in the Elections Portal (Utmost 2 seconders required to confirm candidacy).`,
      date: todayStr,
      read: false,
      type: 'general',
      audience: 'all',
    };
    if (onDispatchNotification) {
      onDispatchNotification(broadcastNotif);
    }

    // Automated SMS Alert to Election Committee members
    const targetOfficers = electoralCommittee.length > 0 ? electoralCommittee : buildConstitutionalCommission(members, todayStr);

    if (onDispatchSmsLog) {
      for (const officer of targetOfficers) {
        onDispatchSmsLog({
          id: `SMS-NOM-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
          memberId: officer.memberId,
          recipientName: officer.name,
          recipientPhone: officer.phone || '+256 700 000000',
          eventType: 'Election_Nomination_Alert',
          referenceId: newCand.id,
          message: `Golden Ray SACCO Electoral Alert: Candidate nomination received for ${cleanCandName} (${nomineePosition}), nominated by ${cleanNominator}. Awaiting 2 member seconders.`,
          sentAt: new Date().toISOString(),
          deliveryChannel: 'SMS + In-App Notification',
          status: 'Delivered',
          providerMode: 'Local_SACCO_Outbox',
        });
      }
    }

    // Sync to server
    if (authToken && navigator.onLine) {
      try {
        const res = await fetch('/api/voting/nominate', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            position: nomineePosition,
            candidateName: cleanCandName,
            candidateId: cleanCandId,
            nominator: cleanNominator,
            manifesto: cleanManifesto,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.candidates)) setCandidates(data.candidates);
        }
      } catch {
        // local optimistic fallback already set
      }
    }

    setAlertSuccess(
      `Nomination submitted for ${cleanCandName} (${nomineePosition}). Notification broadcast to all members to second this nomination (Utmost 2 seconders required).`
    );
    setTimeout(() => setAlertSuccess(null), 6000);
  };

  // Handle Member Seconding a Candidate Nomination (Utmost 2 seconders required)
  const handleSecondCandidate = async (cand: Candidate) => {
    if (!currentMember) return;
    setAlertError(null);

    // Candidate cannot second their own nomination
    if (cand.candidateId === currentMember.id || cand.candidateName.toLowerCase() === currentMember.name.toLowerCase()) {
      setAlertError('A candidate cannot second their own nomination.');
      return;
    }

    // Nominator cannot second their own nominee
    if (cand.nominatorId === currentMember.id || cand.nominator.toLowerCase().includes(currentMember.name.toLowerCase())) {
      setAlertError('The nominator cannot second their own nomination.');
      return;
    }

    const currentSeconders = cand.seconders || [];
    if (currentSeconders.some((s) => s.memberId === currentMember.id)) {
      setAlertError('You have already seconded this candidate nomination.');
      return;
    }

    if (currentSeconders.length >= 2) {
      setAlertError('This nomination has already reached the maximum of two (2) seconders.');
      return;
    }

    const callerMemberLabel = `${currentMember.name} (${currentMember.role !== 'Member' ? currentMember.role + ' • ' : ''}${currentMember.admissionNo || currentMember.id})`;
    const updatedSeconders: CandidateSeconder[] = [
      ...currentSeconders,
      {
        memberId: currentMember.id,
        memberName: callerMemberLabel,
        secondedAt: new Date().toISOString(),
      },
    ];

    const isNowConfirmed = updatedSeconders.length >= 2;
    const updatedCandidate: Candidate = {
      ...cand,
      seconders: updatedSeconders,
      seconder: updatedSeconders.map((s) => s.memberName).join(' & '),
      status: isNowConfirmed ? 'Confirmed' : 'Pending Seconding',
    };

    setCandidates((prev) => prev.map((c) => (c.id === cand.id ? updatedCandidate : c)));

    // Sync with server if online
    if (authToken && navigator.onLine) {
      try {
        const res = await fetch(`/api/voting/candidates/${cand.id}/second`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
          },
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.candidates)) setCandidates(data.candidates);
        }
      } catch {
        // local optimistic update already set
      }
    }

    if (isNowConfirmed) {
      setAlertSuccess(
        `Seconding recorded! ${cand.candidateName} has reached the required 2 seconders and is now an officially confirmed candidate for ${cand.position}.`
      );

      // 1. Notification sent to candidate to notify him or her that he's been nominated and confirmed
      const nominatedMember = members.find(
        (m) => (cand.candidateId && m.id === cand.candidateId) || m.name.toLowerCase() === cand.candidateName.toLowerCase()
      );
      const targetId = nominatedMember?.id || cand.candidateId;
      if (targetId && onDispatchNotification) {
        onDispatchNotification({
          id: `NOTIF-NOM-CONFIRMED-${Date.now()}`,
          title: '🌟 Official Candidate Nomination Confirmed',
          message: `Congratulations! You have been officially nominated for the office of ${cand.position} in the SACCO Management Committee elections by ${cand.nominator} and seconded by ${updatedSeconders[0].memberName} and ${updatedSeconders[1].memberName}. Your candidacy is now confirmed for the ballot. Please verify your manifesto in the elections portal.`,
          date: todayStr,
          read: false,
          type: 'general',
          audience: 'all',
          targetMemberId: targetId,
        });
      }

      // 2. Notification to other members informing them of a candidate for a given position
      if (onDispatchNotification) {
        onDispatchNotification({
          id: `NOTIF-OFFICIAL-CAND-${Date.now()}`,
          title: `🗳️ Official Candidate Confirmed: ${cand.position}`,
          message: `${cand.candidateName} has secured the required seconders (${updatedSeconders[0].memberName} and ${updatedSeconders[1].memberName}, nominated by ${cand.nominator}) and is now an officially confirmed candidate for the office of ${cand.position} in the SACCO elections.`,
          date: todayStr,
          read: false,
          type: 'general',
          audience: 'all',
        });
      }
    } else {
      setAlertSuccess(
        `You have seconded ${cand.candidateName} for ${cand.position} (1/2 seconders recorded). One more seconder required to confirm candidacy.`
      );
    }

    setTimeout(() => setAlertSuccess(null), 6000);
  };

  const handleOpenAppointCommitteeModal = () => {
    if (!isAdmin) return;
    const initialList = electoralCommittee.length > 0 ? electoralCommittee : buildConstitutionalCommission(members, todayStr);
    setCommitteeDraft(initialList);
    setSelectedAppointeeMemberId('');
    setSelectedAppointeeMemberName('');
    setSelectedAppointeeRole('Returning Officer');
    setShowAppointCommitteeModal(true);
  };

  const handleAutoAssignConstitutionalOfficers = () => {
    const list = buildConstitutionalCommission(members, todayStr);
    setCommitteeDraft(list);
    setAlertSuccess(
      'Constitutional Electoral Commission auto-assigned: Chairperson (Returning Officer), Secretary (Committee Secretary), Treasurer (Independent Scrutineer), and Coordinator/Publicity Officer (Electoral Committee Member).'
    );
    setTimeout(() => setAlertSuccess(null), 4000);
  };

  const handleAddAppointeeDraft = () => {
    if (!selectedAppointeeMemberId || !selectedAppointeeMemberName) {
      setAlertError('Please select a member to appoint to the Electoral Committee.');
      return;
    }
    if (committeeDraft.some((c) => c.memberId === selectedAppointeeMemberId)) {
      setAlertError('This member is already in the appointed Electoral Committee.');
      return;
    }
    const mem = members.find((m) => m.id === selectedAppointeeMemberId);
    const newAppointee: ElectoralCommitteeMember = {
      memberId: selectedAppointeeMemberId,
      name: selectedAppointeeMemberName,
      role: selectedAppointeeRole,
      appointedAt: todayStr,
      appointedBy: currentMember.name,
      phone: mem?.phone,
      email: mem?.email,
    };
    setCommitteeDraft((prev) => [...prev, newAppointee]);
    setSelectedAppointeeMemberId('');
    setSelectedAppointeeMemberName('');
  };

  const handleRemoveAppointeeDraft = (memberId: string) => {
    setCommitteeDraft((prev) => prev.filter((c) => c.memberId !== memberId));
  };

  const handleSaveElectoralCommitteeAppointments = async () => {
    if (!isAdmin) return;
    if (committeeDraft.length === 0) {
      setAlertError('Please appoint at least one member to the Electoral Committee.');
      return;
    }
    setSavingCommittee(true);
    try {
      if (authToken && navigator.onLine) {
        const res = await fetch('/api/voting/electoral-committee', {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            appointees: committeeDraft.map((c) => ({
              memberId: c.memberId,
              role: c.role,
            })),
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.electoralCommittee)) {
            setElectoralCommittee(data.electoralCommittee);
          }
        }
      } else {
        setElectoralCommittee(committeeDraft);
      }
      setShowAppointCommitteeModal(false);
      setAlertSuccess(`Electoral Committee officially appointed with ${committeeDraft.length} officers.`);
      setTimeout(() => setAlertSuccess(null), 5000);
    } catch {
      setAlertError('Failed to save Electoral Committee appointments.');
    } finally {
      setSavingCommittee(false);
    }
  };

  const [chartPositionFilter, setChartPositionFilter] = useState<string>('ALL');
  const [alertSuccess, setAlertSuccess] = useState<string | null>(null);
  const [alertError, setAlertError] = useState<string | null>(null);

  // Ballot Audit State (Manual Physical Paper Ballot Entry & Verification)
  const [auditBallotId, setAuditBallotId] = useState<string>('');
  const [auditMemberId, setAuditMemberId] = useState<string>('');
  const [auditMemberName, setAuditMemberName] = useState<string>('');
  const [auditScrutineerName, setAuditScrutineerName] = useState<string>('');
  const [auditCastAt, setAuditCastAt] = useState<string>('');
  const [auditVotes, setAuditVotes] = useState<Record<string, string>>({});
  const [isVerifyingAudit, setIsVerifyingAudit] = useState<boolean>(false);
  const [verifiedAuditReceipts, setVerifiedAuditReceipts] = useState<BallotAuditReceipt[]>([]);

  // Admin-Only System Integrity Report State
  const [integrityReport, setIntegrityReport] = useState<SystemIntegrityReport | null>(null);
  const [integrityHistory, setIntegrityHistory] = useState<SystemIntegrityReport[]>([]);
  const [loadingIntegrity, setLoadingIntegrity] = useState<boolean>(false);

  const isOfficer = useMemo(
    () =>
      isAdmin ||
      isCommittee ||
      electoralCommittee.some((o) => o.memberId === currentMember.id),
    [isAdmin, isCommittee, electoralCommittee, currentMember.id]
  );

  // Load saved anonymous ballot receipts for current member & election date
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`grch_ballot_receipts_${votingDate}_${currentMember.id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setMyBallotReceipts(parsed);
      } else {
        setMyBallotReceipts([]);
      }
    } catch {
      // ignore storage errors
    }
  }, [votingDate, currentMember.id]);

  // Sync voting state with server when online & authenticated
  const fetchVotingState = useCallback(async () => {
    if (!authToken || !navigator.onLine) return;
    try {
      const res = await fetch('/api/voting/state', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.config) {
        setVotingDate(data.config.votingDate || todayStr);
        setStartTime(data.config.startTime || '08:00');
        setClosingTime(data.config.closingTime || '18:00');
      }
      if (Array.isArray(data.candidates)) {
        setCandidates(data.candidates);
      }
      if (Array.isArray(data.turnoutMemberIds)) {
        setTurnoutMemberIds(data.turnoutMemberIds);
      }
      if (data.votedPositions && typeof data.votedPositions === 'object') {
        setVotedPositions(data.votedPositions);
      }
      if (Array.isArray(data.electoralCommittee)) {
        setElectoralCommittee(data.electoralCommittee);
      }
      if (Array.isArray(data.validatedUploadedBallotIds)) {
        setValidatedUploadedBallotIds(
          new Set(data.validatedUploadedBallotIds.map((s: string) => String(s).toUpperCase()))
        );
      }
      if (Array.isArray(data.physicalUploads)) {
        setPhysicalUploads(data.physicalUploads);
      }
      if (Array.isArray(data.ballotChainLedger)) {
        setBallotChainLedger(data.ballotChainLedger);
      }
      if (data.transparencySummary) {
        setTransparencySummary(data.transparencySummary);
      }
      if (data.latestIntegrityReport) {
        setIntegrityReport(data.latestIntegrityReport);
      }
    } catch {
      // ignore offline transient fetch
    }
  }, [authToken, todayStr]);

  useEffect(() => {
    fetchVotingState();
  }, [fetchVotingState]);

  const fetchIntegrityReport = useCallback(async () => {
    if (!isAdmin || !authToken || !navigator.onLine) return;
    setLoadingIntegrity(true);
    try {
      const res = await fetch('/api/voting/integrity-report', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setIntegrityReport(data.latestReport || null);
        setIntegrityHistory(Array.isArray(data.history) ? data.history : []);
      }
    } catch {
      // ignore offline transient fetch
    } finally {
      setLoadingIntegrity(false);
    }
  }, [isAdmin, authToken]);

  useEffect(() => {
    if (isAdmin && activeSubTab === 'integrity') {
      fetchIntegrityReport();
    }
  }, [isAdmin, activeSubTab, fetchIntegrityReport]);

  const handleRunManualIntegrityAudit = async () => {
    if (!isAdmin || !authToken || !navigator.onLine) return;
    setLoadingIntegrity(true);
    setAlertError(null);
    try {
      const res = await fetch('/api/voting/integrity-audit/run', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json',
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAlertError(data.error || 'Failed to execute system integrity audit.');
        return;
      }
      setIntegrityReport(data.latestReport || null);
      setIntegrityHistory(Array.isArray(data.history) ? data.history : []);
      setAlertSuccess(`System Integrity Audit (${data.latestReport?.reportId}) completed.`);
      setTimeout(() => setAlertSuccess(null), 4000);
    } catch {
      setAlertError('Unable to reach server integrity audit service.');
    } finally {
      setLoadingIntegrity(false);
    }
  };

  // Poll Time Window Logic
  const pollStatus = useMemo<'SCHEDULED' | 'ACTIVE' | 'CLOSED'>(() => {
    // Current time comparison
    const now = new Date();
    const today = now.toISOString().split('T')[0];
    const currentHours = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');

    if (votingDate > today) return 'SCHEDULED';
    if (votingDate < today) return 'CLOSED';

    // On voting date: check hours
    if (currentHours < startTime) return 'SCHEDULED';
    if (currentHours > closingTime) return 'CLOSED';
    return 'ACTIVE';
  }, [votingDate, startTime, closingTime]);

  const positions: Candidate['position'][] = [
    'Chairperson',
    'Vice Chairperson',
    'Secretary',
    'Treasurer',
    'Coordinator',
  ];

  // Members who have NOT voted yet (for Admin Turnout Roster)
  const nonVoterMembers = useMemo(() => {
    return members.filter((m) => !turnoutMemberIds.includes(m.id) && m.status === 'Active');
  }, [members, turnoutMemberIds]);

  // Handle Casting Vote (Strictly 1 vote per position, Anonymous SHA-256 sealed receipt)
  const handleVoteForCandidate = async (cand: Candidate) => {
    if (pollStatus !== 'ACTIVE' && !isAdmin) return;
    if (votedPositions[cand.position]) return;
    setAlertError(null);

    // Only confirmed candidates who have received the required 2 seconders can be voted for
    if (cand.status === 'Pending Seconding' && (cand.seconders?.length || 0) < 2) {
      setAlertError(
        `Candidacy Not Confirmed: ${cand.candidateName} currently has ${cand.seconders?.length || 0} of 2 required seconders. Only confirmed candidates can receive votes.`
      );
      return;
    }

    if (authToken && navigator.onLine) {
      try {
        const res = await fetch('/api/voting/cast', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ candidateId: cand.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setAlertError(data.error || 'Unable to record your secret ballot.');
          return;
        }
        if (Array.isArray(data.candidates)) setCandidates(data.candidates);
        if (Array.isArray(data.turnoutMemberIds)) setTurnoutMemberIds(data.turnoutMemberIds);
        if (data.votedPositions) setVotedPositions(data.votedPositions);
        if (Array.isArray(data.ballotChainLedger)) setBallotChainLedger(data.ballotChainLedger);
        if (data.transparencySummary) setTransparencySummary(data.transparencySummary);

        if (data.receiptCode) {
          const receipt: PersonalBallotReceipt = {
            receiptCode: data.receiptCode,
            entryHash: data.entryHash || '',
            position: data.position || cand.position,
            timestamp: new Date().toISOString(),
          };
          setMyBallotReceipts((prev) => {
            const next = [receipt, ...prev.filter((r) => r.receiptCode !== receipt.receiptCode)];
            try {
              localStorage.setItem(
                `grch_ballot_receipts_${votingDate}_${currentMember.id}`,
                JSON.stringify(next)
              );
            } catch {
              // ignore storage errors
            }
            return next;
          });
          setAlertSuccess(
            `Secret ballot sealed for ${cand.position}! Anonymous Receipt Code: ${data.receiptCode} (verify anytime in Transparency & Audit).`
          );

          // Targeted notification for member who has cast their ballot
          if (onDispatchNotification) {
            onDispatchNotification({
              id: `NOTIF-BALLOT-${Date.now()}`,
              title: '🗳️ Secret Ballot Cast & Sealed',
              message: `Your secret ballot for the office of ${cand.position} has been securely submitted, encrypted, and tallied into the immutable election chain (Receipt Code: ${data.receiptCode}). Thank you for exercising your voting rights!`,
              date: todayStr,
              read: false,
              type: 'general',
              audience: 'all',
              targetMemberId: currentMember.id,
            });
          }
        }
      } catch {
        setAlertError('Network error while casting ballot. Please retry.');
        return;
      }
    } else {
      // Offline optimistic update
      setCandidates((prev) =>
        prev.map((c) => (c.id === cand.id ? { ...c, votesCount: c.votesCount + 1 } : c))
      );
      setVotedPositions((prev) => ({
        ...prev,
        [cand.position]: true,
      }));
      if (!turnoutMemberIds.includes(currentMember.id)) {
        setTurnoutMemberIds((prev) => [...prev, currentMember.id]);
      }

      const offlineReceipt = `GRCH-RC-${Date.now().toString().slice(-6)}`;
      if (onDispatchNotification) {
        onDispatchNotification({
          id: `NOTIF-BALLOT-OFFLINE-${Date.now()}`,
          title: '🗳️ Secret Ballot Cast & Sealed',
          message: `Your secret ballot for the office of ${cand.position} has been securely recorded in the local election chain (Receipt Code: ${offlineReceipt}). Thank you for exercising your voting rights!`,
          date: todayStr,
          read: false,
          type: 'general',
          audience: 'all',
          targetMemberId: currentMember.id,
        });
      }
    }

    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#f59e0b', '#10b981', '#3b82f6'],
    });
  };

  // Committee/Admin Manual Ballot Audit Verification (Dual-Officer + Hash Chain)
  const handleVerifyPaperBallotAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOfficer) return;
    setAlertError(null);
    setAlertSuccess(null);

    const cleanBallotId = auditBallotId.trim().toUpperCase();
    const cleanMemberId = auditMemberId.trim().toUpperCase();
    const cleanScrutineer = auditScrutineerName.trim();
    const selectedCount = Object.values(auditVotes).filter(Boolean).length;

    if (!cleanBallotId || !cleanMemberId) {
      setAlertError('Please enter both the physical Ballot ID and Member ID to cross-reference.');
      return;
    }
    if (!cleanScrutineer) {
      setAlertError('Dual-Key Fairness Rule: Please enter the Independent Scrutineer co-signing this entry.');
      return;
    }
    if (cleanScrutineer.toLowerCase() === currentMember.name.toLowerCase() && !isAdmin) {
      setAlertError('Two-Person Fairness Rule: The Independent Scrutineer must be a different person from you.');
      return;
    }
    if (selectedCount === 0) {
      setAlertError('Please enter at least one candidate vote from the physical paper ballot.');
      return;
    }

    setIsVerifyingAudit(true);
    try {
      if (authToken && navigator.onLine) {
        const res = await fetch('/api/voting/ballot-audit/verify', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ballotId: cleanBallotId,
            memberId: cleanMemberId,
            candidateVotes: auditVotes,
            scrutineerName: cleanScrutineer,
            castAt: auditCastAt.trim() || undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setAlertError(data.error || 'Physical ballot verification failed.');
          return;
        }
        if (Array.isArray(data.candidates)) setCandidates(data.candidates);
        if (Array.isArray(data.turnoutMemberIds)) setTurnoutMemberIds(data.turnoutMemberIds);
        if (Array.isArray(data.validatedUploadedBallotIds)) {
          setValidatedUploadedBallotIds(
            new Set(data.validatedUploadedBallotIds.map((s: string) => String(s).toUpperCase()))
          );
        }
        if (Array.isArray(data.ballotChainLedger)) setBallotChainLedger(data.ballotChainLedger);
        if (data.transparencySummary) setTransparencySummary(data.transparencySummary);
        setVerifiedAuditReceipts((prev) => [
          {
            ballotId: data.ballotId || cleanBallotId,
            receiptCode: data.receiptCode,
            verifiedAt: data.verifiedAt || new Date().toISOString(),
            talliedPositionsCount: data.talliedPositionsCount || selectedCount,
            verifiedBy: currentMember.name,
            scrutineerName: cleanScrutineer,
            anonymityConfirmed: true,
          },
          ...prev,
        ]);
        setAlertSuccess(
          data.message ||
            `Ballot ${cleanBallotId} verified cleanly against member registry and tallied anonymously.`
        );
      } else {
        // Offline verification fallback with strict local duplicate & registry check
        if (verifiedAuditReceipts.some((r) => r.ballotId === cleanBallotId)) {
          setAlertError(`Duplicate Ballot ID "${cleanBallotId}" has already been verified.`);
          return;
        }
        const matchedMember = members.find((m) => m.id.toUpperCase() === cleanMemberId);
        if (!matchedMember) {
          setAlertError(`Member ID "${cleanMemberId}" not found in the SACCO Member Registry.`);
          return;
        }
        if (matchedMember.status !== 'Active') {
          setAlertError(`Member ${matchedMember.name} (${matchedMember.id}) has status "${matchedMember.status}" and is ineligible.`);
          return;
        }
        if (turnoutMemberIds.includes(matchedMember.id)) {
          setAlertError(`Duplicate Vote Blocked: ${matchedMember.name} (${matchedMember.id}) has already voted.`);
          return;
        }

        const chosenCandIds = new Set(Object.values(auditVotes).filter(Boolean));
        setCandidates((prev) =>
          prev.map((c) => (chosenCandIds.has(c.id) ? { ...c, votesCount: c.votesCount + 1 } : c))
        );
        setTurnoutMemberIds((prev) => [...prev, matchedMember.id]);
        setVerifiedAuditReceipts((prev) => [
          {
            ballotId: cleanBallotId,
            verifiedAt: new Date().toISOString(),
            talliedPositionsCount: chosenCandIds.size,
            verifiedBy: currentMember.name,
            scrutineerName: cleanScrutineer,
            anonymityConfirmed: true,
          },
          ...prev,
        ]);
        setAlertSuccess(
          `Offline Audit Verified: Ballot ${cleanBallotId} validated for ${matchedMember.name}. ${chosenCandIds.size} office vote(s) added anonymously.`
        );
      }

      setAuditBallotId('');
      setAuditMemberId('');
      setAuditMemberName('');
      setAuditScrutineerName('');
      setAuditCastAt('');
      setAuditVotes({});
      confetti({
        particleCount: 65,
        spread: 60,
        origin: { y: 0.6 },
        colors: ['#10b981', '#f59e0b', '#3b82f6'],
      });
    } finally {
      setIsVerifyingAudit(false);
    }
  };

  // Admin handles adding nominated candidates
  const handleAddCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !newCandName || !newNominator || !newSeconder) return;

    if (authToken && navigator.onLine) {
      try {
        const res = await fetch('/api/voting/candidates', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            position: newPos,
            candidateName: newCandName,
            candidateId: newCandId,
            nominator: newNominator,
            seconder: newSeconder,
            manifesto: newManifesto,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.candidates)) setCandidates(data.candidates);
        }
      } catch {
        // fallback below
      }
    }

    const newCandidate: Candidate = {
      id: `CAND-${Date.now().toString().slice(-4)}`,
      position: newPos,
      candidateName: newCandName,
      candidateId: newCandId || `GRCH-CAND-${Date.now().toString().slice(-3)}`,
      nominator: newNominator,
      seconder: newSeconder,
      manifesto: newManifesto || 'Pledged to serve SACCO interests with diligence and transparency.',
      votesCount: 0,
    };

    if (!authToken || !navigator.onLine) {
      setCandidates((prev) => [...prev, newCandidate]);
    }
    setNewCandName('');
    setNewCandId('');
    setNewNominator('');
    setNewSeconder('');
    setNewManifesto('');
    setAlertSuccess(`Nomination of ${newCandName} for ${newPos} registered successfully.`);
    setTimeout(() => setAlertSuccess(null), 4000);
  };

  const handleDeleteCandidate = async (candidateId: string, candidateName: string) => {
    if (!isAdmin) return;
    if (authToken && navigator.onLine) {
      try {
        const res = await fetch(`/api/voting/candidates/${candidateId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.candidates)) {
            setCandidates(data.candidates);
            setConfirmDeleteCandidateId(null);
            setAlertSuccess(`Candidate "${candidateName}" deleted.`);
            setTimeout(() => setAlertSuccess(null), 3500);
            return;
          }
        }
      } catch {
        // fallback below
      }
    }
    setCandidates((prev) => prev.filter((c) => c.id !== candidateId));
    setConfirmDeleteCandidateId(null);
    setAlertSuccess(`Candidate "${candidateName}" deleted.`);
    setTimeout(() => setAlertSuccess(null), 3500);
  };

  const handleSaveElectionSchedule = (next: { votingDate?: string; startTime?: string; closingTime?: string }) => {
    const updated = {
      votingDate: next.votingDate ?? votingDate,
      startTime: next.startTime ?? startTime,
      closingTime: next.closingTime ?? closingTime,
    };
    if (next.votingDate !== undefined) setVotingDate(next.votingDate);
    if (next.startTime !== undefined) setStartTime(next.startTime);
    if (next.closingTime !== undefined) setClosingTime(next.closingTime);

    if (isAdmin && authToken && navigator.onLine) {
      fetch('/api/voting/config', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updated),
      }).catch(() => {});
    }
  };

  // Admin Export Ballot Paper (PDF)
  const handleExportBallotPaper = () => {
    const grouped = positions.map((p) => ({
      position: p,
      candidates: candidates.filter((c) => c.position === p),
    })).filter((g) => g.candidates.length > 0);

    downloadBallotPaperPdf({
      votingDate,
      startTime,
      closingTime,
      positions: grouped,
    });
  };

  // Helper to read uploaded scanned ballot as base64 Data URL for preview & SHA-256 fingerprint
  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read selected file.'));
      reader.readAsDataURL(file);
    });

  // Upload Physical Ballot Paper (Persisted on Server + SHA-256 Duplicate File Block)
  const handleUploadPhysicalBallot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadMemberId || !uploadFile) return;
    setAlertError(null);

    if (uploadFile.size > 4 * 1024 * 1024) {
      setAlertError('Scanned ballot file exceeds 4 MB limit. Please upload a compressed image or PDF.');
      return;
    }

    setUploadSubmitting(true);
    try {
      const fileDataUrl = await readFileAsDataUrl(uploadFile);

      if (authToken && navigator.onLine) {
        const res = await fetch('/api/voting/ballots/upload', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            memberId: uploadMemberId,
            ballotSerial: uploadBallotSerial.trim() || undefined,
            fileName: uploadFile.name,
            fileMimeType: uploadFile.type,
            fileDataUrl,
            physicalStampAt: uploadPhysicalStampAt.trim() || undefined,
            intakeNote: uploadIntakeNote.trim() || undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setAlertError(data.error || 'Failed to upload scanned physical ballot.');
          return;
        }
        if (Array.isArray(data.physicalUploads)) setPhysicalUploads(data.physicalUploads);
        if (data.transparencySummary) setTransparencySummary(data.transparencySummary);
        setShowUploadModal(false);
        setUploadFile(null);
        setUploadMemberId('');
        setUploadMemberName('');
        setUploadBallotSerial('');
        setUploadPhysicalStampAt('');
        setUploadIntakeNote('');
        setAlertSuccess(
          `Physical ballot ${data.upload?.ballotSerial || ''} uploaded & fingerprinted (SHA-256: ${String(
            data.upload?.fileSha256 || ''
          ).slice(0, 12)}…). Open "Inspect & Scrutinize" with an Independent Scrutineer to verify.`
        );
        setTimeout(() => setAlertSuccess(null), 6000);
        return;
      }

      // Offline fallback
      const target = members.find((m) => m.id === uploadMemberId);
      const serial =
        uploadBallotSerial.trim().toUpperCase() ||
        `SN-GRCH-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
      const newRecord: PhysicalBallotUpload = {
        id: `PB-${Date.now().toString().slice(-4)}`,
        memberId: uploadMemberId,
        memberName: target?.name || uploadMemberId,
        fileName: uploadFile.name,
        fileMimeType: uploadFile.type,
        fileDataUrl,
        uploadedAt: new Date().toISOString().replace('T', ' ').slice(0, 16),
        verifiedBy: currentMember.name,
        physicalStampAt: uploadPhysicalStampAt.trim() || undefined,
        intakeNote: uploadIntakeNote.trim() || undefined,
        status: 'Pending Scrutiny',
        ballotSerial: serial,
      };
      setPhysicalUploads((prev) => [newRecord, ...prev]);
      setShowUploadModal(false);
      setUploadFile(null);
      setUploadMemberId('');
      setUploadMemberName('');
      setUploadBallotSerial('');
      setUploadPhysicalStampAt('');
      setUploadIntakeNote('');
      setAlertSuccess(`Physical ballot ${serial} saved locally pending online sync & scrutiny.`);
      setTimeout(() => setAlertSuccess(null), 5000);
    } catch {
      setAlertError('Unable to read or upload the scanned ballot file.');
    } finally {
      setUploadSubmitting(false);
    }
  };

  // System Admin Delete Pending / Void Uploaded Ballot
  const handleDeleteUploadedBallot = async (ballot: PhysicalBallotUpload) => {
    if (!isAdmin) return;
    setAlertError(null);
    if (authToken && navigator.onLine) {
      try {
        const res = await fetch(`/api/voting/ballots/${encodeURIComponent(ballot.id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setAlertError(data.error || 'Could not remove uploaded ballot.');
          setConfirmDeleteUploadId(null);
          return;
        }
        if (Array.isArray(data.physicalUploads)) setPhysicalUploads(data.physicalUploads);
        if (data.transparencySummary) setTransparencySummary(data.transparencySummary);
        setConfirmDeleteUploadId(null);
        setAlertSuccess(`Removed uncounted ballot upload ${ballot.ballotSerial || ballot.id}.`);
        setTimeout(() => setAlertSuccess(null), 4000);
        return;
      } catch {
        setAlertError('Network error while deleting uploaded ballot.');
        return;
      }
    }
    setPhysicalUploads((prev) => prev.filter((b) => b.id !== ballot.id));
    setConfirmDeleteUploadId(null);
  };

  // Open Ballot Inspector for Scrutiny
  const handleOpenScrutiny = (ballot: PhysicalBallotUpload) => {
    setInspectingBallot(ballot);
    setScrutinyVotes(ballot.verifiedVotes || {});
    setIsVoidToggle(ballot.status === 'Rejected / Void');
    setVoidReason(ballot.rejectionReason || 'Over-voted: multiple selections in single office');
    setScrutineerInput(ballot.scrutineerName || '');
    setFairnessAttested(false);
  };

  // Commit Ballot Scrutiny to Official Tally (Dual-Officer + Hash Chain + Secret Separation)
  const handleCommitScrutiny = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectingBallot) return;
    setAlertError(null);

    const ballotKey = (inspectingBallot.ballotSerial || inspectingBallot.id).toUpperCase();
    const isAlreadyLocked =
      inspectingBallot.status !== 'Pending Scrutiny' ||
      validatedUploadedBallotIds.has(ballotKey);

    if (isAlreadyLocked) {
      setAlertError(
        `Dual-Validation Blocked: Uploaded ballot ${ballotKey} has already been scrutinized and locked.`
      );
      setInspectingBallot(null);
      return;
    }

    const cleanScrutineer = scrutineerInput.trim();
    if (!cleanScrutineer) {
      setAlertError('Please enter the Independent Scrutineer co-signing this ballot scrutiny.');
      return;
    }
    if (
      cleanScrutineer.toLowerCase() === (inspectingBallot.verifiedBy || currentMember.name).toLowerCase() &&
      !isAdmin
    ) {
      setAlertError('Two-Person Fairness Rule: The Independent Scrutineer must be a different person from the Returning Officer.');
      return;
    }
    if (!fairnessAttested) {
      setAlertError('Please tick the dual-officer fairness attestation checkbox before committing.');
      return;
    }
    if (!isVoidToggle && Object.values(scrutinyVotes).filter(Boolean).length === 0) {
      setAlertError('Please select at least one marked candidate vote, or mark this ballot as Spoiled / Void.');
      return;
    }

    if (authToken && navigator.onLine) {
      try {
        const res = await fetch('/api/voting/ballot/validate-upload', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ballotId: inspectingBallot.id,
            ballotSerial: inspectingBallot.ballotSerial,
            memberId: inspectingBallot.memberId,
            scrutineerName: cleanScrutineer,
            isVoid: isVoidToggle,
            voidReason: isVoidToggle ? voidReason : undefined,
            votes: isVoidToggle ? undefined : scrutinyVotes,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setAlertError(data.error || 'Ballot scrutiny failed validation on server.');
          return;
        }
        if (Array.isArray(data.candidates)) setCandidates(data.candidates);
        if (Array.isArray(data.turnoutMemberIds)) setTurnoutMemberIds(data.turnoutMemberIds);
        if (Array.isArray(data.validatedUploadedBallotIds)) {
          setValidatedUploadedBallotIds(
            new Set(data.validatedUploadedBallotIds.map((s: string) => String(s).toUpperCase()))
          );
        }
        if (Array.isArray(data.physicalUploads)) setPhysicalUploads(data.physicalUploads);
        if (Array.isArray(data.ballotChainLedger)) setBallotChainLedger(data.ballotChainLedger);
        if (data.transparencySummary) setTransparencySummary(data.transparencySummary);

        if (isVoidToggle) {
          setAlertSuccess(
            `Ballot ${ballotKey} declared VOID/SPOILED (${voidReason}). Sealed Receipt: ${data.receiptCode || ''}.`
          );
        } else {
          confetti({
            particleCount: 70,
            spread: 60,
            origin: { y: 0.6 },
            colors: ['#10b981', '#f59e0b', '#3b82f6'],
          });
          setAlertSuccess(
            `Ballot ${ballotKey} tallied anonymously under dual-officer scrutiny! Sealed Receipt: ${data.receiptCode || ''}.`
          );
        }
        setInspectingBallot(null);
        setTimeout(() => setAlertSuccess(null), 6000);
        return;
      } catch {
        setAlertError('Network error while committing ballot scrutiny.');
        return;
      }
    }

    // Offline fallback
    if (isVoidToggle) {
      setPhysicalUploads((prev) =>
        prev.map((b) =>
          b.id === inspectingBallot.id
            ? {
                ...b,
                status: 'Rejected / Void',
                rejectionReason: voidReason,
                scrutineerName: cleanScrutineer,
                inspectedAt: new Date().toISOString().replace('T', ' ').slice(0, 16),
              }
            : b
        )
      );
      if (!turnoutMemberIds.includes(inspectingBallot.memberId)) {
        setTurnoutMemberIds((prev) => [...prev, inspectingBallot.memberId]);
      }
      setValidatedUploadedBallotIds((prev) => new Set(prev).add(ballotKey));
      setAlertSuccess(`Ballot ${ballotKey} declared VOID/SPOILED locally: "${voidReason}".`);
    } else {
      setCandidates((prev) =>
        prev.map((c) => {
          const isVoted = Object.values(scrutinyVotes).includes(c.id);
          return isVoted ? { ...c, votesCount: c.votesCount + 1 } : c;
        })
      );
      setPhysicalUploads((prev) =>
        prev.map((b) =>
          b.id === inspectingBallot.id
            ? {
                ...b,
                status: 'Verified & Tallied',
                officesTalliedCount: Object.values(scrutinyVotes).filter(Boolean).length,
                scrutineerName: cleanScrutineer,
                inspectedAt: new Date().toISOString().replace('T', ' ').slice(0, 16),
              }
            : b
        )
      );
      if (!turnoutMemberIds.includes(inspectingBallot.memberId)) {
        setTurnoutMemberIds((prev) => [...prev, inspectingBallot.memberId]);
      }
      setValidatedUploadedBallotIds((prev) => new Set(prev).add(ballotKey));
      setAlertSuccess(`Physical ballot ${ballotKey} verified locally & locked.`);
    }

    setInspectingBallot(null);
    setTimeout(() => setAlertSuccess(null), 5000);
  };

  // Export Official Certified Election Return PDF
  const handleDownloadElectionResults = () => {
    const verifiedCount = physicalUploads.filter((b) => b.status === 'Verified & Tallied').length;
    const spoiledCount = physicalUploads.filter((b) => b.status === 'Rejected / Void').length;
    const digitalCount = Math.max(0, turnoutMemberIds.length - verifiedCount - spoiledCount);

    const positionsData = positions.map((pos) => {
      const posCands = candidates.filter((c) => c.position === pos);
      const totalPosVotes = posCands.reduce((sum, c) => sum + c.votesCount, 0) || 1;
      const sorted = [...posCands].sort((a, b) => b.votesCount - a.votesCount);
      const winner = sorted[0]?.candidateName || 'TBD';

      return {
        position: pos,
        winnerName: winner,
        totalVotes: totalPosVotes,
        candidates: posCands.map((c) => ({
          name: c.candidateName,
          id: c.candidateId,
          votes: c.votesCount,
          percentage: Math.round((c.votesCount / totalPosVotes) * 100),
        })),
      };
    });

    downloadElectionResultsPdf({
      electionDate: votingDate,
      startTime,
      closingTime,
      totalEligible: members.filter((m) => m.status === 'Active').length,
      digitalVotes: digitalCount,
      physicalVerified: verifiedCount,
      spoiledCount,
      positions: positionsData,
      returningOfficer: currentMember.name,
      scrutineer: defaultScrutineerLabel,
    });
  };

  // Send In-App Election Notifications
  const handleSendNotification = (type: 'poll_activated' | 'approaching_deadline') => {
    const notification: SACCONotification =
      type === 'poll_activated'
        ? {
            id: `NOTIF-POLL-${Date.now().toString().slice(-4)}`,
            title: '🗳️ Management Committee Elections Now Open!',
            message: `Official polling is now live for the Management Committee. Cast your confidential vote between ${startTime} and ${closingTime}.`,
            date: new Date().toISOString().split('T')[0],
            read: false,
            type: 'general',
            audience: 'all',
          }
        : {
            id: `NOTIF-DEADLINE-${Date.now().toString().slice(-4)}`,
            title: '⏰ Voting Deadline Approaching!',
            message: `Voting polls close promptly at ${closingTime} today. If you have not yet cast your secret ballot, please submit your vote now.`,
            date: new Date().toISOString().split('T')[0],
            read: false,
            type: 'general',
            audience: 'all',
          };

    if (onDispatchNotification) {
      onDispatchNotification(notification);
    }
    setAlertSuccess(`Automated in-app alert dispatched to members: "${notification.title}"`);
    setTimeout(() => setAlertSuccess(null), 4000);
  };

  // Chart Data preparation
  const chartData = useMemo(() => {
    const filtered =
      chartPositionFilter === 'ALL'
        ? candidates
        : candidates.filter((c) => c.position === chartPositionFilter);

    return filtered.map((c) => ({
      name: `${c.candidateName} (${c.position.slice(0, 4)})`,
      votes: c.votesCount,
      position: c.position,
      color: POSITION_COLORS[c.position] || '#f59e0b',
    }));
  }, [candidates, chartPositionFilter]);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 print:hidden">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
            <Vote className="w-6 h-6 mr-2 text-amber-500" />
            Management Committee Election &amp; Secret Ballot Portal
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Official democratic election portal. Each member can cast exactly ONE vote per position. Ballot secrecy is cryptographically protected.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Poll Status Pill */}
          <span
            className={`inline-flex items-center space-x-1.5 text-xs font-bold px-3 py-1.5 rounded-xl border ${
              pollStatus === 'ACTIVE'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                : pollStatus === 'SCHEDULED'
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
                : 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>
              {pollStatus === 'ACTIVE'
                ? `🟢 Poll Live (${startTime} - ${closingTime})`
                : pollStatus === 'SCHEDULED'
                ? `⏳ Scheduled: ${votingDate} at ${startTime}`
                : `🔴 Poll Closed (${closingTime})`}
            </span>
          </span>

          {/* Export / Print Ballot Paper */}
          <button
            type="button"
            onClick={handleExportBallotPaper}
            className="inline-flex items-center space-x-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold px-3 py-1.5 rounded-xl text-xs shadow transition"
            title="Download Printable Ballot Paper PDF for offline voters"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Ballot PDF</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadElectionResults}
            className="inline-flex items-center space-x-1.5 bg-indigo-500/15 hover:bg-indigo-500 text-indigo-400 hover:text-white font-bold px-3 py-1.5 rounded-xl text-xs border border-indigo-500/30 shadow transition"
            title="Download Official Certified Return of Election Results PDF"
          >
            <FileCheck className="w-3.5 h-3.5" />
            <span>Certified Return PDF</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAdvisoryGuide(true)}
            className="inline-flex items-center space-x-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white font-semibold px-3 py-1.5 rounded-xl text-xs border border-slate-700 shadow transition"
            title="View Advisory Standard Operating Procedures on Verifying & Counting Paper Ballots"
          >
            <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
            <span>Verification SOP</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center space-x-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-3 py-1.5 rounded-xl text-xs shadow transition"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Ballot</span>
          </button>

          {/* Nominate Candidate Button */}
          <button
            type="button"
            onClick={handleOpenNominationModal}
            className="inline-flex items-center space-x-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3 py-1.5 rounded-xl text-xs shadow transition"
            title={`Nominate a member for office (Nominator automatically assigned to: ${currentMember.name})`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Nominate Candidate</span>
          </button>

          {/* Upload Physical Ballot Paper */}
          <button
            type="button"
            onClick={() => setShowUploadModal(true)}
            className="inline-flex items-center space-x-1.5 bg-emerald-500/15 hover:bg-emerald-500 text-emerald-600 hover:text-slate-950 font-bold px-3 py-1.5 rounded-xl text-xs border border-emerald-500/30 shadow transition"
            title="Upload scanned physical ballot paper for an offline voter"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Paper Ballot</span>
          </button>

          {/* Admin Election Configuration */}
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowConfigModal(true)}
              className="inline-flex items-center space-x-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3.5 py-1.5 rounded-xl text-xs shadow transition"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Admin Election Controls</span>
            </button>
          )}
        </div>
      </div>

      {alertSuccess && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs font-bold px-4 py-3 rounded-xl flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{alertSuccess}</span>
        </div>
      )}

      {alertError && (
        <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold px-4 py-3 rounded-xl flex items-center justify-between space-x-2">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span>{alertError}</span>
          </div>
          <button
            type="button"
            onClick={() => setAlertError(null)}
            className="text-rose-400 hover:text-white px-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Sub-Tabs Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 print:hidden">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
          <button
            type="button"
            onClick={() => setActiveSubTab('ballot')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center space-x-1.5 ${
              activeSubTab === 'ballot'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Vote className="w-4 h-4" />
            <span>Official Ballot</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('transparency')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center space-x-1.5 ${
              activeSubTab === 'transparency'
                ? 'bg-emerald-500 text-slate-950 shadow'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Scale className="w-4 h-4" />
            <span>Transparency &amp; Audit</span>
            <span className="bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 text-[10px] px-1.5 py-0.5 rounded-md font-mono tabular-nums">
              {ballotChainLedger.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('agm_polls')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center space-x-1.5 ${
              activeSubTab === 'agm_polls'
                ? 'bg-sky-500 text-slate-950 shadow'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>AGM Voting Polls</span>
            <span className="bg-sky-500/20 text-sky-600 dark:text-sky-300 text-[10px] px-1.5 py-0.5 rounded-md font-mono tabular-nums">
              {agmPollPosts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('chart')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center space-x-1.5 ${
              activeSubTab === 'chart'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Vote Distribution Chart</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('turnout')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center space-x-1.5 ${
              activeSubTab === 'turnout'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Turnout Roster</span>
            <span className="bg-amber-500/20 text-amber-500 text-[10px] px-1.5 py-0.5 rounded-md font-mono tabular-nums">
              {turnoutMemberIds.length}/{members.filter((m) => m.status === 'Active').length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('election_committee')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center space-x-1.5 ${
              activeSubTab === 'election_committee'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Election Committee</span>
          </button>

          {isOfficer && (
            <button
              type="button"
              onClick={() => setActiveSubTab('audit')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center space-x-1.5 ${
                activeSubTab === 'audit'
                  ? 'bg-emerald-500 text-slate-950 shadow'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>Ballot Audit</span>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveSubTab('integrity')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center space-x-1.5 ${
                activeSubTab === 'integrity'
                  ? 'bg-indigo-500 text-white shadow'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Activity className="w-4 h-4" />
              <span>System Integrity Report</span>
            </button>
          )}
        </div>

        {/* In-App Automated Notification Triggers */}
        {isAdmin && (
          <div className="flex items-center space-x-2">
            <span className="text-[11px] text-slate-400 font-semibold hidden md:inline">Automated Member Alerts:</span>
            <button
              type="button"
              onClick={() => handleSendNotification('poll_activated')}
              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500 hover:text-slate-950 text-[11px] font-bold transition"
              title="Broadcast poll opening notification to all members"
            >
              <Bell className="w-3 h-3" />
              <span>Poll Live Alert</span>
            </button>
            <button
              type="button"
              onClick={() => handleSendNotification('approaching_deadline')}
              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-500 hover:bg-amber-500 hover:text-slate-950 text-[11px] font-bold transition"
              title="Broadcast approaching deadline reminder to members"
            >
              <Clock className="w-3 h-3" />
              <span>Deadline Reminder</span>
            </button>
          </div>
        )}
      </div>

      {/* Secret Ballot Privacy Guarantee Banner */}
      <div className="bg-slate-900 text-slate-300 p-4 rounded-2xl border border-amber-500/30 flex items-center justify-between text-xs">
        <div className="flex items-center space-x-3">
          <ShieldCheck className="w-5 h-5 text-emerald-400 flex-shrink-0" />
          <span>
            <strong className="text-white">Strict Secret Ballot Guaranteed:</strong> Each member may cast only one vote per position. The system records that you participated to verify election quorum, but your specific candidate choice is cryptographically decoupled and completely invisible to all administrators and committee members.
          </span>
        </div>
      </div>

      {/* PUBLIC TRANSPARENCY & AUDIT TAB (Visible to ALL members) */}
      {activeSubTab === 'transparency' && (
        <ElectionTransparencyPanel
          summary={transparencySummary}
          ledger={ballotChainLedger}
          positions={positions}
          myReceipts={myBallotReceipts}
          electionDate={votingDate}
          authToken={authToken}
          onRefreshState={fetchVotingState}
        />
      )}

      {/* TAB 1: OFFICIAL BALLOT VIEW */}
      {activeSubTab === 'ballot' && (
        <div className="space-y-8">
          {myBallotReceipts.length > 0 && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <p className="font-extrabold text-emerald-500 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Your Sealed Secret Ballot Receipts</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {myBallotReceipts.map((r) => (
                    <button
                      key={r.receiptCode}
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(r.receiptCode).catch(() => {});
                        setCopiedReceiptCode(r.receiptCode);
                        setTimeout(() => setCopiedReceiptCode(null), 1800);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-500/30 font-mono font-bold text-slate-900 dark:text-emerald-300 text-[11px]"
                    >
                      <span>{r.receiptCode}</span>
                      <span className="font-sans font-normal text-slate-400">({r.position})</span>
                      {copiedReceiptCode === r.receiptCode ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3 text-slate-400" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveSubTab('transparency')}
                className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-xs whitespace-nowrap transition"
              >
                Verify in Transparency Ledger
              </button>
            </div>
          )}

          {candidates.length === 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 text-center border border-slate-200 dark:border-slate-800 space-y-2">
              <Vote className="w-8 h-8 text-amber-500 mx-auto" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                No Nominated Candidates Published Yet
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {isAdmin
                  ? 'Use "Admin Election Controls" above to set the election schedule and register nominated Management Committee candidates.'
                  : 'The System Admin has not opened candidate nominations for this election cycle yet.'}
              </p>
            </div>
          )}
          {positions.map((pos) => {
            const posCandidates = candidates.filter((c) => c.position === pos);
            if (posCandidates.length === 0) return null;
            const totalVotesForPos = posCandidates.reduce((sum, c) => sum + c.votesCount, 0) || 1;
            const hasVotedForThisPosition = Boolean(votedPositions[pos]);

            return (
              <div
                key={pos}
                className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4"
              >
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div className="flex items-center space-x-3">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: POSITION_COLORS[pos] || '#f59e0b' }}
                    />
                    <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                      Office of {pos} (Vote for ONE only)
                    </h3>
                  </div>
                  <div className="flex items-center space-x-2">
                    {hasVotedForThisPosition ? (
                      <span className="inline-flex items-center space-x-1 text-xs font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 px-3 py-1 rounded-full">
                        <Check className="w-3.5 h-3.5" />
                        <span>Ballot Cast for {pos}</span>
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-amber-500 bg-amber-500/10 px-3 py-1 rounded-full">
                        1 Vote Available
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {posCandidates.map((cand) => {
                    const percentage = Math.round((cand.votesCount / totalVotesForPos) * 100);

                    return (
                      <div
                        key={cand.id}
                        className={`rounded-2xl p-5 border space-y-4 flex flex-col justify-between transition ${
                          hasVotedForThisPosition
                            ? 'bg-slate-50/50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-800 opacity-90'
                            : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-amber-500/50'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex justify-between items-start">
                            <div>
                              <span className="text-[10px] font-mono font-bold text-amber-600 dark:text-amber-400">
                                {cand.candidateId}
                              </span>
                              <h4 className="text-base font-black text-slate-900 dark:text-white">
                                {cand.candidateName}
                              </h4>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700">
                                {cand.votesCount} Votes ({percentage}%)
                              </span>
                              {isAdmin &&
                                (confirmDeleteCandidateId === cand.id ? (
                                  <span className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteCandidate(cand.id, cand.candidateName)}
                                      className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-2 py-1 rounded-lg text-[10px] transition"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteCandidateId(null)}
                                      className="bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold px-2 py-1 rounded-lg text-[10px] transition"
                                    >
                                      Cancel
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCandidateId(cand.id)}
                                    title="System Admin: Delete candidate"
                                    className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500 text-rose-500 hover:text-white transition"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                ))}
                            </div>
                          </div>

                          {/* Real-time Progress Bar */}
                          <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${percentage}%`,
                                backgroundColor: POSITION_COLORS[pos] || '#f59e0b',
                              }}
                            />
                          </div>

                          <p className="text-xs text-slate-600 dark:text-slate-300 italic pt-1">
                            &quot;{cand.manifesto}&quot;
                          </p>

                          {(() => {
                            const isConfirmed = cand.status === 'Confirmed' || (cand.seconders?.length || 0) >= 2;
                            const secondersCount = cand.seconders?.length || 0;
                            const hasAlreadySeconded = cand.seconders?.some((s) => s.memberId === currentMember.id);
                            const isOwnCandidacy =
                              cand.candidateId === currentMember.id ||
                              cand.candidateName.toLowerCase() === currentMember.name.toLowerCase();
                            const isNominator =
                              cand.nominatorId === currentMember.id ||
                              cand.nominator.toLowerCase().includes(currentMember.name.toLowerCase());
                            const canSecond =
                              !isConfirmed && !hasAlreadySeconded && !isOwnCandidacy && !isNominator && secondersCount < 2;

                            return (
                              <div className="space-y-2 pt-2 text-[11px] text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                                <div className="flex items-center justify-between gap-1 flex-wrap">
                                  {isConfirmed ? (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Confirmed Candidate (2/2 Seconded)</span>
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 flex items-center gap-1">
                                      <Users className="w-3 h-3" />
                                      <span>Awaiting Seconders ({secondersCount}/2)</span>
                                    </span>
                                  )}

                                  {hasAlreadySeconded && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30 flex items-center gap-1">
                                      <Check className="w-3 h-3" />
                                      <span>You Seconded</span>
                                    </span>
                                  )}
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                                  <div>
                                    <span className="font-bold text-slate-700 dark:text-slate-300 block text-[10px] uppercase">
                                      Nominator:
                                    </span>
                                    <p className="truncate text-slate-900 dark:text-white font-medium">{cand.nominator}</p>
                                  </div>
                                  <div>
                                    <span className="font-bold text-slate-700 dark:text-slate-300 block text-[10px] uppercase">
                                      Seconders ({secondersCount}/2):
                                    </span>
                                    <p className="truncate text-slate-900 dark:text-white font-medium">{cand.seconder || 'None yet'}</p>
                                  </div>
                                </div>

                                {canSecond && (
                                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
                                    <span className="text-[10px] text-slate-500">Endorse candidate to confirm on ballot</span>
                                    <button
                                      type="button"
                                      onClick={() => handleSecondCandidate(cand)}
                                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center space-x-1 shadow transition"
                                    >
                                      <UserCheck className="w-3.5 h-3.5" />
                                      <span>Second Nomination</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>

                        <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex justify-between items-center">
                          <span className="text-[11px] text-slate-400">Position: {cand.position}</span>
                          {pollStatus === 'ACTIVE' || isAdmin ? (
                            cand.status === 'Pending Seconding' && (cand.seconders?.length || 0) < 2 ? (
                              <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/10 px-3 py-1.5 rounded-xl border border-amber-500/25">
                                Awaiting 2 Seconders
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={hasVotedForThisPosition}
                                onClick={() => handleVoteForCandidate(cand)}
                                className={`px-4 py-2 rounded-xl text-xs font-bold shadow transition flex items-center space-x-1.5 ${
                                  hasVotedForThisPosition
                                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                                    : 'bg-amber-500 hover:bg-amber-600 text-slate-950 cursor-pointer'
                                }`}
                              >
                                <Vote className="w-3.5 h-3.5" />
                                <span>{hasVotedForThisPosition ? 'Vote Recorded (1 Limit)' : 'Vote For Candidate'}</span>
                              </button>
                            )
                          ) : (
                            <span className="text-xs font-semibold text-slate-500 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-xl">
                              {pollStatus === 'SCHEDULED' ? `Opens ${startTime}` : 'Poll Closed'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: REAL-TIME VOTE DISTRIBUTION VISUAL CHART */}
      {activeSubTab === 'chart' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-6">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center">
                <BarChart3 className="w-5 h-5 mr-2 text-amber-500" />
                Real-Time Vote Distribution Chart
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live distribution of ballots cast across management committee positions.
              </p>
            </div>

            <div className="flex items-center space-x-2">
              <span className="text-xs font-bold text-slate-500">Filter Position:</span>
              <select
                value={chartPositionFilter}
                onChange={(e) => setChartPositionFilter(e.target.value)}
                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
              >
                <option value="ALL">All Positions</option>
                {positions.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="w-full h-80">
            {chartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                No candidate vote tallies recorded yet. Add candidates to begin tracking live poll results.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 20, right: 30, left: 10, bottom: 40 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis
                    dataKey="name"
                    angle={-25}
                    textAnchor="end"
                    interval={0}
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#f59e0b',
                      borderRadius: '0.75rem',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="votes" radius={[8, 8, 0, 0]}>
                    {chartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Position Legend */}
          <div className="flex flex-wrap items-center justify-center gap-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
            {positions.map((pos) => (
              <div key={pos} className="flex items-center space-x-1.5">
                <span
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: POSITION_COLORS[pos] }}
                />
                <span className="text-slate-600 dark:text-slate-300 font-medium">{pos}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: VOTER TURNOUT & NON-VOTERS ROSTER (Admin Can See Turnout But NOT Who Member Voted For) */}
      {activeSubTab === 'turnout' && (
        <div className="space-y-6">
          {/* Turnout Statistics Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-slate-50 dark:bg-slate-800/50 p-5 rounded-2xl border border-slate-200 dark:border-slate-700">
              <p className="text-xs text-slate-400 font-semibold uppercase">Total Eligible Members</p>
              <p className="text-3xl font-black text-slate-900 dark:text-white mt-2">
                {members.filter((m) => m.status === 'Active').length}
              </p>
              <span className="text-[11px] text-slate-400">Active membership status</span>
            </div>

            <div className="bg-emerald-500/10 border border-emerald-500/30 p-5 rounded-2xl">
              <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold uppercase">Ballots Cast</p>
              <p className="text-3xl font-black text-emerald-600 mt-2">{turnoutMemberIds.length}</p>
              <span className="text-[11px] text-emerald-500 font-medium">Digital &amp; Physical Ballots</span>
            </div>

            <div className="bg-amber-500/10 border border-amber-500/30 p-5 rounded-2xl">
              <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold uppercase">Members Yet to Vote</p>
              <p className="text-3xl font-black text-amber-600 mt-2">{nonVoterMembers.length}</p>
              <span className="text-[11px] text-amber-500 font-medium">Pending quorum mobilization</span>
            </div>

            <div className="bg-slate-900 text-white p-5 rounded-2xl border border-amber-500/30 flex flex-col justify-between">
              <p className="text-xs text-amber-400 font-semibold uppercase">Voter Turnout Rate</p>
              <p className="text-3xl font-black text-amber-300 mt-2">
                {Math.round(
                  (turnoutMemberIds.length / (members.filter((m) => m.status === 'Active').length || 1)) * 100
                )}
                %
              </p>
              <span className="text-[10px] text-slate-400">Quorum requirement: 60%</span>
            </div>
          </div>

          {/* Non-Voters Roster Table (Admin View) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white">
                  Roster of Members Who Have Not Voted Yet
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Admin oversight: mobilization list for upcoming deadline reminder. Member votes remain anonymous.
                </p>
              </div>
              <span className="text-xs font-bold bg-amber-500/10 text-amber-500 px-3 py-1 rounded-full">
                {nonVoterMembers.length} Members Pending
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="p-4">Member ID &amp; Name</th>
                    <th className="p-4">Share Tier</th>
                    <th className="p-4">Phone Number</th>
                    <th className="p-4">Email</th>
                    <th className="p-4">Voting Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {nonVoterMembers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-xs text-slate-400">
                        🎉 100% Turnout Achieved! Every registered member has cast their secret ballot.
                      </td>
                    </tr>
                  ) : (
                    nonVoterMembers.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                        <td className="p-4 font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                          <span className="font-mono text-amber-500">{m.id}</span>
                          <span>{m.name}</span>
                        </td>
                        <td className="p-4">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-600">
                            {m.tier}
                          </span>
                        </td>
                        <td className="p-4 font-mono text-slate-600 dark:text-slate-300">
                          {m.phone && !m.phone.toLowerCase().includes('confidential') ? (
                            <span className="inline-flex items-center gap-1.5">
                              <a href={`tel:${m.phone.replace(/[^+\d]/g, '')}`} className="hover:text-emerald-500 underline decoration-dotted">
                                {m.phone}
                              </a>
                              <a href={`sms:${m.phone.replace(/[^+\d]/g, '')}`} className="text-[10px] font-sans font-bold px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-500 hover:bg-sky-500 hover:text-white transition">
                                SMS
                              </a>
                            </span>
                          ) : (
                            m.phone
                          )}
                        </td>
                        <td className="p-4 text-slate-500">
                          {m.email && !m.email.toLowerCase().includes('confidential') ? (
                            <a href={`mailto:${m.email}`} className="hover:text-amber-500 underline decoration-dotted">
                              {m.email}
                            </a>
                          ) : (
                            m.email
                          )}
                        </td>
                        <td className="p-4">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-500/10 text-amber-600">
                            Pending Ballot
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Physical / Scanned Paper Ballot Scrutiny & Counting Dashboard */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base flex items-center">
                  <FileCheck className="w-5 h-5 mr-2 text-emerald-500" />
                  Physical Ballot Scrutiny, Verification &amp; Counting Register
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Dual-officer protocol: Returning Officer and Scrutineer inspect paper ballot marks and commit valid votes to live tally.
                </p>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setShowAdvisoryGuide(true)}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center space-x-1"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-amber-500" />
                  <span>Counting Rules</span>
                </button>
                {isOfficer && (
                  <button
                    type="button"
                    onClick={() => setShowUploadModal(true)}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-bold shadow flex items-center space-x-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Paper Ballot</span>
                  </button>
                )}
              </div>
            </div>

            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-400">Total Uploaded</span>
                <p className="text-lg font-black text-slate-900 dark:text-white mt-1">{physicalUploads.length}</p>
              </div>
              <div className="p-3 bg-amber-500/10 rounded-xl border border-amber-500/30">
                <span className="text-amber-500 font-semibold">Pending Scrutiny</span>
                <p className="text-lg font-black text-amber-500 mt-1">
                  {physicalUploads.filter((b) => b.status === 'Pending Scrutiny').length}
                </p>
              </div>
              <div className="p-3 bg-emerald-500/10 rounded-xl border border-emerald-500/30">
                <span className="text-emerald-500 font-semibold">Verified &amp; Tallied</span>
                <p className="text-lg font-black text-emerald-500 mt-1">
                  {physicalUploads.filter((b) => b.status === 'Verified & Tallied').length}
                </p>
              </div>
              <div className="p-3 bg-rose-500/10 rounded-xl border border-rose-500/30">
                <span className="text-rose-500 font-semibold">Spoiled / Void</span>
                <p className="text-lg font-black text-rose-500 mt-1">
                  {physicalUploads.filter((b) => b.status === 'Rejected / Void').length}
                </p>
              </div>
            </div>

            {physicalUploads.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">
                No physical paper ballots uploaded yet. Click &quot;Upload Paper Ballot&quot; to archive paper votes.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-500 uppercase tracking-wider">
                      <th className="p-3.5">Ballot Serial &amp; Member</th>
                      <th className="p-3.5">Scanned Attachment</th>
                      <th className="p-3.5">Scrutiny Status</th>
                      <th className="p-3.5">Dual-Key Officers</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {physicalUploads.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                        <td className="p-3.5">
                          <div className="font-bold text-slate-900 dark:text-white flex items-center space-x-1.5">
                            <span className="font-mono text-amber-500">{rec.ballotSerial || rec.id}</span>
                            <span>• {rec.memberName}</span>
                          </div>
                          <span className="text-[11px] text-slate-400 font-mono">Member ID: {rec.memberId}</span>
                        </td>

                        <td className="p-3.5">
                          <div className="flex items-center space-x-1.5 text-slate-700 dark:text-slate-300">
                            <FileText className="w-3.5 h-3.5 text-amber-500" />
                            <span className="font-mono text-[11px] truncate max-w-[150px]">{rec.fileName}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {rec.uploadedAt}
                            {rec.fileSha256 && ` • ${rec.fileSha256.slice(0, 10)}…`}
                          </div>
                        </td>

                        <td className="p-3.5">
                          {rec.status === 'Verified & Tallied' ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                              <CheckCheck className="w-3 h-3" />
                              <span>
                                Verified &amp; Tallied ({rec.officesTalliedCount ?? Object.keys(rec.verifiedVotes || {}).length} offices)
                              </span>
                            </span>
                          ) : rec.status === 'Pending Scrutiny' ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                              <Clock className="w-3 h-3" />
                              <span>Pending Scrutiny</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-500 border border-rose-500/30">
                              <ShieldAlert className="w-3 h-3" />
                              <span>Void: {rec.rejectionReason?.slice(0, 22) || 'Spoiled'}</span>
                            </span>
                          )}
                        </td>

                        <td className="p-3.5">
                          <p className="text-[11px] text-slate-600 dark:text-slate-300">
                            <strong className="text-slate-900 dark:text-white">RO:</strong> {rec.verifiedBy}
                          </p>
                          {rec.scrutineerName && (
                            <p className="text-[10px] text-slate-400">
                              <strong>Scrutineer:</strong> {rec.scrutineerName}
                            </p>
                          )}
                        </td>

                        <td className="p-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {isOfficer && (
                              <button
                                type="button"
                                onClick={() => handleOpenScrutiny(rec)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold shadow transition inline-flex items-center space-x-1 ${
                                  rec.status === 'Pending Scrutiny'
                                    ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                                    : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                <Eye className="w-3 h-3" />
                                <span>{rec.status === 'Pending Scrutiny' ? 'Inspect & Scrutinize' : 'View Scrutiny'}</span>
                              </button>
                            )}
                            {isAdmin && rec.status !== 'Verified & Tallied' && (
                              confirmDeleteUploadId === rec.id ? (
                                <span className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteUploadedBallot(rec)}
                                    className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteUploadId(null)}
                                    className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-[10px] font-bold"
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUploadId(rec.id)}
                                  title="System Admin: Remove uncounted upload"
                                  className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500 text-rose-500 hover:text-white transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: COMMITTEE BALLOT AUDIT INTERFACE (Manual Paper Ballot Entry + Registry Verification) */}
      {activeSubTab === 'audit' && isOfficer && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-6 space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base flex items-center">
                  <ClipboardCheck className="w-5 h-5 mr-2 text-emerald-500" />
                  Committee Physical Ballot Audit &amp; Registry Cross-Reference
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Manually enter serialized paper ballot results. Clicking &quot;Verify&quot; checks the SACCO Member Registry to prevent duplicate voting while stripping voter identity from final candidate tallies.
                </p>
              </div>
              <span className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[11px] font-bold">
                Zero Voter-to-Vote Link Stored
              </span>
            </div>

            <form onSubmit={handleVerifyPaperBallotAudit} className="space-y-5 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Ballot ID / Serial Number *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. SN-GRCH-2026-109"
                    value={auditBallotId}
                    onChange={(e) => setAuditBallotId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="md:col-span-2">
                  <MemberAutocompleteInput
                    label="Select Member (Registry Cross-Reference) *"
                    members={members}
                    valueName={auditMemberName}
                    valueId={auditMemberId}
                    onSelectMember={(m) => {
                      setAuditMemberName(m.name);
                      setAuditMemberId(m.id);
                    }}
                    placeholder="Type member name to search..."
                    required
                    filterStatus="Active"
                    helperText="Selecting a member automatically populates Member ID and cross-references eligibility."
                  />
                  {auditMemberId.trim() && (() => {
                    const matched = members.find(
                      (m) => m.id.toUpperCase() === auditMemberId.trim().toUpperCase()
                    );
                    if (!matched) {
                      return (
                        <p className="text-[11px] text-rose-400 font-semibold mt-1">
                          Member ID not found in active registry
                        </p>
                      );
                    }
                    const alreadyVoted = turnoutMemberIds.includes(matched.id);
                    return (
                      <p
                        className={`text-[11px] font-semibold mt-1 ${
                          matched.status !== 'Active' || alreadyVoted
                            ? 'text-rose-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        {matched.name} ({matched.id}) • {matched.status} •{' '}
                        {alreadyVoted ? '⚠️ Already recorded in turnout' : '✓ Eligible to vote'}
                      </p>
                    );
                  })()}
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Independent Scrutineer (Dual-Key) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Name of co-signing observer"
                    value={auditScrutineerName}
                    onChange={(e) => setAuditScrutineerName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Physical Stamp Timestamp (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder={`${votingDate}T11:30:00`}
                    value={auditCastAt}
                    onChange={(e) => setAuditCastAt(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Candidate Votes Selection Matrix */}
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <span className="font-bold uppercase tracking-wider text-amber-500 text-xs">
                    Candidate Votes per Management Office
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Select one marked candidate for each office voted on the paper ballot
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {positions.map((pos) => {
                    const posCands = candidates.filter((c) => c.position === pos);
                    if (posCands.length === 0) return null;
                    return (
                      <div
                        key={pos}
                        className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-extrabold text-slate-900 dark:text-white">{pos}</span>
                          {auditVotes[pos] && (
                            <button
                              type="button"
                              onClick={() =>
                                setAuditVotes((prev) => {
                                  const next = { ...prev };
                                  delete next[pos];
                                  return next;
                                })
                              }
                              className="text-[11px] text-slate-400 hover:text-rose-400"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          {posCands.map((cand) => {
                            const selected = auditVotes[pos] === cand.id;
                            return (
                              <label
                                key={cand.id}
                                className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer transition ${
                                  selected
                                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-400 font-bold'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                <div className="flex items-center space-x-2">
                                  <input
                                    type="radio"
                                    name={`audit-pos-${pos}`}
                                    checked={selected}
                                    onChange={() =>
                                      setAuditVotes((prev) => ({ ...prev, [pos]: cand.id }))
                                    }
                                    className="w-3.5 h-3.5 text-emerald-500"
                                  />
                                  <span>{cand.candidateName}</span>
                                </div>
                                <span className="font-mono text-[10px] text-slate-400">
                                  {cand.candidateId}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center space-x-2 text-[11px] text-slate-400">
                  <Lock className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                  <span>
                    Member ID is cross-referenced strictly for duplicate prevention; final tallies store only anonymous vote increments.
                  </span>
                </div>
                <button
                  type="submit"
                  disabled={isVerifyingAudit}
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-60 text-slate-950 font-extrabold text-xs shadow flex items-center justify-center space-x-2 transition whitespace-nowrap"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{isVerifyingAudit ? 'Verifying Registry...' : 'Verify & Commit Anonymously'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Anonymized Verified Audit Receipts Ledger */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-slate-900 dark:text-white text-sm flex items-center">
                  <FileSearch className="w-4 h-4 mr-2 text-amber-500" />
                  Anonymized Ballot Audit Verification Receipts
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Confirms each verified physical ballot serial without exposing voter identities or individual choices.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-amber-400 font-mono text-xs font-bold">
                {verifiedAuditReceipts.length} Verified
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-semibold">
                    <th className="p-3.5">Ballot ID</th>
                    <th className="p-3.5">Sealed Receipt</th>
                    <th className="p-3.5">Verified At</th>
                    <th className="p-3.5">Offices Tallied</th>
                    <th className="p-3.5">Dual-Key Officers</th>
                    <th className="p-3.5">Secret Ballot Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {verifiedAuditReceipts.map((r) => (
                    <tr key={r.ballotId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="p-3.5 font-mono font-bold text-amber-500">{r.ballotId}</td>
                      <td className="p-3.5 font-mono text-emerald-400">{r.receiptCode || 'LOCAL'}</td>
                      <td className="p-3.5 font-mono text-slate-400">{r.verifiedAt.replace('T', ' ').slice(0, 19)}</td>
                      <td className="p-3.5 font-bold text-slate-900 dark:text-white">{r.talliedPositionsCount} Offices</td>
                      <td className="p-3.5 text-slate-500 dark:text-slate-300">
                        <p>{r.verifiedBy}</p>
                        {r.scrutineerName && (
                          <p className="text-[10px] text-slate-400">Scrutineer: {r.scrutineerName}</p>
                        )}
                      </td>
                      <td className="p-3.5">
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold text-[11px]">
                          Anonymized &amp; Verified
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ELECTION COMMITTEE & PHYSICAL BALLOT VALIDATION PANEL */}
      {activeSubTab === 'election_committee' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-100 dark:border-slate-800 pb-4 gap-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center">
                  <ShieldCheck className="w-5 h-5 mr-2 text-amber-500" />
                  Election Committee &amp; Physical Ballot Validation Panel
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Designated Election Committee members and officers view, validate, and check voted members against uploaded physical ballots. Validated ballots cannot be validated twice.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1.5 rounded-xl bg-amber-500/10 text-amber-500 font-bold text-xs">
                  {physicalUploads.length} Uploaded Ballots
                </span>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleOpenAppointCommitteeModal}
                    className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow transition"
                    title="System Admin has sole authority to appoint and amend the Electoral Committee"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Appoint Electoral Committee</span>
                  </button>
                )}
              </div>
            </div>

            {/* Appointed Election Committee Roster (Admin-Appointed) */}
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-500 flex items-center space-x-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Officially Appointed Electoral Committee</span>
                  <span className="text-[10px] lowercase font-normal text-slate-400">(appointed by System Admin)</span>
                </h4>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleOpenAppointCommitteeModal}
                    className="text-amber-500 hover:text-amber-400 text-xs font-bold underline"
                  >
                    Edit Appointments
                  </button>
                )}
              </div>

              {electoralCommittee.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  {electoralCommittee.map((officer) => {
                    let roleTitle: string = officer.role;
                    let exOfficioNote = 'Appointed Officer';
                    let badgeColor = 'bg-amber-500/20 text-amber-500 border-amber-500/30';

                    if (officer.role === 'Returning Officer') {
                      roleTitle = 'Returning Officer';
                      exOfficioNote = 'Sitting Chairperson (Ex-Officio)';
                      badgeColor = 'bg-amber-500/20 text-amber-500 border-amber-500/40';
                    } else if (officer.role === 'Secretary') {
                      roleTitle = 'Committee Secretary';
                      exOfficioNote = 'Sitting Secretary (Ex-Officio)';
                      badgeColor = 'bg-blue-500/20 text-blue-500 border-blue-500/40';
                    } else if (officer.role === 'Scrutineer') {
                      roleTitle = 'Independent Scrutineer';
                      exOfficioNote = 'Sitting Treasurer (Ex-Officio)';
                      badgeColor = 'bg-emerald-500/20 text-emerald-500 border-emerald-500/40';
                    } else if (officer.role === 'Member') {
                      roleTitle = 'Electoral Committee Member';
                      exOfficioNote = 'Sitting Coordinator/Publicity Officer (Ex-Officio)';
                      badgeColor = 'bg-purple-500/20 text-purple-500 border-purple-500/40';
                    }

                    return (
                      <div
                        key={officer.memberId}
                        className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1.5 relative transition-all hover:border-amber-500/40 shadow-sm"
                      >
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border inline-block ${badgeColor}`}>
                          {roleTitle}
                        </span>
                        <p className="font-bold text-slate-900 dark:text-white mt-1 text-sm">{officer.name}</p>
                        <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                          {exOfficioNote}
                        </p>
                        <p className="text-[11px] text-slate-400 font-mono">
                          {officer.memberId} • {officer.phone || '+256 700 000000'}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          Appointed by: {officer.appointedBy || 'SACCO Constitution'} ({officer.appointedAt || todayStr})
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 flex flex-col sm:flex-row justify-between sm:items-center gap-3">
                  <div>
                    <p className="font-bold">No Electoral Committee Members Appointed Yet</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      The System Admin is required to appoint the Returning Officer, Secretary, and Scrutineers.
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={handleOpenAppointCommitteeModal}
                      className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs"
                    >
                      Appoint Now
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Physical Ballot Papers Scrutiny & Validation List */}
            <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="flex justify-between items-center">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-500">
                  Uploaded Physical Ballots for Committee Validation ({physicalUploads.length})
                </h4>
                {isOfficer && (
                  <button
                    type="button"
                    onClick={() => setShowUploadModal(true)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-xs flex items-center space-x-1"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload New Ballot</span>
                  </button>
                )}
              </div>

              {physicalUploads.length === 0 ? (
                <div className="text-center py-10 border border-dashed border-slate-700 rounded-2xl space-y-2">
                  <ClipboardCheck className="w-8 h-8 text-slate-500 mx-auto" />
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300">No physical ballot papers uploaded yet.</p>
                  <p className="text-[11px] text-slate-400">Click &quot;Upload New Ballot&quot; above to submit scanned paper ballots for scrutiny.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {physicalUploads.map((ballot) => {
                    const ballotKey = (ballot.ballotSerial || ballot.id).toUpperCase();
                    const isAlreadyValidated =
                      ballot.status === 'Verified & Tallied' || validatedUploadedBallotIds.has(ballotKey);

                    return (
                      <div
                        key={ballot.id}
                        className="p-4 flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-slate-50/50 dark:bg-slate-800/30 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center space-x-2">
                            <span className="font-mono font-bold text-amber-500">{ballot.ballotSerial || ballot.id}</span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 ${
                                isAlreadyValidated
                                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                  : ballot.status === 'Pending Scrutiny'
                                  ? 'bg-amber-500/15 text-amber-500'
                                  : 'bg-rose-500/15 text-rose-500'
                              }`}
                            >
                              {isAlreadyValidated && <Lock className="w-2.5 h-2.5" />}
                              {isAlreadyValidated ? 'Verified & Tallied (Locked)' : ballot.status}
                            </span>
                          </div>
                          <p className="font-bold text-slate-900 dark:text-white">
                            Voter: {ballot.memberName} ({ballot.memberId})
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono">
                            File: {ballot.fileName} • Uploaded {ballot.uploadedAt} by {ballot.verifiedBy}
                            {ballot.fileSha256 && ` • SHA-256: ${ballot.fileSha256.slice(0, 12)}…`}
                          </p>
                          {isAlreadyValidated && (
                            <p className="text-[10px] text-emerald-400 font-semibold">
                              ✓ Validated with {ballot.scrutineerName || ballot.verifiedBy}. Single-validation lock active.
                            </p>
                          )}
                        </div>
                        <div className="flex items-center space-x-2">
                          {isOfficer && (
                            <button
                              type="button"
                              onClick={() => handleOpenScrutiny(ballot)}
                              className={`px-3.5 py-2 rounded-xl font-bold text-xs flex items-center space-x-1 shadow transition ${
                                isAlreadyValidated
                                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
                                  : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                              }`}
                            >
                              {isAlreadyValidated ? (
                                <>
                                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                                  <span>View Validated Ballot</span>
                                </>
                              ) : (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>View &amp; Validate Ballot</span>
                                </>
                              )}
                            </button>
                          )}
                          {isAdmin && ballot.status !== 'Verified & Tallied' && (
                            confirmDeleteUploadId === ballot.id ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteUploadedBallot(ballot)}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[10px] font-bold"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUploadId(null)}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-[10px] font-bold"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUploadId(ballot.id)}
                                title="System Admin: Delete uncounted uploaded ballot"
                                className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500 text-rose-500 hover:text-white transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: ADMIN-ONLY SYSTEM INTEGRITY REPORT (Daily Server-Side Audit Service) */}
      {activeSubTab === 'integrity' && isAdmin && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-6 space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base flex items-center">
                  <Activity className="w-5 h-5 mr-2 text-indigo-400" />
                  System Admin: Daily Voting Integrity &amp; Anomaly Report
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Automated server-side audit runs every 24 hours to detect duplicate IDs, repeated voter hashes, votes outside polling hours, and tally mismatches.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingIntegrity}
                onClick={handleRunManualIntegrityAudit}
                className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-60 text-white font-bold text-xs shadow flex items-center space-x-2 transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingIntegrity ? 'animate-spin' : ''}`} />
                <span>{loadingIntegrity ? 'Running Audit...' : 'Run Integrity Audit Now'}</span>
              </button>
            </div>

            {integrityReport ? (
              <div className="space-y-6">
                {/* Summary KPI Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div
                    className={`p-4 rounded-xl border ${
                      integrityReport.integrityStatus === 'PASS'
                        ? 'bg-emerald-500/10 border-emerald-500/30'
                        : integrityReport.integrityStatus === 'WARNING'
                        ? 'bg-amber-500/10 border-amber-500/30'
                        : 'bg-rose-500/10 border-rose-500/30'
                    }`}
                  >
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Overall Integrity Status
                    </span>
                    <p
                      className={`text-2xl font-black mt-1 ${
                        integrityReport.integrityStatus === 'PASS'
                          ? 'text-emerald-400'
                          : integrityReport.integrityStatus === 'WARNING'
                          ? 'text-amber-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {integrityReport.integrityStatus}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1 font-mono">
                      {integrityReport.reportId}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Ballot Records Scanned
                    </span>
                    <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                      {integrityReport.totalRecordsScanned}
                    </p>
                    <p className="text-[11px] text-emerald-400 font-semibold mt-1">
                      {integrityReport.validRecordsCount} verified clean
                    </p>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Duplicate IDs Flagged
                    </span>
                    <p
                      className={`text-2xl font-black mt-1 ${
                        integrityReport.duplicateBallotIdsCount > 0 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {integrityReport.duplicateBallotIdsCount}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1">Ballot &amp; voter uniqueness</p>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Out-of-Window Votes
                    </span>
                    <p
                      className={`text-2xl font-black mt-1 ${
                        integrityReport.outOfWindowVotesCount > 0 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {integrityReport.outOfWindowVotesCount}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1 font-mono">
                      Window: {integrityReport.votingStartTime}–{integrityReport.votingClosingTime}
                    </p>
                  </div>
                </div>

                {/* Metadata & Schedule Banner */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs flex flex-col sm:flex-row justify-between gap-2">
                  <div className="space-y-1">
                    <div>
                      <strong className="text-slate-900 dark:text-white">Audit Verdict:</strong>{' '}
                      <span className="text-slate-600 dark:text-slate-300">{integrityReport.summary}</span>
                    </div>
                    {integrityReport.latestChainHash && (
                      <p className="text-[11px] font-mono text-emerald-500">
                        <Fingerprint className="w-3 h-3 inline mr-1" />
                        Hash Chain: {integrityReport.chainValid === false ? 'BROKEN' : 'VERIFIED'} • Head: {integrityReport.latestChainHash.slice(0, 12)}…{integrityReport.latestChainHash.slice(-6)}
                      </p>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono whitespace-nowrap">
                    Last Run: {integrityReport.runAt.replace('T', ' ').slice(0, 19)} UTC • Trigger: {integrityReport.triggerType}
                  </div>
                </div>

                {/* Anomaly Findings Table */}
                {integrityReport.anomalies.length === 0 ? (
                  <div className="p-6 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-1">
                    <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto" />
                    <p className="text-sm font-bold text-emerald-400">
                      Zero Voting Integrity Anomalies Detected
                    </p>
                    <p className="text-xs text-slate-400">
                      All digital ballots and physical audit receipts fall within official polling hours ({integrityReport.electionDate} {integrityReport.votingStartTime}–{integrityReport.votingClosingTime}) with no duplicate IDs.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-rose-500/30 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-rose-500/10 text-rose-300 uppercase font-semibold">
                          <th className="p-3">Severity</th>
                          <th className="p-3">Anomaly Type</th>
                          <th className="p-3">Ballot ID</th>
                          <th className="p-3">Timestamp</th>
                          <th className="p-3">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {integrityReport.anomalies.map((a) => (
                          <tr key={a.id}>
                            <td className="p-3 font-bold text-rose-400">{a.severity}</td>
                            <td className="p-3 font-mono text-slate-300">{a.type}</td>
                            <td className="p-3 font-mono text-amber-400">{a.ballotId}</td>
                            <td className="p-3 font-mono text-slate-400">{a.timestamp}</td>
                            <td className="p-3 text-slate-300">{a.description}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Recent Audit Schedule History */}
                {integrityHistory.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Daily Audit Service Execution Log
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {integrityHistory.slice(0, 6).map((hist) => (
                        <div
                          key={hist.reportId}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 text-xs flex justify-between items-center"
                        >
                          <div>
                            <p className="font-mono font-bold text-slate-900 dark:text-white">{hist.reportId}</p>
                            <p className="text-[11px] text-slate-400">
                              {hist.runAt.replace('T', ' ').slice(0, 16)} ({hist.triggerType === 'Manual_Admin_Scan' ? 'Manual' : 'Daily 24h'})
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                              hist.integrityStatus === 'PASS'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-rose-500/15 text-rose-400'
                            }`}
                          >
                            {hist.integrityStatus} ({hist.anomaliesCount})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-6 text-center">
                {loadingIntegrity
                  ? 'Loading System Integrity Report from SACCO audit service...'
                  : 'System Integrity Report is available during active online server sessions.'}
              </p>
            )}
          </div>
        </div>
      )}

      {/* VIEW: AGM VOTING POLLS & REAL-TIME TALLYING */}
      {activeSubTab === 'agm_polls' && (
        <div className="space-y-6">
          {/* Header & Controls */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Vote className="w-5 h-5 text-sky-500" />
                  <span>Annual General Meeting (AGM) Voting Polls &amp; Live Tally</span>
                </h3>
                <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                  <Activity className="w-3 h-3" />
                  <span>LIVE 5s SYNC</span>
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create AGM resolutions, track constitutional member quorum, cast verified member votes, and inspect live tally charts synchronized with the SACCO Notice Board.
              </p>
            </div>

            {(isCommittee || isAdmin) && onCreateNoticePost && (
              <button
                type="button"
                onClick={() => setShowCreateAgmPoll((prev) => !prev)}
                className="inline-flex items-center space-x-1.5 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-slate-950 text-xs font-extrabold shadow-md transition"
              >
                <Vote className="w-4 h-4" />
                <span>{showCreateAgmPoll ? 'Close AGM Poll Builder' : '+ Create AGM Voting Poll'}</span>
              </button>
            )}
          </div>

          {/* Summary KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-500">
                Active AGM Polls
              </span>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                {
                  agmPollPosts.filter((p) => {
                    const closed =
                      p.poll?.isClosed || (p.poll?.closesAt && todayStr > p.poll.closesAt);
                    return !closed;
                  }).length
                }
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Open for live member voting
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-500">
                Closed AGM Motions
              </span>
              <p className="text-2xl font-black text-amber-500 mt-1 tabular-nums">
                {
                  agmPollPosts.filter((p) =>
                    Boolean(p.poll?.isClosed || (p.poll?.closesAt && todayStr > p.poll.closesAt))
                  ).length
                }
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Concluded &amp; ratified records
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-500">
                Eligible SACCO Voters
              </span>
              <p className="text-2xl font-black text-emerald-500 mt-1 tabular-nums">
                {effectiveEligibleVoters}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Active registered members (quorum basis)
              </p>
            </div>
          </div>

          {/* Inline AGM Poll Builder (Committee / Admin) */}
          {(isCommittee || isAdmin) && showCreateAgmPoll && onCreateNoticePost && (
            <form
              onSubmit={handlePublishAgmPollFromTab}
              className="bg-gradient-to-br from-sky-50/70 via-white to-amber-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-sky-950/30 rounded-2xl p-6 border border-sky-500/40 shadow-md space-y-4 text-xs sm:text-sm"
            >
              <h4 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Vote className="w-5 h-5 text-sky-500" />
                <span>Create Official AGM Resolution Poll</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    AGM Session Title
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={agmSessionTitle}
                    onChange={(e) => setAgmSessionTitle(e.target.value)}
                    placeholder="2026 Annual General Meeting"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Agenda Item Ref (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={agmAgendaItem}
                    onChange={(e) => setAgmAgendaItem(e.target.value)}
                    placeholder="e.g. Agenda Item 5.1 — Retainer & Dividend"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Quorum Target (%)
                    </label>
                    <FormattedNumberInput
                      min={10}
                      max={100}
                      value={agmQuorumTargetPct}
                      onValueChange={(num) =>
                        setAgmQuorumTargetPct(Math.max(10, Math.min(100, num || 50)))
                      }
                      className="w-full px-2.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Closes On
                    </label>
                    <input
                      type="date"
                      value={agmClosesAt}
                      onChange={(e) => setAgmClosesAt(e.target.value)}
                      className="w-full px-2.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  AGM Motion / Voting Question *
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={agmQuestion}
                  onChange={(e) => setAgmQuestion(e.target.value)}
                  placeholder="e.g. Shall the Assembly ratify the FY2026 Dividend Allocation of 14% to Active Share Capital?"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Motion Background &amp; Financial Context (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={800}
                  value={agmDescription}
                  onChange={(e) => setAgmDescription(e.target.value)}
                  placeholder="Summarize the committee briefing or constitutional reference for voting members..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Voting Choices (2–6 options)
                  </label>
                  {agmOptions.length < 6 && (
                    <button
                      type="button"
                      onClick={() => setAgmOptions((prev) => [...prev, ''])}
                      className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline"
                    >
                      + Add Option
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {agmOptions.map((opt, idx) => (
                    <div key={`agm-opt-${idx}`} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={100}
                        value={opt}
                        onChange={(e) => {
                          const val = e.target.value;
                          setAgmOptions((prev) => prev.map((item, i) => (i === idx ? val : item)));
                        }}
                        placeholder={`Choice ${idx + 1}`}
                        className="flex-1 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                      />
                      {agmOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setAgmOptions((prev) => prev.filter((_, i) => i !== idx))}
                          className="px-2 py-2 rounded-xl text-slate-400 hover:text-rose-500 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center space-x-2 font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={agmPinToTop}
                      onChange={(e) => setAgmPinToTop(e.target.checked)}
                      className="rounded accent-amber-500"
                    />
                    <span>Pin to Notice Board top</span>
                  </label>
                  <label className="inline-flex items-center space-x-2 font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={agmAllowChange}
                      onChange={(e) => setAgmAllowChange(e.target.checked)}
                      className="rounded accent-sky-500"
                    />
                    <span>Allow members to change vote while open</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={agmSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-slate-950 text-xs font-extrabold shadow transition"
                >
                  {agmSubmitting ? 'Publishing...' : 'Publish AGM Poll'}
                </button>
              </div>
            </form>
          )}

          {/* Live AGM Polls List with Real-Time Tally & BarChart */}
          {agmPollPosts.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800 space-y-2">
              <Vote className="w-10 h-10 text-slate-400 mx-auto" />
              <h4 className="text-base font-bold text-slate-900 dark:text-white">
                No AGM Voting Polls Yet
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Committee officers can launch an AGM voting poll here or directly from the Notice Board to collect real-time member votes and quorum tallies.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {agmPollPosts.map((post) => {
                const poll = post.poll!;
                const isClosed = Boolean(
                  poll.isClosed || (poll.closesAt && todayStr > poll.closesAt)
                );
                const totalVotes = poll.options.reduce(
                  (sum, opt) => sum + (opt.voterIds?.length || 0),
                  0
                );
                const uniqueVoters = new Set(poll.options.flatMap((o) => o.voterIds || [])).size;
                const turnoutPct = Math.min(
                  100,
                  Math.round((uniqueVoters / effectiveEligibleVoters) * 100)
                );
                const quorumTarget = poll.quorumTargetPct ?? 50;
                const quorumMet = turnoutPct >= quorumTarget;
                const myChoiceId = poll.options.find((o) =>
                  (o.voterIds || []).includes(currentMember.id)
                )?.id;
                const chartData = poll.options.map((opt) => ({
                  name: opt.label.length > 22 ? `${opt.label.slice(0, 20)}…` : opt.label,
                  votes: opt.voterIds?.length || 0,
                  pct: totalVotes > 0 ? Math.round(((opt.voterIds?.length || 0) / totalVotes) * 100) : 0,
                }));
                const barColors = ['#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#64748b'];

                return (
                  <div
                    key={post.id}
                    className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5"
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                          <span className="px-2.5 py-0.5 rounded-md bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/30 uppercase">
                            {poll.agmSessionTitle || 'Annual General Meeting'}
                          </span>
                          {poll.agendaItem && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {poll.agendaItem}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-md border ${
                              isClosed
                                ? 'bg-rose-500/15 text-rose-500 border-rose-500/30'
                                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                            }`}
                          >
                            {isClosed ? 'Voting Closed' : 'Live Voting Open'}
                          </span>
                        </div>
                        <h4 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                          {poll.question}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{post.content}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                        <span
                          className={`px-3 py-1 rounded-xl text-xs font-extrabold border tabular-nums ${
                            quorumMet
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/35'
                              : 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/35'
                          }`}
                        >
                          Quorum: {uniqueVoters}/{effectiveEligibleVoters} ({turnoutPct}% vs {quorumTarget}%)
                        </span>

                        {(isCommittee || isAdmin) && onToggleNoticePollClosed && (
                          <button
                            type="button"
                            disabled={togglingAgmPostId === post.id}
                            onClick={async () => {
                              setTogglingAgmPostId(post.id);
                              try {
                                await onToggleNoticePollClosed(post.id, !poll.isClosed);
                              } finally {
                                setTogglingAgmPostId(null);
                              }
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                              poll.isClosed
                                ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/35 hover:bg-rose-500 hover:text-white'
                            }`}
                          >
                            {togglingAgmPostId === post.id
                              ? 'Updating...'
                              : poll.isClosed
                                ? 'Reopen Voting'
                                : 'Close Voting'}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Quorum Bar */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>Quorum Participation Progress</span>
                        <span>
                          {quorumMet ? 'Quorum Reached' : `Needs ${quorumTarget}% (${Math.ceil((quorumTarget / 100) * effectiveEligibleVoters)} members)`}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-500 ${
                            quorumMet ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                          style={{ width: `${turnoutPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                      {/* Interactive Options */}
                      <div className="lg:col-span-7 space-y-2.5">
                        {poll.options.map((opt) => {
                          const count = opt.voterIds?.length || 0;
                          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                          const isSelected = myChoiceId === opt.id;
                          const disabled =
                            !onVoteNoticePoll ||
                            isClosed ||
                            votingAgmPostId === post.id ||
                            (Boolean(myChoiceId) && poll.allowChangeVote === false);

                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={disabled}
                              onClick={async () => {
                                if (!onVoteNoticePoll) return;
                                setVotingAgmPostId(post.id);
                                try {
                                  await onVoteNoticePoll(post.id, opt.id);
                                } finally {
                                  setVotingAgmPostId(null);
                                }
                              }}
                              className={`relative w-full text-left overflow-hidden rounded-xl border px-3.5 py-3 transition ${
                                isSelected
                                  ? 'border-sky-500 ring-1 ring-sky-500/40 bg-slate-50 dark:bg-slate-800/80'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-sky-500/60'
                              } ${disabled && !isSelected ? 'opacity-80 cursor-default' : ''}`}
                            >
                              <div
                                className={`absolute inset-y-0 left-0 transition-all duration-500 ${
                                  isSelected ? 'bg-sky-500/20' : 'bg-slate-300/40 dark:bg-slate-700/50'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                              <div className="relative flex items-center justify-between gap-2 text-xs">
                                <span className="flex items-center space-x-2 font-bold text-slate-900 dark:text-white">
                                  <CheckCircle2
                                    className={`w-4 h-4 flex-shrink-0 ${
                                      isSelected ? 'text-sky-500' : 'text-slate-400'
                                    }`}
                                  />
                                  <span>{opt.label}</span>
                                </span>
                                <span className="font-mono font-extrabold text-slate-700 dark:text-slate-200 tabular-nums">
                                  {count} {count === 1 ? 'vote' : 'votes'} ({pct}%)
                                </span>
                              </div>
                            </button>
                          );
                        })}
                        <p className="text-[11px] text-slate-400">
                          Total Tallied Ballots: <strong className="text-slate-700 dark:text-slate-200">{totalVotes}</strong> ·{' '}
                          {myChoiceId
                            ? poll.allowChangeVote === false
                              ? 'Your vote is locked.'
                              : 'You have voted (click another choice to update).'
                            : isClosed
                              ? 'Voting closed.'
                              : 'Click a choice above to record your AGM vote.'}
                        </p>
                      </div>

                      {/* Real-Time Bar Chart */}
                      <div className="lg:col-span-5 h-52 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 4 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                            <XAxis type="number" allowDecimals={false} fontSize={10} stroke="#94a3b8" />
                            <YAxis dataKey="name" type="category" width={105} fontSize={10} stroke="#94a3b8" />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: '#0f172a',
                                borderColor: '#334155',
                                borderRadius: '0.75rem',
                                fontSize: '11px',
                              }}
                              formatter={(val: unknown) => [`${Number(val || 0)} votes`, 'Tally']}
                            />
                            <Bar dataKey="votes" radius={[0, 6, 6, 0]}>
                              {chartData.map((_, i) => (
                                <Cell key={`agm-bar-${i}`} fill={barColors[i % barColors.length]} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: ADMIN ELECTION CONFIG & CANDIDATE NOMINATIONS (Admin Only) */}
      {showConfigModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto space-y-6">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center">
                  <ShieldCheck className="w-5 h-5 mr-2 text-amber-500" />
                  System Admin: Election Settings &amp; Candidate Nominations
                </h3>
                <p className="text-xs text-slate-500">Amend polling dates, starting/closing times, and register nominated candidates.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="text-slate-400 hover:text-white text-base"
              >
                ✕
              </button>
            </div>

            {/* Section 1: Election Hours & Date */}
            <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-500">Official Election Date &amp; Hours</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Election Date *
                  </label>
                  <input
                    type="date"
                    value={votingDate}
                    onChange={(e) => handleSaveElectionSchedule({ votingDate: e.target.value })}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Starting Time *
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => handleSaveElectionSchedule({ startTime: e.target.value })}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Closing Time *
                  </label>
                  <input
                    type="time"
                    value={closingTime}
                    onChange={(e) => handleSaveElectionSchedule({ closingTime: e.target.value })}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Input Nominated Candidate */}
            <form onSubmit={handleAddCandidate} className="space-y-4 text-xs sm:text-sm">
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-200 dark:border-slate-700 pb-1">
                Register Nominated Candidate
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Position *</label>
                  <select
                    value={newPos}
                    onChange={(e) => setNewPos(e.target.value as Candidate['position'])}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs"
                  >
                    {positions.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <MemberAutocompleteInput
                    label="Search & Select Nominee Candidate *"
                    members={members}
                    valueName={newCandName}
                    valueId={newCandId}
                    onSelectMember={(m) => {
                      setNewCandName(m.name);
                      setNewCandId(m.id);
                    }}
                    placeholder="Type SACCO member name to nominate..."
                    required
                    filterStatus="Active"
                    helperText="Selecting a member automatically populates their Candidate Member ID."
                  />
                </div>

                <div>
                  <MemberAutocompleteInput
                    label="Verified Nominator *"
                    members={members}
                    valueName={newNominator}
                    onSelectMember={(m) => {
                      setNewNominator(`${m.name} (${m.role})`);
                    }}
                    placeholder="Search nominator..."
                    required
                    filterStatus="Active"
                    showIdInput={false}
                  />
                </div>

                <div>
                  <MemberAutocompleteInput
                    label="Verified Seconder *"
                    members={members}
                    valueName={newSeconder}
                    onSelectMember={(m) => {
                      setNewSeconder(`${m.name} (${m.role})`);
                    }}
                    placeholder="Search seconder..."
                    required
                    filterStatus="Active"
                    showIdInput={false}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Candidate Manifesto</label>
                  <textarea
                    rows={3}
                    placeholder="Candidate's vision and pledge for the SACCO..."
                    value={newManifesto}
                    onChange={(e) => setNewManifesto(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowConfigModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow"
                >
                  Register Nominated Candidate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: UPLOAD PHYSICAL BALLOT PAPER */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center">
                <Upload className="w-4 h-4 mr-2 text-amber-500" />
                Upload Scanned Physical Ballot
              </h3>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="text-slate-400 hover:text-white text-base"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleUploadPhysicalBallot} className="space-y-4 text-xs sm:text-sm">
              <div>
                <MemberAutocompleteInput
                  label="Select Voting Member *"
                  members={members}
                  valueName={uploadMemberName}
                  valueId={uploadMemberId}
                  onSelectMember={(m) => {
                    setUploadMemberName(m.name);
                    setUploadMemberId(m.id);
                  }}
                  placeholder="Type member name to search..."
                  required
                  filterStatus="Active"
                  helperText="Server validates member eligibility and blocks duplicate digital or manual votes."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Ballot Serial # (Optional)
                  </label>
                  <input
                    type="text"
                    value={uploadBallotSerial}
                    onChange={(e) => setUploadBallotSerial(e.target.value)}
                    placeholder="Auto-generated if blank"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Physical Stamp Time (Optional)
                  </label>
                  <input
                    type="text"
                    value={uploadPhysicalStampAt}
                    onChange={(e) => setUploadPhysicalStampAt(e.target.value)}
                    placeholder={`${votingDate} 10:30`}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Upload Scanned Ballot File (.PDF or Image, max 4 MB) *
                </label>
                <input
                  type="file"
                  required
                  accept=".pdf,image/*"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:bg-amber-500/15 file:text-amber-600 file:font-semibold"
                />
                {uploadFile && (
                  <p className="text-[11px] text-emerald-500 font-mono mt-1">
                    Selected: {uploadFile.name} ({Math.round(uploadFile.size / 1024)} KB)
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Intake Condition Note (Optional)
                </label>
                <input
                  type="text"
                  value={uploadIntakeNote}
                  onChange={(e) => setUploadIntakeNote(e.target.value)}
                  placeholder="e.g. Unsealed in presence of observer, thumbprint clear"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-[11px] text-amber-600 dark:text-amber-300 leading-relaxed flex items-start gap-2">
                <Fingerprint className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>
                  Every uploaded scan receives a cryptographic <strong>SHA-256 fingerprint</strong> to block re-uploads of the exact same ballot image even if renamed. Dual-officer scrutiny is required before any vote is tallied.
                </span>
              </div>

              <div className="flex justify-end space-x-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadSubmitting}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 shadow"
                >
                  {uploadSubmitting ? 'Uploading & Hashing…' : 'Upload & Queue for Scrutiny'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: BALLOT INSPECTOR & DUAL-SCRUTINY VERIFICATION MODAL (SIDE-BY-SIDE PREVIEW) */}
      {inspectingBallot && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-5xl w-full p-6 sm:p-7 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[94vh] overflow-y-auto space-y-5">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center">
                  <FileCheck className="w-5 h-5 mr-2 text-emerald-500" />
                  Dual-Officer Physical Ballot Inspector &amp; Scrutiny
                </h3>
                <p className="text-xs text-slate-500">
                  Ballot Serial: <strong className="font-mono text-amber-500">{inspectingBallot.ballotSerial || inspectingBallot.id}</strong> • Member: {inspectingBallot.memberName} ({inspectingBallot.memberId})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingBallot(null)}
                className="text-slate-400 hover:text-white text-base"
              >
                ✕
              </button>
            </div>

            {(() => {
              const inspectingBallotKey = (inspectingBallot.ballotSerial || inspectingBallot.id).toUpperCase();
              const isBallotAlreadyLocked =
                inspectingBallot.status !== 'Pending Scrutiny' ||
                validatedUploadedBallotIds.has(inspectingBallotKey);
              const isImageScan =
                inspectingBallot.fileDataUrl?.startsWith('data:image/') ||
                inspectingBallot.fileMimeType?.startsWith('image/');
              const isPdfScan =
                inspectingBallot.fileDataUrl?.startsWith('data:application/pdf') ||
                inspectingBallot.fileMimeType === 'application/pdf';
              const sameOfficerWarning =
                !isAdmin &&
                scrutineerInput.trim().length > 0 &&
                scrutineerInput.trim().toLowerCase() === (inspectingBallot.verifiedBy || currentMember.name).toLowerCase();

              return (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* LEFT COLUMN: Actual Scanned Ballot Preview & SHA-256 Fingerprint */}
                  <div className="space-y-3">
                    <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-slate-900 dark:text-white truncate">
                          {inspectingBallot.fileName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                            inspectingBallot.status === 'Verified & Tallied'
                              ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                              : inspectingBallot.status === 'Pending Scrutiny'
                              ? 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                              : 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
                          }`}
                        >
                          {isBallotAlreadyLocked ? `${inspectingBallot.status} (Locked)` : 'Pending Scrutiny'}
                        </span>
                      </div>
                      {inspectingBallot.fileSha256 && (
                        <p className="font-mono text-[10px] text-amber-500 break-all">
                          <Fingerprint className="w-3 h-3 inline mr-1" />
                          SHA-256: {inspectingBallot.fileSha256}
                        </p>
                      )}
                      {inspectingBallot.physicalStampAt && (
                        <p className="text-[11px] text-slate-400">
                          <strong>Physical Stamp:</strong> {inspectingBallot.physicalStampAt}
                        </p>
                      )}
                      {inspectingBallot.intakeNote && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-300">
                          <strong>Intake Note:</strong> {inspectingBallot.intakeNote}
                        </p>
                      )}
                      {inspectingBallot.receiptCode && (
                        <p className="font-mono text-[10px] text-emerald-400">
                          <strong>Sealed Receipt:</strong> {inspectingBallot.receiptCode}
                        </p>
                      )}
                    </div>

                    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 min-h-[320px] max-h-[520px] overflow-auto flex items-center justify-center p-2">
                      {inspectingBallot.fileDataUrl && isImageScan ? (
                        <img
                          src={inspectingBallot.fileDataUrl}
                          alt={`Scanned ballot ${inspectingBallot.ballotSerial || inspectingBallot.id}`}
                          className="max-w-full h-auto rounded-lg object-contain"
                        />
                      ) : inspectingBallot.fileDataUrl && isPdfScan ? (
                        <iframe
                          src={inspectingBallot.fileDataUrl}
                          title={`PDF ballot ${inspectingBallot.ballotSerial || inspectingBallot.id}`}
                          className="w-full h-[460px] rounded-lg border-0 bg-white"
                        />
                      ) : (
                        <div className="text-center p-6 space-y-2 text-xs text-slate-400">
                          <FileText className="w-8 h-8 mx-auto text-slate-500" />
                          <p className="font-bold text-slate-300">No inline preview available</p>
                          <p>
                            Ensure the Returning Officer and Scrutineer inspect the original signed physical ballot ({inspectingBallot.fileName}).
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* RIGHT COLUMN: Dual-Officer Scrutiny Form */}
                  <div className="space-y-4">
                    {isBallotAlreadyLocked && (
                      <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-300 flex items-start space-x-2.5">
                        <Lock className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="font-extrabold text-amber-400">Strict Single-Validation Lock Active</p>
                          <p className="text-[11px] text-amber-200/90 leading-relaxed">
                            This ballot was finalized by <strong>{inspectingBallot.verifiedBy}</strong> &amp; <strong>{inspectingBallot.scrutineerName || 'Scrutineer'}</strong> on <strong>{inspectingBallot.inspectedAt || inspectingBallot.uploadedAt}</strong>. Individual candidate selections were stripped after tallying to preserve secret-ballot privacy.
                          </p>
                        </div>
                      </div>
                    )}

                    <form onSubmit={handleCommitScrutiny} className="space-y-4 text-xs sm:text-sm">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Returning Officer
                          </label>
                          <input
                            type="text"
                            readOnly
                            value={inspectingBallot.verifiedBy || currentMember.name}
                            className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-not-allowed"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Independent Scrutineer *
                          </label>
                          <input
                            type="text"
                            required
                            disabled={isBallotAlreadyLocked}
                            value={scrutineerInput}
                            onChange={(e) => setScrutineerInput(e.target.value)}
                            placeholder="Distinct observer name"
                            className={`w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs disabled:cursor-not-allowed disabled:opacity-60 ${
                              sameOfficerWarning
                                ? 'border-rose-500 text-rose-400'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          />
                          {sameOfficerWarning && (
                            <p className="text-[10px] text-rose-400 font-bold mt-1">
                              Must be a different person from the Returning Officer.
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/5 space-y-2.5">
                        <label className={`flex items-center space-x-2.5 ${isBallotAlreadyLocked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
                          <input
                            type="checkbox"
                            disabled={isBallotAlreadyLocked}
                            checked={isVoidToggle}
                            onChange={(e) => setIsVoidToggle(e.target.checked)}
                            className="w-4 h-4 rounded text-rose-600 focus:ring-rose-500"
                          />
                          <span className="font-bold text-rose-600 dark:text-rose-400 text-xs">
                            Mark This Ballot Paper as SPOILED / VOID
                          </span>
                        </label>

                        {isVoidToggle && (
                          <select
                            disabled={isBallotAlreadyLocked}
                            value={voidReason}
                            onChange={(e) => setVoidReason(e.target.value)}
                            className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 rounded-xl text-xs text-rose-600 disabled:cursor-not-allowed"
                          >
                            <option value="Over-voted: multiple selections in single office">Over-voted: Multiple candidates marked for a single office</option>
                            <option value="Indecipherable voter mark: unable to ascertain intent">Indecipherable mark: Intent cannot be determined</option>
                            <option value="Unregistered voter or non-active member">Unregistered or non-active membership status</option>
                            <option value="Signature or thumbprint mismatch on receipt slip">Signature / thumbprint mismatch on receipt slip</option>
                            <option value="Defaced or mutilated ballot paper">Defaced, torn, or non-authentic ballot paper</option>
                          </select>
                        )}
                      </div>

                      {!isVoidToggle && !isBallotAlreadyLocked && (
                        <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                          {positions.map((pos) => {
                            const posCands = candidates.filter((c) => c.position === pos);
                            if (posCands.length === 0) return null;
                            return (
                              <div key={pos} className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                                <div className="flex justify-between items-center">
                                  <span className="font-bold text-slate-900 dark:text-white text-xs">{pos}</span>
                                  {scrutinyVotes[pos] && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setScrutinyVotes((prev) => {
                                          const next = { ...prev };
                                          delete next[pos];
                                          return next;
                                        })
                                      }
                                      className="text-[10px] text-slate-400 hover:text-rose-400"
                                    >
                                      Clear
                                    </button>
                                  )}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  {posCands.map((cand) => {
                                    const isSelected = scrutinyVotes[pos] === cand.id;
                                    return (
                                      <label
                                        key={cand.id}
                                        className={`flex items-center space-x-2 p-2 rounded-lg border text-xs cursor-pointer transition ${
                                          isSelected
                                            ? 'bg-amber-500/15 border-amber-500 text-amber-600 dark:text-amber-300 font-bold'
                                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                                        }`}
                                      >
                                        <input
                                          type="radio"
                                          name={`office-${pos}`}
                                          checked={isSelected}
                                          onChange={() => setScrutinyVotes((prev) => ({ ...prev, [pos]: cand.id }))}
                                          className="w-3.5 h-3.5 text-amber-500"
                                        />
                                        <span className="truncate">{cand.candidateName}</span>
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {!isBallotAlreadyLocked && (
                        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 cursor-pointer text-[11px] text-emerald-700 dark:text-emerald-200">
                          <input
                            type="checkbox"
                            checked={fairnessAttested}
                            onChange={(e) => setFairnessAttested(e.target.checked)}
                            className="w-4 h-4 rounded mt-0.5 text-emerald-500"
                          />
                          <span>
                            <strong>Fairness Attestation:</strong> We confirm both officers jointly inspected the scanned ballot, verified voter eligibility, have no conflict of interest, and agree candidate choices will be stripped and sealed into the public hash chain.
                          </span>
                        </label>
                      )}

                      <div className="flex justify-end space-x-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => setInspectingBallot(null)}
                          className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Close
                        </button>
                        {isBallotAlreadyLocked ? (
                          <button
                            type="button"
                            disabled
                            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-800 text-slate-400 border border-slate-700 cursor-not-allowed flex items-center space-x-1.5"
                          >
                            <Lock className="w-4 h-4" />
                            <span>Locked (Finalized)</span>
                          </button>
                        ) : (
                          <button
                            type="submit"
                            disabled={!fairnessAttested || sameOfficerWarning}
                            className={`px-5 py-2 rounded-xl text-xs font-bold shadow flex items-center space-x-1.5 disabled:opacity-50 ${
                              isVoidToggle
                                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                : 'bg-emerald-500 hover:bg-emerald-600 text-slate-950'
                            }`}
                          >
                            <CheckCheck className="w-4 h-4" />
                            <span>{isVoidToggle ? 'Seal as Spoiled / Void' : 'Seal & Commit Anonymously'}</span>
                          </button>
                        )}
                      </div>
                    </form>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* MODAL 4: VERIFICATION & COUNTING STANDARD OPERATING PROCEDURES (SOP) ADVISORY MODAL */}
      {showAdvisoryGuide && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-3xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto space-y-6">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center">
                  <HelpCircle className="w-5 h-5 mr-2 text-amber-500" />
                  Best Practice Guide: Verifying &amp; Counting Uploaded Ballots
                </h3>
                <p className="text-xs text-slate-500">
                  Cooperative Governance &amp; Secret Ballot Standards for Golden Ray Capital Hub SACCO
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAdvisoryGuide(false)}
                className="text-slate-400 hover:text-white text-base"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl space-y-2">
                <h4 className="font-bold text-amber-500 text-sm flex items-center">
                  <ShieldCheck className="w-4 h-4 mr-1.5" />
                  1. Dual-Key Examination &amp; Independent Scrutiny
                </h4>
                <p className="text-xs text-slate-700 dark:text-slate-300">
                  Under the Ugandan Tier 4 Microfinance &amp; Cooperatives Act, physical ballots must never be tallied by a single individual. The <strong>Returning Officer</strong> and an <strong>Independent Scrutineer (or Observer)</strong> must jointly inspect the high-resolution scanned paper ballot, authenticate the serial counterfoil, and jointly sign off before committing votes to the live tally.
                </p>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
                <h4 className="font-bold text-slate-900 dark:text-white text-sm flex items-center">
                  <Lock className="w-4 h-4 mr-1.5 text-blue-500" />
                  2. Serialized Counterfoil Secrecy Protocol
                </h4>
                <p className="text-xs">
                  Physical ballots are issued with a detachable counterfoil bearing the voter&apos;s Member ID and signature. When uploaded:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <li>The voter&apos;s registration status and signature are validated against SACCO KYC records.</li>
                  <li>The voter is registered in the <em>Turnout Roster</em> to confirm election quorum.</li>
                  <li>The ballot marks themselves are tallied anonymously without linking voter identity to individual candidate votes.</li>
                </ul>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
                <h4 className="font-bold text-slate-900 dark:text-white text-sm flex items-center">
                  <AlertTriangle className="w-4 h-4 mr-1.5 text-rose-500" />
                  3. Clear Rejection &amp; Spoiled Ballot Standards
                </h4>
                <p className="text-xs">
                  A ballot paper must be classified as <strong>Void / Spoiled</strong> if:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <li><strong>Over-voting:</strong> A voter placed marks against more than one candidate for a single position.</li>
                  <li><strong>Uncertain Intent:</strong> Stray pencil marks or scratches that make it impossible to determine the voter&apos;s choice.</li>
                  <li><strong>Defaced / Unofficial:</strong> The ballot paper lacks the official SACCO stamp or serial number.</li>
                </ul>
              </div>

              <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl space-y-2">
                <h4 className="font-bold text-emerald-500 text-sm flex items-center">
                  <CheckCheck className="w-4 h-4 mr-1.5" />
                  4. Automated Quorum &amp; Anti-Double-Voting Cross-Check
                </h4>
                <p className="text-xs text-slate-700 dark:text-slate-300">
                  The system enforces strict anti-double-voting logic: the moment a physical ballot is uploaded for a member, their digital voting privileges are automatically locked. Total SACCO Active Voters = Digital Ballots + Physical Verified + Spoiled Ballots + Non-Voters.
                </p>
              </div>
            </div>

            <div className="flex justify-between items-center pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={handleDownloadElectionResults}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-500 hover:bg-indigo-600 text-white shadow flex items-center space-x-1.5"
              >
                <FileCheck className="w-3.5 h-3.5" />
                <span>Export Certified Election Return PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAdvisoryGuide(false)}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow"
              >
                Understood &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* NOMINATION MODAL */}
      {showNominationModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-6">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center">
                  <Users className="w-5 h-5 mr-2 text-amber-500" />
                  Nominate Candidate for Management Committee
                </h3>
                <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />
                  <span>Nominator: <strong className="text-slate-800 dark:text-slate-200">{currentAccountNominator}</strong></span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNominationModal(false)}
                className="text-slate-400 hover:text-white text-base"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleMemberNominate} className="space-y-4 text-xs sm:text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Position *
                </label>
                <select
                  value={nomineePosition}
                  onChange={(e) => setNomineePosition(e.target.value as Candidate['position'])}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
                >
                  {positions.map((pos) => (
                    <option key={pos} value={pos}>{pos}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-4">
                <MemberAutocompleteInput
                  label="Nominee Candidate (Select SACCO Member) *"
                  members={members}
                  valueName={nomineeName}
                  valueId={nomineeId}
                  onSelectMember={(m) => {
                    setNomineeName(m.name);
                    setNomineeId(m.id);
                  }}
                  placeholder="Type member name to search..."
                  required
                  filterStatus="Active"
                  helperText="Selecting a member automatically populates their Candidate Member ID."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                    <span>Nominator (Automatically Assigned) *</span>
                    <span className="text-[10px] font-semibold text-amber-500 animate-pulse">Auto-assigned</span>
                  </label>
                  <div className="animate-badge-fade-in flex items-center justify-between px-3.5 py-2.5 bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/40 rounded-xl text-xs font-bold text-slate-900 dark:text-amber-200 shadow-sm transition-all duration-300">
                    <div className="flex items-center space-x-2 min-w-0">
                      <div className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-500 flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-3.5 h-3.5" />
                      </div>
                      <span className="truncate">{currentAccountNominator}</span>
                    </div>
                    <span className="ml-2 text-[10px] font-extrabold uppercase tracking-wider bg-amber-500 text-slate-950 px-2.5 py-0.5 rounded-full shadow-sm shrink-0 inline-flex items-center gap-1.5 animate-badge-fade-in">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-950 animate-ping inline-block" />
                      <span>Current Account</span>
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                    Automatically assigned to your logged-in account ({currentMember.name} • {currentMember.id}).
                  </p>
                </div>
                <div className="p-3 bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/25 rounded-xl space-y-1.5 flex flex-col justify-center">
                  <span className="text-xs font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    <span>Member Seconding (Utmost 2 Required)</span>
                  </span>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    Once submitted, all active members will be notified and prompted to second. Once seconded by 2 members, candidacy is confirmed on the ballot!
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Candidate Manifesto / Platform
                </label>
                <textarea
                  rows={3}
                  value={nomineeManifesto}
                  onChange={(e) => setNomineeManifesto(e.target.value)}
                  placeholder="Brief statement of purpose and commitment to SACCO..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowNominationModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow"
                >
                  Submit Nomination
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 6: APPOINT ELECTORAL COMMITTEE (Admin Only) */}
      {showAppointCommitteeModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-6 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center">
                  <ShieldCheck className="w-5 h-5 mr-2 text-amber-500" />
                  Appoint Electoral Committee
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  System Admin has the sole right to appoint, ratify, and amend the SACCO Electoral Committee roster.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAppointCommitteeModal(false)}
                className="text-slate-400 hover:text-white text-base"
              >
                ✕
              </button>
            </div>

            {/* Appoint New Member Section */}
            <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 space-y-4">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-500">
                Select SACCO Member &amp; Assign Electoral Office
              </h4>

              <MemberAutocompleteInput
                label="Search SACCO Member to Appoint *"
                members={members}
                valueName={selectedAppointeeMemberName}
                valueId={selectedAppointeeMemberId}
                onSelectMember={(m) => {
                  setSelectedAppointeeMemberName(m.name);
                  setSelectedAppointeeMemberId(m.id);
                }}
                placeholder="Type member name to search..."
                required
                filterStatus="Active"
                helperText="System automatically inputs Member ID."
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Electoral Committee Role *
                  </label>
                  <select
                    value={selectedAppointeeRole}
                    onChange={(e) => setSelectedAppointeeRole(e.target.value as ElectoralCommitteeMember['role'])}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
                  >
                    <option value="Returning Officer">Returning Officer (Head of Committee)</option>
                    <option value="Secretary">Committee Secretary</option>
                    <option value="Scrutineer">Independent Scrutineer</option>
                    <option value="Member">Electoral Committee Member</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={handleAddAppointeeDraft}
                    className="w-full px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow flex items-center justify-center space-x-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Add to Draft Roster</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Current Appointees Draft */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Current Committee Roster ({committeeDraft.length} Appointees)
                </h4>
                <button
                  type="button"
                  onClick={handleAutoAssignConstitutionalOfficers}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-500 border border-amber-500/30 text-[11px] font-bold flex items-center gap-1.5 transition self-start sm:self-auto"
                  title="Assign Sitting Chairperson -> Returning Officer, Secretary -> Committee Secretary, Treasurer -> Independent Scrutineer, Coordinator/Publicity Officer -> Electoral Committee Member"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Auto-Assign Sitting Officers</span>
                </button>
              </div>

              {committeeDraft.length === 0 ? (
                <p className="text-xs text-slate-400 italic">No members added to the committee draft yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {committeeDraft.map((c) => (
                    <div
                      key={c.memberId}
                      className="p-3 bg-white dark:bg-slate-900 flex justify-between items-center text-xs"
                    >
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-slate-900 dark:text-white">{c.name}</span>
                          <span className="font-mono text-[10px] text-slate-400">({c.memberId})</span>
                        </div>
                        <span className="inline-block mt-0.5 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-500">
                          {c.role}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAppointeeDraft(c.memberId)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/15 transition"
                        title="Remove appointee"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowAppointCommitteeModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingCommittee || committeeDraft.length === 0}
                onClick={handleSaveElectoralCommitteeAppointments}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 shadow flex items-center space-x-1.5"
              >
                <Check className="w-4 h-4" />
                <span>{savingCommittee ? 'Saving...' : 'Ratify & Appoint Committee'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
