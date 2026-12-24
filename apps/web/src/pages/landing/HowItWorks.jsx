/**
 * @fileoverview How it works: the three steps, the four ways to share a bill,
 *               and a bill to split on the page.
 * @module pages/landing/HowItWorks
 */
import { FaBalanceScale, FaCheck, FaCoins, FaListUl, FaPercentage } from "react-icons/fa";
import PublicPage, { NextPage, PageHero } from "../../components/layout/landing/PublicPage";
import TableDemo from "../../components/layout/landing/TableDemo";
import { useInView } from "../../utills/motion";

const steps = [
  {
    title: "Snap or enter bill", desc: "Take a photo of the restaurant bill or just type in the total amount manually.",
    points: ["The photo becomes a list of food and prices", "Something read wrong? Tap the pencil and fix it"],
    art: "/art/story-2.webp", ground: "bg-marigold",
  },
  {
    title: "Select items", desc: "Invite friends via link or QR. Everyone taps the items they actually ate.",
    points: ["Friends have nothing to install", "Someone has no phone with them? Add their name yourself"],
    art: "/art/story-3.webp", ground: "bg-[#c9f5de]",
  },
  {
    title: "Pay clean amount", desc: "Pay your exact share instantly via integrated eSewa or Khalti wallets.",
    points: ["You see who pays who, and how much", "Cash and bank work too. Your friend says when it arrived"],
    art: "/art/story-4.webp", ground: "bg-leaf-dark",
  },
];

const ways = [
  { icon: FaBalanceScale, title: "Everyone pays the same", text: "The easiest way. The bill is cut into equal parts.", look: "bg-marigold" },
  { icon: FaListUl, title: "Pay for what you ate", text: "Choose who had each item. Good when one friend only had tea.", look: "bg-[#c9dcff]" },
  { icon: FaPercentage, title: "By percent", text: "For example 60% and 40%. Good for rent with a big and a small room.", look: "bg-[#ffd9cd]" },
  { icon: FaCoins, title: "Type the amounts", text: "You decide each share yourself.", look: "bg-[#e6d2ff]" },
];

const wrap = "mx-auto w-full max-w-6xl";

function Step({ title, desc, points, art, ground, i }) {
  const [ref, seen] = useInView(0.25);
  const flip = i % 2 === 1;
  return (
    <li ref={ref} className="grid items-center gap-6 md:grid-cols-2 lg:gap-16">
      <div data-seen={seen} className={`deal flex justify-center overflow-hidden rounded-[2rem] ${ground} ${flip ? "md:order-2" : ""}`} style={{ "--from-r": flip ? "5deg" : "-5deg", "--from-x": flip ? "40px" : "-40px" }}>
        <img src={art} alt="" width="1000" height="1000" loading="lazy" className="aspect-square h-auto w-full max-w-md" />
      </div>
      <div>
        <span aria-hidden="true" className="block font-display text-[5.6rem] font-extrabold leading-[0.8] text-leaf">{i + 1}</span>
        <h3 className="mt-4 text-3xl sm:text-4xl"><span className="sr-only">Step {i + 1}: </span>{title}</h3>
        <p className="mt-3 max-w-md text-lg">{desc}</p>
        <ul className="mt-5 max-w-md space-y-3">
          {points.map((point) => (
            <li key={point} className="flex gap-3 text-lg"><FaCheck className="mt-1.5 shrink-0 text-leaf" aria-hidden="true" />{point}</li>
          ))}
        </ul>
      </div>
    </li>
  );
}

export default function HowItWorks() {
  return (
    <PublicPage title="How it works">
      <PageHero className="bg-marigold" title="3 simple steps to harmony" text="Just scan, split and settle. You can finish before the tea gets cold." art="/art/receipt.webp" />

      <section aria-labelledby="steps" className="px-4 py-16 sm:px-6 lg:py-24">
        <h2 id="steps" className="sr-only">The three steps</h2>
        <ol className={`${wrap} space-y-16 lg:space-y-24`}>
          {steps.map((step, i) => <Step key={step.title} i={i} {...step} />)}
        </ol>
      </section>

      <section className="bg-page px-4 py-16 sm:px-6 lg:py-24">
        <div className={wrap}>
          <h2 className="text-4xl">Four ways to share a bill</h2>
          <p className="mt-3 text-lg text-muted">Pick one for each bill.</p>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2">
            {ways.map(({ icon: Icon, title, text, look }) => (
              <li key={title} className={`flex items-start gap-5 rounded-[2rem] p-6 sm:p-7 ${look}`}>
                <Icon className="mt-1 shrink-0 text-4xl" aria-hidden="true" />
                <div><h3 className="text-2xl">{title}</h3><p className="mt-1 text-lg">{text}</p></div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bg-mint-soft px-4 py-16 sm:px-6 lg:py-24">
        <div className={`${wrap} grid items-center gap-10 lg:grid-cols-2 lg:gap-16`}>
          <div>
            <h2 className="text-4xl sm:text-5xl">Go on, split one yourself</h2>
            <p className="mt-4 max-w-md text-lg">Somebody left early? Tap their name. The table shares the bill again.</p>
            <img src="/art/friends.webp" alt="" loading="lazy" className="mt-10 hidden w-full max-w-md lg:block" />
          </div>
          <TableDemo />
        </div>
      </section>

      <NextPage title="Ready for a real bill?" text="It is free, and you can start with only your name." to="/help" label="Read the answers" />
    </PublicPage>
  );
}
