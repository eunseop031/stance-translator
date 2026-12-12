import { getRoomService } from '@/server/deps';
import { bodyOf, respond } from '@/server/http';

export async function POST(req: Request) {
  return respond(async () => getRoomService().create(await bodyOf(req)));
}
