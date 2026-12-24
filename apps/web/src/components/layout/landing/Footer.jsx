/**
 * @fileoverview Footer for the public pages.
 * @module components/layout/landing/Footer
 */
import { Link } from "react-router-dom";
import logo from "@root-assets/Logo-01.png";

const row = "flex min-h-12 items-center text-base text-mint-soft underline-offset-4 hover:text-white hover:underline";

export default function Footer() {
  return (
    <footer className="bg-ink px-4 pt-12 text-white sm:px-6">
      <div className="mx-auto w-full max-w-6xl">
        <div className="grid gap-10 md:grid-cols-[1.6fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-3">
              <img src={logo} alt="" className="h-10 w-10 object-contain" />
              <span className="font-display text-2xl font-bold">BaadFaad</span>
            </div>
            <p className="mt-4 max-w-sm text-base text-mint-soft">
              Making finance social and friction-free for the next generation of Nepali youth. Built with love in Kathmandu.
            </p>
          </div>
          <nav aria-label="Pages">
            <h2 className="mb-2 text-xl">Links</h2>
            <Link to="/about" className={row}>About us</Link>
            <Link to="/features" className={row}>Features</Link>
            <Link to="/how-it-works" className={row}>How it works</Link>
            <Link to="/install" className={row}>Install</Link>
            <Link to="/contact" className={row}>Contact</Link>
            <Link to="/privacy" className={row}>Privacy</Link>
            <Link to="/terms" className={row}>Rules</Link>
          </nav>
          <nav aria-label="Get started">
            <h2 className="mb-2 text-xl">Get started</h2>
            <Link to="/login" className={row}>Sign in</Link>
            <Link to="/join-session" className={row}>Join a split</Link>
            <Link to="/split/create" className={row}>Start a split</Link>
            <Link to="/help" className={row}>Help and support</Link>
          </nav>
        </div>
        <div aria-hidden="true" className="mt-12 text-center">
          <img src="/art/friends.webp" alt="" loading="lazy" className="mx-auto w-[min(26rem,80%)]" />
          <p className="-mt-3 font-display text-[clamp(2.1rem,11.5vw,9rem)] tracking-tight font-extrabold leading-[0.85] text-mint">BaadFaad</p>
        </div>
        <div className="flex flex-col gap-2 border-t border-white/20 py-6 text-sm text-mint-soft sm:flex-row sm:justify-between">
          <p>© 2026 BaadFaad. Made by students in Nepal.</p>
          <p>Split bills, not friendships.</p>
        </div>
      </div>
    </footer>
  );
}
