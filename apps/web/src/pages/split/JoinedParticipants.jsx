/**
 * @fileoverview Waiting room: who has joined this bill. The person who made it
 *               can add friends without a phone and move everyone on.
 * @module pages/split/JoinedParticipants
 */

import { useState, useEffect, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import { FaCheckCircle, FaQrcode, FaSpinner } from "react-icons/fa";
import api from "../../config/config";
import { useAuth } from "../../context/authState";
import useSessionSocket, { emitHostNavigate } from "../../hooks/useSessionSocket";
import { useWaitForBill } from "../../hooks/useAutoRefresh";
import toast from "react-hot-toast";
import { ConnectionPill, ParticipantListSkeleton } from "../../components/common/primitives";
import { ActionBar, Face, FlowSteps, PageTitle } from "../../components/common/kit";
import LoadingButton from "../../components/common/LoadingButton";
import ParticipantEntry from "../../components/common/ParticipantEntry";
import { realEmail } from "../../utills/email";
import { queryParam, buildPath } from "../../utills/helper";
import { t } from "../../utills/i18n";

export default function SessionLobby() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();

  const splitId = queryParam(searchParams, "splitId");
  const sessionId = queryParam(searchParams, "sessionId");
  const type = searchParams.get("type");
  const groupId = queryParam(searchParams, "groupId");
  const roomId = type === "group" ? groupId : sessionId;

  const normalizeId = (value) => {
    if (!value) return "";
    if (typeof value === "string") return value;
    if (typeof value === "object") {
      return String(value._id || value.id || "");
    }
    return String(value);
  };

  const storedUser = JSON.parse(localStorage.getItem("user") || "{}");
  const normalizedCurrentUserId = normalizeId(user?._id || user?.id || storedUser?._id || storedUser?.id);

  const fetchLobbyData = useCallback(async () => {
    try {
      let sessionData = null;
      if (sessionId) {
        try {
          sessionData = (await api.get(`/session/${sessionId}`)).data;
        } catch (err) {
          // People who joined through the group are not session members.
          if (type !== "group") throw err;
        }
        if (type !== "group") setSession(sessionData);
      }
      if (type === "group" && groupId) {
        const groupRes = await api.get(`/groups/${groupId}`);
        const grp = groupRes.data.data || groupRes.data;
        const ownerId = normalizeId(grp.createdBy?._id || grp.createdBy);
        setSession({
          name: grp.name || "Group",
          participants: [
            ...(grp.members || []).map((m) => ({ ...m, isHost: normalizeId(m._id || m.id) === ownerId })),
            ...(sessionData?.participants || []).filter((p) => p.participant && !p.user),
          ],
        });
      }
    } catch (err) {
      console.error("Failed to fetch lobby data:", err);
    } finally {
      setLoading(false);
    }
  }, [sessionId, type, groupId]);

  useEffect(() => {
    fetchLobbyData();
  }, [fetchLobbyData]);

  const handleParticipantJoined = useCallback(
    (data) => {
      if (data?.newParticipant?.name) {
        toast.success(t("{0} joined", [data.newParticipant.name]));
      }
      // The broadcast is a flattened summary; refetch the authoritative list.
      fetchLobbyData();
    },
    [fetchLobbyData]
  );

  const handleHostNavigate = useCallback(
    (data) => {
      if (data.path) {
        navigate(data.path);
      }
    },
    [navigate]
  );

  const { connectionStatus } = useSessionSocket(
    roomId,
    handleParticipantJoined,
    handleHostNavigate,
    null,
    fetchLobbyData
  );

  const rawParticipants = session?.participants || [];
  const uniqueParticipants = [];
  const seenParticipantKeys = new Set();

  rawParticipants.forEach((p, index) => {
    const participantId = normalizeId(p.user || p.participant || p._id || p.id);
    const participantName =
      p.name ||
      p.user?.name ||
      p.participant?.name ||
      p.email ||
      p.user?.email ||
      `Friend ${index + 1}`;

    const key = participantId || `name:${participantName.toLowerCase()}`;
    if (!seenParticipantKeys.has(key)) {
      seenParticipantKeys.add(key);
      const isYou = Boolean(normalizedCurrentUserId) && participantId === normalizedCurrentUserId;

      uniqueParticipants.push({
        id: key,
        rowId: p._id || p.id,
        name: participantName,
        isHost: typeof p.isHost === "boolean" ? p.isHost : index === 0,
        isGuest: Boolean(p.participant) && !p.user,
        email: realEmail(p.email),
        isYou,
      });
    }
  });

  const isCurrentUserHost = uniqueParticipants.some((p) => p.isYou && p.isHost);
  // Follow the host once the bill is saved, even without live updates.
  useWaitForBill(splitId, !loading && uniqueParticipants.length > 0 && !isCurrentUserHost, () =>
    navigate(buildPath("/split/breakdown", { splitId, sessionId, type, groupId }))
  );
  const canAddGuests = isCurrentUserHost && Boolean(sessionId) && type !== "group";
  const [guestBusy, setGuestBusy] = useState(false);

  const handleAddParticipant = async (updatedList) => {
    // Host adds a friend without a phone; they get a share like everyone else.
    const newlyAdded = updatedList[updatedList.length - 1];
    if (!newlyAdded?.name || !sessionId) return;
    setGuestBusy(true);
    try {
      await api.post(`/session/${sessionId}/guests`, { name: newlyAdded.name.trim(), email: newlyAdded.email || "" });
      toast.success(t("{0} added", [newlyAdded.name.trim()]));
      await fetchLobbyData();
    } catch (e) {
      toast.error(t(e?.response?.data?.message) || t("Could not add this friend"));
    } finally {
      setGuestBusy(false);
    }
  };

  const handleRemoveGuest = async (participant) => {
    if (!participant.rowId || !sessionId) return;
    setGuestBusy(true);
    try {
      await api.delete(`/session/${sessionId}/guests/${participant.rowId}`);
      toast.success(t("{0} removed", [participant.name]));
      await fetchLobbyData();
    } catch (e) {
      toast.error(t(e?.response?.data?.message) || t("Could not remove this friend"));
    } finally {
      setGuestBusy(false);
    }
  };

  const handleContinue = () => {
    const path = buildPath("/split/scan", { splitId, sessionId, type, groupId });
    if (roomId) emitHostNavigate(roomId, path);
    navigate(path);
  };

  return (
    <DashboardShell hideBottomNav backTo="/dashboard">
      <FlowSteps step={2} />
      <PageTitle title={t("Is everyone here?")} aside={<ConnectionPill status={connectionStatus} />}>
        {session?.name ? `${session.name}. ` : ""}{t("Friends show up here when they join.")}
      </PageTitle>

      <section className="card">
        <h2 className="mb-3 text-xl" aria-live="polite">
          {uniqueParticipants.length === 1 ? t("1 person") : t("{0} people", [uniqueParticipants.length])}
        </h2>
        {loading ? (
          <ParticipantListSkeleton />
        ) : uniqueParticipants.length === 0 ? (
          <p className="py-6 text-center text-base text-muted">{t("Nobody has joined yet. Show them the QR code.")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {uniqueParticipants.map((p) => (
              <li key={p.id} className="flex min-h-16 items-center gap-3 py-2">
                <Face name={p.name} />
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-bold leading-snug wrap-break-word">{p.name}</span>
                  <span className="flex gap-2 text-sm text-muted">
                    {p.isYou && <span>{t("You")}</span>}
                    {p.isHost && <span>{t("Made this split")}</span>}
                    {p.isGuest && !p.isHost && <span className="wrap-anywhere">{(isCurrentUserHost && p.email) || t("Added by the host")}</span>}
                  </span>
                </span>
                {p.isGuest && canAddGuests ? (
                  <button
                    type="button"
                    onClick={() => handleRemoveGuest(p)}
                    disabled={guestBusy}
                    aria-label={t("Remove {0}", [p.name])}
                    className="min-h-12 rounded-xl px-3 text-base font-bold text-chilli hover:bg-chilli-soft disabled:opacity-50"
                  >
                    {t("Remove")}
                  </button>
                ) : (
                  <FaCheckCircle className="mr-2 shrink-0 text-2xl text-leaf" aria-label={t("Joined")} />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <LoadingButton
        fullWidth
        variant="outline"
        icon={<FaQrcode aria-hidden="true" />}
        onClick={() => navigate(buildPath("/split/ready", { splitId, sessionId, type, groupId }))}
      >
        {t("Show the QR code")}
      </LoadingButton>

      {canAddGuests && (
        <section className="card">
          <h2 className="text-xl">{t("Is someone not here?")}</h2>
          <p className="mb-3 text-base text-muted">{t("Add them yourself. You can mark their share as paid later.")}</p>
          <ParticipantEntry participants={[]} onChange={handleAddParticipant} disabled={guestBusy} />
        </section>
      )}

      <ActionBar>
        {isCurrentUserHost ? (
          <LoadingButton fullWidth size="lg" onClick={handleContinue}>
            {t("Next: add the bill")}
          </LoadingButton>
        ) : (
          <p role="status" className="flex min-h-13 items-center justify-center gap-3 text-center text-base font-bold">
            <FaSpinner className="shrink-0 animate-spin text-leaf" aria-hidden="true" />
            {t("Your friend is adding the bill. Please wait.")}
          </p>
        )}
      </ActionBar>
    </DashboardShell>
  );
}
