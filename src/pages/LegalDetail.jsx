import { useCallback, useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import PolicyContent from "../components/PolicyContent";
import PageHeader from "../components/PageHeader";
import { showSuccessToast } from "../config/key";
import {
  acceptPolicies,
  getPoliciesList,
  getPoliciesForViewer,
} from "../services/policyService";
import { isPolicyAccepted } from "../utils/policyUtils";
import { readAuthenticated } from "../services/guestAuth";
import {
  Button,
  EmptyState,
  SectionHold,
} from "../components/ui";
import { STATIC_COPY as T } from "../content/static";
import {
  POLICY_HUB_PATH,
  canonicalPolicySlug,
  canonicalPolicyType,
  findPolicyEntry,
  policyTypeForSlug,
} from "../content/policyRoutes";
import "../design/pages/static.css";
import "../design/pages/policy-detail.css";

export default function PolicyDetail() {
  const navigate = useNavigate();
  const location = useLocation();
  const { policySlug } = useParams();
  const params = location.state || {};
  const slugType = policyTypeForSlug(policySlug);
  const policyType = slugType || canonicalPolicyType(params.policyType);
  const canonicalSlug = policySlug ? canonicalPolicySlug(policySlug) : "";
  // App publicView: logged-out visitors read the public legal set and never see Accept.
  const publicView = params.publicView === true || !readAuthenticated();
  const requireAccept =
    !publicView && (params.requireAccept === true || params.agreed === false);

  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState(null);
  const [policy, setPolicy] = useState(null);
  const [policyEntry, setPolicyEntry] = useState(null);

  const headerTitle =
    params.title ||
    policy?.title ||
    policy?.name ||
    (policyType === "terms_and_conditions"
      ? "Terms of Use"
      : policyType === "privacy_policy"
        ? "Privacy Policy"
        : "Legal Policy");

  const load = useCallback(async () => {
    if (!policyType) {
      setLoading(false);
      setError("This policy is not available.");
      setPolicy(null);
      setPolicyEntry(null);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const res = await getPoliciesForViewer(policyType);
      if (res?.success === false) {
        setError("This policy is not available.");
        setPolicy(null);
        setPolicyEntry(null);
        return;
      }
      const list = getPoliciesList(res);
      const entry = findPolicyEntry(list, policyType);
      const doc = entry?.policy ?? entry ?? null;
      if (!doc) {
        setError("This policy is not available.");
        setPolicy(null);
        setPolicyEntry(null);
        return;
      }
      setPolicy(doc);
      setPolicyEntry(entry);
    } catch (e) {
      setError(e?.message || "Failed to load policy. Please try again.");
      setPolicy(null);
    } finally {
      setLoading(false);
    }
  }, [policyType]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const title = policy?.title || policy?.name;
    if (!title) return undefined;
    const previous = document.title;
    document.title = `${title} | Ayurmuni`;
    return () => {
      document.title = previous;
    };
  }, [policy]);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }
    if (requireAccept) {
      navigate("/access-mode");
      return;
    }
    navigate(POLICY_HUB_PATH);
  };

  const handleAccept = async () => {
    if (accepting) return;
    setAccepting(true);
    try {
      const type = policy?.policy_type || policyType;
      if (type) {
        await acceptPolicies({ policy_type: type });
      } else {
        await acceptPolicies({ type: "all" });
      }
      showSuccessToast("Policy accepted", "success");
      if (requireAccept) {
        navigate("/onboarding");
      }
    } catch (e) {
      showSuccessToast(
        e?.message || "Unable to accept policy right now",
        "error",
      );
    } finally {
      setAccepting(false);
    }
  };

  if (policySlug && canonicalSlug && policySlug !== canonicalSlug) {
    return (
      <Navigate
        to={`/policies/${canonicalSlug}`}
        replace
        state={location.state}
      />
    );
  }

  return (
    <section
      className={`sx-page sx-policy-detail${requireAccept ? " has-sticky" : ""}`}
    >
      <PageHeader
        eyebrow="Policy document"
        title={loading ? headerTitle : policy?.title || headerTitle}
        subtitle={policy?.subtitle || undefined}
        onBack={handleBack}
      >
        {isPolicyAccepted(policyEntry) ? (
          <em className="sx-policy-detail__version">{T.policyUpdated(policy?.version)}</em>
        ) : null}
      </PageHeader>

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
        <>
          <div className="sx-policy-card">
            <PolicyContent content={policy?.content} />
          </div>
          {requireAccept ? (
            <div className="sx-sticky-footer">
              <div className="sx-sticky-footer__inner">
                <Button
                  variant="primary"
                  block
                  loading={accepting}
                  disabled={accepting}
                  onClick={handleAccept}
                >
                  {accepting ? T.policyWait : T.policyAccept}
                </Button>
                <Button
                  variant="ghost"
                  block
                  disabled={accepting}
                  onClick={() => showSuccessToast('You need to accept to continue', 'error')}
                >
                  Disagree
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
