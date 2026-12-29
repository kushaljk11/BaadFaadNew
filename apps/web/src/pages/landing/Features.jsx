/**
 * @fileoverview Features page: the nine features, why friends can trust it,
 *               and sharing a split on WhatsApp.
 * @module pages/landing/Features
 */
import { FaHandshake, FaHistory, FaQrcode, FaWhatsapp } from "react-icons/fa";
import { Face } from "../../components/common/kit";
import FeatureTiles from "../../components/layout/landing/FeatureTiles";
import PublicPage, { NextPage, PageHero } from "../../components/layout/landing/PublicPage";
import { useInView } from "../../utills/motion";

const promises = [
  { icon: FaHandshake, title: "One tap to settle", text: "Pay in your own wallet, come back and tap “I've paid”. The balance changes for everyone." },
  { icon: FaQrcode, title: "Money goes to your friend", text: "Pay their own eSewa, Khalti or bank QR. It never waits with us." },
  { icon: FaHistory, title: "Nothing changes in secret", text: "Everyone in the group sees who added, changed or paid each bill." },
];

const wrap = "mx-auto w-full max-w-6xl";
const NOTES = ["bg-marigold md:-rotate-2", "bg-[#c9dcff] md:rotate-1 md:translate-y-6", "bg-[#ffd9cd] md:-rotate-1"];

/** A WhatsApp group getting its split: messages pop in one after another. */
function Chat() {
  const [ref, seen] = useInView(0.4);
  const pop = (delay) => ({ className: "animate-pop", style: { animationDelay: delay, animationPlayState: seen ? "running" : "paused" } });
  return (
    <div ref={ref} className="w-full max-w-md justify-self-center rounded-[2rem] bg-white p-5 lg:justify-self-end lg:rotate-2">
      <div className="flex items-center gap-3 border-b border-line pb-4">
        <Face name="Mandala Group" />
        <p className="text-lg font-bold">Mandala Group 2026</p>
      </div>
      <div {...pop("0.1s")}>
        <p className="mt-4 w-[88%] rounded-2xl rounded-tl-sm bg-page px-4 py-3 text-base">Aaja ko dinner ko bill split gareko xu hai guys. Heram la!</p>
      </div>
      <div {...pop("0.7s")}>
        <div className="mt-3 ml-auto w-[88%] rounded-2xl rounded-tr-sm bg-mint-soft px-4 py-3">
          <p className="text-base font-bold">Momo Night</p>
          <p className="mt-2 text-sm">Your share</p>
          <p className="font-display text-4xl font-bold">Rs&nbsp;5,630</p>
        </div>
      </div>
    </div>
  );
}

export default function Features() {
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`Let's split our bill with BaadFaad: ${window.location.origin}`)}`;

  return (
    <PublicPage title="Features">
      <PageHero className="bg-leaf-dark text-white" title="Designed for real tables" text="9 features that handle the social complexity of sharing costs." art="/art/party.webp" />

      <section aria-labelledby="all-features" className="bg-page px-4 py-12 sm:px-6 lg:py-20">
        <div className={wrap}>
          <h2 id="all-features" className="sr-only">All features</h2>
          <FeatureTiles />
        </div>
      </section>

      <section className="px-4 py-16 sm:px-6 lg:py-24">
        <div className={wrap}>
          <h2 className="text-4xl">Why friends can trust it</h2>
          <p className="mt-3 text-lg text-muted">Money between friends needs to be clear to everyone.</p>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {promises.map(({ icon: Icon, title, text }, i) => (
              <article key={title} className={`rounded-[2rem] p-7 transition-[rotate,scale] duration-500 ease-spring hover:scale-[1.03] hover:rotate-0 ${NOTES[i]}`}>
                <Icon className="text-4xl" aria-hidden="true" />
                <h3 className="mt-4 text-2xl">{title}</h3>
                <p className="mt-2 text-lg">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-mint-soft px-4 py-16 sm:px-6 lg:py-24">
        <div className={`${wrap} grid items-center gap-10 lg:grid-cols-2`}>
          <div>
            <h2 className="text-3xl sm:text-4xl">Ready to kill the awkwardness?</h2>
            <p className="mt-4 max-w-xl text-lg">
              Share the split link directly to your WhatsApp group. No more “Who owes how much?” messages at 11&nbsp;PM.
            </p>
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="press mt-7 flex min-h-15 items-center justify-center rounded-2xl px-8 text-lg font-bold gap-3 bg-leaf text-white hover:bg-leaf-dark sm:w-fit">
              <FaWhatsapp className="text-2xl" aria-hidden="true" /> Share on WhatsApp
            </a>
          </div>
          <Chat />
        </div>
      </section>

      <NextPage title="See it work" text="Three steps, from the paper bill to everyone paid." to="/how-it-works" label="How it works" />
    </PublicPage>
  );
}
