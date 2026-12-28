/**
 * @fileoverview Add one more bill to a group: what, how much, who paid, who
 *               shares it, how (chance may decide), and whether it comes back every
 *               week or month.
 * @module pages/group/AddBill
 */
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { FaCamera, FaCheck, FaCrown, FaDice } from "react-icons/fa";
import toast from "react-hot-toast";
import api from "../../config/config";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import { ErrorBanner, SkeletonCard } from "../../components/common/primitives";
import { ActionBar, Face, Notice, PageTitle } from "../../components/common/kit";
import LoadingButton from "../../components/common/LoadingButton";
import MoneyInput from "../../components/common/MoneyInput";
import DrawOptions from "../../components/group/DrawOptions";
import DrawResult from "../../components/group/DrawResult";
import LuckyHistory from "../../components/group/LuckyHistory";
import MethodPicker from "../../components/split/MethodPicker";
import useDraw from "../../hooks/useDraw";
import useDrawOptions from "../../hooks/useDrawOptions";
import useGroupBalance from "../../hooks/useGroupBalance";
import { useAuth } from "../../context/authState";
import { buildPath } from "../../utills/helper";
import { formatNPR } from "../../utills/formatNPR";
import { t } from "../../utills/i18n";
import { isDraw, rememberMethod } from "../../utills/shareMethods";

/** Items and percentages need the bill itself; scanning a photo leads there. */
const METHODS = ["equal", "custom", "shuffle", "lucky"];
const REPEATS = [["NEVER", "Just once"], ["WEEKLY", "Every week"], ["MONTHLY", "Every month"]];
const QUICK_NAMES = ["Rent", "Internet", "Electricity", "Groceries", "Food", "Taxi"];
const paisa = (value) => Math.round(Number(value || 0) * 100);

const pill = (on) => `min-h-12 rounded-full border-2 px-4 text-base ${on ? "border-leaf bg-mint-soft font-bold" : "border-line bg-white font-medium hover:border-leaf"}`;

