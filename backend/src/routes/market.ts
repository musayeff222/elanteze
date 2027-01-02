import {panel} from "./panel";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError } from "../lib/errors";
import { asyncHandler as run } from "../middleware/asyncHandler";
import { requireAuth, requireRole, requireVerified } from "../middleware/auth";
import { audit, notify } from "../services/notify";
import { monthStart } from "../services/market";
import { publicListing } from "../services/visibility";
import { isManagedUpload } from "../lib/media";
import { config } from "../config";

export const market = Router();
const admin = requireRole("ADMIN", "SUPER_ADMIN");
const staff = requireRole("MODERATOR", "ADMIN", "SUPER_ADMIN");
const visible = { storeName: { not: null }, isBlocked: false, deletedAt: null };
const showcase = {
  id: true,
  storeSlug:true, vacation:true,
  storeName: true,
  storeAbout: true,
  storeHours: true,
  storeCover: true,
  storeLogo: true,
  storeFeatured: true,
  trustedSeller: true,
  avatarUrl: true,
  city: { select: { name: true, slug:true } },
};
const plan = { storeName: true, storePlan: true, storeLimit: true, storeFeatured: true };
market.get(
  "/shops",
  run(async (req, res) => {
    const q = String(req.query.q || "")
      .trim()
      .slice(0, 80);
    const page = Math.max(1, Math.min(100000, Number.parseInt(String(req.query.page)) || 1));
    const where = { ...visible, OR: [{city:{slug:"berde"}},{listings:{some:{city:{slug:"berde"},status:"ACTIVE" as const,expiresAt:{gt:new Date()}}}}], storeName: { not: null, contains: q, mode: "insensitive" as const } };
    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          ...showcase,
          _count: { select: { listings: { where: { city:{slug:"berde"}, status: "ACTIVE", expiresAt: { gt: new Date() } } } } },
        },
        take: 24,
        skip: (page - 1) * 24,
        orderBy: [{ storeFeatured: "desc" }, { storeName: "asc" }, { id: "asc" }],
      }),
      prisma.user.count({ where }),
    ]);
    res.json({ items: items.map(x=>({...x,city:x.city?.slug==="berde"?x.city:null})), pages: Math.ceil(total / 24) });
  }),
);
market.get("/slug/:slug",run(async(req,res)=>{
 const store=await prisma.user.findFirst({where:{...visible,storeSlug:req.params.slug},select:{id:true}});
 if(!store) throw new HttpError(404,"Mağaza tapılmadı");
 res.json(store);
}));
market.get(
  "/shops/:id",
  run(async (req, res) => {
    const shop = await prisma.user.findFirst({ where: { ...visible, id: req.params.id }, select: showcase });
    if (!shop) throw new HttpError(404, "Mağaza tapılmadı");
    res.json(shop);
  }),
);
market.get(
  "/prices/:id",
  run(async (req, res) => {
    const prices = await prisma.publicPrice.findMany({
      where: { listingId: req.params.id, listing: publicListing() },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    res.json({ items: prices.map((p) => ({ ...p, amount: Number(p.amount) })) });
  }),
);
market.get("/categories/:id",run(async(req,res)=>{
 res.json(await prisma.category.findMany({where:{listings:{some:{...publicListing(),userId:req.params.id,user:{storeName:{not:null},deletedAt:null,isBlocked:false}}}},select:{slug:true,name:true}}));
}));
market.get("/reply/:id",run(async(req,res)=>{
 const rows=await prisma.$queryRaw<{seconds:number}[]>`
 WITH recent AS (SELECT id,"sellerId","buyerId" FROM "Conversation" WHERE "sellerId"=${req.params.id} ORDER BY "lastMessageAt" DESC LIMIT 100)
 SELECT EXTRACT(EPOCH FROM (answer.sent-question.sent))::float8 seconds FROM recent c
 CROSS JOIN LATERAL (SELECT MIN("createdAt") sent FROM "Message" WHERE "conversationId"=c.id AND "senderId"=c."buyerId") question
 CROSS JOIN LATERAL (SELECT MIN("createdAt") sent FROM "Message" WHERE "conversationId"=c.id AND "senderId"=c."sellerId" AND "createdAt">=question.sent) answer
 WHERE answer.sent IS NOT NULL AND question.sent>now()-interval '90 days'`;
 res.json({minutes:rows.length>=3?Math.max(1,Math.round(rows.reduce((a,b)=>a+b.seconds,0)/rows.length/60)):null});
}));
market.use(requireAuth);
market.put("/renew/:id",requireRole("USER"),run(async(req,res)=>{
 const renewOnce=z.boolean().parse(req.body.enabled);
 const changed=await prisma.listing.updateMany({where:{id:req.params.id,userId:req.user!.id,status:"ACTIVE",expiresAt:{gt:new Date()},
  ...(renewOnce?{category:{testFee:0,isActive:true}}:{})},data:{renewOnce}});
 if(!changed.count)throw new HttpError(409,"Yalnız öz aktiv və pulsuz elanınızı yeniləyə bilərsiniz");
 res.json({renewOnce});
}));
market.get("/online",admin,run(async(_req,res)=>{
 const count=await prisma.visitPulse.count({where:{seen:{gte:new Date(Date.now()-300000)}}});
 res.set("Cache-Control","no-store").json({count});
}));
market.get("/my-reports",run(async(req,res)=>{
 const page=Math.max(1,Math.min(10000,parseInt(String(req.query.page))||1));
 const rows=await prisma.report.findMany({where:{reporterId:req.user!.id},select:{id:true,status:true,adminNote:true,updatedAt:true,listing:{select:{title:true}}},orderBy:[{updatedAt:"desc"},{id:"desc"}],skip:(page-1)*10,take:11});
 res.json({items:rows.slice(0,10).map(r=>({...r,adminNote:["RESOLVED","DISMISSED"].includes(r.status)?r.adminNote:null})),more:rows.length>10});
}));
market.post("/reserve/:id",requireRole("USER"),run(async(req,res)=>{
 const hours=z.union([z.literal(0),z.literal(1),z.literal(6),z.literal(24)]).parse(req.body.hours);
 const now=new Date();
 const ad=await prisma.listing.findFirst({where:{...publicListing(),userId:req.user!.id,id:req.params.id}});
 if(!ad)throw new HttpError(404,"Aktiv elan tapılmadı");
 const reservedUntil=hours?new Date(Math.min(+ad.expiresAt,+now+hours*3600000)):null;
 const change=await prisma.listing.updateMany({where:{id:ad.id,userId:req.user!.id,status:"ACTIVE",updatedAt:ad.updatedAt},data:{reservedUntil}});
 if(!change.count)throw new HttpError(409,"Səhifəni yeniləyin");
 res.json({reservedUntil});
}));
market.get("/estimate",requireRole("USER"),run(async(req,res)=>{
 const q=z.object({category:z.string().uuid(),brand:z.string().trim().min(1).max(65),model:z.string().trim().min(1).max(65),storage:z.string().max(65).optional(),condition:z.enum(["NEW","GOOD","LIKE_NEW","FAIR","POOR","USED","FOR_PARTS"])}).parse(req.query);
 const rows=await prisma.listing.findMany({where:{...publicListing(),categoryId:q.category,userId:{not:req.user!.id},brand:{equals:q.brand,mode:"insensitive"},price:{gt:0},AND:[{specs:{path:["Model"],equals:q.model}},...(q.storage?[{specs:{path:["Yaddaş"],equals:q.storage}}]:[])]},select:{userId:true,price:true,condition:true},orderBy:{createdAt:"desc"},take:150});
 const seen=new Set<string>();
 const prices=rows.filter(r=>r.condition===q.condition&&!seen.has(r.userId)&&seen.add(r.userId)).map(r=>Number(r.price)).sort((a,b)=>a-b);
 const n=prices.length;
 res.json({count:n,median:n>=3?(prices[Math.floor(n/2)]+prices[Math.floor((n-1)/2)])/2:null});
}));
market.use("/panel",panel);
market.get(
  "/mine",
  run(async (req, res) => {
    const id = req.user!.id;
    const store = await prisma.user.findFirst({ where: { id, ...visible }, select: { ...showcase, ...plan } });
    const used = store
      ? await prisma.listing.count({ where: { userId: id, createdAt: { gte: monthStart() } } })
      : 0;
    if(store&&store.storeLimit!==null&&process.env.STAGING_MODE==="true"&&
      await prisma.panelEntry.count({where:{userId:id,kind:"PASS",state:"APPROVED",createdAt:{gt:new Date(Date.now()-30*86400000)}}}))
      store.storeLimit+=25;
    res.json({ store, used });
  }),
);
const media = z
  .string()
  .refine((v) => isManagedUpload(v, "image"))
  .nullable();
market.patch(
  "/mine",
  run(async (req, res) => {
    const data = z
      .object({
        storeSlug:z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).min(3).max(60).nullable().optional(),
        vacation:z.boolean().optional(),
        storeHours: z.string().trim().max(160),
        storeAbout: z.string().trim().max(1200),
        storeLogo: media,
        storeCover: media,
      })
      .strict()
      .parse(req.body);
    const result = await prisma.user.updateMany({ where: { id: req.user!.id, ...visible }, data });
    if (!result.count) throw new HttpError(403, "Mağaza statusu tələb olunur");
    res.json({ ok: true });
  }),
);
market.get(
  "/plan/:id",
  admin,
  run(async (req, res) => {
    res.json(await prisma.user.findUnique({ where: { id: req.params.id }, select: plan }));
  }),
);
market.patch(
  "/plan/:id",
  admin,
  run(async (req, res) => {
    const data = z
      .object({
        storePlan: z.string().trim().min(2).max(50),
        storeLimit: z.number().int().min(1).max(100000).nullable(),
        storeFeatured: z.boolean(),
      })
      .strict()
      .parse(req.body);
    const result = await prisma.user.updateMany({ where: { id: req.params.id, storeName: { not: null } }, data });
    if (!result.count) throw new HttpError(404, "Mağaza tapılmadı");
    await audit({
      actorId: req.user!.id,
      entity: "User",
      entityId: req.params.id,
      action: "STORE_PLAN",
      meta: data,
    });
    res.json({ ok: true });
  }),
);
market.post(
  "/renew/:id",
  requireVerified,
  run(async (req, res) => {
    const changed = await prisma.listing.updateMany({
      where: {
        id: req.params.id,
        userId: req.user!.id,
        OR: [{ status: "EXPIRED" }, { status: "ACTIVE", expiresAt: { lte: new Date() } }],
      },
      data: {
        status: "PENDING",
        expiresAt: new Date(Date.now() + config.listingTtlDays * 86400000),
        expiryNotified: false,
        rejectionReason: null,
        isFeatured: false,
        promotion: null,
        promotionUntil: null,
        requestedPromotion: null,
        bumpedAt: new Date(),
      },
    });
    if (!changed.count) throw new HttpError(409, "Yalnız müddəti bitmiş öz elanın yenilənə bilər");
    res.json({ ok: true });
  }),
);
const small = z.string().max(180);
export const draft = z.object({
  title: small,
  description: z.string().max(5000),
  price: small,
  condition: z.enum(["GOOD", "NEW", "LIKE_NEW", "FAIR", "FOR_PARTS"]),
  brand: small,
  specs:z.record(z.string().max(65),z.string().max(65)).optional(),
  phone: small,
  categoryId: small,
  subcategoryId: small,
  cityId: small,
  districtId: small,
  videoUrl: z.string().refine((v) => !v || isManagedUpload(v, "video")),
  images: z
    .array(z.object({ url: media.unwrap(), thumbnailUrl: media.unwrap(), isCover: z.boolean().optional() }))
    .max(10),
});
market.get(
  "/drafts",
  run(async (req, res) => {
    const items = await prisma.draft.findMany({ where: { userId: req.user!.id }, orderBy: { updatedAt: "desc" } });
    res.json({ items });
  }),
);
market.put(
  "/drafts/:id",
  run(async (req, res) => {
    const data = draft.parse(req.body),
      userId = req.user!.id;
    if (req.params.id === "new") {
      if ((await prisma.draft.count({ where: { userId } })) >= 30)
        throw new HttpError(409, "Ən çox 30 qaralama saxlaya bilərsiniz");
      res.json(await prisma.draft.create({ data: { userId, data } }));
      return;
    }
    const id = req.params.id;
    if (!(await prisma.draft.updateMany({ where: { id, userId }, data: { data } })).count)
      throw new HttpError(404, "Qaralama tapılmadı");
    res.json({ id });
  }),
);
market.delete(
  "/drafts/:id",
  run(async (req, res) => {
    await prisma.draft.deleteMany({ where: { id: req.params.id, userId: req.user!.id } });
    res.json({ ok: true });
  }),
);
market.get(
  "/blocks",
  run(async (req, res) => {
    const rows = await prisma.block.findMany({
      where: { ownerId: req.user!.id },
      select: { target: { select: { id: true, firstName: true, lastName: true } } },
    });
    res.json({ items: rows.map((r) => r.target) });
  }),
);
market.put(
  "/blocks/:id",
  run(async (req, res) => {
    const ownerId = req.user!.id,
      targetId = req.params.id;
    if (ownerId === targetId || !(await prisma.user.count({ where: { id: targetId, deletedAt: null } })))
      throw new HttpError(400, "İstifadəçi seçin");
    await prisma.block.createMany({ data: [{ ownerId, targetId }], skipDuplicates: true });
    res.json({ ok: true });
  }),
);
market.delete(
  "/blocks/:id",
  run(async (req, res) => {
    await prisma.block.deleteMany({ where: { ownerId: req.user!.id, targetId: req.params.id } });
    res.json({ ok: true });
  }),
);
const content = z.string().trim().min(2).max(2000);
market.post(
  "/tickets",
  run(async (req, res) => {
    const data = z.object({ subject: content.pipe(z.string().max(100)), body: content }).parse(req.body);
    res.json(await prisma.ticket.create({ data: { userId: req.user!.id, ...data } }));
  }),
);
market.get(
  "/tickets",
  run(async (req, res) => {
    res.json({
      items: await prisma.ticket.findMany({ where: { userId: req.user!.id }, orderBy: { updatedAt: "desc" } }),
    });
  }),
);
market.get(
  "/queue",
  staff,
  run(async (req, res) => {
    res.json({
      items: await prisma.ticket.findMany({
        include: { user: { select: { firstName: true, lastName: true } } },
        orderBy: { updatedAt: "desc" },
      }),
    });
  }),
);
market.patch(
  "/queue/:id",
  staff,
  run(async (req, res) => {
    if(req.user!.role==="MODERATOR" && await prisma.user.count({where:{id:req.user!.id,reviewOnly:true}})) throw new HttpError(403,"Yalnız baxış icazəsi");
    const answer = content.parse(req.body.answer);
    const ticket = await prisma.ticket.update({ where: { id: req.params.id }, data: { answer } });
    await notify({
      userId: ticket.userId,
      type: "SUPPORT",
      title: "Dəstək cavabı",
      body: ticket.subject,
      link: "/destek",
    });
    await audit({ actorId: req.user!.id, entity: "Ticket", entityId: ticket.id, action: "TICKET_REPLY" });
    res.json({ ok: true });
  }),
);
market.post(
  "/announce",
  admin,
  run(async (req, res) => {
    const { title, body, shops, recipient } = z
      .object({ title: content.pipe(z.string().max(100)), body: content, shops: z.boolean(),recipient:z.string().trim().email().optional() })
      .parse(req.body);
    if(recipient){
      const target=await prisma.user.findFirst({where:{email:recipient.toLowerCase(),role:"USER",isBlocked:false,deletedAt:null}});
      if(!target)throw new HttpError(404,"Aktiv istifadəçi tapılmadı");
      await notify({userId:target.id,type:"ANNOUNCEMENT",title,body,link:"/bildirisler"});
      await audit({actorId:req.user!.id,entity:"User",entityId:target.id,action:"DIRECT_NOTICE"});
      res.json({count:1});return;
    }
    const count = await prisma.$executeRaw`INSERT INTO "Notification" (id,"userId",type,title,body)
 SELECT gen_random_uuid()::text,id,'ANNOUNCEMENT',${title},${body} FROM "User" WHERE "deletedAt" IS NULL AND NOT "isBlocked" AND id<>${req.user!.id} AND (NOT ${shops} OR "storeName" IS NOT NULL)`;
    await audit({
      actorId: req.user!.id,
      entity: "Notification",
      action: "ANNOUNCE",
      meta: { title, count, shops },
    });
    res.json({ count });
  }),
);
market.put(
  "/maintenance",
  admin,
  run(async (req, res) => {
    const value = String(z.boolean().parse(req.body.enabled));
    const key = "maintenance";
    await prisma.siteSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
    await audit({ actorId: req.user!.id, entity: "SiteSetting", action: "MAINTENANCE", meta: { value } });
    res.json({ ok: true });
  }),
);
