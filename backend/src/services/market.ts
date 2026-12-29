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
  if (blocked || !(await prisma.user.count({ where: { id: b, isBlocked: false, deletedAt: null } })))
    throw new HttpError(403, "Bu istifadəçi ilə əlaqə mümkün deyil");
}
