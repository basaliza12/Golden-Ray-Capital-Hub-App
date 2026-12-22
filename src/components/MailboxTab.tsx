import React, { useState } from 'react';
import { InternalMessage, Member } from '../types';
import { Mail, Send, Inbox, Plus, Reply, Printer } from 'lucide-react';
import { formatLastSeenOnline } from '../utils/presenceFormat';
import { OfficialPrintPreviewModal, type OfficialPrintableDocument } from './OfficialPrintPreviewModal';

interface MailboxTabProps {
  messages: InternalMessage[];
  currentMember: Member;
  members: Member[];
  isCommittee: boolean;
  onSendMessage: (msg: InternalMessage) => void;
  onMarkRead: (id: string) => void;
}

export const MailboxTab: React.FC<MailboxTabProps> = ({
  messages,
  currentMember,
  members,
  isCommittee,
  onSendMessage,
  onMarkRead,
}) => {
  const [activeView, setActiveView] = useState<'inbox' | 'sent' | 'compose'>('inbox');
  const [recipientId, setRecipientId] = useState('ALL_COMMITTEE');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<InternalMessage['category']>('General');
  const [selectedMsg, setSelectedMsg] = useState<InternalMessage | null>(null);
  const [printableDoc, setPrintableDoc] = useState<OfficialPrintableDocument | null>(null);

  const inboxMessages = messages.filter(
    (m) => m.recipientId === currentMember.id || (m.recipientId === 'ALL_COMMITTEE' && isCommittee)
  );
  const sentMessages = messages.filter((m) => m.senderId === currentMember.id);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject || !body) return;

    const recipientName =
      recipientId === 'ALL_COMMITTEE'
        ? 'Leadership Committee Officers'
        : members.find((m) => m.id === recipientId)?.name || 'Member';

    const newMsg: InternalMessage = {
      id: `MSG-${Date.now().toString().slice(-4)}`,
      senderId: currentMember.id,
      senderName: currentMember.name,
      recipientId,
      recipientName,
      subject,
      body,
      date: new Date().toISOString().split('T')[0],
      read: false,
      category,
    };

    onSendMessage(newMsg);
    setSubject('');
    setBody('');
    setActiveView('sent');
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
            <Mail className="w-6 h-6 mr-2 text-amber-500" />
            Member Internal Mailbox &amp; Secure Messaging
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Official internal communication channel for members, leadership committee inquiries, loan discussions, and welfare requests.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveView('compose')}
          className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm shadow-md flex items-center space-x-1.5 transition"
        >
          <Plus className="w-4 h-4" />
          <span>Compose Message</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Sidebar Navigation */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 space-y-2 h-max">
          <button
            type="button"
            onClick={() => {
              setActiveView('inbox');
              setSelectedMsg(null);
            }}
            className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition ${
              activeView === 'inbox' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <div className="flex items-center space-x-2">
              <Inbox className="w-4 h-4" />
              <span>Inbox</span>
            </div>
            <span className="bg-slate-900/10 dark:bg-white/10 px-2 py-0.5 rounded-full text-xs font-bold">
              {inboxMessages.filter((m) => !m.read).length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveView('sent');
              setSelectedMsg(null);
            }}
            className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition ${
              activeView === 'sent' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <div className="flex items-center space-x-2">
              <Send className="w-4 h-4" />
              <span>Sent Messages</span>
            </div>
            <span className="text-xs">{sentMessages.length}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveView('compose');
              setSelectedMsg(null);
            }}
            className={`w-full flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition ${
              activeView === 'compose' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>New Message</span>
          </button>
        </div>

        {/* Main Mail Area */}
        <div className="lg:col-span-3 bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-6">
          {activeView === 'compose' ? (
            <div className="space-y-4">
              <h3 className="font-bold text-slate-900 dark:text-white text-base border-b border-slate-100 dark:border-slate-800 pb-3">
                New Internal Message
              </h3>
              <form onSubmit={handleSend} className="space-y-4 text-xs sm:text-sm">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Recipient *</label>
                  <select
                    value={recipientId}
                    onChange={(e) => setRecipientId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  >
                    <option value="ALL_COMMITTEE">All Leadership Committee Officers (Chairperson, Secretary, Treasurer)</option>
                    {members
                      .filter((m) => m.id !== currentMember.id)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.role}) — {formatLastSeenOnline(m.lastSeenAt, m.isOnline)}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as InternalMessage['category'])}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  >
                    <option value="General">General Inquiry</option>
                    <option value="Loan Inquiry">Loan Inquiry &amp; Guarantor</option>
                    <option value="Welfare">Welfare Support</option>
                    <option value="Committee Notice">Committee Notice</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Subject *</label>
                  <input
                    type="text"
                    required
                    placeholder="Subject of your message..."
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Message Body *</label>
                  <textarea
                    rows={5}
                    required
                    placeholder="Type your confidential internal message here..."
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div className="flex justify-end space-x-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveView('inbox')}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow"
                  >
                    Send Internal Message
                  </button>
                </div>
              </form>
            </div>
          ) : selectedMsg ? (
            <div className="space-y-4">
              <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/10 text-amber-500">
                    {selectedMsg.category || 'General'}
                  </span>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-1">{selectedMsg.subject}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMsg(null)}
                  className="text-xs font-semibold text-amber-500 hover:underline"
                >
                  ← Back to List
                </button>
              </div>
              <div className="flex items-center space-x-3 text-xs text-slate-500 py-1">
                <span className="font-bold text-slate-900 dark:text-white">From: {selectedMsg.senderName}</span>
                <span>•</span>
                <span>To: {selectedMsg.recipientName}</span>
                <span>•</span>
                <span>{selectedMsg.date}</span>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                {selectedMsg.body}
              </div>
              <div className="pt-2 flex flex-wrap items-center gap-2">
                {selectedMsg.receiptSummary && (
                  <button
                    type="button"
                    onClick={() =>
                      setPrintableDoc({
                        type: 'application_receipt',
                        summary: selectedMsg.receiptSummary!,
                        receiptRef: selectedMsg.receiptNumber || selectedMsg.receiptSummary!.receiptNumber,
                      })
                    }
                    className="inline-flex items-center space-x-1.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs shadow"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>View / Print Official Receipt ({selectedMsg.receiptNumber || selectedMsg.receiptSummary.receiptNumber})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setRecipientId(selectedMsg.senderId);
                    setSubject(`Re: ${selectedMsg.subject}`);
                    setActiveView('compose');
                  }}
                  className="inline-flex items-center space-x-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs shadow"
                >
                  <Reply className="w-3.5 h-3.5" />
                  <span>Reply</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <h3 className="font-bold text-slate-900 dark:text-white text-base border-b border-slate-100 dark:border-slate-800 pb-3">
                {activeView === 'inbox' ? 'Inbox Messages' : 'Sent Messages'} ({activeView === 'inbox' ? inboxMessages.length : sentMessages.length})
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(activeView === 'inbox' ? inboxMessages : sentMessages).length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-400">No messages found in this folder.</p>
                ) : (
                  (activeView === 'inbox' ? inboxMessages : sentMessages).map((msg) => (
                    <div
                      key={msg.id}
                      onClick={() => {
                        setSelectedMsg(msg);
                        if (!msg.read && activeView === 'inbox') onMarkRead(msg.id);
                      }}
                      className={`p-4 rounded-xl cursor-pointer transition flex items-center justify-between border ${
                        !msg.read && activeView === 'inbox'
                          ? 'bg-amber-500/10 font-bold border-amber-500/35'
                          : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="text-xs text-amber-600 dark:text-amber-400 font-mono">{msg.id}</span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">· {msg.date}</span>
                        </div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">{msg.subject}</h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                          {activeView === 'inbox' ? `From: ${msg.senderName}` : `To: ${msg.recipientName}`} — {msg.body}
                        </p>
                      </div>
                      {!msg.read && activeView === 'inbox' && (
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" aria-label="Unread message" />
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <OfficialPrintPreviewModal
        document={printableDoc}
        members={members}
        onClose={() => setPrintableDoc(null)}
      />
    </div>
  );
};
