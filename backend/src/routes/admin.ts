import {publicListing} from "../services/visibility";
import { z } from "zod";
import {getIo} from "../lib/socketHub";
import { ListingStatus, Prisma, Role } from "@prisma/client";
import { Router } from "express";
import { config } from "../config";
import { HttpError } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { foldAz, slugify, sanitizeText } from "../lib/text";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireAuth, requireRole } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { bannerPatch, bannerSchema, categorySchema, rejectSchema, reportAdminSchema, settingsSchema, updateCategorySchema, userAdminSchema } from "../schemas";
import { audit, notify } from "../services/notify";
import { DEFAULT_SETTINGS, getSettings } from "../services/settings";
import { favoriteInclude } from "../services/listings";
import { ListingRecord, listingInclude, serializeListing } from "../services/serialize";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole("MODERATOR", "ADMIN", "SUPER_ADMIN"));
adminRouter.use(asyncHandler(async(req,res,next)=>{
  if(req.user?.role==="MODERATOR" && !["GET","HEAD"].includes(req.method) && await prisma.user.count({where:{id:req.user.id,reviewOnly:true}})) throw new HttpError(403,"Yalnız baxış icazəsi");
  if(req.user?.role==="MODERATOR"&& !["GET","HEAD"].includes(req.method)){
    const policy=await moderatorPolicy(req.user.id);
    if((req.path.startsWith("/reports/")&&!policy.reports)||(req.method==="DELETE"&&!policy.remove))
      throw new HttpError(403,"Bu əməliyyat üçün icazə yoxdur");
  }
  next();
}));
const policySchema=z.object({reports:z.boolean(),remove:z.boolean()});
async function moderatorPolicy(id:string){
 const row=await prisma.siteSetting.findUnique({where:{key:"moderator:"+id}});
 return row?policySchema.parse(JSON.parse(row.value)):{reports:true,remove:true};
}
adminRouter.get("/operations-check",requireRole("ADMIN","SUPER_ADMIN"),asyncHandler(async(req,res)=>{
 const [backup,risks]=await Promise.all([
  prisma.auditLog.findFirst({where:{entity:"Backup",action:"BACKUP_OK"},orderBy:{createdAt:"desc"},select:{createdAt:true}}),
  prisma.listing.groupBy({by:["userId"],where:{riskReason:{not:null},status:{in:["PENDING","ACTIVE"]},user:{role:"USER",deletedAt:null}},_count:{id:true},orderBy:{_count:{id:"desc"}},take:10})
 ]);
 const accounts=await prisma.user.findMany({where:{id:{in:risks.map(i=>i.userId)}},select:{id:true,firstName:true,lastName:true}});
 res.json({backup:backup?.createdAt??null,risks:risks.map(i=>({user:accounts.find(a=>a.id===i.userId),count:i._count.id})),
  checks:{SMTP:!!(config.smtp.host&&config.smtp.user&&config.smtp.pass),SMS:!!(process.env.SMS_GATEWAY_URL?.startsWith("https://")&&process.env.SMS_GATEWAY_TOKEN),
    Google:!!(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET),Cron:!!process.env.CRON_SECRET,
    Push:!!(process.env.VAPID_PRIVATE_KEY&&process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_SUBJECT)}});
}));

const pageOf = (v: unknown) => Math.min(100000, Math.max(1, parseInt(String(v),10)||1));
async function listingEnd(categoryId:string){
  const category=await prisma.category.findUniqueOrThrow({where:{id:categoryId},select:{durationDays:true}});
  return new Date(Date.now()+(category.durationDays??config.listingTtlDays)*86400000);
}
adminRouter.put("/limits/:id",requireRole("SUPER_ADMIN","ADMIN"),asyncHandler(async(req,res)=>{
  const {kind,monthlyLimit,durationDays,testFee}=z.object({
    testFee:z.number().int().min(0).max(100000).optional(),
    kind:z.enum(["USER","CATEGORY"]),monthlyLimit:z.number().int().min(0).max(100000).nullable(),
    durationDays:z.number().int().min(1).max(365).nullable().optional()
  }).parse(req.body);
  if(testFee!==undefined&&(process.env.STAGING_MODE!=="true"||req.user!.role!=="SUPER_ADMIN"||kind!=="CATEGORY"))throw new HttpError(403,"Yalnız sınaq mühitində baş admin qiymət təyin edə bilər");
  const id=req.params.id;
  if(kind==="USER")await prisma.user.update({where:{id,role:"USER"},data:{monthlyLimit}});
  else await prisma.category.update({where:{id,parentId:null},data:{monthlyLimit,durationDays,testFee}});
  await audit({actorId:req.user!.id,action:"LIMIT_CHANGE",entity:kind,entityId:id,meta:{monthlyLimit,durationDays,testFee}});
  res.json({message:"Limit saxlanıldı"});
}));
const staffOnly = requireRole("SUPER_ADMIN");
adminRouter.get("/permissions",asyncHandler(async(req,res)=>{
  const u=await prisma.user.findUniqueOrThrow({where:{id:req.user!.id},select:{role:true,reviewOnly:true}});
  res.json({policy:u.role==="MODERATOR"?await moderatorPolicy(req.user!.id):{reports:true,remove:true},canWrite:u.role!=="MODERATOR"||!u.reviewOnly,admin:u.role!=="MODERATOR"});
}));

adminRouter.get("/staff",staffOnly,asyncHandler(async(req,res)=>{
  const page=pageOf(req.query.page);
  const q=String(req.query.q||"").trim();
  const where:Prisma.UserWhereInput={role:{not:"USER"},deletedAt:null,
    OR:q?["email","firstName","lastName"].map(key=>({[key]:{contains:q,mode:"insensitive"}})):undefined};
  const [total,items]=await prisma.$transaction([
    prisma.user.count({where}),
    prisma.user.findMany({where,orderBy:[{role:"desc"},{id:"asc"}],take:20,skip:(page-1)*20,
      select:{id:true,firstName:true,lastName:true,email:true,role:true,reviewOnly:true,lastSeenAt:true,isBlocked:true}})
  ]);
  const policies=await prisma.siteSetting.findMany({where:{key:{in:items.map(i=>"moderator:"+i.id)}}});
  res.json({items:items.map(i=>({...i,policy:JSON.parse(policies.find(p=>p.key==="moderator:"+i.id)?.value||"null")})),total,pages:Math.max(1,Math.ceil(total/20))});
}));

