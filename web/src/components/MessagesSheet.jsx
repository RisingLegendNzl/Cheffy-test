// web/src/components/MessagesSheet.jsx
// The messages Cheffy gave since it was opened, the newest first.
import React from 'react';
import { Sheet } from '../prep/Sheet';
import { Chit, Rail } from '../prep/order';
import { Cheffy } from '../prep/brand';
import { agoText } from '../helpers/notices';

const MessagesSheet = ({ notices, seenAt, onClose }) => (
  <Sheet label="Messages" onClose={onClose} title={<h2 className="ps-sheet-title">Messages</h2>}>
    {notices.length > 0 ? (
      <Rail className="is-list">
        <ul>
          {notices.map(({ id, message, type, at }) => (
            <li key={id} className="ps-chit">
              <Chit type={type} message={message}><p className="ps-chit-when">{agoText(at)}{at > seenAt && <b>New</b>}</p></Chit>
            </li>
          ))}
        </ul>
      </Rail>
    ) : (
      <div className="ps-nothing">
        <Cheffy size={120} />
        <p>No messages yet. What Cheffy tells you while you use the app stays here until you close it.</p>
      </div>
    )}
  </Sheet>
);

export default MessagesSheet;
