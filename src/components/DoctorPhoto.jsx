import { useState } from 'react';
import { cleanDoctorPhoto } from '../utils/doctorPhoto';
import './doctor-photo.css';

export const DEFAULT_DOCTOR_PHOTO = '/images/doctorDefaultAvatar.png';

/** A doctor's photo, with the same default illustration as the mobile app. */
export default function DoctorPhoto({ src, fallbackSrc, alt = '', className = '', ...props }) {
  const [failed, setFailed] = useState([]);
  const candidates = [src, ...(Array.isArray(fallbackSrc) ? fallbackSrc : [fallbackSrc])]
    .map(cleanDoctorPhoto)
    .filter(Boolean);
  const photo = candidates.find((candidate) => !failed.includes(candidate));
  const isDefault = !photo || photo === DEFAULT_DOCTOR_PHOTO;
  const classes = [className, isDefault ? 'am-doctor-photo--default' : ''].filter(Boolean).join(' ');

  return (
    <img
      {...props}
      key={isDefault ? 'default' : photo}
      src={isDefault ? DEFAULT_DOCTOR_PHOTO : photo}
      alt={alt}
      className={classes || undefined}
      onError={isDefault ? undefined : () => {
        setFailed((prev) => (prev.includes(photo) ? prev : [...prev, photo]));
      }}
    />
  );
}