adminRouter.post("/staff",staffOnly,asyncHandler(async(req,res)=>{
  const input=z.object({email:z.string().trim().email(),role:z.enum(["USER","MODERATOR","ADMIN","SUPER_ADMIN"]),
    previous:z.enum(["USER","MODERATOR","ADMIN","SUPER_ADMIN"]),policy:policySchema.optional(),reviewOnly:z.boolean().default(false)}).strict().parse(req.body);
  const changedId=await prisma.$transaction(async tx=>{
    const target=await tx.user.findFirst({where:{email:input.email.toLowerCase(),deletedAt:null}});
    if(!target || target.role!==input.previous) throw new HttpError(409,"Hesab tapılmadı və ya rol dəyişib");
    if(target.id===req.user!.id) throw new HttpError(400,"Öz rolunuzu dəyişə bilməzsiniz");
    if(input.role!=="USER" && (target.isBlocked || (target.suspendedUntil && target.suspendedUntil>new Date())))
      throw new HttpError(409,"Girişi məhdud hesabdır");
    if(target.role==="USER" && (!target.emailVerified || target.storeName || input.role==="USER"))
      throw new HttpError(400,"Təsdiqlənmiş e-poçtu olan şəxsi hesab seçin");
    const key="moderator:"+target.id;
    if(input.role!=="MODERATOR")await tx.siteSetting.deleteMany({where:{key}});
    else if(input.policy){
      const value=JSON.stringify(input.policy);
      await tx.siteSetting.upsert({where:{key},create:{key,value},update:{value}});
    }
    const reviewOnly=input.role==="MODERATOR" && input.reviewOnly;
    const changed=await tx.user.updateMany({where:{id:target.id,role:input.previous,deletedAt:null},data:{role:input.role,reviewOnly}});
    if(!changed.count) throw new HttpError(409,"Səhifəni yeniləyin");
    if(!await tx.user.count({where:{role:"SUPER_ADMIN",isBlocked:false,deletedAt:null}})) throw new HttpError(409,"Baş admin qalmalıdır");
    await tx.refreshToken.updateMany({where:{userId:target.id},data:{revoked:true}});
    await tx.auditLog.create({data:{actorId:req.user!.id,entity:"User",entityId:target.id,action:"STAFF_ROLE",
      meta:{previous:target.role,role:input.role,reviewOnly,...input.policy}}});
    return target.id;
  },{isolationLevel:"Serializable"});
  getIo()?.in("user:"+changedId).disconnectSockets(true);
  res.json({message:"Rol yeniləndi. Hesaba yenidən giriş tələb olunur."});
}));

adminRouter.post("/users/:id/care",requireRole("ADMIN","SUPER_ADMIN"),asyncHandler(async(req,res)=>{
  const {kind,text}=z.object({kind:z.enum(["NOTE","MESSAGE","NAME"]),text:z.string().trim().min(1).max(500)}).parse(req.body);
  const target=await prisma.user.findFirst({where:{id:req.params.id,role:"USER",deletedAt:null}});
  if(!target)throw new HttpError(404,"İstifadəçi tapılmadı");
  if(kind==="MESSAGE")await notify({userId:target.id,type:"ANNOUNCEMENT",title:"İdarə heyətindən bildiriş",body:sanitizeText(text)});
  else{
    const [firstName,...rest]=sanitizeText(text).split(/\s+/),lastName=rest.join(" ");
    if(kind==="NAME" && (!lastName || firstName.length>60 || lastName.length>60))throw new HttpError(400,"Ad və soyadı yoxlayın");
    await prisma.user.update({where:{id:target.id,role:"USER"},data:kind==="NAME"?{firstName,lastName}:{adminMemo:sanitizeText(text)}});
  }
  await audit({actorId:req.user!.id,action:"USER_"+kind,entity:"User",entityId:target.id});
  res.json({message:"Əməliyyat tamamlandı"});
}));
adminRouter.post("/users/:id/sessions",requireRole("ADMIN","SUPER_ADMIN"),asyncHandler(async(req,res)=>{
  const result=await prisma.refreshToken.updateMany({where:{user:{id:req.params.id,role:"USER"},revoked:false},data:{revoked:true}});
  if(result.count)getIo()?.in("user:"+req.params.id).disconnectSockets(true);
  await audit({actorId:req.user!.id,action:"SESSION_END",entity:"User",entityId:req.params.id,meta:{count:result.count}});
  res.json({message:"Bağlanan sessiyalar: "+result.count});
}));

