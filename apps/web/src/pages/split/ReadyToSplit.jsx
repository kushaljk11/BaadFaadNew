/**
 * @fileoverview Step 2 of splitting a bill: show the QR code or send the link.
 * @module pages/split/ReadyToSplit
 */

import { useState, useEffect, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/authState";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import {
  FaCopy,
  FaCheck,
  FaShareAlt,
  FaQrcode,
} from "react-icons/fa";
import api from "../../config/config";
import useSessionSocket from "../../hooks/useSessionSocket";
import { ConnectionPill, SkeletonCard } from "../../components/common/primitives";
import { ActionBar, FlowSteps, PageTitle } from "../../components/common/kit";
import LoadingButton from "../../components/common/LoadingButton";
import { queryParam, buildPath } from "../../utills/helper";
import toast from "react-hot-toast";
import QRCode from "qrcode";
import { t } from "../../utills/i18n";

export default function ReadyToSplit() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [copied, setCopied] = useState(false);
  const [session, setSession] = useState(null);
  const [group, setGroup] = useState(null);
  const [loading, setLoading] = useState(true);

  const splitId = queryParam(searchParams, "splitId");
  const sessionId = queryParam(searchParams, "sessionId");
  const type = searchParams.get("type");
  const groupId = queryParam(searchParams, "groupId");
  const inviteToken = searchParams.get("invite");
  const { isAuthenticated } = useAuth();

  const fetchSession = useCallback(async () => {
    if (!sessionId) {
      setLoading(false);
      return;
    }

    try {
      const response = await api.get(`/session/${sessionId}`);
      setSession(response.data);

      if ((groupId || type === "group") && groupId) {
        try {
          const groupRes = await api.get(`/groups/${groupId}`);
          const groupData = groupRes.data?.data || groupRes.data;
          setGroup(groupData);
        } catch (groupErr) {
          console.warn("Failed to fetch group QR:", groupErr);
        }
      }
    } catch (err) {
      console.error("Failed to fetch session:", err);
    } finally {
      setLoading(false);
    }
  }, [sessionId, groupId, type]);

  useEffect(() => {
    fetchSession();
  }, [fetchSession]);

  const handleParticipantJoined = useCallback((data) => {
    if (data?.newParticipant?.name) toast.success(t("{0} joined", [data.newParticipant.name]));
    // Group joins carry group members, session joins carry session rows:
    // refetch rather than trusting either payload shape.
    fetchSession();
  }, [fetchSession]);

  // Group invites join the group, so listen on the group room for group splits.
  const { connectionStatus } = useSessionSocket(
    type === "group" && groupId ? groupId : sessionId,
    handleParticipantJoined,
    null,
    null,
    fetchSession
  );

  const splitName = session?.name || "Your bill";

  const getJoinLink = () => {
    return groupId || type === "group"
      ? `${window.location.origin}/group/join?groupId=${groupId || ""}&splitId=${splitId}&type=group&invite=${encodeURIComponent(
          inviteToken || ""
        )}`
      : `${window.location.origin}/session/join?splitId=${splitId}&sessionId=${sessionId}&type=session&invite=${encodeURIComponent(
          inviteToken || ""
        )}`;
  };

  const handleCopyLink = async () => {
    const link = getJoinLink();
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (e) {
      console.warn("Clipboard copy failed", e);
    }
  };

  const handleNativeShare = async () => {
    const link = getJoinLink();
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Join ${splitName} on BaadFaad`,
          text: `Join our bill split for ${splitName}:`,
          url: link,
        });
      } catch (e) {
        // Share dismissed
      }
    } else {
      handleCopyLink();
    }
  };

  const handleGoToLobby = () => {
    if (!isAuthenticated && (type === "session" || (!type && !groupId))) {
      navigate(
        `/session/join?splitId=${splitId}&sessionId=${sessionId}&invite=${encodeURIComponent(
          inviteToken || ""
        )}`
      );
      return;
    }

    navigate(
      buildPath("/split/joined", { splitId, sessionId, type: type || (groupId ? "group" : "session"), groupId })
    );
  };

  // Draw the QR in the browser from the same link "Copy link" shares, so it
  // always points at the site the host is using. The server-made QR bakes in
  // the API's QR_BASE_URL at creation time (it showed localhost in production),
  // so it is only a fallback when the page has no invite token to build from.
  const joinLink = inviteToken ? getJoinLink() : null;
  const [localQr, setLocalQr] = useState(null);
  useEffect(() => {
    if (!joinLink) {
      setLocalQr(null);
      return undefined;
    }
    let cancelled = false;
    QRCode.toDataURL(joinLink, { errorCorrectionLevel: "M", margin: 1, width: 300 })
      .then((url) => { if (!cancelled) setLocalQr(url); })
      .catch((err) => console.warn("QR generation failed", err));
    return () => { cancelled = true; };
  }, [joinLink]);

  const qrCodeImage =
    localQr ||
    (groupId || type === "group" ? group?.qrCode || session?.qrCode : session?.qrCode);

  const participantCount = (type === "group" && group?.members ? group.members.length : session?.participants?.length) || 0;

  return (
    <DashboardShell hideBottomNav backTo="/dashboard">
      <FlowSteps step={2} />
      <PageTitle title={t("Invite your friends")} aside={<ConnectionPill status={connectionStatus} />}>
        {t("Friends point their phone camera at this code. That is all.")}
      </PageTitle>

      {loading ? (
        <SkeletonCard lines={6} />
      ) : (
        <section className="card text-center">
          <h2 className="text-2xl wrap-break-word">{splitName}</h2>
          <div className="mx-auto mt-4 w-full max-w-72 rounded-3xl bg-marigold p-4">
            {qrCodeImage ? (
              <img src={qrCodeImage} alt={t("QR code to join {0}", [splitName])} className="aspect-square w-full rounded-2xl bg-white object-contain p-2" />
            ) : (
              <div className="flex aspect-square w-full items-center justify-center rounded-2xl bg-white text-6xl text-muted">
                <FaQrcode aria-hidden="true" />
              </div>
            )}
          </div>

          <p className="mt-4 text-lg font-bold" aria-live="polite">
            {participantCount === 1 ? t("1 person is here") : t("{0} people are here", [participantCount])}
          </p>

          <div className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-2">
            <LoadingButton variant="outline" onClick={handleNativeShare} icon={<FaShareAlt aria-hidden="true" />}>
              {t("Send the link")}
            </LoadingButton>
            <LoadingButton
              variant="outline"
              onClick={handleCopyLink}
              icon={copied ? <FaCheck className="text-leaf" aria-hidden="true" /> : <FaCopy aria-hidden="true" />}
            >
              {copied ? t("Link copied") : t("Copy the link")}
            </LoadingButton>
          </div>
        </section>
      )}

      <button type="button" onClick={handleGoToLobby} className="flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl text-base font-bold text-leaf-dark underline underline-offset-4">
        {t("See who joined, or add someone without a phone")}
      </button>

      <ActionBar>
        <LoadingButton
          fullWidth
          size="lg"
          onClick={() =>
            navigate(buildPath("/split/scan", { splitId, sessionId, type: type || (groupId ? "group" : "session"), groupId }))
          }
        >
          {t("Next: add the bill")}
        </LoadingButton>
      </ActionBar>
    </DashboardShell>
  );
}
