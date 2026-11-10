// In-memory room state + Socket.IO event handlers.
// Nothing is persisted: a room lives while people are in it (plus a short grace period).
import crypto from 'node:crypto';

const ROOM_ID_RE = /^[a-zA-Z0-9_-]{4,32}$/;
const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const MAX_ROOMS = 1000;
const MAX_USERS_PER_ROOM = 20;
const MAX_CHAT_HISTORY = 100;
const EMPTY_ROOM_TTL_MS = 10 * 60 * 1000;

/** @type {Map<string, any>} */
const rooms = new Map();

function getOrCreateRoom(id) {
  let room = rooms.get(id);
  if (!room) {
    if (rooms.size >= MAX_ROOMS) return null;
    room = {
      id,
      videoId: null,
      playing: false,
      position: 0, // seconds, as of `updatedAt`
      updatedAt: Date.now(), // server clock, ms
      users: new Map(), // socketId -> { id, name }
      voice: new Set(), // socketIds currently in voice
      chat: [],
      deleteTimer: null,
    };
    rooms.set(id, room);
  }
  if (room.deleteTimer) {
    clearTimeout(room.deleteTimer);
    room.deleteTimer = null;
  }
  return room;
}

function currentPosition(room, now = Date.now()) {
  return room.playing ? room.position + (now - room.updatedAt) / 1000 : room.position;
}

function publicState(room) {
  return {
    videoId: room.videoId,
    playing: room.playing,
    position: room.position,
    updatedAt: room.updatedAt,
  };
}

function userList(room) {
  return [...room.users.values()].map((u) => ({ ...u, inVoice: room.voice.has(u.id) }));
}

function cleanName(raw) {
  const name = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
  return name || 'Guest';
}

function validPosition(x) {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0 && x < 1e6;
}

// ICE servers for WebRTC voice. With coturn's `use-auth-secret`, we hand out
// short-lived TURN credentials so the secret never leaves the server.
function iceServers(userId) {
  const list = [];
  const stun = process.env.STUN_URL ?? 'stun:stun.l.google.com:19302';
  if (stun) list.push({ urls: stun.split(',') });
  if (process.env.TURN_URL && process.env.TURN_SECRET) {
    const expiry = Math.floor(Date.now() / 1000) + 12 * 3600;
    const username = `${expiry}:${userId}`;
    const credential = crypto
      .createHmac('sha1', process.env.TURN_SECRET)
      .update(username)
      .digest('base64');
    list.push({ urls: process.env.TURN_URL.split(','), username, credential });
  }
  return list;
}

function rateLimiter(max, windowMs) {
  let count = 0;
  let start = Date.now();
  return () => {
    const now = Date.now();
    if (now - start > windowMs) {
      start = now;
      count = 0;
    }
    count += 1;
    return count > max;
  };
}

export function setupRooms(io) {
  io.on('connection', (socket) => {
    let room = null;
    let name = 'Guest';
    const chatLimited = rateLimiter(8, 5000);
    const controlLimited = rateLimiter(20, 5000);

    const pushChat = (msg) => {
      room.chat.push(msg);
      if (room.chat.length > MAX_CHAT_HISTORY) room.chat.shift();
      io.to(room.id).emit('chat', msg);
    };
    const system = (text) =>
      pushChat({ id: crypto.randomUUID(), system: true, text, ts: Date.now() });

    // Clock sync: the client measures round-trip time and estimates the offset.
    socket.on('time', (ack) => {
      if (typeof ack === 'function') ack(Date.now());
    });

    socket.on('join', (payload, ack) => {
      if (typeof ack !== 'function') return;
      if (room) return ack({ error: 'Already joined' });
      const roomId = String(payload?.roomId ?? '');
      if (!ROOM_ID_RE.test(roomId)) return ack({ error: 'Invalid room link' });
      const r = getOrCreateRoom(roomId);
      if (!r) return ack({ error: 'Server is busy, try again later' });
      if (r.users.size >= MAX_USERS_PER_ROOM) return ack({ error: 'Room is full' });

      room = r;
      name = cleanName(payload?.name);
      room.users.set(socket.id, { id: socket.id, name });
      socket.join(room.id);

      ack({
        self: socket.id,
        state: publicState(room),
        users: userList(room),
        chat: room.chat,
        ice: iceServers(socket.id),
      });
      socket.to(room.id).emit('users', userList(room));
      system(`${name} joined`);
    });

    const control = (action, payload) => {
      if (!room || controlLimited()) return;
      if (action === 'load') {
        const videoId = String(payload?.videoId ?? '');
        if (!VIDEO_ID_RE.test(videoId)) return;
        room.videoId = videoId;
        room.position = 0;
        room.playing = true;
      } else {
        if (!room.videoId) return;
        const position = payload?.position;
        if (!validPosition(position)) return;
        room.position = position;
        if (action === 'play') room.playing = true;
        if (action === 'pause') room.playing = false;
      }
      room.updatedAt = Date.now();
      io.to(room.id).emit('state', { ...publicState(room), action, by: socket.id, byName: name });
    };
    for (const action of ['load', 'play', 'pause', 'seek']) {
      socket.on(action, (payload) => control(action, payload));
    }

    socket.on('chat', (raw) => {
      if (!room || chatLimited()) return;
      const text = String(raw ?? '').trim().slice(0, 500);
      if (!text) return;
      pushChat({ id: crypto.randomUUID(), from: socket.id, name, text, ts: Date.now() });
    });

    // --- Voice (WebRTC signalling only; audio flows peer-to-peer) ---
    socket.on('voice:join', (ack) => {
      if (!room || typeof ack !== 'function') return;
      const peers = [...room.voice].filter((id) => id !== socket.id);
      room.voice.add(socket.id);
      ack({ peers });
      io.to(room.id).emit('users', userList(room));
    });

    const leaveVoice = () => {
      if (room && room.voice.delete(socket.id)) {
        socket.to(room.id).emit('voice:left', socket.id);
        io.to(room.id).emit('users', userList(room));
      }
    };
    socket.on('voice:leave', leaveVoice);

    socket.on('voice:signal', (msg) => {
      if (!room || !room.voice.has(socket.id)) return;
      const to = String(msg?.to ?? '');
      if (!room.voice.has(to) || typeof msg?.data !== 'object') return;
      io.to(to).emit('voice:signal', { from: socket.id, data: msg.data });
    });

    socket.on('disconnect', () => {
      if (!room) return;
      leaveVoice();
      room.users.delete(socket.id);
      io.to(room.id).emit('users', userList(room));
      system(`${name} left`);
      if (room.users.size === 0) {
        room.position = currentPosition(room);
        room.playing = false;
        room.updatedAt = Date.now();
        const id = room.id;
        room.deleteTimer = setTimeout(() => rooms.delete(id), EMPTY_ROOM_TTL_MS);
      }
    });
  });
}
