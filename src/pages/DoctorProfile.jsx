import { contentHref } from '../site/contentLinks';
import { ViewAllPin } from '../components/ui/ViewAllCard';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import useContentParams from '../hooks/useContentRoute';
import {
  BadgeCheck,
  CalendarClock,
  ExternalLink,
  HeartPulse,
  Languages,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Star,
  Stethoscope,
  UserRound,
  Video,
} from 'lucide-react';
import AppShell from '../components/AppShell';
import { setBreadcrumbLabel } from '../site/breadcrumbLabel.js';
import DietitianBadge from '../components/DietitianBadge';
import { trackMetaFindLocation, trackMetaViewContent } from '../services/metaPixel';
import {
  ActionStack,
  DetailCard,
  DetailEmpty,
  DetailHero,
  DetailLayout,
  DetailPage,
  DetailSkeleton,
  DetailTop,
  InfoGrid,
  MetaChip,
  StatusPill,
  SummaryRows,
} from '../components/detail/Detail';
import ShareButton from '../components/ShareButton';
import { formatConsultationAmount } from '../home/catalog';
import { getDoctorById } from '../services/consultService';
import { getReviews } from '../services/productService';
import { requireAuth } from '../services/guestAuth';
import { invalidateApiCache } from '../services/apiClient';
import { showSuccessToast } from '../config/key';
import { formatDoctorDisplayName } from '../consult/appointmentUtils';
import { nameInitial } from '../utils/initials';
import {
  doctorCollege,
  doctorConsultFee,
  doctorExperience,
  doctorImage,
  doctorKnownUnavailable,
  doctorLocation,
  doctorQualification,
  doctorRating,
  doctorRegistrationCouncil,
  doctorRegistrationNumber,
  doctorSpeciality,
  formatEarliestDate,
  getDoctorId,
  parseDoctor,
  resolveDoctorHealthDiseases,
  resolveDoctorPracticeAreas,
  resolveDoctorSpecializations,
  resolveConsultationModes,
  resolveLanguages,
  resolveSocialAccounts,
} from '../consult/doctors';
import { toggleDoctorFavourite, useDoctorFavFlag } from '../consult/doctorFavSync';
import {
  collectReviewImageUrls,
  extractReviewsList,
  formatReviewDate,
  isReviewVideoUrl,
  normalizeReviewsForDisplay,
} from '../utils/reviewUtils';
import {
  Button,
  EmptyState,
  ErrorState,
  FavButton,
  RatingSummary,
  ReviewCard,
} from '../components/ui';
import { DOCTOR_PROFILE_COPY as T } from '../content/doctorProfile';
import DoctorNotifyButton from '../components/DoctorNotifyButton';
import '../design/pages/doctor-profile.css';

const ChipRow = ({ items, tone }) => {
  if (!items?.length) return null;
  return (
    <ul className="dp-chip-row">
      {items.map((item) => (
        <li key={item} className={`dp-chip${tone ? ` dp-chip--${tone}` : ''}`}>
          {item}
        </li>
      ))}
    </ul>
  );
};

const openSocial = (url) => {
  const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  window.open(href, '_blank', 'noopener,noreferrer');
};

function doctorDisplaySafe(doctor) {
  return (
    doctor?.doctor_name ||
    doctor?.full_name ||
    doctor?.name ||
    [doctor?.first_name, doctor?.last_name].filter(Boolean).join(' ') ||
    'Doctor'
  );
}

