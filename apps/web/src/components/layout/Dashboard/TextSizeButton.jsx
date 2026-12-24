import { useState } from "react";
import { FaFont } from "react-icons/fa";
import { isBigText, setBigText } from "../../../utills/textSize";
import { t } from "../../../utills/i18n";
import Switch from "./Switch";

/** Makes all text in the app bigger, and remembers the choice on this device. */
export default function TextSizeButton({ className = "" }) {
  const [big, setBig] = useState(isBigText);
  return <Switch icon={FaFont} label={t("Bigger text")} on={big} onClick={() => { setBigText(!big); setBig(!big); }} className={className} />;
}
