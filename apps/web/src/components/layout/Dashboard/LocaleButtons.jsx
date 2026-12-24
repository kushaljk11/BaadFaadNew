import { FaCalendarAlt, FaLanguage } from "react-icons/fa";
import { isBsDates, isNepali, setBsDates, setNepali, t } from "../../../utills/i18n";
import Switch from "./Switch";

/** Nepali text and Nepali dates. Both are remembered on this device. */
export default function LocaleButtons({ className }) {
  return (
    <>
      <Switch icon={FaLanguage} label="नेपाली भाषा" lang="ne" on={isNepali()} onClick={() => setNepali(!isNepali())} className={className} />
      <Switch icon={FaCalendarAlt} label={t("Nepali dates (BS)")} on={isBsDates()} onClick={() => setBsDates(!isBsDates())} className={className} />
    </>
  );
}
