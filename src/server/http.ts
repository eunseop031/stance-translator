import { ServiceError } from './room-service';

export const TOKEN_HEADER = 'x-participant-token';

/** 참가자 토큰 헤더. 없으면 forbidden. */
export function tokenOf(req: Request): string {
  const token = req.headers.get(TOKEN_HEADER);
  if (!token) throw new ServiceError('forbidden', 403);
  return token;
}

/** JSON 본문. 읽을 수 없으면 null을 돌려 서비스의 검증이 invalid_input으로 처리하게 한다. */
export async function bodyOf(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

/** 서비스 호출 결과를 JSON 응답으로. ServiceError는 { error: code }, 그 밖은 500 internal. */
export async function respond(run: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json(await run());
  } catch (e) {
    if (e instanceof ServiceError) return Response.json({ error: e.code }, { status: e.status });
    console.error('[api] 예기치 못한 오류', e);
    return Response.json({ error: 'internal' }, { status: 500 });
  }
}
