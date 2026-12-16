import { useEffect, useRef } from 'react';

export default function AgoraVideoTile({ track, className, mirror }) {
  const elRef = useRef(null);

  useEffect(() => {
    const el = elRef.current;
    if (!el || !track) return undefined;
    track.play(el, { mirror: Boolean(mirror), fit: 'contain' });
    // Do not stop the track here. stop() ends playback, so leaving this screen
    // for the floating window would cut the camera until the call is rebuilt.
    return undefined;
  }, [track, mirror]);

  return <div ref={elRef} className={className} />;
}
