import { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  RefreshCw
} from 'lucide-react';
import { apiGet, apiPost } from './useApi';
import { useAuth } from './useAuth';
import { usePageVisible } from './usePageVisible';
import { useLanguage } from '../i18n';
import { getMediaUrl } from '../utils/media';
import { useUi } from '../components/UiProvider';

const CallContext = createContext(null);

export function useCall() {
  return useContext(CallContext);
}

function formatDuration(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function playRingChime(audioCtxRef) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtxRef.current) audioCtxRef.current = new AC();
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    [523.25, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.16);
      gain.gain.setValueAtTime(0.0001, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.08, now + i * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.4);
    });
  } catch {
    // autoplay blocked — non-fatal
  }
}

export function CallProvider({ children }) {
  const { user } = useAuth();
  const isVisible = usePageVisible();
  const { tr } = useLanguage();
  const { toast } = useUi();

  const [incomingCall, setIncomingCall] = useState(null); // row from /api/calls/incoming
  const [activeCall, setActiveCall] = useState(null); // { id, role: 'caller'|'callee', callType, partner, status: 'calling'|'connecting'|'connected' }
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facing, setFacing] = useState('user');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [connState, setConnState] = useState('new');

  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const pollTimerRef = useRef(null);
  const ringTimerRef = useRef(null);
  const timeoutTimerRef = useRef(null);
  const addedCandidatesRef = useRef(new Set());
  const pendingRemoteCandsRef = useRef([]);
  const activeCallRef = useRef(null);
  const audioCtxRef = useRef(null);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  // Bind streams to video/audio DOM elements whenever activeCall updates
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
    if (remoteAudioRef.current && remoteStreamRef.current) {
      remoteAudioRef.current.srcObject = remoteStreamRef.current;
    }
  }, [activeCall, connState]);

  // Call duration timer when connected
  useEffect(() => {
    if (activeCall?.status !== 'connected') {
      setElapsedSec(0);
      return undefined;
    }
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [activeCall?.status]);

  // Gentle chime + vibration while ringing
  useEffect(() => {
    const isRinging = Boolean(incomingCall && !activeCall) || activeCall?.status === 'calling';
    if (!isRinging) {
      if (ringTimerRef.current) clearInterval(ringTimerRef.current);
      ringTimerRef.current = null;
      return undefined;
    }
    playRingChime(audioCtxRef);
    if (incomingCall && !activeCall) {
      try {
        navigator.vibrate?.([260, 120, 260]);
      } catch {
        // ignore
      }
    }
    ringTimerRef.current = setInterval(() => {
      playRingChime(audioCtxRef);
      if (incomingCall && !activeCall) {
        try {
          navigator.vibrate?.([220, 120, 220]);
        } catch {
          // ignore
        }
      }
    }, 2800);
    return () => {
      if (ringTimerRef.current) clearInterval(ringTimerRef.current);
      ringTimerRef.current = null;
    };
  }, [incomingCall, activeCall]);

  const cleanupCall = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (timeoutTimerRef.current) {
      clearTimeout(timeoutTimerRef.current);
      timeoutTimerRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((trck) => trck.stop());
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    addedCandidatesRef.current = new Set();
    pendingRemoteCandsRef.current = [];
    setMuted(false);
    setCamOff(false);
    setConnState('new');
    setActiveCall(null);
  }, []);

  useEffect(() => () => cleanupCall(), [cleanupCall]);

  const fetchIceServers = async () => {
    try {
      const d = await apiGet('/api/calls/ice-config');
      if (Array.isArray(d.iceServers) && d.iceServers.length) return d.iceServers;
    } catch {
      // fallback
    }
    return [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  };

  const getMedia = async (callType, facingMode = 'user') => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(tr('Your browser does not support in-app calls.', 'Browser ini belum mendukung panggilan langsung.'));
    }
    return navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: callType === 'video' ? { facingMode, width: { ideal: 640 }, height: { ideal: 480 } } : false
    });
  };

  const flushRemoteCandidates = async (pc) => {
    const queued = pendingRemoteCandsRef.current;
    pendingRemoteCandsRef.current = [];
    for (const c of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // ignore duplicate/late candidate
      }
    }
  };

  const addRemoteCandidates = async (pc, list) => {
    if (!Array.isArray(list)) return;
    for (const cand of list) {
      if (!cand) continue;
      const key = JSON.stringify(cand);
      if (addedCandidatesRef.current.has(key)) continue;
      addedCandidatesRef.current.add(key);
      if (pc.remoteDescription && pc.remoteDescription.type) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // ignore
        }
      } else {
        pendingRemoteCandsRef.current.push(cand);
      }
    }
  };

  const createPeerConnection = async (callId, localStream) => {
    const iceServers = await fetchIceServers();
    const pc = new RTCPeerConnection({ iceServers });
    pcRef.current = pc;

    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;

    localStream.getTracks().forEach((track) => {
      pc.addTrack(track, localStream);
    });

    pc.ontrack = (event) => {
      const [stream] = event.streams;
      if (stream) {
        stream.getTracks().forEach((t) => {
          if (!remoteStream.getTracks().some((x) => x.id === t.id)) {
            remoteStream.addTrack(t);
          }
        });
      } else if (event.track) {
        remoteStream.addTrack(event.track);
      }
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
      if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remoteStream;
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && callId) {
        apiPost(`/api/calls/${callId}/candidate`, { candidate: event.candidate.toJSON() }).catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      setConnState(st);
      if (st === 'connected') {
        setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : prev));
      } else if (st === 'failed') {
        toast.error(
          tr(
            'Connection failed. Try switching Wi-Fi / mobile data.',
            'Koneksi gagal. Coba ganti jaringan Wi-Fi / data seluler.'
          )
        );
      }
    };

    return pc;
  };

  // Poll for incoming calls globally when logged in and not already in a call
  useEffect(() => {
    if (!user || activeCall) return undefined;
    let cancelled = false;

    const checkIncoming = async () => {
      try {
        const res = await apiGet('/api/calls/incoming');
        if (!cancelled) {
          setIncomingCall(res.incoming || null);
        }
      } catch {
        // non-fatal
      }
    };

    checkIncoming();
    const timer = setInterval(checkIncoming, isVisible ? 2000 : 8000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [user, activeCall, isVisible]);

  const endCall = useCallback(async (overrideStatus = 'ended') => {
    const cur = activeCallRef.current;
    cleanupCall();
    if (cur?.id) {
      await apiPost(`/api/calls/${cur.id}/status`, { status: overrideStatus }).catch(() => {});
    }
  }, [cleanupCall]);

  const startCall = useCallback(async (partner, callType = 'audio') => {
    if (!partner?.id) return null;
    if (activeCallRef.current) {
      toast.info(tr('Already in a call', 'Sedang dalam panggilan'));
      return null;
    }

    try {
      const localStream = await getMedia(callType, 'user');
      localStreamRef.current = localStream;
      setFacing('user');
      setMuted(false);
      setCamOff(callType !== 'video');

      setActiveCall({
        id: null,
        role: 'caller',
        callType,
        partner,
        status: 'calling'
      });

      const iceServers = await fetchIceServers();
      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;
      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (stream) {
          stream.getTracks().forEach((t) => {
            if (!remoteStream.getTracks().some((x) => x.id === t.id)) remoteStream.addTrack(t);
          });
        } else if (event.track) {
          remoteStream.addTrack(event.track);
        }
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
        if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remoteStream;
      };

      const bufferedLocalCandidates = [];
      let callIdRef = null;
      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        const json = event.candidate.toJSON();
        if (callIdRef) {
          apiPost(`/api/calls/${callIdRef}/candidate`, { candidate: json }).catch(() => {});
        } else {
          bufferedLocalCandidates.push(json);
        }
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        setConnState(st);
        if (st === 'connected') {
          setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : prev));
        } else if (st === 'failed') {
          toast.error(
            tr(
              'Connection failed. Try switching Wi-Fi / mobile data.',
              'Koneksi gagal. Coba ganti Wi-Fi / data seluler.'
            )
          );
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const started = await apiPost('/api/calls/start', {
        callee_id: partner.id,
        call_type: callType,
        offer_sdp: JSON.stringify(offer)
      });
      const callId = started.call.id;
      callIdRef = callId;
      setActiveCall((prev) => (prev ? { ...prev, id: callId } : prev));

      for (const c of bufferedLocalCandidates) {
        apiPost(`/api/calls/${callId}/candidate`, { candidate: c }).catch(() => {});
      }

      // Auto-miss after 60s unanswered
      timeoutTimerRef.current = setTimeout(() => {
        if (activeCallRef.current?.id === callId && activeCallRef.current?.status === 'calling') {
          toast.info(tr('No answer from partner', 'Pasangan belum mengangkat'));
          endCall('missed');
        }
      }, 60000);

      // Poll call state for callee answer + ICE candidates
      pollTimerRef.current = setInterval(async () => {
        try {
          const { call } = await apiGet(`/api/calls/${callId}`);
          if (!call) return;
          if (call.status === 'declined') {
            toast.info(tr('Call declined', 'Panggilan ditolak'));
            cleanupCall();
            return;
          }
          if (call.status === 'ended' || call.status === 'missed') {
            toast.info(tr('Call ended', 'Panggilan berakhir'));
            cleanupCall();
            return;
          }
          if (call.answer_sdp && pc.signalingState !== 'stable') {
            const answer = JSON.parse(call.answer_sdp);
            await pc.setRemoteDescription(new RTCSessionDescription(answer));
            await flushRemoteCandidates(pc);
            setActiveCall((prev) => (prev && prev.status === 'calling' ? { ...prev, status: 'connecting' } : prev));
          }
          await addRemoteCandidates(pc, call.callee_candidates);
        } catch {
          // retry next tick
        }
      }, 1200);

      return started.message;
    } catch (err) {
      cleanupCall();
      toast.error(err.message || tr('Could not start call. Allow microphone/camera permission.', 'Gagal memulai panggilan. Pastikan izin mikrofon/kamera aktif.'));
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanupCall, endCall, toast, tr]);

  const acceptCall = useCallback(async () => {
    const inc = incomingCall;
    if (!inc) return;
    setIncomingCall(null);

    try {
      const localStream = await getMedia(inc.call_type, 'user');
      localStreamRef.current = localStream;
      setFacing('user');
      setMuted(false);
      setCamOff(inc.call_type !== 'video');

      setActiveCall({
        id: inc.id,
        role: 'callee',
        callType: inc.call_type,
        partner: {
          id: inc.caller_id,
          username: inc.caller_username,
          display_name: inc.caller_name,
          avatar: inc.caller_avatar
        },
        status: 'connecting'
      });

      const pc = await createPeerConnection(inc.id, localStream);

      const { call } = await apiGet(`/api/calls/${inc.id}`);
      if (!call || call.status !== 'ringing') {
        toast.info(tr('Call already ended', 'Panggilan sudah berakhir'));
        cleanupCall();
        return;
      }

      const offer = JSON.parse(call.offer_sdp);
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      await addRemoteCandidates(pc, call.caller_candidates);
      await flushRemoteCandidates(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await apiPost(`/api/calls/${inc.id}/answer`, { answer_sdp: JSON.stringify(answer) });

      pollTimerRef.current = setInterval(async () => {
        try {
          const { call: live } = await apiGet(`/api/calls/${inc.id}`);
          if (!live) return;
          if (['ended', 'missed', 'declined'].includes(live.status)) {
            toast.info(tr('Call ended', 'Panggilan berakhir'));
            cleanupCall();
            return;
          }
          await addRemoteCandidates(pc, live.caller_candidates);
        } catch {
          // retry
        }
      }, 1200);
    } catch (err) {
      cleanupCall();
      await apiPost(`/api/calls/${inc.id}/status`, { status: 'declined' }).catch(() => {});
      toast.error(err.message || tr('Could not answer call. Check mic/camera permission.', 'Gagal mengangkat panggilan. Periksa izin mikrofon/kamera.'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingCall, cleanupCall, toast, tr]);

  const declineCall = useCallback(async () => {
    const inc = incomingCall;
    setIncomingCall(null);
    if (inc?.id) {
      await apiPost(`/api/calls/${inc.id}/status`, { status: 'declined' }).catch(() => {});
    }
  }, [incomingCall]);

  const toggleMute = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !muted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
  };

  const toggleCam = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !camOff;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setCamOff(next);
  };

  const switchCamera = async () => {
    if (!pcRef.current || !localStreamRef.current || activeCall?.callType !== 'video') return;
    const nextFacing = facing === 'user' ? 'environment' : 'user';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing, width: { ideal: 640 }, height: { ideal: 480 } }
      });
      const newTrack = newStream.getVideoTracks()[0];
      const sender = pcRef.current.getSenders().find((s) => s.track && s.track.kind === 'video');
      if (sender && newTrack) {
        await sender.replaceTrack(newTrack);
      }
      localStreamRef.current.getVideoTracks().forEach((t) => t.stop());
      localStreamRef.current.removeTrack(localStreamRef.current.getVideoTracks()[0]);
      localStreamRef.current.addTrack(newTrack);
      if (localVideoRef.current) localVideoRef.current.srcObject = localStreamRef.current;
      setFacing(nextFacing);
    } catch {
      toast.error(tr('Could not switch camera', 'Gagal mengganti kamera'));
    }
  };

  return (
    <CallContext.Provider value={{ startCall, endCall, activeCall, incomingCall }}>
      {children}

      {/* Incoming Call Overlay (works from ANY page inside the app!) */}
      {incomingCall && !activeCall && createPortal(
        <div className="fixed inset-0 z-[120] bg-[#09090b]/95 backdrop-blur-xl flex flex-col items-center justify-between py-16 px-6 animate-fade-in">
          <div className="text-center space-y-2">
            <p className="text-xs uppercase tracking-[0.22em] text-pink-300 font-semibold animate-pulse">
              {incomingCall.call_type === 'video'
                ? tr('Incoming Video Call', 'Panggilan Video Masuk')
                : tr('Incoming Voice Call', 'Panggilan Suara Masuk')}
            </p>
            <h2 className="text-2xl font-bold text-white">
              {incomingCall.caller_name || incomingCall.caller_username}
            </h2>
          </div>

          <div className="relative">
            <div className="absolute -inset-6 rounded-full bg-pink-500/20 animate-ping" />
            <div className="relative w-32 h-32 rounded-full overflow-hidden border-2 border-pink-400/60 bg-zinc-800 shadow-2xl">
              {incomingCall.caller_avatar ? (
                <img src={getMediaUrl(incomingCall.caller_avatar)} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-4xl font-bold text-white">
                  {(incomingCall.caller_name || incomingCall.caller_username || '?').charAt(0).toUpperCase()}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-12">
            <button
              type="button"
              onClick={declineCall}
              className="flex flex-col items-center gap-2 group"
            >
              <div className="w-16 h-16 rounded-full bg-rose-500 hover:bg-rose-400 text-white flex items-center justify-center shadow-lg shadow-rose-500/30 active:scale-95 transition-transform">
                <PhoneOff className="w-7 h-7" />
              </div>
              <span className="text-xs font-semibold text-zinc-300">{tr('Decline', 'Tolak')}</span>
            </button>

            <button
              type="button"
              onClick={acceptCall}
              className="flex flex-col items-center gap-2 group"
            >
              <div className="w-16 h-16 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 flex items-center justify-center shadow-lg shadow-emerald-500/30 active:scale-95 transition-transform">
                {incomingCall.call_type === 'video' ? <Video className="w-7 h-7" /> : <Phone className="w-7 h-7" />}
              </div>
              <span className="text-xs font-semibold text-emerald-300">{tr('Accept', 'Terima')}</span>
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* Active / Outgoing In-App Call Screen */}
      {activeCall && createPortal(
        <div className="fixed inset-0 z-[120] bg-[#09090b] flex flex-col justify-between overflow-hidden animate-fade-in">
          {/* Always mount remote audio tag for reliable iOS/Android sound */}
          <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

          {activeCall.callType === 'video' ? (
            <>
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="absolute inset-0 w-full h-full object-cover bg-[#09090b]"
              />
              {/* Dark vignette for readable controls */}
              <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/75 pointer-events-none" />
              {/* Local PiP Camera Preview */}
              <div className="absolute top-5 right-4 z-10 w-24 h-36 sm:w-28 sm:h-40 rounded-2xl overflow-hidden border border-white/25 bg-zinc-900 shadow-2xl">
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${facing === 'user' ? '-scale-x-100' : ''} ${camOff ? 'opacity-0' : ''}`}
                />
                {camOff && (
                  <div className="absolute inset-0 flex items-center justify-center bg-zinc-900 text-zinc-400">
                    <VideoOff className="w-5 h-5" />
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <div className="relative">
                {activeCall.status !== 'connected' && (
                  <div className="absolute -inset-6 rounded-full bg-pink-500/15 animate-ping" />
                )}
                <div className="relative w-32 h-32 rounded-full overflow-hidden border-2 border-pink-400/50 bg-zinc-800 shadow-2xl">
                  {activeCall.partner?.avatar ? (
                    <img src={getMediaUrl(activeCall.partner.avatar)} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-4xl font-bold text-white">
                      {(activeCall.partner?.display_name || activeCall.partner?.username || '?').charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Top Info Bar */}
          <div className="relative z-10 pt-safe px-6 pt-8 text-center">
            <h2 className="text-xl font-bold text-white drop-shadow">
              {activeCall.partner?.display_name || activeCall.partner?.username}
            </h2>
            <p className="text-xs text-pink-200 font-medium mt-1 tabular-nums drop-shadow">
              {activeCall.status === 'calling' && tr('Calling…', 'Memanggil…')}
              {activeCall.status === 'connecting' && tr('Connecting…', 'Menghubungkan…')}
              {activeCall.status === 'connected' && formatDuration(elapsedSec)}
            </p>
            <p className="text-[10px] text-white/50 mt-0.5">
              {tr('Free · Direct In-App Call', 'Gratis · Langsung di Aplikasi')}
            </p>
          </div>

          {/* Bottom Controls */}
          <div className="relative z-10 pb-safe px-6 pb-10 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={toggleMute}
              className={`w-12 h-12 flex items-center justify-center rounded-full backdrop-blur-md border transition-all ${
                muted
                  ? 'bg-white text-zinc-950 border-white'
                  : 'bg-white/15 hover:bg-white/25 text-white border-white/20'
              }`}
              aria-label={muted ? tr('Unmute', 'Nyalakan Mic') : tr('Mute', 'Bisukan')}
            >
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {activeCall.callType === 'video' && (
              <>
                <button
                  type="button"
                  onClick={toggleCam}
                  className={`w-12 h-12 flex items-center justify-center rounded-full backdrop-blur-md border transition-all ${
                    camOff
                      ? 'bg-white text-zinc-950 border-white'
                      : 'bg-white/15 hover:bg-white/25 text-white border-white/20'
                  }`}
                  aria-label={camOff ? tr('Camera On', 'Nyalakan Kamera') : tr('Camera Off', 'Matikan Kamera')}
                >
                  {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  onClick={switchCamera}
                  className="w-12 h-12 flex items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/20 backdrop-blur-md transition-all"
                  aria-label={tr('Switch camera', 'Ganti kamera')}
                >
                  <RefreshCw className="w-5 h-5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => endCall('ended')}
              className="w-14 h-14 rounded-full bg-rose-500 hover:bg-rose-400 text-white flex items-center justify-center shadow-xl shadow-rose-500/35 active:scale-95 transition-transform"
              aria-label={tr('End call', 'Akhiri panggilan')}
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </div>
        </div>,
        document.body
      )}
    </CallContext.Provider>
  );
}
