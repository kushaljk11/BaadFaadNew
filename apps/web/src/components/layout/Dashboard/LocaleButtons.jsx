import { FaCalendarAlt, FaLanguage } from "react-icons/fa";
import { isBsDates, isNepali, setBsDates, setNepali, t } from "../../../utills/i18n";
import Switch from "./Switch";

// Both choices are remembered on this device.

/** Nepali text. Sits in the menus. */
export function LanguageButton({ className }) {
  return <Switch icon={FaLanguage} label="नेपाली भाषा" lang="ne" on={isNepali()} onClick={() => setNepali(!isNepali())} className={className} />;
}

/** Nepali dates. Sits at the foot of Home, under the bills and their dates. */
export function NepaliDatesButton({ className }) {
  return <Switch icon={FaCalendarAlt} label={t("Nepali dates (BS)")} on={isBsDates()} onClick={() => setBsDates(!isBsDates())} className={className} />;
}
