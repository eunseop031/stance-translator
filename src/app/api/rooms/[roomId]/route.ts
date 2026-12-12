import { getRoomService } from '@/server/deps';
import { respond, tokenOf } from '@/server/http';

export async function GET(req: Request, ctx: { params: Promise<{ roomId: string }> }) {
  return respond(async () => {
    const { roomId } = await ctx.params;
    return getRoomService().view(roomId, tokenOf(req));
  });
}
