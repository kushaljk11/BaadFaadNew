/**
 * @fileoverview Application Root Component
 * @description Defines the top-level React component tree for BaadFaad.
 *              Wraps everything in AuthProvider for global auth state,
 *              sets up React Router with public routes (landing, about, contact, login)
 *              and protected routes (dashboard, splits, groups, settlements).
 *              Shows a full-screen loader while auth state is being resolved.
 *
 * @module App
 */
import './App.css'
import { lazy, Suspense } from 'react'
import { Toaster } from 'react-hot-toast'
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import Landing from './pages/landing/Landing'
import { AuthProvider } from './context/authContext'
import { useAuth } from './context/authState'
import ProtectedRoute from './components/common/ProtectedRoute'
import PublicRoute from './components/common/PublicRoute'
import ScrollKeeper from './components/common/ScrollKeeper'
import Loader from './components/common/Loader'
import { useLocaleKey } from './utills/i18n'
import useNetworkStatus from './hooks/useNetworkStatus'
import { ErrorBoundary, OfflineBanner } from './components/common/primitives'

// After a deploy, a tab (or the PWA cache) still running the previous build asks
// for page chunks whose hashed names no longer exist. Reload once to pick up the
// new build instead of showing "Something went wrong". The timestamp guard stops
// a reload loop if the chunk is genuinely broken.
const RELOAD_KEY = 'baadfaad:chunk-reload-at'
const lazyPage = (load) =>
  lazy(() =>
    load().catch((error) => {
      const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0)
      if (Date.now() - last > 10_000) {
        sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
        window.location.reload()
        return new Promise(() => {}) // keep the loader up while the page reloads
      }
      throw error
    })
  )

const AboutUs = lazyPage(() => import('./pages/landing/AboutUs'))
const Features = lazyPage(() => import('./pages/landing/Features'))
const HowItWorks = lazyPage(() => import('./pages/landing/HowItWorks'))
const Help = lazyPage(() => import('./pages/landing/Help'))
const Install = lazyPage(() => import('./pages/landing/Install'))
const Contact = lazyPage(() => import('./pages/landing/Contact'))
const Home = lazyPage(() => import('./pages/Dashboard/Home'))
const CreateSplit = lazyPage(() => import('./pages/split/CreateSplit'))
const ScanBill = lazyPage(() => import('./pages/split/ScanBill'))
const ReadyToSplit = lazyPage(() => import('./pages/split/ReadyToSplit'))
const JoinedParticipants = lazyPage(() => import('./pages/split/JoinedParticipants'))
const SplitBreakdown = lazyPage(() => import('./pages/split/SplitBreakdown'))
const SplitCalculated = lazyPage(() => import('./pages/split/SplitCalculated'))
const Settlement = lazyPage(() => import('./pages/group/Settelment'))
const Nudge = lazyPage(() => import('./pages/group/Nudge'))
const Remind = lazyPage(() => import('./pages/group/Remind'))
const Reminders = lazyPage(() => import('./pages/reminders/Reminders'))
const ReminderSettings = lazyPage(() => import('./pages/reminders/ReminderSettings'))
const Group = lazyPage(() => import('./pages/group/Group'))
const AddBill = lazyPage(() => import('./pages/group/AddBill'))
const PaymentProfile = lazyPage(() => import('./pages/Dashboard/PaymentProfile'))
const Privacy = lazyPage(() => import('./pages/landing/Privacy'))
const Terms = lazyPage(() => import('./pages/landing/Terms'))
const Login = lazyPage(() => import('./pages/auth/Login'))
const JoinSession = lazyPage(() => import('./pages/Dashboard/JoinSession'))
const JoinSplit = lazyPage(() => import('./pages/split/JoinSplit'))
const AuthCallback = lazyPage(() => import('./pages/auth/AuthCallback'))
const PaymentForm = lazyPage(() => import('./components/layout/Payment/paymentForm'))
const PaymentSuccess = lazyPage(() => import('./components/layout/Payment/success'))
const PaymentFailure = lazyPage(() => import('./components/layout/Payment/failure'))
const NotFound = lazyPage(() => import('./pages/NotFound'))

const LOADER = (
  <div className="flex min-h-screen items-center justify-center bg-page">
    <Loader className="size-10 animate-spin text-leaf" />
  </div>
)

