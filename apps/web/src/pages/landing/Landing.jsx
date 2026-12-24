/**
 * @fileoverview Landing page. Opens with the 3D story
 *               (Story), then features, a bill you can split yourself,
 *               testimonials, WhatsApp sharing, install and payment partners.
 *               Handles `beforeinstallprompt` for installing the PWA.
 * @module pages/landing/Landing
 */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Footer from "../../components/layout/landing/Footer";
import Topbar from "../../components/layout/landing/Topbar";
import FeatureTiles from "../../components/layout/landing/FeatureTiles";
import Story from "../../components/layout/landing/Story";
import TableDemo from "../../components/layout/landing/TableDemo";
import { useInView } from "../../utills/motion";
import LoadingButton from "../../components/common/LoadingButton";
import { Face } from "../../components/common/kit";
import { FaDownload, FaStar, FaWhatsapp } from "react-icons/fa";
import esewaLogo from "@root-assets/esewa.png";
import khaltiLogo from "@root-assets/khalti.png";

const testimonials = [
  { name: "Ujwal T.", role: "CS Student, Kathmandu", text: "Finally, no more WhatsApp calculator screenshots after momo night. BaadFaad just works." },
  { name: "Rojash T.", role: "Freelancer, Pokhara", text: "The Guilt Calculator saved our friend group. Now nobody can pretend they already paid 😂" },
  { name: "Rakey S.", role: "Startup Founder", text: "We use it for every team dinner. The Table Timer always gets everyone laughing." },
];

const wrap = "mx-auto w-full max-w-6xl";
const bigLink = "press flex min-h-15 items-center justify-center rounded-2xl px-8 text-lg font-bold";

const NOTES = ["bg-marigold md:-rotate-2", "bg-[#c9dcff] md:rotate-1 md:translate-y-6", "bg-[#ffd9cd] md:-rotate-1"];

/** A WhatsApp group getting its split: messages pop in one after another. */
function Chat() {
  const [ref, seen] = useInView(0.4);
  const pop = (delay) => ({ className: seen ? "animate-pop" : "", style: { animationDelay: delay } });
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

export default function Landing() {
  const navigate = useNavigate();
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [pwaInstalled, setPwaInstalled] = useState(() => window.matchMedia("(display-mode: standalone)").matches);

  useEffect(() => {
    const onPrompt = (e) => { e.preventDefault(); setDeferredPrompt(e); };
    const onInstalled = () => setPwaInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return navigate("/login");
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") setPwaInstalled(true);
    setDeferredPrompt(null);
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`Let's split our bill with BaadFaad: ${window.location.origin}`)}`;

  return (
    <div className="min-h-screen overflow-x-clip bg-white">
      <Topbar />

      <main>
        <Story />

        <div aria-hidden="true" className="overflow-hidden bg-marigold py-6 sm:py-8">
          <p className="slide-words w-max font-display text-[clamp(3.5rem,11vw,9rem)] font-extrabold leading-none whitespace-nowrap">
            Scan it. Split it. Settle it. Eat more momo. Scan it. Split it. Settle it.
          </p>
        </div>

        <section id="features" className="scroll-mt-18 bg-page px-4 py-16 sm:px-6 lg:py-28">
          <div className={wrap}>
            <h2 className="text-4xl sm:text-5xl">Designed for real tables</h2>
            <p className="mt-3 mb-10 max-w-2xl text-lg text-muted">9 features that handle the social complexity of sharing costs.</p>
            <FeatureTiles />
          </div>
        </section>

        <section className="bg-leaf-dark px-4 py-16 text-white sm:px-6 lg:py-28">
          <div className={`${wrap} grid items-center gap-10 lg:grid-cols-2 lg:gap-16`}>
            <div>
              <h2 className="text-4xl sm:text-6xl">Go on, split one yourself</h2>
              <p className="mt-4 max-w-md text-lg">Somebody left early? Tap their name. The table shares the bill again.</p>
              <img src="/art/friends.webp" alt="" loading="lazy" className="mt-10 hidden w-full max-w-md lg:block" />
            </div>
            <TableDemo />
          </div>
        </section>

        <section className="px-4 py-16 sm:px-6 lg:py-24">
          <div className={wrap}>
            <h2 className="text-4xl">Loved by real groups</h2>
            <p className="mt-3 text-lg text-muted">Hear what our users say about splitting with BaadFaad.</p>
            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {testimonials.map((t, i) => (
                <figure key={t.name} className={`flex flex-col rounded-[2rem] p-7 transition-[rotate,scale] duration-500 ease-spring hover:scale-[1.03] hover:rotate-0 ${NOTES[i]}`}>
                  <div role="img" aria-label="5 out of 5 stars" className="mb-3 flex gap-1 text-ink">
                    {[1, 2, 3, 4, 5].map((n) => <FaStar key={n} aria-hidden="true" />)}
                  </div>
                  <blockquote className="flex-1 text-xl font-medium">“{t.text}”</blockquote>
                  <figcaption className="mt-6 flex items-center gap-3">
                    <Face name={t.name} className="ring-3 ring-white" />
                    <span>
                      <span className="block text-base font-bold">{t.name}</span>
                      <span className="block text-sm">{t.role}</span>
                    </span>
                  </figcaption>
                </figure>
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
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={`${bigLink} mt-7 gap-3 bg-leaf text-white hover:bg-leaf-dark sm:w-fit`}>
                <FaWhatsapp className="text-2xl" aria-hidden="true" /> Share on WhatsApp
              </a>
            </div>
            <Chat />
          </div>
        </section>

        <section className="px-4 py-16 text-center sm:px-6 lg:py-24">
          <div className="mx-auto max-w-2xl">
            <img src="/art/steamer.webp" alt="" loading="lazy" className="mx-auto mb-6 w-64 motion-safe:animate-float" />
            <h2 className="text-4xl sm:text-5xl">Install BaadFaad on your phone</h2>
            <p className="mt-4 text-lg text-muted">
              Works offline, loads instantly and lives on your home screen. No app store required, and it updates itself. Just tap <strong className="text-ink">Install</strong> when prompted.
            </p>
            <LoadingButton size="lg" className="mt-7 w-full sm:w-auto" disabled={pwaInstalled} onClick={handleInstallClick} icon={<FaDownload aria-hidden="true" />}>
              {pwaInstalled ? "Installed" : deferredPrompt ? "Install app" : "Get started free"}
            </LoadingButton>

            <h2 className="mt-16 text-xl">Powering instant settlements with</h2>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-10">
              {[[esewaLogo, "eSewa"], [khaltiLogo, "Khalti"]].map(([src, name]) => (
                <span key={name} className="flex items-center gap-3 text-lg font-bold">
                  <img src={src} alt="" className="h-12 w-auto object-contain" />{name}
                </span>
              ))}
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
