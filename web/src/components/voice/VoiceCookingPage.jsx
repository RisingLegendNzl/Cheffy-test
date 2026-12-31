// web/src/components/voice/VoiceCookingPage.jsx
// =============================================================================
// VoiceCookingPage — Full-screen voice-guided cooking experience
//
// [FIX v2.1] All local imports include explicit .jsx extensions to prevent
// Rollup resolution failures on Vercel's case-sensitive Linux filesystem.
// macOS resolves ./TranscriptPanel → TranscriptPanel.jsx silently,
// but Linux does NOT.
//
// [FIX v2.2] Body scroll lock cleanup is now bulletproof:
//   - handleClose uses try/finally so onClose() ALWAYS fires even if
//     disconnect() throws or never resolves (with a 3s timeout).
//   - useEffect cleanup also resets documentElement overflow as a safety net.
//   - Prevents the "permanently un-scrollable app" bug.
//
// [FIX v3.0] Removed body scroll lock entirely for mobile compatibility.
//   - The component already uses position:fixed inset:0 as a full-screen
//     overlay, which naturally prevents interaction with content behind it.
//   - The previous body scroll lock (position:fixed + overflow:hidden on
//     document.body) was PREVENTING mobile users from scrolling WITHIN the
//     voice cooking page itself, because iOS/Android treat body-level
//     position:fixed + overflow:hidden as a global scroll kill.
//   - The internal scrollable container (overflowY:'auto' with
//     WebkitOverflowScrolling:'touch') now works correctly on mobile.
//   - Scroll position save/restore on close is handled via a ref instead
//     of body manipulation, so the user returns to their previous position
//     when voice cooking is dismissed.
//   - Desktop behavior is completely unchanged since the overlay already
//     covered the full viewport.
// =============================================================================

import React, { useCallback, useMemo, useEffect, useRef, useState } from 'react';
import { useElevenLabsConversation } from '../../hooks/useElevenLabsConversation.js';
import {
  DEMO_RECIPE,
  buildAgentSystemPrompt,
  buildFirstMessage,
} from '../../lib/recipe.js';
import { COOKING_VOICES, DEFAULT_VOICE_ID } from '../../lib/voiceConfig.js';

import TranscriptPanel from './TranscriptPanel.jsx';
import { Cheffy } from '../../prep/brand.jsx';
import { Icon, Snap } from '../../prep/pieces.jsx';
import { useLeave } from '../../prep/motion.jsx';

const STATUS = {
  idle: { label: 'Ready to cook', dot: '#b9c4cb' },
  connecting: { label: 'Connecting…', dot: '#f2c521' },
  connected: { label: 'Listening…', dot: '#5fd397' },
  error: { label: 'Connection lost', dot: '#ff8e80' },
};

