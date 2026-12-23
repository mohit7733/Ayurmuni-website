import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PolicyContent from './PolicyContent';
import PageHeader from './PageHeader';
import SiteBreadcrumb from './SiteBreadcrumb';
import { Button, EmptyState, SectionHold } from './ui';
import {
  getLegalPolicy,
  getLegalPolicyContent,
  pickLegalPolicy,
} from '../services/legalPolicyService';
import { STATIC_COPY as T } from '../content/static';
import { PLAY_LEGAL as C } from '../content/playLegal';
import '../design/pages/static.css';
import '../design/pages/policy-detail.css';
import '../design/pages/play-legal.css';

/**
 * Shared API-driven policy page for public Play Store URLs.
 * Reuses PolicyContent + existing static/policy CSS (no new design stack).
 */
export default function PlayLegalPolicyPage({
  policyType,
  fallbackTitle,
  fallbackSubtitle,
  documentTitle,
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [policy, setPolicy] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getLegalPolicy(policyType);
      if (res?.success === false) {
        setError(res?.message || 'Unable to load this policy right now.');
        setPolicy(null);
        return;
      }
      const doc = pickLegalPolicy(res, policyType);
      if (!doc) {
        setError('Unable to load this policy right now.');
        setPolicy(null);
        return;
      }
      setPolicy(doc);
    } catch (e) {
      setError(e?.message || 'Failed to load policy. Please try again.');
      setPolicy(null);
    } finally {
      setLoading(false);
    }
  }, [policyType]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const previous = document.title;
    const title = policy?.title || fallbackTitle || 'Legal';
    document.title = documentTitle || `${title} | Ayurmuni`;
    return () => {
      document.title = previous;
    };
  }, [policy?.title, fallbackTitle, documentTitle]);

  const title = policy?.title || fallbackTitle;
  const subtitle = policy?.subtitle || fallbackSubtitle;

  return (
    <section className="sx-page sx-policy-detail sx-play-legal">
      <SiteBreadcrumb />
      <PageHeader
        eyebrow="Legal"
        title={loading ? fallbackTitle : title}
        subtitle={subtitle}
        hideBack
      />

      <p className="sx-play-legal__meta">
        {C.brand} · {C.company}
        {policy?.version ? ` · v${policy.version}` : ''}
      </p>

      {loading ? (
        <SectionHold label={T.policyLoading} minHeight={180} />
      ) : error ? (
        <EmptyState
          title={error}
          action={
            <Button variant="primary" onClick={load}>
              {T.policyRetry}
            </Button>
          }
        />
      ) : (
        <div className="sx-policy-card">
          <PolicyContent content={getLegalPolicyContent(policy)} />
        </div>
      )}

      <nav className="sx-play-legal__links" aria-label="Related legal pages">
        <Link to="/app/privacy-policy">Privacy Policy</Link>
        <Link to="/app/terms-conditions">Terms &amp; Conditions</Link>
        <Link to="/app/delete-account">Delete Account</Link>
        <Link to="/app/data-safety">Data Safety</Link>
      </nav>
    </section>
  );
}
