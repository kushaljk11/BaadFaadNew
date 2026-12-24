/**
 * @fileoverview What BaadFaad keeps about people and who else sees it. Keep this
 *               in step with the code: every line describes something it does.
 * @module pages/landing/Privacy
 */
import LegalPage, { Mail } from "../../components/layout/landing/LegalPage";

const sections = [
  {
    heading: "What we keep",
    points: [
      "Your name. If you sign in with Google, also your email address and the web address of your profile picture. We never get your Google password.",
      "Your groups and bills: names, items, amounts, who shares them and who paid.",
      "Names of friends you add, and their email address if you type it. Please ask them first.",
      "Payments and reminders: how much, how it was paid, any note, and when.",
      "How friends can pay you, if you add it: your wallet or bank number, the name on it, and the text inside your QR code. The picture itself stays on your phone.",
      "A history of each group: who added, changed or deleted a bill.",
    ],
  },
  {
    heading: "Who can see it",
    points: [
      "People in a group see its members, all of its bills, payments and history.",
      "Only a signed-in friend who owes you money in a shared group sees your payment number and QR.",
      "The person who runs a group sees the email addresses of the people in it.",
      "The people who run BaadFaad can see what is stored when they need to fix a problem.",
    ],
  },
  {
    heading: "Other companies we use",
    points: [
      "Google, to sign you in and to send our emails.",
      "Google Gemini, to read the photo when you scan a bill. We send the photo there and do not store it ourselves. Leave out photos that show private things.",
      "eSewa or Khalti, only if you choose to pay through them inside BaadFaad.",
      "Vercel, to run this website and keep its database.",
    ],
  },
  { heading: "What we do not do", body: "We do not sell your information and we do not show adverts. We never ask for your wallet password, PIN or OTP." },
  {
    heading: "On your phone",
    body: "Your browser remembers that you are signed in, plus choices such as language and text size. Signing out removes the sign-in. If you are a guest without Google, clearing your browser means you can not get back to your bills.",
  },
  { heading: "See, fix or delete your information", body: <>Write to <Mail /> from the email you sign in with. When you ask us to delete your account, friends may still see your name on bills you shared, because the bill is theirs too.</> },
  { heading: "Changes", body: "If this page changes, the date at the top changes too." },
];

export default function Privacy() {
  return (
    <LegalPage
      title="Your privacy"
      updated="24 December 2026"
      intro="BaadFaad helps friends share bills. To do that we need to keep a few things about you. This page says what, why, and who sees it."
      sections={sections}
    />
  );
}
