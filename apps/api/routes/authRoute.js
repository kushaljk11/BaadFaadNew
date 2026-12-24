/**
 * @fileoverview Authentication Routes
 * @description Express router for user authentication endpoints.
 *              Supports email/password login and Google OAuth 2.0 flow.
 *
 * Routes:
 *  POST /login           - Email/password authentication
 *  GET  /google          - Initiates Google OAuth consent screen
 *  GET  /google/callback  - Handles Google OAuth callback, issues JWT & redirects to frontend
 *
 * @module routes/authRoute
 */
import express from "express";
import {getPassport} from "../config/passport.js";
import  {login, continueAuth}  from "../controllers/authController.js";
import { frontendBaseUrl } from '../utils/publicUrl.js';
import { validate } from '../middleware/validate.middleware.js';
import { authContinueBody, authLoginBody } from '../validation/schemas.js';


const router = express.Router();

router.post("/login", validate({ body: authLoginBody }), login);
router.post("/continue", validate({ body: authContinueBody }), continueAuth);

/* Google OAuth */
// These name the setting to fix without revealing anything secret.
const GOOGLE_REASONS = new Set(['invalid_client', 'invalid_grant', 'redirect_uri_mismatch']);

/** Run passport, and send people back to the login page instead of showing raw JSON if it fails. */
const google = (options) => (req, res, next) => {
  const done = (error) => {
    if (!error) return next();
    console.error(JSON.stringify({ level: 'error', requestId: req.id, event: 'google-login', message: error.message, code: error.code || null }));
    const reason = GOOGLE_REASONS.has(error.code) ? error.code : 'server';
    return res.redirect(`${frontendBaseUrl()}/login?error=google&reason=${reason}`);
  };
  try {
    getPassport().authenticate("google", options())(req, res, done);
  } catch (error) { done(error); }
};

router.get("/google", google(() => ({ scope: ["profile", "email"] })));

router.get(
  "/google/callback",
  google(() => ({ session: false, failureRedirect: `${frontendBaseUrl()}/login?error=google` })),
  (req, res) => {
    const { token, user } = req.user;
    res.redirect(
      `${frontendBaseUrl()}/auth/callback#token=${encodeURIComponent(token)}&user=${encodeURIComponent(JSON.stringify(user))}`
    );
  }
);

export default router;
