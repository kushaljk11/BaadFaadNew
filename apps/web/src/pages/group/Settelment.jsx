/**
 * @fileoverview One group: who pays who over all of its bills, the bills
 *               themselves, bills that repeat, and everything that happened.
 * @module pages/group/Settlement
 */
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { FaBell, FaChevronDown, FaChevronRight, FaCrown, FaPlus, FaPrint, FaSyncAlt, FaTrash, FaUserPlus } from "react-icons/fa";
import toast from "react-hot-toast";
import QRCode from "qrcode";
import api from "../../config/config";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import { ErrorBanner, SkeletonCard } from "../../components/common/primitives";
import { ActionBar, Dialog, Face, Notice, PageTitle, Progress } from "../../components/common/kit";
import { Confetti } from "../../components/common/motion";
import LoadingButton from "../../components/common/LoadingButton";
import ShareButtons from "../../components/common/ShareButtons";
import TransferList from "../../components/split/TransferList";
import DebtActions from "../../components/split/DebtActions";
import { PayDialog, ReceivedDialog } from "../../components/split/SettleDialogs";
import ActivityList from "../../components/group/ActivityList";
import useGroupBalance from "../../hooks/useGroupBalance";
import { useAuth } from "../../context/authState";
import { buildPath } from "../../utills/helper";
import { formatNPR } from "../../utills/formatNPR";
import { formatDate, t } from "../../utills/i18n";
import { firstName, methodName } from "../../utills/payment";

const billPath = (bill, groupId) =>
  buildPath(bill.totalAmount > 0 ? "/split/breakdown" : "/split/scan", {
    splitId: bill.id, groupId, sessionId: bill.sessionId, type: bill.sessionId ? "group" : null,
  });

function Section({ title, children }) {
  return (
    <details className="card group">
      <summary className="flex min-h-12 items-center justify-between gap-3 text-xl font-bold">
        {title}
        <FaChevronDown className="shrink-0 text-base text-leaf transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="mt-3 border-t border-line pt-2">{children}</div>
    </details>
  );
}

/** What a yes/no question needs before something is removed. */
function Confirm({ title, text, yes, onYes, onClose }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={title} onClose={onClose}>
      <p className="text-base">{text}</p>
      <div className="mt-5 grid gap-3">
        <LoadingButton fullWidth size="lg" variant="danger" loading={busy} onClick={async () => { setBusy(true); await onYes(); }}>{yes}</LoadingButton>
        <LoadingButton fullWidth variant="outline" onClick={onClose}>{t("No, keep it")}</LoadingButton>
      </div>
    </Dialog>
  );
}

