import { useEffect, useRef } from 'react';
import { clearVisibleCallVideo, registerVisibleCallVideo } from '../call/browserPip';

export default function AgoraVideoTile({ track, className, mirror, preferPip = false }) {
  const elRef = useRef(null);

  useEffect(() => {
    const el = elRef.current;
    if (!el || !track) return undefined;
    track.play(el, { mirror: Boolean(mirror), fit: 'contain' });
    let video = null;
    const bind = () => {
      const next = el.querySelector('video');
      if (!next || next === video) return;
      video = next;
      registerVisibleCallVideo(next, { preferred: preferPip });
    };
    bind();
    const frame = requestAnimationFrame(bind);
    // Do not stop the track here. stop() ends playback and would interrupt the call.
    return () => {
      cancelAnimationFrame(frame);
      clearVisibleCallVideo(video);
    };
  }, [track, mirror, preferPip]);

  return <div ref={elRef} className={className} />;
}