adminRouter.get(
  "/stats",
  asyncHandler(async (_req, res) => {
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const since = new Date();
    since.setDate(since.getDate() - 13);
    since.setHours(0, 0, 0, 0);

    const [
      usersTotal,
      usersActive,
      listingsTotal,
      listingsActive,
      listingsPending,
      listingsSold,
      reportsOpen,
      messagesTotal,
      recentListings,
      recentUsers,
      byCategory,
    ] = await Promise.all([
      prisma.user.count({ where: { role:"USER", deletedAt: null } }),
      prisma.user.count({ where: { role:"USER", deletedAt: null, isBlocked: false, lastSeenAt: { gte: weekAgo } } }),
      prisma.listing.count({ where: { status: { not: "DELETED" } } }),
      prisma.listing.count({ where: publicListing() }),
      prisma.listing.count({ where: { status: "PENDING" } }),
      prisma.listing.count({ where: { status: "SOLD" } }),
      prisma.report.count({ where: { status: { in: ["OPEN", "REVIEWING"] } } }),
      prisma.message.count(),
      prisma.listing.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
      prisma.user.findMany({ where: { role:"USER", createdAt: { gte: since } }, select: { createdAt: true } }),
      prisma.category.findMany({
        where: { parentId: null },
        select: { name: true, _count: { select: { listings: { where: { status: { not: "DELETED" } } } } } },
        orderBy: { sortOrder: "asc" },
      }),
    ]);

    const days: string[] = [];
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      days.push(d.toISOString().slice(0, 10));
    }
    const bucket = (rows: { createdAt: Date }[]) => {
      const map = Object.fromEntries(days.map((day) => [day, 0]));
      for (const row of rows) {
        const key = row.createdAt.toISOString().slice(0, 10);
        if (map[key] !== undefined) map[key] += 1;
      }
      return days.map((date) => ({ date, count: map[date] }));
    };

    const [recentAudit, latestListings, latestReports, latestPeople] = await Promise.all([
      prisma.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 8,
        include: { actor: { select: { firstName: true, lastName: true } } },
      }),
      prisma.listing.findMany({
        where: { status: { not: "DELETED" } },
        orderBy: { createdAt: "desc" },
        take: 6,
        select: { id: true, title: true, slug: true, status: true, price: true, createdAt: true },
      }),
      prisma.report.findMany({
        orderBy: { createdAt: "desc" },
        take: 6,
        include: { listing: { select: { title: true, slug: true } } },
      }),
      prisma.user.findMany({
        where: { role:"USER", deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 6,
        select: { id: true, firstName: true, lastName: true, email: true, role: true, createdAt: true },
      }),
    ]);

    res.json({
      usersTotal,
      usersActive,
      listingsTotal,
      listingsActive,
      listingsPending,
      listingsSold,
      reportsOpen,
      messagesTotal,
      listingsByDay: bucket(recentListings),
      usersByDay: bucket(recentUsers),
      listingsByCategory: byCategory.map((item) => ({ name: item.name, count: item._count.listings })),
      recentAudit:recentAudit.map(({meta,...row})=>row),
      latestListings: latestListings.map((item) => ({ ...item, price: Number(item.price) })),
      latestReports,
      latestPeople,
    });
  }),
);

adminRouter.get(
  "/badges",
  asyncHandler(async (_req, res) => {
    const [pending, reports] = await Promise.all([
      prisma.listing.count({ where: { status: "PENDING" } }),
      prisma.report.count({ where: { status: { in: ["OPEN", "REVIEWING"] } } }),
    ]);
    res.json({ pending, reports });
  }),
);

adminRouter.get(
  "/users",
  requireRole("ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || "").trim();
    const stores=req.query.stores==="1";
    const blocked = req.query.blocked === "true" ? true : req.query.blocked === "false" ? false : undefined;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = 20;
    const where: Prisma.UserWhereInput = { deletedAt: null };
    where.role="USER";
    if(stores) where.storeName={not:null};
    if (blocked !== undefined) where.isBlocked = blocked;
    if (q) {
      where.OR = [
        { firstName: { contains: q, mode: "insensitive" } },
        { lastName: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { phone: { contains: q } },{storeName:{contains:q,mode:"insensitive"}},
      ];
    }
    const [total, items] = await prisma.$transaction([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          role: true,
          isBlocked: true,
          storeName:true,storePlan:true,storeLimit:true,storeFeatured:true,
          emailVerified: true,
          phoneVerified: true,
          createdAt: true,
          lastSeenAt: true,
          avatarUrl: true,
          _count: { select: { listings: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
  }),
);

adminRouter.get(
  "/users/:id",
  requireRole("ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.params.id,role:"USER" },
      include: {
        city: true,
        listings: {
          where: { status: { not: "DELETED" } },
          include: { images: { take: 1, orderBy: { isCover: "desc" } }, city: true },
          orderBy: { createdAt: "desc" },
          take: 20,
        },
      },
    });
    if (!user || user.deletedAt) throw new HttpError(404, "İstifadəçi tapılmadı");
    res.json({
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        bio: user.bio,
        monthlyLimit:user.monthlyLimit,adminMemo:user.adminMemo,blockReason:user.blockReason,
        ...(req.user!.role==="SUPER_ADMIN"&&process.env.STAGING_MODE==="true"?{testCredit:user.testCredit,testBonus:user.testBonus}:{}),
        avatarUrl: user.avatarUrl,
        isBlocked: user.isBlocked, storeName:user.storeName, trustedSeller:user.trustedSeller,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        createdAt: user.createdAt,
        lastSeenAt: user.lastSeenAt,
        city: user.city,
        listings: user.listings.map((listing) => ({ ...listing, price: Number(listing.price) })),
      },
    });
  }),
);

adminRouter.patch(
  "/users/:id",
  requireRole("ADMIN", "SUPER_ADMIN"),
  validate(userAdminSchema),
  asyncHandler(async (req, res) => {
    if (req.params.id === req.user!.id) throw new HttpError(400, "Öz hesabınızı bu formada dəyişə bilməzsiniz");
    const target = await prisma.user.findUnique({ where: { id: req.params.id,role:"USER" } });
    if (!target || target.deletedAt) throw new HttpError(404, "İstifadəçi tapılmadı");
    const body = req.body as { blockReason?:string; role?: Role; isBlocked?: boolean; storeName?:string|null; trustedSeller?:boolean };
    if(body.role!==undefined) throw new HttpError(403,"Rollar yalnız idarə heyəti bölməsində dəyişdirilir");
    if(body.storeName===null)await prisma.team.deleteMany({where:{store:target.id}});
    const user = await prisma.user.update({
      where: { id: target.id,role:"USER" },
      data: {

        blockReason:body.isBlocked===undefined?undefined:body.isBlocked?body.blockReason||null:null,
        isBlocked: body.isBlocked, storeName:body.storeName, trustedSeller:body.trustedSeller,
        ...(body.storeName===null?{storeSlug:null,vacation:false,storeLogo:null,storeCover:null,storeHours:null,storeAbout:null,storePlan:"Standart",storeLimit:null,storeFeatured:false}:{}),
        followers: body.storeName === null ? { deleteMany: {} } : undefined,
      },
    });
    if(body.isBlocked)getIo()?.in("user:"+target.id).disconnectSockets(true);
    if(body.isBlocked) await prisma.refreshToken.updateMany({where:{userId:target.id},data:{revoked:true}});
    await audit({ actorId: req.user!.id, action: "USER_UPDATE", entity: "User", entityId: user.id, meta: body });
    res.json({ message: "İstifadəçi yeniləndi", user: { id: user.id, role: user.role, isBlocked: user.isBlocked } });
  }),
);

