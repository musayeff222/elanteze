import { Router } from "express";
import { HttpError } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { reviewSchema } from "../schemas";

export const reviewRouter = Router();

reviewRouter.post(
  "/",
  requireAuth,
  validate(reviewSchema),
  asyncHandler(async (req, res) => {
    const { listingId, revieweeId, rating } = req.body;
    const reviewerId = req.user!.id;
    if (revieweeId === reviewerId) throw new HttpError(400, "Özünüzə bal verə bilməzsiniz");
    const conversation = await prisma.conversation.findFirst({
      where: {
        listingId, buyerId: reviewerId, sellerId: revieweeId,
        seller: { isBlocked:false, deletedAt:null },
        listing: { userId:revieweeId, status:{ in:["ACTIVE","SOLD"] } },
        messages: { some:{ senderId:reviewerId } },
      },
      select: { id:true },
    });
    if (!conversation) throw new HttpError(403, "Əvvəlcə bu elan üzrə satıcıya mesaj göndərin");
    const key = { reviewerId, revieweeId, listingId };
    const review = await prisma.review.upsert({
      where: { reviewerId_revieweeId_listingId:key },
      create: { ...key, rating },
      update: { rating },
      select: { id:true, rating:true },
    });
    res.status(201).json({ message:"Bal yadda saxlanıldı", review });
  }),
);

reviewRouter.get("/user/:userId", asyncHandler(async (req, res) => {
  const agg = await prisma.review.aggregate({
    where: { revieweeId:req.params.userId, reviewee:{isBlocked:false,deletedAt:null} },
    _avg: { rating:true }, _count:true,
  });
  res.json({ rating:Number(agg._avg.rating?.toFixed(1) || 0), count:agg._count });
}));
