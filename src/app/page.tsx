import { COPY } from '@/lib/copy';
import { CreateRoomForm } from '@/components/CreateRoomForm';

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-10">
      <header>
        <h1 className="text-3xl font-semibold">입장 번역기</h1>
        <p className="mt-1 opacity-70">{COPY.subtitle}</p>
      </header>
      <CreateRoomForm />
    </main>
  );
}
