'use client';

// Voice chat as a WebRTC mesh: every participant connects directly to every
// other participant. The server only relays the connection setup messages.
// Good for small rooms (~6-8 people); bigger rooms would need an SFU.

import { useCallback, useEffect, useRef, useState } from 'react';

const plainDescription = (d) => ({ type: d.type, sdp: d.sdp });

export function useVoice(socket, iceServers) {
  const [voiceOn, setVoiceOn] = useState(false);
  const [muted, setMuted] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const streamRef = useRef(null);
  const peersRef = useRef(new Map()); // peerId -> { pc, audio, pending }
  const iceRef = useRef(iceServers);
  iceRef.current = iceServers;

  const send = useCallback((to, data) => socket?.emit('voice:signal', { to, data }), [socket]);

  const closePeer = useCallback((id) => {
    const entry = peersRef.current.get(id);
    if (!entry) return;
    entry.pc.close();
    entry.audio.srcObject = null;
    entry.audio.remove();
    peersRef.current.delete(id);
  }, []);

  const teardown = useCallback(() => {
    for (const id of [...peersRef.current.keys()]) closePeer(id);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setVoiceOn(false);
    setMuted(false);
  }, [closePeer]);

  const createPeer = useCallback(
    (id) => {
      const pc = new RTCPeerConnection({ iceServers: iceRef.current || [] });
      const audio = document.createElement('audio');
      audio.autoplay = true;
      audio.playsInline = true;
      document.body.appendChild(audio);
      const entry = { pc, audio, pending: [] };
      peersRef.current.set(id, entry);

      const stream = streamRef.current;
      stream?.getTracks().forEach((t) => pc.addTrack(t, stream));
      pc.onicecandidate = (e) => {
        if (e.candidate) send(id, { candidate: e.candidate.toJSON() });
      };
      pc.ontrack = (e) => {
        audio.srcObject = e.streams[0] ?? new MediaStream([e.track]);
        audio.play().catch(() => {});
      };
      return entry;
    },
    [send],
  );

  const flushCandidates = async (entry) => {
    for (const c of entry.pending) await entry.pc.addIceCandidate(c).catch(() => {});
    entry.pending = [];
  };

  useEffect(() => {
    if (!socket) return undefined;

    const onSignal = async ({ from, data }) => {
      if (!streamRef.current || !data) return;
      try {
        let entry = peersRef.current.get(from);
        if (data.description?.type === 'offer') {
          if (entry) closePeer(from);
          entry = createPeer(from);
          await entry.pc.setRemoteDescription(data.description);
          await flushCandidates(entry);
          await entry.pc.setLocalDescription(await entry.pc.createAnswer());
          send(from, { description: plainDescription(entry.pc.localDescription) });
        } else if (data.description?.type === 'answer' && entry) {
          await entry.pc.setRemoteDescription(data.description);
          await flushCandidates(entry);
        } else if (data.candidate && entry) {
          if (entry.pc.remoteDescription) await entry.pc.addIceCandidate(data.candidate);
          else entry.pending.push(data.candidate);
        }
      } catch (err) {
        console.warn('voice signalling error', err);
      }
    };
    const onLeft = (id) => closePeer(id);
    const onDisconnect = () => teardown();

    socket.on('voice:signal', onSignal);
    socket.on('voice:left', onLeft);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('voice:signal', onSignal);
      socket.off('voice:left', onLeft);
      socket.off('disconnect', onDisconnect);
    };
  }, [socket, createPeer, closePeer, teardown, send]);

  useEffect(() => () => teardown(), [teardown]);

  const start = useCallback(async () => {
    if (!socket || streamRef.current) return;
    setVoiceError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError('Voice needs HTTPS (or localhost).');
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
    } catch {
      setVoiceError('Microphone permission was denied.');
      return;
    }
    streamRef.current = stream;
    setVoiceOn(true);
    setMuted(false);
    // The newcomer calls everyone already in voice.
    socket.emit('voice:join', async ({ peers }) => {
      for (const id of peers) {
        try {
          const entry = createPeer(id);
          await entry.pc.setLocalDescription(await entry.pc.createOffer());
          send(id, { description: plainDescription(entry.pc.localDescription) });
        } catch (err) {
          console.warn('voice call error', err);
        }
      }
    });
  }, [socket, createPeer, send]);

  const stop = useCallback(() => {
    socket?.emit('voice:leave');
    teardown();
  }, [socket, teardown]);

  const toggleMute = useCallback(() => {
    const track = streamRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMuted(!track.enabled);
  }, []);

  return { voiceOn, muted, voiceError, start, stop, toggleMute };
}
