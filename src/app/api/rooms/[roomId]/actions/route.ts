import { getRoomService } from '@/server/deps';
import { bodyOf, respond, tokenOf } from '@/server/http';

export async function POST(req: Request, ctx: { params: Promise<{ roomId: string }> }) {
  return respond(async () => {
    const { roomId } = await ctx.params;
    return getRoomService().act(roomId, tokenOf(req), await bodyOf(req));
  });
}
