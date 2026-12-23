// web/src/components/voice/VoiceCookingButton.jsx
// The red "Cook Hands-Free" button on a recipe. The voice screen is drawn straight into the page body,
// so it covers the recipe underneath.

import React, { useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import VoiceCookingPage from './VoiceCookingPage.jsx';
import { Icon } from '../../prep/pieces.jsx';

const VoiceCookingButton = ({ meal }) => {
  const [isOpen, setIsOpen] = useState(false);
  const handleClose = useCallback(() => setIsOpen(false), []);

  if (!meal) return null;

  return (
    <>
      <button type="button" className="ps-btn is-red is-wide" onClick={() => setIsOpen(true)}>
        <Icon name="mic" size={22} strokeWidth={2.6} />
        Cook Hands-Free
      </button>
      {isOpen && createPortal(<VoiceCookingPage meal={meal} onClose={handleClose} />, document.body)}
    </>
  );
};

export default VoiceCookingButton;
