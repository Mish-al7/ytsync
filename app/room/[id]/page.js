import Room from './Room';

export default async function RoomPage({ params, searchParams }) {
  const { id } = await params;
  const { v } = await searchParams;
  return <Room roomId={id} initialVideo={typeof v === 'string' ? v : null} />;
}
