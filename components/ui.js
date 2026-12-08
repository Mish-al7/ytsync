// Small shared UI pieces: logo, avatar, icons, and decorative cinema primitives.

const Svg = ({ d, size = 20, ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...rest}>
    <path d={d} />
  </svg>
);

export const LinkIcon = (p) => (
  <Svg
    {...p}
    d="M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z"
  />
);
export const MicIcon = (p) => (
  <Svg
    {...p}
    d="M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"
  />
);
export const MicOffIcon = (p) => (
  <Svg
    {...p}
    d="M19 11h-1.7c0 .74-.16 1.43-.43 2.05l1.23 1.23c.56-.98.9-2.09.9-3.28zm-4.02.17c0-.06.02-.11.02-.17V5c0-1.66-1.34-3-3-3S9 3.34 9 5v.18l5.98 5.99zM4.27 3L3 4.27l6.01 6.01V11c0 1.66 1.33 3 2.99 3 .22 0 .44-.03.65-.08l1.66 1.66c-.71.33-1.5.52-2.31.52-2.76 0-5.3-2.1-5.3-5.1H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c.91-.13 1.77-.45 2.54-.9L19.73 21 21 19.73 4.27 3z"
  />
);
export const CallEndIcon = (p) => (
  <Svg
    {...p}
    d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08c-.18-.17-.29-.42-.29-.7 0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.71l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28-.79-.74-1.69-1.36-2.67-1.85-.33-.16-.56-.5-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z"
  />
);
export const SendIcon = (p) => <Svg {...p} d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />;
export const PlayIcon = (p) => <Svg {...p} d="M8 5v14l11-7z" />;
export const CheckIcon = (p) => (
  <Svg {...p} d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
);
export const SyncIcon = (p) => (
  <Svg
    {...p}
    d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z"
  />
);
export const ChatIcon = (p) => (
  <Svg
    {...p}
    d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z"
  />
);
export const GroupIcon = (p) => (
  <Svg
    {...p}
    d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"
  />
);
export const ArrowRightIcon = (p) => (
  <Svg {...p} d="M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z" />
);
export const FilmIcon = (p) => (
  <Svg
    {...p}
    d="M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z"
  />
);

export function Logo() {
  return (
    <span className="logo">
      <span className="logo-mark" aria-hidden="true">
        <svg width="30" height="30" viewBox="0 0 32 32">
          <defs>
            <linearGradient id="yts-logo-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ff3366" />
              <stop offset="55%" stopColor="#ff6b4a" />
              <stop offset="100%" stopColor="#8b5cf6" />
            </linearGradient>
          </defs>
          <rect width="32" height="32" rx="9" fill="url(#yts-logo-grad)" />
          <path d="M9.5 10.2v11.6l8.8-5.8z" fill="#fff" opacity="0.48" />
          <path d="M14.5 10.2v11.6l8.8-5.8z" fill="#fff" />
        </svg>
      </span>
      <span className="logo-text">
        yt<span className="logo-accent">sync</span>
      </span>
    </span>
  );
}

export function hashHue(text) {
  let h = 0;
  for (const ch of String(text)) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}

export function Avatar({ name, size = 24, className = '' }) {
  const label = String(name || '?').trim();
  const hue = hashHue(label);
  const hue2 = (hue + 38) % 360;
  return (
    <span
      className={`avatar${className ? ` ${className}` : ''}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.44),
        background: `linear-gradient(135deg, hsl(${hue} 74% 52%), hsl(${hue2} 72% 40%))`,
        '--avatar-hue': hue,
      }}
      aria-hidden="true"
    >
      {[...label][0]?.toUpperCase() || '?'}
    </span>
  );
}

export function Equalizer() {
  return (
    <span className="eq" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

export function AmbientBackdrop() {
  return (
    <div className="ambient-bg" aria-hidden="true">
      <div className="ambient-orb orb-rose" />
      <div className="ambient-orb orb-violet" />
      <div className="ambient-orb orb-teal" />
      <div className="ambient-grid" />
      <div className="ambient-grain" />
    </div>
  );
}
