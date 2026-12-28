/**
 * @fileoverview What opens below the Shuffle and Lucky Payer cards. Both work
 *               without touching anything here.
 * @module components/group/DrawOptions
 */
import { FaChevronDown, FaGift, FaSyncAlt, FaUserFriends } from "react-icons/fa";
import { Choice } from "../common/kit";
import MoneyInput from "../common/MoneyInput";
import Switch from "../layout/Dashboard/Switch";
import { PeopleTaps } from "./DrawParts";
import { t } from "../../utills/i18n";

function More({ title, hint, children }) {
  return (
    <details className="group rounded-2xl border-2 border-line px-4 py-2">
      <summary className="flex min-h-12 items-center justify-between gap-3 text-base font-bold">
        <span>{title}<span className="block text-sm font-medium text-muted">{hint}</span></span>
        <FaChevronDown className="shrink-0 text-leaf transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-5 py-4">{children}</div>
    </details>
  );
}

/** `people` are those on the bill; `turns` is whether this bill is in a group. */
export default function DrawOptions({ method, options, people, turns, onChange = () => {} }) {
  const edit = (set) => (value) => { set(value); onChange(); };
  if (method === "shuffle") {
    return (
      <div className="space-y-4">
        <p className="text-base">{t("Roll the dice: chance decides how much each person pays.")} {t("You see the result before it is saved.")}</p>
        <More title={t("Set limits")} hint={t("Only if you want: the least and the most one person can get.")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <MoneyInput label={t("Least per person")} value={options.min} onChange={edit(options.setMin)} />
            <MoneyInput label={t("Most per person")} value={options.max} onChange={edit(options.setMax)} />
          </div>
        </More>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-base">{t("Spin the wheel to see who pays the bill.")} {t("You see the result before it is saved.")}</p>
      <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label={t("What happens after?")}>
        <Choice icon={FaUserFriends} title="One pays, everyone shares" hint="The others pay their share back later." selected={options.mode === "SHARE"} onClick={() => edit(options.setMode)("SHARE")} />
        <Choice icon={FaGift} title="It is a treat" hint="One person pays it all. Nobody owes anything." selected={options.mode === "TREAT"} onClick={() => edit(options.setMode)("TREAT")} />
      </div>
      <More title={t("Who can be picked?")} hint={turns ? t("Leave someone off the wheel, or take turns.") : t("Leave someone off the wheel.")}>
        <PeopleTaps title={t("Who can be picked?")} hint={t("Tap a name to keep them off the wheel. They stay on the bill.")} people={people} out={options.safe} onToggle={edit(options.toggleSafe)} />
        {turns && (
          <div className="border-t border-line pt-3">
            <Switch icon={FaSyncAlt} label={t("Take turns")} on={options.fair} onClick={() => edit(options.setFair)(!options.fair)} className="flex min-h-14 w-full items-center gap-3 rounded-xl text-base font-bold" />
            <p className="text-base text-muted">{t("Nobody is picked again until everyone has had a turn.")}</p>
          </div>
        )}
      </More>
    </div>
  );
}
