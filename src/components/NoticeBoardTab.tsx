import React, { useMemo, useState } from 'react';
import { FormattedNumberInput } from './FormattedNumberInput';
import {
  AttachmentFile,
  Member,
  NoticeBoardCategory,
  NoticeBoardPoll,
  NoticeBoardPost,
  NoticeBoardPriority,
} from '../types';
import {
  Megaphone,
  Pin,
  Plus,
  Search,
  Vote,
  Calendar,
  FileText,
  Sparkles,
  CheckCircle2,
  Edit2,
  Trash2,
  X,
  Paperclip,
  Eye,
  Download,
  AlertCircle,
  Quote,
  Award,
  HeartHandshake,
  TrendingUp,
  MessageSquare,
  Send,
  ChevronDown,
  ChevronUp,
  BarChart3,
  PinOff,
} from 'lucide-react';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { readFileAsAttachment, triggerDataUrlDownload } from '../utils/pdfExport';
import { MemberAutocompleteInput } from './MemberAutocompleteInput';

interface NoticeBoardTabProps {
  posts: NoticeBoardPost[];
  members: Member[];
  currentMember: Member;
  isCommittee: boolean;
  eligibleVotersCount?: number;
  onCreatePost: (payload: Omit<NoticeBoardPost, 'id' | 'authorId' | 'authorName' | 'authorRole' | 'postedAt'>) => Promise<boolean>;
  onUpdatePost: (
    id: string,
    payload: Partial<Omit<NoticeBoardPost, 'attachment' | 'poll'>> & {
      attachment?: AttachmentFile | null;
      poll?: NoticeBoardPoll | null;
    }
  ) => Promise<boolean>;
  onDeletePost?: (id: string) => Promise<boolean>;
  onAcknowledgePost: (id: string) => Promise<void>;
  onTogglePin: (postId: string, pinned: boolean) => Promise<boolean>;
  onVotePoll: (postId: string, optionId: string) => Promise<boolean>;
  onTogglePollClosed?: (postId: string, isClosed: boolean) => Promise<boolean>;
  onAddReply: (postId: string, content: string) => Promise<boolean>;
  onDeleteReply?: (postId: string, replyId: string) => Promise<boolean>;
  onNavigateToVoting?: (subTab?: 'ballot' | 'agm_polls') => void;
}

const NOTICE_CATEGORIES: NoticeBoardCategory[] = [
  'Announcement',
  'Candidate Manifesto',
  'AGM & Meeting Notice',
  'Policy & Circular',
  'Dividend & Finance',
  'Welfare & Community',
];

const CATEGORY_META: Record<
  NoticeBoardCategory,
  { badgeClass: string; icon: React.ComponentType<{ className?: string }>; shortLabel: string }
> = {
  Announcement: {
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
    icon: Megaphone,
    shortLabel: 'Announcements',
  },
  'Candidate Manifesto': {
    badgeClass: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/35',
    icon: Vote,
    shortLabel: 'Candidate Manifestos',
  },
  'AGM & Meeting Notice': {
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35',
    icon: Calendar,
    shortLabel: 'AGM & Meetings',
  },
  'Policy & Circular': {
    badgeClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/35',
    icon: FileText,
    shortLabel: 'Policies & Circulars',
  },
  'Dividend & Finance': {
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
    icon: TrendingUp,
    shortLabel: 'Dividends & Finance',
  },
  'Welfare & Community': {
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
    icon: HeartHandshake,
    shortLabel: 'Welfare & Community',
  },
};

const ELECTION_POSITIONS = [
  'Chairperson',
  'Vice Chairperson',
  'Secretary',
  'Treasurer',
  'Coordinator',
];

