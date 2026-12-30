import DoctorPhoto from '../DoctorPhoto';

export default function ThreadAvatar({ src, className = 'ci-avatar' }) {
  return (
    <span className={className} aria-hidden>
      <DoctorPhoto src={src} />
    </span>
  );
}
