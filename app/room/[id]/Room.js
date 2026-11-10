'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { io } from 'socket.io-client';
import { loadYouTubeApi, parseVideoId } from '../../../lib/youtube';
import { useVoice } from '../../../lib/useVoice';

// YT.PlayerState values
const PS = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };
const DRIFT_THRESHOLD = 1.0; // seconds before we re-seek a drifting viewer
const TICK_MS = 700;

const formatTime = (s) => {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

const PLAYER_ERRORS = {
  2: 'That video link is invalid.',
  5: 'This video cannot be played in the browser player.',
  100: 'Video not found (removed or private).',
  101: 'The owner of this video does not allow it to be played on other sites. Try another video.',
  150: 'The owner of this video does not allow it to be played on other sites. Try another video.',
};

async function syncClock(socket) {
  let best = null;
  for (let i = 0; i < 5; i++) {
    const t0 = Date.now();
    const serverTime = await new Promise((resolve) =>
      socket.timeout(3000).emit('time', (err, t) => resolve(err ? null : t)),
    );
    const t1 = Date.now();
    if (typeof serverTime !== 'number') continue;
    const rtt = t1 - t0;
    if (!best || rtt < best.rtt) best = { rtt, offset: serverTime - (t0 + t1) / 2 };
  }
  return best ? best.offset : 0;
}

export default function Room({ roomId, initialVideo }) {
  const [name, setName] = useState('');
  const [joined, setJoined] = useState(false);
  const [status, setStatus] = useState('connecting');
  const [error, setError] = useState('');
  const [playerError, setPlayerError] = useState('');
  const [socket, setSocket] = useState(null);
  const [ice, setIce] = useState([]);
  const [users, setUsers] = useState([]);
  const [chat, setChat] = useState([]);
  const [videoId, setVideoId] = useState(null);
  const [videoInput, setVideoInput] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [needsTap, setNeedsTap] = useState(false);
  const [toast, setToast] = useState(null);
  const [copied, setCopied] = useState(false);
  const [selfId, setSelfId] = useState(null);

  const containerRef = useRef(null);
  const playerRef = useRef(null);
  const chatEndRef = useRef(null);
  const nameRef = useRef('');
  const initialVideoRef = useRef(initialVideo);

  const voice = useVoice(socket, ice);

  useEffect(() => {
    try {
      setName(localStorage.getItem('wt:name') || '');
    } catch {
      // storage unavailable
    }
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: 'end' });
  }, [chat]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  // Socket + YouTube player + sync loop. Everything mutable lives in local
  // variables of this effect so the callbacks never see stale state.
  useEffect(() => {
    if (!joined) return undefined;
    let disposed = false;
    let player = null;
    let ready = false;
    let loadedVideo = null;
    let ignoreUntil = 0; // ignore player events caused by our own seek/play/pause
    let anchor = null; // last stable {t, pos} sample, for detecting user seeks
    let notPlayingSince = 0;
    let offset = 0; // server clock - local clock, ms
    let selfId = null;
    let room = null; // { videoId, playing, position, updatedAt }

    const s = io();
    setSocket(s);

    const serverNow = () => Date.now() + offset;
    const expected = (st) =>
      st.playing ? st.position + Math.max(0, serverNow() - st.updatedAt) / 1000 : st.position;
    const suppress = (ms = 1500) => {
      ignoreUntil = Date.now() + ms;
      anchor = null;
    };

    const sendControl = (action, position) => {
      if (!room?.videoId) return;
      room = {
        ...room,
        position,
        updatedAt: serverNow(),
        playing: action === 'play' ? true : action === 'pause' ? false : room.playing,
      };
      s.emit(action, { position });
    };

    // Make the local player match the room state.
    const apply = () => {
      if (!player || !ready || !room?.videoId) return;
      const target = expected(room);
      suppress();
      if (loadedVideo !== room.videoId) {
        loadedVideo = room.videoId;
        const opts = { videoId: room.videoId, startSeconds: target };
        if (room.playing) player.loadVideoById(opts);
        else player.cueVideoById(opts);
        return;
      }
      const ps = player.getPlayerState();
      if (!room.playing && (ps === PS.CUED || ps === PS.UNSTARTED)) {
        // seekTo() on a cued video would start playing it, so re-cue instead.
        player.cueVideoById({ videoId: room.videoId, startSeconds: target });
        return;
      }
      if (Math.abs((player.getCurrentTime() || 0) - target) > 0.5) player.seekTo(target, true);
      if (room.playing && ps !== PS.PLAYING && ps !== PS.BUFFERING) player.playVideo();
      else if (!room.playing && ps !== PS.PAUSED) player.pauseVideo();
    };

    // Turn the viewer's own clicks on the YouTube player into room actions.
    const onStateChange = (e) => {
      if (!room || Date.now() < ignoreUntil) return;
      if (e.data === PS.PLAYING && !room.playing) {
        sendControl('play', player.getCurrentTime());
      } else if (e.data === PS.PAUSED && room.playing && document.visibilityState === 'visible') {
        // (a phone pausing a background tab should not pause everyone)
        sendControl('pause', player.getCurrentTime());
      } else if (e.data === PS.ENDED && room.playing) {
        sendControl('pause', player.getDuration());
      }
    };

    const tick = () => {
      if (!player || !ready || !room?.videoId || loadedVideo !== room.videoId) return;
      const ps = player.getPlayerState();
      const cur = player.getCurrentTime() || 0;
      const now = Date.now();
      const target = expected(room);

      // Browsers can block autoplay; offer a button after a few seconds.
      if (room.playing && ps !== PS.PLAYING && ps !== PS.BUFFERING && ps !== PS.ENDED) {
        if (!notPlayingSince) notPlayingSince = now;
        setNeedsTap(now - notPlayingSince > 3000);
      } else {
        notPlayingSince = 0;
        setNeedsTap(false);
      }

      if (now < ignoreUntil) return;

      // Seek detection: the YouTube API has no "seeked" event, so look for a
      // jump in playback position that normal playback/buffering can't explain.
      if (ps === PS.PLAYING || ps === PS.PAUSED) {
        if (anchor) {
          const elapsed = ((now - anchor.t) / 1000) * (player.getPlaybackRate?.() || 1);
          const delta = cur - anchor.pos;
          const jumped = delta < -1 || delta > elapsed + 1.5;
          if (jumped && Math.abs(cur - target) > 1.5) {
            anchor = { t: now, pos: cur };
            sendControl('seek', cur);
            return;
          }
        }
        anchor = { t: now, pos: cur };
      }

      // Drift correction.
      if (room.playing && ps === PS.PLAYING && Math.abs(cur - target) > DRIFT_THRESHOLD) {
        suppress();
        player.seekTo(target, true);
      } else if (room.playing && [PS.PAUSED, PS.CUED, PS.UNSTARTED].includes(ps)) {
        suppress();
        player.playVideo();
      } else if (!room.playing && ps === PS.PLAYING) {
        suppress();
        player.pauseVideo();
      }
    };

    const describe = (st) => {
      switch (st.action) {
        case 'load':
          return `${st.byName} changed the video`;
        case 'play':
          return `${st.byName} pressed play`;
        case 'pause':
          return `${st.byName} paused`;
        case 'seek':
          return `${st.byName} skipped to ${formatTime(st.position)}`;
        default:
          return null;
      }
    };

    s.on('connect', async () => {
      setStatus('connecting');
      offset = await syncClock(s);
      if (disposed) return;
      s.emit('join', { roomId, name: nameRef.current }, (res) => {
        if (res?.error) {
          setError(res.error);
          setStatus('error');
          return;
        }
        selfId = res.self;
        setSelfId(res.self);
        setIce(res.ice);
        setUsers(res.users);
        setChat(res.chat);
        room = res.state;
        setVideoId(room.videoId);
        setStatus('connected');
        const wanted = parseVideoId(initialVideoRef.current);
        initialVideoRef.current = null;
        if (!room.videoId && wanted) s.emit('load', { videoId: wanted });
        apply();
      });
    });
    s.on('disconnect', () => setStatus('reconnecting'));
    s.on('connect_error', () => setStatus('reconnecting'));
    s.on('users', setUsers);
    s.on('chat', (msg) => setChat((c) => [...c.slice(-199), msg]));
    s.on('state', (st) => {
      room = st;
      setVideoId(st.videoId);
      if (st.action === 'load') setPlayerError('');
      if (st.by !== selfId) {
        setToast({ text: describe(st), key: Date.now() });
        apply();
      } else if (st.action === 'load') {
        apply();
      }
    });

    loadYouTubeApi().then((YT) => {
      if (disposed || !containerRef.current) return;
      const el = document.createElement('div');
      containerRef.current.replaceChildren(el);
      player = new YT.Player(el, {
        width: '100%',
        height: '100%',
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: () => {
            ready = true;
            playerRef.current = player;
            apply();
          },
          onStateChange,
          onError: (e) => setPlayerError(PLAYER_ERRORS[e.data] || 'This video could not be played.'),
        },
      });
    });

    const timer = setInterval(tick, TICK_MS);
    return () => {
      disposed = true;
      clearInterval(timer);
      s.disconnect();
      setSocket(null);
      try {
        player?.destroy();
      } catch {
        // player may not be ready yet
      }
      playerRef.current = null;
    };
  }, [joined, roomId]);

  const join = (e) => {
    e.preventDefault();
    const n = name.trim().slice(0, 30) || 'Guest';
    nameRef.current = n;
    try {
      localStorage.setItem('wt:name', n);
    } catch {
      // storage unavailable
    }
    setJoined(true);
  };

  const submitVideo = (e) => {
    e.preventDefault();
    const id = parseVideoId(videoInput);
    if (!id) {
      setPlayerError('That does not look like a YouTube link.');
      return;
    }
    socket?.emit('load', { videoId: id });
    setVideoInput('');
    setPlayerError('');
  };

  const sendChat = (e) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    socket?.emit('chat', text);
    setChatInput('');
  };

  const copyInvite = async () => {
    const url = `${window.location.origin}/room/${roomId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this invite link:', url);
    }
  };

  if (!joined) {
    return (
      <main className="gate">
        <form className="card" onSubmit={join}>
          <h1>Join the watch party</h1>
          <p className="muted">Room {roomId}</p>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            aria-label="Your name"
            maxLength={30}
            autoFocus
          />
          <button type="submit">Join</button>
        </form>
      </main>
    );
  }

  return (
    <div className="room">
      <header className="topbar">
        <Link href="/" className="brand">
          WatchTogether
        </Link>
        <span className={`status status-${status}`}>{status}</span>
        <button type="button" className="secondary" onClick={copyInvite}>
          {copied ? 'Link copied' : 'Copy invite link'}
        </button>
      </header>

      {error && <p className="error banner">{error}</p>}

      <div className="layout">
        <section className="stage">
          <div className="player-wrap">
            <div ref={containerRef} className="player" />
            {!videoId && (
              <div className="player-empty">Paste a YouTube link below to start watching together</div>
            )}
            {needsTap && (
              <button type="button" className="tap" onClick={() => playerRef.current?.playVideo()}>
                Tap to start playback
              </button>
            )}
            {toast?.text && (
              <div className="toast" key={toast.key}>
                {toast.text}
              </div>
            )}
          </div>
          <form className="row" onSubmit={submitVideo}>
            <input
              value={videoInput}
              onChange={(e) => setVideoInput(e.target.value)}
              placeholder="Paste a YouTube link to play it for everyone"
              aria-label="YouTube link"
            />
            <button type="submit">Play</button>
          </form>
          {playerError && <p className="error">{playerError}</p>}
        </section>

        <aside className="side">
          <div className="panel">
            <div className="panel-head">
              <h3>In this room ({users.length})</h3>
              <div className="voice-controls">
                {voice.voiceOn ? (
                  <>
                    <button type="button" className="secondary small" onClick={voice.toggleMute}>
                      {voice.muted ? 'Unmute' : 'Mute'}
                    </button>
                    <button type="button" className="danger small" onClick={voice.stop}>
                      Leave voice
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="small"
                    onClick={voice.start}
                    disabled={status !== 'connected'}
                  >
                    Join voice
                  </button>
                )}
              </div>
            </div>
            {voice.voiceError && <p className="error">{voice.voiceError}</p>}
            <ul className="people">
              {users.map((u) => (
                <li key={u.id}>
                  <span>
                    {u.name}
                    {u.id === selfId && <span className="muted"> (you)</span>}
                  </span>
                  {u.inVoice && <span className="badge">voice</span>}
                </li>
              ))}
            </ul>
          </div>

          <div className="panel chat">
            <h3>Chat</h3>
            <ul className="messages">
              {chat.map((m) =>
                m.system ? (
                  <li key={m.id} className="system">
                    {m.text}
                  </li>
                ) : (
                  <li key={m.id} className={m.from === selfId ? 'mine' : ''}>
                    <b>{m.name}</b> {m.text}
                  </li>
                ),
              )}
              <li ref={chatEndRef} aria-hidden="true" className="end" />
            </ul>
            <form className="row" onSubmit={sendChat}>
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Say something…"
                aria-label="Chat message"
                maxLength={500}
              />
              <button type="submit">Send</button>
            </form>
          </div>
        </aside>
      </div>
    </div>
  );
}
