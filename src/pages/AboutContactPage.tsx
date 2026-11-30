import { useState, type FormEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { apiRequest } from '../lib/api';

const FAQS = [
  {
    q: 'How does SERENAIRE connect guests directly to hotels across Pakistan?',
    a: 'Every approved hotel listing shows verified nightly PKR prices, guest and food ratings, facilities, phone/WhatsApp contact options, and an integrated direct inquiry form that delivers your stay question straight to the hotel owner dashboard.',
  },
  {
    q: 'Are prices shown in Pakistani Rupees (PKR) transparent?',
    a: 'Yes. Room rates reflect nightly PKR tariffs before applicable taxes, and reservations show an itemized breakdown before confirmation.',
  },
  {
    q: 'Can international tourists use SERENAIRE to book stays?',
    a: 'Yes. International travelers can discover verified properties across northern valleys and major cities, inspect Halal and English/Urdu dining details, contact front desks, or book via Pay-at-Hotel or configured online payment gateways.',
  },
  {
    q: 'How do hotel owners join SERENAIRE?',
    a: 'Hotel owners can submit their property details, room types, GPS coordinates, and business verification documents through the For Owners portal for administrator review.',
  },
];

export function AboutContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setErr('');
    setSent(false);
    try {
      await apiRequest('/api/contact', {
        method: 'POST',
        body: { name, email, subject, message },
      });
      setSent(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="pt-24 pb-20">
      <div className="container-serenaire space-y-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start border-b border-[var(--border)] pb-14">
          <div className="lg:col-span-6 space-y-5">
            <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight">
              Built for Pakistan’s hospitality corridor.
            </h1>
            <p className="text-[var(--text-secondary)] leading-relaxed">
              SERENAIRE bridges travelers and independent properties from the Karakoram valleys of Hunza and Skardu to heritage courtyards in Lahore and Islamabad. We make transparent PKR room pricing, authentic guest ratings, and direct hotel communication accessible in one trusted platform.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4">
              <div>
                <h2 className="font-semibold text-base font-sans">Mission</h2>
                <p className="text-sm text-[var(--text-secondary)] mt-1">
                  Empower domestic and international travelers to compare verified Pakistani hotels fairly and contact properties without friction.
                </p>
              </div>
              <div>
                <h2 className="font-semibold text-base font-sans">Support Desk</h2>
                <p className="text-sm text-[var(--text-secondary)] mt-1 font-mono-tabular break-words">
                  concierge@serenaire.pk · +92 51 844 2900
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 surface-card p-6 sm:p-8">
            <h2 className="font-display text-2xl font-semibold">Contact SERENAIRE Concierge</h2>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Questions about reservations, partnerships, or traveler assistance are logged directly for our team.
            </p>
            <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full Name"
                  className="rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email Address"
                  className="rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                />
              </div>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject"
                className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
              />
              <textarea
                required
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="How can we assist you?"
                className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
              />
              {err && <p className="text-xs text-red-600">{err}</p>}
              {sent && (
                <p className="text-xs text-[var(--accent)] font-medium">
                  Your message has been saved and routed to SERENAIRE support.
                </p>
              )}
              <button
                type="submit"
                disabled={sending}
                className="btn-serenaire btn-serenaire-primary w-full sm:w-auto"
              >
                {sending ? 'Submitting...' : 'Send Message'}
              </button>
            </form>
          </div>
        </div>

        {/* FAQ */}
        <div className="max-w-3xl">
          <h2 className="font-display text-3xl font-semibold mb-6">
            Frequently Asked Questions
          </h2>
          <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 text-start font-medium cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2.5 text-sm text-[var(--text-secondary)] leading-relaxed">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Privacy & Terms summary */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 border-t border-[var(--border)] pt-12 text-sm text-[var(--text-secondary)]">
          <div>
            <h3 className="font-semibold text-[var(--text-primary)] mb-2 font-sans">
              Privacy Policy Summary
            </h3>
            <p className="leading-relaxed">
              Guest contact details, reservations, and inquiries are isolated per customer account and shared strictly with the specific property you contact or reserve. Payment card numbers and CVVs are never stored on SERENAIRE servers.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-[var(--text-primary)] mb-2 font-sans">
              Terms & Cancellation Governance
            </h3>
            <p className="leading-relaxed">
              Each verified property publishes explicit check-in times and free-cancellation windows. Cancelled bookings automatically release reserved room inventory and void pending platform commissions.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