adminRouter.delete(
  "/users/:id",
  requireRole("SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    if (req.params.id === req.user!.id) throw new HttpError(400, "Öz hesabınızı silə bilməzsiniz");
    const target = await prisma.user.findUnique({ where: { id: req.params.id,role:"USER" } });
    if (!target || target.deletedAt) throw new HttpError(404, "İstifadəçi tapılmadı");
    await prisma.$transaction([
      prisma.listing.updateMany({ where: { userId: target.id, status: { not: "DELETED" } }, data: { selfHidden:false, status: "HIDDEN" } }),
      prisma.refreshToken.updateMany({ where: { userId: target.id }, data: { revoked: true } }),
      prisma.user.update({
        where: { id: target.id,role:"USER" },
        data: {
          deletedAt: new Date(),
          isBlocked: true,
          email: `silinib-${target.id}@alver.local`,
          phone: `deleted-${target.id.slice(0, 18)}`,
          firstName: "Silinmiş",
          lastName: "istifadəçi",
          bio: null,
          avatarUrl: null,
        },
      }),
    ]);
    await audit({ actorId: req.user!.id, action: "USER_DELETE", entity: "User", entityId: target.id });
    res.json({ message: "İstifadəçi silindi" });
  }),
);

const LISTING_STATUSES: ListingStatus[] = ["PENDING", "ACTIVE", "REJECTED", "HIDDEN", "SOLD", "EXPIRED", "DELETED"];

