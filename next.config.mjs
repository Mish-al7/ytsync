/** @type {import('next').NextConfig} */
const nextConfig = {
  // Strict mode double-mounts effects in dev, which would make every visitor
  // join and leave the room twice.
  reactStrictMode: false,
};

export default nextConfig;
