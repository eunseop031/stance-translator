import { actionSchema, createRoomSchema, type Action } from '@/domain/actions';
import { DomainError } from '@/domain/errors';
import {
  approveDraft,
  createRoom,
  currentDraftOf,
  declineClarification,
  isExpired,
  joinRoom,
  markPendingFailed,
  otherSide,
  profileDecided,
  recordPendingResult,
  recordStanceResult,
  recordQuestionResult,
  recordSupplementResult,
  requireParticipant,
  savePendingStance,
  sendClarification,
  discardClarification,
  setSharedWant,
  skipProfile,
  submitProfile,
} from '@/domain/transitions';
import type { Room, Side, TranslateResult } from '@/domain/types';
import { viewFor, type RoomView } from '@/domain/view';
import { toPromptHierarchy } from '@/lib/ai/prompts';
import { AiUnavailableError, type AiClient, type TranslateInput } from '@/lib/ai/types';
import type { RoomStore, StoredRoom } from './store/types';

export interface Deps {
  store: RoomStore;
  ai: AiClient;
  notify: (roomId: string) => Promise<void>;
  /** 응답을 보낸 뒤에 돌릴 일. 서비스 안에서는 later()로만 부른다. */
  defer: (task: () => Promise<void>) => void;
  now: () => Date;
  newId: () => string;
  newToken: () => string;
}

export type ServiceErrorCode =
  | 'not_found'
  | 'forbidden'
  | 'room_full'
  | 'invalid_input'
  | 'invalid_state'
  | 'ai_unavailable';
export type ServiceErrorStatus = 404 | 403 | 409 | 400 | 503;

export class ServiceError extends Error {
  constructor(
    public code: ServiceErrorCode,
    public status: ServiceErrorStatus,
  ) {
    super(code);
    this.name = 'ServiceError';
  }
}

const STATUS: Record<ServiceErrorCode, ServiceErrorStatus> = {
  not_found: 404,
  forbidden: 403,
  room_full: 409,
  invalid_input: 400,
  invalid_state: 409,
  ai_unavailable: 503,
};

const fail = (code: ServiceErrorCode) => new ServiceError(code, STATUS[code]);

/** 버전 충돌 시 다시 불러와 전이만 재적용하는 최대 횟수. */
const MAX_SAVE_ATTEMPTS = 3;

/** AI 호출 전 사전 검증에 쓰는 자리표시 결과. 저장되지 않는다. */
const PLACEHOLDER_RESULT: TranslateResult = { safety: 'ok', translation: { text: '', changes: [] } };

type RecordResult = typeof recordStanceResult;
type TranslateAction = Extract<Action, { type: 'submitStance' | 'submitSupplement' | 'retranslate' }>;

/** AI 번역을 거쳐 기록할 작업: 어느 전이로, 어떤 원문으로. */
interface TranslationJob {
  record: RecordResult;
  original: string;
  previousTranslation: string | null;
}

function planTranslation(room: Room, side: Side, action: TranslateAction): TranslationJob {
  switch (action.type) {
    case 'submitStance':
      return { record: recordStanceResult, original: action.text, previousTranslation: null };
    case 'submitSupplement':
      return { record: recordSupplementResult, original: action.text, previousTranslation: null };
    case 'retranslate': {
      const draft = currentDraftOf(room, side);
      if (!draft) throw new DomainError('invalid_state', '다시 번역할 초안이 없어요');
      return {
        // writing이면 입장, delivered면 검토 중인 보충 설명
        record: room.phase === 'writing' ? recordStanceResult : recordSupplementResult,
        original: draft.original,
        previousTranslation: draft.translation.text,
      };
    }
  }
}

function sideOf(room: Room, token: string): Side {
  if (token && room.participants.A.token === token) return 'A';
  if (token && room.participants.B?.token === token) return 'B';
  throw fail('forbidden');
}

/** DomainError·AiUnavailableError를 ServiceError로 바꾼다. 그 밖의 오류는 그대로 던진다. */
async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof DomainError) throw fail(e.code);
    if (e instanceof AiUnavailableError) throw fail('ai_unavailable');
    throw e;
  }
}

