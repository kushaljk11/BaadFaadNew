/**
 * @fileoverview About page: who built BaadFaad, why, and the team.
 * @module pages/landing/AboutUs
 */
import { Link } from "react-router-dom";
import Footer from "../../components/layout/landing/Footer";
import Topbar from "../../components/layout/landing/Topbar";
import { Face } from "../../components/common/kit";

const teamMembers = [
  { name: "Kushal Jamarkattel", role: "Team Lead & Frontend" },
  { name: "Samana Upreti", role: "UI/UX Designer" },
  { name: "Regan Karki", role: "Business & QA" },
  { name: "Rojesh Thapa", role: "Backend Developer" },
  { name: "Ujjwal Timsina", role: "Database & Logic" },
];

const wrap = "mx-auto w-full max-w-6xl";
const bigLink = "press flex min-h-15 items-center justify-center rounded-2xl px-8 text-lg font-bold";

export default function AboutUs() {
  return (
    <div className="min-h-screen bg-white">
      <Topbar />
      <main>
        <section className="bg-marigold px-4 py-12 sm:px-6 lg:py-20">
          <div className={`${wrap} grid items-center gap-10 lg:grid-cols-2 lg:gap-16`}>
            <div>
              <h1 className="text-[clamp(2.1rem,7.7vw,3.5rem)] leading-[0.95]! font-extrabold!">Built by Students. For real tables.</h1>
              <p className="mt-6 max-w-xl text-lg">
                From the halls of student innovation at College to every dining table in Nepal. We&apos;re redefining how shared moments are split fair.
              </p>
              <Link to="/login" className={`${bigLink} mt-8 bg-ink text-white hover:bg-leaf-dark sm:w-fit`}>Join the beta</Link>
            </div>
            <figure>
              <img
                src="https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1200&q=80"
                alt="Students collaborating at a table"
                className="aspect-video w-full rotate-2 rounded-3xl transition-[rotate] duration-500 ease-spring hover:rotate-0 bg-marigold-soft object-cover"
              />
              <blockquote className="mt-5 text-lg font-medium">
                “It started as a hackathon project, but we quickly realized we were solving a friction every group of friends in Itahari faces daily.”
              </blockquote>
            </figure>
          </div>
        </section>

        <section className="px-4 py-16 sm:px-6 lg:py-20">
          <div className={`${wrap} grid gap-6 lg:grid-cols-[1fr_2fr]`}>
            <h2 className="text-4xl">Origin story</h2>
            <div className="max-w-2xl space-y-4 text-lg">
              <p>
                BaadFaad was born out of a simple observation during busy hostels in Nepal: splitting bills after meals is awkward and time-consuming. Conversations at the end of every table became tense.
              </p>
              <p>
                During the Clash-A-Thon 2026, we decided to tackle this exact friction head-on. We built a fast, student-centered app that turns confusion into clarity.
              </p>
            </div>
          </div>
        </section>

        <section className="bg-page px-4 py-16 sm:px-6 lg:py-20">
          <div className={`${wrap} grid gap-10 md:grid-cols-2`}>
            <article>
              <h2 className="text-3xl">Our mission</h2>
              <p className="mt-3 text-lg text-muted">
                Remove financial awkwardness from friendships. We believe no one should lose a bond over the way a bill is divided.
              </p>
            </article>
            <article>
              <h2 className="text-3xl">Our vision</h2>
              <p className="mt-3 text-lg text-muted">
                Make every shared meal effortless in Nepal. We&apos;re building the infrastructure for a seamless social economy.
              </p>
            </article>
          </div>
        </section>

        <section className="px-4 py-16 sm:px-6 lg:py-20">
          <div className={wrap}>
            <h2 className="text-4xl">Meet the minds</h2>
            <p className="mt-2 text-lg text-muted">The team that crafted thought into digital code.</p>
            <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {teamMembers.map((m) => (
                <li key={m.name} className="flex items-center gap-4">
                  <Face name={m.name} size="lg" />
                  <span>
                    <span className="block text-lg font-bold leading-snug">{m.name}</span>
                    <span className="block text-base text-muted">{m.role}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="bg-leaf-dark px-4 py-16 text-center text-white sm:px-6">
          <img src="/art/party.webp" alt="" loading="lazy" className="mx-auto mb-6 w-full max-w-md" />
          <h2 className="text-4xl sm:text-6xl">Ready to split smarter?</h2>
          <p className="mx-auto mt-3 max-w-2xl text-lg">
            Join thousands of students in Nepal who are saving friendships one dinner bill at a time.
          </p>
          <div className="mx-auto mt-7 flex max-w-md flex-col justify-center gap-3 sm:flex-row">
            <Link to="/login" className={`${bigLink} bg-marigold text-ink hover:brightness-95`}>Join the beta</Link>
            <Link to="/contact" className={`${bigLink} border-2 border-white/60 hover:bg-white/10`}>Contact us</Link>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
