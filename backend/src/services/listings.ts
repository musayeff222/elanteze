import {validateSpecs} from "./attributes";
import {monthStart} from "./market";
import { screen } from "./screen";
import { ItemCondition, ListingStatus, Prisma } from "@prisma/client";
import { publicListing } from "./visibility";
import { config } from "../config";
import { HttpError } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { foldAz, listingSlug, sanitizeText } from "../lib/text";
import { isManagedUpload } from "../lib/media";
import { notify } from "./notify";
import { getSettings } from "./settings";
import { listingInclude, ListingRecord, serializeListing } from "./serialize";

export type ImageInput = { url: string; thumbnailUrl: string; isCover?: boolean };
export type VideoInput = { url: string };

const SORTS: Record<string, Prisma.ListingOrderByWithRelationInput> = {
  newest: { createdAt: "desc" },
  "en-yeni": { createdAt: "desc" },
  cheapest: { price: "asc" },
  "en-ucuz": { price: "asc" },
  expensive: { price: "desc" },
  "en-bahali": { price: "desc" },
  views: { viewCount: "desc" },
  "en-cox-baxilan": { viewCount: "desc" },
};

export function parseSort(sort?: string): Prisma.ListingOrderByWithRelationInput {
  if (!sort) return { createdAt: "desc" };
  return SORTS[sort] || { createdAt: "desc" };
}