export default function AddBill() {
  const navigate = useNavigate();
  const { groupId } = useParams();
  const { user } = useAuth();
  const me = String(user?._id || user?.id || "");
  // Not live: a refresh must never change the form while someone is typing.
  const { balance, state, refresh } = useGroupBalance(groupId, { live: false });
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [payerId, setPayerId] = useState(me);
  const [left, setLeft] = useState(() => new Set());
  const [extra, setExtra] = useState([]);
  const [newName, setNewName] = useState("");
  const [params] = useSearchParams();
  const [method, setMethod] = useState(() => (isDraw(params.get("how")) ? params.get("how") : "equal"));
  const typed = method === "custom";
  const byChance = isDraw(method);
  const [shares, setShares] = useState({});
  const [repeat, setRepeat] = useState("NEVER");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState("");

  const back = `/group/${groupId}/settlement`;
  const options = useDrawOptions();
  const drawing = useDraw(`/groups/${groupId}`, () => {
    toast.success(t("Bill added"));
    navigate(back, { replace: true });
  });
  const { error: drawError, setError: setDrawError } = drawing;
  const busy = saving || drawing.busy;
  if (state !== "ready") {
    return (
      <DashboardShell backTo={back} hideBottomNav>
        {state === "loading" ? <SkeletonCard lines={5} /> : <ErrorBanner message={t("We could not load this group. Check your internet and try again.")} onRetry={refresh} />}
      </DashboardShell>
    );
  }

  // People who left the group still show in old bills, but not in new ones.
  const known = balance.people.filter((person) => person.isMember || !person.hasAccount);
  // Someone new has no record to draw for until they are on a saved bill.
  const everyone = byChance ? known : [...known, ...extra];
  const chosen = everyone.filter((person) => !left.has(person.id));
  // A shuffle is between the people who share, so the payer is one of them.
  const payers = method === "shuffle" ? chosen : known;
  const payer = payers.find((person) => person.id === payerId) || payers[0];
  const typedTotal = chosen.reduce((sum, person) => sum + paisa(shares[person.id]), 0);
  const difference = paisa(amount) - typedTotal;

  const toggle = (id) => {
    setError("");
    setLeft((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  };

  const addPerson = () => {
    const friend = newName.trim();
    if (!friend) return;
    if (everyone.some((person) => person.name.trim().toLowerCase() === friend.toLowerCase())) { setError(t("{0} is already here.", [friend])); return; }
    setExtra((old) => [...old, { id: `new-${friend}`, name: friend, isNew: true }]);
    setNewName("");
    setError("");
  };

  const problem = (scan) => {
    if (!scan && !name.trim()) return t("Type what it was for");
    if (!chosen.length) return t("Choose who shares it");
    if (scan) return "";
    if (paisa(amount) <= 0) return t("Type how much it was");
    if (typed && difference !== 0) return difference > 0 ? t("{0} is not shared yet", [formatNPR(difference / 100)]) : t("The amounts are {0} too much", [formatNPR(-difference / 100)]);
    return byChance ? options.problem(method, chosen.map((person) => person.id), amount) : "";
  };

  const makeDraw = () => {
    const wrong = problem(false);
    if (wrong) { setError(wrong); return; }
    setError("");
    const ids = chosen.map((person) => person.id);
    drawing.make({ ...options.body(method, ids), name: name.trim(), amount: Number(amount), people: ids, ...(method === "shuffle" ? { payerId: payer.id } : {}) });
  };

  const save = async (scan) => {
    const wrong = problem(scan);
    if (wrong) { setError(wrong); return; }
    setError("");
    setSaving(scan ? "scan" : "bill");
    try {
      const { data } = await api.post(`/groups/${groupId}/bills`, {
        name: name.trim() || t("Bill"),
        amount: scan ? 0 : Number(amount),
        payerId: payer.id,
        repeat: scan ? "NEVER" : repeat,
        people: chosen.map((person) => ({
          ...(person.isNew ? { name: person.name } : { id: person.id }),
          ...(typed && !scan ? { amount: Number(shares[person.id] || 0) } : {}),
        })),
      });
      if (scan && method !== "equal") rememberMethod(data.split._id, method);
      if (scan) { navigate(buildPath("/split/scan", { splitId: data.split._id, groupId }), { replace: true }); return; }
      toast.success(t("Bill added"));
      navigate(back, { replace: true });
    } catch (err) {
      setError(t(err.response?.data?.message || "Could not save this. Please try again."));
      setSaving("");
    }
  };

  if (drawing.draw) {
    return (
      <DrawResult
        drawing={drawing} onAgain={makeDraw} listed saveLabel={t("Save this bill")}
        note={drawing.draw.people.length > 1 && t("{0} paid at the shop. The others pay their share back.", [<strong>{drawing.draw.payerName}</strong>])}
      />
    );
  }

  return (
    <DashboardShell backTo={back} hideBottomNav>
      <PageTitle title={t("Add a bill")}>{t("For {0}", [balance.group.name])}</PageTitle>

      <section className="card space-y-5">
        <div>
          <label htmlFor="billName" className="mb-1.5 block text-base font-bold">{t("What was it for?")}</label>
          <input id="billName" type="text" maxLength={100} value={name} onChange={(e) => { setName(e.target.value); setError(""); }} className="field" />
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t("Quick names")}>
            {QUICK_NAMES.map((word) => (
              <button key={word} type="button" onClick={() => { setName(t(word)); setError(""); }} className={pill(false)}>{t(word)}</button>
            ))}
          </div>
        </div>
        <MoneyInput label={t("How much was it?")} value={amount} onChange={(value) => { setAmount(value); setError(""); }} />
        <LoadingButton fullWidth variant="outline" icon={<FaCamera aria-hidden="true" />} loading={saving === "scan"} disabled={Boolean(busy)} onClick={() => save(true)}>
          {t("Take a photo of the bill instead")}
        </LoadingButton>
      </section>

      <MethodPicker methods={METHODS} value={method} onChange={(id) => { setMethod(id); setError(""); setDrawError(""); }} disabled={Boolean(busy)}>
        {byChance && <DrawOptions method={method} options={options} people={chosen} turns onChange={() => { setError(""); setDrawError(""); }} />}
      </MethodPicker>

      <section className="card">
        <h2 id="sharers" className="text-xl">{t("Who shares it?")}</h2>
        <p className="text-base text-muted">{t("Tap a name to take them out.")}</p>
        <ul className="mt-3 space-y-2" aria-labelledby="sharers">
          {everyone.map((person) => {
            const on = !left.has(person.id);
            return (
              <li key={person.id} className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(person.id)}
                  className={`flex min-h-14 min-w-0 flex-1 basis-44 items-center gap-3 rounded-2xl border-2 px-3 text-left text-base font-bold ${on ? "border-leaf bg-mint-soft" : "border-line text-muted"}`}
                >
                  <Face name={person.name} size="sm" />
                  <span className="min-w-0 flex-1 wrap-anywhere">{person.name}</span>
                  {on && <FaCheck className="shrink-0 text-leaf" aria-hidden="true" />}
                </button>
                {typed && on && (
                  <label className="flex min-h-14 flex-1 basis-32 items-center rounded-2xl border-2 border-line bg-white px-3 focus-within:border-leaf">
                    <span className="sr-only">{t("Share of {0}", [person.name])}</span>
                    <span aria-hidden="true" className="pr-2 text-lg font-bold text-muted">रु</span>
                    <input
                      type="text" inputMode="decimal" autoComplete="off" placeholder="0"
                      value={shares[person.id] || ""}
                      onChange={(e) => { if (/^\d*\.?\d{0,2}$/.test(e.target.value)) { setShares((old) => ({ ...old, [person.id]: e.target.value })); setError(""); } }}
                      className="w-full bg-transparent py-2 text-lg font-bold placeholder:text-[#6a7f76] focus:outline-none"
                    />
                  </label>
                )}
              </li>
            );
          })}
        </ul>
        {byChance ? extra.length > 0 && <p className="mt-3 text-base text-muted">{t("{0} can be in a shuffle or on the wheel after their first normal bill.", [extra.map((person) => person.name).join(", ")])}</p> : <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); addPerson(); }}>
          <input type="text" aria-label={t("Name of someone else")} placeholder={t("Someone else")} maxLength={100} value={newName} onChange={(e) => setNewName(e.target.value)} className="field min-w-0" />
          <LoadingButton type="submit" variant="secondary" disabled={!newName.trim()}>{t("Add")}</LoadingButton>
        </form>}

        {method === "equal" && paisa(amount) > 0 && chosen.length > 0 && (
          <p className="mt-3 text-base font-bold">{t("About {0} each", [formatNPR(paisa(amount) / chosen.length / 100)])}</p>
        )}
        {typed && paisa(amount) > 0 && (
          <p className={`mt-3 text-base font-bold ${difference === 0 ? "text-leaf-dark" : "text-chilli"}`} aria-live="polite">
            {difference === 0 ? t("It adds up") : difference > 0 ? t("{0} is not shared yet", [formatNPR(difference / 100)]) : t("The amounts are {0} too much", [formatNPR(-difference / 100)])}
          </p>
        )}
      </section>

      {method !== "lucky" && payer && (
        <section className="card">
          <label htmlFor="payer" className="mb-1.5 block text-xl font-bold">{t("Who paid at the shop?")}</label>
          <select id="payer" value={payer.id} onChange={(e) => setPayerId(e.target.value)} className="field">
            {payers.map((person) => <option key={person.id} value={person.id}>{person.id === me ? t("{0} (you)", [person.name]) : person.name}</option>)}
          </select>
        </section>
      )}

      {!byChance && <section className="card">
        <h2 id="repeat" className="text-xl">{t("Does it come again?")}</h2>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-labelledby="repeat">
          {REPEATS.map(([value, label]) => <button key={value} type="button" aria-pressed={repeat === value} onClick={() => setRepeat(value)} className={pill(repeat === value)}>{t(label)}</button>)}
        </div>
        {repeat !== "NEVER" && <p className="mt-3 text-base text-muted">{t("We add the same bill by itself, starting today. You can stop it any time.")}</p>}
      </section>}

      {(error || drawError) && <Notice tone="bad" role="alert">{error || drawError}</Notice>}
      {method === "lucky" && <LuckyHistory groupId={groupId} onFair={options.hearFair} />}

      <ActionBar>
        {byChance ? (
          <LoadingButton fullWidth size="lg" icon={method === "lucky" ? <FaCrown aria-hidden="true" /> : <FaDice aria-hidden="true" />} loading={drawing.busy === "draw"} disabled={Boolean(busy)} loadingText={method === "lucky" ? t("Picking...") : t("Shuffling...")} onClick={makeDraw}>
            {method === "lucky" ? t("Spin the wheel") : t("Shuffle the bill")}
          </LoadingButton>
        ) : (
          <LoadingButton fullWidth size="lg" loading={saving === "bill"} disabled={Boolean(busy)} loadingText={t("Saving...")} onClick={() => save(false)}>{t("Add this bill")}</LoadingButton>
        )}
      </ActionBar>
    </DashboardShell>
  );
}
