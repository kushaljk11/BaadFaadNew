/**
 * @fileoverview Landing page. Opens with a working split (TableDemo) instead of
 *               a picture of the app, then: the problem, features, how it works,
 *               testimonials, WhatsApp sharing, install and payment partners.
 *               Handles `beforeinstallprompt` for installing the PWA.
 * @module pages/landing/Landing
 */
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Footer from "../../components/layout/landing/Footer";
import Topbar from "../../components/layout/landing/Topbar";
import TableDemo from "../../components/layout/landing/TableDemo";
import LoadingButton from "../../components/common/LoadingButton";
import { Face, Faces } from "../../components/common/kit";
import {
  FaCalculator,
  FaClock,
  FaDownload,
  FaExchangeAlt,
  FaHistory,
  FaMobileAlt,
  FaPlus,
  FaQrcode,
  FaShieldAlt,
  FaStar,
  FaTrophy,
  FaUsers,
  FaWallet,
  FaWhatsapp,
} from "react-icons/fa";
import esewaLogo from "@root-assets/esewa.png";
import khaltiLogo from "@root-assets/khalti.png";

const pains = [
  { icon: FaCalculator, title: "Manual math confusion", desc: "Calculating VAT and Service Charge while everyone stares at you. Stop the mental gymnastics." },
  { icon: FaWallet, title: "One friend always overpays", desc: "The person who paid shouldn't be the one chasing everyone for weeks. Balance the scales automatically." },
  { icon: FaExchangeAlt, title: "Rs 7 change drama", desc: "“Ma sanga 7 rupaiya chaina, 10 pathaidinxu hai?” No more hunting for small change." },
];

const features = [
  { icon: FaQrcode, title: "Silent Split Mode", desc: "Scan a single QR and everyone joins the room instantly. No typing numbers or search drama." },
  { icon: FaCalculator, title: "Smart Guilt Calculator", desc: "Detects if you're overpaying > 20 % and warns you. Tracks repeat payers so no one gets exploited." },
  { icon: FaPlus, title: "Round-Off Logic", desc: "Automatically rounds to the nearest Rs 10 so nobody has to deal with small-change drama." },
  { icon: FaClock, title: "Table Timer", desc: "Tracks how long your group has been splitting. Gamified messages keep the energy alive." },
  { icon: FaTrophy, title: "Big Spender Badge", desc: "The person with the highest share gets crowned. Friendly flex with a golden badge." },
  { icon: FaHistory, title: "Last Time You Paid", desc: "Never forget who covered the last round of chiya. Keeps a running tab for the whole squad." },
  { icon: FaShieldAlt, title: "Awkwardness Shield", desc: "Send anonymous nudge reminders to friends who forgot to pay. We play the bad guy, not you." },
  { icon: FaUsers, title: "Breakup Safe Mode", desc: "Instantly settle everything and clear the history with one tap. Clean slate for everyone involved." },
  { icon: FaMobileAlt, title: "Install as App", desc: "Works offline, installs on your home screen like a native app. Full PWA experience, zero app-store hassle." },
];

const steps = [
  { title: "Snap or enter bill", desc: "Take a photo of the restaurant bill or just type in the total amount manually." },
  { title: "Select items", desc: "Invite friends via link or QR. Everyone taps the items they actually ate." },
  { title: "Pay clean amount", desc: "Pay your exact share instantly via integrated eSewa or Khalti wallets." },
];

const testimonials = [
  { name: "Ujwal T.", role: "CS Student, Kathmandu", text: "Finally, no more WhatsApp calculator screenshots after momo night. BaadFaad just works." },
  { name: "Rojash T.", role: "Freelancer, Pokhara", text: "The Guilt Calculator saved our friend group. Now nobody can pretend they already paid 😂" },
  { name: "Rakey S.", role: "Startup Founder", text: "We use it for every team dinner. The Table Timer always gets everyone laughing." },
];

