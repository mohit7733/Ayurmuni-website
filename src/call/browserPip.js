/**
 * Browser picture-in-picture for an existing consultation.
 * Uses the Agora track's MediaStreamTrack. Never stops that track and never
 * joins, leaves, or rebuilds the WebRTC client.
 */

let previewEl = null;
let visibleVideo = null;
let documentVideo = null;
let returnHandler = () => {};
let sessionUnregister = () => {};

const BENIGN_PIP_ERRORS = new Set([
  'NotAllowedError',
  'NotSupportedError',
  'InvalidStateError',
  'SecurityError',
  'AbortError',
]);

export function selectCallVideoTrack({ remoteVideoTrack, localVideoTrack } = {}) {
  return remoteVideoTrack || localVideoTrack || null;
}

export function readMediaStreamTrack(agoraTrack) {
  if (!agoraTrack || typeof agoraTrack.getMediaStreamTrack !== 'function') return null;
  try {
    const track = agoraTrack.getMediaStreamTrack();
    if (!track || track.readyState === 'ended') return null;
    return track;
  } catch {
    return null;
  }
}

export function pipFailureReason(error) {
  const name = error?.name || '';
  if (BENIGN_PIP_ERRORS.has(name)) return 'not-allowed';
  return 'failed';
}

export function detachPipElement(video) {
  if (!video) return;
  try {
    video.srcObject = null;
  } catch {
    /* element already gone */
  }
}

export function registerVisibleCallVideo(video, { preferred = false } = {}) {
  if (!video) {
    visibleVideo = null;
    return;
  }
  try {
    video.autoPictureInPicture = true;
    video.disablePictureInPicture = false;
  } catch {
    /* older browsers */
  }
  if (preferred || !visibleVideo || visibleVideo.isConnected === false) {
    visibleVideo = video;
  }
}

export function clearVisibleCallVideo(video) {
  if (visibleVideo && visibleVideo === video) visibleVideo = null;
}

export function setCallPipReturnHandler(handler) {
  returnHandler = typeof handler === 'function' ? handler : () => {};
}

export function isCallPipOpen() {
  if (typeof document !== 'undefined' && document.pictureInPictureElement) return true;
  if (typeof window !== 'undefined' && window.documentPictureInPicture?.window) return true;
  return false;
}

function streamFor(mediaStreamTrack) {
  return new MediaStream([mediaStreamTrack]);
}

function applyStream(video, mediaStreamTrack) {
  if (!video || !mediaStreamTrack) return;
  const current = video.srcObject?.getVideoTracks?.()[0];
  if (current === mediaStreamTrack) return;
  video.srcObject = streamFor(mediaStreamTrack);
}

export function prepareCallPipPreview(mediaStreamTrack) {
  if (typeof document === 'undefined' || !mediaStreamTrack) return null;
  if (!previewEl) {
    previewEl = document.createElement('video');
    previewEl.muted = true;
    previewEl.autoplay = true;
    previewEl.playsInline = true;
    previewEl.setAttribute('playsinline', '');
    previewEl.setAttribute('aria-hidden', 'true');
    previewEl.tabIndex = -1;
    previewEl.style.cssText =
      'position:fixed;width:2px;height:2px;opacity:0;pointer-events:none;bottom:0;right:0;';
    document.body.appendChild(previewEl);
  }
  applyStream(previewEl, mediaStreamTrack);
  previewEl.play?.().catch(() => {});
  return previewEl;
}

function updateCallPipSource(mediaStreamTrack) {
  applyStream(documentVideo, mediaStreamTrack);
  applyStream(previewEl, mediaStreamTrack);
  if (visibleVideo && document.pictureInPictureElement === visibleVideo) {
    applyStream(visibleVideo, mediaStreamTrack);
  }
}

function activateConsultation() {
  try {
    window.focus();
  } catch {
    /* popup blockers */
  }
  try {
    returnHandler();
  } catch {
    /* navigation can fail if the router is gone */
  }
}

