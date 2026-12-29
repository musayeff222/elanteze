import { prisma } from "../lib/prisma";
import { HttpError } from "../lib/errors";
export function monthStart() {
  const date = new Date(Date.now() + 4 * 3600000);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) - 4 * 3600000);
}
export async function contact(a: string, b: string) {
  const blocked = await prisma.block.findFirst({
    where: {
      OR: [
        { ownerId: a, targetId: b },
        { ownerId: b, targetId: a },
      ],
    },
  });
  const target = await prisma.user.findFirst({
    where: { id: b, isBlocked: false, deletedAt: null },
    select: { vacation: true, storeName: true },
  });
  if (target?.storeName && target.vacation) throw new HttpError(409, "Mağaza tətildədir");
  if (blocked || !target) throw new HttpError(403, "Bu istifadəçi ilə əlaqə mümkün deyil");
}
