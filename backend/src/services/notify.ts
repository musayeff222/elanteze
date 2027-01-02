import { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { getIo } from "../lib/socketHub";

export async function notify(input: {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
}) {
  if (
    ["NEW_MESSAGE", "LISTING_EXPIRING", "NEW_OFFER"].includes(input.type) &&
    (await prisma.user.count({ where: { id: input.userId, muted: { has: input.type } } }))
  )
    return null;
  const notification = await prisma.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link,
    },
  });
  getIo()?.to(`user:${input.userId}`).emit("notification:new", notification);
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT) {
    const devices = await prisma.refreshToken.findMany({
      where: {
        userId: input.userId,
        revoked: false,
        expiresAt: { gt: new Date() },
        subscription: { not: Prisma.DbNull },
      },
      select: { id: true, subscription: true },
      take: 10,
    });
    const webpush = require("web-push");
    await Promise.allSettled(
      devices.map(async (d) => {
        try {
          await webpush.sendNotification(
            d.subscription,
            JSON.stringify({ title: "Bərdədə.az", body: "Yeni bildirişiniz var" }),
            {
              TTL: 900,
              timeout: 3000,
              vapidDetails: {
                subject: process.env.VAPID_SUBJECT,
                publicKey: process.env.VAPID_PUBLIC_KEY,
                privateKey: process.env.VAPID_PRIVATE_KEY,
              },
            },
          );
        } catch (err) {
          if ([404, 410].includes((err as { statusCode: number }).statusCode))
            await prisma.refreshToken.updateMany({ where: { id: d.id }, data: { subscription: Prisma.DbNull } });
        }
      }),
    );
  }
  return notification;
}

export async function audit(input: {
  actorId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  meta?: Prisma.InputJsonValue;
}) {
  await prisma.auditLog.create({
    data: {
      actorId: input.actorId || null,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId || null,
      meta: input.meta,
    },
  });
}
