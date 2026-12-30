import { contentHref } from "../site/contentLinks";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Award, Check, HeartPulse, ShieldCheck, Sparkles, Stethoscope } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import AppShell from "../components/AppShell";
import InnerSectionBanners from "../components/InnerSectionBanners";
import DummyOfferCard from "../components/DummyOfferCard";
import PackagePaymentModal from "../components/PackagePaymentModal";
import { EmptyState, ErrorState, Rail, RailItem, SkeletonGrid } from "../components/ui";
import useLoggedIn from "../hooks/useLoggedIn";
import usePackagePurchase from "../hooks/usePackagePurchase";
import { railThemeTones } from "../packages/planTheme";
import { requireAuth } from "../services/guestAuth";
import { loadPackageKinds, loadPackagesWithStatus } from "../services/packageService";
import "../design/pages/packages-premium.css";

const TRUST = ["Experienced practitioners", "Personalised guidance", "Care led by experts"];

const iconFor = (name) => {
  const label = String(name || "").toLowerCase();
  if (label.includes("consult") || label.includes("doctor")) return Stethoscope;
  if (label.includes("personal") || label.includes("diet") || label.includes("wellness")) return HeartPulse;
  return Sparkles;
};

export default function Packages() {
  const navigate = useNavigate();
  const [plans, setPlans] = useState([]);
  const [kinds, setKinds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // The package catalog is public; only buying / booking needs an account.
  const loggedIn = useLoggedIn();

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const [nextPlans, nextKinds] = await Promise.all([loadPackagesWithStatus(), loadPackageKinds()]);
      setPlans(nextPlans);
      setKinds(nextKinds);
    } catch (err) {
      if (silent) return;
      setPlans([]);
      setError(err?.message || "Could not load consultation packages.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const groups = useMemo(() => {
    const byName = new Map();
    plans.forEach((plan) => {
      const key = plan.group || "Packages";
      if (!byName.has(key)) byName.set(key, []);
      byName.get(key).push(plan);
    });
    const ordered = kinds
      .slice()
      .sort((a, b) => a.sequence - b.sequence)
      .map((kind) => ({
        id: kind.id || kind.code || kind.name,
        name: kind.name,
        description: kind.description,
        plans: byName.get(kind.name) || [],
      }))
      .filter((group) => group.plans.length);
    const named = new Set(ordered.map((group) => group.name));
    byName.forEach((items, name) => {
      if (!named.has(name)) {
        ordered.push({ id: name, name, description: "", plans: items });
      }
    });
    return ordered;
  }, [kinds, plans]);

  // verify-payment succeeded: reload the catalog. The card stays buyable.
  const onPurchased = useCallback(async () => {
    await load({ silent: true });
  }, [load]);
  const { sheet: paymentSheet } = usePackagePurchase({ onPurchased });

  const talkToTeam = () => {
    requireAuth("Sign in to talk to our care team.").then((ok) => {
      if (ok) navigate("/consult");
    });
  };

  return (
    <AppShell tab="home">
      <section className="pp-page">
        <div className="pp-atmosphere" aria-hidden />
        <header className="pp-head">
          <button type="button" className="pp-head__back" onClick={() => navigate("/home")} aria-label="Back to home">
            <ArrowLeft size={18} aria-hidden />
          </button>
          <div className="pp-head__copy">
            <p className="pp-head__eyebrow">AyurMuni care</p>
            <h1 className="pp-head__title">Consultation Packages</h1>
            <p className="pp-head__desc">Personalised Ayurvedic care, thoughtfully planned around you.</p>
          </div>
          {loggedIn ? (
            <Link to="/profile/plans" className="pp-head__plans">
              <Award size={14} aria-hidden /> My Plans
            </Link>
          ) : null}
        </header>

        <ul className="pp-trust" aria-label="Why AyurMuni">
          {TRUST.map((t, i) => (
            <li key={t}>
              {i === 2 ? <ShieldCheck size={14} aria-hidden /> : <Check size={14} aria-hidden />}
              {t}
            </li>
          ))}
        </ul>

        <InnerSectionBanners screen="packages" serviceKey="packages" />

        {loading ? <SkeletonGrid count={4} variant="product" label="Loading packages" /> : null}

        {!loading && error ? (
          <ErrorState title="Could not load packages" description={error} onRetry={() => load()} />
        ) : null}

        {!loading && !error && !plans.length ? (
          <EmptyState title="No packages right now" description="New consultation plans will show up here when they are published." />
        ) : null}

        {!loading && !error
          ? groups.map((group) => {
              const Icon = iconFor(group.name);
              const tones = railThemeTones(group.plans);
              return (
                <section className="pp-group pp-group--rail" key={group.id} aria-labelledby={`pp-${group.id}`}>
                  <header className="pp-group__head">
                    <span className="pp-group__icon"><Icon size={16} aria-hidden /></span>
                    <div className="pp-group__titles">
                      <div className="pp-group__title-row">
                        <h2 id={`pp-${group.id}`}>{group.name}</h2>
                        <span className="pp-group__count">{group.plans.length} {group.plans.length === 1 ? "plan" : "plans"}</span>
                      </div>
                      <p>{group.description || "Plans in this category."}</p>
                    </div>
                  </header>
                  {/* Same compact rail cards as homepage Care Plan Packages. */}
                  <div className="pp-plan-band">
                    <Rail label={group.name} className="pp-package-rail" auto={group.plans.length > 1} interval={3200} controls={group.plans.length > 1}>
                      {group.plans.map((item, index) => (
                        <RailItem key={item.id}>
                          <DummyOfferCard
                            item={item}
                            kind="package"
                            tone={tones[index]}
                            onClick={() => navigate(contentHref("package", item.id))}
                          />
                        </RailItem>
                      ))}
                    </Rail>
                  </div>
                </section>
              );
            })
          : null}

        <PackagePaymentModal {...paymentSheet} />

        <button type="button" className="pp-help" onClick={talkToTeam}>
          <span className="pp-group__icon"><HeartPulse size={16} aria-hidden /></span>
          <span className="pp-help__copy">
            <strong>Not sure where to start?</strong>
            <span>Our care team can help you find the right plan.</span>
          </span>
          <span className="pp-help__action">Talk to our team</span>
        </button>
      </section>
    </AppShell>
  );
}
