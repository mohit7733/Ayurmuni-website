import { contentHref } from '../site/contentLinks';
import { useContentSlugsReady } from '../hooks/useContentRoute';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Star } from 'lucide-react';
import { formatDoctorDisplayName } from '../consult/appointmentUtils';
import {
  doctorDisplayName,
  doctorFeeLabel,
  doctorHasOpenSlots,
  doctorImage,
  doctorQualification,
  doctorRating,
  doctorSpeciality,
  getDoctorAvailabilityLabel,
  getDoctorId,
  isDietitian,
} from '../consult/doctors';
import { toggleDoctorFavourite, useDoctorFavFlag } from '../consult/doctorFavSync';
import { showSuccessToast } from '../config/key';
import { requireAuth } from '../services/guestAuth';
import FavButton from './ui/FavButton';
import DietitianBadge from './DietitianBadge';
import { nameInitial } from '../utils/initials';

/** Scrolls long doctor names when they don't fit. */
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
      className={`am-flip-doc__name-scroll${shift ? ' is-marquee' : ''}`}
      style={shift ? { '--am-flip-name-shift': `-${shift}px` } : undefined}
    >
      <span ref={textRef}>{children}</span>
    </span>
  );
}

export default function SuggestedDoctorCard({ item, fallbackSpeciality = 'Ayurveda' }) {
  const id = getDoctorId(item);
  useContentSlugsReady();
  const profileHref = id ? contentHref('doctor', id) : '';
  const name = formatDoctorDisplayName(doctorDisplayName(item));
  const image = doctorImage(item);
  const rating = doctorRating(item);
  const fee = doctorFeeLabel(item);
  const credential = doctorQualification(item) || doctorSpeciality(item) || fallbackSpeciality;
  const reviewCount = Number(item?.total_reviews || item?.review_count || 0);
  const verified = Boolean(item?.is_verified);
  const dietitian = isDietitian(item);
  const available = doctorHasOpenSlots(item);
  const availability = getDoctorAvailabilityLabel(item, available);
  const bios = Array.isArray(item?.specialized_bio)
    ? item.specialized_bio.map((bio) => String(bio || '').trim()).filter(Boolean).slice(0, 8)
    : [];
  const fav = useDoctorFavFlag(item);
  const [imgFailed, setImgFailed] = useState(false);
  const showPhoto = Boolean(image) && !imgFailed;

  const toggleFav = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!(await requireAuth('Please login to save favourite doctors'))) return;
    if (!id) return;
    const result = await toggleDoctorFavourite(item);
    if (!result.ok) {
      showSuccessToast(result.message || 'Failed to update favourite', 'error');
      return;
    }
    showSuccessToast(
      result.message || (result.saved ? 'Added to favourites' : 'Removed from favourites'),
      'success',
    );
  };

  return (
    <article className="am-flip-doc">
      <div className="am-flip-doc__media">
        {showPhoto ? (
          <img
            src={image}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <span className="am-flip-doc__fallback" aria-hidden>
            {nameInitial(name)}
          </span>
        )}
        <div className="am-flip-doc__shade" aria-hidden />

        <div className="am-card-corner">
          <FavButton
            on={fav}
            label={fav ? `Remove ${name} from favourites` : `Save ${name}`}
            onClick={toggleFav}
          />
        </div>
      </div>

      <div className="am-flip-doc__body">
        <div className="am-flip-doc__chips">
          <span
            className={`am-flip-doc__chip ${
              available ? 'am-flip-doc__chip--available' : 'am-flip-doc__chip--unavailable'
            }`}
          >
            <i className="am-flip-doc__avail-dot" aria-hidden />
            {availability}
          </span>
          {rating ? (
            <span className="am-flip-doc__chip">
              <Star size={12} aria-hidden fill="currentColor" />
              {rating}
              {reviewCount ? <span>({reviewCount})</span> : null}
            </span>
          ) : null}
          {verified ? (
            <span className="am-flip-doc__chip am-flip-doc__chip--verified">
              <BadgeCheck size={13} aria-hidden />
              Verified
            </span>
          ) : null}
          {dietitian ? <DietitianBadge doctor={item} visible /> : null}
        </div>
        <h3 className="am-flip-doc__name">
          {profileHref ? (
            <Link className="am-stretched" to={profileHref}>
              <MarqueeName>{name}</MarqueeName>
            </Link>
          ) : (
            <MarqueeName>{name}</MarqueeName>
          )}
        </h3>
        {credential ? <p className="am-flip-doc__spec">{credential}</p> : null}
        {bios.length ? (
          <ul className="hm-doc-card__specialized-bio" aria-label="Specialized Bio">
            {bios.map((bio) => (
              <li key={bio} className="hm-doc-card__specialized-bio-item">
                <span>{bio}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="am-flip-doc__cta">
          {fee ? (
            <span className="am-flip-doc__fee">
              <small>Consult</small>
              {fee}
            </span>
          ) : (
            <span />
          )}
          {profileHref ? (
            <Link className="am-flip-doc__cta-link" to={profileHref}>
              View profile
              <ArrowRight size={14} aria-hidden />
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}
