/**
 * @fileoverview One bill line. The host can correct its name or price, or remove it.
 * @module components/split/BillItemRow
 */
import { useState } from "react";
import { FaCheck, FaPen, FaTrash } from "react-icons/fa";
import { formatNPR } from "../../utills/formatNPR";

const iconButton = "p-1.5 text-slate-500 rounded-lg transition-colors cursor-pointer";

export default function BillItemRow({ item, editable, onChange, onRemove }) {
  const [draft, setDraft] = useState(null);

  const save = () => {
    const price = Math.round(Number(draft.price) * 100) / 100;
    if (!draft.name.trim() || !(price > 0)) return;
    // The corrected price is the line total, so keep it exact as a single unit.
    onChange({ ...item, name: draft.name.trim(), price, unitPrice: price, quantity: 1 });
    setDraft(null);
  };

  if (draft) {
    return (
      <form
        onSubmit={(e) => { e.preventDefault(); save(); }}
        className="flex items-center gap-2 rounded-xl bg-white p-2 border border-emerald-400 text-xs"
      >
        <input
          aria-label="Edit item name"
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 px-2 py-1.5 font-semibold text-slate-900"
        />
        <input
          aria-label="Edit item price"
          type="number"
          min="0.01"
          step="0.01"
          value={draft.price}
          onChange={(e) => setDraft({ ...draft, price: e.target.value })}
          className="w-24 rounded-lg border border-zinc-300 px-2 py-1.5 text-right font-semibold text-slate-900"
        />
        <button type="submit" aria-label="Save item" className={`${iconButton} hover:bg-emerald-50 hover:text-emerald-700`}>
          <FaCheck className="text-xs" />
        </button>
      </form>
    );
  }

  return (
    <div className="flex items-center justify-between rounded-xl bg-white p-3 border border-zinc-200 text-xs">
      <span className="min-w-0 pr-2 font-semibold text-slate-800">{item.name}</span>
      <div className="flex items-center gap-1 shrink-0">
        <span className="mr-1 font-semibold text-slate-900">{formatNPR(item.price)}</span>
        {editable && (
          <>
            <button type="button" onClick={() => setDraft({ name: item.name, price: item.price })} aria-label={`Edit ${item.name}`} className={`${iconButton} hover:bg-emerald-50 hover:text-emerald-700`}>
              <FaPen className="text-xs" />
            </button>
            <button type="button" onClick={onRemove} aria-label={`Remove ${item.name}`} className={`${iconButton} hover:bg-red-50 hover:text-red-500`}>
              <FaTrash className="text-xs" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
