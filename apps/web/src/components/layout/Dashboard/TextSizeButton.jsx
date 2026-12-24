import { useState } from "react";
import { FaFont } from "react-icons/fa";
import { isBigText, setBigText } from "../../../utills/textSize";

/** Makes all text in the app bigger, and remembers the choice on this device. */
export default function TextSizeButton({ className = "" }) {
  const [big, setBig] = useState(isBigText);
  return (
    <button
      type="button"
      aria-pressed={big}
      onClick={() => { setBigText(!big); setBig(!big); }}
      className={className}
    >
      <FaFont className="shrink-0 text-lg text-leaf" aria-hidden="true" />
      <span className="flex-1 text-left">Bigger text</span>
      <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${big ? "bg-leaf" : "bg-[#8fa59b]"}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-[left] ${big ? "left-6" : "left-1"}`} />
      </span>
    </button>
  );
}