export function createRoomService(deps: Deps) {
  const { store, ai } = deps;

  async function load(roomId: string): Promise<StoredRoom> {
    const stored = await store.get(roomId);
    if (!stored) throw fail('not_found');
    if (isExpired(stored.room, deps.now())) {
      await store.remove(roomId);
      throw fail('not_found');
    }
    return stored;
  }

  /** 응답 뒤로 미룬다. 실패해도 밖으로 던지지 않고 기록만 남긴다. */
  function later(label: string, task: () => Promise<void>): void {
    deps.defer(async () => {
      try {
        await task();
      } catch (e) {
        console.error(`[room-service] ${label} 실패`, e);
      }
    });
  }

  /** 최신 방을 불러와 전이를 적용하고 버전 검사로 저장한다. 충돌이면 다시 불러와 재적용한다. */
  async function mutate(roomId: string, apply: (room: Room) => Room): Promise<{ before: Room; after: Room }> {
    for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt++) {
      const { room, version } = await load(roomId);
      const after = apply(room);
      if (await store.update(roomId, version, after)) {
        later('알림', () => deps.notify(roomId));
        return { before: room, after };
      }
    }
    throw fail('invalid_state');
  }

  async function translateAndRecord(roomId: string, room: Room, side: Side, action: TranslateAction): Promise<Room> {
    const job = planTranslation(room, side, action);
    // 사전 검증: 단계가 맞지 않으면 AI를 부르기 전에 DomainError로 끝난다
    job.record(room, side, job.original, PLACEHOLDER_RESULT);

    const recipient = requireParticipant(room, otherSide(side));
    const mine = requireParticipant(room, side);
    if (action.type === 'submitStance' && mine.pendingOriginal && !mine.pendingFailed && profileDecided(recipient)) {
      throw new DomainError('invalid_state', '이미 번역 중이에요');
    }
    if (!profileDecided(recipient)) {
      if (action.type !== 'submitStance') throw new DomainError('invalid_state', '상대 프로필이 없어요');
      // 상대 프로필을 기다리는 원문으로 저장하고, 상대가 정해지면 응답 뒤에 번역한다
      const { after } = await mutate(roomId, (latest) => savePendingStance(latest, side, job.original));
      schedulePending(roomId, after);
      return after;
    }
    const c = recipient.clarification;
    const input = buildInput(room, side, job.original, {
      previousTranslation: job.previousTranslation,
      clarification: job.record === recordSupplementResult && c ? { phrase: c.phrase, question: c.translatedQuestion } : null,
    });
    const result = await ai.translate(input);

    const { after } = await mutate(roomId, (latest) =>
      job.record(latest, side, job.original, result),
    );
    return after;
  }

  function buildInput(room: Room, side: Side, original: string, extra: Partial<TranslateInput> = {}): TranslateInput {
    const recipient = requireParticipant(room, otherSide(side));
    return {
      original,
      recipientProfile: recipient.profile === 'skipped' ? null : recipient.profile,
      relationship: room.relationship,
      hierarchy: toPromptHierarchy(room.hierarchy, side),
      previousTranslation: null,
      questionAbout: null,
      clarification: null,
      ...extra,
    };
  }

  /** 질문을 원래 글쓴이를 위해 번역해 초안으로 저장한다. 보내기는 따로 확인을 받는다. */
  async function draftClarification(roomId: string, room: Room, side: Side, phrase: string, question: string): Promise<Room> {
    // 사전 검증: 단계·구절·질문이 맞지 않으면 AI를 부르기 전에 DomainError로 끝난다
    recordQuestionResult(room, side, phrase, question, PLACEHOLDER_RESULT);
    const result = await ai.translate(buildInput(room, side, question, { questionAbout: phrase }));
    const { after } = await mutate(roomId, (latest) => recordQuestionResult(latest, side, phrase, question, result));
    return after;
  }

  /** 저장된 방에서 번역을 기다리는 쪽마다 응답 뒤 번역을 예약한다. */
  function schedulePending(roomId: string, room: Room): void {
    for (const side of ['A', 'B'] as const) {
      const me = room.participants[side];
      if (me?.pendingOriginal && !me.pendingFailed && profileDecided(room.participants[otherSide(side)])) {
        later('기다리던 원문 번역', () => translatePending(roomId, side));
      }
    }
  }

  async function translatePending(roomId: string, side: Side): Promise<void> {
    // 어떤 이유로든 번역이 조용히 끝나면 양쪽이 24시간 막히므로, 처음 불러오기부터 실패 표시 대상에 넣는다
    let original: string | undefined;
    // 실패 표시는 최선을 다하되, 저장마저 실패하면 삼키지 않고 기록만 남긴다(원래 오류는 호출한 쪽이 처리)
    const markFailed = async () => {
      try {
        await mutate(roomId, (latest) =>
          markPendingFailed(latest, side, original ?? latest.participants[side]?.pendingOriginal ?? ''),
        );
      } catch (e) {
        if (e instanceof DomainError) return; // 그 사이 번역이 끝났거나 원문이 바뀌었다
        console.error('[room-service] 번역 실패 표시 저장 실패', roomId, side, e);
      }
    };
    try {
      const { room } = await load(roomId);
      const me = room.participants[side];
      original = me?.pendingOriginal ?? undefined;
      if (!me || !original || me.pendingFailed || !profileDecided(room.participants[otherSide(side)])) return;
      const result = await ai.translate(buildInput(room, side, original));
      await mutate(roomId, (latest) => recordPendingResult(latest, side, original!, result));
    } catch (e) {
      if (e instanceof AiUnavailableError) {
        await markFailed();
        return;
      }
      if (!(e instanceof DomainError)) await markFailed();
      throw e;
    }
  }

  async function decideProfile(roomId: string, fn: (r: Room) => Room): Promise<Room> {
    const { after } = await mutate(roomId, fn);
    schedulePending(roomId, after);
    return after;
  }

  /** 두 승인된 번역문만으로 공통점을 구해 저장한다. 어떤 실패든 공통점 없이 넘어간다. */
  async function addSharedWant(roomId: string, delivered: Room): Promise<Room> {
    try {
      const fromA = delivered.participants.A.stance;
      const fromB = delivered.participants.B?.stance;
      if (!fromA || !fromB) return delivered;
      const text = await ai.sharedWant({
        translationFromA: fromA.translation.text,
        translationFromB: fromB.translation.text,
        relationship: delivered.relationship,
      });
      return (await mutate(roomId, (latest) => setSharedWant(latest, text))).after;
    } catch (e) {
      console.error('[room-service] 공통점 생성 실패', roomId, e);
      return delivered;
    }
  }

  async function approve(roomId: string, side: Side): Promise<Room> {
    const { before, after } = await mutate(roomId, (r) => approveDraft(r, side));
    if (before.phase === 'writing' && after.phase === 'delivered') return addSharedWant(roomId, after);
    return after;
  }

  async function perform(roomId: string, room: Room, side: Side, action: Action): Promise<Room> {
    const apply = async (fn: (r: Room) => Room) => (await mutate(roomId, fn)).after;
    switch (action.type) {
      case 'submitProfile':
        return decideProfile(roomId, (r) => submitProfile(r, side, { hurtBy: action.hurtBy, hearWell: action.hearWell }));
      case 'skipProfile':
        return decideProfile(roomId, (r) => skipProfile(r, side));
      case 'submitStance':
      case 'submitSupplement':
      case 'retranslate':
        return translateAndRecord(roomId, room, side, action);
      case 'approve':
        return approve(roomId, side);
      case 'draftClarification':
        return draftClarification(roomId, room, side, action.phrase, action.question);
      case 'sendClarification':
        return apply((r) => sendClarification(r, side));
      case 'discardClarification':
        return apply((r) => discardClarification(r, side));
      case 'declineClarification':
        return apply((r) => declineClarification(r, side));
    }
  }

  return {
    create(input: unknown): Promise<{ roomId: string; token: string }> {
      return guard(async () => {
        const parsed = createRoomSchema.safeParse(input);
        if (!parsed.success) throw fail('invalid_input');
        const now = deps.now();
        later('만료된 방 정리', async () => {
          await store.removeExpired(now);
        });
        const roomId = deps.newId();
        const token = deps.newToken();
        const room = createRoom({ id: roomId, now, tokenA: token, ...parsed.data });
        await store.insert(room);
        return { roomId, token };
      });
    },

    join(roomId: string): Promise<{ token: string }> {
      return guard(async () => {
        const token = deps.newToken();
        await mutate(roomId, (r) => joinRoom(r, token));
        return { token };
      });
    },

    view(roomId: string, token: string): Promise<RoomView> {
      return guard(async () => {
        const { room } = await load(roomId);
        return viewFor(room, sideOf(room, token));
      });
    },

    act(roomId: string, token: string, body: unknown): Promise<RoomView> {
      return guard(async () => {
        const { room } = await load(roomId);
        const side = sideOf(room, token);
        const parsed = actionSchema.safeParse(body);
        if (!parsed.success) throw fail('invalid_input');
        const final = await perform(roomId, room, side, parsed.data);
        return viewFor(final, side);
      });
    },
  };
}

export type RoomService = ReturnType<typeof createRoomService>;
