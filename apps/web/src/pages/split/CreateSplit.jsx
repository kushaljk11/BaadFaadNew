/**
 * @fileoverview Step 1 of splitting a bill: give it a name.
 *               Friends and the way to share are optional here; both can be
 *               set later, so they stay folded away.
 * @module pages/split/CreateSplit
 */

import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import {
  FaBalanceScale,
  FaPercentage,
  FaListUl,
  FaCoins,
  FaExclamationCircle,
  FaChevronDown,
  FaReceipt,
  FaUsers,
} from "react-icons/fa";
import api from "../../config/config";
import toast from "react-hot-toast";
import { ActionBar, Choice, FlowSteps, PageTitle } from "../../components/common/kit";
import LoadingButton from "../../components/common/LoadingButton";
import ParticipantEntry from "../../components/common/ParticipantEntry";
import { t } from "../../utills/i18n";

const SPLIT_METHODS = [
  {
    id: "equal",
    title: "Everyone pays the same",
    desc: "The easiest way",
    icon: FaBalanceScale,
  },
  {
    id: "item_based",
    title: "Pay for what you ate",
    desc: "Choose who had each item",
    icon: FaListUl,
  },
  {
    id: "percentage",
    title: "By percent",
    desc: "For example 60% and 40%",
    icon: FaPercentage,
  },
  {
    id: "custom",
    title: "Type the amounts",
    desc: "You decide each share",
    icon: FaCoins,
  },
];

const QUICK_NAMES = {
  session: ["Momo", "Dinner", "Coffee", "Taxi"],
  group: ["Our flat", "Trip", "Office lunch", "Family"],
};

