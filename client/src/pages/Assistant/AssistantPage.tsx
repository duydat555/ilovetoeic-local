import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'framer-motion';
import { Bot, PanelLeft, SquarePen } from 'lucide-react';
import { BoneyardSkeleton } from '@/components/common/BoneyardSkeleton';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Composer, MAX_MESSAGE } from '@/components/assistant/Composer';
import { ConversationList } from '@/components/assistant/ConversationList';
import { EmptyState } from '@/components/assistant/EmptyState';
import { MessageView } from '@/components/assistant/MessageView';
import { VoiceModeOverlay } from '@/components/assistant/VoiceModeOverlay';
import { VoiceSummaryCard } from '@/components/assistant/VoiceSummaryCard';
import { useAssistantVoice, type FinishedVoice } from '@/components/assistant/useAssistantVoice';
import type { VoiceSummaryCardData } from '@/components/assistant/voiceHelpers';
import type { ChatMessage } from '@/components/assistant/types';
import { useAuth } from '@/context/AuthContext';
import { assistantService, ChatHttpError, type ChatEvent, type ConversationSummary } from '@/services/assistant';

let counter = 0;
const uid = () => `m${Date.now().toString(36)}${(counter++).toString(36)}`;

const friendlyError = (e: unknown): string => {
  if (e instanceof ChatHttpError) {
    if (e.status === 429) return 'Bạn đang có một câu trả lời đang chạy, hãy đợi một chút.';
    if (e.status === 404) return 'Không tìm thấy cuộc trò chuyện này, hãy bắt đầu một cuộc mới.';
    if (e.status === 403) return 'Tính năng này hiện chưa mở cho tài khoản của bạn.';
    if (e.status === 503) return 'Trợ lý đang tạm nghỉ, hãy thử lại sau ít phút.';
    if (e.status === 0 || e.status >= 500) return 'Trợ lý chưa trả lời được, hãy thử lại.';
    return e.message || 'Chưa gửi được câu hỏi, hãy thử lại.';
  }
  return 'Mất kết nối, hãy thử lại.';
};

