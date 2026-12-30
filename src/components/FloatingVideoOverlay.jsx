import { useNavigate } from 'react-router-dom';
import { Maximize2, Mic, MicOff, PhoneOff, SwitchCamera, Video, VideoOff, X } from 'lucide-react';
import AgoraVideoTile from './AgoraVideoTile';
import { useVideoCall } from '../context/VideoCallContext';
import { isConsultationScreen } from '../services/videoCallApi';
import DoctorPhoto from './DoctorPhoto';

export default function FloatingVideoOverlay() {
  const navigate = useNavigate();
  const {
    viewMode,
    callParams,
    isJoined,
    remoteUid,
    isMuted,
    isCameraOn,
    callSeconds,
    displayName,
    initials,
    otherPartyImage,
    localVideoTrack,
    remoteVideoTrack,
    expandCall,
    endCall,
    toggleMute,
    toggleCamera,
    flipCamera,
    formatDuration,
  } = useVideoCall();

  if (viewMode !== 'minimized' || !callParams) return null;

  const showRemote = remoteUid != null && remoteVideoTrack;
  const showSelf = isJoined && isCameraOn && localVideoTrack;

  const onExpand = () => {
    expandCall();
    navigate(`/profile/video/${callParams.appointmentId}`, { state: callParams });
  };

  const onEnd = async () => {
    await endCall();
    if (isConsultationScreen(window.location.pathname)) {
      navigate('/profile/appointments', { replace: true });
    }
  };

  return (
    <aside className="video-pip" role="dialog" aria-label="Ongoing consultation">
      <header className="video-pip__bar">
        <strong>Consultation</strong>
        <span>
          <button type="button" aria-label="Return to full consultation" onClick={onExpand}>
            <Maximize2 size={14} strokeWidth={2.4} aria-hidden="true" />
          </button>
          <button type="button" className="is-end" aria-label="End call" onClick={onEnd}>
            <X size={14} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </span>
      </header>

      <div className="video-pip__meta">
        {(callParams?.role || 'patient') === 'patient' ? <DoctorPhoto src={otherPartyImage} /> : (otherPartyImage ? (
          <img src={otherPartyImage} alt="" />
        ) : (
          <b>{initials || '?'}</b>
        ))}
        <div>
          <strong>{displayName}</strong>
          <small>{isJoined ? formatDuration(callSeconds) : 'Connecting…'}</small>
        </div>
        <em className={showRemote ? 'is-on' : ''}>
          {showRemote ? 'Doctor connected' : 'Waiting'}
        </em>
      </div>

      <div className="video-pip__stage">
        <button type="button" className="video-pip__main" onClick={onExpand}>
          {showRemote ? (
            <AgoraVideoTile track={remoteVideoTrack} className="video-fill" preferPip />
          ) : showSelf ? (
            <AgoraVideoTile track={localVideoTrack} className="video-fill" mirror preferPip />
          ) : ((callParams?.role || 'patient') === 'patient' ? <DoctorPhoto src={otherPartyImage} /> : (otherPartyImage ? (
            <img src={otherPartyImage} alt="" />
          ) : (
            <span>{initials || '?'}</span>
          )))}
        </button>
        {showRemote && showSelf ? (
          <div className="video-pip__self">
            <AgoraVideoTile track={localVideoTrack} className="video-fill" mirror />
            <em>You</em>
          </div>
        ) : null}
      </div>

      <div className="video-pip__controls">
        <button type="button" className={isMuted ? 'is-on' : ''} aria-label={isMuted ? 'Unmute' : 'Mute'} onClick={toggleMute}>
          {isMuted ? <MicOff size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
        </button>
        <button
          type="button"
          className={!isCameraOn ? 'is-on' : ''}
          aria-label={isCameraOn ? 'Turn camera off' : 'Turn camera on'}
          onClick={toggleCamera}
        >
          {isCameraOn ? <Video size={16} aria-hidden="true" /> : <VideoOff size={16} aria-hidden="true" />}
        </button>
        <button type="button" aria-label="Flip camera" onClick={flipCamera}>
          <SwitchCamera size={16} aria-hidden="true" />
        </button>
        <button type="button" className="is-end" aria-label="End call" onClick={onEnd}>
          <PhoneOff size={16} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
