/**
 * @fileoverview One bill line. The host can correct its name or price, or remove it.
 * @module components/split/BillItemRow
 */
import { useState } from "react";
import { FaPen, FaTrash } from "react-icons/fa";
import { listNames } from "../../utills/balance";
import { formatNPR } from "../../utills/formatNPR";
import { t } from "../../utills/i18n";

const iconButton = "flex h-12 w-11 shrink-0 items-center justify-center rounded-xl text-muted sm:w-12";

export default function BillItemRow({ item, who = [], editable, onChange, onRemove }) {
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
      <li className="py-3">
        <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-3">
          <input aria-label={t("Edit item name")} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="field" />
          <div className="flex gap-2">
            <input
              aria-label={t("Edit item price")}
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              value={draft.price}
              onChange={(e) => setDraft({ ...draft, price: e.target.value })}
              className="field min-w-0 flex-1"
            />
            <button type="submit" aria-label={t("Save item")} className="min-h-13 rounded-[0.875rem] bg-leaf px-6 text-base font-bold text-white">{t("Save")}</button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="flex min-h-14 items-center gap-1 py-1">
      <span className="min-w-0 flex-1 pr-2">
        <span className="block text-base font-medium leading-snug wrap-break-word">{item.name}</span>
        {who.length > 0 && <span className="block text-sm text-muted">{t("For {0}", [listNames(who)])}</span>}
      </span>
      <span className="shrink-0 text-base font-bold">{formatNPR(item.price)}</span>
      {editable && (
        <>
          <button type="button" onClick={() => setDraft({ name: item.name, price: item.price })} aria-label={t("Edit {0}", [item.name])} className={`${iconButton} hover:bg-mint-soft hover:text-leaf`}>
            <FaPen aria-hidden="true" />
          </button>
          <button type="button" onClick={onRemove} aria-label={t("Remove {0}", [item.name])} className={`${iconButton} hover:bg-chilli-soft hover:text-chilli`}>
            <FaTrash aria-hidden="true" />
          </button>
        </>
      )}
    </li>
  );
}
