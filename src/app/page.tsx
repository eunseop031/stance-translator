import { COPY } from '@/lib/copy';
import { CreateRoomForm } from '@/components/CreateRoomForm';
import { eyebrow } from '@/components/ui';

const STEPS = [
  '방을 만들고 초대 링크를 보내요',
  '각자 상처받는 말과 잘 들리는 말을 적어요',
  '각자 입장을 쓰면 AI가 상대에게 들리는 말로 옮기고, 무엇을 왜 바꿨는지 보여 줘요',
  '둘 다 승인하면 서로에게 전해져요',
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-10 px-5 pt-2 pb-16">
      <header className="flex flex-col gap-3">
        <h1 className="font-serif text-[34px] font-medium leading-tight tracking-[-0.02em] text-ink">{COPY.subtitle}</h1>
        <p className="text-body">
          다툰 두 사람이 각자 쓴 입장을, 받는 사람에게 들리는 말로 옮겨 전해요. 말은 보내는 사람과 받는 사람 둘 다
          동의해야만 건너가요.
        </p>
      </header>
      <CreateRoomForm />
      <section aria-labelledby="how" className="flex flex-col gap-4 border-t border-hairline pt-8">
        <h2 id="how" className={eyebrow}>
          이렇게 진행돼요
        </h2>
        <ol className="flex flex-col gap-4">
          {STEPS.map((s, i) => (
            <li key={s} className="flex gap-3">
              <span
                aria-hidden
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-card font-serif text-[13px] font-medium text-ink"
              >
                {i + 1}
              </span>
              <span className="text-[15px] leading-relaxed text-body">{s}</span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
