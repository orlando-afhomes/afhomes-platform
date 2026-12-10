import Link from "next/link";
import { ArrowRight, LifeBuoy, ShieldCheck } from "lucide-react";
import { parseGoogleFormsUrl } from "@/modules/help-center/links";
import { SiteButton } from "../site/blocks";
import "../help/help-center.css";

const NEXT_STEPS = [
  { title: "Send the ticket", text: "The form goes to the AFHomes support inbox." },
  { title: "Check your email", text: "AFHomes replies to the address you provide." },
  { title: "Continue by email", text: "Reply to that message if support needs more information." },
];

/** Public Help Center. Ticket submission and review live in Google Forms; this page stores nothing. */
export function HelpCenterPage({ formUrl }: { formUrl?: string | null }) {
  const submitUrl = parseGoogleFormsUrl(formUrl);

  return (
    <div className="site-home site-help">
      <section className="help-hero" aria-labelledby="help-title">
        <div className="help-page__inner">
          <p className="site-eyebrow site-eyebrow--light">Help Center</p>
          <h1 id="help-title" className="help-hero__title">How can we help?</h1>
          <p className="help-hero__lede">
            Submit a ticket for problems with the AFHomes website or Staff Panel. We reply to the email you provide.
          </p>
        </div>
      </section>

      <div className="help-page__inner help-page__body">
        <div className="help-page__grid">
          <section className="help-ticket" aria-labelledby="help-ticket-title">
            <span className="help-ticket__icon" aria-hidden="true">
              <LifeBuoy />
            </span>
            <p className="help-ticket__label">Support ticket</p>
            <h2 id="help-ticket-title" className="help-ticket__title">Tell us what happened.</h2>
            <p className="help-ticket__text">
              Include your reply email, the request type, a short title, a description, and at least one screenshot. Add the page or feature if you can.
            </p>

            {submitUrl ? (
              <>
                <div className="help-ticket__actions">
                  <SiteButton href={submitUrl} action="talk" external>
                    Submit a Ticket<span className="tw:sr-only"> (opens in a new tab)</span>
                  </SiteButton>
                  <Link href="/faq" className="help-ticket__faq">
                    Browse the FAQ <ArrowRight aria-hidden="true" />
                  </Link>
                </div>
                <p className="help-ticket__meta">Opens the AFHomes support form in a new tab. Google asks you to sign in so you can attach screenshots.</p>
              </>
            ) : (
              <>
                <p className="help-ticket__fallback" role="status">
                  The ticket form is not available right now. Contact AFhomes directly and our team will help.
                </p>
                <div className="help-ticket__actions">
                  <SiteButton href="/contact" action="contact">Contact AFhomes</SiteButton>
                  <Link href="/faq" className="help-ticket__faq">
                    Browse the FAQ <ArrowRight aria-hidden="true" />
                  </Link>
                </div>
              </>
            )}

            <p className="help-ticket__scope">For help with the website or Staff Panel only.</p>
          </section>

          <aside className="help-side">
            <section className="help-next" aria-labelledby="help-next-title">
              <h2 id="help-next-title" className="help-next__title">What happens next</h2>
              <ol className="help-next__list">
                {NEXT_STEPS.map((step, index) => (
                  <li key={step.title} className="help-next__step">
                    <span className="help-next__number" aria-hidden="true">{index + 1}</span>
                    <div>
                      <h3>{step.title}</h3>
                      <p>{step.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <section className="help-safety" aria-labelledby="help-safety-title">
              <ShieldCheck className="help-safety__icon" aria-hidden="true" />
              <h2 id="help-safety-title" className="help-safety__title">Leave sensitive details out</h2>
              <p>Do not include passwords, customer details, ID numbers, or payment information in the ticket. Hide or crop them out of your screenshots.</p>
              <p>
                We use your reply email only to answer your ticket and keep tickets for one year after the last reply. Read the{" "}
                <Link href="/privacy" className="help-safety__link">Privacy Policy</Link>.
              </p>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
