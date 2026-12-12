import { Suspense } from 'react';
import { RoomScreen } from '@/components/RoomScreen';

async function Room({ params }: { params: PageProps<'/r/[roomId]'>['params'] }) {
  const { roomId } = await params;
  return <RoomScreen roomId={roomId} />;
}

export default function RoomPage(props: PageProps<'/r/[roomId]'>) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-10">
      <Suspense fallback={<p role="status">불러오는 중…</p>}>
        <Room params={props.params} />
      </Suspense>
    </main>
  );
}