const AssistantPage: React.FC = () => {
  const { user } = useAuth();
  const firstName = (user?.name || '').trim().split(/\s+/).pop() || '';

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [draft, setDraft] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  // Recap of the last spoken conversation: shown after the first `after` messages, only on this screen.
  const [voiceSummary, setVoiceSummary] = useState<{ card: VoiceSummaryCardData; after: number } | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const streamingRef = useRef(false);
  const openRequest = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);

  useEffect(() => { activeIdRef.current = activeId; }, [activeId]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  const loadList = useCallback(async () => {
    setListError('');
    try { setConversations(await assistantService.list()); }
    catch { setListError('Chưa tải được danh sách.'); }
    finally { setListLoading(false); }
  }, []);

  useEffect(() => { void loadList(); return () => abortRef.current?.abort(); }, [loadList]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && nearBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages, opening, voiceSummary]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (el) nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  const patchMessage = useCallback((id: string, patch: (m: ChatMessage) => ChatMessage) => {
    setMessages((list) => list.map((m) => (m.id === id ? patch(m) : m)));
  }, []);

  const runStream = useCallback(async (text: string, assistantId: string) => {
    const controller = new AbortController();
    abortRef.current = controller;
    streamingRef.current = true;
    setStreaming(true);
    let failed = false;
    const onEvent = (ev: ChatEvent) => {
      switch (ev.type) {
        case 'meta':
          activeIdRef.current = ev.conversationId;
          setActiveId(ev.conversationId);
          setConversations((list) => (list.some((c) => c.id === ev.conversationId)
            ? list.map((c) => (c.id === ev.conversationId ? { ...c, title: ev.title || c.title } : c))
            : [{ id: ev.conversationId, title: ev.title, turns: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, ...list]));
          patchMessage(assistantId, (m) => ({ ...m, sources: ev.sources ?? [] }));
          break;
        case 'delta':
          patchMessage(assistantId, (m) => ({ ...m, content: m.content + ev.text }));
          break;
        case 'status':
          if (ev.stage === 'planning') patchMessage(assistantId, (m) => ({ ...m, planningSince: Date.now() }));
          break;
        case 'plan':
          patchMessage(assistantId, (m) => ({ ...m, planningSince: null, plan: ev.plan, planState: 'open' }));
          break;
        case 'error':
          failed = true;
          patchMessage(assistantId, (m) => ({ ...m, planningSince: null, error: ev.message || 'Trợ lý chưa trả lời được, hãy thử lại.' }));
          break;
        default:
          break;
      }
    };
    try {
      await assistantService.streamChat({ conversationId: activeIdRef.current, message: text, signal: controller.signal, onEvent });
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') {
        failed = false;
      } else {
        failed = true;
        patchMessage(assistantId, (m) => ({ ...m, planningSince: null, error: friendlyError(e) }));
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      streamingRef.current = false;
      setStreaming(false);
      setMessages((list) => list
        .map((m) => (m.id === assistantId ? { ...m, streaming: false, planningSince: null } : m))
        .filter((m) => !(m.id === assistantId && !m.content && !m.error && !m.plan)));
      void failed;
      void loadList();
    }
  }, [loadList, patchMessage]);

  const send = useCallback((raw: string, opts?: { regenerate?: boolean }) => {
    const text = raw.trim().slice(0, MAX_MESSAGE);
    if (!text || streamingRef.current) return;
    const assistantId = uid();
    nearBottom.current = true;
    setMessages((list) => {
      const base = opts?.regenerate && list.length && list[list.length - 1].role === 'assistant' ? list.slice(0, -1) : list;
      const withUser = opts?.regenerate ? base : [...base, { id: uid(), role: 'user' as const, content: text }];
      return [...withUser, { id: assistantId, role: 'assistant' as const, content: '', streaming: true }];
    });
    setDraft('');
    void runStream(text, assistantId);
  }, [runStream]);

  const regenerate = () => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser) send(lastUser.content, { regenerate: true });
  };

  const stop = () => abortRef.current?.abort();

  const startNew = () => {
    abortRef.current?.abort();
    openRequest.current++;
    activeIdRef.current = null;
    setActiveId(null);
    setMessages([]);
    setVoiceSummary(null);
    setOpening(false);
    setOpenError('');
    setSheetOpen(false);
  };

  const openConversation = async (id: string) => {
    setSheetOpen(false);
    if (id === activeIdRef.current && !openError) return;
    abortRef.current?.abort();
    const req = ++openRequest.current;
    activeIdRef.current = id;
    setActiveId(id);
    setMessages([]);
    setVoiceSummary(null);
    setOpenError('');
    setOpening(true);
    nearBottom.current = true;
    try {
      const detail = await assistantService.get(id);
      if (req !== openRequest.current) return;
      setMessages(detail.messages.map((m) => ({ id: uid(), role: m.role, content: m.content })));
    } catch {
      if (req !== openRequest.current) return;
      setOpenError('Chưa mở được cuộc trò chuyện này.');
    } finally {
      if (req === openRequest.current) setOpening(false);
    }
  };

  const rename = async (id: string, title: string) => {
    const res = await assistantService.rename(id, title);
    setConversations((list) => list.map((c) => (c.id === id ? { ...c, title: res.title } : c)));
  };

  const remove = async (id: string) => {
    await assistantService.remove(id);
    setConversations((list) => list.filter((c) => c.id !== id));
    if (id === activeIdRef.current) startNew();
  };

  const onVoiceFinished = useCallback(async ({ conversationId, card }: FinishedVoice) => {
    nearBottom.current = true;
    const req = ++openRequest.current;
    if (conversationId) {
      activeIdRef.current = conversationId;
      setActiveId(conversationId);
      try {
        // The spoken turns were saved as chat messages: load them so they read like any other turn.
        const detail = await assistantService.get(conversationId);
        if (req !== openRequest.current) return;
        const loaded = detail.messages.map((m) => ({ id: uid(), role: m.role, content: m.content }));
        setMessages(loaded);
        setOpenError('');
        setVoiceSummary({ card, after: loaded.length });
      } catch {
        if (req !== openRequest.current) return;
        setVoiceSummary({ card, after: messagesRef.current.length });
      }
      void loadList();
    } else {
      setVoiceSummary({ card, after: messagesRef.current.length });
    }
  }, [loadList]);

  const voice = useAssistantVoice({ conversationId: activeId, onFinished: (r) => void onVoiceFinished(r) });

  const activeTitle = conversations.find((c) => c.id === activeId)?.title;
  const lastAssistantIndex = (() => { for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'assistant') return i; return -1; })();

  const list = (
    <ConversationList
      items={conversations} loading={listLoading} error={listError} activeId={activeId}
      onSelect={(id) => void openConversation(id)} onNew={startNew} onRename={rename} onDelete={remove}
      onRetry={() => { setListLoading(true); void loadList(); }}
    />
  );

  return (
    <div className="flex h-[calc(100dvh-5.25rem)] min-h-[28rem] w-full overflow-hidden rounded-3xl border border-line bg-surface text-content sm:h-[calc(100dvh-6.75rem)] md:h-[calc(100dvh-7.25rem)]">
      <aside className="hidden w-72 shrink-0 border-r border-line bg-canvas/60 md:block" aria-label="Lịch sử trò chuyện">{list}</aside>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="left" className="p-0">
          <SheetTitle className="px-5 pb-1 pt-5 text-base font-black">Trợ lý tiếng Anh</SheetTitle>
          <SheetDescription className="sr-only">Chọn hoặc tạo cuộc trò chuyện</SheetDescription>
          <div className="min-h-0 flex-1">{list}</div>
        </SheetContent>
      </Sheet>

      <section className="flex min-w-0 flex-1 flex-col" aria-label="Trò chuyện với trợ lý">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3 sm:px-5">
          <button type="button" onClick={() => setSheetOpen(true)} aria-label="Mở danh sách trò chuyện" className="grid size-9 place-items-center rounded-xl text-content-muted transition hover:bg-surface-elevated hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden">
            <PanelLeft className="size-5" />
          </button>
          <span className="hidden size-8 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300 sm:grid" aria-hidden="true"><Bot className="size-4" /></span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-black leading-tight sm:text-base">{activeTitle || 'Trợ lý tiếng Anh'}</h1>
            {activeTitle && <p className="truncate text-[11px] font-semibold text-content-muted">Trợ lý tiếng Anh</p>}
          </div>
          <button type="button" onClick={startNew} aria-label="Cuộc trò chuyện mới" className="grid size-9 place-items-center rounded-xl text-content-muted transition hover:bg-surface-elevated hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden">
            <SquarePen className="size-5" />
          </button>
        </header>

        <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-5 sm:px-6">
          {opening ? (
            <div className="mx-auto max-w-3xl space-y-4" role="status" aria-label="Đang mở cuộc trò chuyện">
              <BoneyardSkeleton variant="row" count={3} height={72} name="assistant-open" />
            </div>
          ) : openError ? (
            <div className="mx-auto max-w-md py-16 text-center">
              <p className="text-sm font-semibold text-content-muted">{openError}</p>
              <button type="button" onClick={() => activeId && void openConversation(activeId)} className="mt-3 text-sm font-bold text-brand-700 hover:underline dark:text-brand-300">Thử lại</button>
            </div>
          ) : messages.length === 0 && !voiceSummary ? (
            <EmptyState onPick={(t) => send(t)} name={firstName} />
          ) : (
            <div className="mx-auto w-full max-w-3xl space-y-6" aria-live="polite" aria-relevant="additions text">
              {messages.map((m, i) => (
                <React.Fragment key={m.id}>
                  <MessageView
                    message={m} isLast={i === lastAssistantIndex && i === messages.length - 1 && !voiceSummary} busy={streaming}
                    onRegenerate={regenerate}
                    onPlanState={(id, s) => patchMessage(id, (x) => ({ ...x, planState: s }))}
                  />
                  {voiceSummary && voiceSummary.after === i + 1 && i < messages.length - 1 && (
                    <VoiceSummaryCard data={voiceSummary.card} onContinue={voice.open} continueDisabled={streaming} />
                  )}
                </React.Fragment>
              ))}
              {voiceSummary && voiceSummary.after >= messages.length && (
                <VoiceSummaryCard data={voiceSummary.card} onContinue={voice.open} continueDisabled={streaming} />
              )}
            </div>
          )}
        </div>

        <Composer value={draft} onChange={setDraft} onSend={() => send(draft)} onStop={stop} streaming={streaming} autoFocusKey={activeId} onVoiceMode={voice.open} voiceDisabled={streaming || opening} />
      </section>

      {createPortal(<AnimatePresence>
        {voice.overlayOpen && (
          <VoiceModeOverlay
            key="voice-mode"
            state={voice.state} settings={voice.settings} getLevel={voice.getLevel}
            onSettingsChange={voice.changeSettings}
            onToggleMute={() => voice.setMuted(!voice.state.muted)}
            onEnd={voice.finish}
            onRetry={() => { voice.leave(); voice.open(); }}
            onClose={voice.leave}
          />
        )}
      </AnimatePresence>, document.body)}
    </div>
  );
};

export default AssistantPage;
