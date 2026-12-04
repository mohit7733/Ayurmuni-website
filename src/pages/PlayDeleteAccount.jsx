import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { Button, Input, Textarea } from '../components/ui';
import { PLAY_LEGAL as C } from '../content/playLegal';
import '../design/pages/static.css';
import '../design/pages/policy-detail.css';
import '../design/pages/play-legal.css';

const APP_STEPS = [
  { title: 'Open the Ayurmuni App', text: 'Launch the app on your mobile device' },
  { title: 'Go to Profile', text: 'Tap your profile icon or open the Profile section' },
  { title: 'Open Settings', text: 'Find and tap Settings in your profile' },
  { title: 'Select Delete Account', text: 'Scroll to Delete Account and tap it' },
  {
    title: 'Confirm Deletion',
    text: 'Review the information and confirm your request',
    danger: true,
  },
];

const DELETED = [
  {
    title: 'Profile information',
    items: [
      'Name',
      'Contact details',
      'Profile information',
      'Saved addresses',
      'Prakriti assessment and related profile information',
      'Other information maintained solely as part of your account profile',
    ],
  },
  {
    title: 'Account and app-related data',
    items: [
      'Account preferences',
      'Saved carts',
      'Wishlist information',
      'Saved settings',
      'Other account-specific app data not required to be retained',
    ],
  },
  {
    title: 'Marketing and communication preferences',
    items: [
      'Marketing preferences',
      'Communication preferences',
      'Other information maintained solely for marketing or communication purposes',
    ],
  },
];

const RETAINED = [
  'Medical and consultation records (as required by healthcare regulations)',
  'Appointment and service records',
  'Order, payment, refund, return, and invoice records',
  'KYC and verification records',
  'Grievance and dispute records',
  'Fraud and security records',
  'Legal and regulatory records',
];

const TIMELINE = [
  {
    title: 'Verification',
    text: 'We verify the deletion request is genuine and from the account holder',
    meta: 'Initial verification',
  },
  {
    title: 'Deletion-pending period',
    text: 'Account enters a 30-day pending state. You can cancel and restore during this period.',
    meta: '30 days',
  },
  {
    title: 'Deletable data removal',
    text: 'Deletable personal data is permanently removed, except data required for legal compliance.',
    meta: 'Within 30 days after deletion becomes final',
  },
  {
    title: 'Confirmation',
    text: 'You receive confirmation via your registered email or mobile number',
    meta: 'Upon completion',
  },
];

