import { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma as db } from "../lib/prisma";
import { HttpError } from "../lib/errors";
import { clearAuthCookies } from "../lib/cookies";
import { getIo } from "../lib/socketHub";
import { verifyAccessToken } from "../lib/tokens";
import { asyncHandler as run } from "../middleware/asyncHandler";
import { requireAuth, requireRole } from "../middleware/auth";
import { audit } from "../services/notify";
import { draft } from "./market";

export const toolsRouter = Router();
const r = toolsRouter,
  admin = requireRole("ADMIN", "SUPER_ADMIN");
r.use(requireAuth);
r.get(
  "/devices",
  run(async (req, res) => {
    const id = req.user!.id;
    const current = verifyAccessToken(req.cookies.alver_access).sid;
    const sessions = await db.refreshToken.findMany({
      where: { userId: id, revoked: false, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { device: true, id: true, createdAt: true },
    });
    const user = await db.user.findUniqueOrThrow({ where: { id }, select: { muted: true } });
    res.json({
      ...user,
      pushKey:
        process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT ? process.env.VAPID_PUBLIC_KEY : undefined,
      sessions: sessions.map(({ id, ...s }) => ({ ...s, current: id === current })),
    });
  }),
);
r.put(
  "/push",
  run(async (req, res) => {
    const id = verifyAccessToken(req.cookies.alver_access).sid;
    const subscription = z
      .object({
        endpoint: z
          .string()
          .url()
          .max(2048)
          .refine((v) => {
            const url = new URL(v);
            return (
              url.protocol === "https:" &&
              !url.port &&
              !url.username &&
              !url.password &&
              ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"].includes(
                url.hostname,
              )
            );
          }),
        keys: z.object({ auth: z.string().min(16).max(128), p256dh: z.string().min(64).max(256) }),
      })
      .nullable()
      .parse(req.body.subscription);
    if (
      subscription &&
      !(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT)
    )
      throw new HttpError(503, "Push aktiv deyil");
    await db.refreshToken.updateMany({
      where: { id, userId: req.user!.id, revoked: false },
      data: { subscription: subscription ?? Prisma.DbNull },
    });
    res.json({ ok: true });
  }),
);
r.put(
  "/preferences",
  run(async (req, res) => {
    const muted = z
      .array(z.enum(["NEW_MESSAGE", "NEW_OFFER", "LISTING_EXPIRING"]))
      .max(3)
      .parse(req.body.muted);
    await db.user.update({ where: { id: req.user!.id }, data: { muted } });
    res.json({ ok: true });
  }),
);
r.post(
  "/logout-all",
  run(async (req, res) => {
    const userId = req.user!.id;
    await db.refreshToken.updateMany({ where: { userId, revoked: false }, data: { revoked: true } });
    getIo()
      ?.in("user:" + userId)
      .disconnectSockets(true);
    clearAuthCookies(res);
    res.json({ ok: true });
  }),
);
r.post(
  "/copy/:id",
  run(async (req, res) => {
    const userId = req.user!.id;
    const row = await db.listing.findFirst({
      where: { id: req.params.id, userId, status: { not: "DELETED" } },
      include: { images: { orderBy: { sortOrder: "asc" } }, videos: true },
    });
    if (!row) throw new HttpError(404, "Elan tapılmadı");
    if ((await db.draft.count({ where: { userId } })) >= 30) throw new HttpError(409, "Qaralama limiti dolub");
    const data = draft.parse({
      ...row,
      price: String(row.price),
      brand: row.brand || "",
      subcategoryId: row.subcategoryId || "",
      districtId: row.districtId || "",
      videoUrl: row.videos[0]?.url || "",
    });
    res.json(await db.draft.create({ data: { userId, data }, select: { id: true } }));
  }),
);
r.post(
  "/visibility/:id",
  run(async (req, res) => {
    const hide = z.boolean().parse(req.body.hide);
    const result = await db.listing.updateMany({
      where: {
        id: req.params.id,
        userId: req.user!.id,
        ...(hide ? { status: "ACTIVE" as const } : { status: "HIDDEN" as const, selfHidden: true }),
      },
      data: { status: hide ? "HIDDEN" : "PENDING", selfHidden: hide },
    });
    if (!result.count) throw new HttpError(409, "Elanın statusunu dəyişmək olmur");
    res.json({ ok: true });
  }),
);
async function storeAccess(member: string, store: string, write = false) {
  const owner = await db.user.findFirst({
    where: { id: store, storeName: { not: null }, deletedAt: null, isBlocked: false },
    select: { phone: true, storeName: true },
  });
  if (
    !owner ||
    (member !== store && !(await db.team.count({ where: { store, member, ...(write ? { edit: true } : {}) } })))
  )
    throw new HttpError(403, "Mağaza icazəsi tələb olunur");
  return owner;
}
r.get(
  "/teams",
  run(async (req, res) => {
    const member = req.user!.id;
    const rows = await db.team.findMany({ where: { member } });
    const stores = await db.user.findMany({
      where: { id: { in: rows.map((i) => i.store) }, storeName: { not: null }, deletedAt: null, isBlocked: false },
      select: { id: true, storeName: true },
    });
    res.json(stores.map((s) => ({ ...s, edit: rows.find((i) => i.store === s.id)?.edit })));
  }),
);
r.get(
  "/stats/:id",
  run(async (req, res) => {
    const store = req.params.id;
    await storeAccess(req.user!.id, store);
    const members = store === req.user!.id ? await db.team.findMany({ where: { store } }) : [];
    const names = await db.user.findMany({
      where: { id: { in: members.map((m) => m.member) } },
      select: { id: true, firstName: true, lastName: true },
    });
    const rows = await db.listing.groupBy({
      by: ["status"],
      where: { userId: store, status: { not: "DELETED" } },
      _count: true,
      _sum: { calls: true, viewCount: true },
    });
    const createdAt={gte:new Date(Date.now()-30*86400000)};
    const [followers,contacts,offers]=await Promise.all([
      db.storeFollow.count({where:{storeId:store,createdAt}}),
      db.conversation.count({where:{sellerId:store,createdAt}}),
      db.offer.count({where:{listing:{userId:store},createdAt}})
    ]);
    res.json({ followers,contacts,offers,rows, members: names.map((n) => ({ ...n, edit: members.find((m) => m.member === n.id)?.edit })) });
  }),
);
r.put(
  "/team",
  run(async (req, res) => {
    const store = req.user!.id;
    await storeAccess(store, store);
    const data = z
      .union([z.object({ remove: z.string().uuid() }), z.object({ email: z.string().email(), edit: z.boolean() })])
      .parse(req.body);
    if ("remove" in data) await db.team.deleteMany({ where: { store, member: data.remove } });
    else {
      const u = await db.user.findFirst({
        where: { email: data.email.toLowerCase(), isBlocked: false, deletedAt: null, role: "USER" },
        select: { id: true },
      });
      if (!u || u.id === store) throw new HttpError(400, "Uyğun hesab tapılmadı");
      await db.team.upsert({
        where: { store_member: { store, member: u.id } },
        create: { store, member: u.id, edit: data.edit },
        update: { edit: data.edit },
      });
    }
    await audit({ actorId: store, entity: "Team", action: "TEAM_UPDATE" });
    res.json({ ok: true });
  }),
);
r.post(
  "/import/:id",
  run(async (req, res) => {
    const userId = req.params.id,
      owner = await storeAccess(req.user!.id, userId, true);
    const rows = z
      .array(
        z.object({
          title: z.string().trim().min(3).max(150),
          description: z.string().trim().max(5000),
          price: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/),
        }),
      )
      .min(1)
      .max(30)
      .parse(req.body.rows);
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`;
      if ((await tx.draft.count({ where: { userId } })) + rows.length > 30)
        throw new HttpError(409, "30 qaralama limitini keçirsiniz");
      await tx.draft.createMany({
        data: rows.map((row) => ({
          userId,
          data: draft.parse({
            ...row,
            condition: "GOOD",
            brand: "",
            phone: owner.phone,
            cityId: "",
            categoryId: "",
            districtId: "",
            subcategoryId: "",
            images: [],
            videoUrl: "",
          }),
        })),
      });
    });
    await audit({
      actorId: req.user!.id,
      entity: "Store",
      entityId: userId,
      action: "DRAFT_IMPORT",
      meta: { rows: rows.length },
    });
    res.json({ ok: true });
  }),
);
r.get(
  "/operations",
  admin,
  run(async (req, res) => {
    const [settings, days, errors, risks] = await Promise.all([
      db.siteSetting.findMany({ where: { key: { in: ["blockedWords", "homeHidden"] } } }),
      db.daily.findMany({ orderBy: { day: "desc" }, take: 14 }),
      db.auditLog.findMany({
        where: { action: "SERVER_ERROR" },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: { createdAt: true, meta: true },
      }),
      db.listing.findMany({
        where: { riskReason: { not: null }, status: "PENDING" },
        select: { title: true, userId: true, riskReason: true },
        take: 20,
        orderBy: { createdAt: "desc" },
      }),
    ]);
    res.json({ days, errors, risks, ...Object.fromEntries(settings.map((r) => [r.key, r.value])) });
  }),
);
r.put(
  "/operations",
  admin,
  run(async (req, res) => {
    const words = z.string().max(4000).parse(req.body.words);
    const hidden = z
      .array(z.enum(["popular", "latest", "premium", "recommended", "recent","banners","cities","categories"]))
      .max(8)
      .parse(req.body.hidden);
    await db.$transaction(
      [
        ["blockedWords", words],
        ["homeHidden", hidden.join(",")],
      ].map(([key, value]) =>
        db.siteSetting.upsert({ where: { key }, update: { value }, create: { key, value } }),
      ),
    );
    await audit({ actorId: req.user!.id, action: "HOME_FILTER_UPDATE", entity: "SiteSetting" });
    res.json({ ok: true });
  }),
);
r.get(
  "/access/:id",
  admin,
  run(async (req, res) => {
    res.json(
      await db.user.findUnique({
        where: { id: req.params.id,role:"USER" },
        select: { role: true, suspendedUntil: true, reviewOnly: true },
      }),
    );
  }),
);
r.put(
  "/access/:id",
  admin,
  run(async (req, res) => {
    const id = req.params.id;
    const { days }=z.object({days:z.number().int().min(0).max(365)}).strict().parse(req.body);
    const changed = await db.user.updateMany({
      where: { id, role:"USER" },
      data: {
        suspendedUntil: days === undefined ? undefined : days ? new Date(Date.now() + days * 86400000) : null,
      },
    });
    if (!changed.count) throw new HttpError(403, "İcazə yoxdur");
    if (days) {
      await db.refreshToken.updateMany({ where: { userId: id }, data: { revoked: true } });
      getIo()
        ?.in("user:" + id)
        .disconnectSockets(true);
    }
    await audit({
      actorId: req.user!.id,
      entity: "User",
      entityId: id,
      action: "ACCESS_UPDATE",
      meta: { days },
    });
    res.json({ ok: true });
  }),
);
