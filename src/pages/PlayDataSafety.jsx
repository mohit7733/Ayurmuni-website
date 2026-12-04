import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Eye,
  FileSearch,
  Key,
  Lock,
  Shield,
  UserCheck,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { PLAY_LEGAL as C } from '../content/playLegal';
import '../design/pages/static.css';
import '../design/pages/policy-detail.css';
import '../design/pages/play-legal.css';

const MEASURES = [
  {
    icon: Lock,
    title: 'Encryption',
    paragraphs: [
      'Data in transit: TLS protects data between your device and our servers.',
      'Data at rest: Sensitive data on our servers is encrypted where applicable.',
    ],
  },
  {
    icon: UserCheck,
    title: 'Access controls',
    paragraphs: [
      'Role-based access for authorized clinical and operational personnel only.',
      'Access is limited to what is necessary for each role.',
    ],
  },
  {
    icon: Key,
    title: 'Authentication & account security',
    paragraphs: [
      'OTP-based verification and secure session management help prevent unauthorized access.',
    ],
  },
  {
    icon: Eye,
    title: 'Monitoring & logging',
    paragraphs: [
      'Relevant security events are monitored and logged to detect and respond to threats.',
    ],
  },
  {
    icon: FileSearch,
    title: 'Security reviews & assessments',
    paragraphs: [
      'Periodic security reviews and vulnerability assessments help identify and address weaknesses.',
    ],
  },
  {
    icon: Bell,
    title: 'Incident response',
    paragraphs: [
      'We maintain an incident-response process for suspected breaches, including notification where required by law.',
    ],
  },
];

const ACTIONS = [
  'Require additional verification',
  'Restrict certain features',
  'Suspend or terminate accounts',
  'Investigate suspicious activity',
  'Cancel or reverse transactions where appropriate',
  'Disclose information to authorities when legally required',
];

const MONITOR = [
  'Account activity',
  'Transactions',
  'Device signals',
  'Usage patterns',
  'Verification events',
  'Other relevant security signals',
];

const USER_DUTIES = [
  'Keep login credentials confidential',
  'Use strong, unique passwords where applicable',
  'Do not share OTPs or account access',
  'Log out on shared devices',
  'Report suspected unauthorized access promptly',
];

export default function PlayDataSafety() {
  useEffect(() => {
    const previous = document.title;
    document.title = `${C.dataSafetyTitle} | Ayurmuni`;
    return () => {
      document.title = previous;
    };
  }, []);

  return (
    <section className="sx-page sx-policy-detail sx-play-legal">
      <PageHeader
        eyebrow="Legal"
        title={C.dataSafetyTitle}
        subtitle={C.dataSafetySubtitle}
        hideBack
      />
      <p className="sx-play-legal__meta">
        Last updated: {C.effectiveDate} · {C.company}
      </p>

      <article className="sx-policy-card sx-play-legal__card">
        <h2>
          <Shield size={18} aria-hidden /> Our commitment to your data safety
        </h2>
        <p>
          At Ayurmuni, we take the security and privacy of your personal and health information
          seriously. This page explains the technical and organizational measures we implement to
          protect your data against unauthorized access, misuse, and security threats.
        </p>
      </article>

      <article className="sx-policy-card sx-play-legal__card">
        <h2>Data security measures</h2>
        <p>
          AYURMUNI implements reasonable technical and organizational measures designed to protect
          personal data against unauthorized access, use, disclosure, alteration, loss or
          destruction.
        </p>
        <ul className="sx-play-legal__measure-list">
          {MEASURES.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.title}>
                <span className="sx-play-legal__measure-icon" aria-hidden>
                  <Icon size={18} />
                </span>
                <div>
                  <strong>{item.title}</strong>
                  {item.paragraphs.map((text) => (
                    <p key={text}>{text}</p>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </article>

      <aside className="sx-play-legal__notice sx-play-legal__notice--warn" role="note">
        <AlertTriangle size={20} aria-hidden />
        <div>
          <h2>Important security notice</h2>
          <p>
            No method of transmission, storage, or electronic security can be guaranteed completely
            secure. While AYURMUNI takes reasonable measures to protect information, absolute
            security cannot be guaranteed.
          </p>
          <p>
            Please use strong passwords, do not share credentials, and log out after shared-device
            sessions.
          </p>
        </div>
      </aside>

      <article className="sx-policy-card sx-play-legal__card">
        <h2>Fraud, misuse &amp; account security</h2>
        <p>
          We may process account, transaction, device, usage, verification, and related information
          to detect, investigate, and prevent fraud, unauthorized access, impersonation, misuse, and
          other prohibited activities.
        </p>
        <h3>Measures we may take</h3>
        <ul>
          {ACTIONS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <h3>What we may monitor</h3>
        <ul>
          {MONITOR.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </article>

      <aside className="sx-play-legal__notice sx-play-legal__notice--info" role="note">
        <Shield size={20} aria-hidden />
        <div>
          <h2>Your responsibilities</h2>
          <ul>
            {USER_DUTIES.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </aside>

      <article className="sx-policy-card sx-play-legal__card">
        <h2>Report security concerns</h2>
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