adminRouter.get(
  "/listings",
  asyncHandler(async (req, res) => {
    const statusRaw = typeof req.query.status === "string" ? req.query.status : "";
    const status = LISTING_STATUSES.includes(statusRaw as ListingStatus) ? (statusRaw as ListingStatus) : undefined;
    const q = String(req.query.q || "").trim();
    const category = typeof req.query.category === "string" ? req.query.category : "";
    const city = typeof req.query.city === "string" ? req.query.city : "";
    const featured = req.query.featured === "1";
    const sort = String(req.query.sort || "new");
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = 12;
    const where: Prisma.ListingWhereInput = {};
    if (typeof req.query.owner==="string" && req.query.owner) where.userId=req.query.owner;
    if (featured) where.isFeatured = true;
    if(req.query.risk==="1") where.riskReason={not:null};
    if(req.query.requests==="1") where.requestedPromotion={not:null};
    if (category) where.category = { OR: [{ id: category }, { slug: category }] };
    if (city) where.city = { OR: [{ id: city }, { slug: city }] };
    if (q) {
      const asNumber = Number(q.replace(/^#/, ""));
      const folded = foldAz(q);
      where.AND = [
        {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { searchText: { contains: folded } },
            { brand: { contains: q, mode: "insensitive" } },
            { user: { email: { contains: q, mode: "insensitive" } } },
            { user: { firstName: { contains: q, mode: "insensitive" } } },
            { user: { lastName: { contains: q, mode: "insensitive" } } },
            ...(Number.isInteger(asNumber) && asNumber > 0 ? [{ publicNumber: asNumber }] : []),
          ],
        },
      ];
    }
    const countedWhere: Prisma.ListingWhereInput = { ...where };
    if(status==="ACTIVE") Object.assign(where,publicListing());
    else if(status) where.status=status;
    else where.status={not:"DELETED"};
    const orderBy: Prisma.ListingOrderByWithRelationInput =
      sort === "price-asc" ? { price: "asc" } : sort === "price-desc" ? { price: "desc" } : sort === "views" ? { viewCount: "desc" } : { createdAt: "desc" };
    const [total, rows, grouped, active] = await prisma.$transaction([
      prisma.listing.count({ where }),
      prisma.listing.findMany({
        where,
        include: {
          ...favoriteInclude(undefined),
          _count: { select: { reports: true, conversations: true, offers: true } },
        },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.listing.groupBy({ by: ["status"], where: countedWhere, _count: { _all: true }, orderBy: { status: "asc" } }),
      prisma.listing.count({where:{...countedWhere,...publicListing()}}),
    ]);
    const counts: Record<string, number> = {};
    for (const item of grouped) {
      const raw = item._count;
      counts[item.status] = raw && typeof raw === "object" ? raw._all || 0 : 0;
    }
    counts.ALL=Object.entries(counts).reduce((sum,[k,n])=>sum+(k==="DELETED"?0:n),0);
    counts.ACTIVE=active;
    res.json({
      items: rows.map((row) => ({
        ...serializeListing(row as ListingRecord, { showPhone: true, ownerView: true }),
        riskReason:row.riskReason,
        reports: row._count.reports,
        conversations: row._count.conversations,
        offers: row._count.offers,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      counts,
    });
  }),
);

adminRouter.get(
  "/listings/:id",
  asyncHandler(async (req, res) => {
    const listing = await prisma.listing.findUnique({
      where: { id: req.params.id },
      include: {
        ...listingInclude,
        favorites: { where: { userId: "__none__" }, select: { userId: true } },
        reports: {
          orderBy: { createdAt: "desc" },
          take: 12,
          include: { reporter: { select: { firstName: true, lastName: true } } },
        },
        _count: { select: { reports: true, conversations: true, offers: true, favorites: true } },
      },
    });
    if (!listing) throw new HttpError(404, "Elan tapılmadı");
    res.json({
      history:await prisma.auditLog.findMany({where:{entity:"Listing",entityId:listing.id},orderBy:{createdAt:"desc"},take:30,
        select:{action:true,createdAt:true,actor:{select:{firstName:true,lastName:true}}}}),
      listing: serializeListing(listing as ListingRecord, { showPhone: true, ownerView: true }),
      reports: listing.reports.map((report) => ({
        id: report.id,
        reason: report.reason,
        details: report.details,
        status: report.status,
        createdAt: report.createdAt,
        reporter: report.reporter,
      })),
      counts: listing._count,
    });
  }),
);

adminRouter.post(
  "/listings/bulk",
  asyncHandler(async (req, res) => {
    const ids = Array.isArray(req.body.ids) ? (req.body.ids as string[]) : [];
    const action = String(req.body.action || "");
    if (!ids.length || ids.length > 50) throw new HttpError(400, "Ən çox 50 elan seçin");
    if (!["approve", "hide", "feature", "unfeature", "sold", "restore", "reject"].includes(action)) {
      throw new HttpError(400, "Əməliyyat tanınmadı");
    }
    const reason = sanitizeText(String(req.body.reason || ""));
    if (action === "reject" && reason.length < 3) throw new HttpError(400, "Rədd səbəbini yazın");
    const unique=z.array(z.string().uuid()).parse([...new Set(ids)]);
    let changed=0;
    for(const listing of await prisma.listing.findMany({where:{id:{in:unique}}})){
      if(await moderate(listing,action,req.user!.id,reason,true))changed++;
    }
    const skipped=unique.length-changed;
    res.json({changed,skipped,message:changed?changed+" elan yeniləndi · "+skipped+" keçildi":"Dəyişiklik edilmədi"});
  }),
);

async function listingOr404(id: string) {
  const listing = await prisma.listing.findUnique({ where: { id } });
  if (!listing) throw new HttpError(404, "Elan tapılmadı");
  return listing;
}

adminRouter.post("/listings/:id/promotion",requireRole("ADMIN","SUPER_ADMIN"),asyncHandler(async(req,res)=>{
  const plan = String(req.body.plan || "");
  if(!["VIP","PREMIUM","BUMP","CLEAR","DECLINE"].includes(plan)) throw new HttpError(400,"Paket seçin");
  const listing=await listingOr404(req.params.id);
  const days=Number(req.body.days || 7);
  if(!Number.isInteger(days)||days<1||days>30) throw new HttpError(400,"Müddət 1–30 gün olmalıdır");
  if(!["CLEAR","DECLINE"].includes(plan) && (listing.status!=="ACTIVE" || listing.expiresAt<=new Date())) throw new HttpError(400,"Yalnız aktiv elan üçün mümkündür");
  const changes:Prisma.ListingUpdateInput={requestedPromotion:null};
  if(plan==="BUMP") changes.bumpedAt=new Date();
  else if(plan!=="DECLINE"){
    changes.promotion=plan==="CLEAR"?null:plan;
    changes.promotionUntil=plan==="CLEAR"?null:new Date(Math.min(listing.expiresAt.getTime(),Date.now()+days*86400000));
    if(plan==="CLEAR") changes.bumpedAt=listing.createdAt;
  }
  await prisma.listing.update({where:{id:listing.id},data:changes});
  await audit({actorId:req.user!.id,action:"LISTING_PROMOTION",entity:"Listing",entityId:listing.id,meta:{plan,days}});
  res.json({message:"Elanın tanıtımı yeniləndi"});
}));

async function moderate(item:Awaited<ReturnType<typeof listingOr404>>,action:string,actorId:string,reason="",bulk=false){
  const {id,status}=item;
  const data:Prisma.ListingUpdateManyMutationInput={};
  if(action==="approve"&&status==="PENDING" || action==="restore"&&["HIDDEN","EXPIRED"].includes(status)){
    Object.assign(data,{status:"ACTIVE",soldAt:null,selfHidden:false,rejectionReason:null,
      expiresAt:await listingEnd(item.categoryId),expiryNotified:false});
  }else if(action==="reject"&&["PENDING","ACTIVE"].includes(status)){
    data.status="REJECTED";
    data.rejectionReason=reason;
  }else if(status==="ACTIVE"&&action==="hide"){
    data.status="HIDDEN";
    data.selfHidden=false;
  }else if(status==="ACTIVE"&&action==="sold"){
    data.status="SOLD";
    data.soldAt=new Date();
  }else if(status==="ACTIVE"&&["feature","unfeature"].includes(action)){
    data.isFeatured=action==="feature";
    if(item.isFeatured===data.isFeatured)return false;
  }else return false;

  const changed=await prisma.$transaction(async tx=>{
    const result=await tx.listing.updateMany({where:{id,status,updatedAt:item.updatedAt},data});
    if(!result.count)return false;
    await tx.auditLog.create({data:{actorId,entity:"Listing",entityId:id,action:"LISTING_"+action.toUpperCase(),
      meta:{bulk,reason,previous:status}}});
    return true;
  });
  if(changed&&action==="approve") await notify({userId:item.userId,type:"LISTING_APPROVED",title:"Elan təsdiqləndi",body:item.title+" elanı yayımlandı.",link:"/elan/"+item.slug});
  if(changed&&action==="reject") await notify({userId:item.userId,type:"LISTING_REJECTED",title:"Elan rədd edildi",body:item.title+": "+reason,link:"/hesab"});
  return changed;
}

for(const action of ["approve","reject","hide","sold","feature","restore"]){
  adminRouter.post("/listings/:id/"+action,...(action==="reject"?[validate(rejectSchema)]:[]),asyncHandler(async(req,res)=>{
    const item=await listingOr404(req.params.id);
    if(action==="approve"&&item.status==="ACTIVE"){res.json({message:"Dəyişiklik edilmədi"});return;}
    const op=action==="feature"&&item.isFeatured?"unfeature":action;
    if(!await moderate(item,op,req.user!.id,action==="reject"?sanitizeText(req.body.reason):""))
      throw new HttpError(409,"Elanın cari vəziyyəti bu əməliyyata uyğun deyil");
    res.json({message:"Elan yeniləndi",isFeatured:op==="feature"});
  }));
}

// Returning an ad from trash always requires fresh moderation.
adminRouter.post("/listings/:id/recover",requireRole("ADMIN","SUPER_ADMIN"),asyncHandler(async(req,res)=>{
  await prisma.$transaction(async tx=>{
    const result=await tx.listing.updateMany({where:{id:req.params.id,status:"DELETED",soldAt:null,user:{deletedAt:null,isBlocked:false}},
      data:{status:"PENDING",isFeatured:false,requestedPromotion:null,selfHidden:false}});
    if(!result.count)throw new HttpError(409,"Bu elan bərpa edilə bilməz");
    await tx.auditLog.create({data:{entity:"Listing",entityId:req.params.id,actorId:req.user!.id,action:"LISTING_RECOVER"}});
  });
  res.json({message:"Elan yoxlamaya qaytarıldı"});
}));

adminRouter.delete(
  "/listings/:id",
  asyncHandler(async (req, res) => {
    await listingOr404(req.params.id);
    await prisma.listing.update({ where: { id: req.params.id }, data: { status: "DELETED" } });
    await audit({ actorId: req.user!.id, action: "LISTING_DELETE", entity: "Listing", entityId: req.params.id });
    res.json({ message: "Elan silindi" });
  }),
);

adminRouter.get(
  "/categories",
  requireRole("ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (_req, res) => {
    const items = await prisma.category.findMany({
      orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }],
      include: { children: { orderBy: { sortOrder: "asc" } } },
    });
    res.json({ items: items.filter((item) => !item.parentId) });
  }),
);

adminRouter.post(
  "/categories",
  requireRole("ADMIN", "SUPER_ADMIN"),
  validate(categorySchema),
  asyncHandler(async (req, res) => {
    const body = req.body as { name: string; icon?: string | null; imageUrl?: string | null; parentId?: string | null; sortOrder?: number; isActive?: boolean };
    if (body.parentId) {
      const parent = await prisma.category.findUnique({ where: { id: body.parentId } });
      if (!parent || parent.parentId) throw new HttpError(400, "Alt kateqoriya yalnız əsas kateqoriyaya bağlana bilər");
    }
    const base = slugify(body.name);
    let slug = base;
    let i = 2;
    while (await prisma.category.findUnique({ where: { slug } })) {
      slug = `${base}-${i}`;
      i += 1;
    }
    const category = await prisma.category.create({
      data: {
        name: sanitizeText(body.name),
        slug,
        icon: body.icon || null,
        imageUrl: body.imageUrl || null,
        parentId: body.parentId || null,
        sortOrder: body.sortOrder ?? 0,
        isActive: body.isActive ?? true,
      },
    });
    await audit({ actorId: req.user!.id, action: "CATEGORY_CREATE", entity: "Category", entityId: category.id });
    res.status(201).json({ message: "Kateqoriya yaradıldı", category });
  }),
);

adminRouter.patch(
  "/categories/:id",
  requireRole("ADMIN", "SUPER_ADMIN"),
  validate(updateCategorySchema),
  asyncHandler(async (req, res) => {
    const current = await prisma.category.findUnique({ where: { id: req.params.id } });
    if (!current) throw new HttpError(404, "Kateqoriya tapılmadı");
    const body = req.body as { name?: string; icon?: string | null; imageUrl?: string | null; parentId?: string | null; sortOrder?: number; isActive?: boolean };
    if (body.parentId) {
      if (body.parentId === current.id) throw new HttpError(400, "Kateqoriya özünə bağlana bilməz");
      const parent = await prisma.category.findUnique({ where: { id: body.parentId } });
      if (!parent || parent.parentId) throw new HttpError(400, "Yalnız əsas kateqoriya seçilə bilər");
    }
    const category = await prisma.category.update({
      where: { id: current.id },
      data: {
        name: body.name ? sanitizeText(body.name) : undefined,
        icon: body.icon === undefined ? undefined : body.icon,
        imageUrl: body.imageUrl === undefined ? undefined : body.imageUrl,
        parentId: body.parentId === undefined ? undefined : body.parentId,
        sortOrder: body.sortOrder,
        isActive: body.isActive,
      },
    });
    await audit({ actorId: req.user!.id, action: "CATEGORY_UPDATE", entity: "Category", entityId: category.id });
    res.json({ message: "Kateqoriya yeniləndi", category });
  }),
);

adminRouter.delete(
  "/categories/:id",
  requireRole("ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const count = await prisma.listing.count({
      where: { OR: [{ categoryId: req.params.id }, { subcategoryId: req.params.id }], status: { not: "DELETED" } },
    });
    const children = await prisma.category.count({ where: { parentId: req.params.id } });
    if (count || children) throw new HttpError(400, "Bu kateqoriyada elan və ya alt kateqoriya var");
    await prisma.category.delete({ where: { id: req.params.id } });
    await audit({ actorId: req.user!.id, action: "CATEGORY_DELETE", entity: "Category", entityId: req.params.id });
    res.json({ message: "Kateqoriya silindi" });
  }),
);