export function dateFromFilter(date?: string): Date | undefined {
  if (!date || date === "hamisi") return undefined;
  const now = new Date();
  if (date === "bu-gun" || date === "today") {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  if (date === "hefte" || date === "week") {
    const d = new Date(now);
    d.setDate(d.getDate() - 7);
    return d;
  }
  if (date === "ay" || date === "month") {
    const d = new Date(now);
    d.setMonth(d.getMonth() - 1);
    return d;
  }
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed;
}

function assertUploads(images: ImageInput[], videos: VideoInput[]) {
  if (images.length < 1) throw new HttpError(400, "Ən azı bir şəkil əlavə edin");
  if (images.length > 10) throw new HttpError(400, "Ən çox 10 şəkil yükləmək olar");
  if (videos.length > 1) throw new HttpError(400, "Ən çox 1 video yükləmək olar");
  for (const image of images) {
    if (!isManagedUpload(image.url, "image") || !isManagedUpload(image.thumbnailUrl, "image")) {
      throw new HttpError(400, "Şəkil ünvanı etibarsızdır");
    }
  }
  for (const video of videos) {
    if (!isManagedUpload(video.url, "video")) throw new HttpError(400, "Video ünvanı etibarsızdır");
  }
}

async function resolveTaxonomy(input: {
  categoryId: string;
  subcategoryId?: string | null;
  cityId: string;
  districtId?: string | null;
}) {
  const category = await prisma.category.findFirst({
    where: { id: input.categoryId, parentId: null, isActive: true },
  });
  if (!category) throw new HttpError(400, "Kateqoriya tapılmadı");

  let subcategory = null;
  if (input.subcategoryId) {
    subcategory = await prisma.category.findFirst({
      where: { id: input.subcategoryId, parentId: category.id, isActive: true },
    });
    if (!subcategory) throw new HttpError(400, "Alt kateqoriya bu kateqoriyaya aid deyil");
  }

  const city = await prisma.city.findUnique({ where: { id: input.cityId }, include: { districts: true } });
  if (city?.slug !== "berde") throw new HttpError(400, "Yalnız Bərdə şəhəri və kəndləri üçün elan yerləşdirmək olar");
  let district = null;
  if (city.districts.length > 0 && !input.districtId) {
    throw new HttpError(400, "Bərdə şəhərini və ya kəndi seçin");
  }
  if (input.districtId) {
    district = city.districts.find((item) => item.id === input.districtId) || null;
    if (!district) throw new HttpError(400, "Seçilmiş ərazi Bərdəyə aid deyil");
  }
  return { category, subcategory, city, district };
}

function buildSearchText(parts: Array<string | null | undefined>): string {
  return foldAz(parts.filter(Boolean).join(" "));
}

export async function createListing(
  userId: string,
  input: {
    acceptedFee?:number;
    title: string;
    description: string;
    price: number;
    condition: ItemCondition;
    specs?: Record<string,string>;
    brand?: string | null;
    phone: string;
    categoryId: string;
    subcategoryId?: string | null;
    cityId: string;
    districtId?: string | null;
    images: ImageInput[];
    videos?: VideoInput[];
  },
) {
  const images = input.images || [];
  const videos = input.videos || [];
  assertUploads(images, videos);
  const taxonomy = await resolveTaxonomy(input);
  const specs=await validateSpecs(taxonomy.category.slug,taxonomy.subcategory?.slug,input.brand,input.specs||{});
  const settings = await getSettings();

  const coverIndex = Math.max(
    0,
    images.findIndex((image) => image.isCover),
  );
  const expiresAt = new Date(Date.now() + (taxonomy.category.durationDays??config.listingTtlDays) * 24 * 60 * 60 * 1000);
  const user = await prisma.user.findUnique({ where: { id: userId } });

  const riskReason=await screen(userId,input.title,input.description,input.price,input.phone,undefined,images.map(i=>i.url));
  const status: ListingStatus = !riskReason && settings.autoApproveListings === "true" && (user?.emailVerified || user?.phoneVerified) ? "ACTIVE" : "PENDING";
  return prisma.$transaction(async tx=>{
  const [account]=await tx.$queryRaw<{storeName:string|null;storeLimit:number|null;monthlyLimit:number|null}[]>`SELECT "storeName","storeLimit","monthlyLimit" FROM "User" WHERE id=${userId} FOR UPDATE`;
  const extra=process.env.STAGING_MODE==="true"&&account?.storeName&&account.storeLimit!==null&&
    await tx.panelEntry.count({where:{userId,kind:"PASS",state:"APPROVED",createdAt:{gt:new Date(Date.now()-30*86400000)}}})?25:0;
  if(account?.storeName && account.storeLimit!==null && await tx.listing.count({where:{userId,createdAt:{gte:monthStart()}}})>=account.storeLimit+extra)
    throw new HttpError(409,"Aylıq mağaza elan limiti dolub");
  if(account.monthlyLimit!==null && await tx.listing.count({where:{userId,createdAt:{gte:monthStart()}}})>=account.monthlyLimit)
    throw new HttpError(409,"Aylıq elan limiti dolub");
  if(taxonomy.category.monthlyLimit!==null && await tx.listing.count({where:{userId,categoryId:taxonomy.category.id,createdAt:{gte:monthStart()}}})>=taxonomy.category.monthlyLimit)
    throw new HttpError(409,"Kateqoriya üzrə aylıq limit dolub");
  const fee=process.env.STAGING_MODE==="true"?(await tx.category.findUniqueOrThrow({where:{id:taxonomy.category.id},select:{testFee:true}})).testFee:0;
  if(fee!==(input.acceptedFee??0))throw new HttpError(409,"Elan haqqı dəyişib. Səhifəni yeniləyib yenidən təsdiqləyin.");
  if(fee){
    const debit=await tx.user.updateMany({where:{id:userId,role:"USER",testCredit:{gte:fee}},data:{testCredit:{decrement:fee}}});
    if(!debit.count)throw new HttpError(409,"Sınaq balansı kifayət etmir");
  }
  const created = await tx.listing.create({
    data: {
      specs,title: sanitizeText(input.title),
      slug: `tmp-${cryptoRandom()}`,
      description: sanitizeText(input.description),
      price: input.price,
      condition: input.condition,
      brand: input.brand ? sanitizeText(input.brand) : null,
      phone: input.phone,
      categoryId: taxonomy.category.id,
      subcategoryId: taxonomy.subcategory?.id,
      cityId: taxonomy.city.id,
      districtId: taxonomy.district?.id,
      userId,
      status, riskReason,
      expiresAt,
      images: {
        create: images.map((image, index) => ({
          url: image.url,
          thumbnailUrl: image.thumbnailUrl,
          sortOrder: index,
          isCover: index === coverIndex,
        })),
      },
      videos: { create: videos.map((video) => ({ url: video.url })) },
    },
  });

  if(fee)await tx.panelEntry.create({data:{userId,kind:"SERVICE",state:"APPROVED",amount:-fee,description:"Elan haqqı · "+created.id}});
  const slug = listingSlug(created.title, taxonomy.city.name, created.publicNumber);
  const searchText = buildSearchText([
    created.title,
    input.description,
    input.brand,...Object.values(specs),
    taxonomy.category.name,
    taxonomy.subcategory?.name,
    taxonomy.city.name,
    taxonomy.district?.name,
    user?.firstName,
    user?.lastName,
  ]);

  const listing = await tx.listing.update({
    where: { id: created.id },
    data: { slug, searchText },
    include: favoriteInclude(userId),
  });
  return serializeListing(listing as ListingRecord, { showPhone: true, ownerView: true });
  });
}

function cryptoRandom() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function favoriteInclude(userId?: string) {
  return {
    ...listingInclude,
    favorites: userId ? { where: { userId }, select: { userId: true } } : { where: { userId: "__none__" }, select: { userId: true } },
  };
}

export async function queryListings(params: {
  q?: string;
  category?: string;
  subcategory?: string;
  city?: string;
  district?: string;
  condition?: ItemCondition;
  specs?:Record<string,string>;
  brand?: string;
  minPrice?: number;
  maxPrice?: number;
  date?: string;
  sort?: string;
  page?: number;
  limit?: number;
  featured?: boolean;
  tier?:"premium"|"recommended";
  userId?: string;
  status?: ListingStatus;
  sellerId?: string;
}) {
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(50, Math.max(1, params.limit || 20));
  const folded = params.q ? foldAz(params.q) : "";
  const where: Prisma.ListingWhereInput = {
    ...publicListing(params.status === "SOLD" ? "SOLD" : "ACTIVE"),
  };
  if (params.sellerId) where.userId = params.sellerId;
  if (params.featured) where.AND = [{OR:[{isFeatured:true},{promotion:{in:["VIP","PREMIUM"]},promotionUntil:{gt:new Date()}}]}];
  const paidPremium:Prisma.ListingWhereInput={promotion:"PREMIUM",promotionUntil:{gt:new Date()}};
  if(params.tier==="premium")where.AND=[paidPremium];
  if(params.tier==="recommended")where.AND=[{OR:[{promotion:"VIP",promotionUntil:{gt:new Date()}},
    {isFeatured:true,OR:[{promotion:null},{promotion:{not:"PREMIUM"}},{promotionUntil:null},{promotionUntil:{lte:new Date()}}]}]}];
  if (params.specs) where.AND=[...(Array.isArray(where.AND)?where.AND:[]),...Object.entries(params.specs).map(([key,value])=>({specs:{path:[key],equals:value}}))];
  if (params.condition) where.condition = params.condition;
  if (params.brand) where.brand = { contains: params.brand, mode: "insensitive" };
  if (params.minPrice !== undefined || params.maxPrice !== undefined) {
    where.price = {};
    if (params.minPrice !== undefined) where.price.gte = params.minPrice;
    if (params.maxPrice !== undefined) where.price.lte = params.maxPrice;
  }
  const from = dateFromFilter(params.date);
  if (from) where.createdAt = { gte: from };
  if (params.category) {
    where.category = { OR: [{ id: params.category }, { slug: params.category }] };
  }
  if (params.subcategory) {
    where.subcategory = { OR: [{ id: params.subcategory }, { slug: params.subcategory }] };
  }
  if (params.city) where.city = { slug: "berde", OR: [{ id: params.city }, { slug: params.city }] };
  if (params.district) where.district = { OR: [{ id: params.district }, { slug: params.district }] };
  if (params.q) {
    where.OR = [
      { searchText: { contains: folded } },
      { title: { contains: params.q, mode: "insensitive" } },
      { description: { contains: params.q, mode: "insensitive" } },
      { brand: { contains: params.q, mode: "insensitive" } },
      { category: { name: { contains: params.q, mode: "insensitive" } } },
      { user: { firstName: { contains: params.q, mode: "insensitive" } } },
      { user: { lastName: { contains: params.q, mode: "insensitive" } } },
    ];
  }

  const [total, rows] = await prisma.$transaction([
    prisma.listing.count({ where }),
    prisma.listing.findMany({
      where,
      include: favoriteInclude(params.userId),
      orderBy: params.featured
        ? [{promotionUntil:{sort:"desc",nulls:"last"}},{createdAt:"desc"},{id:"desc"}]
        : (!params.sort || ["newest","en-yeni"].includes(params.sort))
          ? [{bumpedAt:"desc"},{createdAt:"desc"},{id:"desc"}]
          : [parseSort(params.sort),{id:"desc"}],
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return {
    items: rows.map((row) => serializeListing(row as ListingRecord)),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    limit,
  };
}

export async function getListingBySlugOrId(idOrSlug: string, viewerId?: string, countView = false) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
  const listing = await prisma.listing.findFirst({
    where: isUuid ? { OR: [{ id: idOrSlug }, { slug: idOrSlug }] } : { slug: idOrSlug },
    include: favoriteInclude(viewerId),
  });
  if (!listing || listing.status === "DELETED") throw new HttpError(404, "Elan tapılmadı");
  const isOwner = viewerId === listing.userId;
  const viewer = viewerId
    ? await prisma.user.findUnique({ where: { id: viewerId }, select: { role: true } })
    : null;
  const isStaff = viewer && ["MODERATOR", "ADMIN", "SUPER_ADMIN"].includes(viewer.role);
  if (!isOwner && !isStaff && (listing.city.slug !== "berde" || listing.status !== "ACTIVE" || listing.expiresAt <= new Date() || listing.user.isBlocked || listing.user.deletedAt)) {
    throw new HttpError(404, "Elan tapılmadı");
  }
  if (countView && listing.status === "ACTIVE" && !isOwner) {
    await prisma.listing.update({ where: { id: listing.id }, data: { viewCount: { increment: 1 } } });
    listing.viewCount += 1;
  }
  return serializeListing(listing as ListingRecord, { showPhone: isOwner || Boolean(isStaff), ownerView: isOwner || Boolean(isStaff) });
}

export async function updateListing(
  listingId: string,
  actorId: string,
  isStaff: boolean,
  input: Partial<{
    title: string;
    description: string;
    price: number;
    condition: ItemCondition;
    specs: Record<string,string>;
    brand: string | null;
    phone: string;
    categoryId: string;
    subcategoryId: string | null;
    cityId: string;
    districtId: string | null;
    images: ImageInput[];
    videos: VideoInput[];
  }>,
) {
  const existing = await prisma.listing.findUnique({ where: { id: listingId }, include: { user: true, city: true } });
  if (!existing || existing.status === "DELETED") throw new HttpError(404, "Elan tapılmadı");
  if (!isStaff && existing.userId !== actorId) throw new HttpError(403, "Bu elanı dəyişmək icazəniz yoxdur");

  const nextCategory = input.categoryId || existing.categoryId;
  if (!isStaff && nextCategory!==existing.categoryId && process.env.STAGING_MODE==="true" &&
      await prisma.category.count({where:{id:nextCategory,testFee:{gt:0}}}))
    throw new HttpError(409,"Ödənişli kateqoriya üçün ayrıca yeni elan yaradın.");
  const nextSub = input.subcategoryId === undefined ? existing.subcategoryId : input.subcategoryId;
  const nextCity = input.cityId || existing.cityId;
  const nextDistrict = input.districtId === undefined ? existing.districtId : input.districtId;
  const taxonomy = await resolveTaxonomy({
    categoryId: nextCategory,
    subcategoryId: nextSub,
    cityId: nextCity,
    districtId: nextDistrict,
  });

  if (input.images) assertUploads(input.images, input.videos || []);

  const resubmit = !isStaff && ["ACTIVE", "REJECTED", "EXPIRED"].includes(existing.status);

  const specs=input.specs??existing.specs as Record<string,string>;
  if (input.specs||input.brand!==undefined||nextCategory!==existing.categoryId||nextSub!==existing.subcategoryId)
    await validateSpecs(taxonomy.category.slug,taxonomy.subcategory?.slug,input.brand===undefined?existing.brand:input.brand,specs);
  const data: Prisma.ListingUpdateInput = {
    specs,
    category: { connect: { id: taxonomy.category.id } },
    subcategory: taxonomy.subcategory ? { connect: { id: taxonomy.subcategory.id } } : { disconnect: true },
    city: { connect: { id: taxonomy.city.id } },
    district: taxonomy.district ? { connect: { id: taxonomy.district.id } } : { disconnect: true },
  };
  if (input.title) data.title = sanitizeText(input.title);
  if (input.description) data.description = sanitizeText(input.description);
  if (input.price !== undefined) data.price = input.price;
  if (input.condition) data.condition = input.condition;
  if (input.brand !== undefined) data.brand = input.brand ? sanitizeText(input.brand) : null;
  if (input.phone) data.phone = input.phone;
  if (resubmit) {
    data.status = "PENDING";
    data.requestedPromotion=null;
    data.rejectionReason = null;
    if (existing.status !== "ACTIVE") data.expiresAt = new Date(Date.now() + (taxonomy.category.durationDays??config.listingTtlDays) * 24 * 60 * 60 * 1000);
    data.expiryNotified = false;
  }

  const title = input.title ? sanitizeText(input.title) : existing.title;
  const description = input.description ? sanitizeText(input.description) : existing.description;
  data.riskReason=await screen(existing.userId,title,description,input.price??Number(existing.price),input.phone??existing.phone,listingId,(input.images??await prisma.listingImage.findMany({where:{listingId}})).map(i=>i.url));
  data.searchText = buildSearchText([
    title,
    description,
    input.brand === undefined ? existing.brand : input.brand,...Object.values(specs),
    taxonomy.category.name,
    taxonomy.subcategory?.name,
    taxonomy.city.name,
    taxonomy.district?.name,
    existing.user.firstName,
    existing.user.lastName,
  ]);

  await prisma.$transaction(async (tx) => {
    if (input.images) {
      await tx.listingImage.deleteMany({ where: { listingId } });
      const coverIndex = Math.max(0, input.images.findIndex((image) => image.isCover));
      await tx.listingImage.createMany({
        data: input.images.map((image, index) => ({
          listingId,
          url: image.url,
          thumbnailUrl: image.thumbnailUrl,
          sortOrder: index,
          isCover: index === coverIndex,
        })),
      });
    }
    if (input.videos) {
      await tx.listingVideo.deleteMany({ where: { listingId } });
      if (input.videos.length) {
        await tx.listingVideo.createMany({
          data: input.videos.map((video) => ({ listingId, url: video.url })),
        });
      }
    }
    if(existing.categoryId!==nextCategory && taxonomy.category.monthlyLimit!==null){
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${existing.userId} FOR UPDATE`;
      if(await tx.listing.count({where:{userId:existing.userId,categoryId:nextCategory,createdAt:{gte:monthStart()}}})>=taxonomy.category.monthlyLimit)
        throw new HttpError(409,"Kateqoriya üzrə aylıq limit dolub");
    }
    await tx.listing.update({ where: { id: listingId }, data });
    await tx.auditLog.create({data:{actorId,entity:"Listing",entityId:listingId,action:"LISTING_EDIT",meta:{fields:Object.keys(input)}}});
  });

  const listing = await prisma.listing.findUniqueOrThrow({
    where: { id: listingId },
    include: favoriteInclude(actorId),
  });
  return serializeListing(listing as ListingRecord, { showPhone: true, ownerView: true });
}

export async function similarListings(listingId: string, viewerId?: string) {
  const listing = await prisma.listing.findUnique({ where: { id: listingId } });
  if (!listing) return [];
  const rows = await prisma.listing.findMany({
    where: {
      id: { not: listingId },
      ...publicListing(),
      OR: [
        { subcategoryId: listing.subcategoryId || undefined },
        { categoryId: listing.categoryId },
      ],
    },
    include: favoriteInclude(viewerId),
    orderBy: { createdAt: "desc" },
    take: 8,
  });
  return rows.map((row) => serializeListing(row as ListingRecord));
}

export async function runExpiryJob() {
  const now = new Date();
  if(process.env.STAGING_MODE==="true"){
    const passes=await prisma.panelEntry.findMany({where:{kind:"PASS",state:"APPROVED",createdAt:{gt:new Date(+now-30*86400000),lte:new Date(+now-27*86400000)},user:{storeName:{not:null},deletedAt:null,isBlocked:false}},select:{id:true,userId:true,createdAt:true}});
    for(const pass of passes)await prisma.$transaction(async tx=>{
      const mark=await tx.auditLog.createMany({skipDuplicates:true,data:[{entity:"PanelEntry",entityId:pass.id,action:"PASS_EXPIRING"}]});
      if(mark.count)await tx.notification.create({data:{userId:pass.userId,type:"ANNOUNCEMENT",title:"Mağaza paketinin vaxtı bitir",body:"Əlavə 25 elan limiti "+new Date(+pass.createdAt+30*86400000).toLocaleString("az-AZ",{timeZone:"Asia/Baku"})+" tarixində bitir. Avtomatik yenilənmir.",link:"/hesab"}});
    });
  }
  const soon = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const expiring = await prisma.listing.findMany({
    take: 25,
    where: { status: "ACTIVE", expiryNotified: false, expiresAt: { lte: soon, gt: now } },
    select: { id: true, userId: true, title: true, slug: true },
  });
  for (const listing of expiring) {
    const claimed = await prisma.listing.updateMany({where:{id:listing.id,status:"ACTIVE",expiryNotified:false},data:{expiryNotified:true}});
    if (!claimed.count) continue;
    await notify({
      userId: listing.userId,
      type: "LISTING_EXPIRING",
      title: "Elanın müddəti bitir",
      body: `${listing.title} elanının müddəti 24 saat ərzində bitir.`,
      link: `/hesab`,
    });

  }
  const due={status:"ACTIVE" as const,expiresAt:{lte:now}};
  const queued=await prisma.listing.findMany({where:{...due,renewOnce:true},take:100,
    select:{id:true,userId:true,title:true,category:{select:{durationDays:true}}}});
  for(const ad of queued)await prisma.$transaction(async tx=>{
    const valid={...due,id:ad.id,renewOnce:true};
    const renewal=await tx.listing.updateMany({where:{...valid,user:{isBlocked:false,deletedAt:null,role:"USER"},
      category:{isActive:true,testFee:0},OR:[{subcategoryId:null},{subcategory:{isActive:true}}]},
      data:{renewOnce:false,expiryNotified:false,expiresAt:new Date(+now+(ad.category.durationDays??config.listingTtlDays)*86400000)}});
    if(!renewal.count){
      await tx.listing.updateMany({where:valid,data:{status:"EXPIRED",renewOnce:false}});
      return;
    }
    await tx.notification.create({data:{userId:ad.userId,type:"ANNOUNCEMENT",title:"Elan yeniləndi",body:ad.title+" elanının müddəti bir dəfə pulsuz uzadıldı.",link:"/hesab"}});
  });
  await prisma.listing.updateMany({where:{...due,renewOnce:false},data:{status:"EXPIRED"}});
  await prisma.visitPulse.deleteMany({where:{seen:{lt:new Date(+now-300000)}}});
}
