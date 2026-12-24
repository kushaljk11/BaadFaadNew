/**
 * @fileoverview Join Split Page
 * @description Handles the flow when a user joins an existing session via
 *              a shared link or QR code. Reads the sessionId from URL params,
 *              calls the join API with the current user's info, stores session
 *              data in sessionStorage, and navigates to the appropriate step
 *              in the split flow.
 *
 * @module pages/split/JoinSplit
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate, useSearchParams, useLocation } from "react-router-dom";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import LoadingButton from "../../components/common/LoadingButton";
import { Face, PageTitle } from "../../components/common/kit";
import { FaSpinner } from "react-icons/fa";
import api from "../../config/config";
import toast from "react-hot-toast";
import { useAuth } from "../../context/authState";
import { queryParam } from "../../utills/helper";
import { t } from "../../utills/i18n";

export default function JoinSplit() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, login } = useAuth();
  const currentUserId = user?._id || user?.id;
  const location = useLocation();
  const [joining, setJoining] = useState(false);
  const [detectedType, setDetectedType] = useState(null);
  const joinAttemptKeyRef = useRef("");

  const splitId = queryParam(searchParams, "splitId");
  const sessionId = queryParam(searchParams, "sessionId");
  const groupId = queryParam(searchParams, "groupId");
  const inviteToken = searchParams.get("invite");
  const type = searchParams.get("type");
  const pathname = location.pathname || '';

  

  // If link doesn't include explicit type, detect whether the splitId belongs to a group
  useEffect(() => {
    const detect = async () => {
      if (type || !splitId) return;
      try {
        const res = await api.get(`/groups/by-split/${splitId}`);
        if (res?.data?.success) {
          setDetectedType('group');
        } else {
          setDetectedType('session');
        }
      } catch (err) {
        console.warn('groups/by-split failed', err);
        // 404 -> not a group, treat as session. Other errors -> default to session.
        setDetectedType('session');
      }
    };
    detect();
  }, [type, splitId]);

  // Guest fields for unauthenticated session joins
  const [guestName, setGuestName] = useState('');

  const handleJoin = useCallback(async () => {
    const effectiveTypeLocal = (pathname.includes('/group') ? 'group' : (pathname.includes('/session') ? 'session' : (type || detectedType || 'session')));
    const joinKey = `${effectiveTypeLocal}:${splitId || ""}:${sessionId || ""}:${groupId || ""}:${inviteToken || ""}:${currentUserId || ""}`;
    if (joinAttemptKeyRef.current === joinKey) return;

    // Validate depending on link type
    if (effectiveTypeLocal === 'group') {
      if (!groupId || !inviteToken) {
        toast.error(t("This link does not work. Ask your friend to send it again."));
        return;
      }
    } else {
      if (!sessionId || !inviteToken) {
        toast.error(t("This link does not work. Ask your friend to send it again."));
        return;
      }
    }

    if (!currentUserId) {
      toast.error(t("Please sign in to join"));
      try {
        localStorage.setItem('postAuthRedirect', JSON.stringify({ pathname: location.pathname, search: location.search }));
      } catch (e) { console.warn('postAuthRedirect save failed', e); }
      navigate("/login", { state: { from: location } });
      return;
    }

    setJoining(true);
    joinAttemptKeyRef.current = joinKey;
    const toastId = toast.loading(t("Joining..."));

    try {
      const payload = { inviteToken };

      if (effectiveTypeLocal === 'group' && groupId) {
        try {
          await api.post(`/groups/${groupId}/join`, payload);
        } catch (groupJoinErr) {
          if (sessionId) {
            await api.post(`/session/join/${sessionId}`, payload);
          } else {
            throw groupJoinErr;
          }
        }
        toast.dismiss(toastId);
        toast.success(t("You are in"));
        // An invite to a running group has no single bill to wait for.
        if (!splitId) { navigate(`/group/${groupId}/settlement`, { replace: true }); return; }
        navigate(`/split/joined?splitId=${splitId}&groupId=${groupId}&type=group${sessionId ? `&sessionId=${sessionId}` : ''}`);
      } else if (sessionId) {
        await api.post(`/session/join/${sessionId}`, payload);
        toast.dismiss(toastId);
        toast.success(t("You are in"));
        navigate(`/split/joined?splitId=${splitId}&sessionId=${sessionId}&type=${type || 'session'}`);
      }
    } catch (err) {
      console.error("Failed to join session:", err);
      joinAttemptKeyRef.current = "";
      toast.dismiss(toastId);
      toast.error(t(err.response?.data?.message) || t("Could not join. Please try again."));
    } finally {
      setJoining(false);
    }
  }, [currentUserId, sessionId, groupId, inviteToken, type, detectedType, pathname, navigate, location, splitId]);

  // Auto-join when user becomes available
  useEffect(() => {
    if (currentUserId && (sessionId || groupId)) {
      handleJoin();
    }
  }, [currentUserId, sessionId, groupId, handleJoin]);

  if (joining) {
    return (
      <DashboardShell hideBottomNav>
        <div role="status" className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
          <FaSpinner className="animate-spin text-5xl text-leaf" aria-hidden="true" />
          <p className="font-display text-2xl font-bold">{t("Taking you in...")}</p>
        </div>
      </DashboardShell>
    );
  }

  // Prefer explicit pathname segments (/group or /session), then query `type`, then detection
  const effectiveType = (pathname.includes('/group') ? 'group' : (pathname.includes('/session') ? 'session' : (type || detectedType || 'session')));

  const goToLogin = () => {
    try {
      localStorage.setItem('postAuthRedirect', JSON.stringify({ pathname: location.pathname, search: location.search }));
    } catch (e) { console.warn(e); }
    navigate('/login', { state: { from: location } });
  };

  const joinAsGuest = async (e) => {
    e.preventDefault();
    if (!guestName.trim()) return toast.error(t("Please type your name"));
    setJoining(true);
    const tId = toast.loading(t("Joining..."));
    try {
      const authResponse = await api.post('/auth/continue', { fullName: guestName.trim() });
      const guestUser = authResponse.data?.user;
      const guestToken = authResponse.data?.token;
      if (!guestUser || !guestToken) throw new Error('Guest authentication failed');
      login(guestUser, guestToken);
      await api.post(`/session/join/${sessionId}`, { inviteToken });
      toast.dismiss(tId); toast.success(t("You are in"));
      navigate(`/split/joined?splitId=${splitId}&sessionId=${sessionId}&type=${type || 'session'}`);
    } catch (err) {
      toast.dismiss(tId); toast.error(t(err.response?.data?.message) || t("Could not join. Please try again."));
    } finally { setJoining(false); }
  };

  if (!user) {
    // Session links let people join with only a name; groups need an account.
    if (effectiveType === 'session') {
      return (
        <DashboardShell hideBottomNav>
          <PageTitle title={t("Your friend invited you")}>{t("Type your name to join the bill. You do not need an account.")}</PageTitle>
          <form onSubmit={joinAsGuest} className="card space-y-4">
            <div>
              <label htmlFor="guestName" className="mb-2 block text-lg font-bold">{t("Your name")}</label>
              <input id="guestName" autoComplete="given-name" value={guestName} onChange={(e) => setGuestName(e.target.value)} className="field" placeholder={t("Type your name")} />
            </div>
            <LoadingButton type="submit" fullWidth size="lg">{t("Join")}</LoadingButton>
          </form>
          <LoadingButton fullWidth variant="ghost" onClick={goToLogin}>{t("I have an account. Sign in")}</LoadingButton>
        </DashboardShell>
      );
    }

    return (
      <DashboardShell hideBottomNav>
        <PageTitle title={t("Sign in to join this group")}>{t("Groups are saved to your account, so you need to sign in first.")}</PageTitle>
        <LoadingButton fullWidth size="lg" onClick={goToLogin}>{t("Sign in")}</LoadingButton>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell backTo="/dashboard">
      <PageTitle title={effectiveType === 'group' ? t("Join this group") : t("Join this bill")}>{t("You will join with this name.")}</PageTitle>
      <div className="card flex items-center gap-4">
        <Face name={user?.name || "You"} size="lg" />
        <p className="min-w-0 text-xl font-bold wrap-break-word">{user?.name || t("You")}</p>
      </div>
      <LoadingButton fullWidth size="lg" onClick={handleJoin}>{t("Join")}</LoadingButton>
    </DashboardShell>
  );
}
