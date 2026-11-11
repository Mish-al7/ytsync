'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { parseVideoId, randomRoomId } from '../lib/youtube';
import { ChatIcon, Logo, MicIcon, PlayIcon, SyncIcon } from '../components/ui';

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
      <header className="home-top">
        <Logo />
      </header>

      <main className="hero">
        <h1>
          Watch YouTube <span>together</span>
        </h1>
        <p className="lead">
          Paste a link, share the room, and everyone watches the same moment, with live chat and voice.
        </p>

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
          <button type="submit" className="pill red">
            <PlayIcon size={20} />
            Start watching
          </button>
        </form>

        <div className="divider">or join a friend</div>

        <form className="start-form" onSubmit={joinRoom}>
          <input
            className="field"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setError('');
            }}
            placeholder="Room link or code"
            aria-label="Room link or code"
          />
          <button type="submit" className="pill">
            Join room
          </button>
        </form>

        {error && <p className="alert">{error}</p>}

        <div className="features">
          <div className="feature">
            <SyncIcon />
            <h3>Perfect sync</h3>
            <p>Play, pause and skip for everyone at once.</p>
          </div>
          <div className="feature">
            <ChatIcon />
            <h3>Live chat</h3>
            <p>React to every moment as it happens.</p>
          </div>
          <div className="feature">
            <MicIcon />
            <h3>Voice</h3>
            <p>Talk while you watch, straight from the browser.</p>
          </div>
        </div>
      </main>
    </div>
  );
}
