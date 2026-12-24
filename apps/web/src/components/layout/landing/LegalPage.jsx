/**
 * @fileoverview Layout shared by the privacy and terms pages.
 * @module components/layout/landing/LegalPage
 */
import Footer from "./Footer";
import Topbar from "./Topbar";

export const CONTACT_EMAIL = "info.baadfaad@gmail.com";

export const Mail = () => <a href={`mailto:${CONTACT_EMAIL}`} className="font-bold text-leaf-dark underline underline-offset-4 wrap-anywhere">{CONTACT_EMAIL}</a>;

export default function LegalPage({ title, updated, intro, sections }) {
  return (
    <div className="min-h-screen bg-white">
      <Topbar />
      <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 lg:py-20">
        <h1 className="text-5xl">{title}</h1>
        <p className="mt-3 text-base text-muted">Last changed on {updated}</p>
        <p className="mt-6 text-lg">{intro}</p>
        {sections.map(({ heading, body, points }) => (
          <section key={heading} className="mt-10">
            <h2 className="text-2xl">{heading}</h2>
            {body && <p className="mt-3 text-lg">{body}</p>}
            {points && (
              <ul className="mt-3 list-disc space-y-2 pl-6 text-lg">
                {points.map((point, i) => <li key={i}>{point}</li>)}
              </ul>
            )}
          </section>
        ))}
      </main>
      <Footer />
    </div>
  );
}
