# WatchTogether

Watch YouTube videos in sync with friends, with live chat and voice. Free and self-hosted.
It uses no paid APIs and needs no API keys.

## How it works

- **Video:** every viewer's browser plays the video straight from YouTube through the
  IFrame Player API. The server only relays small "play / pause / seek / which video"
  messages, so video bandwidth never touches your server.
- **Sync:** the server keeps each room's state (video, playing, position, timestamp).
  Clients estimate the server clock offset and re-seek if they drift more than 1 second.
- **Chat:** over the same Socket.IO connection.
- **Voice:** WebRTC peer-to-peer mesh. The server only relays connection setup.
  Works well up to about 6–8 people in voice per room.
- **No database:** rooms live in memory and are removed 10 minutes after the last person leaves.

## Run locally

Requires Node.js 20 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. For production:

```bash
npm run build
```

```bash
npm start
```

## Deploy (free)

Needs a long-running server, so serverless hosts like Vercel won't work.
An Oracle Cloud "Always Free" VM (or any small VPS) is enough.

1. Install Node.js, copy the project, then `npm install && npm run build`.
2. Keep it running with a process manager, e.g. `npx pm2 start "npm start" --name watchtogether`.
3. Put **Caddy** in front for free automatic HTTPS (the microphone only works over HTTPS):

   ```
   your-domain.com {
       reverse_proxy localhost:3000
   }
   ```

4. Open ports 80 and 443 in the VM firewall and the cloud security list.

### TURN server for voice (recommended)

On mobile networks (Jio, Airtel, …) direct peer-to-peer connections often fail, so voice
needs a relay. Run **coturn** on the same VM:

```
# /etc/turnserver.conf
listening-port=3478
fingerprint
use-auth-secret
static-auth-secret=CHANGE_ME_LONG_RANDOM_STRING
realm=your-domain.com
```

Open UDP/TCP port 3478 and UDP ports 49152–65535, then start the app with:

```bash
TURN_URL="turn:your-domain.com:3478" TURN_SECRET="CHANGE_ME_LONG_RANDOM_STRING" npm start
```

The server hands out short-lived TURN credentials, so the secret never reaches browsers.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `STUN_URL` | `stun:stun.l.google.com:19302` | STUN server(s), comma-separated. Set to empty to disable. |
| `TURN_URL` | none | TURN server URL(s), comma-separated |
| `TURN_SECRET` | none | coturn `static-auth-secret` |

## Known limits

- Ads play separately for each viewer; playback re-syncs automatically when the ad ends.
- Some videos have embedding disabled by their owner and can't be played.
- Phones may block autoplay; a "Tap to start playback" button appears when that happens.
- Anyone in a room can control playback. There is no host or admin role yet.
- Use headphones in voice so the video sound doesn't echo into your mic.
