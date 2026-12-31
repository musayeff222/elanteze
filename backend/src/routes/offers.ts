import { contact } from "../services/market";
import { publicListing } from "../services/visibility";
import { Router } from "express";
import { HttpError } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { sanitizeText } from "../lib/text";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { offerSchema } from "../schemas";
import { notify } from "../services/notify";

export const offerRouter = Router();
offerRouter.use(requireAuth);

offerRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const [sent, received] = await Promise.all([
      prisma.offer.findMany({
        where: { buyerId: req.user!.id },
        include: { listing: { select: { id: true, title: true, slug: true, price: true } } },
        orderBy: { createdAt: "desc" },
      }),
      prisma.offer.findMany({
        where: { listing: { userId: req.user!.id } },
        include: {
          listing: { select: { id: true, title: true, slug: true, price: true } },
          buyer: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    res.json({
      sent: sent.map((row) => ({
        ...row,
        amount: Number(row.amount),
        listing: { ...row.listing, price: Number(row.listing.price) },
      })),
      received: received.map((row) => ({
        ...row,
        amount: Number(row.amount),
        listing: { ...row.listing, price: Number(row.listing.price) },
      })),
    });
  }),
);

offerRouter.post(
  "/",
  validate(offerSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as { listingId: string; amount: number; message?: string };
    const listing = await prisma.listing.findFirst({ where: { ...publicListing(), id: body.listingId } });
    if (!listing || listing.status !== "ACTIVE") throw new HttpError(404, "Elan tapılmadı");
    if (listing.userId === req.user!.id) throw new HttpError(400, "Öz elanınıza təklif edə bilməzsiniz");
    await contact(req.user!.id, listing.userId);
    if(listing.reservedUntil&&listing.reservedUntil>new Date())throw new HttpError(409,"Elan rezervdədir");
    const offer = await prisma.offer.create({
      data: {
        listingId: listing.id,
        buyerId: req.user!.id,
        amount: body.amount,
        message: body.message ? sanitizeText(body.message) : null,
      },
    });
    await notify({
      userId: listing.userId,
      type: "NEW_OFFER",
      title: "Yeni təklif",
      body: `${listing.title} elanına ${body.amount} AZN təklif gəldi.`,
      link: `/hesab?tab=teklifler`,
    });
    res.status(201).json({ message: "Təklif göndərildi", offer: { ...offer, amount: Number(offer.amount) } });
  }),
);

offerRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const { status, amount, revision } = req.body;
    if (!["ACCEPTED", "REJECTED", "COUNTER"].includes(status)) throw new HttpError(400, "Status düzgün deyil");
    const offer = await prisma.offer.findFirst({
      where: { id: req.params.id, listing: publicListing() },
      include: { listing: true },
    });
    if (!offer) throw new HttpError(404, "Təklif tapılmadı");
    if(status!=="REJECTED"&&offer.listing.reservedUntil&&offer.listing.reservedUntil>new Date())throw new HttpError(409,"Elan rezervdədir");
    const seller = offer.listing.userId;
    if ((offer.sellerTurn ? seller : offer.buyerId) !== req.user!.id)
      throw new HttpError(403, "Cavab növbəsi sizdə deyil");
    if (offer.status !== "PENDING" || revision !== offer.revision)
      throw new HttpError(409, "Təklif yenilənib, səhifəni yeniləyin");
    const other = offer.sellerTurn ? offer.buyerId : seller;
    await contact(req.user!.id, other);
    const counter = status === "COUNTER";
    if (
      counter &&
      (!Number.isFinite(amount) ||
        amount <= 0 ||
        amount > 10000000 ||
        Number(amount.toFixed(2)) !== amount ||
        Number(offer.amount) === amount ||
        offer.revision >= 30)
    )
      throw new HttpError(400, "Fərqli və düzgün qiymət daxil edin");
    const rounds = Array.isArray(offer.rounds) ? offer.rounds : [];
    const changed = await prisma.offer.updateMany({
      where: { id: offer.id, status: "PENDING", revision: offer.revision },
      data: {
        revision: { increment: 1 },
        ...(counter
          ? { sellerTurn: !offer.sellerTurn, amount, rounds: [...rounds, Number(offer.amount)] }
          : { status }),
      },
    });
    if (!changed.count) throw new HttpError(409, "Təklif yenilənib");
    const title = counter ? "Qarşı təklif" : status === "ACCEPTED" ? "Təklif qəbul edildi" : "Təklif rədd edildi";
    await notify({
      userId: other,
      type: "NEW_OFFER",
      title,
      body: offer.listing.title + " · " + (counter ? amount : offer.amount) + " ₼",
      link: "/hesab?tab=teklifler&side=" + (offer.sellerTurn ? "sent" : "received"),
    });
    res.json({ message: title });
  }),
);
