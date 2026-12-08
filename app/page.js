'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { parseVideoId, randomRoomId } from '../lib/youtube';
import {
  AmbientBackdrop,
  ArrowRightIcon,
  ChatIcon,
  FilmIcon,
  Logo,
  MicIcon,
  PlayIcon,
  SyncIcon,
} from '../components/ui';

export default function Home() {
  const router = useRouter();
  const [link, setLink] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  const createRoom = (e) => {
    e.preventDefault();
    let query = '';
    if (link.trim()) {
      const id = parseVideoId(link);
      if (!id) return setError('That does not look like a YouTube link.');
      query = `?v=${id}`;
    }
    router.push(`/room/${randomRoomId()}${query}`);
  };

  const joinRoom = (e) => {
    e.preventDefault();
    const raw = code.trim();
    const match = raw.match(/room\/([a-zA-Z0-9_-]{4,32})/) || raw.match(/^([a-zA-Z0-9_-]{4,32})$/);
    if (!match) return setError('Paste a room link or room code.');
    router.push(`/room/${match[1]}`);
  };

  return (
    <div className="home">
      <AmbientBackdrop />

      <header className="home-top">
        <Logo />
        <span className="top-tag">
          <span className="pulse-dot" aria-hidden="true" />
          No sign-up · Browser voice
        </span>
      </header>

      <main className="hero">
        <div className="hero-badge anim-up" style={{ '--d': '0ms' }}>
          <FilmIcon size={14} />
          <span>Midnight Screening Lounge</span>
        </div>

        <h1 className="anim-up" style={{ '--d': '70ms' }}>
          Watch YouTube{' '}
          <span className="hero-shimmer">together.</span>
        </h1>

        <p className="lead anim-up" style={{ '--d': '140ms' }}>
          Drop a link, open your private theater, and watch every second in lockstep — with live chat and crystal-clear browser voice.
        </p>

        <section className="launch-card anim-up" style={{ '--d': '210ms' }} aria-label="Start a watch party">
          <div className="launch-card-head">
            <span className="launch-title">Start a new room</span>
            <span className="launch-hint">Instant invite link</span>
          </div>
          <form className="start-form" onSubmit={createRoom}>
            <input
              className="field"
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                setError('');
              }}
              placeholder="Paste a YouTube link (optional)"
              aria-label="YouTube link"
            />
            <button type="submit" className="pill red cta-btn">
              <PlayIcon size={19} />
              <span>Start watching</span>
            </button>
          </form>
        </section>

        <form className="join-strip anim-up" style={{ '--d': '280ms' }} onSubmit={joinRoom}>
          <span className="join-label">Have an invite?</span>
          <div className="join-controls">
            <input
              className="field compact"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setError('');
              }}
              placeholder="Room link or code"
              aria-label="Room link or code"
            />
            <button type="submit" className="pill ghost">
              <span>Join room</span>
              <ArrowRightIcon size={16} />
            </button>
          </div>
        </form>

        {error && <p className="alert anim-up">{error}</p>}

        <div className="features">
          <article className="feature anim-up" style={{ '--d': '340ms' }}>
            <div className="feature-vis vis-sync" aria-hidden="true">
              <span className="vis-ring" />
              <span className="vis-ring delay" />
              <span className="feature-icon">
                <SyncIcon size={20} />
              </span>
            </div>
            <h3>Frame-tight sync</h3>
            <p>Play, pause, and scrub stay aligned to the server clock for everyone in the room.</p>
          </article>

          <article className="feature anim-up" style={{ '--d': '410ms' }}>
            <div className="feature-vis vis-chat" aria-hidden="true">
              <span className="mini-bubble b1" />
              <span className="mini-bubble b2" />
              <span className="feature-icon">
                <ChatIcon size={20} />
              </span>
            </div>
            <h3>Live theater chat</h3>
            <p>React in real time with animated messages and instant playback action toasts.</p>
          </article>

          <article className="feature anim-up" style={{ '--d': '480ms' }}>
            <div className="feature-vis vis-voice" aria-hidden="true">
              <span className="feature-icon">
                <MicIcon size={20} />
              </span>
              <span className="vis-bars">
                <span />
                <span />
                <span />
                <span />
              </span>
            </div>
            <h3>Drop-in voice</h3>
            <p>Talk naturally while you watch, directly over WebRTC without downloads.</p>
          </article>
        </div>
      </main>
    </div>
  );
}
