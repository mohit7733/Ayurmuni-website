import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, RefreshCw, SearchX } from 'lucide-react';
import AppShell from '../components/AppShell';
import SuggestedDoctorCard from '../components/SuggestedDoctorCard';
import { Button, EmptyState, ErrorState, SearchField, SkeletonGrid } from '../components/ui';
import useGeneralConsultation from '../hooks/useGeneralConsultation';
import { getDoctorId } from '../consult/doctors';
import { CONSULT_COPY as T } from '../content/consult';
import { HOME_COPY as H } from '../content/home';
import { SECTION_TITLES } from '../content/sectionTitles';
import '../design/pages/consult.css';
import '../design/pages/doctors-list.css';
import '../design/pages/general-consultation.css';

const GRID = 'am-doctor-grid am-doctor-grid--premium am-doctor-grid--portrait gc-grid';

export default function GeneralConsultation() {
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const title = SECTION_TITLES.generalConsultation;

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 400);
    return () => clearTimeout(timer);
  }, [search]);

  const { doctors, loading, refreshing, failed, refresh, retry } = useGeneralConsultation({
    pageSize: 50,
    search: debounced,
  });

  const goBack = () => {
    if (location.key !== 'default' && window.history.state?.idx > 0) navigate(-1);
    else navigate('/consult');
  };

  return (
    <AppShell tab="consult">
      <div className="cs-page cs-doctors-page dl-page gc-page">
        <header className="dl-head">
          <button type="button" className="dl-head__back" onClick={goBack} aria-label="Back">
            <ArrowLeft size={18} aria-hidden />
          </button>
          <div className="dl-head__copy">
            <h1 className="dl-head__title">{title}</h1>
          </div>
          <button
            type="button"
            className="dl-head__refresh"
            onClick={refresh}
            disabled={loading || refreshing}
            aria-label={refreshing ? T.refreshing : T.refresh}
            title={T.refresh}
          >
            <RefreshCw size={16} aria-hidden className={refreshing ? 'is-spinning' : undefined} />
          </button>
        </header>

        <div className="gc-search">
          <SearchField
            value={search}
            onChange={setSearch}
            onSubmit={(value) => setDebounced(String(value || '').trim())}
            placeholder="Search doctors..."
            label="Search doctors..."
          />
        </div>

        {loading ? (
          <SkeletonGrid variant="doctor" count={6} label={T.loadingDoctors} className={GRID} />
        ) : failed ? (
          <ErrorState title={T.errorTitle} description={T.errorText} onRetry={retry} />
        ) : doctors.length === 0 ? (
          <EmptyState
            icon={<SearchX size={28} />}
            title="No general consultation doctors found"
            description="Try a different search."
            action={
              debounced ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('');
                    setDebounced('');
                  }}
                >
                  {T.clearSearch}
                </Button>
              ) : null
            }
          />
        ) : (
          <ul className={GRID} aria-label={title} aria-busy={refreshing || undefined}>
            {doctors.map((item, index) => (
              <li key={getDoctorId(item) || index}>
                <SuggestedDoctorCard item={item} fallbackSpeciality={H.ayurvedicDoctor} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </AppShell>
  );
}
