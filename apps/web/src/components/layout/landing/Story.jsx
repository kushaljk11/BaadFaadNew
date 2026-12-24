/**
 * @fileoverview The opening of the landing page: a 3D table that tells the
 *               story while you scroll. The words are ordinary page content,
 *               so they work with a keyboard, a screen reader or no 3D at all.
 *               Without a capable graphics chip, or with reduced motion on,
 *               still pictures of the same scene are used.
 * @module components/layout/landing/Story
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FaCalculator, FaChevronDown, FaExchangeAlt, FaWallet } from "react-icons/fa";
import { Faces } from "../../common/kit";
import { prefersStill } from "../../../utills/motion";

const GROUNDS = ["#005c3a", "#ad3015", "#ffc83d", "#c9f5de", "#005c3a"];
const LAST = GROUNDS.length - 1;
const CHAPTER = 1.4; // Screens of scrolling per chapter.
const clamp = (v) => Math.min(1, Math.max(0, v));
const bigLink = "press flex min-h-15 items-center justify-center rounded-2xl px-8 text-lg font-bold";

const pains = [
  { icon: FaCalculator, title: "Manual math confusion", desc: "Calculating VAT and Service Charge while everyone stares at you. Stop the mental gymnastics." },
  { icon: FaWallet, title: "One friend always overpays", desc: "The person who paid shouldn't be the one chasing everyone for weeks. Balance the scales automatically." },
  { icon: FaExchangeAlt, title: "Rs 7 change drama", desc: "“Ma sanga 7 rupaiya chaina, 10 pathaidinxu hai?” No more hunting for small change." },
];

const steps = [
  { title: "Snap or enter bill", desc: "Take a photo of the restaurant bill or just type in the total amount manually." },
  { title: "Select items", desc: "Invite friends via link or QR. Everyone taps the items they actually ate." },
  { title: "Pay clean amount", desc: "Pay your exact share instantly via integrated eSewa or Khalti wallets." },
];

/** Where the table sits: beside the words on wide screens, under them on phones. */
function framing(w, h) {
  const wide = w >= 1024;
  const room = wide ? w * 0.56 : w * 1.04;
  return { x: wide ? 0.23 : 0, y: wide ? 0.02 : 0.2, zoom: Math.min(0.92, (room / h) * (6.5 / 8.8)), dpr: wide ? 1.75 : 1.5 };
}

function Chapter({ light, id, last, children }) {
  return (
    <section id={id} data-chapter className={`pointer-events-none relative scroll-mt-18 ${light ? "text-white" : "text-ink"}`} style={{ height: `calc((100svh - 4.5rem) * ${last ? 1.25 : CHAPTER})` }}>
      <div data-words className="sticky top-18 mx-auto flex h-[calc(100svh-4.5rem)] w-full max-w-6xl items-start px-4 pt-7 sm:px-6 sm:pt-12 lg:items-center lg:pt-0">
        <div className="pointer-events-auto w-full max-w-xl">{children}</div>
      </div>
    </section>
  );
}

/**
 * Can this device draw 3D with a real graphics chip? Browsers without one draw
 * it on the processor, which freezes the page. Checked before the 3D code is
 * downloaded.
 */
