import { useEffect, useState } from 'react';

export default function ThreadAvatar({ name, src, className = 'ci-avatar' }) {
  const [failed, setFailed] = useState(false);
  const initial = String(name || '?')
    .replace(/^dr\.?\s*/i, '')
    .charAt(0)
    .toUpperCase();

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <span className={className} aria-hidden>
      {src && !failed ? (
        <img src={src} alt="" onError={() => setFailed(true)} />
      ) : (
        <span>{initial || '?'}</span>
      )}
    </span>
  );
}
