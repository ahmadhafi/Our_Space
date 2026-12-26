import { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  RefreshCw,
  ChevronLeft,
  Maximize2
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
      gain.gain.exponentialRampToValueAtTime(0.09, now + i * 0.16 + 0.03);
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
  const [minimized, setMinimized] = useState(false);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facing, setFacing] = useState('user');
  const [switchingCam, setSwitchingCam] = useState(false);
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
  const minimizedRef = useRef(false);
  const audioCtxRef = useRef(null);
  const callAttemptRef = useRef(0);
  const pushedHistoryRef = useRef(false);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    minimizedRef.current = minimized;
  }, [minimized]);

  // Unlock AudioContext on first user gesture so mobile ringing plays reliably
  useEffect(() => {
    const unlock = () => {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!audioCtxRef.current) audioCtxRef.current = new AC();
        if (audioCtxRef.current.state === 'suspended') {
          audioCtxRef.current.resume().catch(() => {});
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('touchstart', unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
  }, []);

  // Bind streams to video/audio DOM elements whenever activeCall / minimized / connState updates
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
      localVideoRef.current.play?.().catch(() => {});
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
      remoteVideoRef.current.play?.().catch(() => {});
    }
    if (remoteAudioRef.current && remoteStreamRef.current) {
      remoteAudioRef.current.srcObject = remoteStreamRef.current;
      remoteAudioRef.current.play?.().catch(() => {});
    }
  }, [activeCall, minimized, connState, facing]);

  const isCallOpen = Boolean(activeCall);

  // Android / browser Back button support inside full-screen call room:
  // Pressing Back minimizes the call into a floating bar instead of trapping the user.
  useEffect(() => {
    if (!isCallOpen || minimized) return undefined;

    if (!pushedHistoryRef.current) {
      try {
        window.history.pushState({ ...(window.history.state || {}), ourspaceCallOverlay: true }, '');
        pushedHistoryRef.current = true;
      } catch {
        // ignore
      }
    }

    const handlePopState = () => {
      if (activeCallRef.current && !minimizedRef.current) {
        pushedHistoryRef.current = false;
        minimizedRef.current = true;
        setMinimized(true);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isCallOpen, minimized]);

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
        navigator.vibrate?.([350, 150, 350]);
      } catch {
        // ignore
      }
    }
    ringTimerRef.current = setInterval(() => {
      playRingChime(audioCtxRef);
      if (incomingCall && !activeCall) {
        try {
          navigator.vibrate?.([300, 150, 300]);
        } catch {
          // ignore
        }
      }
    }, 2600);
    return () => {
      if (ringTimerRef.current) clearInterval(ringTimerRef.current);
      ringTimerRef.current = null;
    };
  }, [incomingCall, activeCall]);

  const cleanupCall = useCallback(() => {
    callAttemptRef.current += 1;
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
    setSwitchingCam(false);
    minimizedRef.current = false;
    setMinimized(false);
    setConnState('new');
    setActiveCall(null);

    if (pushedHistoryRef.current) {
      pushedHistoryRef.current = false;
      try {
        if (window.history.state?.ourspaceCallOverlay) {
          window.history.back();
        }
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => () => cleanupCall(), [cleanupCall]);

  const handleMinimize = useCallback(() => {
    minimizedRef.current = true;
    setMinimized(true);
    if (pushedHistoryRef.current) {
      pushedHistoryRef.current = false;
      try {
        if (window.history.state?.ourspaceCallOverlay) {
          window.history.back();
        }
      } catch {
        // ignore
      }
    }
  }, []);

  const handleMaximize = useCallback(() => {
    setMinimized(false);
  }, []);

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
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream;
        remoteVideoRef.current.play?.().catch(() => {});
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream;
        remoteAudioRef.current.play?.().catch(() => {});
      }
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

  // Poll for incoming calls globally when logged in and not already in a call,
  // AND listen for instant Service Worker push wakeup messages.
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

    const handleSwMessage = (event) => {
      if (event.data?.type === 'INCOMING_CALL') {
        checkIncoming();
      }
    };

    checkIncoming();
    const timer = setInterval(checkIncoming, isVisible ? 2000 : 8000);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }
    return () => {
      cancelled = true;
      clearInterval(timer);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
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
      setMinimized(false);
      toast.info(tr('Already in a call', 'Sedang dalam panggilan'));
      return null;
    }

    const attemptId = ++callAttemptRef.current;

    try {
      const localStream = await getMedia(callType, 'user');
      if (callAttemptRef.current !== attemptId) {
        localStream.getTracks().forEach((t) => t.stop());
        return null;
      }

      localStreamRef.current = localStream;
      setFacing('user');
      setMuted(false);
      setCamOff(callType !== 'video');
      setMinimized(false);

      setActiveCall({
        id: null,
        role: 'caller',
        callType,
        partner,
        status: 'calling'
      });

      const iceServers = await fetchIceServers();
      if (callAttemptRef.current !== attemptId) {
        localStream.getTracks().forEach((t) => t.stop());
        return null;
      }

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
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
          remoteVideoRef.current.play?.().catch(() => {});
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
          remoteAudioRef.current.play?.().catch(() => {});
        }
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

      if (callAttemptRef.current !== attemptId) {
        pc.close();
        localStream.getTracks().forEach((t) => t.stop());
        return null;
      }

      const started = await apiPost('/api/calls/start', {
        callee_id: partner.id,
        call_type: callType,
        offer_sdp: JSON.stringify(offer)
      });
      const callId = started.call.id;

      // If caller cancelled while /api/calls/start was still in flight, end it immediately
      if (callAttemptRef.current !== attemptId) {
        apiPost(`/api/calls/${callId}/status`, { status: 'ended' }).catch(() => {});
        return null;
      }

      callIdRef = callId;
      setActiveCall((prev) => (prev ? { ...prev, id: callId } : prev));

      // Honest hint if partner doesn't have push notifications active on their phone
      const pi = started.push_info;
      if (pi && pi.mutedByPreference) {
        toast.info(tr('Partner muted chat notifications.', 'Notifikasi chat pasangan sedang dimatikan.'));
      } else if (pi && !pi.pending && pi.totalSubscriptions === 0) {
        toast.info(tr(
          'Calling in-app. Partner has not enabled push notifications yet.',
          'Memanggil di app. Pasangan belum mengaktifkan notifikasi di HP-nya.'
        ));
      }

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
    const attemptId = ++callAttemptRef.current;

    try {
      const localStream = await getMedia(inc.call_type, 'user');
      if (callAttemptRef.current !== attemptId) {
        localStream.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = localStream;
      setFacing('user');
      setMuted(false);
      setCamOff(inc.call_type !== 'video');
      setMinimized(false);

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
      if (callAttemptRef.current !== attemptId) {
        pc.close();
        localStream.getTracks().forEach((t) => t.stop());
        return;
      }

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

  // Reliable mobile-first camera flip:
  // Android locks camera hardware so the active video track MUST be stopped before opening the other lens.
  const switchCamera = async () => {
    if (switchingCam || !pcRef.current || !localStreamRef.current || activeCall?.callType !== 'video') return;
    const prevFacing = facing;
    const nextFacing = prevFacing === 'user' ? 'environment' : 'user';
    const pc = pcRef.current;
    const oldStream = localStreamRef.current;
    const oldVideoTracks = oldStream.getVideoTracks();
    const oldDeviceId = oldVideoTracks[0]?.getSettings?.()?.deviceId || null;

    setSwitchingCam(true);

    const tryOpenVideo = async (videoConstraint) => {
      return navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: false });
    };

    try {
      // 1. Release current camera hardware FIRST (critical for Android Chrome/Samsung/Xiaomi/Oppo)
      oldVideoTracks.forEach((t) => t.stop());

      let newVideoStream = null;
      // 2a. Strict exact facingMode
      try {
        newVideoStream = await tryOpenVideo({
          facingMode: { exact: nextFacing },
          width: { ideal: 640 },
          height: { ideal: 480 }
        });
      } catch {
        // 2b. Explicit deviceId switch (pick another videoinput lens)
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const cams = devices.filter((d) => d.kind === 'videoinput');
          const otherCam = cams.find((d) => d.deviceId && d.deviceId !== oldDeviceId);
          if (otherCam) {
            newVideoStream = await tryOpenVideo({
              deviceId: { exact: otherCam.deviceId },
              width: { ideal: 640 },
              height: { ideal: 480 }
            });
          }
        } catch {
          // continue to soft fallback
        }
      }

      // 2c. Soft facingMode fallback
      if (!newVideoStream) {
        newVideoStream = await tryOpenVideo({
          facingMode: nextFacing,
          width: { ideal: 640 },
          height: { ideal: 480 }
        });
      }

      const newTrack = newVideoStream.getVideoTracks()[0];
      if (!newTrack) throw new Error('No camera track returned');
      newTrack.enabled = true;

      // 3. Find video sender robustly (works even if sender.track was null)
      let videoSender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
      if (!videoSender && typeof pc.getTransceivers === 'function') {
        const tx = pc.getTransceivers().find(
          (t) => t.sender?.track?.kind === 'video' || t.receiver?.track?.kind === 'video'
        );
        videoSender = tx?.sender || null;
      }
      if (videoSender) {
        await videoSender.replaceTrack(newTrack);
      }

      // 4. Create a fresh MediaStream so iOS Safari & Android Chrome immediately repaint the PiP preview
      const combined = new MediaStream([
        ...oldStream.getAudioTracks(),
        newTrack
      ]);
      localStreamRef.current = combined;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = combined;
        localVideoRef.current.play?.().catch(() => {});
      }

      setCamOff(false);
      setFacing(nextFacing);
    } catch {
      // Recover previous lens so user doesn't get stuck with a dead black camera
      try {
        const recover = await tryOpenVideo({
          facingMode: prevFacing,
          width: { ideal: 640 },
          height: { ideal: 480 }
        });
        const recTrack = recover.getVideoTracks()[0];
        if (recTrack && pcRef.current) {
          const videoSender = pcRef.current.getSenders().find((s) => s.track && s.track.kind === 'video');
          if (videoSender) await videoSender.replaceTrack(recTrack);
          const recoveredStream = new MediaStream([...oldStream.getAudioTracks(), recTrack]);
          localStreamRef.current = recoveredStream;
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = recoveredStream;
            localVideoRef.current.play?.().catch(() => {});
          }
        }
      } catch {
        // non-fatal
      }
      toast.error(tr('Could not flip camera on this device.', 'Gagal membalik kamera di perangkat ini.'));
    } finally {
      setSwitchingCam(false);
    }
  };

  return (
    <CallContext.Provider value={{ startCall, endCall, activeCall, incomingCall }}>
      {children}

      {/* Always keep remote audio element mounted whenever there is an active call (even while minimized!) */}
      {activeCall && createPortal(
        <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />,
        document.body
      )}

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

      {/* Minimized Floating Call Bar (lets user go back & browse chat while staying on the call!) */}
      {activeCall && minimized && createPortal(
        <div
          onClick={handleMaximize}
          className="fixed top-3 left-3 right-3 max-w-md mx-auto z-[120] rounded-2xl bg-emerald-600/95 backdrop-blur-md border border-emerald-300/30 shadow-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer active:scale-[0.98] transition-transform"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full overflow-hidden bg-black/25 border border-white/25 shrink-0">
              {activeCall.partner?.avatar ? (
                <img src={getMediaUrl(activeCall.partner.avatar)} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-sm font-bold text-white">
                  {(activeCall.partner?.display_name || activeCall.partner?.username || '?').charAt(0).toUpperCase()}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">
                {activeCall.partner?.display_name || activeCall.partner?.username}
              </p>
              <p className="text-[10px] text-emerald-50 font-medium tabular-nums">
                {activeCall.status === 'calling' && tr('Calling… · Tap to return', 'Memanggil… · Ketuk untuk kembali')}
                {activeCall.status === 'connecting' && tr('Connecting… · Tap to return', 'Menghubungkan… · Ketuk untuk kembali')}
                {activeCall.status === 'connected' && `${formatDuration(elapsedSec)} · ${tr('Tap to return', 'Ketuk untuk kembali')}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleMaximize();
              }}
              className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center"
              aria-label={tr('Expand call', 'Buka layar panggilan')}
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                endCall('ended');
              }}
              className="w-8 h-8 rounded-full bg-rose-500 hover:bg-rose-400 text-white flex items-center justify-center"
              aria-label={tr('End call', 'Akhiri panggilan')}
            >
              <PhoneOff className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* Active / Outgoing In-App Call Screen */}
      {activeCall && !minimized && createPortal(
        <div className="fixed inset-0 z-[120] bg-[#09090b] flex flex-col justify-between overflow-hidden animate-fade-in">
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
              <div className="absolute top-16 right-4 z-10 w-24 h-36 sm:w-28 sm:h-40 rounded-2xl overflow-hidden border border-white/25 bg-zinc-900 shadow-2xl">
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

          {/* Top Info Bar with Back / Minimize button */}
          <div className="relative z-20 pt-safe px-4 pt-6 flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={handleMinimize}
              className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/20 text-white flex items-center justify-center active:scale-95 transition-all shrink-0"
              aria-label={tr('Back to chat (minimize call)', 'Kembali ke chat (kecilkan panggilan)')}
              title={tr('Back to chat', 'Kembali ke chat')}
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            <div className="text-center flex-1 min-w-0 px-2">
              <h2 className="text-lg sm:text-xl font-bold text-white drop-shadow truncate">
                {activeCall.partner?.display_name || activeCall.partner?.username}
              </h2>
              <p className="text-xs text-pink-200 font-medium mt-0.5 tabular-nums drop-shadow">
                {activeCall.status === 'calling' && tr('Calling…', 'Memanggil…')}
                {activeCall.status === 'connecting' && tr('Connecting…', 'Menghubungkan…')}
                {activeCall.status === 'connected' && formatDuration(elapsedSec)}
              </p>
              <p className="text-[10px] text-white/55 mt-0.5">
                {tr('Free · Direct In-App Call', 'Gratis · Langsung di Aplikasi')}
              </p>
            </div>

            <div className="w-10 shrink-0" />
          </div>

          {/* Bottom Controls */}
          <div className="relative z-20 pb-safe px-6 pb-10 flex items-center justify-center gap-4">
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
                  disabled={switchingCam}
                  className="w-12 h-12 flex items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/20 backdrop-blur-md transition-all disabled:opacity-50"
                  aria-label={tr('Flip camera', 'Balik kamera')}
                  title={tr('Flip camera', 'Balik kamera')}
                >
                  <RefreshCw className={`w-5 h-5 ${switchingCam ? 'animate-spin' : ''}`} />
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
