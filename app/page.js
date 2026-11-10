'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { parseVideoId, randomRoomId } from '../lib/youtube';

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
    <main className="home">
      <h1>WatchTogether</h1>
      <p className="muted">Watch YouTube in sync with friends. Chat and talk while you watch.</p>

      <form className="card" onSubmit={createRoom}>
        <h2>Start a room</h2>
        <input
          value={link}
          onChange={(e) => {
            setLink(e.target.value);
            setError('');
          }}
          placeholder="YouTube link (optional)"
          aria-label="YouTube link"
        />
        <button type="submit">Create room</button>
      </form>

      <form className="card" onSubmit={joinRoom}>
        <h2>Join a room</h2>
        <input
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setError('');
          }}
          placeholder="Room link or code"
          aria-label="Room link or code"
        />
        <button type="submit" className="secondary">
          Join
        </button>
      </form>

      {error && <p className="error">{error}</p>}
    </main>
  );
}
