import {contact} from "../services/market";
import { serializeListing } from "../services/serialize";
import { publicListing } from "../services/visibility";
import { ItemCondition } from "@prisma/client";
import { Router } from "express";
import { HttpError } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { normalizePhone } from "../lib/text";
import { asyncHandler } from "../middleware/asyncHandler";
import { optionalAuth, requireAuth, requireVerified } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { createListingSchema, idParamSchema, listingQuerySchema, updateListingSchema } from "../schemas";
import { favoriteInclude, createListing, getListingBySlugOrId, queryListings, similarListings, updateListing } from "../services/listings";

export const listingRouter = Router();

listingRouter.get(
  "/",
  optionalAuth,
  validate(listingQuerySchema),
  asyncHandler(async (req, res) => {
    const query = req.query as Record<string, string | undefined>;
    const result = await queryListings({
      q: query.q,
      category: query.category,
      subcategory: query.subcategory,
      city: query.city,
      district: query.district,
      condition: query.condition as ItemCondition | undefined,
      brand: query.brand,specs:query.specs?JSON.parse(query.specs):undefined,
      minPrice: query.minPrice !== undefined ? Number(query.minPrice) : undefined,
      maxPrice: query.maxPrice !== undefined ? Number(query.maxPrice) : undefined,
      date: query.date,
      sort: query.sort,
      page: query.page ? Number(query.page) : 1,
      limit: query.limit ? Number(query.limit) : 20,
      featured: query.featured === "true",
      sellerId: query.sellerId,
      userId: req.user?.id,
    });
    const suggestion=!result.total&&query.q&&result.page===1?await (await import("../services/spelling")).correction(query.q):undefined;
    res.json({...result,suggestion});
  }),
);

listingRouter.post("/:id/promotion", requireAuth, asyncHandler(async(req,res)=>{
  const plan=String(req.body.plan || "");
  if(process.env.STAGING_MODE!=="true" || !["VIP","PREMIUM","BUMP"].includes(plan)) throw new HttpError(400,"Test paketi seçin");
  const result=await prisma.listing.updateMany({where:{id:req.params.id,userId:req.user!.id,...publicListing(),requestedPromotion:null},data:{requestedPromotion:plan}});
  if(!result.count) throw new HttpError(409,"Elan aktiv deyil və ya müraciət artıq var");
  res.json({message:"Ödənişsiz test müraciəti adminə göndərildi"});
}));

listingRouter.get("/recent",optionalAuth,asyncHandler(async(req,res)=>{
  const ids=String(req.query.ids||"").split(",").filter(i=>/^[0-9a-f-]{36}$/i.test(i)).slice(0,8);
  const rows=await prisma.listing.findMany({where:{...publicListing(),id:{in:ids}},include:favoriteInclude(req.user?.id)});
  res.json({items:rows.sort((a,b)=>ids.indexOf(a.id)-ids.indexOf(b.id)).map(row=>serializeListing(row))});
}));

listingRouter.get(
  "/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const rows = await prisma.listing.findMany({
      where: {
        userId: req.user!.id,
        status: status ? (status as never) : { not: "DELETED" },
      },
      include: {
        _count:{select:{favorites:true,conversations:true,offers:true}},
        images: { orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }], take: 1 },
        city: { select: { id: true, name: true, slug: true } },
        category: { select: { id: true, name: true, slug: true, icon: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json({
      items: rows.map((row) => ({
        ...row,
        price: Number(row.price),
      })),
    });
  }),
);

listingRouter.post(
  "/",
  requireAuth,
  requireVerified,
  validate(createListingSchema),
  asyncHandler(async (req, res) => {
    let phone: string;
    try {
      phone = normalizePhone(req.body.phone);
    } catch {
      throw new HttpError(400, "Telefon nömrəsi düzgün deyil");
    }
    const listing = await createListing(req.user!.id, { ...req.body, phone });
    res.status(201).json({
      message: listing.status === "ACTIVE" ? "Elan yayımlandı" : "Elan moderasiyaya göndərildi",
      listing,
    });
  }),
);

listingRouter.get(
  "/:id/similar",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const current = await prisma.listing.findFirst({
      where: { ...publicListing(), OR: [{ id: req.params.id }, { slug: req.params.id }] },
      select: { id: true },
    });
    if (!current) throw new HttpError(404, "Elan tapılmadı");
    const items = await similarListings(current.id, req.user?.id);
    res.json({ items });
  }),
);

