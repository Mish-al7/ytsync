'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { io } from 'socket.io-client';
import { loadYouTubeApi, parseVideoId } from '../../../lib/youtube';
import { useVoice } from '../../../lib/useVoice';
import {
  AmbientBackdrop,
  ArrowRightIcon,
  Avatar,
  CallEndIcon,
  CheckIcon,
  Equalizer,
  FilmIcon,
  GroupIcon,
  LinkIcon,
  Logo,
  MicIcon,
  MicOffIcon,
  PlayIcon,
  SendIcon,
} from '../../../components/ui';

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
  const [videoMeta, setVideoMeta] = useState(null); // { videoId, title, author }

  const containerRef = useRef(null);
  const playerRef = useRef(null);
  const chatEndRef = useRef(null);
  const nameRef = useRef('');
  const initialVideoRef = useRef(initialVideo);

  const voice = useVoice(socket, ice);

  useEffect(() => {
    try {
      setName(localStorage.getItem('ytsync:name') || '');
    } catch {
      // storage unavailable
    }
  }, []);

  const meta = videoMeta?.videoId === videoId ? videoMeta : null;
  useEffect(() => {
    document.title = meta?.title ? `${meta.title} · ytsync` : 'ytsync';
  }, [meta?.title]);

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
    let lastTitle = null;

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

      // The player knows the title/channel, so no extra API call is needed.
      const data = player.getVideoData?.();
      if (data?.video_id === room.videoId && data.title && data.title !== lastTitle) {
        lastTitle = data.title;
        setVideoMeta({ videoId: data.video_id, title: data.title, author: data.author });
      }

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
    setName(n);
    try {
      localStorage.setItem('ytsync:name', n);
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
    const previewName = name.trim() || 'Guest';
    return (
      <main className="gate">
        <AmbientBackdrop />
        <div className="gate-spotlight" aria-hidden="true" />

        <form className="gate-card" onSubmit={join}>
          <div className="gate-top">
            <Logo />
            <span className="room-code-pill">ROOM · {roomId}</span>
          </div>

          <div className="gate-avatar-stage">
            <div className="gate-avatar-ring">
              <Avatar name={previewName} size={64} />
            </div>
            <span className="gate-preview-name">{previewName}</span>
          </div>

          <div className="gate-copy">
            <h1>Take your seat</h1>
            <p className="sub">Pick a display name your friends will recognize in the room.</p>
          </div>

          {initialVideo && (
            <div className="queued-badge">
              <FilmIcon size={14} />
              <span>Video queued &amp; ready to sync</span>
            </div>
          )}

          <input
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your display name"
            aria-label="Your name"
            maxLength={30}
            autoFocus
          />

          <button type="submit" className="pill red cta-btn">
            <span>Enter screening room</span>
            <ArrowRightIcon size={18} />
          </button>
        </form>

        <Link href="/" className="gate-back">
          ← Back to lobby
        </Link>
      </main>
    );
  }

  const statusLabel = { connected: 'Live', connecting: 'Connecting', reconnecting: 'Reconnecting', error: 'Error' }[status] || status;
  const inVoiceCount = users.filter((u) => u.inVoice).length;
  const chatMsgCount = chat.filter((m) => !m.system).length;

  return (
    <div className="app">
      <AmbientBackdrop />

      <header className="topbar">
        <div className="topbar-left">
          <Link href="/" className="logo-link" aria-label="ytsync home">
            <Logo />
          </Link>
          <span className="room-chip" title={`Room ${roomId}`}>
            {roomId}
          </span>
        </div>

        <form className="searchbar" onSubmit={submitVideo}>
          <input
            value={videoInput}
            onChange={(e) => setVideoInput(e.target.value)}
            placeholder="Paste a YouTube link to play for everyone..."
            aria-label="YouTube link"
          />
          <button type="submit" aria-label="Play for everyone" title="Play for everyone">
            <PlayIcon size={20} />
          </button>
        </form>

        <div className="topbar-right">
          <span className={`conn conn-${status}`} title={statusLabel}>
            <span className="dot" />
            <span className="conn-label">{statusLabel}</span>
          </span>
          <button type="button" className={`pill invite-btn${copied ? ' copied' : ''}`} onClick={copyInvite}>
            {copied ? <CheckIcon size={16} /> : <LinkIcon size={16} />}
            <span>{copied ? 'Copied' : 'Invite'}</span>
          </button>
        </div>
      </header>

      <main className="watch">
        <div className="primary">
          {error && <p className="alert">{error}</p>}

          <div className="player-stage">
            <div className="player-wrap">
              <div ref={containerRef} className="player" />
              {!videoId && (
                <div className="player-empty">
                  <div className="projector-rings" aria-hidden="true">
                    <span className="p-ring r1" />
                    <span className="p-ring r2" />
                    <span className="big-play">
                      <PlayIcon size={32} />
                    </span>
                  </div>
                  <h2>The screen is waiting</h2>
                  <p>Paste a YouTube link in the bar above and it queues up in sync for everyone.</p>
                </div>
              )}
              {needsTap && (
                <button type="button" className="pill red tap" onClick={() => playerRef.current?.playVideo()}>
                  <PlayIcon size={18} />
                  <span>Tap to start playback</span>
                </button>
              )}
              {toast?.text && (
                <div className="toast" key={toast.key}>
                  <span className="toast-dot" aria-hidden="true" />
                  <span>{toast.text}</span>
                </div>
              )}
            </div>
          </div>

          {playerError && <p className="alert">{playerError}</p>}

          <div className="video-header">
            <h1 className={`video-title${meta?.title ? '' : ' placeholder'}`}>
              {meta?.title || (videoId ? 'Loading video…' : 'Nothing playing yet')}
            </h1>

            <div className="meta-row">
              <div className="channel">
                {meta?.author ? (
                  <>
                    <Avatar name={meta.author} size={38} />
                    <div>
                      <div className="channel-name">{meta.author}</div>
                      <div className="channel-sub">Synced theater playback</div>
                    </div>
                  </>
                ) : (
                  <div className="channel-empty">
                    <FilmIcon size={16} />
                    <span>{videoId ? 'Fetching channel details…' : 'Queue a video above to begin'}</span>
                  </div>
                )}
              </div>

              <div className="actions">
                {voice.voiceOn ? (
                  <>
                    <button type="button" className={`pill${voice.muted ? '' : ' active'}`} onClick={voice.toggleMute}>
                      {voice.muted ? <MicOffIcon size={18} /> : <MicIcon size={18} />}
                      <span>{voice.muted ? 'Unmute' : 'Mic on'}</span>
                    </button>
                    <button type="button" className="pill danger" onClick={voice.stop}>
                      <CallEndIcon size={18} />
                      <span>Leave voice</span>
                    </button>
                  </>
                ) : (
                  <button type="button" className="pill primary voice-join" onClick={voice.start} disabled={status !== 'connected'}>
                    <MicIcon size={18} />
                    <span>Join voice</span>
                    {inVoiceCount > 0 && <span className="voice-count">{inVoiceCount}</span>}
                  </button>
                )}
              </div>
            </div>
          </div>

          <section className="audience-bar" aria-label="Viewers in room">
            <div className="audience-head">
              <div className="audience-title">
                <GroupIcon size={17} />
                <span>In the room</span>
              </div>
              <span className="viewer-count-badge">
                <span className="pulse-dot" aria-hidden="true" />
                {users.length} {users.length === 1 ? 'watching' : 'watching'}
              </span>
            </div>
            {voice.voiceError && <p className="voice-error">{voice.voiceError}</p>}
            <ul className="viewers">
              {users.map((u) => (
                <li
                  key={u.id}
                  className={`viewer-chip${u.inVoice ? ' in-voice-chip' : ''}${u.id === selfId ? ' is-self' : ''}`}
                >
                  <span className="viewer-avatar-wrap">
                    <Avatar name={u.name} size={26} />
                  </span>
                  <span className="viewer-name">{u.name}</span>
                  {u.id === selfId && <span className="you-tag">you</span>}
                  {u.inVoice && (
                    <span className="in-voice" title="In voice">
                      <Equalizer />
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="secondary">
          <section className="chatbox">
            <div className="chatbox-head">
              <div className="chatbox-title">
                <span className="chat-live-dot" aria-hidden="true" />
                <span>Live Chat</span>
              </div>
              <span className="chat-meta">
                {chatMsgCount > 0 ? `${chatMsgCount} ${chatMsgCount === 1 ? 'message' : 'messages'}` : 'Front row'}
              </span>
            </div>

            <ul className="messages">
              {chatMsgCount === 0 && (
                <li className="empty">
                  <div className="empty-art" aria-hidden="true">
                    <span className="empty-bubble eb-1" />
                    <span className="empty-bubble eb-2" />
                    <span className="empty-bubble eb-3" />
                  </div>
                  <p className="empty-title">Quiet in the front row…</p>
                  <p className="empty-sub">Say hi or drop a reaction when the scene hits.</p>
                </li>
              )}
              {chat.map((m) =>
                m.system ? (
                  <li key={m.id} className="system">
                    <span>{m.text}</span>
                  </li>
                ) : (
                  <li key={m.id} className={`msg-item${m.from === selfId ? ' mine' : ''}`}>
                    <Avatar name={m.name} size={26} />
                    <div className="msg-body">
                      <span className="msg-name">{m.name}</span>
                      <span className="msg-text">{m.text}</span>
                    </div>
                  </li>
                ),
              )}
              <li ref={chatEndRef} className="chat-anchor" aria-hidden="true" />
            </ul>

            <form className="chat-input" onSubmit={sendChat}>
              <div className="chat-composer">
                <Avatar name={name || 'Guest'} size={26} />
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Message the room..."
                  aria-label="Chat message"
                  maxLength={500}
                />
                <button
                  type="submit"
                  className={`send-btn${chatInput.trim() ? ' ready' : ''}`}
                  aria-label="Send"
                  disabled={!chatInput.trim()}
                >
                  <SendIcon size={16} />
                </button>
              </div>
            </form>
          </section>
        </aside>
      </main>
    </div>
  );
}
