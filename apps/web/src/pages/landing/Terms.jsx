/**
 * @fileoverview The rules for using BaadFaad, in plain words.
 * @module pages/landing/Terms
 */
import { Link } from "react-router-dom";
import LegalPage, { Mail } from "../../components/layout/landing/LegalPage";

const sections = [
  { heading: "What BaadFaad does", body: "It works out who owes whom and keeps a record that everyone in the group can see. It is not a bank or a wallet, and it does not lend money." },
  {
    heading: "Money between friends",
    points: [
      "When you pay a friend by QR, by bank or in cash, the money goes straight to them. BaadFaad only notes it down.",
      "A payment counts when someone in it says it was made. BaadFaad does not check with the wallet, so only say so when it is true.",
      "Check the name and the amount before you pay. We can not bring back money sent to the wrong person.",
      "You pay in eSewa, Khalti or your bank, outside BaadFaad. Their own rules apply there.",
    ],
  },
  {
    heading: "Your part",
    points: [
      "Type true amounts, and add only people who really share the bill.",
      "Check what we read from a photo of a bill. It can be wrong.",
      "Do not use BaadFaad to trouble people, send spam, or do anything against the law.",
      "Keep your phone and your Google account safe.",
    ],
  },
  { heading: "If something goes wrong", body: "BaadFaad is free and made by students. We work to keep it right, but we can not promise it is always available or free of mistakes. If friends disagree about a bill, they need to settle it between them." },
  { heading: "Stopping", body: "You can stop using BaadFaad any time. We may close accounts that harm other people." },
  { heading: "Your information", body: <>Our <Link to="/privacy" className="font-bold text-leaf-dark underline underline-offset-4">privacy page</Link> says what we keep and who sees it.</> },
  { heading: "Questions", body: <>Write to <Mail />.</> },
];

export default function Terms() {
  return (
    <LegalPage
      title="Rules for using BaadFaad"
      updated="24 December 2026"
      intro="By using BaadFaad you agree to these rules. We kept them short so that you can really read them."
      sections={sections}
    />
  );
}
