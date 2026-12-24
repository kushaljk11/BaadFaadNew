/**
 * @fileoverview The parts every public page shares: header, footer, the tab
 *               title, the coloured opening and the door to the next page.
 * @module components/layout/landing/PublicPage
 */
import { useEffect } from "react";
import { Link } from "react-router-dom";
import Footer from "./Footer";
import Topbar from "./Topbar";

const bigLink = "press flex min-h-15 items-center justify-center rounded-2xl px-8 text-lg font-bold";

export default function PublicPage({ title, children }) {
  useEffect(() => {
    const before = document.title;
    if (title) document.title = `${title} - BaadFaad`;
    return () => { document.title = before; };
  }, [title]);

  return (
    <div className="min-h-screen overflow-x-clip bg-white">
      <Topbar />
      <main>{children}</main>
      <Footer />
    </div>
  );
}

/** The opening of a page. `art` stands on the bottom edge of the colour. */
export function PageHero({ title, text, art, className, children }) {
  return (
    <section className={`overflow-hidden px-4 pt-30 sm:px-6 lg:pt-32 ${className}`}>
      <div className="mx-auto grid w-full max-w-6xl items-end gap-8 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
        <div className="settle lg:self-center lg:pb-16">
          <h1 className="text-[clamp(2.1rem,7.7vw,3.5rem)] leading-[1]! font-extrabold!">{title}</h1>
          <p className="mt-5 max-w-xl text-lg">{text}</p>
          {children}
        </div>
        <img src={art} alt="" className="mx-auto max-h-72 w-auto max-w-[80%] animate-peek object-contain object-bottom lg:max-h-80 lg:max-w-full" />
      </div>
    </section>
  );
}

/** The end of a page: start now, or go on to the next page. */
export function NextPage({ title, text, to, label }) {
  return (
    <section className="bg-leaf-dark px-4 py-16 text-center text-white sm:px-6 lg:py-20">
      <h2 className="text-4xl sm:text-5xl">{title}</h2>
      <p className="mx-auto mt-3 max-w-2xl text-lg">{text}</p>
      <div className="mx-auto mt-7 flex max-w-md flex-col justify-center gap-3 sm:max-w-none sm:flex-row">
        <Link to="/login" className={`${bigLink} bg-marigold text-ink hover:brightness-95`}>Start splitting</Link>
        <Link to={to} className={`${bigLink} border-2 border-white/60 hover:bg-white/10`}>{label}</Link>
      </div>
    </section>
  );
}
