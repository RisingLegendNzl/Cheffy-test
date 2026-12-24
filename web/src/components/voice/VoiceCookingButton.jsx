// web/src/components/voice/VoiceCookingButton.jsx
// The red "Cook Hands-Free" button on a recipe. The voice screen is drawn straight into the page body,
// so it covers the recipe underneath. It comes with a voice library that's about as large as the rest of
// Cheffy, so it's only loaded once someone presses the button.

import React, { useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../prep/pieces.jsx';
import { Button } from '../../prep/Button.jsx';

const VoiceCookingButton = ({ meal }) => {
  const [Page, setPage] = useState(null);
  const [state, setState] = useState('shut'); // 'shut', 'loading', 'open' or 'failed'
  const handleClose = useCallback(() => setState('shut'), []);

  const handleOpen = async () => {
    setState('loading');
    try {
      const { default: VoiceCookingPage } = await import('./VoiceCookingPage.jsx');
      setPage(() => VoiceCookingPage);
      setState('open');
    } catch (error) {
      console.error('[VOICE] The voice screen could not be loaded:', error);
      setState('failed'); // no connection, or Cheffy was updated since this page was opened
    }
  };

  if (!meal) return null;

  return (
    <>
      <Button className="is-red is-wide" onClick={handleOpen} busy={state === 'loading'} busyLabel="Opening…">
        <Icon name="mic" size={22} strokeWidth={2.6} />
        Cook Hands-Free
      </Button>
      {state === 'failed' && <p className="ps-note is-bad" role="alert">Hands-free cooking couldn't be loaded. Check your connection, refresh Cheffy and try again.</p>}
      {state === 'open' && createPortal(<Page meal={meal} onClose={handleClose} />, document.body)}
    </>
  );
};

export default VoiceCookingButton;
