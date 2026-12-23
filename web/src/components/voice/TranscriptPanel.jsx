// web/src/components/voice/TranscriptPanel.jsx
// What Cheffy and the cook have said so far, newest at the bottom.

import React, { useEffect, useRef } from 'react';

const formatTime = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const TranscriptPanel = ({ transcript = [] }) => {
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [transcript.length]);

  return (
    <div ref={scrollRef} className="ps-card ps-talk" role="log" aria-label="Conversation">
      {transcript.length === 0 ? (
        <p style={{ margin: 0, padding: '10px 0', textAlign: 'center', fontSize: 15, color: 'var(--ps-muted)' }}>Start talking. Cheffy is listening.</p>
      ) : transcript.map((msg, i) => {
        const isAgent = msg.role === 'agent';
        return (
          <div key={`${msg.timestamp}-${i}`} className={`ps-line ps-in ${isAgent ? '' : 'is-you'}`}>
            <span className="ps-line-who">{isAgent ? 'Cheffy' : 'You'} · {formatTime(msg.timestamp)}</span>
            <p className="ps-line-text">{msg.text}</p>
          </div>
        );
      })}
    </div>
  );
};

export default TranscriptPanel;