function mountDocumentPip(pipWindow, mediaStreamTrack) {
  const doc = pipWindow.document;
  doc.documentElement.style.height = '100%';
  doc.body.style.margin = '0';
  doc.body.style.height = '100%';
  doc.body.style.background = '#111';
  const video = doc.createElement('video');
  video.autoplay = true;
  video.playsInline = true;
  video.muted = true;
  video.style.cssText = 'width:100%;height:100%;object-fit:contain;background:#111;cursor:pointer;';
  video.setAttribute('aria-label', 'Return to the consultation');
  applyStream(video, mediaStreamTrack);
  video.addEventListener('click', () => {
    activateConsultation();
    closeCallPip();
  });
  doc.body.appendChild(video);
  video.play?.().catch(() => {});
  documentVideo = video;
  pipWindow.addEventListener('pagehide', () => {
    detachPipElement(video);
    if (documentVideo === video) documentVideo = null;
  });
  return { ok: true, mode: 'document' };
}

function openVideoElementPip(mediaStreamTrack) {
  const visibleReady =
    visibleVideo && typeof visibleVideo.requestPictureInPicture === 'function' ? visibleVideo : null;
  const candidate = visibleReady || prepareCallPipPreview(mediaStreamTrack);
  if (!candidate || typeof candidate.requestPictureInPicture !== 'function') {
    return Promise.resolve({ ok: false, reason: 'unsupported' });
  }
  if (typeof document !== 'undefined' && document.pictureInPictureElement === candidate) {
    return Promise.resolve({ ok: true, mode: 'video' });
  }
  if (candidate === previewEl) applyStream(candidate, mediaStreamTrack);
  try {
    return Promise.resolve(candidate.requestPictureInPicture())
      .then(() => ({ ok: true, mode: 'video' }))
      .catch((error) => ({ ok: false, reason: pipFailureReason(error) }));
  } catch (error) {
    return Promise.resolve({ ok: false, reason: pipFailureReason(error) });
  }
}

/**
 * Open picture-in-picture. Call this directly from a browser PiP action or
 * visibility handler so the request stays in the allowed turn.
 */
export function requestCallPip(mediaStreamTrack) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve({ ok: false, reason: 'unsupported' });
  }
  if (!mediaStreamTrack) return Promise.resolve({ ok: false, reason: 'no-track' });
  if (isCallPipOpen()) {
    updateCallPipSource(mediaStreamTrack);
    return Promise.resolve({ ok: true, mode: 'existing' });
  }

  const docPip = window.documentPictureInPicture;
  if (docPip?.requestWindow) {
    let pending;
    try {
      pending = docPip.requestWindow({ width: 320, height: 420 });
    } catch (error) {
      return openVideoElementPip(mediaStreamTrack);
    }
    return Promise.resolve(pending)
      .then((pipWindow) => mountDocumentPip(pipWindow, mediaStreamTrack))
      .catch(() => openVideoElementPip(mediaStreamTrack));
  }
  return openVideoElementPip(mediaStreamTrack);
}

export function closeCallPip() {
  const docPip = typeof window !== 'undefined' ? window.documentPictureInPicture : null;
  if (docPip?.window) {
    try {
      docPip.window.close();
    } catch {
      /* already closed */
    }
  }
  documentVideo = null;
  if (typeof document !== 'undefined' && document.pictureInPictureElement && document.exitPictureInPicture) {
    document.exitPictureInPicture().catch(() => {});
  }
  detachPipElement(previewEl);
}

export function registerCallPipSession(openPip) {
  if (typeof navigator === 'undefined' || !navigator.mediaSession?.setActionHandler) {
    return () => {};
  }
  try {
    navigator.mediaSession.setActionHandler('enterpictureinpicture', () => openPip());
  } catch {
    return () => {};
  }
  sessionUnregister = () => {
    try {
      navigator.mediaSession.setActionHandler('enterpictureinpicture', null);
    } catch {
      /* action not supported */
    }
  };
  return sessionUnregister;
}

export function clearCallPipSession() {
  sessionUnregister();
  sessionUnregister = () => {};
  closeCallPip();
  if (previewEl?.parentNode) {
    detachPipElement(previewEl);
    previewEl.parentNode.removeChild(previewEl);
  }
  previewEl = null;
  if (typeof navigator !== 'undefined' && navigator.mediaSession) {
    try {
      navigator.mediaSession.playbackState = 'none';
    } catch {
      /* ignore */
    }
  }
}
