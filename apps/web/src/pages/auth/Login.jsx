/**
 * @fileoverview Login Page
 * @description Authentication page supporting:
 *              - Quick login via name (creates or finds user on backend)
 *              - Google OAuth 2.0 one-click sign-in
 *              On successful login, stores JWT & user data in localStorage
 *              via AuthContext and navigates to the dashboard.
 *
 * @module pages/auth/Login
 */
import { useState, useContext } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import logo from '@root-assets/Logo-01.png';
import api from '../../config/config';
import { API_URL, BASE_URL } from '../../config/config';
import { AuthContext } from '../../context/authState';
import { isNepali, setNepali } from '../../utills/i18n';
import LoadingButton from '../../components/common/LoadingButton';
import { Notice } from '../../components/common/kit';
import { t } from '../../utills/i18n';

const GoogleIcon = () => (
  <svg className="h-6 w-6 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
);

const Login = () => {
  const [fullName, setFullName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(() =>
    new URLSearchParams(window.location.search).get('error') === 'google' ? t('Google sign-in did not finish. Try again, or use your name.') : ''
  );
  const navigate = useNavigate();
  const location = useLocation();
  // Determine whether the visitor was redirected here from a session or group link
  const from = location.state?.from;
  let incomingType = null;
  try {
    if (from?.search) {
      const sp = new URLSearchParams(from.search);
      incomingType = sp.get('type');
      // If the link contains a groupId param, treat it as a group link
      if (!incomingType && sp.get('groupId')) incomingType = 'group';
    }
    // Also treat explicit group paths as group links
    if (!incomingType && from?.pathname && from.pathname.includes('/group')) {
      incomingType = 'group';
    }
  } catch (e) {}
  const { login } = useContext(AuthContext);
  const handleGoogleLogin = () => {
    const trimmedName = fullName.trim();
    if (trimmedName) {
      localStorage.setItem('pendingFullName', trimmedName);
    } else {
      localStorage.removeItem('pendingFullName');
    }
    // Persist redirect after OAuth flow
    if (from) {
      try {
        localStorage.setItem('postAuthRedirect', JSON.stringify({ pathname: from.pathname, search: from.search }));
      } catch {}
    }
    const backendBaseUrl = BASE_URL || API_URL?.replace(/\/api\/?$/, '') || window.location.origin;
    const googleAuthUrl = `${backendBaseUrl}/api/auth/google`;
    window.location.href = googleAuthUrl;
  };

  const handleContinue = async () => {
    if (!fullName.trim()) {
      setError(t("Type your name first"));
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const response = await api.post('/auth/continue', { fullName: fullName.trim() });
      const { token, user } = response.data;
      login(user, token);

      // If redirected from a session link, auto-join the session on behalf of the user
      try {
        let targetFrom = from;
        const stored = localStorage.getItem('postAuthRedirect');
        if (!targetFrom && stored) {
          try { targetFrom = JSON.parse(stored); } catch {}
        }
        if (targetFrom?.search) {
          const sp = new URLSearchParams(targetFrom.search);
          const t = sp.get('type');
          const sessionId = sp.get('sessionId');
          const splitId = sp.get('splitId');
          const inviteToken = sp.get('invite');
          if (t === 'session' && sessionId) {
              await api.post(`/session/join/${sessionId}`, { inviteToken });
              // navigate to joined room explicitly
              navigate(`/split/joined?splitId=${splitId}&sessionId=${sessionId}&type=${t}`, { replace: true });
              return;
            }
        }
      } catch (err) {
        // ignore join errors and fall back to redirect
        console.error('Auto-join failed:', err);
      }

      // Redirect back to original location if available
      const stored = localStorage.getItem('postAuthRedirect');
      if (from) {
        navigate(from.pathname + (from.search || ''), { replace: true });
      } else if (stored) {
        try {
          const parsed = JSON.parse(stored);
          localStorage.removeItem('postAuthRedirect');
          navigate(parsed.pathname + (parsed.search || ''), { replace: true });
        } catch {
          navigate('/split/create', { replace: true });
        }
      } else {
        navigate('/split/create', { replace: true });
      }
    } catch (err) {
      console.error('Error continuing:', err);
      setError(t(err.response?.data?.message) || t("Could not sign you in. Check your internet and try again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-page px-4 py-8">
      <button type="button" lang={isNepali() ? 'en' : 'ne'} onClick={() => setNepali(!isNepali())} className="mb-3 min-h-12 rounded-full border-2 border-line bg-white px-5 text-base font-bold hover:border-leaf">
        {isNepali() ? 'English' : 'नेपालीमा हेर्नुहोस्'}
      </button>
      <Link to="/" className="mb-2 flex min-h-12 items-center gap-3" aria-label={t("BaadFaad home")}>
        <img src={logo} alt="" className="h-14 w-14 object-contain" />
        <span className="font-display text-3xl font-bold">{t("BaadFaad")}</span>
      </Link>

      <img src="/art/friends.webp" alt="" className="-mb-4 w-72 animate-peek" />
      <div className="card relative w-full max-w-md">
        <h1 className="text-center text-3xl">{t("Welcome")}</h1>
        <p className="mt-1 mb-5 text-center text-base text-muted">{t("Google keeps your bills safe if you change phones.")}</p>

        {error && <Notice tone="bad" role="alert" className="mb-4">{error}</Notice>}

        <LoadingButton fullWidth size="lg" variant="outline" onClick={handleGoogleLogin} icon={<GoogleIcon />}>
          {t("Continue with Google")}
        </LoadingButton>

        <p className="my-5 flex items-center gap-3 text-base text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">{t("or just use your name")}</p>

        <form onSubmit={(e) => { e.preventDefault(); handleContinue(); }}>
          <label htmlFor="fullName" className="mb-1.5 block text-base font-bold">{t("Your name")}</label>
          <input id="fullName" type="text" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder={t("Type your name")} className="field" />
          <LoadingButton type="submit" fullWidth size="lg" className="mt-4" loading={submitting} loadingText={t("Signing in...")}>
            {t("Continue")}
          </LoadingButton>
        </form>
      </div>

      <p className="mt-6 max-w-md text-center text-sm text-muted">
        {t("We only use your name and email to run your bills.")}<br />
        <Link to="/privacy" className="inline-block py-3 font-bold text-leaf-dark underline underline-offset-4">{t("Privacy")}</Link>{' · '}
        <Link to="/terms" className="inline-block py-3 font-bold text-leaf-dark underline underline-offset-4">{t("Rules")}</Link>{' · '}
        <Link to="/contact" className="inline-block py-3 font-bold text-leaf-dark underline underline-offset-4">{t("Questions? Contact us")}</Link>
      </p>
    </main>
  );
};

export default Login;