export default function Settlement() {
  const navigate = useNavigate();
  const { groupId } = useParams();
  const { user } = useAuth();
  const me = String(user?._id || user?.id || "");
  // Guests have no list of groups to go back to.
  const backTo = String(user?.email || "").endsWith("@local") ? "/dashboard" : "/group";
  const { balance, state, refresh } = useGroupBalance(groupId);
  const [paying, setPaying] = useState(null);
  const [receiving, setReceiving] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [params, setParams] = useSearchParams();
  const [invite, setInvite] = useState(null);
  const [inviting, setInviting] = useState(false);

  // Each debt as a row TransferList understands.
  const transfers = useMemo(() => (balance?.debts || []).map((debt) => ({
    ...debt, fromParticipantId: debt.from, toParticipantId: debt.to, remainingAmount: debt.amount,
  })), [balance]);

  if (state !== "ready") {
    return (
      <DashboardShell backTo={backTo}>
        {state === "loading" ? <><SkeletonCard lines={3} /><SkeletonCard lines={5} /></>
          : state === "missing" ? <Notice tone="warn" role="alert">{t("This group is not here any more, or you are not in it.")}</Notice>
          : <ErrorBanner message={t("We could not load this group. Check your internet and try again.")} onRetry={refresh} />}
      </DashboardShell>
    );
  }

  const { group, people, bills, recurring, payments, totals } = balance;
  // "Settle now" on a reminder opens the payment to its sender, or the only one there is.
  const payTo = params.get("pay");
  const payable = payTo ? transfers.filter((debt) => debt.from === me && debt.claim?.status !== "PENDING") : [];
  const payNow = paying || payable.find((debt) => debt.to === payTo) || (payable.length === 1 ? payable[0] : null);
  const stopPaying = () => { setPaying(null); if (payTo) setParams({}, { replace: true }); };
  const settled = totals.spent > 0 && totals.left === 0;
  const broken = bills.find((bill) => bill.settlementError);
  const everythingToPay = totals.paid + totals.left;

  const openInvite = async () => {
    setInviting(true);
    try {
      const { data } = await api.post(`/groups/${groupId}/invite`);
      const url = `${window.location.origin}/group/join?groupId=${groupId}&type=group&invite=${encodeURIComponent(data.token)}`;
      setInvite({ url, qr: await QRCode.toDataURL(url, { errorCorrectionLevel: "M", margin: 2, width: 400 }) });
    } catch (err) {
      toast.error(t(err.response?.data?.message || "Could not make an invite. Please try again."));
    } finally { setInviting(false); }
  };

  const deleteGroup = async () => {
    try {
      await api.delete(`/groups/${groupId}`);
      toast.success(t("Group deleted"));
      navigate(backTo, { replace: true });
    } catch (err) {
      toast.error(t(err.response?.data?.message || "Could not save this. Please try again."));
      setRemoving(null);
    }
  };

  const remove = async () => {
    const { kind, id } = removing;
    try {
      await api.delete(kind === "bill" ? `/splits/${id}` : `/groups/${groupId}/recurring/${id}`);
      toast.success(kind === "bill" ? t("Bill deleted") : t("It will not repeat any more"));
    } catch (err) {
      toast.error(t(err.response?.data?.message || "Could not save this. Please try again."));
    }
    setRemoving(null);
    refresh();
  };

  return (
    <DashboardShell backTo={backTo} hideBottomNav>
      <PageTitle
        title={group.name}
        aside={group.isOwner && (
          <LoadingButton size="sm" variant="outline" loading={inviting} icon={<FaUserPlus aria-hidden="true" />} onClick={openInvite}>{t("Invite")}</LoadingButton>
        )}
      >
        {people.length === 1 ? t("1 person") : t("{0} people", [people.length])}
      </PageTitle>

      {broken && <Notice tone="warn" role="alert">{t("{0} does not add up, so it is not counted. The person who made it needs to fix it.", [<strong>{broken.name || t("A bill")}</strong>])}</Notice>}

      {settled && !broken ? (
        <section className="rounded-3xl bg-leaf p-6 text-center text-white">
          <Confetti />
          <img src="/art/party.webp" alt="" className="mx-auto w-full max-w-sm animate-pop" />
          <h2 className="mt-3 text-3xl">{t("Everyone has paid")}</h2>
          <p className="text-base">{t("Nobody owes anything in this group.")}</p>
        </section>
      ) : everythingToPay > 0 && (
        <section className="card" aria-label={t("Progress")}>
          <p className="text-base">{t("{0} of {1} is paid back", [<strong>{formatNPR(totals.paid)}</strong>, formatNPR(everythingToPay)])}</p>
          <div className="my-3"><Progress value={Math.min(100, Math.round((totals.paid / everythingToPay) * 100))} label={t("Paid back so far")} /></div>
          <p className="font-display text-2xl font-bold">{t("{0} left to pay", [formatNPR(totals.left)])}</p>
        </section>
      )}

      {transfers.length > 0 && (
        <section aria-labelledby="who">
          <h2 id="who" className="text-2xl">{t("Who pays who")}</h2>
          <p className="mb-3 text-base text-muted">{bills.length > 1 ? t("All {0} bills together.", [bills.length]) : ""}</p>
          <TransferList
            transfers={transfers}
            myRowId={me}
            actions={(debt, { pays, gets }) => (
              <DebtActions groupId={groupId} debt={debt} pays={pays} gets={gets} canRemind={!pays && (gets || group.isOwner)} onPay={() => setPaying(debt)} onReceived={() => setReceiving(debt)} onDone={refresh} />
            )}
          />
          {(group.isOwner || transfers.some((debt) => debt.to === me)) && (
            <LoadingButton fullWidth className="mt-3" variant="outline" icon={<FaBell aria-hidden="true" />} onClick={() => navigate(`/group/${groupId}/nudge`)}>
              {t("Remind people to pay")}
            </LoadingButton>
          )}
        </section>
      )}

      <section aria-labelledby="group-bills">
        <h2 id="group-bills" className="mb-3 text-2xl">{t("Bills")}</h2>
        {bills.length === 0 ? (
          <div className="card text-center text-base text-muted">{t("No bills yet. Add the first one below.")}</div>
        ) : (
          <ul className="space-y-3">
            {bills.map((bill) => (
              <li key={bill.id} className="card flex items-center gap-2 p-0!">
                <Link to={billPath(bill, groupId)} className="flex min-w-0 flex-1 items-center gap-3 rounded-3xl p-4">
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-bold leading-snug wrap-anywhere">
                      {bill.name || t("Bill")}
                      {bill.isRecurring && <FaSyncAlt className="ml-2 inline text-sm text-leaf" aria-label={t("Repeats")} />}
                    </span>
                    <span className="block text-sm text-muted">
                      {bill.totalAmount > 0 && bill.paidBy.length ? t("{0}, paid by {1}", [formatDate(bill.createdAt), bill.paidBy.map(firstName).join(", ")]) : formatDate(bill.createdAt)}
                    </span>
                    <span className="block text-sm text-muted">
                      {bill.totalAmount <= 0 ? t("The amount is not added yet") : bill.draw?.mode === "TREAT" ? t("A treat from {0}. Nobody owes anything.", [firstName(bill.draw.payerName)]) : bill.myShare === null ? t("You are not in this bill") : t("Your share is {0}", [formatNPR(bill.myShare)])}
                    </span>
                  </span>
                  {bill.totalAmount > 0 && <span className="shrink-0 font-display text-xl font-bold">{formatNPR(bill.totalAmount)}</span>}
                  <FaChevronRight className="shrink-0 text-leaf" aria-hidden="true" />
                </Link>
                {bill.canDelete && bills.length > 1 && (
                  <button type="button" onClick={() => setRemoving({ kind: "bill", id: bill.id, name: bill.name })} aria-label={t("Delete {0}", [bill.name || t("Bill")])} className="mr-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-muted hover:text-chilli">
                    <FaTrash aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <LoadingButton fullWidth className="mt-3" variant="outline" icon={<FaCrown aria-hidden="true" />} onClick={() => navigate(`/group/${groupId}/add?how=lucky`)}>{t("Lucky Payer")}</LoadingButton>
      </section>

      {recurring.length > 0 && (
        <section aria-labelledby="repeats" className="card">
          <h2 id="repeats" className="text-xl">{t("Bills that repeat")}</h2>
          <ul className="mt-2 divide-y divide-line">
            {recurring.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block text-base font-bold wrap-anywhere">{row.name}, {formatNPR(row.amount)}</span>
                  <span className="block text-sm text-muted">
                    {row.frequency === "WEEKLY" ? t("Every week. Next on {0}.", [formatDate(row.nextOn)]) : t("Every month. Next on {0}.", [formatDate(row.nextOn)])}
                    {row.payerName && ` ${t("{0} pays it.", [firstName(row.payerName)])}`}
                  </span>
                </span>
                {row.canStop && <LoadingButton size="sm" variant="outline" aria-label={t("Stop repeating {0}", [row.name])} onClick={() => setRemoving({ kind: "repeat", id: row.id, name: row.name })}>{t("Stop")}</LoadingButton>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Section title={t("Everyone, and where they stand")}>
        <ul className="divide-y divide-line">
          {people.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center gap-3 py-3">
              <Face name={person.name} />
              <span className="min-w-0 flex-1 basis-32 text-base font-bold wrap-anywhere">
                {person.name}
                {person.id === me && <span className="font-medium text-muted"> {t("(you)")}</span>}
              </span>
              <span className={`text-base font-bold ${person.net < 0 ? "text-chilli" : person.net > 0 ? "text-leaf-dark" : "text-muted"}`}>
                {person.net < 0 ? t("Pays {0}", [formatNPR(-person.net)]) : person.net > 0 ? t("Gets {0}", [formatNPR(person.net)]) : t("Nothing to pay")}
              </span>
            </li>
          ))}
        </ul>
        <p className="border-t border-line pt-3 text-base font-bold">{t("Spent together: {0}", [formatNPR(totals.spent)])}</p>
      </Section>

      <Section title={t("Payments so far")}>
        {payments.length === 0 ? <p className="py-2 text-base text-muted">{t("No payments yet. They show up here.")}</p> : (
          <ul className="divide-y divide-line">
            {payments.map((entry) => (
              <li key={entry.id} className="flex items-start justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="block text-base wrap-anywhere">{t("{0} paid {1}", [<strong>{entry.fromName}</strong>, <strong>{entry.toName}</strong>])}</span>
                  <span className="block text-sm text-muted">{formatDate(entry.createdAt)}, {methodName(entry.method)}</span>
                  {entry.note && !entry.note.startsWith("gateway:") && <span className="block text-sm text-muted wrap-anywhere">{entry.note}</span>}
                  <span className="block text-sm text-muted">{t("Saved by {0}", [entry.recordedByName])}</span>
                </span>
                <span className="shrink-0 text-lg font-bold text-leaf-dark">{formatNPR(entry.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t("What happened")}>
        <ActivityList groupId={groupId} version={`${bills.length}:${totals.spent}:${totals.left}:${people.length}:${recurring.length}`} />
      </Section>

      <LoadingButton fullWidth variant="ghost" icon={<FaPrint aria-hidden="true" />} onClick={() => window.print()}>{t("Print or save as PDF")}</LoadingButton>
      {group.isOwner && (
        <LoadingButton fullWidth variant="ghost" className="text-chilli!" icon={<FaTrash aria-hidden="true" />} onClick={() => setRemoving({ kind: "group" })}>{t("Delete this group")}</LoadingButton>
      )}

      {payNow && <PayDialog groupId={groupId} debt={payNow} onClose={stopPaying} onSaved={() => { stopPaying(); refresh(); }} />}
      {receiving && <ReceivedDialog groupId={groupId} debt={receiving} onClose={() => setReceiving(null)} onSaved={() => { setReceiving(null); refresh(); }} />}
      {removing?.kind === "group" && (
        <Confirm
          title={t("Delete this group?")}
          text={<>
            {t("{0} and all of its bills will be gone for everyone. You can not undo this.", [<strong>{group.name}</strong>])}
            {totals.left > 0 && <strong className="mt-3 block text-chilli">{t("{0} is not paid back yet. Nobody will see who owes it.", [formatNPR(totals.left)])}</strong>}
          </>}
          yes={t("Yes, delete it")}
          onYes={deleteGroup}
          onClose={() => setRemoving(null)}
        />
      )}
      {removing && removing.kind !== "group" && (
        <Confirm
          title={removing.kind === "bill" ? t("Delete this bill?") : t("Stop repeating?")}
          text={removing.kind === "bill" ? t("{0} will be gone for everyone in the group.", [<strong>{removing.name || t("Bill")}</strong>]) : t("{0} will not be added again. Bills already added stay.", [<strong>{removing.name}</strong>])}
          yes={removing.kind === "bill" ? t("Yes, delete it") : t("Yes, stop it")}
          onYes={remove}
          onClose={() => setRemoving(null)}
        />
      )}
      {invite && (
        <Dialog title={t("Invite a friend")} onClose={() => setInvite(null)}>
          <div className="mx-auto mb-4 w-full max-w-60 rounded-3xl bg-marigold p-3">
            <img src={invite.qr} alt={t("QR code to join {0}", [group.name])} className="aspect-square w-full rounded-2xl bg-white" />
          </div>
          <ShareButtons text={t("Join “{0}” on BaadFaad so we can share the bills:", [group.name])} url={invite.url} />
        </Dialog>
      )}

      <ActionBar>
        <LoadingButton fullWidth size="lg" icon={<FaPlus aria-hidden="true" />} onClick={() => navigate(`/group/${groupId}/add`)}>{t("Add a bill")}</LoadingButton>
      </ActionBar>
    </DashboardShell>
  );
}