adminRouter.get(
  "/reports",
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const page=pageOf(req.query.page);
    const items = await prisma.report.findMany({
      where: status ? { status: status as never } : undefined,
      include: {
        listing: { select: { id: true, title: true, slug: true, status: true } },
        reporter: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
      orderBy: [{ createdAt: "desc" },{id:"desc"}],
      skip:(page-1)*30, take:31,
    });
    res.json({ items:items.slice(0,30),hasMore:items.length>30 });
  }),
);

adminRouter.patch(
  "/reports/:id",
  validate(reportAdminSchema),
  asyncHandler(async (req, res) => {
    const report = await prisma.report.findUnique({ where: { id: req.params.id }, include: { listing: true } });
    if (!report) throw new HttpError(404, "Şikayət tapılmadı");
    const body = req.body as { status: "OPEN" | "REVIEWING" | "RESOLVED" | "DISMISSED"; adminNote?: string };
    if(report.status==="RESOLVED" || report.status==="DISMISSED") throw new HttpError(409,"Şikayət artıq bağlanıb");
    const updated = await prisma.report.update({
      where: { id: report.id,status:report.status },
      data: {
        status: body.status,
        adminNote: body.adminNote ? sanitizeText(body.adminNote) : report.adminNote,
        resolvedById: body.status === "RESOLVED" || body.status === "DISMISSED" ? req.user!.id : null,
      },
    });
    if (body.status === "RESOLVED" || body.status === "DISMISSED") {
      await notify({
        userId: report.reporterId,
        type: "REPORT_RESULT",
        title: "Şikayət nəticəsi",
        body: body.adminNote ? sanitizeText(body.adminNote) : `${report.listing.title} elanı üzrə şikayətiniz nəzərdən keçirildi.`,
        link: `/elan/${report.listing.slug}`,
      });
    }
    await audit({ actorId: req.user!.id, action: "REPORT_UPDATE", entity: "Report", entityId: report.id, meta: { status: body.status } });
    res.json({ message: "Şikayət yeniləndi", report: updated });
  }),
);