function hasGraphicsChip() {
  const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

export default function Story() {
  const root = useRef(null);
  const stage = useRef(null);
  const canvas = useRef(null);
  const [live, setLive] = useState(false);
  const [still, setStill] = useState(0);
  const [stills, setStills] = useState(prefersStill);

  useEffect(() => {
    const reduce = prefersStill();
    const grounds = [...stage.current.querySelectorAll("[data-ground]")];
    const words = [...root.current.querySelectorAll("[data-words]")];
    let scene = null;
    let gone = false;
    let raf = 0;
    let visible = true;
    let shown = 0;
    let slow = 0;
    let stuck = 0;
    let frames = 0;
    let before = 0;
    let painted = -1;

    const progress = () => {
      const h = stage.current.clientHeight;
      return Math.min(LAST, clamp((72 - root.current.getBoundingClientRect().top) / (h * CHAPTER * LAST)) * LAST);
    };

    // Everything that follows the scroll except the 3D itself.
    const paint = (p) => {
      painted = p;
      grounds.forEach((el, i) => {
        const k = reduce ? Number(p >= i - 0.5) : clamp((p - (i - 0.62)) / 0.34);
        el.style.clipPath = i === 0 ? "none" : `circle(${k * k * 125}% at ${window.innerWidth >= 1024 ? "73% 52%" : "50% 70%"})`;
      });
      words.forEach((el, i) => {
        const d = p - i;
        el.style.opacity = d < 0 ? clamp(1 + (d + 0.12) * 5) : i === LAST ? 1 : clamp(1 - (d - 0.3) * 5);
      });
      setStill(Math.round(p));
    };

    const tick = (time) => {
      raf = 0;
      if (gone || !visible || document.hidden) return;
      // Colours, words and 3D all follow one eased position, by time and not by
      // frame, so a jumpy mouse wheel still gives one smooth movement.
      const dt = before ? Math.min(0.05, (time - before) / 1000) : 1 / 60;
      const p = progress();
      shown += (p - shown) * (1 - Math.exp(-dt * 8));
      if (Math.abs(p - shown) < 0.0005) shown = p;
      if (shown !== painted) paint(shown);
      if (!scene) {
        before = shown === p ? 0 : time;
        if (before) raf = requestAnimationFrame(tick);
        return;
      }
      scene.draw(shown, time / 1000);
      // If this device struggles, step down to a cheaper picture.
      if (before) {
        frames += 1;
        if (time - before > 28) slow += 1;
        // Far too slow to be pleasant: show the pictures instead.
        if (time - before > 110) stuck += 1;
        if (stuck === 6) {
          scene.dispose();
          scene = null;
          setLive(false);
          setStills(true);
          before = 0;
          return;
        }
        if (frames === 60) {
          if (slow > 30) scene.lighten();
          frames = 0;
          slow = 0;
          stuck = 0;
        }
      }
      before = time;
      raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (reduce) paint(progress());
      else if (!raf) { before = 0; raf = requestAnimationFrame(tick); }
    };

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = stage.current;
      scene?.resize(w, h, framing(w, h));
      wake();
    };
    const point = (e) => scene?.point((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    const watcher = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) wake(); });
    watcher.observe(root.current);

    const start = async () => {
      if (reduce) return;
      if (!hasGraphicsChip()) { setStills(true); return; }
      try {
        const [{ createTableScene }] = await Promise.all([
          import("../../../three/tableScene"),
          // The bill and price tags are drawn with these fonts.
          Promise.race([
            Promise.all([document.fonts.load('800 80px "Poppins"', "aरु"), document.fonts.load('600 42px "Poppins"', "aरु")]),
            new Promise((done) => { setTimeout(done, 2500); }),
          ]),
        ]);
        if (gone) return;
        // Get the graphics chip ready before the first frame, so the page never hangs.
        const made = createTableScene(canvas.current);
        const { clientWidth: w, clientHeight: h } = stage.current;
        made.resize(w, h, framing(w, h));
        await made.warm();
        if (gone) { made.dispose(); return; }
        scene = made;
        resize();
        scene.draw(shown, performance.now() / 1000);
        setLive(true);
        wake();
      } catch (error) {
        if (gone) return;
        console.info("3D scene not available, using pictures:", error.message);
        setStills(true);
      }
    };
    // Let the page itself appear first.
    const idle = window.requestIdleCallback ? window.requestIdleCallback(start, { timeout: 1200 }) : setTimeout(start, 300);

    shown = progress();
    paint(shown);
    window.addEventListener("scroll", wake, { passive: true });
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", point, { passive: true });
    document.addEventListener("visibilitychange", wake);
    return () => {
      gone = true;
      (window.cancelIdleCallback || clearTimeout)(idle);
      cancelAnimationFrame(raf);
      watcher.disconnect();
      window.removeEventListener("scroll", wake);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", point);
      document.removeEventListener("visibilitychange", wake);
      scene?.dispose();
    };
  }, []);

  return (
    <div ref={root} className="relative">
      <div ref={stage} aria-hidden="true" className="sticky top-18 h-[calc(100svh-4.5rem)] overflow-hidden">
        {GROUNDS.map((color, i) => (
          <div key={i} data-ground className="absolute inset-0" style={{ background: color, clipPath: i ? "circle(0% at 50% 70%)" : "none" }} />
        ))}
        {GROUNDS.map((_, i) => (i === 0 || stills) && (
          <img
            key={i}
            src={`/art/story-${i}.webp`}
            alt=""
            width="1000"
            height="1000"
            fetchPriority={i === 0 ? "high" : "low"}
            className={`absolute bottom-0 left-1/2 aspect-square w-[min(104vw,62svh)] max-w-none -translate-x-1/2 transition-opacity duration-500 lg:bottom-auto lg:left-[73%] lg:top-1/2 lg:w-[min(54vw,96svh)] lg:-translate-y-1/2 ${!live && still === i ? "opacity-100" : `opacity-0 ${live ? "delay-300" : ""}`}`}
          />
        ))}
        <canvas ref={canvas} className={`absolute inset-0 h-full w-full transition-opacity duration-500 ${live ? "" : "opacity-0"}`} />
      </div>

      <div className="relative -mt-[calc(100svh-4.5rem)]">
        <Chapter light>
          <h1 className="text-[clamp(2.1rem,9.5vw,3.85rem)] leading-[1.08]! font-extrabold!">
            <span className="cut"><span>Split</span><span aria-hidden="true">Split</span></span> bills.<br />Not friendships.
          </h1>
          <p className="mt-4 max-w-lg text-base sm:mt-6 sm:text-xl">
            Seamless bill splitting and payment management for Nepal. No more Rs&nbsp;7 drama. Just scan, split and settle.
          </p>
          <div className="mt-5 flex gap-3 sm:mt-8">
            <Link to="/login" className={`${bigLink} flex-1 bg-marigold text-ink hover:brightness-95 sm:flex-none`}>Start splitting</Link>
            <a href="#how-it-works" className={`${bigLink} hidden border-2 border-white/60 hover:bg-white/10 sm:flex`}>See how it works</a>
          </div>
          <div className="mt-8 hidden items-center gap-4 lg:flex">
            <Faces names={["Ujwal", "Rojash", "Samana", "Regan"]} />
            <p className="text-base">Joined by <strong>10k+ groups</strong> this month, across Nepal</p>
          </div>
          <p aria-hidden="true" className="absolute inset-x-0 bottom-4 flex items-center justify-center gap-2 text-sm font-bold lg:bottom-7 lg:justify-start lg:px-6">
            <FaChevronDown className="motion-safe:animate-bounce" /> Scroll and watch the bill arrive
          </p>
        </Chapter>

        <Chapter light>
          <h2 className="text-4xl sm:text-5xl">The 10-minute awkward ritual</h2>
          <p className="mt-3 text-base sm:text-lg">We&apos;ve all been there. The dinner is done, but the headache is just starting.</p>
          <ul className="mt-4 space-y-2 lg:mt-8 lg:space-y-6">
            {pains.map(({ icon: Icon, title, desc }) => (
              <li key={title} className="flex gap-3 lg:gap-4">
                <Icon className="mt-1 shrink-0 text-lg text-marigold lg:text-2xl" aria-hidden="true" />
                <div>
                  <h3 className="text-lg lg:text-2xl">{title}</h3>
                  <p className="hidden text-base lg:block">{desc}</p>
                </div>
              </li>
            ))}
          </ul>
        </Chapter>

        {steps.map((s, i) => (
          <Chapter key={s.title} id={i === 0 ? "how-it-works" : undefined} light={i === 2} last={i === 2}>
            {i === 0 && <h2 className="mb-2 text-xl sm:text-2xl lg:mb-6">3 simple steps to harmony</h2>}
            <span aria-hidden="true" className="block font-display text-[3.85rem] font-extrabold leading-[0.8] sm:text-[5.6rem] lg:text-[9rem]">{i + 1}</span>
            <h3 className="mt-3 text-4xl sm:text-5xl lg:mt-6"><span className="sr-only">Step {i + 1}: </span>{s.title}</h3>
            <p className="mt-3 max-w-md text-base sm:text-xl">{s.desc}</p>
            {i === 2 && <Link to="/login" className={`${bigLink} mt-5 bg-marigold text-ink hover:brightness-95 sm:mt-8 sm:w-fit`}>Start splitting</Link>}
          </Chapter>
        ))}
      </div>
    </div>
  );
}
