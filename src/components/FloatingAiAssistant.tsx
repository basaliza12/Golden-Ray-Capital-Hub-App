import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Send,
  X,
  MessageSquare,
  Phone,
  Mail,
  MapPin,
  Loader2,
  CheckCircle2,
  Sparkles,
  Headphones,
  AlertCircle,
  User,
} from 'lucide-react';
import type { ConstitutionArticle, Member, SaccoContactInfo } from '../types';
import { resolveSaccoBrand } from '../utils/saccoLetterhead';
import { answerSaccoQuestionLocally } from '../utils/saccoAssistantLocal';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  isError?: boolean;
}

interface FloatingAiAssistantProps {
  context: 'login' | 'app';
  authToken?: string | null;
  currentMember?: Member | null;
  saccoContactInfo?: SaccoContactInfo;
  constitutionArticles?: ConstitutionArticle[];
  isOnline?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const TOPICS = [
  'Account Access / Login',
  'Membership Inquiry',
  'Loan & Repayment',
  'Contributions & Receipts',
  'Welfare Support',
  'General Inquiry',
] as const;

export const FloatingAiAssistant: React.FC<FloatingAiAssistantProps> = ({
  context,
  authToken,
  currentMember,
  saccoContactInfo,
  constitutionArticles,
  isOnline = true,
  isOpen: controlledOpen,
  onOpenChange,
}) => {
  const brand = resolveSaccoBrand(saccoContactInfo);
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (onOpenChange) onOpenChange(next);
    if (controlledOpen === undefined) setInternalOpen(next);
  };

