import { contentHref } from '../site/contentLinks';
import { useContentSlugsReady } from '../hooks/useContentRoute';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, Star } from 'lucide-react';
import {
  formatAppointmentDateFull,
  formatAppointmentTimeLabel,
  formatDoctorDisplayName,
} from '../consult/appointmentUtils';
import {
  doctorConsultFee,
  doctorDisplayName,
  doctorExperience,
  doctorImage,
  doctorQualification,
  doctorRating,
  doctorSpeciality,
  formatRupee,
  getDoctorId,
} from '../consult/doctors';
import DietitianBadge from './DietitianBadge';
import { nameInitial } from '../utils/initials';
import Rail, { RailItem } from './ui/Rail';

/** Scrolls long doctor names horizontally when they don't fit. */
function MarqueeName({ children }) {
  const wrapRef = useRef(null);
  const textRef = useRef(null);
  const [shift, setShift] = useState(0);

  useEffect(() => {
    const wrap = wrapRef.current;
    const text = textRef.current;
    if (!wrap || !text) return undefined;

    const measure = () => {
      const delta = Math.ceil(text.scrollWidth - wrap.clientWidth);
      setShift(delta > 2 ? delta : 0);
    };

    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(wrap);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [children]);

  return (
    <span
      ref={wrapRef}
      className={`vd-card__name-scroll${shift ? ' is-marquee' : ''}`}
      style={shift ? { '--vd-name-shift': `-${shift}px` } : undefined}
    >
      <strong ref={textRef}>{children}</strong>
    </span>
  );
}

/**
 * T129 — "Visited Doctors" (app parity: VisitedDoctorHomeCard).
 * Data: GET customers/doctors/recent/ = doctors the customer has paid to consult.
 */
function VisitedDoctorCard({ item, fallbackSpeciality }) {
  const id = getDoctorId(item);
  useContentSlugsReady();
  const profileHref = id ? contentHref('doctor', id) : '';
  const name = formatDoctorDisplayName(doctorDisplayName(item));
  const image = doctorImage(item);
  const rawRating = Number(item?.average_rating);
  const hasRating = item?.average_rating != null && item?.average_rating !== '' && Number.isFinite(rawRating);
  const ratingLabel = hasRating ? rawRating.toFixed(1) : doctorRating(item);
  const credential =
    doctorQualification(item) || item?.doctor_designation || doctorSpeciality(item) || fallbackSpeciality;
  const experience = doctorExperience(item);
  const rawReviews = item?.review_count ?? item?.reviews_count ?? item?.total_reviews ?? null;
  const hasReviews = rawReviews != null && rawReviews !== '' && Number.isFinite(Number(rawReviews));
  const available = item?.has_availability === true;

  const lastDate = formatAppointmentDateFull(item?.last_consulted_date || '');
  const lastTime = formatAppointmentTimeLabel(item?.last_start_time || '');
  const lastVisit = [lastDate, lastTime].filter(Boolean).join(' · ');

  const feeValue = doctorConsultFee(item);

  const identity = (
    <>
      <span className="vd-card__avatar">
        <span className="vd-card__ring">
          {image ? (
            <img src={image} alt="" loading="lazy" decoding="async" />
          ) : (
            <span className="vd-card__initial" aria-hidden>
              {nameInitial(name)}
            </span>
          )}
          {available ? <i className="vd-card__dot" title="Available" /> : null}
        </span>
      </span>
      <span className="vd-card__id">
        <span className="vd-card__name-row">
          <span className="vd-card__name">
            <MarqueeName>{name}</MarqueeName>
          </span>
        </span>
        {credential ? <span className="vd-card__cred">{credential}</span> : null}
        <DietitianBadge doctor={item} />
        {(ratingLabel || hasReviews || experience) ? (
          <span className="vd-card__meta">
            {ratingLabel ? (
              <span className="vd-card__rating">
                <Star size={12} fill="currentColor" aria-hidden />
                <b>{ratingLabel}</b>
              </span>
            ) : null}
            {hasReviews ? <em className="vd-card__reviews">({Number(rawReviews)})</em> : null}
            {ratingLabel && experience ? <span className="vd-card__sep" aria-hidden>·</span> : null}
            {experience ? <span className="vd-card__exp">{experience}</span> : null}
          </span>
        ) : null}
      </span>
    </>
  );

  return (
    <article className="vd-card">
      {profileHref ? (
        <Link className="vd-card__main" to={profileHref} aria-label={`View ${name} profile`}>
          {identity}
        </Link>
      ) : (
        <div className="vd-card__main">{identity}</div>
      )}

      {lastVisit ? (
        <div className="vd-card__visit">
          <Calendar size={13} aria-hidden />
          <span className="vd-card__visit-text">Last visit · {lastVisit}</span>
        </div>
      ) : null}

      <div className="vd-card__foot">
        <div className="vd-card__fee">
          <small>Consultation</small>
          {feeValue != null ? <strong>{formatRupee(feeValue)}</strong> : null}
        </div>
        {profileHref ? (
          <Link className="vd-card__book" to={profileHref} aria-label={`Book ${name} again`}>
            Book Again
            <ArrowRight size={14} aria-hidden />
          </Link>
        ) : null}
      </div>
    </article>
  );
}

export default function VisitedDoctorList({ items, label, fallbackSpeciality = 'Ayurvedic doctor', onViewAll }) {
  if (!items?.length) return null;
  return (
    <div className="vd-wrap">
      <Rail label={label} className="vd-list" auto interval={3200} controls onViewAll={onViewAll}>
        {items.map((item) => (
          <RailItem key={getDoctorId(item) || item.doctor_id || item.id} className="vd-list__item">
            <VisitedDoctorCard item={item} fallbackSpeciality={fallbackSpeciality} />
          </RailItem>
        ))}
      </Rail>
    </div>
  );
}