listingRouter.post(
  "/:id/phone",
  requireAuth,
  asyncHandler(async (req, res) => {
    const listing = await prisma.listing.findFirst({
      where: { ...publicListing(), OR: [{ id: req.params.id }, { slug: req.params.id }] },
    });
    if (!listing || listing.status === "DELETED") throw new HttpError(404, "Elan tapılmadı");
    if(req.user!.id!==listing.userId) await contact(req.user!.id,listing.userId);
    if(req.user!.id!==listing.userId) await prisma.listing.update({where:{id:listing.id},data:{calls:{increment:1}}});
    res.json({ phone: listing.phone });
  }),
);

listingRouter.post(
  "/:id/sold",
  requireAuth,
  asyncHandler(async (req, res) => {
    const listing = await prisma.listing.findUnique({ where: { id: req.params.id } });
    if (!listing || listing.status !== "ACTIVE" || listing.expiresAt <= new Date()) throw new HttpError(404, "Aktiv elan tapılmadı");
    if (listing.userId !== req.user!.id) throw new HttpError(403, "Bu elanı dəyişmək icazəniz yoxdur");
    const updated = await prisma.listing.update({
      where: { id: listing.id },
      data: { status: "SOLD", soldAt: new Date() },
    });
    res.json({ message: "Elan satıldı kimi işarələndi", status: updated.status, soldAt: updated.soldAt });
  }),
);

listingRouter.get(
  "/:id",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const listing = await getListingBySlugOrId(req.params.id, req.user?.id, true);
    const [rating, reviewCount, activeListings] = await Promise.all([
      prisma.review.aggregate({ where: { revieweeId: listing.user!.id }, _avg: { rating: true }, _count: true }),
      prisma.review.count({ where: { revieweeId: listing.user!.id } }),
      prisma.listing.count({ where: { userId: listing.user!.id, ...publicListing() } }),
    ]);
    res.json({
      listing: {
        ...listing,
        user: {
          ...listing.user,
          rating: rating._avg.rating ? Number(rating._avg.rating.toFixed(1)) : 0,
          reviewCount,
          activeListings,
        },
      },
    });
  }),
);

listingRouter.patch(
  "/:id",
  requireAuth,
  validate(updateListingSchema),
  asyncHandler(async (req, res) => {
    if (req.body.phone) {
      try {
        req.body.phone = normalizePhone(req.body.phone);
      } catch {
        throw new HttpError(400, "Telefon nömrəsi düzgün deyil");
      }
    }
    const isStaff = ["ADMIN", "SUPER_ADMIN"].includes(req.user!.role) ||
      (req.user!.role==="MODERATOR" && !await prisma.user.count({where:{id:req.user!.id,reviewOnly:true}}));
    const listing = await updateListing(req.params.id, req.user!.id, isStaff, req.body);
    res.json({ message: listing.status === "PENDING" ? "Dəyişikliklər moderasiyaya göndərildi" : "Elan yeniləndi", listing });
  }),
);

listingRouter.delete(
  "/:id",
  requireAuth,
  validate(idParamSchema),
  asyncHandler(async (req, res) => {
    const listing = await prisma.listing.findUnique({ where: { id: req.params.id } });
    if (!listing || listing.status==="DELETED") throw new HttpError(404, "Elan tapılmadı");
    const isStaff = ["ADMIN", "SUPER_ADMIN"].includes(req.user!.role) ||
      (req.user!.role==="MODERATOR" && !await prisma.user.count({where:{id:req.user!.id,reviewOnly:true}}));
    if(req.user!.role==="MODERATOR"){
      const policy=await prisma.siteSetting.findUnique({where:{key:"moderator:"+req.user!.id}});
      if(policy&&!JSON.parse(policy.value).remove)throw new HttpError(403,"Silmə icazəsi yoxdur");
    }
    if (listing.userId !== req.user!.id && !isStaff) throw new HttpError(403, "Bu elanı silmək icazəniz yoxdur");
    await prisma.listing.update({ where: { id: listing.id }, data: { status: "DELETED" } });
    res.json({ message: "Elan silindi" });
  }),
);
