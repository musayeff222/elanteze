import { Router } from "express";
import { prisma } from "../lib/prisma";
import { HttpError } from "../lib/errors";
import { asyncHandler } from "../middleware/asyncHandler";
import { optionalAuth, requireAuth } from "../middleware/auth";

export const storeRouter = Router();
const activeStore = { storeName: { not: null }, isBlocked: false, deletedAt: null };

storeRouter.get("/", requireAuth, asyncHandler(async (req, res) => {
  const rows = await prisma.storeFollow.findMany({
    where: { followerId: req.user!.id, store: activeStore },
    select: { store: { select: { id:true, storeName:true, avatarUrl:true } } },
    orderBy: { createdAt: "desc" },
  });
  res.json({ items: rows.map(row => row.store) });
}));

storeRouter.get("/:id", optionalAuth, asyncHandler(async (req, res) => {
  const store = await prisma.user.findFirst({
    where: { id: req.params.id, ...activeStore },
    select: {
      _count: { select: { followers: { where: { follower: { isBlocked:false, deletedAt:null } } } } },
      followers: req.user ? { where: { followerId: req.user.id }, select: { followerId:true } } : false,
    },
  });
  if (!store) throw new HttpError(404, "Mağaza tapılmadı");
  res.json({ count:store._count.followers, following:!!store.followers?.length });
}));

storeRouter.put("/:id/follow", requireAuth, asyncHandler(async (req, res) => {
  const followerId = req.user!.id;
  const storeId = req.params.id;
  if (storeId === followerId) throw new HttpError(400, "Öz mağazanızı izləyə bilməzsiniz");
  await prisma.$transaction(async tx => {
    // Serialize with admin changes so a demotion cannot leave a new follow behind.
    const stores = await tx.$queryRaw<{id:string}[]>`
      SELECT "id" FROM "User" WHERE "id" = ${storeId} AND "storeName" IS NOT NULL
      AND NOT "isBlocked" AND "deletedAt" IS NULL FOR UPDATE`;
    if (!stores.length) throw new HttpError(404, "Mağaza tapılmadı");
    await tx.storeFollow.createMany({ data:[{ followerId, storeId }], skipDuplicates:true });
  });
  res.json({ following:true });
}));

storeRouter.delete("/:id/follow", requireAuth, asyncHandler(async (req, res) => {
  await prisma.storeFollow.deleteMany({ where:{ followerId:req.user!.id, storeId:req.params.id } });
  res.json({ following:false });
}));
