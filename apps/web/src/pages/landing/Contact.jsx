/**
 * @fileoverview Contact page: email address and a message form.
 * @module pages/landing/Contact
 */
import { useState } from "react";
import { FaCheckCircle, FaEnvelope } from "react-icons/fa";
import LoadingButton from "../../components/common/LoadingButton";
import { Notice } from "../../components/common/kit";
import Footer from "../../components/layout/landing/Footer";
import Topbar from "../../components/layout/landing/Topbar";
import api from "../../config/config";

export default function Contact() {
  const [formData, setFormData] = useState({ name: "", email: "", message: "" });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.email || !formData.message) {
      setError("Type your email and a message first");
      return;
    }
    setSending(true);
    setError("");
    try {
      await api.post("/mail/send", {
        to: "contact@baadfaad.com",
        subject: `Contact from ${formData.name || "Anonymous"} (${formData.email})`,
        text: formData.message,
      });
      setSent(true);
      setFormData({ name: "", email: "", message: "" });
    } catch (err) {
      setError(err.response?.data?.message || "Could not send your message. Please try again.");
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="min-h-screen bg-page">
      <Topbar />
      <main className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:py-20">
        <section>
          <h1 className="text-[clamp(2.1rem,7.7vw,3.5rem)] leading-[0.95]! font-extrabold!">Let&apos;s talk asap.</h1>
          <p className="mt-6 max-w-md text-lg text-muted">
            Have a burning question or just want to say hi? We&apos;re all ears and ready to help you level up.
          </p>
          <img src="/art/friends.webp" alt="" className="mt-6 -mb-5 w-72 animate-peek" />
          <a href="mailto:contact@baadfaad.com" className="press relative flex max-w-md items-center gap-4 rounded-3xl bg-leaf p-5 text-white hover:bg-leaf-dark">
            <FaEnvelope className="shrink-0 text-3xl" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-sm">Email support</span>
              <span className="block text-lg font-bold wrap-anywhere">contact@baadfaad.com</span>
            </span>
          </a>
          <p className="mt-5 text-base text-muted">Average response time: under 2 hours</p>
        </section>

        <section className="card">
          {sent ? (
            <div role="status" className="py-10 text-center">
              <FaCheckCircle className="mx-auto text-6xl text-leaf" aria-hidden="true" />
              <h2 className="mt-4 text-2xl">Message sent</h2>
              <p className="mt-1 text-base text-muted">We&apos;ll get back to you soon.</p>
              <LoadingButton variant="outline" className="mt-6" onClick={() => setSent(false)}>Send another message</LoadingButton>
            </div>
          ) : (
            <form className="space-y-5" onSubmit={handleSubmit}>
              <label className="block">
                <span className="mb-1.5 block text-base font-bold">Your name</span>
                <input type="text" name="name" autoComplete="name" value={formData.name} onChange={handleChange} className="field" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-base font-bold">Your email</span>
                <input type="email" name="email" autoComplete="email" value={formData.email} onChange={handleChange} placeholder="name@example.com" className="field" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-base font-bold">Message</span>
                <textarea rows={5} name="message" value={formData.message} onChange={handleChange} placeholder="Tell us what's on your mind" className="field resize-y" />
              </label>
              {error && <Notice tone="bad" role="alert">{error}</Notice>}
              <LoadingButton type="submit" fullWidth size="lg" loading={sending} loadingText="Sending...">Send message</LoadingButton>
            </form>
          )}
        </section>
      </main>
      <Footer />
    </div>
  );
}