// =============================================================================
// Main Component
// =============================================================================
const VoiceCookingPage = ({ meal: mealProp, onClose }) => {
  const meal = mealProp || DEMO_RECIPE;

  const [selectedVoiceId, setSelectedVoiceId] = useState(DEFAULT_VOICE_ID);

  const systemPrompt = useMemo(() => buildAgentSystemPrompt(meal), [meal]);
  const firstMessage = useMemo(() => buildFirstMessage(meal), [meal]);

  const {
    connect,
    disconnect,
    status,
    isSpeaking,
    transcript,
    error,
  } = useElevenLabsConversation({ systemPrompt, firstMessage, voiceId: selectedVoiceId });

  // [FIX v3.0] Save scroll position on mount so we can restore it on close.
  // NO body scroll lock — the fixed overlay already covers the viewport and
  // prevents interaction with background content. Locking body scroll was
  // killing mobile scroll entirely (including within this overlay).
  const savedScrollY = useRef(window.scrollY);

  useEffect(() => {
    savedScrollY.current = window.scrollY;

    return () => {
      // Safety net: if any other component left stale body styles, clean them.
      // This does NOT set them — it only clears residual state.
      const body = document.body;
      const html = document.documentElement;
      if (body.style.position === 'fixed' && !document.querySelector('[data-scroll-lock]')) {
        body.style.position = '';
        body.style.top = '';
        body.style.width = '';
        body.style.overflow = '';
        body.style.height = '';
        html.style.overflow = '';
        window.scrollTo(0, savedScrollY.current);
      }
    };
  }, []);

  // [FIX v2.2] Bulletproof close handler — onClose() ALWAYS fires
  const handleClose = useCallback(async () => {
    if (status === 'connected' || status === 'connecting') {
      try {
        // Race disconnect against a timeout so we never hang forever
        await Promise.race([
          disconnect(),
          new Promise((resolve) => setTimeout(resolve, 3000)),
        ]);
      } catch {
        // Swallow disconnect errors — closing the UI is more important
      }
    }
    onClose?.();
  }, [status, disconnect, onClose]);

  const handleStartCooking = useCallback(() => {
    connect();
  }, [connect]);

  const handleEndSession = useCallback(() => {
    disconnect();
  }, [disconnect]);

  const handleTryAgain = useCallback(() => {
    connect();
  }, [connect]);

  const root = useRef(null);
  useLeave(root, { to: { transform: 'translateY(100%)' }, ms: 340 });
  const isIdle = status === 'idle';
  const isConnected = status === 'connected';
  const isError = status === 'error';
  const isConnecting = status === 'connecting';
  const now = STATUS[status] || STATUS.idle;

  return (
    <div ref={root} className="ps-voice ps-bench" role="dialog" aria-modal="true" aria-label="Hands-free cooking">
      <div className="ps-sheet-head" style={{ justifyContent: 'space-between' }}>
        <span className="ps-status" role="status" style={{ '--dot': now.dot }}>{isConnected && isSpeaking ? 'Cheffy is talking…' : now.label}</span>
        <Snap icon="close" label="Close hands-free cooking" onClick={handleClose} />
      </div>

      <div className="ps-voice-scroll">
        <div className="ps-screen" style={{ gap: 20 }}>
          <div className={`ps-voice-who ${isConnected && isSpeaking ? 'is-talking' : ''}`}>
            <Cheffy size={190} lifting={isConnecting} />
            <h1 className="ps-title" style={{ fontSize: 26 }}>{meal.name || 'Cook with Cheffy'}</h1>
            <p style={{ margin: 0, fontSize: 15, lineHeight: '21px', color: 'var(--ps-muted)' }}>Cheffy reads out each step. Ask for the next one, or anything else, out loud.</p>
          </div>

          {(isIdle || isError) && (
            <div className="ps-voice-who">
              <p className="ps-label-text" id="vc-voice">Cheffy's voice</p>
              <div className="ps-choices" role="group" aria-labelledby="vc-voice">
                {COOKING_VOICES.map((voice) => (
                  <button key={voice.voice_id} type="button" className="ps-choice" aria-pressed={selectedVoiceId === voice.voice_id} title={voice.description} onClick={() => setSelectedVoiceId(voice.voice_id)}>
                    {voice.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {isError && <p className="ps-note is-bad" role="alert"><b>Hands-free cooking couldn't connect.</b> {error || 'Check that Cheffy is allowed to use your microphone.'}</p>}

          {isIdle && <button type="button" className="ps-btn is-red is-wide" onClick={handleStartCooking}><Icon name="mic" size={22} strokeWidth={2.6} />Start Cooking</button>}
          {isError && <button type="button" className="ps-btn is-red is-wide" onClick={handleTryAgain}><Icon name="mic" size={22} strokeWidth={2.6} />Try Again</button>}
          {isConnecting && <button type="button" className="ps-btn is-red is-wide" disabled>Connecting…</button>}

          {(isConnected || transcript.length > 0) && <TranscriptPanel transcript={transcript} />}

          {isConnected && <button type="button" className="ps-btn is-danger is-wide" onClick={handleEndSession}>End Session</button>}
        </div>
      </div>
    </div>
  );
};

export default VoiceCookingPage;
