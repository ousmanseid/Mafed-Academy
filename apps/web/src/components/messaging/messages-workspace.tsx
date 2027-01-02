'use client';

import { useT } from '@/lib/i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react';
import { showThenRefresh } from '@/lib/client-cache';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

// ------------------------------------------------------------------ types (as the API returns them)

interface Member {
  userId: string;
  name: string;
  label: string;
  lastReadAt: string | null;
}
interface ConversationSummary {
  id: string;
  kind: 'Direct' | 'Group' | string;
  subject: string;
  title: string;
  studentContextId: string | null;
  memberCount: number;
  others: Member[];
  unreadCount: number;
  lastMessage: { body: string; fromMe: boolean; hasAttachment: boolean; createdAt: string } | null;
  lastMessageAt: string;
}
interface Attachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}
interface ThreadMessage {
  id: string;
  senderUserId: string;
  fromMe: boolean;
  body: string;
  createdAt: string;
  attachments: Attachment[];
  seenByAll: boolean;
}
interface Thread {
  conversation: { id: string; kind: string; subject: string; title: string; studentContextId: string | null; members: Member[] };
  hasMore: boolean;
  messages: ThreadMessage[];
}
interface Contact {
  userId: string;
  name: string;
  label: string;
  kind: string;
  studentContextId: string | null;
  studentContextName: string | null;
  username?: string | null;
  code?: string | null;
  detail?: string | null;
}
interface GroupOption {
  preset: 'department' | 'grade' | 'class' | 'staff';
  key: string;
  label: string;
  departmentId?: string;
  gradeId?: string;
  sectionId?: string;
  subjectId?: string;
}

const MAX_CHARS = 4000;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const FILE_TYPES = 'application/pdf,image/jpeg,image/png';

// ------------------------------------------------------------------ helpers

function unwrap<T>(body: any): T {
  if (body && typeof body === 'object' && 'success' in body && 'data' in body) return body.data as T;
  return body as T;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    cache: 'no-store',
    credentials: 'include',
    ...init,
    headers: init?.body ? { 'content-type': 'application/json', ...(init.headers ?? {}) } : init?.headers,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const message = body?.error?.message || body?.message || 'Something went wrong. Try again.';
    throw new Error(String(message));
  }
  return unwrap<T>(body);
}

function timeLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

function readFileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}

// ------------------------------------------------------------------ component