const wrap = "mx-auto w-full max-w-6xl";
const bigLink = "flex min-h-15 items-center justify-center rounded-2xl px-8 text-lg font-bold";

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
        <section className="bg-leaf-dark px-4 py-12 text-white sm:px-6 lg:py-20">
          <div className={`${wrap} grid items-center gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-16`}>
            <div>
              <h1 className="text-[clamp(3.25rem,13vw,6rem)] leading-[0.92]! font-extrabold!">
                Split bills.<br />Not friendships.
              </h1>
              <p className="mt-6 max-w-xl text-xl">
                Seamless bill splitting and payment management for Nepal. No more Rs&nbsp;7 drama. Just scan, split and settle.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link to="/login" className={`${bigLink} bg-marigold text-ink hover:brightness-95`}>Start splitting</Link>
                <a href="#how-it-works" className={`${bigLink} border-2 border-white/60 hover:bg-white/10`}>See how it works</a>
              </div>
              <div className="mt-8 flex items-center gap-4">
                <Faces names={["Ujwal", "Rojash", "Samana", "Regan"]} />
                <p className="text-base">Joined by <strong>10k+ groups</strong> this month, across Nepal</p>
              </div>
            </div>
            <TableDemo />
          </div>
        </section>

        <section className="px-4 py-16 sm:px-6 lg:py-24">
          <div className={wrap}>
            <h2 className="text-4xl">The 10-minute awkward ritual</h2>
            <p className="mt-3 max-w-2xl text-lg text-muted">We&apos;ve all been there. The dinner is done, but the headache is just starting.</p>
            <div className="mt-10 grid gap-8 md:grid-cols-3">
              {pains.map(({ icon: Icon, title, desc }) => (
                <article key={title} className="border-t-4 border-chilli pt-5">
                  <Icon className="text-3xl text-chilli" aria-hidden="true" />
                  <h3 className="mt-3 text-2xl">{title}</h3>
                  <p className="mt-2 text-base text-muted">{desc}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-18 bg-page px-4 py-16 sm:px-6 lg:py-24">
          <div className={wrap}>
            <h2 className="text-4xl">Designed for real tables</h2>
            <p className="mt-3 max-w-2xl text-lg text-muted">9 features that handle the social complexity of sharing costs.</p>
            <ul className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
              {features.map(({ icon: Icon, title, desc }) => (
                <li key={title} className="flex gap-4">
                  <span className="flex h-13 w-13 shrink-0 items-center justify-center rounded-full bg-leaf text-xl text-white">
                    <Icon aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-xl">{title}</h3>
                    <p className="mt-1 text-base text-muted">{desc}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-18 bg-marigold px-4 py-16 sm:px-6 lg:py-24">
          <div className={wrap}>
            <h2 className="text-4xl">3 simple steps to harmony</h2>
            <p className="mt-3 text-lg">Because splitting should be as fast as eating.</p>
            <ol className="mt-10 grid gap-9 md:grid-cols-3">
              {steps.map((s, i) => (
                <li key={s.title}>
                  <span aria-hidden="true" className="block font-display text-[5.5rem] font-extrabold leading-[0.8]">{i + 1}</span>
                  <h3 className="mt-4 text-2xl">{s.title}</h3>
                  <p className="mt-1 max-w-sm text-base">{s.desc}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="px-4 py-16 sm:px-6 lg:py-24">
          <div className={wrap}>
            <h2 className="text-4xl">Loved by real groups</h2>
            <p className="mt-3 text-lg text-muted">Hear what our users say about splitting with BaadFaad.</p>
            <div className="mt-10 grid gap-10 md:grid-cols-3">
              {testimonials.map((t) => (
                <figure key={t.name} className="flex flex-col">
                  <div role="img" aria-label="5 out of 5 stars" className="mb-3 flex gap-1 text-[#c98a00]">
                    {[1, 2, 3, 4, 5].map((n) => <FaStar key={n} aria-hidden="true" />)}
                  </div>
                  <blockquote className="flex-1 text-lg">“{t.text}”</blockquote>
                  <figcaption className="mt-5 flex items-center gap-3">
                    <Face name={t.name} />
                    <span>
                      <span className="block text-base font-bold">{t.name}</span>
                      <span className="block text-sm text-muted">{t.role}</span>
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
              <h2 className="text-4xl">Ready to kill the awkwardness?</h2>
              <p className="mt-4 max-w-xl text-lg">
                Share the split link directly to your WhatsApp group. No more “Who owes how much?” messages at 11&nbsp;PM.
              </p>
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={`${bigLink} mt-7 gap-3 bg-leaf text-white hover:bg-leaf-dark sm:w-fit`}>
                <FaWhatsapp className="text-2xl" aria-hidden="true" /> Share on WhatsApp
              </a>
            </div>
            <div className="w-full max-w-md justify-self-center rounded-3xl bg-white p-5 lg:justify-self-end">
              <div className="flex items-center gap-3 border-b border-line pb-4">
                <Face name="Mandala Group" />
                <p className="text-lg font-bold">Mandala Group 2026</p>
              </div>
              <p className="mt-4 w-[88%] rounded-2xl rounded-tl-sm bg-page px-4 py-3 text-base">
                Aaja ko dinner ko bill split gareko xu hai guys. Heram la!
              </p>
              <div className="mt-3 ml-auto w-[88%] rounded-2xl rounded-tr-sm bg-mint-soft px-4 py-3">
                <p className="text-base font-bold">Momo Night</p>
                <p className="mt-2 text-sm">Your share</p>
                <p className="font-display text-3xl font-bold">Rs&nbsp;5,630</p>
              </div>
            </div>
          </div>
        </section>

        <section className="px-4 py-16 text-center sm:px-6 lg:py-24">
          <div className="mx-auto max-w-2xl">
            <h2 className="text-4xl">Install BaadFaad on your phone</h2>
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
