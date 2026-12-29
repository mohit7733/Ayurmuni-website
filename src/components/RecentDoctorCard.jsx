import { contentHref } from '../site/contentLinks';
import { useContentSlugsReady } from '../hooks/useContentRoute';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import {
  doctorDisplayName,
  doctorExperience,
  doctorFeeLabel,
  doctorImage,
  doctorRating,
  doctorSpeciality,
  getDoctorId,
} from '../consult/doctors';
import Rating from './ui/Rating';
import DietitianBadge from './DietitianBadge';
import { nameInitial } from '../utils/initials';

export default function RecentDoctorCard({ item, fallbackRole = 'Ayurvedic doctor' }) {
  const id = getDoctorId(item);
  useContentSlugsReady();
  const profileHref = id ? contentHref('doctor', id) : '';
  const name = doctorDisplayName(item);
  const image = doctorImage(item);
  const role = doctorSpeciality(item) || item?.doctor_designation || fallbackRole;
  const rating = doctorRating(item);
  const experience = doctorExperience(item);
  const fee = doctorFeeLabel(item);
  const reviewCount = Number(item?.total_reviews || item?.review_count || 0);

  return (
    <article className="am-recent-card">
      <div className="am-recent-card__photo">
        {image ? (
          <img src={image} alt="" loading="lazy" decoding="async" width="64" height="64" />
        ) : (
          <span aria-hidden>{nameInitial(name)}</span>
        )}
      </div>
      <div className="am-recent-card__body">
        <h3 className="am-recent-card__name">
          {profileHref ? (
            <Link className="am-stretched" to={profileHref}>
              {name}
            </Link>
          ) : (
            name
          )}
        </h3>
        <DietitianBadge doctor={item} />
        <p className="am-recent-card__role">{role}</p>
        {rating || experience ? (
          <div className="am-recent-card__meta">
            {rating ? <Rating value={rating} count={reviewCount} /> : null}
            {experience ? <span>{experience}</span> : null}
          </div>
        ) : null}
        <div className="am-recent-card__foot">
          {fee ? (
            <p className="am-recent-card__fee">
              <strong>{fee}</strong>
              <span>per consult</span>
            </p>
          ) : (
            <span />
          )}
          {profileHref ? (
            <Link className="am-recent-card__cta" to={profileHref}>
              View profile
              <ChevronRight size={14} aria-hidden />
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}