export function MessagesWorkspace() {
  const tr = useT();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const listSeq = useRef(0);
  const threadSeq = useRef(0);
  const activeRef = useRef<string | null>(null);
  activeRef.current = activeId;

  // ---- conversation list
  const loadList = useCallback(async (q: string) => {
    const seq = ++listSeq.current;
    const url = `/api/v1/messaging/conversations${q ? `?q=${encodeURIComponent(q)}` : ''}`;
    try {
      const res = await showThenRefresh<unknown>(
        url,
        (body) => {
          if (seq !== listSeq.current) return;
          const rows = unwrap<ConversationSummary[]>(body);
          setConversations(Array.isArray(rows) ? rows : []);
          setListError(null);
          setListLoading(false);
        },
        { fresh: true, fallbackError: 'Something went wrong. Try again.' },
      );
      if (!res.ok) throw new Error(res.error);
    } catch (err) {
      if (seq === listSeq.current) setListError(tr((err as Error).message));
    } finally {
      if (seq === listSeq.current) setListLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void loadList(search.trim()), search ? 250 : 0);
    return () => clearTimeout(t);
  }, [search, loadList]);

  // ---- open thread
  const markRead = useCallback(async (id: string) => {
    try {
      await api(`/api/v1/messaging/conversations/${id}/read`, { method: 'POST', body: '{}' });
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)));
    } catch {
      // The unread count stays; the next visit marks it read.
    }
  }, []);

  const loadThread = useCallback(
    async (id: string, opts: { quiet?: boolean } = {}) => {
      const seq = ++threadSeq.current;
      if (!opts.quiet) {
        setThreadLoading(true);
        setThreadError(null);
      }
      try {
        const data = await api<Thread>(`/api/v1/messaging/conversations/${id}/messages`);
        if (seq !== threadSeq.current || activeRef.current !== id) return;
        setThread((prev) => {
          // Keep older pages already loaded above the newest page.
          if (opts.quiet && prev && prev.conversation.id === id && prev.messages.length > data.messages.length) {
            const newestIds = new Set(data.messages.map((m) => m.id));
            const older = prev.messages.filter(
              (m) => !newestIds.has(m.id) && (data.messages.length === 0 || m.createdAt < data.messages[0]!.createdAt),
            );
            return { ...data, hasMore: prev.hasMore, messages: [...older, ...data.messages] };
          }
          return data;
        });
        const unreadFromOthers = data.messages.some((m) => !m.fromMe);
        if (unreadFromOthers && typeof document !== 'undefined' && document.visibilityState === 'visible') {
          void markRead(id);
        }
      } catch (err) {
        if (seq === threadSeq.current) setThreadError(tr((err as Error).message));
      } finally {
        if (seq === threadSeq.current) setThreadLoading(false);
      }
    },
    [markRead],
  );

  const openConversation = useCallback(
    (id: string) => {
      setComposing(false);
      setActiveId(id);
      setThread(null);
      void loadThread(id);
    },
    [loadThread],
  );

  const loadOlder = useCallback(async () => {
    if (!thread || thread.messages.length === 0) return;
    const id = thread.conversation.id;
    const before = thread.messages[0]!.createdAt;
    try {
      const data = await api<Thread>(`/api/v1/messaging/conversations/${id}/messages?before=${encodeURIComponent(before)}`);
      if (activeRef.current !== id) return;
      setThread((prev) => (prev ? { ...prev, hasMore: data.hasMore, messages: [...data.messages, ...prev.messages] } : prev));
    } catch (err) {
      setThreadError(tr((err as Error).message));
    }
  }, [thread]);

  // ---- live: a conversation of mine changed (new message, read receipt, new group)
  useRealtimeSync(['messages'], () => {
    void loadList(search.trim());
    if (activeRef.current) void loadThread(activeRef.current, { quiet: true });
  });

  const afterSend = useCallback(
    (conversationId: string) => {
      void loadList(search.trim());
      if (activeRef.current === conversationId) void loadThread(conversationId, { quiet: true });
      else openConversation(conversationId);
    },
    [loadList, loadThread, openConversation, search],
  );

  const active = useMemo(() => conversations.find((c) => c.id === activeId) ?? null, [conversations, activeId]);
  const showDetail = Boolean(activeId) || composing;

  return (
    <div className="max-w-7xl mx-auto pb-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading flex items-center gap-2">
            <MessageSquare className="w-6 h-6 text-stitch-primary" aria-hidden="true" />
            {tr('Messages')}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setComposing(true);
            setActiveId(null);
            setThread(null);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-sm font-semibold hover:opacity-90"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          {tr('New')}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[320px_1fr] gap-4 h-[calc(100vh-13rem)] min-h-[480px]">
        {/* Conversation list */}
        <section
          aria-label={tr('Conversations')}
          className={`${showDetail ? 'hidden md:flex' : 'flex'} flex-col bg-white rounded-2xl border border-slate-200 overflow-hidden`}
        >
          <div className="p-3 border-b border-slate-100">
            <label className="relative block">
              <span className="sr-only">{tr('Search conversations')}</span>
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr('Search people or messages')}
                className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-stitch-primary-200"
              />
            </label>
          </div>
          <div className="flex-1 overflow-y-auto">
            {listLoading ? (
              <div className="p-6 text-center text-xs text-slate-500">{tr('Loading conversations…')}</div>
            ) : listError ? (
              <div className="p-6 text-center text-xs text-stitch-crimson" role="alert">
                {tr(listError)}
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                {search ? tr('No conversations match your search.') : tr('No conversations yet. Press New to start one.')}
              </div>
            ) : (
              <ul>
                {conversations.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => openConversation(c.id)}
                      aria-current={c.id === activeId ? 'true' : undefined}
                      className={`w-full text-left px-3 py-3 flex gap-3 border-b border-slate-50 hover:bg-slate-50 ${
                        c.id === activeId ? 'bg-stitch-primary-50/70' : ''
                      }`}
                    >
                      <span className="w-9 h-9 shrink-0 rounded-full bg-stitch-primary text-white text-xs font-bold flex items-center justify-center">
                        {c.kind === 'Group' ? <Users className="w-4 h-4" aria-hidden="true" /> : initials(c.title)}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="flex items-center justify-between gap-2">
                          <span className={`truncate text-sm ${c.unreadCount > 0 ? 'font-bold text-slate-900' : 'font-semibold text-slate-800'}`}>
                            {tr(c.title)}
                          </span>
                          <span className="text-[10px] text-slate-500 shrink-0">{tr(timeLabel(c.lastMessageAt))}</span>
                        </span>
                        {c.kind === 'Direct' && c.others[0]?.label && (
                          <span className="block text-[10px] text-slate-500 truncate">{tr(c.others[0].label)}</span>
                        )}
                        <span className="flex items-center justify-between gap-2 mt-0.5">
                          <span className="truncate text-xs text-slate-500">
                            {c.lastMessage
                              ? `${c.lastMessage.fromMe ? 'You: ' : ''}${c.lastMessage.body || (c.lastMessage.hasAttachment ? 'Attachment' : '')}`
                              : tr('{0} members', [c.memberCount])}
                          </span>
                          {c.unreadCount > 0 && (
                            <span
                              className="min-w-[1.25rem] h-5 px-1.5 rounded-full bg-stitch-crimson text-white text-[10px] font-bold flex items-center justify-center"
                              aria-label={tr('{0} unread', [c.unreadCount])}
                            >
                              {c.unreadCount}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Thread or new conversation */}
        <section
          aria-label={composing ? tr('New conversation') : tr('Conversation')}
          className={`${showDetail ? 'flex' : 'hidden md:flex'} flex-col bg-white rounded-2xl border border-slate-200 overflow-hidden`}
        >
          {composing ? (
            <NewConversation
              onCancel={() => setComposing(false)}
              onStarted={(conversationId) => {
                setComposing(false);
                afterSend(conversationId);
              }}
            />
          ) : activeId ? (
            <ThreadView
              thread={thread}
              summary={active}
              loading={threadLoading}
              error={threadError}
              onBack={() => {
                setActiveId(null);
                setThread(null);
              }}
              onLoadOlder={loadOlder}
              onSent={() => afterSend(activeId)}
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-500">
              <MessageSquare className="w-10 h-10 text-slate-300 mb-2" aria-hidden="true" />
              <p className="text-sm font-semibold text-slate-700">{tr('Choose a conversation')}</p>
              <p className="text-xs mt-1">{tr('Or press New to write to someone.')}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ thread

function ThreadView({
  thread,
  summary,
  loading,
  error,
  onBack,
  onLoadOlder,
  onSent,
}: {
  thread: Thread | null;
  summary: ConversationSummary | null;
  loading: boolean;
  error: string | null;
  onBack: () => void;
  onLoadOlder: () => void;
  onSent: () => void;
}) {
  const tr = useT();
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const lastId = thread?.messages[thread.messages.length - 1]?.id;
  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ block: 'end' });
  }, [lastId]);

  const conv = thread?.conversation;
  const title = conv?.title ?? summary?.title ?? 'Conversation';
  const names = useMemo(() => new Map((conv?.members ?? []).map((m) => [m.userId, m.name])), [conv]);
  const lastMine = useMemo(() => [...(thread?.messages ?? [])].reverse().find((m) => m.fromMe)?.id, [thread]);

  return (
    <>
      <header className="px-4 py-3 border-b border-slate-100 flex items-center gap-3">
        <button type="button" onClick={onBack} className="md:hidden p-1 rounded-lg hover:bg-slate-100" aria-label={tr('Back to conversations')}>
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-900 truncate">{tr(title)}</h2>
          {conv && (
            <p className="text-[11px] text-slate-500 truncate">
              {conv.kind === 'Group'
                ? tr('{0} members', [conv.members.length])
                : tr(conv.members.find((m) => m.name === title)?.label) || conv.subject}
              {conv.kind === 'Direct' && conv.subject.startsWith('About ') ? ` · ${conv.subject}` : ''}
            </p>
          )}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2 bg-slate-50/60">
        {loading && !thread ? (
          <div className="py-10 text-center text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin inline mr-1" aria-hidden="true" />{' '}{tr('Loading messages…')}
          </div>
        ) : error && !thread ? (
          <div className="py-10 text-center text-xs text-stitch-crimson" role="alert">
            {tr(error)}
          </div>
        ) : thread ? (
          <>
            {thread.hasMore && (
              <div className="text-center">
                <button type="button" onClick={onLoadOlder} className="text-xs font-semibold text-stitch-primary hover:underline">
                  {tr('Show earlier messages')}
                </button>
              </div>
            )}
            {thread.messages.length === 0 && <p className="py-10 text-center text-xs text-slate-500">{tr('No messages yet.')}</p>}
            {thread.messages.map((m) => (
              <div key={m.id} className={`flex ${m.fromMe ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow-xs ${
                    m.fromMe ? 'bg-stitch-primary text-white rounded-br-md' : 'bg-white border border-slate-200 text-slate-800 rounded-bl-md'
                  }`}
                >
                  {!m.fromMe && conv?.kind === 'Group' && (
                    <p className="text-[10px] font-bold text-stitch-primary mb-0.5">{names.get(m.senderUserId) ?? tr('Member')}</p>
                  )}
                  {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                  {m.attachments.map((a) => (
                    <a
                      key={a.id}
                      href={`/api/v1/messaging/attachments/${a.id}`}
                      className={`mt-1 flex items-center gap-1.5 text-xs underline ${m.fromMe ? 'text-white' : 'text-stitch-primary'}`}
                    >
                      <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                      {tr('{0} ({1} KB)', [a.fileName, Math.max(1, Math.round(a.sizeBytes / 1024))])}
                    </a>
                  ))}
                  <p className={`mt-1 text-[10px] flex items-center gap-1 justify-end ${m.fromMe ? 'text-white/75' : 'text-slate-500'}`}>
                    {tr(timeLabel(m.createdAt))}
                    {m.fromMe && m.id === lastMine && (
                      m.seenByAll ? (
                        <span className="inline-flex items-center gap-0.5">
                          <CheckCheck className="w-3 h-3" aria-hidden="true" />{' '}{tr('Seen')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5">
                          <Check className="w-3 h-3" aria-hidden="true" />{' '}{tr('Sent')}
                        </span>
                      )
                    )}
                  </p>
                </div>
              </div>
            ))}
            <div ref={bottomRef} />
          </>
        ) : null}
      </div>

      {conv && <Composer conversationId={conv.id} onSent={onSent} />}
    </>
  );
}

// ------------------------------------------------------------------ composer

function Composer({ conversationId, onSent }: { conversationId: string; onSent: () => void }) {
  const tr = useT();
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const send = async () => {
    const body = text.trim();
    if ((!body && !file) || sending) return;
    setSending(true);
    setError(null);
    try {
      const attachment = file
        ? { originalFilename: file.name, mimeType: file.type, contentBase64: await readFileBase64(file) }
        : undefined;
      await api(`/api/v1/messaging/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body, attachment }),
      });
      setText('');
      setFile(null);
      onSent();
    } catch (err) {
      // What was typed stays, so it can be sent again.
      setError(tr((err as Error).message));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="border-t border-slate-100 p-3">
      {error && (
        <p className="text-xs text-stitch-crimson mb-2" role="alert">
          {tr(error)}
        </p>
      )}
      {file && (
        <div className="mb-2 inline-flex items-center gap-1.5 text-xs bg-slate-100 rounded-lg px-2 py-1">
          <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
          {file.name}
          <button type="button" onClick={() => setFile(null)} aria-label={tr('Remove attachment')} className="hover:text-stitch-crimson">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <input
          ref={fileInput}
          type="file"
          accept={FILE_TYPES}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            e.target.value = '';
            if (f && f.size > MAX_FILE_BYTES) {
              setError(tr('The file is larger than 10 MB.'));
              return;
            }
            setError(null);
            setFile(f);
          }}
        />
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"
          aria-label={tr('Attach a PDF or image')}
        >
          <Paperclip className="w-4 h-4" />
        </button>
        <label className="flex-1">
          <span className="sr-only">{tr('Message')}</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            rows={1}
            placeholder={tr('Write a message')}
            className="w-full resize-none max-h-40 px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-stitch-primary-200"
          />
        </label>
        <button
          type="button"
          onClick={() => void send()}
          disabled={sending || (!text.trim() && !file)}
          className="p-2.5 rounded-xl bg-stitch-primary text-white disabled:opacity-40"
          aria-label={tr('Send')}
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ new conversation / group

/** Who exactly is selected: name, role and the identifiers that tell similar names apart. */
function PickedProfile({ contact }: { contact: Contact }) {
  const tr = useT();
  const rows: Array<[string, string | null | undefined]> = [
    ['Role', contact.label],
    [contact.kind === 'student' ? 'Student ID' : 'Employee ID', contact.code],
    ['User ID', contact.username],
    ['Class', contact.detail],
    ['About', contact.kind === 'staff' ? contact.studentContextName : null],
  ];
  return (
    <div className="rounded-xl border border-stitch-primary/30 bg-stitch-primary-50/40 p-3" aria-label={tr('Selected recipient')}>
      <p className="text-xs font-bold text-slate-900">{contact.name}</p>
      <dl className="mt-1 grid grid-cols-[auto,1fr] gap-x-3 gap-y-0.5 text-[11px]">
        {rows
          .filter(([, v]) => !!v)
          .map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-slate-500">{tr(k)}</dt>
              <dd className="text-slate-800 font-medium break-all">{v}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}

function NewConversation({ onCancel, onStarted }: { onCancel: () => void; onStarted: (conversationId: string) => void }) {
  const tr = useT();
  const [mode, setMode] = useState<'person' | 'group'>('person');
  const [q, setQ] = useState('');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactsLoading, setContactsLoading] = useState(true);
  const [picked, setPicked] = useState<Contact | null>(null);
  const [groupOptions, setGroupOptions] = useState<GroupOption[]>([]);
  const [groupKey, setGroupKey] = useState('');
  const [members, setMembers] = useState<Contact[]>([]);
  const [groupName, setGroupName] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<GroupOption[]>('/api/v1/messaging/group-options')
      .then((rows) => setGroupOptions(Array.isArray(rows) ? rows : []))
      .catch(() => setGroupOptions([]));
  }, []);

  useEffect(() => {
    let live = true;
    setContactsLoading(true);
    const t = setTimeout(() => {
      api<Contact[]>(`/api/v1/messaging/contacts${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`)
        .then((rows) => live && setContacts(Array.isArray(rows) ? rows : []))
        .catch((err) => live && setError(tr((err as Error).message)))
        .finally(() => live && setContactsLoading(false));
    }, q ? 250 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  const group = groupOptions.find((g) => g.key === groupKey) ?? null;
  const canGroup = groupOptions.length > 0;
  const contactKey = (c: Contact) => `${c.userId}:${c.studentContextId ?? ''}`;

  const submit = async () => {
    setSending(true);
    setError(null);
    try {
      if (mode === 'person') {
        if (!picked) throw new Error('Choose who to write to.');
        if (!text.trim()) throw new Error('Write a message.');
        const res = await api<{ conversationId: string }>('/api/v1/messaging/conversations', {
          method: 'POST',
          body: JSON.stringify({ recipientUserId: picked.userId, studentContextId: picked.studentContextId, body: text.trim() }),
        });
        onStarted(res.conversationId);
      } else {
        if (!group) throw new Error('Choose a group.');
        const res = await api<{ conversationId: string }>('/api/v1/messaging/groups', {
          method: 'POST',
          body: JSON.stringify({
            preset: group.preset,
            departmentId: group.departmentId,
            gradeId: group.gradeId,
            sectionId: group.sectionId,
            subjectId: group.subjectId,
            memberUserIds: group.preset === 'staff' ? members.map((m) => m.userId) : undefined,
            subject: group.preset === 'staff' ? groupName.trim() : undefined,
            body: text.trim() || undefined,
          }),
        });
        onStarted(res.conversationId);
      }
    } catch (err) {
      setError(tr((err as Error).message));
    } finally {
      setSending(false);
    }
  };

  const contactList = (onPick: (c: Contact) => void, isPicked: (c: Contact) => boolean, filter?: (c: Contact) => boolean) => (
    <div className="border border-slate-200 rounded-xl max-h-64 overflow-y-auto">
      {contactsLoading ? (
        <p className="p-3 text-xs text-slate-500">{tr('Loading…')}</p>
      ) : contacts.filter(filter ?? (() => true)).length === 0 ? (
        <p className="p-3 text-xs text-slate-500">{q ? tr('Nobody you can message matches this search.') : tr('Nobody to show.')}</p>
      ) : (
        <ul>
          {contacts.filter(filter ?? (() => true)).map((c) => (
            <li key={contactKey(c)}>
              <button
                type="button"
                onClick={() => onPick(c)}
                aria-pressed={isPicked(c)}
                className={`w-full text-left px-3 py-2 flex items-center gap-2 text-sm hover:bg-slate-50 ${isPicked(c) ? 'bg-stitch-primary-50' : ''}`}
              >
                <span className="w-7 h-7 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold flex items-center justify-center">
                  {initials(c.name)}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block truncate font-semibold text-slate-800">{c.name}</span>
                  <span className="block truncate text-[11px] text-slate-500">
                    {tr(c.label)}
                    {c.studentContextName && c.kind === 'staff' ? tr(' · about {0}', [c.studentContextName]) : ''}
                  </span>
                  {(c.code || c.username || c.detail) && (
                    <span className="block truncate text-[10px] text-slate-500 font-mono">
                      {[c.code ? `ID ${c.code}` : null, c.username ? `@${c.username}` : null, c.detail].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </span>
                {isPicked(c) && <Check className="w-4 h-4 text-stitch-primary" aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-900">{tr('New conversation')}</h2>
        <button type="button" onClick={onCancel} className="p-1 rounded-lg hover:bg-slate-100" aria-label={tr('Close')}>
          <X className="w-4 h-4" />
        </button>
      </div>

      {canGroup && (
        <div className="inline-flex rounded-xl border border-slate-200 p-0.5 text-xs font-semibold" role="tablist">
          {(['person', 'group'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`px-3 py-1.5 rounded-lg ${mode === m ? 'bg-stitch-primary text-white' : 'text-slate-600'}`}
            >
              {m === 'person' ? tr('Person') : tr('Group')}
            </button>
          ))}
        </div>
      )}

      {mode === 'group' ? (
        <div className="space-y-3">
          <label className="block text-xs font-semibold text-slate-700">
            {tr('Group')}
            <select
              value={groupKey}
              onChange={(e) => setGroupKey(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm rounded-xl border border-slate-200"
            >
              <option value="">{tr('Choose…')}</option>
              {groupOptions.map((g) => (
                <option key={g.key} value={g.key}>
                  {tr(g.label)}
                </option>
              ))}
            </select>
          </label>
          {group?.preset === 'staff' && (
            <>
              <label className="block text-xs font-semibold text-slate-700">
                {tr('Group name')}
                <input
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value.slice(0, 160))}
                  className="mt-1 w-full px-3 py-2 text-sm rounded-xl border border-slate-200"
                />
              </label>
              <SearchBox value={q} onChange={setQ} />
              {contactList(
                (c) =>
                  setMembers((prev) => (prev.some((m) => m.userId === c.userId) ? prev.filter((m) => m.userId !== c.userId) : [...prev, c])),
                (c) => members.some((m) => m.userId === c.userId),
                (c) => c.kind === 'staff',
              )}
              <p className="text-[11px] text-slate-500">{tr('{0} chosen. Staff groups include staff members only.', [members.length])}</p>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <SearchBox value={q} onChange={setQ} />
          {contactList(
            (c) => setPicked(c),
            (c) => picked !== null && contactKey(picked) === contactKey(c),
          )}
          {picked && <PickedProfile contact={picked} />}
        </div>
      )}

      <label className="block text-xs font-semibold text-slate-700">
        {tr('Message{0}', [mode === 'group' ? tr(' (optional)') : ''])}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
          rows={4}
          className="mt-1 w-full px-3 py-2 text-sm rounded-xl border border-slate-200"
        />
      </label>
      {error && (
        <p className="text-xs text-stitch-crimson" role="alert">
          {tr(error)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-3.5 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100">
          {tr('Cancel')}
        </button>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={sending}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-sm font-semibold disabled:opacity-50"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Send className="w-4 h-4" aria-hidden="true" />}
          {mode === 'group' ? tr('Open group') : tr('Send')}
        </button>
      </div>
    </div>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const tr = useT();
  return (
    <label className="relative block">
      <span className="sr-only">{tr('Search people')}</span>
      <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={tr('Search by name or User ID')}
        className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-stitch-primary-200"
      />
    </label>
  );
}