function AppContent() {
  const { isLoading } = useAuth();
  const isOnline = useNetworkStatus();
  // Changing the language or calendar draws every screen again.
  const locale = useLocaleKey();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen bg-page">
        <Loader className="size-10 animate-spin text-leaf" />
      </div>
    );
  }

  return (
    <>
      {/* The only Toaster: every page's messages appear here. */}
      <Toaster position="top-center" />
      {!isOnline && <OfflineBanner />}
      <Router key={locale}>
        <ErrorBoundary>
          <Suspense fallback={LOADER}>
            <ScrollKeeper />
            <Routes>
              {/* Public Routes */}
              <Route path="/" element={<Landing />} />
              <Route path="/features" element={<Features />} />
              <Route path="/how-it-works" element={<HowItWorks />} />
              <Route path="/help" element={<Help />} />
              <Route path="/install" element={<Install />} />
              <Route path="/about" element={<AboutUs />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
              <Route path="/auth/callback" element={<AuthCallback />} />

              {/* Protected Routes - Require Authentication */}
              <Route path="/dashboard" element={<ProtectedRoute><Home /></ProtectedRoute>} />
              <Route path="/join-session" element={<ProtectedRoute><JoinSession /></ProtectedRoute>} />
              <Route path="/split/join" element={<ProtectedRoute><JoinSplit /></ProtectedRoute>} />
              <Route path="/group/join" element={<ProtectedRoute><JoinSplit /></ProtectedRoute>} />
              <Route path="/session/join" element={<ProtectedRoute><JoinSplit /></ProtectedRoute>} />
              <Route path="/split/create" element={<ProtectedRoute><CreateSplit /></ProtectedRoute>} />
              <Route path="/split/scan" element={<ProtectedRoute><ScanBill /></ProtectedRoute>} />
              <Route path="/split/ready" element={<ProtectedRoute><ReadyToSplit /></ProtectedRoute>} />
              <Route path="/split/joined" element={<ProtectedRoute><JoinedParticipants /></ProtectedRoute>} />
              <Route path="/split/breakdown" element={<ProtectedRoute><SplitBreakdown /></ProtectedRoute>} />
              <Route path="/split/calculated" element={<ProtectedRoute><SplitCalculated /></ProtectedRoute>} />
              {/* Settlement lives under a group; keep the old path working. */}
              <Route path="/split/settlement" element={<Navigate to="/group" replace />} />
              <Route path="/payment" element={<ProtectedRoute><PaymentForm /></ProtectedRoute>} />
              <Route path="/payment-success" element={<ProtectedRoute><PaymentSuccess /></ProtectedRoute>} />
              <Route path="/payment-failure" element={<ProtectedRoute><PaymentFailure /></ProtectedRoute>} />
              <Route path="/group" element={<ProtectedRoute><Group /></ProtectedRoute>} />
              <Route path="/group/:groupId/settlement" element={<ProtectedRoute><Settlement /></ProtectedRoute>} />
              <Route path="/group/:groupId/add" element={<ProtectedRoute><AddBill /></ProtectedRoute>} />
              {/* Shuffle and Lucky Payer are two of the ways to share a bill; keep their old addresses working. */}
              <Route path="/group/:groupId/shuffle" element={<Navigate to="../add?how=shuffle" relative="path" replace />} />
              <Route path="/group/:groupId/lucky" element={<Navigate to="../add?how=lucky" relative="path" replace />} />
              <Route path="/pay-me" element={<ProtectedRoute><PaymentProfile /></ProtectedRoute>} />
              <Route path="/group/:groupId/nudge" element={<ProtectedRoute><Nudge /></ProtectedRoute>} />
              <Route path="/group/:groupId/remind/:personId" element={<ProtectedRoute><Remind /></ProtectedRoute>} />
              <Route path="/reminders" element={<ProtectedRoute><Reminders /></ProtectedRoute>} />
              <Route path="/reminders/settings" element={<ProtectedRoute><ReminderSettings /></ProtectedRoute>} />
              <Route path="/group/details" element={<ProtectedRoute><Group /></ProtectedRoute>} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </Router>
    </>
  );
}

function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App
