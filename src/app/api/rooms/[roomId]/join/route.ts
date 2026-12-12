import { getRoomService } from '@/server/deps';
import { respond } from '@/server/http';

export async function POST(_req: Request, ctx: { params: Promise<{ roomId: string }> }) {
  return respond(async () => {
    const { roomId } = await ctx.params;
    return getRoomService().join(roomId);
  });
}
