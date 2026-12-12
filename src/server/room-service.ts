import { actionSchema, createRoomSchema, type Action } from '@/domain/actions';
import { DomainError } from '@/domain/errors';
import {
  approveDraft,
  consentReveal,
  createRoom,
  currentDraftOf,
  declineClarification,
  isExpired,
  joinRoom,
  otherSide,
  recordStanceResult,
  recordSupplementResult,
  requestClarification,
  requireParticipant,
  setSharedWant,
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

/** AI 번역을 거쳐 기록할 작업: 어느 전이로, 어떤 원문·지킬 구절로. */
interface TranslationJob {
  record: RecordResult;
  original: string;
  keepPhrases: string[];
  previousTranslation: string | null;
}

function planTranslation(room: Room, side: Side, action: TranslateAction): TranslationJob {
  switch (action.type) {
    case 'submitStance':
      return { record: recordStanceResult, original: action.text, keepPhrases: [], previousTranslation: null };
    case 'submitSupplement':
      return { record: recordSupplementResult, original: action.text, keepPhrases: [], previousTranslation: null };
    case 'retranslate': {
      const draft = currentDraftOf(room, side);
      if (!draft) throw new DomainError('invalid_state', '다시 번역할 초안이 없어요');
      const phrase = action.keepPhrase;
      if (phrase !== undefined && !draft.original.includes(phrase)) {
        throw new DomainError('invalid_input', '원문에 있는 구절을 골라 주세요');
      }
      const keepPhrases = phrase === undefined || draft.keepPhrases.includes(phrase)
        ? [...draft.keepPhrases]
        : [...draft.keepPhrases, phrase];
      return {
        // writing이면 입장, delivered면 검토 중인 보충 설명
        record: room.phase === 'writing' ? recordStanceResult : recordSupplementResult,
        original: draft.original,
        keepPhrases,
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

  async function announce(roomId: string): Promise<void> {
    try {
      await deps.notify(roomId);
    } catch (e) {
      console.error('[room-service] 알림 실패', roomId, e);
    }
  }

  /** 최신 방을 불러와 전이를 적용하고 버전 검사로 저장한다. 충돌이면 다시 불러와 재적용한다. */
  async function mutate(roomId: string, apply: (room: Room) => Room): Promise<{ before: Room; after: Room }> {
    for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt++) {
      const { room, version } = await load(roomId);
      const after = apply(room);
      if (await store.update(roomId, version, after)) {
        await announce(roomId);
        return { before: room, after };
      }
    }
    throw fail('invalid_state');
  }

  async function translateAndRecord(roomId: string, room: Room, side: Side, action: TranslateAction): Promise<Room> {
    const job = planTranslation(room, side, action);
    // 사전 검증: 단계가 맞지 않으면 AI를 부르기 전에 DomainError로 끝난다
    job.record(room, side, job.original, job.keepPhrases, PLACEHOLDER_RESULT);

    const recipient = requireParticipant(room, otherSide(side));
    if (!recipient.profile) throw new DomainError('invalid_state', '상대 프로필이 없어요');
    const c = recipient.clarification;
    const input: TranslateInput = {
      original: job.original,
      recipientProfile: recipient.profile,
      relationship: room.relationship,
      hierarchy: toPromptHierarchy(room.hierarchy, side),
      keepPhrases: job.keepPhrases,
      previousTranslation: job.previousTranslation,
      clarification: job.record === recordSupplementResult && c ? { phrase: c.phrase, question: c.question } : null,
    };
    const result = await ai.translate(input);

    const { after } = await mutate(roomId, (latest) =>
      job.record(latest, side, job.original, job.keepPhrases, result),
    );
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
        return apply((r) => submitProfile(r, side, { hurtBy: action.hurtBy, hearWell: action.hearWell }));
      case 'submitStance':
      case 'submitSupplement':
      case 'retranslate':
        return translateAndRecord(roomId, room, side, action);
      case 'approve':
        return approve(roomId, side);
      case 'requestClarification':
        return apply((r) => requestClarification(r, side, action.phrase, action.question));
      case 'declineClarification':
        return apply((r) => declineClarification(r, side));
      case 'consentReveal':
        return apply((r) => consentReveal(r, side));
    }
  }

  return {
    create(input: unknown): Promise<{ roomId: string; token: string }> {
      return guard(async () => {
        const parsed = createRoomSchema.safeParse(input);
        if (!parsed.success) throw fail('invalid_input');
        const now = deps.now();
        try {
          await store.removeExpired(now);
        } catch (e) {
          console.error('[room-service] 만료된 방 정리 실패', e);
        }
        const roomId = deps.newId();
        const token = deps.newToken();
        const room = createRoom({ id: roomId, now, tokenA: token, ...parsed.data });
        await store.insert(room);
        await announce(roomId);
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