export default function PlayDeleteAccount() {
  const [phoneOrEmail, setPhoneOrEmail] = useState('');
  const [additionalInfo, setAdditionalInfo] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const previous = document.title;
    document.title = `${C.deleteTitle} | Ayurmuni`;
    return () => {
      document.title = previous;
    };
  }, []);

  const handleSubmit = useCallback(
    (e) => {
      e.preventDefault();
      if (!phoneOrEmail.trim()) return;
      setSubmitting(true);
      const body = [
        `Registered Email/Phone: ${phoneOrEmail.trim()}`,
        '',
        `Additional Information: ${additionalInfo.trim() || 'N/A'}`,
      ].join('\r\n');
      window.location.href = `mailto:${C.email}?subject=${encodeURIComponent(
        'Account Deletion Request',
      )}&body=${encodeURIComponent(body)}`;
      setSubmitted(true);
      setSubmitting(false);
    },
    [phoneOrEmail, additionalInfo],
  );

  return (
    <section className="sx-page sx-policy-detail sx-play-legal">
      <PageHeader
        eyebrow="Legal"
        title={C.deleteDocTitle}
        subtitle={C.deleteSubtitle}
        hideBack
      />
      <p className="sx-play-legal__meta">
        Effective Date: {C.effectiveDate} · {C.company}
      </p>

      <article className="sx-policy-card sx-play-legal__card">
        <p>
          This Account Deletion and Personal Data Erasure Policy explains how users may request
          deletion of their AYURMUNI account and associated personal data, what may be deleted or
          retained, and when an account may or may not be restored.
        </p>
        <p>
          It supports Google Play account-deletion requirements, Apple App Store Review Guideline
          5.1.1(v), and applicable retention rules for personal, medical, financial, and legal
          records.
        </p>
      </article>

      <aside className="sx-play-legal__notice sx-play-legal__notice--warn" role="note">
        <AlertTriangle size={20} aria-hidden />
        <div>
          <h2>Important: before you delete your account</h2>
          <ul>
            <li>You have a <strong>30-day deletion-reversal period</strong> to cancel your request</li>
            <li>After 30 days, deletion becomes <strong>permanent and irreversible</strong></li>
            <li>Profile, Prakriti assessment, and saved preferences will be deleted</li>
            <li>Medical records, consultations, orders, and transactions may be retained for compliance</li>
            <li>You do not need to reinstall the app to request deletion</li>
          </ul>
        </div>
      </aside>

      <article className="sx-policy-card sx-play-legal__card">
        <h2>How to request account deletion</h2>

        <h3>1. In-app deletion</h3>
        <p>Profile → Settings → Delete Account → Confirm</p>
        <ol className="sx-play-legal__steps">
          {APP_STEPS.map((step, index) => (
            <li key={step.title} className={step.danger ? 'is-danger' : undefined}>
              <span className="sx-play-legal__step-num">{index + 1}</span>
              <div>
                <strong>{step.title}</strong>
                <p>{step.text}</p>
              </div>
            </li>
          ))}
        </ol>

        <h3>2. Web-based request</h3>
        <p>Use this form. You do not need to reinstall the app.</p>
        {submitted ? (
          <div className="sx-play-legal__notice sx-play-legal__notice--ok" role="status">
            <CheckCircle2 size={20} aria-hidden />
            <div>
              <strong>Email client opened</strong>
              <p>Send the email to complete your deletion request. We will confirm after processing.</p>
            </div>
          </div>
        ) : (
          <form className="sx-play-legal__form" onSubmit={handleSubmit}>
            <Input
              label="Registered email or mobile number"
              required
              value={phoneOrEmail}
              onChange={(e) => setPhoneOrEmail(e.target.value)}
              placeholder="email@example.com or +91 1234567890"
              hint="Enter your registered email or mobile for verification"
            />
            <Textarea
              label="Additional information (optional)"
              value={additionalInfo}
              onChange={(e) => setAdditionalInfo(e.target.value)}
              rows={3}
              placeholder="Any details that help us verify your account…"
              hint="Do not include unnecessary sensitive personal information"
            />
            <Button
              type="submit"
              variant="danger"
              block
              loading={submitting}
              disabled={submitting || !phoneOrEmail.trim()}
            >
              {submitting ? 'Opening email client…' : 'Submit deletion request via email'}
            </Button>
          </form>
        )}

        <h3>3. Email request</h3>
        <p>
          Send an email to{' '}
          <a href={C.emailHref}>{C.email}</a> with your registered email or mobile number.
        </p>
      </article>

      <article className="sx-policy-card sx-play-legal__card">
        <h2>What will be deleted or anonymised</h2>
        {DELETED.map((group) => (
          <div key={group.title}>
            <h3>{group.title}</h3>
            <ul>
              {group.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
        <h3>Information that may be retained</h3>
        <ul>
          {RETAINED.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="sx-play-legal__fine">
          Retained information is kept only as reasonably necessary or legally required under the
          Digital Personal Data Protection Act, 2023 and other applicable laws.
        </p>
      </article>

      <aside className="sx-play-legal__notice sx-play-legal__notice--info" role="note">
        <Info size={20} aria-hidden />
        <div>
          <h2>30-day deletion-reversal period</h2>
          <p>
            After you submit a request, your account enters a <strong>30-day deletion-pending period</strong>.
            You may cancel and restore subject to verification. After 30 days, deletion is final and
            irreversible.
          </p>
        </div>
      </aside>

      <article className="sx-policy-card sx-play-legal__card">
        <h2>Deletion timeline</h2>
        <ol className="sx-play-legal__steps">
          {TIMELINE.map((step, index) => (
            <li key={step.title}>
              <span className="sx-play-legal__step-num">{index + 1}</span>
              <div>
                <strong>{step.title}</strong>
                <p>{step.text}</p>
                <em>{step.meta}</em>
              </div>
            </li>
          ))}
        </ol>
        <p className="sx-play-legal__fine">
          Personal data may temporarily remain in encrypted backups or security logs and is removed
          on routine cycles unless retention is required by law.
        </p>
      </article>

      <article className="sx-policy-card sx-play-legal__card">
        <h2>Additional information</h2>
        <h3>Uninstalling the app</h3>
        <p>
          Uninstalling Ayurmuni does <strong>not</strong> delete your account. Submit a deletion
          request using the methods above.
        </p>
        <h3>Partial deletion</h3>
        <p>
          You may request deletion of specific data categories while keeping your account where
          feasible. Contact <a href={C.emailHref}>{C.email}</a>.
        </p>
        <h3>Who may request deletion</h3>
        <p>
          Requests should ordinarily come from the account holder. Third-party requests may require
          authorization and verification.
        </p>
      </article>

      <article className="sx-policy-card sx-play-legal__card">
        <h2>Contact &amp; support</h2>
        <ul>
          <li>
            Email: <a href={C.emailHref}>{C.email}</a>
          </li>
          <li>
            Grievance Officer ({C.grievanceName}):{' '}
            <a href={C.grievanceHref}>{C.grievanceEmail}</a>
          </li>
          <li>
            Phone: <a href={C.phoneHref}>{C.phone}</a>
          </li>
        </ul>
        <p>
          Related:{' '}
          <Link to="/app/privacy-policy">Privacy Policy</Link>
          {' · '}
          <Link to="/app/terms-conditions">Terms &amp; Conditions</Link>
        </p>
        <p className="sx-play-legal__fine">
          {C.brand} · {C.company}
          <br />
          {C.address}
        </p>
      </article>
    </section>
  );
}
