import { Suspense } from 'react';
import { RoomScreen } from '@/components/RoomScreen';
import { WaitingState } from '@/components/WaitingState';

async function Room({ params }: { params: PageProps<'/r/[roomId]'>['params'] }) {
  const { roomId } = await params;
  return <RoomScreen roomId={roomId} />;
}

export default function RoomPage(props: PageProps<'/r/[roomId]'>) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col px-5 pt-4 pb-16">
      <Suspense fallback={<WaitingState text="불러오는 중…" />}>
        <Room params={props.params} />
      </Suspense>
    </main>
  );
}
