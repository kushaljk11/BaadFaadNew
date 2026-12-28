/**
 * @fileoverview Add one more bill to a group: what, how much, who paid, who
 *               shares it, and whether it comes back every week or month.
 * @module pages/group/AddBill
 */
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FaCamera, FaCheck, FaCrown, FaDice } from "react-icons/fa";
import toast from "react-hot-toast";
import api from "../../config/config";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import { ErrorBanner, SkeletonCard } from "../../components/common/primitives";
import { ActionBar, Face, Notice, PageTitle } from "../../components/common/kit";
import LoadingButton from "../../components/common/LoadingButton";
import MoneyInput from "../../components/common/MoneyInput";
import useGroupBalance from "../../hooks/useGroupBalance";
import { useAuth } from "../../context/authState";
import { buildPath } from "../../utills/helper";
import { formatNPR } from "../../utills/formatNPR";
import { t } from "../../utills/i18n";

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
  const [typed, setTyped] = useState(false);
  const [shares, setShares] = useState({});
  const [repeat, setRepeat] = useState("NEVER");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState("");

  const back = `/group/${groupId}/settlement`;
  if (state !== "ready") {
    return (
      <DashboardShell backTo={back} hideBottomNav>
        {state === "loading" ? <SkeletonCard lines={5} /> : <ErrorBanner message={t("We could not load this group. Check your internet and try again.")} onRetry={refresh} />}
      </DashboardShell>
    );
  }

  // People who left the group still show in old bills, but not in new ones.
  const known = balance.people.filter((person) => person.isMember || !person.hasAccount);
  const everyone = [...known, ...extra];
  const chosen = everyone.filter((person) => !left.has(person.id));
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
    return "";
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
        payerId,
        repeat: scan ? "NEVER" : repeat,
        people: chosen.map((person) => ({
          ...(person.isNew ? { name: person.name } : { id: person.id }),
          ...(typed && !scan ? { amount: Number(shares[person.id] || 0) } : {}),
        })),
      });
      if (scan) { navigate(buildPath("/split/scan", { splitId: data.split._id, groupId }), { replace: true }); return; }
      toast.success(t("Bill added"));
      navigate(back, { replace: true });
    } catch (err) {
      setError(t(err.response?.data?.message || "Could not save this. Please try again."));
      setSaving("");
    }
  };

  return (
    <DashboardShell backTo={back} hideBottomNav>
      <PageTitle title={t("Add a bill")}>{t("For {0}", [balance.group.name])}</PageTitle>

      <nav aria-label={t("Let luck decide")} className="grid gap-3 sm:grid-cols-2">
        {[
          ["shuffle", FaDice, t("BaadFaad Shuffle"), t("Chance decides who pays how much")],
          ["lucky", FaCrown, t("Lucky Payer"), t("A wheel picks who pays")],
        ].map(([path, Icon, title, hint]) => (
          <Link key={path} to={`/group/${groupId}/${path}`} className="press flex min-h-16 items-center gap-3 rounded-2xl border-2 border-line bg-white p-3 hover:border-leaf/50">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-marigold text-xl text-ink"><Icon aria-hidden="true" /></span>
            <span className="min-w-0">
              <span className="block text-base font-bold leading-snug">{title}</span>
              <span className="block text-sm leading-snug text-muted">{hint}</span>
            </span>
          </Link>
        ))}
      </nav>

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
        <LoadingButton fullWidth variant="outline" icon={<FaCamera aria-hidden="true" />} loading={saving === "scan"} disabled={Boolean(saving)} onClick={() => save(true)}>
          {t("Take a photo of the bill instead")}
        </LoadingButton>
      </section>

      <section className="card">
        <label htmlFor="payer" className="mb-1.5 block text-xl font-bold">{t("Who paid at the shop?")}</label>
        <select id="payer" value={payerId} onChange={(e) => setPayerId(e.target.value)} className="field">
          {known.map((person) => <option key={person.id} value={person.id}>{person.id === me ? t("{0} (you)", [person.name]) : person.name}</option>)}
        </select>
      </section>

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
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); addPerson(); }}>
          <input type="text" aria-label={t("Name of someone else")} placeholder={t("Someone else")} maxLength={100} value={newName} onChange={(e) => setNewName(e.target.value)} className="field min-w-0" />
          <LoadingButton type="submit" variant="secondary" disabled={!newName.trim()}>{t("Add")}</LoadingButton>
        </form>

        <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4" role="group" aria-label={t("How to share it")}>
          <button type="button" aria-pressed={!typed} onClick={() => setTyped(false)} className={pill(!typed)}>{t("Everyone pays the same")}</button>
          <button type="button" aria-pressed={typed} onClick={() => setTyped(true)} className={pill(typed)}>{t("Type the amounts")}</button>
        </div>
        {!typed && paisa(amount) > 0 && chosen.length > 0 && (
          <p className="mt-3 text-base font-bold">{t("About {0} each", [formatNPR(paisa(amount) / chosen.length / 100)])}</p>
        )}
        {typed && paisa(amount) > 0 && (
          <p className={`mt-3 text-base font-bold ${difference === 0 ? "text-leaf-dark" : "text-chilli"}`} aria-live="polite">
            {difference === 0 ? t("It adds up") : difference > 0 ? t("{0} is not shared yet", [formatNPR(difference / 100)]) : t("The amounts are {0} too much", [formatNPR(-difference / 100)])}
          </p>
        )}
      </section>

      <section className="card">
        <h2 id="repeat" className="text-xl">{t("Does it come again?")}</h2>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-labelledby="repeat">
          {REPEATS.map(([value, label]) => <button key={value} type="button" aria-pressed={repeat === value} onClick={() => setRepeat(value)} className={pill(repeat === value)}>{t(label)}</button>)}
        </div>
        {repeat !== "NEVER" && <p className="mt-3 text-base text-muted">{t("We add the same bill by itself, starting today. You can stop it any time.")}</p>}
      </section>

      {error && <Notice tone="bad" role="alert">{error}</Notice>}

      <ActionBar>
        <LoadingButton fullWidth size="lg" loading={saving === "bill"} disabled={Boolean(saving)} loadingText={t("Saving...")} onClick={() => save(false)}>{t("Add this bill")}</LoadingButton>
      </ActionBar>
    </DashboardShell>
  );
}
