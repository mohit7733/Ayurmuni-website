import { useEffect, useRef } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Minimize2 } from 'lucide-react';
import AgoraVideoTile from '../components/AgoraVideoTile';
import { useVideoCall } from '../context/VideoCallContext';
import CallTimeWarning from '../components/CallTimeWarning';
import { requireAuth } from '../services/guestAuth';
import { isConsultationScreen } from '../services/videoCallApi';
import DoctorPhoto from '../components/DoctorPhoto';

export default function VideoCall() {
  const { appointmentId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const endingRef = useRef(false);
  const extras = location.state || {};

  const {
    viewMode,
    loadingLabel,
    isJoined,
    remoteUid,
    errorMsg,
    isMuted,
    isCameraOn,
    isSpeakerOn,
    isLocalViewBig,
    callSeconds,
    callParams,
    displayName,
    initials,
    otherPartyImage,
    localVideoTrack,
    remoteVideoTrack,
    startCall,
    minimizeCall,
    endCall,
    retryCall,
    toggleMute,
    toggleCamera,
    toggleSpeaker,
    flipCamera,
    swapViews,
    formatDuration,
  } = useVideoCall();

  const leaveCallAndGoToAppointments = async () => {
    endingRef.current = true;
    await endCall();
    navigate('/profile/appointments', { replace: true });
  };

  const minimizeAndBrowse = () => {
    minimizeCall();
    navigate('/home');
  };

  useEffect(() => {
    let onPage = true;
    (async () => {
      if (!(await requireAuth('Please login to join the video call'))) return;
      if (!onPage) return;
      if (!appointmentId) {
        endingRef.current = true;
        navigate('/profile/appointments', { replace: true });
        return;
      }
      await startCall({
        appointmentId,
        role: extras.role || 'patient',
        otherPartyName: extras.otherPartyName,
        otherPartyImage: extras.otherPartyImage,
      });
      // The page was left while the channel was still connecting: keep the call in the float.
      if (!onPage && !endingRef.current && !isConsultationScreen(window.location.pathname)) {
        minimizeCall();
      }
    })();
    return () => {
      onPage = false;
      window.setTimeout(() => {
        if (endingRef.current) return;
        if (isConsultationScreen(window.location.pathname)) return;
        minimizeCall();
      }, 0);
    };
  }, [appointmentId]);

  const prevViewModeRef = useRef(viewMode);
  useEffect(() => {
    const prev = prevViewModeRef.current;
    prevViewModeRef.current = viewMode;
    if ((prev === 'fullscreen' || prev === 'minimized') && viewMode === 'idle') {
      endingRef.current = true;
      if (isConsultationScreen(window.location.pathname)) {
        navigate('/profile/appointments', { replace: true });
      }
    }
  }, [viewMode, navigate]);

  if (!appointmentId) {
    return <Navigate to="/profile/appointments" replace />;
  }

  if (viewMode === 'minimized') return null;

  const remoteAvailable = remoteUid != null;
  const showLocalBig = isLocalViewBig;
  const callRole = callParams?.role || extras.role || 'patient';
  const waiting = !isJoined || (isJoined && !remoteAvailable && !showLocalBig);

  return (
    <div className="video-call-page">
      <header className="video-call-header">
        {(callRole || 'patient') === 'patient' ? <DoctorPhoto src={otherPartyImage} /> : (otherPartyImage ? (
          <img src={otherPartyImage} alt="" />
        ) : (
          <span className="video-avatar">{initials || '?'}</span>
        ))}
        <div>
          <strong>{displayName}</strong>
          <small>
            <i className={remoteAvailable ? 'on' : ''} />
            {remoteAvailable ? `Connected • ${formatDuration(callSeconds)}` : loadingLabel}
          </small>
        </div>
        <button type="button" className="video-minimize-btn" onClick={minimizeAndBrowse}>
          <Minimize2 size={16} strokeWidth={2.4} aria-hidden="true" />
          Minimize
        </button>
      </header>

      {errorMsg ? (
        <div className="video-error">
          <p>{errorMsg}</p>
          <button type="button" onClick={retryCall}>
            Retry
          </button>
        </div>
      ) : null}

      <CallTimeWarning
        appointmentId={extras.appointmentId || appointmentId}
        consultationId={extras.consultationId}
        appointmentDate={extras.appointmentDate}
        startTime={extras.startTime}
        endTime={extras.endTime}
      />

      <div className="video-stage">
        {waiting ? (
          <div className="video-waiting">
            {(callRole || 'patient') === 'patient' ? <DoctorPhoto src={otherPartyImage} /> : (otherPartyImage ? <img src={otherPartyImage} alt="" /> : <span>{initials || '?'}</span>)}
            <p>
              {!isJoined
                ? loadingLabel
                : `Waiting for ${displayName} to join the consultation...`}
            </p>
          </div>
        ) : null}

        {isJoined && localVideoTrack ? (
          <button
            type="button"
            className={showLocalBig ? 'video-tile big' : 'video-tile pip'}
            disabled={showLocalBig}
            onClick={swapViews}
          >
            {isCameraOn ? (
              <AgoraVideoTile track={localVideoTrack} className="video-fill" mirror preferPip={!remoteAvailable} />
            ) : (
              <div className="video-camera-off">Camera off</div>
            )}
            <em>You</em>
          </button>
        ) : null}

        {remoteAvailable && remoteVideoTrack ? (
          <button
            type="button"
            className={!showLocalBig ? 'video-tile big' : 'video-tile pip'}
            disabled={!showLocalBig}
            onClick={swapViews}
          >
            <AgoraVideoTile track={remoteVideoTrack} className="video-fill" preferPip />
            <em>{displayName}</em>
          </button>
        ) : null}
      </div>

      <div className="video-controls">
        <button type="button" className={isMuted ? 'on' : ''} onClick={toggleMute}>
          {isMuted ? 'Unmute' : 'Mute'}
        </button>
        <button type="button" className={!isCameraOn ? 'on' : ''} onClick={toggleCamera}>
          {isCameraOn ? 'Cam off' : 'Cam on'}
        </button>
        <button type="button" className="end" onClick={leaveCallAndGoToAppointments}>
          End
        </button>
        <button type="button" className={isSpeakerOn ? 'on' : ''} onClick={toggleSpeaker}>
          {isSpeakerOn ? 'Speaker' : 'Earpiece'}
        </button>
        <button type="button" onClick={flipCamera}>
          Flip
        </button>
      </div>
    </div>
  );
}

export function VideoCallRedirect() {
  const { callParams, viewMode } = useVideoCall();
  if (callParams?.appointmentId && viewMode !== 'idle') {
    return (
      <Navigate
        to={`/profile/video/${callParams.appointmentId}`}
        replace
        state={callParams}
      />
    );
  }
  return <Navigate to="/profile/appointments" replace />;
}