export default function CreateSplit() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [splitName, setSplitName] = useState("");
  const [splitType, setSplitType] = useState("equal");
  const [participants, setParticipants] = useState([]);
  const [mode, setMode] = useState(() => (searchParams.get("type") === "group" ? "group" : "session")); // 'session' or 'group'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleCreate = async () => {
    const trimmed = splitName.trim();
    if (!trimmed) {
      setError(t("Type a name first, for example Dinner"));
      return;
    }
    setError("");
    setLoading(true);

    try {
      const userData = JSON.parse(localStorage.getItem("user") || "{}");
      const userId = userData._id || userData.id;

      if (mode === "group") {
        const userEmail = String(userData.email || "").toLowerCase();
        const isOAuthUser = Boolean(userEmail) && !userEmail.endsWith("@local");

        if (!isOAuthUser) {
          toast.error(t("To make a group, sign in with Google first"));
          navigate("/login", {
            state: { from: { pathname: "/split/create", search: "?type=group" } },
          });
          return;
        }
      }

      // 1. Create Split Record
      // The bill total is unknown until items are added, so the split starts
      // as equal; the chosen method is applied on the breakdown screen.
      const splitPayload = {
        splitType: "equal",
        totalAmount: 0,
        name: trimmed,
      };

      const validParticipants = (participants || [])
        .filter((p) => p && p.name && p.name.trim())
        .map((p) => ({ name: p.name.trim(), email: p.email || "" }));

      if (validParticipants.length > 0) {
        splitPayload.participants = validParticipants;
      }

      const splitRes = await api.post("/splits", splitPayload);
      const split = splitRes.data.split;
      if (splitType !== "equal") {
        try { localStorage.setItem(`splitMethod:${split._id}`, splitType); } catch { /* storage unavailable */ }
      }

      // 2. Create Live Session
      const sessionRes = await api.post("/session", {
        name: trimmed,
        splitId: split._id,
        userId,
      });
      const session = sessionRes.data.session;
      const inviteToken = new URL(sessionRes.data.inviteUrl).searchParams.get("invite");

      if (mode === "group") {
        const groupRes = await api.post("/groups", {
          name: trimmed,
          description: `Group created on ${new Date().toLocaleDateString()}`,
          createdBy: userId,
          members: [userId],
          splitId: split._id,
          sessionId: session._id,
        });
        const groupId = groupRes.data?.data?.id || groupRes.data?.data?._id || groupRes.data?.id;
        let groupInviteToken = inviteToken;
        if (groupRes.data?.inviteUrl) {
          try {
            groupInviteToken = new URL(groupRes.data.inviteUrl).searchParams.get("invite") || inviteToken;
          } catch {}
        }

        toast.success(t("Group is ready"));
        navigate(
          `/split/ready?splitId=${split._id}&sessionId=${session._id}&type=group&groupId=${groupId}&invite=${encodeURIComponent(
            groupInviteToken || inviteToken || ""
          )}`
        );
      } else {
        toast.success(t("Ready. Now invite your friends"));
        navigate(
          `/split/ready?splitId=${split._id}&sessionId=${session._id}&type=session&invite=${encodeURIComponent(
            inviteToken || ""
          )}`
        );
      }
    } catch (err) {
      console.error("Failed to create split:", err);
      const fieldErrors = Array.isArray(err.response?.data?.errors)
        ? err.response.data.errors.map((e) => e.message || `${e.field}: invalid`).join(", ")
        : "";
      const msg =
        fieldErrors ||
        err.response?.data?.message ||
        err.response?.data?.error ||
        err.message ||
        "That did not work. Please try again.";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <DashboardShell hideBottomNav backTo="/dashboard">
      <FlowSteps step={1} />
      <PageTitle title={mode === "group" ? t("Make a new group") : t("Split a bill")}>
        {t("Give it a name. Everything else can wait.")}
      </PageTitle>

      <section className="card">
        <label htmlFor="splitName" className="mb-2 block text-lg font-bold">
          {t("What is it for?")}
        </label>
        <input
          id="splitName"
          type="text"
          value={splitName}
          onChange={(e) => {
            setSplitName(e.target.value);
            if (error) setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && splitName.trim() && !loading) {
              e.preventDefault();
              handleCreate();
            }
          }}
          placeholder={t("Type a name")}
          className={`field ${error ? "border-chilli!" : ""}`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "splitName-error" : undefined}
        />
        {error && (
          <p id="splitName-error" role="alert" className="mt-2 flex items-start gap-2 text-sm font-bold text-chilli">
            <FaExclamationCircle className="mt-1 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t("Quick names")}>
          {QUICK_NAMES[mode].map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => { setSplitName(t(name)); setError(""); }}
              className="min-h-12 rounded-full border-2 border-line px-4 text-base font-medium hover:border-leaf"
            >
              {t(name)}
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <h2 className="text-xl">{t("Will you use it again?")}</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Choice icon={FaReceipt} title={t("Just once")} hint={t("One meal, one bill")} selected={mode === "session"} onClick={() => setMode("session")} />
          <Choice icon={FaUsers} title={t("Keep as a group")} hint={t("Flat, trip, office. Needs Google sign-in")} selected={mode === "group"} onClick={() => setMode("group")} />
        </div>
      </section>

      <details className="card group">
        <summary className="flex min-h-12 items-center justify-between gap-3 text-lg font-bold">
          <span>
            {t("More choices")}
            <span className="block text-sm font-medium text-muted">{t("Add friends now, or choose how to share. You can also do this later.")}</span>
          </span>
          <FaChevronDown className="shrink-0 text-leaf transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>

        <div className="mt-5 space-y-6 border-t border-line pt-5">
          <div>
            <h2 className="mb-2 text-xl">{t("Add friends")}</h2>
            <ParticipantEntry participants={participants} onChange={setParticipants} />
          </div>
          <div>
            <h2 className="mb-2 text-xl">{t("How do you want to share it?")}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {SPLIT_METHODS.map((m) => (
                <Choice key={m.id} icon={m.icon} title={m.title} hint={m.desc} selected={splitType === m.id} onClick={() => setSplitType(m.id)} />
              ))}
            </div>
          </div>
        </div>
      </details>

      <ActionBar>
        <LoadingButton fullWidth size="lg" loading={loading} loadingText={t("Getting ready...")} onClick={handleCreate}>
          {t("Next: invite friends")}
        </LoadingButton>
      </ActionBar>
    </DashboardShell>
  );
}