export const NoticeBoardTab: React.FC<NoticeBoardTabProps> = ({
  posts,
  members,
  currentMember,
  isCommittee,
  eligibleVotersCount,
  onCreatePost,
  onUpdatePost,
  onDeletePost,
  onAcknowledgePost,
  onTogglePin,
  onVotePoll,
  onTogglePollClosed,
  onAddReply,
  onDeleteReply,
  onNavigateToVoting,
}) => {
  const isSystemAdmin =
    currentMember.role === 'System Admin' || currentMember.id === 'SYSADMIN';
  const canManageAllNotices =
    isCommittee ||
    isSystemAdmin ||
    Boolean(currentMember.effectiveRights?.manageMeetingsAndComms);

  const effectiveEligibleVoters = useMemo(() => {
    if (typeof eligibleVotersCount === 'number' && eligibleVotersCount > 0) {
      return eligibleVotersCount;
    }
    const activeNonAdmin = members.filter(
      (m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin' && m.status === 'Active'
    ).length;
    return activeNonAdmin > 0 ? activeNonAdmin : 1;
  }, [eligibleVotersCount, members]);

  const [selectedCategory, setSelectedCategory] = useState<'ALL' | NoticeBoardCategory>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | NoticeBoardPriority>('ALL');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [pollsOnly, setPollsOnly] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Create / Edit Modal State
  const [showPostModal, setShowPostModal] = useState(false);
  const [editingPost, setEditingPost] = useState<NoticeBoardPost | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<NoticeBoardCategory>(
    canManageAllNotices ? 'Announcement' : 'Candidate Manifesto'
  );
  const [priority, setPriority] = useState<NoticeBoardPriority>('Important');
  const [content, setContent] = useState('');
  const [pinned, setPinned] = useState(false);
  const [expiresAt, setExpiresAt] = useState('');
  const [candidateName, setCandidateName] = useState('');
  const [candidateMemberId, setCandidateMemberId] = useState('');
  const [candidatePosition, setCandidatePosition] = useState('Chairperson');
  const [campaignSlogan, setCampaignSlogan] = useState('');
  const [pledgesText, setPledgesText] = useState('');
  const [attachment, setAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [includePoll, setIncludePoll] = useState(false);
  const [modalPollQuestion, setModalPollQuestion] = useState('');
  const [modalPollOptions, setModalPollOptions] = useState<Array<{ id?: string; label: string }>>([
    { label: '' },
    { label: '' },
  ]);
  const [modalPollAllowChange, setModalPollAllowChange] = useState(true);
  const [modalPollClosesAt, setModalPollClosesAt] = useState('');
  const [modalPollIsAgm, setModalPollIsAgm] = useState(false);
  const [modalPollAgmSession, setModalPollAgmSession] = useState('2026 Annual General Meeting');
  const [modalPollAgendaItem, setModalPollAgendaItem] = useState('');
  const [modalPollQuorumTargetPct, setModalPollQuorumTargetPct] = useState<number>(50);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Inline Committee Quick Poll / AGM Voting Poll Widget State
  const [showQuickPollWidget, setShowQuickPollWidget] = useState(false);
  const [qpIsAgmPoll, setQpIsAgmPoll] = useState(false);
  const [qpAgmSessionTitle, setQpAgmSessionTitle] = useState('2026 Annual General Meeting');
  const [qpAgendaItem, setQpAgendaItem] = useState('');
  const [qpQuorumTargetPct, setQpQuorumTargetPct] = useState<number>(50);
  const [qpQuestion, setQpQuestion] = useState('');
  const [qpNote, setQpNote] = useState('');
  const [qpOptions, setQpOptions] = useState<string[]>(['Approve Proposal', 'Needs Revision']);
  const [qpPinToTop, setQpPinToTop] = useState(true);
  const [qpAllowChange, setQpAllowChange] = useState(true);
  const [qpClosesAt, setQpClosesAt] = useState('');
  const [qpPriority, setQpPriority] = useState<NoticeBoardPriority>('Important');
  const [qpError, setQpError] = useState<string | null>(null);
  const [qpSubmitting, setQpSubmitting] = useState(false);
  const [togglingClosePostId, setTogglingClosePostId] = useState<string | null>(null);

  // Confirm delete + Pin/Vote loading + Attachment preview + Thread replies state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingPinId, setTogglingPinId] = useState<string | null>(null);
  const [votingPollPostId, setVotingPollPostId] = useState<string | null>(null);
  const [pollErrors, setPollErrors] = useState<Record<string, string | null>>({});
  const [previewPost, setPreviewPost] = useState<NoticeBoardPost | null>(null);
  const [expandedThreads, setExpandedThreads] = useState<Record<string, boolean>>({});
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [submittingReplyPostId, setSubmittingReplyPostId] = useState<string | null>(null);
  const [replyErrors, setReplyErrors] = useState<Record<string, string | null>>({});
  const [confirmDeleteReplyKey, setConfirmDeleteReplyKey] = useState<string | null>(null);
  const [deletingReplyKey, setDeletingReplyKey] = useState<string | null>(null);

  const categoryCounts = useMemo(() => {
    const counts: Record<NoticeBoardCategory, number> = {
      Announcement: 0,
      'Candidate Manifesto': 0,
      'AGM & Meeting Notice': 0,
      'Policy & Circular': 0,
      'Dividend & Finance': 0,
      'Welfare & Community': 0,
    };
    for (const p of posts) {
      if (counts[p.category] !== undefined) {
        counts[p.category] += 1;
      }
    }
    return counts;
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return posts.filter((p) => {
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) return false;
      if (priorityFilter !== 'ALL' && p.priority !== priorityFilter) return false;
      if (pinnedOnly && !p.pinned) return false;
      if (pollsOnly && !p.poll) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.content.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q) ||
        (p.poll?.question || '').toLowerCase().includes(q) ||
        (p.candidateName || '').toLowerCase().includes(q) ||
        (p.candidatePosition || '').toLowerCase().includes(q) ||
        (p.campaignSlogan || '').toLowerCase().includes(q)
      );
    });
  }, [posts, selectedCategory, priorityFilter, pinnedOnly, pollsOnly, searchTerm]);

  const pinnedFilteredPosts = useMemo(() => filteredPosts.filter((p) => Boolean(p.pinned)), [filteredPosts]);
  const unpinnedFilteredPosts = useMemo(() => filteredPosts.filter((p) => !p.pinned), [filteredPosts]);

  const pinnedCount = useMemo(() => posts.filter((p) => p.pinned).length, [posts]);
  const manifestosCount = categoryCounts['Candidate Manifesto'];
  const pollsCount = useMemo(() => posts.filter((p) => Boolean(p.poll)).length, [posts]);

  const resetModalForm = (defaultCat?: NoticeBoardCategory) => {
    setEditingPost(null);
    setTitle('');
    setCategory(defaultCat || (canManageAllNotices ? 'Announcement' : 'Candidate Manifesto'));
    setPriority('Important');
    setContent('');
    setPinned(false);
    setExpiresAt('');
    setCandidateName(canManageAllNotices ? '' : currentMember.name);
    setCandidateMemberId(canManageAllNotices ? '' : currentMember.id);
    setCandidatePosition('Chairperson');
    setCampaignSlogan('');
    setPledgesText('');
    setAttachment(undefined);
    setIncludePoll(false);
    setModalPollQuestion('');
    setModalPollOptions([{ label: '' }, { label: '' }]);
    setModalPollAllowChange(true);
    setModalPollClosesAt('');
    setModalPollIsAgm(defaultCat === 'AGM & Meeting Notice');
    setModalPollAgmSession('2026 Annual General Meeting');
    setModalPollAgendaItem('');
    setModalPollQuorumTargetPct(50);
    setFormError(null);
  };

  const openQuickPoll = (asAgm: boolean) => {
    setQpError(null);
    if (showQuickPollWidget && qpIsAgmPoll === asAgm) {
      setShowQuickPollWidget(false);
      return;
    }
    setQpIsAgmPoll(asAgm);
    if (asAgm) {
      setQpAgmSessionTitle('2026 Annual General Meeting');
      setQpOptions(['Approve Motion', 'Reject Motion', 'Abstain']);
      setQpPriority('Urgent');
      setQpPinToTop(true);
    } else {
      setQpOptions(['Approve Proposal', 'Needs Revision']);
      setQpPriority('Important');
    }
    setShowQuickPollWidget(true);
  };

  const openCreateModal = (presetCat?: NoticeBoardCategory) => {
    resetModalForm(presetCat);
    setShowPostModal(true);
  };

  const openEditModal = (post: NoticeBoardPost) => {
    setEditingPost(post);
    setTitle(post.title);
    setCategory(post.category);
    setPriority(post.priority);
    setContent(post.content);
    setPinned(Boolean(post.pinned));
    setExpiresAt(post.expiresAt || '');
    setCandidateName(post.candidateName || '');
    setCandidateMemberId(post.candidateMemberId || '');
    setCandidatePosition(post.candidatePosition || 'Chairperson');
    setCampaignSlogan(post.campaignSlogan || '');
    setPledgesText((post.keyPledges || []).join('\n'));
    setAttachment(post.attachment);
    if (post.poll) {
      setIncludePoll(true);
      setModalPollQuestion(post.poll.question);
      setModalPollOptions(post.poll.options.map((o) => ({ id: o.id, label: o.label })));
      setModalPollAllowChange(post.poll.allowChangeVote !== false);
      setModalPollClosesAt(post.poll.closesAt || '');
      setModalPollIsAgm(Boolean(post.poll.isAgmPoll));
      setModalPollAgmSession(post.poll.agmSessionTitle || '2026 Annual General Meeting');
      setModalPollAgendaItem(post.poll.agendaItem || '');
      setModalPollQuorumTargetPct(post.poll.quorumTargetPct ?? 50);
    } else {
      setIncludePoll(false);
      setModalPollQuestion('');
      setModalPollOptions([{ label: '' }, { label: '' }]);
      setModalPollAllowChange(true);
      setModalPollClosesAt('');
      setModalPollIsAgm(false);
      setModalPollAgmSession('2026 Annual General Meeting');
      setModalPollAgendaItem('');
      setModalPollQuorumTargetPct(50);
    }
    setFormError(null);
    setShowPostModal(true);
  };

  const handleAttachmentSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^(image\/(png|jpeg|jpg|webp|gif)|application\/pdf)$/i.test(file.type)) {
      setFormError('Only PDF, PNG, JPG, WEBP, or GIF attachments are supported on the Notice Board.');
      return;
    }
    if (file.size > 3.5 * 1024 * 1024) {
      setFormError('Attachment exceeds the 3.5 MB maximum file size.');
      return;
    }
    try {
      const att = await readFileAsAttachment(file, `${category} Attachment`);
      setAttachment(att);
    } catch {
      setFormError('Could not read the selected file.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim() || !content.trim()) {
      setFormError('Please provide both a headline title and notice content.');
      return;
    }
    if (!canManageAllNotices && category !== 'Candidate Manifesto') {
      setFormError('Members can post Candidate Manifestos; official circulars require Committee access.');
      return;
    }

    const parsedPledges = pledgesText
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/^[-*•]\s*/, ''))
      .filter(Boolean)
      .slice(0, 10);

    let builtPoll: NoticeBoardPoll | undefined;
    if (canManageAllNotices && includePoll) {
      const q = modalPollQuestion.trim();
      const validOpts = modalPollOptions
        .map((opt) => ({ id: opt.id, label: opt.label.trim() }))
        .filter((opt) => opt.label.length > 0);
      if (!q || validOpts.length < 2) {
        setFormError('When attaching a poll, please enter a poll question and at least 2 distinct options.');
        return;
      }
      builtPoll = {
        question: q,
        options: validOpts.map((opt, idx) => ({
          id: opt.id || `OPT-${Date.now().toString(36).toUpperCase()}-${idx + 1}`,
          label: opt.label,
          voterIds: [],
        })),
        allowChangeVote: modalPollAllowChange,
        closesAt: modalPollClosesAt || undefined,
        isAgmPoll: modalPollIsAgm || category === 'AGM & Meeting Notice',
        agmSessionTitle:
          modalPollIsAgm || category === 'AGM & Meeting Notice'
            ? modalPollAgmSession.trim() || 'Annual General Meeting'
            : undefined,
        agendaItem: modalPollAgendaItem.trim() || undefined,
        quorumTargetPct:
          modalPollIsAgm || category === 'AGM & Meeting Notice'
            ? Math.max(10, Math.min(100, Number(modalPollQuorumTargetPct) || 50))
            : undefined,
        isClosed: editingPost?.poll?.isClosed,
      };
    }

    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        category,
        priority,
        content: content.trim(),
        pinned: canManageAllNotices ? pinned : false,
        expiresAt: expiresAt || undefined,
        candidateName:
          category === 'Candidate Manifesto' ? candidateName.trim() || currentMember.name : undefined,
        candidateMemberId:
          category === 'Candidate Manifesto' ? candidateMemberId.trim() || undefined : undefined,
        candidatePosition:
          category === 'Candidate Manifesto' ? candidatePosition.trim() || undefined : undefined,
        campaignSlogan:
          category === 'Candidate Manifesto' ? campaignSlogan.trim() || undefined : undefined,
        keyPledges: category === 'Candidate Manifesto' ? parsedPledges : undefined,
        attachment,
        poll: builtPoll,
      };

      const ok = editingPost
        ? await onUpdatePost(editingPost.id, {
            ...payload,
            attachment: attachment ?? null,
            poll: canManageAllNotices ? builtPoll ?? null : undefined,
          })
        : await onCreatePost(payload);

      if (ok) {
        setShowPostModal(false);
        resetModalForm();
      } else {
        setFormError('Unable to publish notice. Please verify your permissions and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublishQuickPoll = async (e: React.FormEvent) => {
    e.preventDefault();
    setQpError(null);
    const question = qpQuestion.trim();
    const validChoices = qpOptions.map((o) => o.trim()).filter(Boolean);
    const uniqueChoices = Array.from(new Set(validChoices.map((c) => c.toLowerCase()))).map(
      (lower) => validChoices.find((c) => c.toLowerCase() === lower)!
    );
    if (!question) {
      setQpError('Please enter a poll question for members.');
      return;
    }
    if (uniqueChoices.length < 2) {
      setQpError('Please provide at least 2 distinct voting options.');
      return;
    }
    setQpSubmitting(true);
    try {
      const nowKey = Date.now().toString(36).toUpperCase();
      const ok = await onCreatePost({
        title: `${qpIsAgmPoll ? 'AGM Motion Poll' : 'Member Poll'}: ${question}`.slice(0, 160),
        category: qpIsAgmPoll ? 'AGM & Meeting Notice' : 'Announcement',
        priority: qpPriority,
        content:
          qpNote.trim() ||
          (qpIsAgmPoll
            ? `Official AGM Resolution Poll (${qpAgmSessionTitle.trim() || 'Annual General Meeting'}). Cast your verified member vote below; results tally in real time.`
            : 'Cast your vote below on this quick SACCO committee announcement. Results update live as members respond.'),
        pinned: qpPinToTop,
        poll: {
          question,
          options: uniqueChoices.map((label, idx) => ({
            id: `OPT-${nowKey}-${idx + 1}`,
            label,
            voterIds: [],
          })),
          allowChangeVote: qpAllowChange,
          closesAt: qpClosesAt || undefined,
          isAgmPoll: qpIsAgmPoll,
          agmSessionTitle: qpIsAgmPoll ? qpAgmSessionTitle.trim() || 'Annual General Meeting' : undefined,
          agendaItem: qpIsAgmPoll ? qpAgendaItem.trim() || undefined : undefined,
          quorumTargetPct: qpIsAgmPoll
            ? Math.max(10, Math.min(100, Number(qpQuorumTargetPct) || 50))
            : undefined,
        },
      });
      if (ok) {
        setQpQuestion('');
        setQpNote('');
        setQpAgendaItem('');
        setQpOptions(['Approve Proposal', 'Needs Revision']);
        setQpClosesAt('');
        setShowQuickPollWidget(false);
      } else {
        setQpError('Unable to publish poll right now.');
      }
    } finally {
      setQpSubmitting(false);
    }
  };

  const handleCastPollVote = async (postId: string, optionId: string) => {
    setPollErrors((prev) => ({ ...prev, [postId]: null }));
    setVotingPollPostId(postId);
    try {
      const ok = await onVotePoll(postId, optionId);
      if (!ok) {
        setPollErrors((prev) => ({
          ...prev,
          [postId]: 'Your vote could not be recorded (poll may be closed or locked).',
        }));
      }
    } finally {
      setVotingPollPostId(null);
    }
  };

  const handleToggleThread = (postId: string) => {
    setExpandedThreads((prev) => ({
      ...prev,
      [postId]: !prev[postId],
    }));
  };

  const handleReplySubmit = async (e: React.FormEvent, postId: string) => {
    e.preventDefault();
    const draft = (replyDrafts[postId] || '').trim();
    if (!draft) {
      setReplyErrors((prev) => ({ ...prev, [postId]: 'Please write a comment before posting.' }));
      return;
    }
    setReplyErrors((prev) => ({ ...prev, [postId]: null }));
    setSubmittingReplyPostId(postId);
    try {
      const ok = await onAddReply(postId, draft);
      if (ok) {
        setReplyDrafts((prev) => ({ ...prev, [postId]: '' }));
        setExpandedThreads((prev) => ({ ...prev, [postId]: true }));
      } else {
        setReplyErrors((prev) => ({
          ...prev,
          [postId]: 'Could not post comment. Please try again.',
        }));
      }
    } finally {
      setSubmittingReplyPostId(null);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2.5">
            <Megaphone className="w-5 h-5 text-amber-500 shrink-0" />
            <span>SACCO Notice Board &amp; Candidate Manifestos</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Official SACCO announcements, AGM circulars, policy updates, dividend notices, and leadership election candidate manifestos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onNavigateToVoting && (
            <button
              type="button"
              onClick={() => onNavigateToVoting('ballot')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition"
            >
              <Vote className="w-3.5 h-3.5 text-indigo-500" />
              <span>Voting &amp; Ballots</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreateModal('Candidate Manifesto')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition"
          >
            <Award className="w-3.5 h-3.5 text-amber-500" />
            <span>Candidate Manifesto</span>
          </button>
          {canManageAllNotices && (
            <button
              type="button"
              onClick={() => openQuickPoll(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition ${
                showQuickPollWidget && qpIsAgmPoll
                  ? 'bg-sky-500 text-slate-950 border-sky-400'
                  : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Vote className="w-3.5 h-3.5 text-sky-500" />
              <span>{showQuickPollWidget && qpIsAgmPoll ? 'Close AGM Form' : 'New AGM Poll'}</span>
            </button>
          )}
          {canManageAllNotices && (
            <button
              type="button"
              onClick={() => openQuickPoll(false)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition ${
                showQuickPollWidget && !qpIsAgmPoll
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                  : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 text-emerald-500" />
              <span>{showQuickPollWidget && !qpIsAgmPoll ? 'Close Quick Poll' : 'Quick Poll'}</span>
            </button>
          )}
          {canManageAllNotices && (
            <button
              type="button"
              onClick={() => openCreateModal('Announcement')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Post Notice</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Committee Quick Poll / AGM Poll Publisher Widget */}
      {canManageAllNotices && showQuickPollWidget && (
        <div
          className={`rounded-2xl p-5 sm:p-6 border shadow-md space-y-4 animate-fadeIn ${
            qpIsAgmPoll
              ? 'bg-gradient-to-br from-sky-50/80 via-white to-amber-50/50 dark:from-slate-900 dark:via-slate-900 dark:to-sky-950/30 border-sky-500/40'
              : 'bg-gradient-to-br from-emerald-50/70 via-white to-amber-50/50 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/20 border-emerald-500/35'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                {qpIsAgmPoll ? (
                  <Vote className="w-5 h-5 text-sky-500" />
                ) : (
                  <BarChart3 className="w-5 h-5 text-emerald-500" />
                )}
                <span>
                  {qpIsAgmPoll
                    ? 'Annual General Meeting (AGM) Live Voting Poll Publisher'
                    : 'Committee Quick Poll Publisher'}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {qpIsAgmPoll
                  ? 'Publish an official AGM resolution ballot with quorum tracking. Synced automatically in real time with the Governance AGM Polls view.'
                  : 'Gather instant member votes on a quick SACCO announcement and optionally pin it to the top of the board.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowQuickPollWidget(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white"
              aria-label="Close Quick Poll Widget"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handlePublishQuickPoll} className="space-y-4 text-xs sm:text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
              <label className="inline-flex items-center space-x-2 text-xs font-bold text-sky-700 dark:text-sky-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={qpIsAgmPoll}
                  onChange={(e) => setQpIsAgmPoll(e.target.checked)}
                  className="rounded accent-sky-500"
                />
                <span>Mark as Official Annual General Meeting (AGM) Resolution Poll</span>
              </label>
              {qpIsAgmPoll && (
                <span className="text-[11px] font-semibold text-sky-600 dark:text-sky-300">
                  Real-time quorum &amp; tally active across Notice Board + Governance
                </span>
              )}
            </div>

            {qpIsAgmPoll && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-sky-500/5 border border-sky-500/25 rounded-xl p-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    AGM Session Title
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={qpAgmSessionTitle}
                    onChange={(e) => setQpAgmSessionTitle(e.target.value)}
                    placeholder="2026 Annual General Meeting"
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Agenda Item Ref (Opt.)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={qpAgendaItem}
                    onChange={(e) => setQpAgendaItem(e.target.value)}
                    placeholder="e.g. Agenda Item 4.2 — Dividend Motion"
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Quorum Target (% Active Members)
                  </label>
                  <FormattedNumberInput
                    min={10}
                    max={100}
                    value={qpQuorumTargetPct}
                    onValueChange={(num) => setQpQuorumTargetPct(Math.max(10, Math.min(100, num || 50)))}
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white tabular-nums"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <div className="lg:col-span-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {qpIsAgmPoll ? 'AGM Motion / Resolution Question' : 'Poll Question'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={qpQuestion}
                  onChange={(e) => setQpQuestion(e.target.value)}
                  placeholder="e.g. Should AGM dividend payouts prioritize Direct Mobile Money or Share Reinvestment?"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Priority
                  </label>
                  <select
                    value={qpPriority}
                    onChange={(e) => setQpPriority(e.target.value as NoticeBoardPriority)}
                    className="w-full px-2.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="Urgent">Urgent</option>
                    <option value="Important">Important</option>
                    <option value="Normal">Normal</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Closes On (Opt.)
                  </label>
                  <input
                    type="date"
                    value={qpClosesAt}
                    onChange={(e) => setQpClosesAt(e.target.value)}
                    className="w-full px-2.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Announcement Context (Optional)
              </label>
              <input
                type="text"
                maxLength={500}
                value={qpNote}
                onChange={(e) => setQpNote(e.target.value)}
                placeholder="Brief background note explaining what the committee needs feedback on..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Voting Choices (2–6 options)
                </label>
                {qpOptions.length < 6 && (
                  <button
                    type="button"
                    onClick={() => setQpOptions((prev) => [...prev, ''])}
                    className="inline-flex items-center space-x-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Option</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {qpOptions.map((opt, idx) => (
                  <div key={`qp-opt-${idx}`} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={100}
                      value={opt}
                      onChange={(e) => {
                        const val = e.target.value;
                        setQpOptions((prev) => prev.map((item, i) => (i === idx ? val : item)));
                      }}
                      placeholder={`Option ${idx + 1}`}
                      className="flex-1 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                    />
                    {qpOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setQpOptions((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-2 rounded-xl text-slate-400 hover:text-rose-500 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                        title="Remove option"
                      >
                        <X className="w-3.5 h-3.5" />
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
                    checked={qpPinToTop}
                    onChange={(e) => setQpPinToTop(e.target.checked)}
                    className="rounded accent-amber-500"
                  />
                  <span>Pin poll to top of board</span>
                </label>

                <label className="inline-flex items-center space-x-2 font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={qpAllowChange}
                    onChange={(e) => setQpAllowChange(e.target.checked)}
                    className="rounded accent-emerald-500"
                  />
                  <span>Allow members to change vote</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={qpSubmitting}
                className={`inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl disabled:opacity-50 text-slate-950 text-xs font-extrabold shadow-sm transition ${
                  qpIsAgmPoll
                    ? 'bg-sky-500 hover:bg-sky-600'
                    : 'bg-emerald-500 hover:bg-emerald-600'
                }`}
              >
                {qpIsAgmPoll ? <Vote className="w-4 h-4" /> : <BarChart3 className="w-4 h-4" />}
                <span>
                  {qpSubmitting
                    ? 'Publishing Poll...'
                    : qpIsAgmPoll
                      ? 'Publish AGM Voting Poll'
                      : 'Publish Quick Poll'}
                </span>
              </button>
            </div>

            {qpError && (
              <p className="text-xs font-bold text-rose-500 flex items-center space-x-1.5">
                <AlertCircle className="w-4 h-4" />
                <span>{qpError}</span>
              </p>
            )}
          </form>
        </div>
      )}

      {/* Quick Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Notices</span>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">{posts.length}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Active SACCO bulletins</p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-500">Pinned Bulletins</span>
          <p className="text-2xl font-black text-amber-500 mt-1 tabular-nums">{pinnedCount}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Priority leadership notices</p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-500">Candidate Manifestos</span>
          <p className="text-2xl font-black text-indigo-500 mt-1 tabular-nums">{manifestosCount}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Published campaign pledges</p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-500">Read Confirmed</span>
          <p className="text-2xl font-black text-emerald-500 mt-1 tabular-nums">
            {posts.filter((p) => (p.acknowledgedByIds || []).includes(currentMember.id)).length}/{posts.length}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Your acknowledged notices</p>
        </div>
      </div>

      {/* Category Chips + Search & Filters */}
      <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
              selectedCategory === 'ALL'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            All Notices ({posts.length})
          </button>
          {NOTICE_CATEGORIES.map((cat) => {
            const MetaIcon = CATEGORY_META[cat].icon;
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition tabular-nums ${
                  isSelected
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <MetaIcon className="w-3.5 h-3.5" />
                <span>{CATEGORY_META[cat].shortLabel}</span>
                <span className="opacity-75">({categoryCounts[cat]})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search announcements, candidate manifestos, campaign slogans, or authors..."
              aria-label="Search notice board posts"
              className="w-full pl-9 pr-8 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-200"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | NoticeBoardPriority)}
              aria-label="Filter notices by priority"
              className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            >
              <option value="ALL">All Priorities</option>
              <option value="Urgent">Urgent</option>
              <option value="Important">Important</option>
              <option value="Normal">Normal</option>
            </select>

            <button
              type="button"
              onClick={() => setPinnedOnly((prev) => !prev)}
              className={`inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
                pinnedOnly
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/40'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Pin className="w-3.5 h-3.5" />
              <span>Pinned Only ({pinnedCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setPollsOnly((prev) => !prev)}
              className={`inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
                pollsOnly
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Active Polls ({pollsCount})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Notices Grid / Feed (Split Pinned-to-Top & General Board) */}
      {filteredPosts.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800 space-y-3">
          <Megaphone className="w-10 h-10 text-slate-400 mx-auto" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">No notices match this view</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Try clearing your category or search filters, or publish a new candidate manifesto or announcement.
          </p>
        </div>
      ) : (
        (() => {
          const renderPostCard = (post: NoticeBoardPost) => {
            const catMeta = CATEGORY_META[post.category] || CATEGORY_META.Announcement;
            const CatIcon = catMeta.icon;
            const ackIds = post.acknowledgedByIds || [];
            const hasAcknowledged = ackIds.includes(currentMember.id);
            const canModify = canManageAllNotices || post.authorId === currentMember.id;
            const isManifesto = post.category === 'Candidate Manifesto';
            const replies = post.replies || [];
            const isThreadOpen = Boolean(expandedThreads[post.id]);
            const replyDraft = replyDrafts[post.id] || '';
            const replyError = replyErrors[post.id] || null;
            const poll = post.poll;
            const todayIso = new Date().toISOString().split('T')[0];
            const isPollClosed = Boolean(poll?.isClosed || (poll?.closesAt && todayIso > poll.closesAt));
            const totalPollVotes = poll
              ? poll.options.reduce((sum, opt) => sum + (opt.voterIds?.length || 0), 0)
              : 0;
            const uniquePollVotersCount = poll
              ? new Set(poll.options.flatMap((opt) => opt.voterIds || [])).size
              : 0;
            const pollTurnoutPct = Math.min(
              100,
              Math.round((uniquePollVotersCount / effectiveEligibleVoters) * 100)
            );
            const quorumTarget = poll?.quorumTargetPct ?? 50;
            const quorumMet = pollTurnoutPct >= quorumTarget;
            const myVoteOptionId = poll
              ? poll.options.find((opt) => (opt.voterIds || []).includes(currentMember.id))?.id
              : undefined;
            const maxVotesInPoll = poll
              ? Math.max(0, ...poll.options.map((opt) => opt.voterIds?.length || 0))
              : 0;
            const pollError = pollErrors[post.id] || null;

            return (
              <article
                key={post.id}
                className={`relative rounded-2xl p-5 sm:p-6 border transition-all duration-300 flex flex-col justify-between space-y-4 ${
                  post.pinned
                    ? 'bg-gradient-to-br from-white via-amber-50/45 to-white dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/25 border-amber-400/75 dark:border-amber-500/55 shadow-lg shadow-amber-500/10'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-sm hover:border-amber-500/40'
                }`}
              >
                <div className="space-y-3.5">
                  {/* Top Badges Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${catMeta.badgeClass}`}
                      >
                        <CatIcon className="w-3 h-3" />
                        <span>{post.category}</span>
                      </span>

                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider border ${
                          post.priority === 'Urgent'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/35'
                            : post.priority === 'Important'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {post.priority}
                      </span>

                      {post.pinned && (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-amber-500 text-slate-950 shadow-sm">
                          <Pin className="w-2.5 h-2.5" />
                          <span>Pinned to Top</span>
                        </span>
                      )}

                      {poll && (
                        <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35">
                          <BarChart3 className="w-2.5 h-2.5" />
                          <span>Live Poll</span>
                        </span>
                      )}
                    </div>

                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {post.postedAt}
                    </span>
                  </div>

                  {/* Title */}
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug">
                    {post.title}
                  </h3>

                  {/* Candidate Manifesto Spotlight Card */}
                  {isManifesto && (post.candidateName || post.campaignSlogan || (post.keyPledges && post.keyPledges.length > 0)) && (
                    <div className="bg-indigo-500/5 dark:bg-indigo-500/10 border border-indigo-500/25 rounded-xl p-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-extrabold text-indigo-700 dark:text-indigo-300">
                            {post.candidateName || post.authorName}
                          </span>
                          {post.candidateMemberId && (
                            <span className="ml-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              ({post.candidateMemberId})
                            </span>
                          )}
                        </div>
                        {post.candidatePosition && (
                          <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 font-bold text-[11px]">
                            Contesting: {post.candidatePosition}
                          </span>
                        )}
                      </div>

                      {post.campaignSlogan && (
                        <p className="text-xs italic text-slate-700 dark:text-slate-200 flex items-start gap-1.5">
                          <Quote className="w-3.5 h-3.5 text-amber-500 flex-shrink-0 mt-0.5" />
                          <span>"{post.campaignSlogan}"</span>
                        </p>
                      )}

                      {post.keyPledges && post.keyPledges.length > 0 && (
                        <ul className="space-y-1 pt-1 text-xs text-slate-700 dark:text-slate-300">
                          {post.keyPledges.map((pledge, idx) => (
                            <li key={`${post.id}-pledge-${idx}`} className="flex items-start gap-1.5">
                              <Sparkles className="w-3 h-3 text-amber-500 flex-shrink-0 mt-0.5" />
                              <span>{pledge}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {/* Body Content */}
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                    {post.content}
                  </p>

                  {/* Interactive Polling Widget */}
                  {poll && (
                    <div
                      className={`border rounded-xl p-4 space-y-3 ${
                        poll.isAgmPoll
                          ? 'bg-sky-500/5 dark:bg-sky-500/10 border-sky-500/35'
                          : 'bg-emerald-500/5 dark:bg-emerald-500/10 border-emerald-500/30'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center space-x-1.5 text-[11px] font-extrabold uppercase tracking-wider ${
                            poll.isAgmPoll
                              ? 'text-sky-700 dark:text-sky-300'
                              : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {poll.isAgmPoll ? (
                            <Vote className="w-3.5 h-3.5" />
                          ) : (
                            <BarChart3 className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {poll.isAgmPoll
                              ? `AGM Voting Poll${poll.agmSessionTitle ? ` · ${poll.agmSessionTitle}` : ''}`
                              : 'Member Quick Poll'}
                          </span>
                        </span>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                          <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                            {totalPollVotes} {totalPollVotes === 1 ? 'vote' : 'votes'}
                          </span>
                          {poll.isAgmPoll && (
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                                quorumMet
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              Quorum {uniquePollVotersCount}/{effectiveEligibleVoters} ({pollTurnoutPct}% / {quorumTarget}%)
                            </span>
                          )}
                          {isPollClosed ? (
                            <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-300 text-[10px] font-bold">
                              {poll.isClosed ? 'Closed by Committee' : `Closed ${poll.closesAt}`}
                            </span>
                          ) : poll.closesAt ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                              Live · Closes {poll.closesAt}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                              Live Tally Open
                            </span>
                          )}
                        </div>
                      </div>

                      {poll.isAgmPoll && poll.agendaItem && (
                        <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                          Agenda Reference: {poll.agendaItem}
                        </p>
                      )}

                      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        {poll.question}
                      </p>

                      <div className="space-y-2">
                        {poll.options.map((opt) => {
                          const voteCount = opt.voterIds?.length || 0;
                          const pct =
                            totalPollVotes > 0 ? Math.round((voteCount / totalPollVotes) * 100) : 0;
                          const isSelected = myVoteOptionId === opt.id;
                          const isLeading = totalPollVotes > 0 && voteCount === maxVotesInPoll;
                          const isDisabled =
                            isPollClosed ||
                            votingPollPostId === post.id ||
                            (Boolean(myVoteOptionId) && poll.allowChangeVote === false);

                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={isDisabled}
                              onClick={() => handleCastPollVote(post.id, opt.id)}
                              className={`relative w-full text-left overflow-hidden rounded-xl border px-3 py-2.5 transition ${
                                isSelected
                                  ? 'border-emerald-500 ring-1 ring-emerald-500/40 bg-white dark:bg-slate-900'
                                  : 'border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 hover:border-emerald-500/60'
                              } ${isDisabled && !isSelected ? 'opacity-80 cursor-default' : ''}`}
                            >
                              <div
                                className={`absolute inset-y-0 left-0 transition-all duration-500 ${
                                  isSelected
                                    ? 'bg-emerald-500/20 dark:bg-emerald-500/25'
                                    : isLeading
                                      ? 'bg-amber-500/15 dark:bg-amber-500/20'
                                      : 'bg-slate-200/55 dark:bg-slate-700/45'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                              <div className="relative flex items-center justify-between gap-2 text-xs">
                                <span className="flex items-center space-x-2 font-semibold text-slate-900 dark:text-white min-w-0">
                                  <span
                                    className={`w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 border ${
                                      isSelected
                                        ? 'bg-emerald-500 border-emerald-500 text-slate-950'
                                        : 'border-slate-300 dark:border-slate-600'
                                    }`}
                                  >
                                    {isSelected && <CheckCircle2 className="w-3 h-3" />}
                                  </span>
                                  <span className="truncate">{opt.label}</span>
                                </span>
                                <span className="font-mono text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums flex-shrink-0">
                                  {voteCount} ({pct}%)
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          {myVoteOptionId
                            ? poll.allowChangeVote === false
                              ? 'Your vote is recorded and locked.'
                              : 'Your vote is recorded — click any option to update.'
                            : isPollClosed
                              ? 'Voting period has ended.'
                              : 'Click an option above to cast your vote.'}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          {poll.isAgmPoll && onNavigateToVoting && (
                            <button
                              type="button"
                              onClick={() => onNavigateToVoting('agm_polls')}
                              className="inline-flex items-center space-x-1 font-bold text-sky-600 dark:text-sky-300 hover:underline"
                            >
                              <BarChart3 className="w-3 h-3" />
                              <span>Live AGM Tally</span>
                            </button>
                          )}
                          {canManageAllNotices && onTogglePollClosed && (
                            <button
                              type="button"
                              disabled={togglingClosePostId === post.id}
                              onClick={async () => {
                                setTogglingClosePostId(post.id);
                                try {
                                  await onTogglePollClosed(post.id, !poll.isClosed);
                                } finally {
                                  setTogglingClosePostId(null);
                                }
                              }}
                              className={`px-2 py-0.5 rounded-md font-bold border transition ${
                                poll.isClosed
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-300 border-rose-500/30'
                              }`}
                            >
                              {togglingClosePostId === post.id
                                ? 'Updating...'
                                : poll.isClosed
                                  ? 'Reopen Poll'
                                  : 'Close Voting'}
                            </button>
                          )}
                        </div>
                      </div>

                      {pollError && (
                        <p className="text-[11px] font-semibold text-rose-500 flex items-center space-x-1">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>{pollError}</span>
                        </p>
                      )}
                    </div>
                  )}

                  {/* Attachment Preview / Download */}
                  {post.attachment && (
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs">
                      <div className="flex items-center space-x-2 min-w-0">
                        <Paperclip className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                        <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                          {post.attachment.name}
                        </span>
                        {post.attachment.size && (
                          <span className="text-[11px] text-slate-400 font-mono">{post.attachment.size}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewPost(post)}
                          className="px-2 py-1 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500 hover:text-white font-semibold flex items-center space-x-1 transition"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Preview</span>
                        </button>
                        {post.attachment.dataUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              triggerDataUrlDownload(post.attachment!.dataUrl!, post.attachment!.name)
                            }
                            className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500 hover:text-slate-950 font-semibold flex items-center space-x-1 transition"
                          >
                            <Download className="w-3 h-3" />
                            <span>Save</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer Author + Actions */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Posted by <strong className="text-slate-800 dark:text-slate-200">{post.authorName}</strong> ·{' '}
                    <span>{post.authorRole}</span>
                    {post.expiresAt && (
                      <span className="ml-1.5 font-mono text-amber-600 dark:text-amber-400">
                        · Valid thru {post.expiresAt}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleThread(post.id)}
                      className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition tabular-nums ${
                        isThreadOpen || replies.length > 0
                          ? 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30 hover:bg-indigo-500/20'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-500/40'
                      }`}
                      title="Open member discussion thread"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>{replies.length === 1 ? '1 Reply' : `${replies.length} Replies`}</span>
                      {isThreadOpen ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onAcknowledgePost(post.id)}
                      className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition tabular-nums ${
                        hasAcknowledged
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-500/40'
                      }`}
                      title="Confirm you have read this notice"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{hasAcknowledged ? 'Acknowledged' : 'Acknowledge'} ({ackIds.length})</span>
                    </button>

                    {canManageAllNotices && (
                      <button
                        type="button"
                        disabled={togglingPinId === post.id}
                        onClick={async () => {
                          setTogglingPinId(post.id);
                          try {
                            await onTogglePin(post.id, !post.pinned);
                          } finally {
                            setTogglingPinId(null);
                          }
                        }}
                        className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                          post.pinned
                            ? 'bg-amber-500 text-slate-950 border-amber-400 hover:bg-amber-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500/50 hover:text-amber-500'
                        }`}
                        title={post.pinned ? 'Unpin notice from top' : 'Pin notice to top'}
                      >
                        {post.pinned ? (
                          <>
                            <PinOff className="w-3 h-3" />
                            <span>Unpin</span>
                          </>
                        ) : (
                          <>
                            <Pin className="w-3 h-3" />
                            <span>Pin to Top</span>
                          </>
                        )}
                      </button>
                    )}

                    {canModify && (
                      <button
                        type="button"
                        onClick={() => openEditModal(post)}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-amber-500 hover:text-slate-950 border border-slate-200 dark:border-slate-700 transition"
                        title="Edit notice"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {isSystemAdmin && onDeletePost &&
                      (confirmDeleteId === post.id ? (
                        <span className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingId === post.id}
                            onClick={async () => {
                              setDeletingId(post.id);
                              try {
                                await onDeletePost(post.id);
                              } finally {
                                setDeletingId(null);
                                setConfirmDeleteId(null);
                              }
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold"
                          >
                            {deletingId === post.id ? 'Removing...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(post.id)}
                          className="p-1.5 rounded-lg bg-rose-500/15 text-rose-500 hover:bg-rose-600 hover:text-white border border-rose-500/30 transition"
                          title="Delete notice (System Admin only)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ))}
                  </div>
                </div>

                {/* Thread Replies Drawer */}
                {isThreadOpen && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3 animate-fadeIn">
                    <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <span className="flex items-center space-x-1.5">
                        <MessageSquare className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Discussion Thread ({replies.length})</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleThread(post.id)}
                        className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-semibold normal-case"
                      >
                        Collapse
                      </button>
                    </div>

                    {replies.length === 0 ? (
                      <p className="text-xs text-slate-400 italic bg-slate-50 dark:bg-slate-800/50 rounded-xl px-3 py-2.5 border border-slate-100 dark:border-slate-800">
                        No member replies yet. Share a question or comment below.
                      </p>
                    ) : (
                      <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                        {replies.map((reply) => {
                          const canDeleteReply = isSystemAdmin && Boolean(onDeleteReply);
                          const replyKey = `${post.id}:${reply.id}`;
                          const initials = reply.authorName
                            .split(/\s+/)
                            .filter(Boolean)
                            .slice(0, 2)
                            .map((part) => part[0]?.toUpperCase() || '')
                            .join('');

                          return (
                            <div
                              key={reply.id}
                              className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl p-3 space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center space-x-2 min-w-0">
                                  <div className="w-6 h-6 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-extrabold flex items-center justify-center flex-shrink-0">
                                    {initials || 'M'}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] min-w-0">
                                    <span className="font-bold text-slate-900 dark:text-white truncate">
                                      {reply.authorName}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                      {reply.authorRole}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                                    {reply.postedAt}
                                  </span>
                                  {canDeleteReply && onDeleteReply &&
                                    (confirmDeleteReplyKey === replyKey ? (
                                      <span className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={deletingReplyKey === replyKey}
                                          onClick={async () => {
                                            setDeletingReplyKey(replyKey);
                                            try {
                                              await onDeleteReply(post.id, reply.id);
                                            } finally {
                                              setDeletingReplyKey(null);
                                              setConfirmDeleteReplyKey(null);
                                            }
                                          }}
                                          className="px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold"
                                        >
                                          {deletingReplyKey === replyKey ? '...' : 'Confirm'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteReplyKey(null)}
                                          className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-semibold"
                                        >
                                          Cancel
                                        </button>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteReplyKey(replyKey)}
                                        className="p-1 rounded text-slate-400 hover:text-rose-500 transition"
                                        title="Delete reply (System Admin only)"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    ))}
                                </div>
                              </div>

                              <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed pl-8">
                                {reply.content}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Reply Composer */}
                    <form onSubmit={(e) => handleReplySubmit(e, post.id)} className="space-y-2">
                      <div className="flex items-start gap-2">
                        <textarea
                          rows={2}
                          maxLength={1200}
                          value={replyDraft}
                          onChange={(e) => {
                            const val = e.target.value;
                            setReplyDrafts((prev) => ({ ...prev, [post.id]: val }));
                            if (replyError) {
                              setReplyErrors((prev) => ({ ...prev, [post.id]: null }));
                            }
                          }}
                          onKeyDown={(e) => {
                            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                              e.preventDefault();
                              handleReplySubmit(e, post.id);
                            }
                          }}
                          placeholder="Write a reply or question on this notice..."
                          aria-label={`Reply to ${post.title}`}
                          className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500 resize-none"
                        />
                        <button
                          type="submit"
                          disabled={submittingReplyPostId === post.id || !replyDraft.trim()}
                          className="inline-flex items-center space-x-1 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-bold shadow-sm transition self-end"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{submittingReplyPostId === post.id ? 'Sending...' : 'Reply'}</span>
                        </button>
                      </div>
                      {replyError && (
                        <p className="text-[11px] font-semibold text-rose-500 flex items-center space-x-1">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>{replyError}</span>
                        </p>
                      )}
                    </form>
                  </div>
                )}
              </article>
            );
          };

          return (
            <div className="space-y-6">
              {pinnedFilteredPosts.length > 0 && (
                <section className="space-y-3.5">
                  <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/35">
                    <div className="flex items-center space-x-2">
                      <Pin className="w-4 h-4 text-amber-500 flex-shrink-0" />
                      <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                        Pinned to Top — Urgent &amp; Priority Notices ({pinnedFilteredPosts.length})
                      </h3>
                    </div>
                    <span className="hidden sm:inline text-[11px] font-semibold text-amber-700 dark:text-amber-200/80">
                      Prominent leadership notices
                    </span>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {pinnedFilteredPosts.map(renderPostCard)}
                  </div>
                </section>
              )}

              {unpinnedFilteredPosts.length > 0 && (
                <section className="space-y-3.5">
                  {pinnedFilteredPosts.length > 0 && (
                    <div className="flex items-center justify-between px-1">
                      <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Notice Board Feed ({unpinnedFilteredPosts.length})
                      </h3>
                    </div>
                  )}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {unpinnedFilteredPosts.map(renderPostCard)}
                  </div>
                </section>
              )}
            </div>
          );
        })()
      )}

      {/* Create / Edit Notice Modal */}
      {showPostModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="notice-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full p-6 sm:p-7 shadow-2xl border border-slate-200 dark:border-amber-500/30 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3.5">
              <div>
                <h3 id="notice-modal-title" className="text-lg font-extrabold text-slate-900 dark:text-white">
                  {editingPost ? 'Edit Notice Board Entry' : 'Publish to SACCO Notice Board'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {canManageAllNotices
                    ? 'Post announcements, AGM reminders, candidate manifestos, or official circulars.'
                    : 'Share your official Candidate Manifesto and pledges for members to inspect.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPostModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs sm:text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Notice Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as NoticeBoardCategory)}
                    disabled={!canManageAllNotices}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold focus:outline-none focus:border-amber-500 disabled:opacity-70"
                  >
                    {NOTICE_CATEGORIES.filter((c) => canManageAllNotices || c === 'Candidate Manifesto').map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Priority Level
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as NoticeBoardPriority)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold focus:outline-none focus:border-amber-500"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Important">Important</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Headline Title
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    category === 'Candidate Manifesto'
                      ? 'e.g. Sarah Nakato — Vision for Transparent Growth (Chairperson)'
                      : 'e.g. Q2 Annual General Meeting Agenda & Venue Update'
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              {category === 'Candidate Manifesto' && (
                <div className="bg-indigo-500/5 dark:bg-indigo-500/10 border border-indigo-500/25 rounded-xl p-4 space-y-3">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                    Candidate Manifesto Details
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Candidate Name
                      </label>
                      {canManageAllNotices ? (
                        <MemberAutocompleteInput
                          members={members}
                          valueName={candidateName}
                          valueId={candidateMemberId}
                          label=""
                          showIdField={false}
                          excludeMemberIds={['SYSADMIN']}
                          onChangeName={(val) => {
                            setCandidateName(val);
                            const matched = members.find(
                              (m) => m.name.toLowerCase() === val.trim().toLowerCase()
                            );
                            setCandidateMemberId(matched?.id || '');
                          }}
                          onChangeId={(id) => setCandidateMemberId(id)}
                          onSelectMember={(entry) => {
                            setCandidateName(entry.name);
                            setCandidateMemberId(entry.id);
                          }}
                          placeholder="Search active member or enter name..."
                        />
                      ) : (
                        <input
                          type="text"
                          value={candidateName}
                          onChange={(e) => setCandidateName(e.target.value)}
                          placeholder="Your Full Name"
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                        />
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Position Contested
                      </label>
                      <select
                        value={candidatePosition}
                        onChange={(e) => setCandidatePosition(e.target.value)}
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                      >
                        {ELECTION_POSITIONS.map((pos) => (
                          <option key={pos} value={pos}>
                            {pos}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Campaign Slogan (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={180}
                      value={campaignSlogan}
                      onChange={(e) => setCampaignSlogan(e.target.value)}
                      placeholder="e.g. Faster Loans, Stronger Dividends, Every Member First"
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Key Campaign Pledges (One pledge per line)
                    </label>
                    <textarea
                      rows={3}
                      value={pledgesText}
                      onChange={(e) => setPledgesText(e.target.value)}
                      placeholder={'Reduce loan approval turnaround to 48 hours\nExpand quarterly investment briefings\nDigitize 100% of welfare claim tracking'}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Detailed Statement / Notice Body
                </label>
                <textarea
                  required
                  rows={5}
                  maxLength={4000}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write the complete announcement, manifesto speech, or policy details..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Optional Attachment (PDF Circular / Poster Image)
                  </label>
                  <label className="inline-flex items-center space-x-2 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-amber-500/50 cursor-pointer transition">
                    <Paperclip className="w-3.5 h-3.5 text-amber-500" />
                    <span>{attachment ? attachment.name : 'Attach PDF or Image'}</span>
                    <input
                      type="file"
                      accept="application/pdf,image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleAttachmentSelect}
                      className="sr-only"
                    />
                  </label>
                  {attachment && (
                    <button
                      type="button"
                      onClick={() => setAttachment(undefined)}
                      className="ml-2 text-xs text-rose-500 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Expiry Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {canManageAllNotices && (
                <div className="space-y-4">
                  <label className="inline-flex items-center space-x-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pinned}
                      onChange={(e) => setPinned(e.target.checked)}
                      className="rounded accent-amber-500"
                    />
                    <span>Pin this notice to the top of the SACCO Notice Board</span>
                  </label>

                  <div className="bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-4 space-y-3">
                    <label className="inline-flex items-center space-x-2 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includePoll}
                        onChange={(e) => setIncludePoll(e.target.checked)}
                        className="rounded accent-emerald-500"
                      />
                      <span>Attach Interactive Member Poll to this Notice</span>
                    </label>

                    {includePoll && (
                      <div className="space-y-3 pt-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex items-center space-x-2 text-xs font-bold text-sky-700 dark:text-sky-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={modalPollIsAgm}
                              onChange={(e) => setModalPollIsAgm(e.target.checked)}
                              className="rounded accent-sky-500"
                            />
                            <span>AGM Resolution Poll (tracks quorum &amp; Governance live tally)</span>
                          </label>
                        </div>

                        {modalPollIsAgm && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-sky-500/5 border border-sky-500/20 rounded-xl p-2.5">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-0.5">
                                AGM Session
                              </label>
                              <input
                                type="text"
                                maxLength={120}
                                value={modalPollAgmSession}
                                onChange={(e) => setModalPollAgmSession(e.target.value)}
                                className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-0.5">
                                Agenda Item (Opt.)
                              </label>
                              <input
                                type="text"
                                maxLength={120}
                                value={modalPollAgendaItem}
                                onChange={(e) => setModalPollAgendaItem(e.target.value)}
                                placeholder="Item 4.1"
                                className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-0.5">
                                Quorum Target (%)
                              </label>
                              <FormattedNumberInput
                                min={10}
                                max={100}
                                value={modalPollQuorumTargetPct}
                                onValueChange={(num) =>
                                  setModalPollQuorumTargetPct(
                                    Math.max(10, Math.min(100, num || 50))
                                  )
                                }
                                className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white tabular-nums"
                              />
                            </div>
                          </div>
                        )}

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Poll Question
                          </label>
                          <input
                            type="text"
                            maxLength={200}
                            value={modalPollQuestion}
                            onChange={(e) => setModalPollQuestion(e.target.value)}
                            placeholder="e.g. Which option do you prefer for next quarter?"
                            className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                          />
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                              Poll Choices (2–6 options)
                            </span>
                            {modalPollOptions.length < 6 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setModalPollOptions((prev) => [...prev, { label: '' }])
                                }
                                className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                              >
                                + Add Option
                              </button>
                            )}
                          </div>
                          {modalPollOptions.map((opt, idx) => (
                            <div key={`modal-poll-opt-${idx}`} className="flex items-center gap-2">
                              <input
                                type="text"
                                maxLength={100}
                                value={opt.label}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setModalPollOptions((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, label: val } : item))
                                  );
                                }}
                                placeholder={`Choice ${idx + 1}`}
                                className="flex-1 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                              />
                              {modalPollOptions.length > 2 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setModalPollOptions((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                          <label className="inline-flex items-center space-x-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={modalPollAllowChange}
                              onChange={(e) => setModalPollAllowChange(e.target.checked)}
                              className="rounded accent-emerald-500"
                            />
                            <span>Allow members to change vote</span>
                          </label>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">
                              Poll Closing Date (Optional)
                            </label>
                            <input
                              type="date"
                              value={modalPollClosesAt}
                              onChange={(e) => setModalPollClosesAt(e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {formError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs font-bold text-rose-600 dark:text-rose-300 flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowPostModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 shadow-md transition"
                >
                  {submitting
                    ? 'Publishing...'
                    : editingPost
                      ? 'Save Changes'
                      : 'Publish to Notice Board'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Attachment Preview Modal */}
      <DocumentPreviewModal
        isOpen={Boolean(previewPost)}
        onClose={() => setPreviewPost(null)}
        documentTitle={previewPost?.title || ''}
        documentType={previewPost?.category || 'Notice Board Attachment'}
        applicantName={previewPost?.candidateName || previewPost?.authorName || ''}
        date={previewPost?.postedAt || ''}
        attachment={previewPost?.attachment}
      />
    </div>
  );
};