export default function DoctorProfile() {
  const { doctorId } = useContentParams();
  const navigate = useNavigate();
  const location = useLocation();
  const seeded = location.state?.doctor || location.state?.doctorDetails || null;
  const [doctor, setDoctor] = useState(seeded);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(!seeded);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [showFullAbout, setShowFullAbout] = useState(false);
  const [showAllConditions, setShowAllConditions] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  const load = useCallback(
    async (isRefresh = false) => {
      if (!doctorId) return;
      if (isRefresh) {
        setRefreshing(true);
        invalidateApiCache(['customers/doctors/', 'review/']);
      } else if (!seeded) setLoading(true);
      try {
        const [docRes, reviewRes] = await Promise.all([
          getDoctorById(doctorId),
          getReviews({ entity_type: 'doctor', doctor_id: doctorId }),
        ]);
        const profile = parseDoctor(docRes);
        if (!profile && docRes?.success === false) {
          setFailed(true);
          showSuccessToast(docRes?.message || 'Doctor not found', 'error');
        } else {
          setFailed(false);
        }
        if (profile) {
          setDoctor((prev) => ({ ...(prev || {}), ...profile }));
        }
        setReviews(normalizeReviewsForDisplay(extractReviewsList(reviewRes)));
      } catch {
        setFailed(true);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [doctorId, seeded],
  );

  useEffect(() => {
    load(false);
  }, [load]);

  const id = getDoctorId(doctor) || doctorId;
  const image = doctorImage(doctor);
  useEffect(() => {
    setPhotoFailed(false);
  }, [image]);

  const fee = doctorConsultFee(doctor);

  useEffect(() => {
    if (!doctor || !id) return;
    trackMetaViewContent({
      contentIds: [String(id)],
      contentType: 'product',
      contentName: doctor?.name || doctor?.full_name,
      value: Number(fee) || undefined,
      currency: 'INR',
    });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps -- once per doctor profile
  const feeLabel = fee ? formatConsultationAmount(fee) : '';
  const about = String(doctor?.bio || doctor?.about || doctor?.description || '')
    .replace(/\r\n/g, '\n')
    .trim();
  const shouldTruncate = about.length > 560;
  const aboutText = shouldTruncate && !showFullAbout ? `${about.slice(0, 550)}` : about;
  const languages = useMemo(() => resolveLanguages(doctor), [doctor]);
  const specializations = useMemo(() => resolveDoctorSpecializations(doctor), [doctor]);
  const healthDiseases = useMemo(() => resolveDoctorHealthDiseases(doctor), [doctor]);
  const consultationModes = useMemo(() => resolveConsultationModes(doctor), [doctor]);
  const socialAccounts = useMemo(() => resolveSocialAccounts(doctor), [doctor]);
  const conditionKeys = new Set(healthDiseases.map((item) => item.toLowerCase()));
  const extraSpecializations = specializations.filter((item) => !conditionKeys.has(item.toLowerCase()));
  const visibleConditions = showAllConditions ? healthDiseases : healthDiseases.slice(0, 18);
  const hiddenConditions = Math.max(0, healthDiseases.length - 18);
  const qualification = doctorQualification(doctor);
  const registrationNumber = doctorRegistrationNumber(doctor);
  const registrationCouncil = doctorRegistrationCouncil(doctor);
  const college = doctorCollege(doctor);
  const practiceAreas = useMemo(() => resolveDoctorPracticeAreas(doctor), [doctor]);
  const locationLabel = doctorLocation(doctor);

  useEffect(() => {
    if (!id || !locationLabel) return;
    trackMetaFindLocation({
      contentIds: [String(id)],
      contentName: doctor?.name || doctor?.full_name,
      locationName: locationLabel,
    });
  }, [id, locationLabel]); // eslint-disable-line react-hooks/exhaustive-deps -- once per doctor location
  const experienceLabel = doctorExperience(doctor);
  const ratingValue = doctorRating(doctor);
  const reviewCount = Number(doctor?.total_reviews || reviews.length || 0);
  const reviewGallery = useMemo(() => collectReviewImageUrls(reviews), [reviews]);
  const isVerified = Boolean(doctor?.is_verified);
  const hasAvailability = Boolean(doctor?.has_availability);
  // Only a payload that carries availability and says there is no bookable slot
  // (today or later) blocks booking; unknown availability keeps Book Appointment.
  const unavailable = doctorKnownUnavailable(doctor);
  const slotsCount = Number(doctor?.available_slots_count || 0);
  const earliestDate = formatEarliestDate(doctor?.earliest_available_date);
  const showAvailability = hasAvailability || slotsCount > 0 || Boolean(earliestDate);
  const displayName = formatDoctorDisplayName(doctorDisplaySafe(doctor));
  const speciality = doctorSpeciality(doctor) || 'Ayurveda';
  const fav = useDoctorFavFlag(doctor || { doctor_id: id });

  useEffect(() => {
    if (!displayName || displayName === 'Doctor') return undefined;
    setBreadcrumbLabel(displayName);
    return () => setBreadcrumbLabel('');
  }, [displayName]);

  useEffect(() => {
    if (!displayName || displayName === 'Doctor') return undefined;
    const previous = document.title;
    document.title = `${displayName}${qualification ? `, ${qualification}` : ''} | Ayurmuni`;
    return () => {
      document.title = previous;
    };
  }, [displayName, qualification]);

  useEffect(() => {
    if (!doctor || !id || !displayName || displayName === 'Doctor') return undefined;
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-doctor-profile', id);
    const schema = {
      '@context': 'https://schema.org',
      '@type': 'Physician',
      name: displayName,
      url: window.location.href,
      image: image || undefined,
      medicalSpecialty: practiceAreas.length ? practiceAreas : speciality,
      knowsLanguage: languages.length ? languages : undefined,
      description: about || undefined,
    };
    if (registrationNumber) {
      schema.identifier = {
        '@type': 'PropertyValue',
        name: registrationCouncil
          ? `${T.registrationNumber}, ${registrationCouncil}`
          : T.registrationNumber,
        value: registrationNumber,
      };
    }
    if (college) {
      schema.alumniOf = { '@type': 'CollegeOrUniversity', name: college };
    }
    script.textContent = JSON.stringify(schema);
    document.head.appendChild(script);
    return () => {
      script.remove();
    };
  }, [
    about,
    college,
    displayName,
    doctor,
    id,
    image,
    languages,
    practiceAreas,
    registrationCouncil,
    registrationNumber,
    speciality,
  ]);

  const toggleFav = async () => {
    if (!(await requireAuth('Please login to save favourite doctors'))) return;
    if (!id) {
      showSuccessToast('Doctor unavailable', 'error');
      return;
    }
    const result = await toggleDoctorFavourite(doctor || id);
    if (!result.ok) {
      showSuccessToast(result.message || 'Failed to update favourite', 'error');
      return;
    }
    showSuccessToast(
      result.message || (result.saved ? 'Added to favourites' : 'Removed from favourites'),
      'success',
    );
  };

  // Opens the slot picker, which guests may browse. Login is asked on Continue to pay.
  const book = async () => {
    if (!id || unavailable) return;
    navigate(contentHref('doctor', id, '/slots'), { state: { doctor } });
  };

  const openSlip = async () => {
    if (!(await requireAuth('Please login to view the doctor slip'))) return;
    navigate(contentHref('doctor', id, '/slip'));
  };

  const headerActions = (
    <>
      <FavButton on={fav} label={fav ? T.saved : T.save} onClick={toggleFav} />
      <ShareButton
        title={`Dr. ${displayName} - Ayurmuni`}
        text={`Consult with Dr. ${displayName}, ${speciality} on Ayurmuni`}
        url={window.location.href}
        showModal={true}
      />
      <Button
        variant="ghost"
        size="sm"
        loading={refreshing}
        disabled={loading}
        onClick={() => load(true)}
        leadingIcon={<RefreshCw size={16} aria-hidden />}
      >
        {refreshing ? T.refreshing : T.refresh}
      </Button>
    </>
  );

  if (loading) {
    return (
      <AppShell tab="consult">
        <DetailPage>
          <DetailTop backTo="/consult/doctors" backLabel="Doctors" actions={headerActions} />
          <DetailSkeleton media={false} label={T.loading} />
        </DetailPage>
      </AppShell>
    );
  }

  if (!doctor) {
    return (
      <AppShell tab="consult">
        <DetailPage>
          <DetailTop backTo="/consult/doctors" backLabel="Doctors" />
          {failed ? (
            <ErrorState title={T.notFoundTitle} description={T.notFoundText} onRetry={() => load(false)} />
          ) : (
            <DetailEmpty
              icon={Stethoscope}
              title={T.notFoundTitle}
              text={T.notFoundText}
              action={<Button onClick={() => navigate('/consult/doctors')}>{T.browseAll}</Button>}
            />
          )}
        </DetailPage>
      </AppShell>
    );
  }

  const availabilityLine = [
    slotsCount > 0 ? T.slotsOpen(slotsCount) : null,
    earliestDate ? T.nextSlot(earliestDate) : null,
  ]
    .filter(Boolean)
    .join(' · ') || T.checkSlots;
  const heroLede = qualification
    || (healthDiseases.length ? '' : extraSpecializations.join(', ') || speciality);

  return (
    <AppShell tab="consult">
      <DetailPage className="dp-page--dx">
        <DetailTop backTo="/consult/doctors" backLabel="Doctors" actions={headerActions} />

        <DetailHero
          variant="band"
          className="dp-hero--dx"
          titleId="dp-name"
          avatar={
            image && !photoFailed ? (
              <img src={image} alt={displayName} onError={() => setPhotoFailed(true)} />
            ) : (
              nameInitial(displayName, 'D')
            )
          }
          eyebrow="Ayurveda doctor"
          title={displayName}
          lede={heroLede}
          chips={
            <>
              <DietitianBadge doctor={doctor} size="md" />
              {ratingValue ? (
                <MetaChip icon={Star} tone="gold">
                  {ratingValue} · {reviewCount} {T.reviews.toLowerCase()}
                </MetaChip>
              ) : null}
              {locationLabel ? <MetaChip icon={MapPin}>{locationLabel}</MetaChip> : null}
              {consultationModes.length > 0 ? <MetaChip icon={Video}>{T.videoConsult}</MetaChip> : null}
            </>
          }
          aside={
            <>
              {isVerified ? (
                <StatusPill tone="success">
                  <BadgeCheck size={12} aria-hidden /> {T.verified}
                </StatusPill>
              ) : null}
              <div className="dx-figure">
                <small>{T.consultation}</small>
                <strong>{feeLabel || T.feeFallback}</strong>
              </div>
            </>
          }
        >
          <div className="dx-actions dx-actions--row">
            {unavailable ? (
              <DoctorNotifyButton
                doctor={doctor || { doctor_id: id }}
                className="am-btn am-btn--accent am-btn--sm"
                iconSize={16}
              />
            ) : (
              <Button
                variant="accent"
                size="sm"
                onClick={book}
                disabled={!id}
                leadingIcon={<CalendarClock size={16} aria-hidden />}
              >
                {T.book}
              </Button>
            )}
            {/* <Button variant="secondary" size="sm" onClick={openSlip} disabled={!id}>
              {T.doctorSlip}
            </Button> */}
          </div>
        </DetailHero>

        <DetailLayout
          aside={
            <>
              <DetailCard id="dp-consult" title={T.consultation} icon={CalendarClock} tone="accent">
                {showAvailability ? (
                  <div className={`dp-avail${hasAvailability ? ' is-open' : ''}`}>
                    <span className="dp-avail__icon" aria-hidden>
                      <CalendarClock size={18} />
                    </span>
                    <div>
                      <strong>{hasAvailability ? T.available : T.limited}</strong>
                      <p>{availabilityLine}</p>
                    </div>
                  </div>
                ) : null}
                <SummaryRows
                  rows={[
                    { label: T.qualification, value: qualification },
                    { label: T.registrationNumber, value: registrationNumber },
                    { label: T.registrationCouncil, value: registrationCouncil },
                    { label: T.college, value: college },
                    { label: T.consultVia, value: consultationModes.length > 0 ? T.videoConsult : '' },
                    { label: T.yearsExp, value: experienceLabel },
                  ]}
                />
                <ActionStack>
                  {unavailable ? (
                    <DoctorNotifyButton
                      doctor={doctor || { doctor_id: id }}
                      className="am-btn am-btn--primary am-btn--md"
                      iconSize={16}
                    />
                  ) : (
                    <Button onClick={book} disabled={!id} leadingIcon={<CalendarClock size={16} aria-hidden />}>
                      {T.book}
                    </Button>
                  )}
                  {/* <Button variant="secondary" onClick={openSlip} disabled={!id}>
                    {T.doctorSlip}
                  </Button> */}
                </ActionStack>
              </DetailCard>

              {languages.length > 0 ? (
                <DetailCard id="dp-langs" title={T.languages} icon={Languages}>
                  <ChipRow items={languages} tone="accent" />
                </DetailCard>
              ) : null}

              {/* <p className="dx-note">
                <ShieldCheck size={14} aria-hidden />
                Verified BAMS / MD practitioners. Consultations are private and secure.
              </p> */}
            </>
          }
        >
          <DetailCard id="dp-credentials" title={T.credentials} icon={ShieldCheck}>
            <InfoGrid
              items={[
                { label: T.qualification, value: qualification },
                { label: T.registrationNumber, value: registrationNumber },
                { label: T.registrationCouncil, value: registrationCouncil },
                { label: T.college, value: college },
                { label: T.yearsExp, value: experienceLabel },
              ]}
            />
            {!registrationNumber && !registrationCouncil ? (
              <p className="dx-prose">{T.registrationMissing}</p>
            ) : null}
          </DetailCard>

          {about ? (
            <DetailCard id="dp-about" title={T.about} icon={UserRound}>
              <p className="dx-prose">
                {aboutText}
                {shouldTruncate && !showFullAbout ? '… ' : ' '}
                {shouldTruncate ? (
                  <button
                    type="button"
                    className="dp-about__toggle"
                    onClick={() => setShowFullAbout((open) => !open)}
                    aria-expanded={showFullAbout}
                  >
                    {showFullAbout ? T.showLess : T.showMore}
                  </button>
                ) : null}
              </p>
            </DetailCard>
          ) : null}

          {healthDiseases.length > 0 ? (
            <DetailCard
              id="dp-treats"
              className="dp-treats"
              title={T.treats}
              icon={HeartPulse}
              meta={String(healthDiseases.length)}
            >
              <ChipRow items={visibleConditions} tone="treat" />
              {hiddenConditions > 0 ? (
                <button
                  type="button"
                  className="dp-treats__more"
                  onClick={() => setShowAllConditions((open) => !open)}
                  aria-expanded={showAllConditions}
                >
                  {showAllConditions ? T.showLess : T.moreConditions(hiddenConditions)}
                </button>
              ) : null}
            </DetailCard>
          ) : null}

          {practiceAreas.length > 0 ? (
            <DetailCard id="dp-specs" title={T.practiceAreas} icon={Stethoscope}>
              <ChipRow items={practiceAreas} tone="primary" />
            </DetailCard>
          ) : extraSpecializations.length > 0 ? (
            <DetailCard id="dp-specs" title={T.specializations} icon={Stethoscope}>
              <ChipRow items={extraSpecializations} tone="primary" />
            </DetailCard>
          ) : null}

          {socialAccounts.length > 0 ? (
            <DetailCard id="dp-social" title={T.social} icon={ExternalLink}>
              <div className="dp-social">
                {socialAccounts.map((item) => (
                  <Button
                    key={item.label}
                    variant="secondary"
                    size="sm"
                    onClick={() => openSocial(item.url)}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            </DetailCard>
          ) : null}

          <DetailCard
            id="dp-reviews"
            title={T.ratingsTitle}
            icon={Star}
          >
            {ratingValue ? (
              <RatingSummary
                average={ratingValue}
                count={reviewCount}
                reviews={reviews}
                extra={
                  reviewGallery.length > 0 ? (
                    <button
                      type="button"
                      className="am-rating-summary__media"
                      onClick={() =>
                        navigate('/reviews/gallery', {
                          state: { images: reviewGallery, selectedIndex: 0 },
                        })
                      }
                    >
                      {reviewGallery.slice(0, 12).map((url) => (
                        <img key={url} src={url} alt="" />
                      ))}
                      <span>{reviewGallery.length}</span>
                    </button>
                  ) : null
                }
              />
            ) : null}
            {reviews.length > 0 ? (
              <ViewAllPin
                grid
                text={T.viewAllReviews}
                label="reviews"
                onClick={() =>
                  navigate('/reviews', {
                    state: {
                      entityType: 'doctor',
                      doctorId: id,
                      reviews,
                    },
                  })
                }
              >
                <div className="dp-reviews">
                  {reviews.slice(0, 4).map((item, index) => {
                    const media = (item.image_urls || []).map((url) => ({
                      url,
                      type: isReviewVideoUrl(url) ? 'video' : 'image',
                    }));
                    return (
                      <ReviewCard
                        key={item.id || index}
                        name={item.patient_name || 'Patient'}
                        rating={item.rating}
                        date={formatReviewDate(item.created_at || item.updated_at || item.date)}
                        text={item.comment || item.review || item.message || ''}
                        media={media}
                        maxMedia={2}
                        onMediaClick={(mediaIndex) =>
                          navigate('/reviews/gallery', {
                            state: { images: item.image_urls, selectedIndex: mediaIndex },
                          })
                        }
                      />
                    );
                  })}
                </div>
              </ViewAllPin>
            ) : (
              <EmptyState compact title={T.noReviews} description={T.noReviewsText} />
            )}
          </DetailCard>

        </DetailLayout>
      </DetailPage>

      <div className="dp-sticky" role="region" aria-label={T.book}>
        <div className="dp-sticky__fee">
          <strong>{feeLabel || T.feeFallback}</strong>
          <small>
            {hasAvailability && slotsCount > 0 ? T.slotsOpen(slotsCount) : T.feeFallback}
          </small>
        </div>
        {unavailable ? (
          <DoctorNotifyButton
            doctor={doctor || { doctor_id: id }}
            className="am-btn am-btn--accent am-btn--md"
            iconSize={18}
          />
        ) : (
          <Button
            variant="accent"
            onClick={book}
            disabled={!id}
            leadingIcon={<CalendarClock size={18} aria-hidden />}
          >
            {T.book}
          </Button>
        )}
      </div>
    </AppShell>
  );
}
