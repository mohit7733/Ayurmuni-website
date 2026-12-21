import { describe, expect, it, vi } from 'vitest';
import {
  detachPipElement,
  pipFailureReason,
  readMediaStreamTrack,
  requestCallPip,
  selectCallVideoTrack,
} from '../src/call/browserPip.js';

describe('consultation picture-in-picture', () => {
  it('prefers the doctor video and falls back to the local camera', () => {
    const remote = { id: 'doctor' };
    const local = { id: 'patient' };
    expect(selectCallVideoTrack({ remoteVideoTrack: remote, localVideoTrack: local })).toBe(remote);
    expect(selectCallVideoTrack({ remoteVideoTrack: null, localVideoTrack: local })).toBe(local);
    expect(selectCallVideoTrack({})).toBeNull();
  });

  it('reads the live media track without stopping it', () => {
    const stop = vi.fn();
    const media = { readyState: 'live', stop };
    const agoraTrack = { getMediaStreamTrack: () => media };
    expect(readMediaStreamTrack(agoraTrack)).toBe(media);
    expect(stop).not.toHaveBeenCalled();
    expect(readMediaStreamTrack({ getMediaStreamTrack: () => ({ readyState: 'ended', stop }) })).toBeNull();
    expect(readMediaStreamTrack({ getMediaStreamTrack: () => { throw new Error('not ready'); } })).toBeNull();
    expect(readMediaStreamTrack(null)).toBeNull();
  });

  it('detaches a preview element without stopping the call track', () => {
    const stop = vi.fn();
    const track = { readyState: 'live', stop };
    const video = { srcObject: { getVideoTracks: () => [track] } };
    detachPipElement(video);
    expect(video.srcObject).toBeNull();
    expect(stop).not.toHaveBeenCalled();
  });

  it('treats a denied or unsupported PiP request as non-fatal', () => {
    expect(pipFailureReason({ name: 'NotAllowedError' })).toBe('not-allowed');
    expect(pipFailureReason({ name: 'NotSupportedError' })).toBe('not-allowed');
    expect(pipFailureReason({ name: 'InvalidStateError' })).toBe('not-allowed');
  });

  it('does nothing when picture-in-picture is unavailable', async () => {
    const stop = vi.fn();
    const result = await requestCallPip({ readyState: 'live', stop });
    expect(result.ok).toBe(false);
    expect(stop).not.toHaveBeenCalled();
  });
});