  const [activeTab, setActiveTab] = useState<'chat' | 'contact'>('chat');
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      role: 'assistant',
      text:
        context === 'login'
          ? `Hello! I am the ${brand.name} Assistant. I can help with signing in, membership tiers, registration, or connecting you directly to SACCO Management.`
          : `Hello${currentMember?.firstName ? ` ${currentMember.firstName}` : ''}! Ask me anything about ${brand.name} rules, loans, savings, welfare, or switch to Contact Management to send a direct message to officers.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);

  // Contact Management Form State
  const [senderName, setSenderName] = useState(currentMember?.name || '');
  const [senderContact, setSenderContact] = useState(
    currentMember?.phone || currentMember?.email || ''
  );
  const [topic, setTopic] = useState<string>(
    context === 'login' ? 'Account Access / Login' : 'General Inquiry'
  );
  const [subject, setSubject] = useState('');
  const [inquiryBody, setInquiryBody] = useState('');
  const [includeChatContext, setIncludeChatContext] = useState(false);
  const [submittingInquiry, setSubmittingInquiry] = useState(false);
  const [inquiryError, setInquiryError] = useState<string | null>(null);
  const [inquirySuccess, setInquirySuccess] = useState<{ ticketId: string; message: string } | null>(
    null
  );

  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (currentMember) {
      setSenderName((prev) => prev || currentMember.name);
      setSenderContact((prev) => prev || currentMember.phone || currentMember.email || '');
    }
  }, [currentMember]);

  useEffect(() => {
    if (isOpen && activeTab === 'chat') {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, activeTab, chatLoading]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  const quickPrompts =
    context === 'login'
      ? [
          'How do I reset my password?',
          'How do I apply to join?',
          'What are the weekly share tiers?',
        ]
      : [
          'Explain loan interest & terms',
          'How do I claim welfare support?',
          'What are the Friday meeting rules?',
        ];

  const sendQuestion = async (rawText: string) => {
    const question = rawText.trim();
    if (!question || chatLoading) return;

    const historyForApi = messages
      .filter((m) => !m.isError)
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, { role: 'user', text: question }]);
    setInput('');
    setChatLoading(true);

    try {
      const offline = !isOnline || (typeof navigator !== 'undefined' && !navigator.onLine);
      if (offline) {
        const localReply = answerSaccoQuestionLocally(
          question,
          constitutionArticles,
          saccoContactInfo
        );
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: `${localReply} (Offline reference — reconnect to reach live AI or message Management.)`,
          },
        ]);
        return;
      }

      const res = await fetch('/api/ai/assist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ question, history: historyForApi }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.reply) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text:
              data.error ||
              'Unable to reach the AI assistant right now. You can message officers directly in the Contact Management tab.',
            isError: true,
          },
        ]);
        return;
      }

      setMessages((prev) => [...prev, { role: 'assistant', text: data.reply }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: 'Network error contacting the AI assistant. Please retry or switch to Contact Management.',
          isError: true,
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  const handleSubmitInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setInquiryError(null);
    setInquirySuccess(null);

    if (!isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setInquiryError(
        'You appear to be offline. Reconnect to send a message to Management, or call the office phone number above.'
      );
      return;
    }

    const nameVal = (currentMember?.name || senderName).trim();
    const contactVal = senderContact.trim() || currentMember?.phone || currentMember?.email || '';
    if (!nameVal) {
      setInquiryError('Please enter your name.');
      return;
    }
    if (!currentMember && !contactVal) {
      setInquiryError('Please enter a phone number or email so Management can reply to you.');
      return;
    }
    if (inquiryBody.trim().length < 5) {
      setInquiryError('Please describe how Management can help (at least 5 characters).');
      return;
    }

    const chatSummary =
      includeChatContext && messages.length > 1
        ? messages
            .filter((m) => !m.isError)
            .slice(-6)
            .map((m) => `${m.role === 'user' ? 'User' : 'AI'}: ${m.text.slice(0, 220)}`)
            .join('\n')
        : '';

    setSubmittingInquiry(true);
    try {
      const res = await fetch('/api/contact-management', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          senderName: nameVal,
          senderContact: contactVal,
          topic,
          subject: subject.trim() || undefined,
          message: inquiryBody.trim(),
          chatSummary: chatSummary || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setInquiryError(data.error || 'Could not deliver your message. Please try again.');
        return;
      }

      setInquirySuccess({
        ticketId: data.ticketId || 'SUBMITTED',
        message: data.message || 'Your message has been sent to SACCO Management.',
      });
      setSubject('');
      setInquiryBody('');
      setIncludeChatContext(false);
    } catch {
      setInquiryError('Network error sending your message. Please try again.');
    } finally {
      setSubmittingInquiry(false);
    }
  };

  const hasUserMessages = messages.some((m) => m.role === 'user');

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 print:hidden flex flex-col items-end">
      {/* Floating Drawer */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="SACCO AI Assistant and Contact Management"
          className="mb-3 w-[calc(100vw-2rem)] sm:w-[390px] h-[min(560px,calc(100vh-6rem))] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl dark:shadow-[0_24px_60px_-15px_rgba(2,6,23,0.85)] flex flex-col overflow-hidden text-slate-900 dark:text-slate-100"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2 border-b border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold leading-tight truncate">
                  {brand.shortName || 'SACCO'} Assistant
                </h3>
                <p className="text-[11px] text-slate-400 truncate">
                  AI Help &amp; Management Support
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              className="w-8 h-8 rounded-lg hover:bg-slate-800 flex items-center justify-center text-slate-300 hover:text-white transition shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 p-1.5 gap-1 bg-slate-100 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg font-bold transition ${
                activeTab === 'chat'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-amber-300 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>Ask AI</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setInquiryError(null);
                setActiveTab('contact');
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg font-bold transition ${
                activeTab === 'contact'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-amber-300 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>Contact Management</span>
            </button>
          </div>

          {/* TAB 1: AI CHAT */}
          {activeTab === 'chat' ? (
            <>
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                {messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2 ${
                      m.role === 'user' ? 'flex-row-reverse' : ''
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                        m.role === 'user'
                          ? 'bg-amber-500 text-slate-950'
                          : m.isError
                            ? 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
                            : 'bg-slate-100 dark:bg-slate-800 text-amber-600 dark:text-amber-400 border border-amber-500/25'
                      }`}
                    >
                      {m.role === 'user' ? (
                        <User className="w-3.5 h-3.5" />
                      ) : m.isError ? (
                        <AlertCircle className="w-3.5 h-3.5" />
                      ) : (
                        <Bot className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div
                      className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                        m.role === 'user'
                          ? 'bg-amber-500 text-slate-950 font-medium rounded-tr-none'
                          : m.isError
                            ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/25 rounded-tl-none'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700/80 rounded-tl-none'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                ))}

                {chatLoading && (
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 px-1 py-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
                    <span>Thinking...</span>
                  </div>
                )}

                {!hasUserMessages && (
                  <div className="pt-1 space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                      Quick Questions
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {quickPrompts.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => void sendQuestion(p)}
                          className="text-left text-[11px] font-medium px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-500/15 hover:text-amber-700 dark:hover:text-amber-300 border border-slate-200 dark:border-slate-700 transition"
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div ref={endRef} />
              </div>

              {/* Escalation strip */}
              <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-500 dark:text-slate-400 truncate">
                  Need a human officer?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (hasUserMessages) setIncludeChatContext(true);
                    setActiveTab('contact');
                  }}
                  className="font-bold text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                >
                  <MessageSquare className="w-3 h-3" />
                  <span>Message Management</span>
                </button>
              </div>

              {/* Input */}
              <form
                onSubmit={handleChatSubmit}
                className="p-2.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask about SACCO rules, loans, login..."
                  className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                />
                <button
                  type="submit"
                  disabled={chatLoading || !input.trim()}
                  aria-label="Send message"
                  className="p-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 transition shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          ) : (
            /* TAB 2: CONTACT MANAGEMENT */
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
              {/* Direct Office Contacts */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/75 space-y-1.5 text-[11px]">
                <p className="font-bold text-slate-800 dark:text-slate-100">
                  {brand.name} Office
                </p>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
                  {brand.phone && (
                    <a
                      href={`tel:${brand.phone.replace(/[^+\d]/g, '')}`}
                      className="inline-flex items-center gap-1 hover:text-amber-600 dark:hover:text-amber-400 font-medium"
                    >
                      <Phone className="w-3 h-3 text-emerald-500 shrink-0" />
                      <span>{brand.phone}</span>
                    </a>
                  )}
                  {brand.email && (
                    <a
                      href={`mailto:${brand.email}`}
                      className="inline-flex items-center gap-1 hover:text-amber-600 dark:hover:text-amber-400 font-medium break-all"
                    >
                      <Mail className="w-3 h-3 text-sky-500 shrink-0" />
                      <span>{brand.email}</span>
                    </a>
                  )}
                  {brand.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-amber-500 shrink-0" />
                      <span>{brand.location}</span>
                    </span>
                  )}
                </div>
              </div>

              {inquirySuccess ? (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-2.5">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Message Sent to Management
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {inquirySuccess.message}
                  </p>
                  <button
                    type="button"
                    onClick={() => setInquirySuccess(null)}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:bg-slate-700 transition"
                  >
                    Send Another Message
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitInquiry} className="space-y-2.5 text-xs">
                  {!currentMember && (
                    <>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Your Full Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={senderName}
                          onChange={(e) => setSenderName(e.target.value)}
                          placeholder="e.g. Grace Namuli"
                          className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Phone or Email for Reply *
                        </label>
                        <input
                          type="text"
                          required
                          value={senderContact}
                          onChange={(e) => setSenderContact(e.target.value)}
                          placeholder="+256 7XX XXX XXX or email"
                          className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Topic
                    </label>
                    <select
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    >
                      {TOPICS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Subject (Optional)
                    </label>
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Brief summary"
                      maxLength={120}
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Message to Management *
                    </label>
                    <textarea
                      required
                      rows={3}
                      maxLength={2000}
                      value={inquiryBody}
                      onChange={(e) => setInquiryBody(e.target.value)}
                      placeholder="Describe your question, request, or issue..."
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 resize-none"
                    />
                  </div>

                  {hasUserMessages && (
                    <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeChatContext}
                        onChange={(e) => setIncludeChatContext(e.target.checked)}
                        className="accent-amber-500"
                      />
                      <span>Attach my recent AI chat summary</span>
                    </label>
                  )}

                  {inquiryError && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[11px] text-rose-600 dark:text-rose-300 flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{inquiryError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submittingInquiry}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 font-bold text-xs shadow transition"
                  >
                    {submittingInquiry ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Sending...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Send Message to Management</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {/* Floating Launcher Pill Button */}
      <button
        type="button"
        onClick={() => setOpen(!isOpen)}
        aria-label={isOpen ? 'Close SACCO AI Assistant' : 'Open SACCO AI Assistant & Contact Management'}
        className="group inline-flex items-center gap-2 h-12 px-4 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm shadow-lg shadow-amber-500/25 border border-amber-300/60 transition active:scale-95"
      >
        {isOpen ? (
          <>
            <X className="w-4 h-4" />
            <span>Close</span>
          </>
        ) : (
          <>
            <Sparkles className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">AI Help</span>
          </>
        )}
      </button>
    </div>
  );
};
