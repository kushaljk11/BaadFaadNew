/**
 * @fileoverview Add friends by name, with an optional email address that their
 *               share and reminders are sent to.
 * @module components/common/ParticipantEntry
 */

import { useState, useRef } from 'react';
import { FaTimes } from 'react-icons/fa';
import { generateUniqueId } from '../../utills/helper';
import { isEmail } from '../../utills/email';
import { Face } from './kit';
import { t } from '../../utills/i18n';

/**
 * @param {object} props
 * @param {Array<{ id: string, name: string, email: string }>} props.participants
 * @param {(participants: Array<{ id: string, name: string, email: string }>) => void} props.onChange
 * @param {boolean} [props.disabled=false]
 */
export default function ParticipantEntry({
  participants = [],
  onChange,
  disabled = false,
}) {
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [warning, setWarning] = useState('');
  const inputRef = useRef(null);
  const emailRef = useRef(null);

  const handleAdd = () => {
    const trimmed = nameInput.trim();
    if (!trimmed) return;

    const email = emailInput.trim().toLowerCase();
    if (participants.some((p) => p.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      setWarning(t("\"{0}\" is already added.", [trimmed]));
      return;
    }
    if (email && !isEmail(email)) {
      setWarning(t("This email does not look right. Check it, or leave it empty."));
      emailRef.current?.focus();
      return;
    }
    if (email && participants.some((p) => p.email === email)) {
      setWarning(t("Another friend already has this email."));
      emailRef.current?.focus();
      return;
    }

    const newParticipant = { id: generateUniqueId(), name: trimmed, email };

    onChange([...participants, newParticipant]);
    setNameInput('');
    setEmailInput('');
    setWarning('');

    // Keep input focused for rapid multi-entry
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  // Enter goes from the name to the email, and from the email to Add.
  const handleKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.target === inputRef.current) emailRef.current?.focus();
    else handleAdd();
  };

  const handleRemove = (idToRemove) => {
    onChange(participants.filter((p) => p.id !== idToRemove));
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  return (
    <div className="w-full">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-base font-bold">
          {t("Friend's name")}
          <input
            ref={inputRef}
            type="text"
            maxLength={100}
            autoComplete="off"
            enterKeyHint="next"
            disabled={disabled}
            value={nameInput}
            onChange={(e) => { setNameInput(e.target.value); setWarning(''); }}
            onKeyDown={handleKeyDown}
            className="field mt-1 disabled:opacity-50"
          />
        </label>
        <label className="block text-base font-bold">
          {t("Email")} <span className="font-medium text-muted">{t("(if you know it)")}</span>
          <input
            ref={emailRef}
            type="email"
            inputMode="email"
            maxLength={320}
            autoComplete="off"
            autoCapitalize="none"
            enterKeyHint="done"
            disabled={disabled}
            value={emailInput}
            onChange={(e) => { setEmailInput(e.target.value); setWarning(''); }}
            onKeyDown={handleKeyDown}
            className="field mt-1 disabled:opacity-50"
          />
        </label>
      </div>
      <p className="mt-2 text-base text-muted">{t("We send their share and reminders to this email.")}</p>
      <button
        type="button"
        disabled={disabled || !nameInput.trim()}
        onClick={handleAdd}
        className="press mt-3 min-h-13 w-full rounded-[0.875rem] bg-ink px-6 text-base font-bold text-white disabled:opacity-50"
      >
        {t("Add friend")}
      </button>

      {warning && <p className="mt-2 text-sm font-bold text-chilli" role="alert">{warning}</p>}

      {participants.length > 0 && (
        <ul className="mt-4 space-y-2">
          {participants.map((p) => (
            <li key={p.id} className="flex items-center gap-3 rounded-2xl border border-line bg-white py-1 pl-2">
              <Face name={p.name} size="sm" />
              <span className="min-w-0 flex-1 wrap-anywhere">
                <span className="block text-base font-bold leading-snug">{p.name}</span>
                <span className="block text-sm text-muted">{p.email || t("No email")}</span>
              </span>
              <button
                type="button"
                onClick={() => handleRemove(p.id)}
                disabled={disabled}
                aria-label={t("Remove {0}", [p.name])}
                className="flex h-12 w-12 items-center justify-center rounded-full text-muted hover:text-chilli"
              >
                <FaTimes aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
