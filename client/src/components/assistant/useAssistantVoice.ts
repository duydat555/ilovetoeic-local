import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVoiceSession } from '@/hooks/useVoiceSession';
import type { VoiceSummaryData } from '@/hooks/voiceReducer';
import { loadVoiceSettings, saveVoiceSettings, type VoiceSettings } from '@/services/ai';
import { buildSummaryCard, type VoiceSummaryCardData } from './voiceHelpers';

export interface FinishedVoice {
  conversationId: string | null;
  card: VoiceSummaryCardData;
}

/** Voice mode for the assistant chat: settings, the live session, and what to do when the review arrives. */
export const useAssistantVoice = (opts: {
  conversationId: string | null;
  onFinished: (result: FinishedVoice) => void;
}) => {
  const [settings, setSettings] = useState<VoiceSettings>(() => {
    const saved = loadVoiceSettings();
    // The roleplay scenarios belonged to the Speaking Hub.
    return saved.mode === 'roleplay' ? { ...saved, mode: 'assistant', scenario: undefined } : saved;
  });
  const session = useVoiceSession(settings);
  const startedAt = useRef(0);
  const handled = useRef<VoiceSummaryData | null>(null);
  const onFinishedRef = useRef(opts.onFinished);
  onFinishedRef.current = opts.onFinished;
  const conversationRef = useRef(opts.conversationId);
  conversationRef.current = opts.conversationId;

  const changeSettings = useCallback((next: VoiceSettings) => {
    setSettings(next);
    saveVoiceSettings(next);
  }, []);

  const open = useCallback(() => {
    startedAt.current = Date.now();
    const { conversation_id: _cid, ...clean } = settings;
    // `conversation_id` makes the spoken turns join the chat that is open; without one the server makes a new chat.
    void session.start(conversationRef.current ? { ...clean, conversation_id: conversationRef.current } : clean);
  }, [session, settings]);

  const { state, leave } = session;
  useEffect(() => {
    if (state.phase !== 'summary' || !state.summary || handled.current === state.summary) return;
    handled.current = state.summary;
    const s = state.summary;
    const card = buildSummaryCard(
      { durationSeconds: s.durationSeconds, turns: s.turns, available: s.available, mistakes: s.mistakes, newWords: s.newWords, tip: s.tip },
      state.entries,
      Math.round((Date.now() - startedAt.current) / 1000),
    );
    onFinishedRef.current({ conversationId: s.conversationId, card });
    leave();
  }, [state.phase, state.summary, state.entries, leave]);

  const overlayOpen = state.phase === 'connecting' || state.phase === 'live' || state.phase === 'ending' || state.phase === 'error';

  /** End the call. When nothing was said there is no review to wait for, so the screen simply closes. */
  const finish = useCallback(() => { session.end(); }, [session]);

  return useMemo(() => ({ ...session, settings, changeSettings, open, finish, overlayOpen }), [session, settings, changeSettings, open, finish, overlayOpen]);
};
