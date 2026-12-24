/**
 * @fileoverview Home page. The 3D story, then a door to each of the other
 *               public pages. A door has the colour of the page behind it.
 * @module pages/landing/Landing
 */
import { Link, Navigate, useLocation } from "react-router-dom";
import { FaArrowRight } from "react-icons/fa";
import PublicPage from "../../components/layout/landing/PublicPage";
import Story from "../../components/layout/landing/Story";
import WordsBand from "../../components/layout/landing/WordsBand";
import { useInView } from "../../utills/motion";
import esewaLogo from "@root-assets/esewa.png";
import khaltiLogo from "@root-assets/khalti.png";

const doors = [
  { to: "/features", title: "Features", text: "9 features that handle the social complexity of sharing costs.", art: "/art/party.webp", look: "bg-leaf-dark text-white lg:col-span-4" },
  { to: "/how-it-works", title: "How it works", text: "Three steps, four ways to share, and a bill to try.", art: "/art/receipt.webp", look: "bg-marigold lg:col-span-2" },
  { to: "/install", title: "Install", text: "Put BaadFaad on your home screen.", art: "/art/phone.webp", look: "bg-[#e6d2ff] lg:col-span-2" },
  { to: "/help", title: "Help", text: "Short answers about bills, groups and money.", art: "/art/friends.webp", look: "bg-[#c9dcff] lg:col-span-4" },
];

// These were parts of this page before they became pages. Old links still work.
const MOVED = { "#features": "/features", "#how-it-works": "/how-it-works" };

function Door({ to, title, text, art, look, i }) {
  const [ref, seen] = useInView(0.2);
  return (
    <li ref={ref} data-seen={seen} className={`deal ${look} overflow-hidden rounded-[2rem]`} style={{ "--from-r": `${i % 2 ? 5 : -5}deg`, "--from-x": `${i % 2 ? 40 : -40}px` }}>
      <Link to={to} className="group flex h-full min-h-72 flex-col justify-between gap-6 rounded-[2rem] p-6 pb-0 -outline-offset-4 sm:p-7 sm:pb-0">
        <span>
          <span className="flex items-center justify-between gap-4 font-display text-3xl font-bold sm:text-4xl">
            {title}
            <FaArrowRight className="shrink-0 text-2xl transition-[translate] duration-500 ease-spring group-hover:translate-x-1.5" aria-hidden="true" />
          </span>
          <span className="mt-2 block max-w-sm text-lg">{text}</span>
        </span>
        <img src={art} alt="" loading="lazy" className="mx-auto h-44 w-auto max-w-full object-contain object-bottom transition-[scale] duration-500 ease-spring origin-bottom group-hover:scale-105" />
      </Link>
    </li>
  );
}

export default function Landing() {
  const { hash } = useLocation();
  if (MOVED[hash]) return <Navigate to={MOVED[hash]} replace />;

  return (
    <PublicPage>
      <Story />

      <WordsBand />

      <section aria-labelledby="look-inside" className="bg-page px-4 py-16 sm:px-6 lg:py-24">
        <div className="mx-auto w-full max-w-6xl">
          <h2 id="look-inside" className="text-4xl sm:text-5xl">Look inside</h2>
          <ul className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-6">
            {doors.map((door, i) => <Door key={door.to} i={i} {...door} />)}
          </ul>
        </div>
      </section>

      <section className="px-4 py-16 text-center sm:px-6 lg:py-24">
        <img src="/art/steamer.webp" alt="" loading="lazy" className="mx-auto mb-6 w-64 motion-safe:animate-float" />
        <h2 className="text-4xl sm:text-5xl">Ready to kill the awkwardness?</h2>
        <p className="mx-auto mt-4 max-w-xl text-lg text-muted">No more “Who owes how much?” messages at 11&nbsp;PM.</p>
        <Link to="/login" className="press mx-auto mt-7 flex min-h-15 items-center justify-center rounded-2xl bg-leaf px-8 text-lg font-bold text-white hover:bg-leaf-dark sm:w-fit">Get started free</Link>

        <h2 className="mt-16 text-xl">Powering instant settlements with</h2>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-10">
          {[[esewaLogo, "eSewa"], [khaltiLogo, "Khalti"]].map(([src, name]) => (
            <span key={name} className="flex items-center gap-3 text-lg font-bold">
              <img src={src} alt="" className="h-12 w-auto object-contain" />{name}
            </span>
          ))}
        </div>
      </section>
    </PublicPage>
  );
}