adminRouter.get(
  "/reviews",
  requireRole("ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const page=pageOf(req.query.page);
    const items = await prisma.review.findMany({
      select: { id:true, rating:true,
        reviewer: { select: { firstName: true, lastName: true } },
        reviewee: { select: { firstName: true, lastName: true } },
        listing: { select: { title: true, slug: true } },
      },
      orderBy: [{ createdAt: "desc" },{id:"desc"}],
      skip:(page-1)*30, take:31,
    });
    res.json({ items:items.slice(0,30),hasMore:items.length>30 });
  }),
);

adminRouter.delete(
  "/reviews/:id",
  requireRole("ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    await prisma.review.delete({ where: { id: req.params.id } });
    await audit({ actorId: req.user!.id, action: "REVIEW_DELETE", entity: "Review", entityId: req.params.id });
    res.json({ message: "Bal silindi" });
  }),
);

adminRouter.get(
  "/settings",
  requireRole("SUPER_ADMIN"),
  asyncHandler(async (_req, res) => {
    res.json(await getSettings());
  }),
);

adminRouter.patch(
  "/settings",
  requireRole("SUPER_ADMIN"),
  validate(settingsSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as Record<string, string>;
    const entries = Object.entries(body).filter(([key, value]) => key in DEFAULT_SETTINGS && value !== undefined);
    await prisma.$transaction(
      entries.map(([key, value]) =>
        prisma.siteSetting.upsert({
          where: { key },
          update: { value: String(value) },
          create: { key, value: String(value) },
        }),
      ),
    );
    await audit({ actorId: req.user!.id, action: "SETTINGS_UPDATE", entity: "SiteSetting", meta: body });
    res.json({ message: "Tənzimləmələr yadda saxlandı", settings: await getSettings() });
  }),
);

adminRouter.get(
  "/banners",
  requireRole("ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (_req, res) => {
    const items = await prisma.banner.findMany({ orderBy: { sortOrder: "asc" } });
    res.json({ items });
  }),
);

adminRouter.post(
  "/banners",
  requireRole("ADMIN", "SUPER_ADMIN"),
  validate(bannerSchema),
  asyncHandler(async (req, res) => {
    const banner = await prisma.banner.create({ data: req.body });
    await audit({actorId:req.user!.id,action:"BANNER_CREATE",entity:"Banner",entityId:banner.id});
    res.status(201).json({ message: "Banner əlavə edildi", banner });
  }),
);

adminRouter.patch(
  "/banners/:id",
  requireRole("ADMIN", "SUPER_ADMIN"),
  validate(bannerPatch),
  asyncHandler(async (req, res) => {
    const banner = await prisma.banner.update({ where: { id: req.params.id }, data: req.body });
    await audit({actorId:req.user!.id,action:"BANNER_UPDATE",entity:"Banner",entityId:banner.id});
    res.json({ message: "Banner yeniləndi", banner });
  }),
);

adminRouter.delete(
  "/banners/:id",
  requireRole("ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    await prisma.banner.delete({ where: { id: req.params.id } });
    await audit({actorId:req.user!.id,action:"BANNER_DELETE",entity:"Banner",entityId:req.params.id});
    res.json({ message: "Banner silindi" });
  }),
);

adminRouter.get(
  "/cities",
  requireRole("ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (_req, res) => {
    const items = await prisma.city.findMany({
      orderBy: { sortOrder: "asc" },
      include: {
        districts: { orderBy: { name: "asc" } },
        _count: { select: { listings: true } },
      },
    });
    res.json({ items });
  }),
);

adminRouter.post(
  "/cities",
  requireRole("ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const name = sanitizeText(String(req.body.name || ""));
    if (name.length < 2) throw new HttpError(400, "Şəhər adını yazın");
    let slug = slugify(name);
    let index = 2;
    while (await prisma.city.findUnique({ where: { slug } })) {
      slug = `${slugify(name)}-${index}`;
      index += 1;
    }
    const city = await prisma.city.create({
      data: { name, slug, sortOrder: Number(req.body.sortOrder || 0) },
    });
    await audit({ actorId: req.user!.id, action: "CITY_CREATE", entity: "City", entityId: city.id });
    res.status(201).json({ message: "Şəhər əlavə edildi", city });
  }),
);

adminRouter.patch(
  "/cities/:id",
  requireRole("ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const name = req.body.name ? sanitizeText(String(req.body.name)) : undefined;
    const city = await prisma.city.update({
      where: { id: req.params.id },
      data: {
        name,
        sortOrder: req.body.sortOrder === undefined ? undefined : Number(req.body.sortOrder),
      },
    });
    await audit({ actorId: req.user!.id, action: "CITY_UPDATE", entity: "City", entityId: city.id });
    res.json({ message: "Şəhər yeniləndi", city });
  }),
);

adminRouter.delete(
  "/cities/:id",
  requireRole("ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const [listings, users, districts] = await Promise.all([
      prisma.listing.count({ where: { cityId: req.params.id } }),
      prisma.user.count({ where: { cityId: req.params.id } }),
      prisma.district.count({ where: { cityId: req.params.id } }),
    ]);
    if (listings || users || districts) throw new HttpError(400, "Bu şəhərdə elan, istifadəçi və ya rayon var");
    await prisma.city.delete({ where: { id: req.params.id } });
    await audit({ actorId: req.user!.id, action: "CITY_DELETE", entity: "City", entityId: req.params.id });
    res.json({ message: "Şəhər silindi" });
  }),
);

adminRouter.post(
  "/cities/:id/districts",
  requireRole("ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const name = sanitizeText(String(req.body.name || ""));
    if (name.length < 2) throw new HttpError(400, "Rayon adını yazın");
    const city = await prisma.city.findUnique({ where: { id: req.params.id } });
    if (!city) throw new HttpError(404, "Şəhər tapılmadı");
    let slug = slugify(name);
    let index = 2;
    while (await prisma.district.findUnique({ where: { cityId_slug: { cityId: city.id, slug } } })) {
      slug = `${slugify(name)}-${index}`;
      index += 1;
    }
    const district = await prisma.district.create({ data: { name, slug, cityId: city.id } });
    await audit({ actorId: req.user!.id, action: "DISTRICT_CREATE", entity: "District", entityId: district.id });
    res.status(201).json({ message: "Rayon əlavə edildi", district });
  }),
);

