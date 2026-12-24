/**
 * @fileoverview Fast Participant Entry Component
 * @description Frictionless participant adding UI:
 *              - Fast typing + [Add] button or Enter key
 *              - Clears the field and keeps input focus for the next name
 *              - Prevents duplicate participant names with visual feedback
 *              - Renders clean participant chips below
 *
 * @module components/common/ParticipantEntry
 */

import React, { useState, useRef } from 'react';
import { FaTimes } from 'react-icons/fa';
import { generateUniqueId } from '../../utills/helper';
import { Face } from './kit';

/**
 * @param {object} props
 * @param {Array<{ id: string, name: string }>} props.participants
 * @param {(participants: Array<{ id: string, name: string }>) => void} props.onChange
 * @param {string} [props.placeholder='Type friend’s name and press Enter...']
 * @param {boolean} [props.disabled=false]
 */
export default function ParticipantEntry({
  participants = [],
  onChange,
  placeholder = 'Type friend’s name and press Enter...',
  disabled = false,
}) {
  const [nameInput, setNameInput] = useState('');
  const [warning, setWarning] = useState('');
  const inputRef = useRef(null);

  const handleAdd = () => {
    const trimmed = nameInput.trim();
    if (!trimmed) return;

    // Check for duplicate names
    const isDuplicate = participants.some(
      (p) => p.name.trim().toLowerCase() === trimmed.toLowerCase()
    );

    if (isDuplicate) {
      setWarning(`"${trimmed}" is already added.`);
      setTimeout(() => setWarning(''), 3000);
      return;
    }

    const newParticipant = {
      id: generateUniqueId(),
      name: trimmed,
    };

    onChange([...participants, newParticipant]);
    setNameInput('');
    setWarning('');

    // Keep input focused for rapid multi-entry
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAdd();
    }
  };

  const handleRemove = (idToRemove) => {
    onChange(participants.filter((p) => p.id !== idToRemove));
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  return (
    <div className="w-full">
      <div className="flex gap-2">
        <input
          ref={inputRef}
          type="text"
          aria-label="Friend's name"
          disabled={disabled}
          value={nameInput}
          onChange={(e) => {
            setNameInput(e.target.value);
            if (warning) setWarning('');
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="field min-w-0 flex-1 disabled:opacity-50"
        />
        <button
          type="button"
          disabled={disabled || !nameInput.trim()}
          onClick={handleAdd}
          className="min-h-13 shrink-0 rounded-[0.875rem] bg-ink px-6 text-base font-bold text-white disabled:opacity-50"
        >
          Add
        </button>
      </div>

      {warning && <p className="mt-2 text-sm font-bold text-chilli" role="alert">{warning}</p>}

      {participants.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {participants.map((p) => (
            <li key={p.id} className="flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-1.5">
              <Face name={p.name} size="sm" />
              <span className="text-base font-medium">{p.name}</span>
              <button
                type="button"
                onClick={() => handleRemove(p.id)}
                disabled={disabled}
                aria-label={`Remove ${p.name}`}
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
