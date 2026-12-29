import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import SuggestedDoctorCard from '../SuggestedDoctorCard';
import { SectionHead } from '../ServiceHome';
import ViewAllCard, { ViewAllPin } from '../ui/ViewAllCard';
import { ErrorState, SkeletonGrid } from '../ui';
import useGeneralConsultation from '../../hooks/useGeneralConsultation';
import { GENERAL_CONSULTATION_PATH } from '../../consult/generalConsultation';
import { getDoctorId } from '../../consult/doctors';
import { CONSULT_COPY as T } from '../../content/consult';
import { HOME_COPY as H } from '../../content/home';
import { SECTION_TITLES } from '../../content/sectionTitles';
import '../../design/pages/general-consultation.css';

const GRID = 'am-doctor-grid am-doctor-grid--premium am-doctor-grid--portrait gc-grid';

export default function GeneralConsultationSection({ search = '' }) {
  const navigate = useNavigate();
  const { doctors, loading, failed, retry } = useGeneralConsultation({ pageSize: 6 });
  const title = SECTION_TITLES.generalConsultation;

  const visible = useMemo(() => {
    const q = String(search || '').trim().toLowerCase();
    const filtered = q
      ? doctors.filter((doctor) =>
          [doctor.full_name, doctor.qualification, doctor.specialization_name].some((value) =>
            String(value || '').toLowerCase().includes(q),
          ),
        )
      : doctors;
    return filtered.slice(0, 4);
  }, [doctors, search]);

  return (
    <section className="hm-section hm-panel" aria-labelledby="cs-general-consultation-title">
      <SectionHead id="cs-general-consultation-title" title={title} />
      {loading ? (
        <SkeletonGrid variant="doctor" count={4} label={T.loadingDoctors} className={GRID} />
      ) : failed ? (
        <ErrorState title={T.errorTitle} description={T.errorText} onRetry={retry} compact />
      ) : visible.length > 0 ? (
        <ViewAllPin grid label={title} onClick={() => navigate(GENERAL_CONSULTATION_PATH)}>
          <ul className={`${GRID} gc-grid--preview`} aria-label={title}>
            {visible.map((item, index) => (
              <li key={getDoctorId(item) || index}>
                <SuggestedDoctorCard item={item} fallbackSpeciality={H.ayurvedicDoctor} />
              </li>
            ))}
          </ul>
        </ViewAllPin>
      ) : (
        <ViewAllCard compact label={title} onClick={() => navigate(GENERAL_CONSULTATION_PATH)} />
      )}
    </section>
  );
}