adminRouter.delete(
  "/districts/:id",
  requireRole("ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const listings = await prisma.listing.count({ where: { districtId: req.params.id } });
    if (listings) throw new HttpError(400, "Bu rayonda elan var");
    await prisma.district.delete({ where: { id: req.params.id } });
    await audit({ actorId: req.user!.id, action: "DISTRICT_DELETE", entity: "District", entityId: req.params.id });
    res.json({ message: "Rayon silindi" });
  }),
);

adminRouter.get(
  "/conversations",
  requireRole("ADMIN","SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || "").trim();
    const page=pageOf(req.query.page);
    const items = await prisma.conversation.findMany({
      where: q
        ? {
            OR: [
              { listing: { title: { contains: q, mode: "insensitive" } } },
              { buyer: { firstName: { contains: q, mode: "insensitive" } } },
              { seller: { firstName: { contains: q, mode: "insensitive" } } },
            ],
          }
        : undefined,
      include: {
        listing: { select: { id: true, title: true, slug: true, price: true } },
        buyer: { select: { id: true, firstName: true, lastName: true } },
        seller: { select: { id: true, firstName: true, lastName: true } },
        messages: { orderBy: { createdAt: "desc" }, take: 1 },
        _count: { select: { messages: true } },
      },
      orderBy: [{ lastMessageAt: "desc" },{id:"desc"}],
      skip:(page-1)*30, take:31,
    });
    res.json({
      hasMore:items.length>30,items: items.slice(0,30).map((item) => ({
        ...item,
        listing: { ...item.listing, price: Number(item.listing.price) },
      })),
    });
  }),
);

adminRouter.get(
  "/conversations/:id",
  requireRole("ADMIN","SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const conversation = await prisma.conversation.findUnique({
      where: { id: req.params.id },
      include: {
        listing: { select: { id: true, title: true, slug: true, price: true } },
        buyer: { select: { id: true, firstName: true, lastName: true, email: true } },
        seller: { select: { id: true, firstName: true, lastName: true, email: true } },
        messages: { orderBy: [{ createdAt: "desc" },{id:"desc"}], skip: Math.max(0, Math.trunc(Number(req.query.page) || 1) - 1) * 200, take: 201, include: { sender: { select: { firstName: true, lastName: true } } } },
      },
    });
    if (!conversation) throw new HttpError(404, "Yazışma tapılmadı");
    await audit({actorId:req.user!.id,action:"CHAT_VIEW",entity:"Conversation",entityId:conversation.id});
    res.json({
      conversation: {
        ...conversation,
        hasMore: conversation.messages.length > 200,
        messages: conversation.messages.slice(0,200).reverse(),
        listing: { ...conversation.listing, price: Number(conversation.listing.price) },
      },
    });
  }),
);

adminRouter.get(
  "/offers",
  asyncHandler(async (req, res) => {
    const page=pageOf(req.query.page);
    const items = await prisma.offer.findMany({
      include: {
        listing: { select: { id: true, title: true, slug: true, price: true } },
        buyer: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: [{ createdAt: "desc" },{id:"desc"}],
      skip:(page-1)*30, take:31,
    });
    res.json({
      hasMore:items.length>30,items: items.slice(0,30).map((item) => ({
        ...item,
        amount: Number(item.amount),
        listing: { ...item.listing, price: Number(item.listing.price) },
      })),
    });
  }),
);

adminRouter.get(
  "/audit",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = 30;
    const q = String(req.query.q || "").trim();
    const where: Prisma.AuditLogWhereInput = q
      ? { OR: [{entityId:{contains:q}},{actor:{firstName:{contains:q,mode:"insensitive"}}},{actor:{lastName:{contains:q,mode:"insensitive"}}},{ action: { contains: q, mode: "insensitive" } }, { entity: { contains: q, mode: "insensitive" } }] }
      : {};
    const [total, items] = await prisma.$transaction([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        select: {id:true,meta:true,action:true,entity:true,entityId:true,createdAt:true,actor: { select: { firstName: true, lastName: true } } },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    res.json({ items:items.map(row=>({...row,meta:Object.fromEntries(Object.entries(row.meta||{}).filter(([key])=>["testFee","monthlyLimit","durationDays","amount","VIP","PREMIUM","BUMP","PASS","reports","remove","bulk","previous","role","reviewOnly","isBlocked","status","days","count","plan","action","trustedSeller","storeName"].includes(key)))})), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
  }),
);

adminRouter.get("/insights",asyncHandler(async(req,res)=>{
  const days=[7,30,90].includes(Number(req.query.days))?Number(req.query.days):30;
  const end=new Date();
  const start=new Date(+end-days*86400000);
  const before=new Date(+start-days*86400000);
  async function period(gte:Date,lt:Date){
    const createdAt={gte,lt};
    const [users,listings,sold,messages,offers,favorites,searches,follows,reports]=await prisma.$transaction([
      prisma.user.count({where:{createdAt,role:"USER",deletedAt:null}}),prisma.listing.count({where:{createdAt}}),
      prisma.listing.count({where:{soldAt:createdAt,status:"SOLD"}}),
      prisma.message.count({where:{createdAt}}),prisma.offer.count({where:{createdAt}}),
      prisma.favorite.count({where:{createdAt}}),prisma.savedSearch.count({where:{createdAt}}),
      prisma.storeFollow.count({where:{createdAt}}),prisma.report.count({where:{createdAt}})
    ]);
    return {users,listings,sold,messages,offers,favorites,searches,follows,reports};
  }
  const [current,previous,top]=await Promise.all([period(start,end),period(before,start),
    prisma.listing.findMany({where:{createdAt:{gte:start,lt:end},status:{not:"DELETED"}},
      orderBy:{viewCount:"desc"},take:5,select:{id:true,title:true,viewCount:true}})]);
  res.json({current,previous,top});
}));
