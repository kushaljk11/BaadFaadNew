/**
 * @fileoverview Help page: short answers to common questions, by subject.
 *               Every answer describes what the app does today. Keep it true.
 * @module pages/landing/Help
 */
import { Link } from "react-router-dom";
import { FaChevronDown } from "react-icons/fa";
import PublicPage, { NextPage, PageHero } from "../../components/layout/landing/PublicPage";

const link = "font-bold text-leaf-dark underline underline-offset-4";

const subjects = [
  { name: "Starting", questions: [
    ["Do I need an account?", "No. Type your name and start. Sign in with Google if you want to keep a group, or find your bills again on another phone."],
    ["Do my friends need the app?", "No. They scan your QR code or open your link, type their name, and they are in. You can also add a friend by name yourself."],
    ["Does it cost anything?", "No. BaadFaad is free."],
    ["Can I use it in Nepali?", "Yes. Sign in, open the menu and turn on नेपाली भाषा. For Nepali dates, use the switch at the bottom of the Home screen."],
  ] },
  { name: "Bills and groups", questions: [
    ["The photo was read wrong. What do I do?", "Tap the pencil next to the item and type the right name or price. You can also type the whole bill yourself."],
    ["One friend ate much more. Is that a problem?", "No. Choose “Pay for what you ate” and tap who had each item. Everyone pays only for their own food."],
    ["Can we use it for rent every month?", "Yes. Make a group, add the rent, and choose “Every month”. Weekly bills work the same way."],
    ["Can I delete a group?", "Yes, if you made it. Open the group, go to the bottom and tap “Delete this group”. It goes away for everyone, with all of its bills."],
    ["Who can see my bills?", <>Only the people who share them with you. In a group, everyone sees all of that group&apos;s bills and payments. More on the <Link to="/privacy" className={link}>privacy page</Link>.</>],
  ] },
  { name: "Money", questions: [
    ["How do I pay a friend?", "Tap “Pay now” and choose eSewa, Khalti or a QR code. The wallet opens in a new tab. Pay there, come back and tap “I've paid”. Cash is fine too."],
    ["How do friends know where to pay me?", "Open the menu, tap “How friends pay me”, and add your number or your QR code. Only a friend who owes you money sees it."],
    ["Can I pay the restaurant too?", "Yes. Open the bill and tap “Pay the restaurant”. Your friends then owe you their share. The restaurant does not need BaadFaad."],
    ["When does a payment count?", "As soon as you tap “I've paid”. No screenshot or reference number is needed. BaadFaad takes your word for it and does not check with the wallet."],
    ["Does BaadFaad hold my money?", "No. When you pay a friend, the money goes straight to them. BaadFaad only notes it down."],
    ["A friend forgot to pay. What now?", "Open the group and choose to remind them. You can send a kind message in WhatsApp or Viber, or by email."],
  ] },
  { name: "Your phone", questions: [
    ["The letters are too small.", "Sign in, open the menu and turn on “Bigger text”. Your phone remembers it."],
    ["How do I put BaadFaad on my home screen?", <>It takes a few taps. The <Link to="/install" className={link}>install page</Link> shows them for your phone.</>],
    ["I used only my name and my bills are gone.", "Without Google, your bills are tied to the browser you used. Open BaadFaad in that same browser. If you cleared it, we can not bring them back, so sign in with Google next time."],
  ] },
];

export default function Help() {
  return (
    <PublicPage title="Help">
      <PageHero className="bg-[#c9dcff]" title="How can we help?" text="Tap a question to see the answer." art="/art/friends.webp" />

      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:py-20">
        {subjects.map(({ name, questions }) => (
          <section key={name} className="grid gap-4 border-line py-8 not-first:border-t-2 lg:grid-cols-[1fr_2fr] lg:gap-16 lg:py-12">
            <h2 className="text-3xl">{name}</h2>
            <div className="space-y-3">
              {questions.map(([question, answer]) => (
                <details key={question} className="group rounded-2xl border-2 border-line open:border-leaf open:bg-mint-soft">
                  <summary className="flex min-h-15 cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-3 text-lg font-bold [&::-webkit-details-marker]:hidden">
                    {question}
                    <FaChevronDown className="shrink-0 text-leaf transition-[rotate] group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <p className="max-w-2xl px-5 pb-5 text-lg">{answer}</p>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>

      <NextPage title="Did not find it?" text="Write to us and we will get back to you." to="/contact" label="Contact us" />
    </PublicPage>
  );
}
