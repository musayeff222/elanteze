import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { hashPassword } from "../src/lib/password";
import { prisma } from "../src/lib/prisma";

const app = createApp();
const stamp = Date.now();
const password = "Test1234a";
const userEmail = `user${stamp}@alver.test`;
const adminEmail = `admin${stamp}@alver.test`;

let categoryId = "";
let cityId = "";
let districtId = "";
let listingId = "";
let buyerAgent: request.SuperAgentTest;
let adminAgent: request.SuperAgentTest;

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

it("restricts the public catalogue to Bərdə city and its 110 villages", async () => {
  const {body} = await request(app).get("/api/cities").expect(200);
  expect(body.items.map((c:any)=>c.slug)).toEqual(["berde"]);
  expect(body.items[0].districts).toHaveLength(111);
  expect(body.items[0].districts[0].name).toBe("Bərdə şəhəri");
  expect((await request(app).get("/api/listings?city=baki")).body.total).toBe(0);
});

beforeAll(async () => {
  const city = await prisma.city.findUniqueOrThrow({
    where: { slug: "berde" },
    include: { districts: true },
  });
  cityId = city.id;
  districtId = city.districts[0].id;
  const category = await prisma.category.create({
    data: { name: `Test kat ${stamp}`, slug: `test-kat-${stamp}`, children: { create: { name: "Alt", slug: `test-alt-${stamp}` } } },
  });
  categoryId = category.id;

  buyerAgent = request.agent(app);
  const registered = await buyerAgent.post("/api/auth/register").send({
    firstName: "Test",
    lastName: "İstifadəçi",
    phone: `050${String(stamp).slice(-7)}`,
    email: userEmail,
    password,
  });
  expect(registered.status).toBe(201);
  await prisma.user.update({ where: { email: userEmail }, data: { emailVerified: true } });
  const buyerLogin = await buyerAgent.post("/api/auth/login").send({ email: userEmail, password });
  expect(buyerLogin.status).toBe(200);

  await prisma.user.create({
    data: {
      firstName: "Test",
      lastName: "Admin",
      email: adminEmail,
      phone: `+99455${String(stamp).slice(-7)}`,
      passwordHash: await hashPassword(password),
      role: "ADMIN",
      emailVerified: true,
      phoneVerified: true,
    },
  });
  adminAgent = request.agent(app);
  const login = await adminAgent.post("/api/auth/login").send({ email: adminEmail, password });
  expect(login.status).toBe(200);
});

afterAll(async () => {
  const users = await prisma.user.findMany({ where: { email: { endsWith: "@alver.test" } } });
  const ids = users.map((user) => user.id);
  await prisma.message.deleteMany({ where: { senderId: { in: ids } } });
  await prisma.conversation.deleteMany({ where: { OR: [{ buyerId: { in: ids } }, { sellerId: { in: ids } }] } });
  await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
  await prisma.favorite.deleteMany({ where: { userId: { in: ids } } });
  await prisma.review.deleteMany({ where: { OR: [{ reviewerId: { in: ids } }, { revieweeId: { in: ids } }] } });
  await prisma.report.deleteMany({ where: { reporterId: { in: ids } } });
  await prisma.offer.deleteMany({ where: { buyerId: { in: ids } } });
  await prisma.auditLog.deleteMany({ where: { actorId: { in: ids } } });
  await prisma.refreshToken.deleteMany({ where: { userId: { in: ids } } });
  if (listingId) await prisma.listing.deleteMany({ where: { id: listingId } });
  await prisma.listing.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.category.deleteMany({ where: { parentId: categoryId } });
  await prisma.category.deleteMany({ where: { id: categoryId } });

  await prisma.$disconnect();
});

describe("ALVER API", () => {
  it("health endpoint and API 404 work", async () => {
    expect((await request(app).get("/health")).status).toBe(200);
    expect((await request(app).get("/api/nonexistent")).status).toBe(404);
  });
  it("qeydiyyat və sessiya işləyir", async () => {
    const me = await buyerAgent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(userEmail);
  });

  it("elan, favori, mesaj, şikayət və rəy işləyir", async () => {
    const upload = await buyerAgent.post("/api/uploads/image").attach("file", png, "sekil.png");
    expect(upload.status).toBe(201);
    const image = await request(app).get(upload.body.url);
    expect(image.status).toBe(200);
    expect(image.headers["content-type"]).toContain("image/webp");
    const thumbnail = await request(app).get(upload.body.thumbnailUrl);
    expect(thumbnail.status).toBe(200);
    const created = await buyerAgent.post("/api/listings").send({
      title: "Test telefon elanı",
      description: "Bu test elanının açıqlaması kifayət qədər uzundur.",
      price: 100,
      condition: "GOOD",
      brand: "TestBrand",
      phone: "+994501112233",
      categoryId,
      cityId,
      districtId,
      images: [{ url: upload.body.url, thumbnailUrl: upload.body.thumbnailUrl, isCover: true }],
    });
    expect(created.status).toBe(201);
    listingId = created.body.listing.id;
    expect(created.body.listing.slug).toContain("test-telefon");

    await prisma.listing.update({ where: { id: listingId }, data: { status: "ACTIVE" } });
    const outside = await prisma.city.create({data:{name:"Digər "+stamp,slug:"outside-"+stamp}});
    try {
      await buyerAgent.patch("/api/listings/"+listingId).send({cityId:outside.id,districtId:null}).expect(400);
      await prisma.listing.update({where:{id:listingId},data:{cityId:outside.id,districtId:null}});
      await request(app).get("/api/listings/"+listingId).expect(404);
      for (const city of ["",outside.slug,outside.id]) {
        const result=await request(app).get("/api/listings").query(city?{city}:{}).expect(200);
        expect(result.body.items.some((item:any)=>item.id===listingId)).toBe(false);
      }
    } finally {
      await prisma.listing.update({where:{id:listingId},data:{cityId,districtId}});
      await prisma.city.delete({where:{id:outside.id}});
    }
    const second = request.agent(app);
    const otherEmail = `other${stamp}@alver.test`;
    await second.post("/api/auth/register").send({
      firstName: "Digər",
      lastName: "Alıcı",
      phone: `070${String(stamp).slice(-7)}`,
      email: otherEmail,
      password,
    });
    await prisma.user.update({ where: { email: otherEmail }, data: { emailVerified: true } });
    await second.post("/api/auth/login").send({ email: otherEmail, password });

    const fav = await second.post(`/api/favorites/${listingId}`);
    expect(fav.status).toBe(201);
    const favList = await second.get("/api/favorites");
    expect(favList.body.items.length).toBeGreaterThan(0);

    const search = await second.get("/api/listings").query({ q: "TestBrand" });
    expect(search.status).toBe(200);
    expect(search.body.items.some((item: { id: string }) => item.id === listingId)).toBe(true);

    const message = await second.post("/api/messages").send({ listingId, body: "Salam, elan aktualdır?" });
    expect(message.status).toBe(201);
    const messages = await second.get("/api/messages").query({ conversationId: message.body.conversationId });
    expect(messages.body.items.length).toBe(1);

    const report = await second.post("/api/reports").send({ listingId, reason: "SPAM", details: "Test şikayəti" });
    expect(report.status).toBe(201);

    const review = await second.post("/api/reviews").send({
      listingId,
      revieweeId: created.body.listing.user.id,
      rating: 5,

    });
    expect(review.status).toBe(201);
    const revieweeId = created.body.listing.user.id;
    expect(review.body.review).not.toHaveProperty("comment");
    expect((await second.post("/api/reviews").send({listingId,revieweeId,rating:4,comment:"text"})).status).toBeGreaterThanOrEqual(400);
    expect((await second.post("/api/reviews").send({listingId,revieweeId,rating:4})).status).toBe(201);
    expect((await second.get("/api/reviews/user/"+revieweeId)).body).toEqual({rating:4,count:1});
    expect((await buyerAgent.post("/api/reviews").send({listingId,revieweeId,rating:5})).status).toBe(400);
    expect((await adminAgent.post("/api/reviews").send({listingId,revieweeId,rating:5})).status).toBe(403);

    const forbidden = await second.get("/api/admin/stats");
    expect(forbidden.status).toBe(403);

    const stats = await adminAgent.get("/api/admin/stats");
    expect(stats.status).toBe(200);
    expect(stats.body.usersTotal).toBeGreaterThan(0);
  });

  it("yalnız adminin mağaza etdiyi profilləri izləmək olur", async () => {
    const {id}=await prisma.user.findUniqueOrThrow({where:{email:userEmail}});
    const adminPath="/api/admin/users/"+id;
    const path="/api/stores/"+id;
    const follow=path+"/follow";
    expect((await buyerAgent.patch(adminPath).send({storeName:"Test"})).status).toBe(403);
    await adminAgent.patch(adminPath).send({trustedSeller:true});
    expect((await adminAgent.put(follow)).status).toBe(404);
    expect((await adminAgent.patch(adminPath).send({storeName:"Shop"})).status).toBe(200);
    expect((await request(app).put(follow)).status).toBe(401);
    expect((await buyerAgent.put(follow)).status).toBe(400);
    for(let i=0;i<2;i++) expect((await adminAgent.put(follow)).status).toBe(200);
    expect((await adminAgent.get(path)).body).toEqual({following:true,count:1});
    expect((await request(app).get(path)).body).toEqual({following:false,count:1});
    expect((await adminAgent.get("/api/stores")).body.items[0].id).toBe(id);
    expect((await adminAgent.delete(follow)).status).toBe(200);
    expect((await adminAgent.get(path)).body.count).toBe(0);
    await adminAgent.put(follow);
    await adminAgent.patch(adminPath).send({isBlocked:true});
    expect((await adminAgent.put(follow)).status).toBe(404);
    expect((await adminAgent.get("/api/stores")).body.items).toEqual([]);
    await adminAgent.patch(adminPath).send({isBlocked:false,storeName:null});
    expect((await buyerAgent.get("/api/auth/me")).status).toBe(401);
    expect((await buyerAgent.post("/api/auth/login").send({email:userEmail,password})).status).toBe(200);
    expect((await adminAgent.put(follow)).status).toBe(404);
    expect(await prisma.storeFollow.count({where:{storeId:id}})).toBe(0);
  });

  it("207 mesajda ən yeni 200 və əvvəlki 7 mesaj itmir", async () => {
    const c = await prisma.conversation.findFirstOrThrow({where:{listingId}});
    await prisma.message.createMany({data:Array.from({length:206},(_,i)=>({
      conversationId:c.id, senderId:c.buyerId, body:"row"+i,createdAt:new Date(Date.now()+1000+i)
    }))});
    const path="/api/conversations/"+c.id+"/messages";
    const latest=(await buyerAgent.get(path)).body;
    expect(latest.messages).toHaveLength(200);
    expect(latest.messages.at(-1).body).toBe("row205");
    const earlier=(await buyerAgent.get(path).query({before:latest.messages[0].id})).body;
    expect(earlier.messages).toHaveLength(7);
    expect(earlier.hasMore).toBe(false);
    expect(new Set([...earlier.messages,...latest.messages].map(m=>m.id)).size).toBe(207);
    const admin=(await adminAgent.get("/api/admin/conversations/"+c.id)).body;
    expect(admin.conversation.messages.at(-1).body).toBe("row205");
  });

  it("satıcı statistikası, tanıtım, mağaza və son baxışlar",async()=>{
    const mine=await buyerAgent.get("/api/listings/mine");
    expect(mine.body.items[0]._count.favorites).toBe(1);
    const id=mine.body.items[0].userId;
    expect((await adminAgent.patch("/api/admin/users/"+id).send({storeName:"Test mağazası",trustedSeller:true})).status).toBe(200);
    const profile=await request(app).get("/api/users/"+id);
    expect(profile.body.user.storeName).toBe("Test mağazası");
    expect(profile.body.user.trustedSeller).toBe(true);
    const route="/api/admin/listings/"+listingId+"/promotion";
    expect((await adminAgent.post(route).send({plan:"PREMIUM",days:7})).status).toBe(200);
    const recent=await request(app).get("/api/listings/recent").query({ids:listingId});
    expect(recent.body.items[0].promotion).toBe("PREMIUM");
    expect((await adminAgent.post(route).send({plan:"CLEAR"})).status).toBe(200);
    expect((await request(app).get("/api/home")).status).toBe(200);
  });

  it("şəhər və qiymət süzgəcləri",async()=>{
    const search=async(city:string,maxPrice:number)=>(await request(app).get("/api/listings").query({city,maxPrice})).body.total;
    expect(await search(cityId,100)).toBe(1);
    expect(await search(cityId,99)).toBe(0);
    expect(await search("other",100)).toBe(0);
  });

  it("test hesabı yalnız moderasiyaya göndərir",async()=>{
    const old=process.env.STAGING_MODE;
    process.env.STAGING_MODE="true";
    const id=(await prisma.user.findUniqueOrThrow({where:{email:userEmail}})).id;
    await prisma.user.update({where:{id},data:{emailVerified:false}});
    try{
      const path="/api/listings/"+listingId+"/promotion";
      expect((await buyerAgent.post(path).send({plan:"VIP"})).status).toBe(200);
      expect((await buyerAgent.post(path).send({plan:"BUMP"})).status).toBe(409);
      const image=await prisma.listingImage.findFirstOrThrow({where:{listingId}});
      const pending=await buyerAgent.post("/api/listings").send({
        title:"Admin təsdiqi testi",description:"Bu test elanının açıqlaması kifayət qədər uzundur.",
        price:70,condition:"GOOD",phone:"+994501112233",categoryId,cityId,districtId,
        images:[{url:image.url,thumbnailUrl:image.thumbnailUrl,isCover:true}]});
      expect(pending.status).toBe(201);
      expect(pending.body.listing.status).toBe("PENDING");
      expect((await request(app).get("/api/listings/"+pending.body.listing.slug)).status).toBe(404);
      process.env.STAGING_MODE="false";
      expect((await buyerAgent.post("/api/listings").send({})).status).toBe(403);
    }finally{
      await prisma.user.update({where:{id},data:{emailVerified:true}});
      if(old===undefined) delete process.env.STAGING_MODE; else process.env.STAGING_MODE=old;
    }
  });
  it("bloklanmış satıcının və vaxtı bitmiş elanlar görünmür",async()=>{
    const listing=await prisma.listing.findUniqueOrThrow({where:{id:listingId}});
    const visible=async()=> (await request(app).get("/api/listings").query({sellerId:listing.userId})).body.total;
    expect(await visible()).toBe(1);
    await prisma.user.update({where:{id:listing.userId},data:{isBlocked:true}});
    expect(await visible()).toBe(0);
    expect((await request(app).get("/api/listings/"+listing.slug)).status).toBe(404);
    await prisma.user.update({where:{id:listing.userId},data:{isBlocked:false}});
    await prisma.listing.update({where:{id:listingId},data:{expiresAt:new Date(0)}});
    expect(await visible()).toBe(0);
    await prisma.listing.update({where:{id:listingId},data:{expiresAt:listing.expiresAt}});
    const changed=await buyerAgent.patch("/api/listings/"+listingId).send({title:"Yeni telefon başlığı"});
    expect(changed.body.listing.status).toBe("PENDING");
    expect(await visible()).toBe(0);
  });

  it("şifrə bərpası tokeni qaytarır", async () => {
    const forgot = await request(app).post("/api/auth/forgot-password").send({ email: userEmail });
    expect(forgot.status).toBe(200);
    expect(forgot.body.devResetLink).toContain("token=");
  });
});

it("saxlanmış axtarışlar yalnız ilk təsdiqdə uyğun istifadəçiyə bir dəfə bildirilir",async()=>{
  const path="/api/searches";
  const saved={q:"qulaqciq",seher:cityId,min:"20",max:"80",kateqoriya:categoryId};
  expect((await request(app).get(path)).status).toBe(401);
  const row=(await adminAgent.post(path).send(saved)).body;
  expect((await adminAgent.post(path).send(saved)).body.id).toBe(row.id);
  expect((await buyerAgent.patch(path+"/"+row.id).send({enabled:false})).status).toBe(404);
  expect((await adminAgent.patch(path+"/"+row.id).send({enabled:false})).status).toBe(200);
  expect((await adminAgent.get(path)).body.items[0].enabled).toBe(false);
  await adminAgent.patch(path+"/"+row.id).send({enabled:true});
  const image=await prisma.listingImage.findFirstOrThrow({where:{listingId}});
  const input={title:"Qulaqcıq test nümunəsi",description:"Əvvəlcədən beh göndərin, məhsul tam yenidir.",
    price:45,condition:"GOOD",phone:"+994501112233",categoryId,cityId,districtId,
    images:[{url:image.url,thumbnailUrl:image.thumbnailUrl,isCover:true}]};
  const noteCount=()=>prisma.notification.count({where:{userId:row.userId,type:"SEARCH_MATCH"}});
  const first=await buyerAgent.post("/api/listings").send({...input,price:90});
  expect(first.body.listing.status).toBe("PENDING");
  await adminAgent.post("/api/admin/listings/"+first.body.listing.id+"/approve");
  expect(await noteCount()).toBe(0);
  await adminAgent.post(path).send({q:"Qulaqcıq"});
  const second=await buyerAgent.post("/api/listings").send(input);
  const id=second.body.listing.id;
  const risks=(await adminAgent.get("/api/admin/listings?risk=1")).body.items;
  expect(risks.find((l:any)=>l.id===id).riskReason).toContain("Oxşar");
  expect(risks.find((l:any)=>l.id===id).riskReason).toContain("ödəniş");
  expect(await noteCount()).toBe(0);
  for(let i=0;i<2;i++)expect((await adminAgent.post("/api/admin/listings/"+id+"/approve")).status).toBe(200);
  expect(await noteCount()).toBe(1);
  expect((await adminAgent.delete(path+"/"+row.id)).status).toBe(200);
  expect((await adminAgent.get(path)).body.items.length).toBe(1);
});

it("favori üçün yalnız təsdiqlənən endirim bildirilir",async()=>{
  const count=()=>prisma.notification.count({where:{type:"FAVORITE_PRICE_CHANGE"}});
  const path="/api/admin/listings/"+listingId+"/approve";
  await adminAgent.post(path);
  expect((await buyerAgent.patch("/api/listings/"+listingId).send({price:85})).status).toBe(200);
  expect(await count()).toBe(0);
  await adminAgent.post(path);
  expect(await count()).toBe(1);
  await buyerAgent.patch("/api/listings/"+listingId).send({price:95});
  await adminAgent.post(path);
  expect(await count()).toBe(1);
});

it("banner, jurnal və dövr statistikası",async()=>{
  const path="/api/admin/banners";
  const imageUrl=(await prisma.listingImage.findFirstOrThrow({where:{listingId}})).url;
  expect((await buyerAgent.get(path)).status).toBe(403);
  const banner=await adminAgent.post(path).send({title:"Sınaq",imageUrl,link:"/axtaris",categorySlug:"telefon",citySlug:"berde"});
  expect(banner.status).toBe(201);
  const id=banner.body.banner.id;
  const shown=async(city:string,category:string)=>(await request(app).get("/api/banners").query({city,category}).expect(200)).body.items.some((b:any)=>b.id===id);
  expect(await shown("","telefon")).toBe(true);
  expect(await shown("berde","telefon")).toBe(true);
  expect(await shown("baki","")).toBe(false);
  expect((await adminAgent.patch(path+"/"+id).send({link:"http://example.org"})).status).toBeGreaterThanOrEqual(400);
  expect((await adminAgent.patch(path+"/"+id).send({isActive:false,sortOrder:7})).status).toBe(200);
  expect(await shown("baki","telefon")).toBe(false);
  expect((await adminAgent.delete(path+"/"+id)).status).toBe(200);
  expect((await adminAgent.get("/api/admin/audit?q="+id)).body.total).toBe(3);
  expect((await adminAgent.get("/api/admin/insights?days=7")).body.current.listings).toBeGreaterThan(0);
  expect((await buyerAgent.get("/api/admin/insights")).status).toBe(403);
});

const market="/api/market";
it("mağaza vitrini və aylıq limit",async()=>{
 const seller=await prisma.user.findUniqueOrThrow({where:{email:userEmail}});
 const plan=market+"/plan/"+seller.id;
 expect((await buyerAgent.patch(plan).send({})).status).toBe(403);
 expect((await adminAgent.patch(plan).send({storePlan:"Plus",storeLimit:1,storeFeatured:true})).status).toBe(200);
 expect((await buyerAgent.patch(market+"/mine").send({storeAbout:"Test",storeHours:"09-18",storeLogo:null,storeCover:null})).status).toBe(200);
 expect((await request(app).get(market+"/shops")).body.items[0].storeHours).toBe("09-18");
 const image=await prisma.listingImage.findFirstOrThrow({where:{listingId}});
 const created=await buyerAgent.post("/api/listings").send({title:"Yeni telefon modeli",description:"Mağazanın yeni mobil telefon modeli",price:200,phone:"+994501112233",condition:"GOOD",categoryId,cityId,districtId,images:[{url:image.url,thumbnailUrl:image.thumbnailUrl,isCover:true}]});
 expect(created.status).toBe(409);
});
it("qaralama sahibinə məxsusdur",async()=>{
 const draft={title:"Sınaq",description:"",condition:"GOOD",price:"",brand:"",phone:"",categoryId:"",subcategoryId:"",cityId:"",districtId:"",videoUrl:"",images:[]};
 const row=await buyerAgent.put(market+"/drafts/new").send(draft);
 expect(row.status).toBe(200);
 expect((await adminAgent.get(market+"/drafts")).body.items).toHaveLength(0);
 expect((await adminAgent.put(market+"/drafts/"+row.body.id).send(draft)).status).toBe(404);
 expect((await buyerAgent.delete(market+"/drafts/"+row.body.id)).status).toBe(200);
});
it("qarşı təkliflər, növbə və bloklama",async()=>{
 const sent=await adminAgent.post("/api/offers").send({listingId,amount:71});
 expect(sent.status).toBe(201);
 const path="/api/offers/"+sent.body.offer.id;
 expect((await buyerAgent.patch(path).send({status:"COUNTER",revision:0,amount:89})).status).toBe(200);
 expect((await buyerAgent.patch(path).send({status:"ACCEPTED",revision:1})).status).toBe(403);
 expect((await adminAgent.patch(path).send({status:"COUNTER",revision:1,amount:80})).status).toBe(200);
 expect((await buyerAgent.patch(path).send({status:"ACCEPTED",revision:0})).status).toBe(409);
 expect((await buyerAgent.patch(path).send({status:"ACCEPTED",revision:2})).status).toBe(200);
 const block=market+"/blocks/"+sent.body.offer.buyerId;
 const conv=await adminAgent.post("/api/conversations").send({listingId});
 expect((await buyerAgent.put(block)).status).toBe(200);
 expect((await adminAgent.post("/api/messages").send({conversationId:conv.body.conversationId,body:"test"})).status).toBe(403);
 expect((await adminAgent.post("/api/offers").send({listingId,amount:73})).status).toBe(403);
 expect((await buyerAgent.delete(block)).status).toBe(200);
});
it("qiymət tarixçəsi və yenilənmə",async()=>{
 const path=market+"/renew/"+listingId;
 const prices=await request(app).get(market+"/prices/"+listingId);
 expect(prices.body.items.map((p:any)=>p.amount)).toEqual([95,85,100]);
 expect((await buyerAgent.post(path)).status).toBe(409);
 await prisma.listing.update({where:{id:listingId},data:{status:"EXPIRED"}});
 expect((await adminAgent.post(path)).status).toBe(409);
 expect((await buyerAgent.post(path)).status).toBe(200);
 expect((await prisma.listing.findUniqueOrThrow({where:{id:listingId}})).status).toBe("PENDING");
});
it("dəstək, elanlar və texniki rejim",async()=>{
 const ticket=await buyerAgent.post(market+"/tickets").send({subject:"Test",body:"Yardım lazımdır"});
 expect((await buyerAgent.get(market+"/queue")).status).toBe(403);
 expect((await adminAgent.patch(market+"/queue/"+ticket.body.id).send({answer:"Hazırdır"})).status).toBe(200);
 expect((await buyerAgent.get(market+"/tickets")).body.items[0].answer).toBe("Hazırdır");
 const announcement={title:"Xəbər",body:"Test",shops:true};
 expect((await buyerAgent.post(market+"/announce").send(announcement)).status).toBe(403);
 expect((await adminAgent.post(market+"/announce").send(announcement)).body.count).toBe(1);
 const path=market+"/maintenance";
 expect((await buyerAgent.put(path).send({enabled:true})).status).toBe(403);
 try{
 expect((await adminAgent.put(path).send({enabled:true})).status).toBe(200);
 expect((await request(app).get("/api/home")).status).toBe(503);
 expect((await adminAgent.get("/api/home")).status).toBe(200);
 }finally{await adminAgent.put(path).send({enabled:false})}
 expect((await request(app).get("/api/home")).status).toBe(200);
});

it("store links, delegated imports, operations permissions and preferences",async()=>{
 const owner=await prisma.user.findUniqueOrThrow({where:{email:userEmail}});
 const id=owner.id;
 const patch={storeHours:"09-18",storeAbout:"Məhsullar",storeSlug:"store-"+stamp,vacation:true,storeLogo:null,storeCover:null};
 expect((await buyerAgent.patch(market+"/mine").send(patch)).status).toBe(200);
 expect((await request(app).get(market+"/slug/"+patch.storeSlug)).body.id).toBe(id);
 expect((await adminAgent.get(market+"/stats/"+id)).status).toBe(403);
 const rows=[{title:"Qulaqcıq",price:"100.50",description:"test"}];
 expect((await adminAgent.post(market+"/import/"+id).send({rows})).status).toBe(403);
 expect((await buyerAgent.post(market+"/import/"+id).send({rows})).status).toBe(200);
 expect((await buyerAgent.get(market+"/operations")).status).toBe(403);
 expect((await adminAgent.put(market+"/operations").send({words:"Yoxla",hidden:["popular"]})).status).toBe(200);
 expect((await request(app).get("/api/home")).body.hidden).toContain("popular");
 expect((await buyerAgent.put(market+"/preferences").send({muted:["NEW_OFFER"]})).status).toBe(200);
 expect((await buyerAgent.get(market+"/devices")).body.muted).toEqual(["NEW_OFFER"]);
 expect((await buyerAgent.get("/api/jobs/expiry")).status).toBe(403);
});
it("only the owner can copy and hide, admin restrictions stay in place",async()=>{
 const row=await prisma.listing.update({where:{id:listingId},data:{status:"ACTIVE",expiresAt:new Date(Date.now()+86400000)}});
 const shell=createApp("<html><head><title>ALVER</title></head></html>");
 const preview=await request(shell).get("/elan/"+row.slug);
 expect(preview.status).toBe(200);
 expect(preview.text).toContain('property="og:image"');
 expect(preview.text).toContain("application/ld+json");
 expect((await adminAgent.post(market+"/copy/"+listingId)).status).toBe(404);
 expect((await buyerAgent.post(market+"/copy/"+listingId)).status).toBe(200);
 const path=market+"/visibility/"+listingId;
 expect((await buyerAgent.post(path).send({hide:true})).status).toBe(200);
 expect((await request(shell).get("/elan/"+row.slug)).text).not.toContain("og:image");
 expect((await buyerAgent.post(path).send({hide:false})).status).toBe(200);
 await prisma.listing.update({where:{id:listingId},data:{status:"HIDDEN",selfHidden:false}});
 expect((await buyerAgent.post(path).send({hide:false})).status).toBe(409);
});
it("same uploaded image is recognized, even after another upload",async()=>{
 const path="/api/uploads/image?listing=1";
 const a=await buyerAgent.post(path).attach("file",png,"a.png");
 const b=await buyerAgent.post(path).attach("file",png,"b.png");
 expect(a.status).toBe(201);
 expect(b.status).toBe(201);
 const prints=await prisma.fingerprint.findMany({where:{url:{in:[a.body.url,b.body.url]}}});
 expect(prints.length).toBe(2);
 expect(prints[0].digest).toBe(prints[1].digest);
});
it("validates manufacturer pairs, rejects incorrect brand and saves listing filters",async()=>{
 const cat=await prisma.category.upsert({where:{slug:"telefon"},create:{name:"Telefon",slug:"telefon"},update:{}});
 const apiPath="/api/attributes/telefon";
 const cfg=(await request(app).get(apiPath)).body;
 expect(cfg.models.length).toBeGreaterThanOrEqual(500);
 expect((await buyerAgent.put(apiPath).send(cfg)).status).toBe(403);
 expect((await adminAgent.put(apiPath).send(cfg)).status).toBe(200);
 const props={Model:"Galaxy A10","Rəng":"Black","Buraxılış ili":"2019","Yaddaş":"32 GB",RAM:"2 GB",SIM:"Dual SIM"};
 const path="/api/listings/"+listingId;
 const change={categoryId:cat.id,subcategoryId:null,brand:"Samsung",specs:props};
 expect((await buyerAgent.patch(path).send({...change,brand:"Apple"})).status).toBe(400);
 expect((await buyerAgent.patch(path).send({...change,specs:{...props,"Yaddaş":"128 GB"}})).status).toBe(400);
 expect((await buyerAgent.patch(path).send({...change,brand:"Xiaomi",specs:{Model:"Redmi Note 13","Yaddaş":"256 GB",RAM:"6 GB","Rəng":"Ice Blue",SIM:"Dual SIM (Hybrid)"}})).status).toBe(400);
 expect((await buyerAgent.patch(path).send(change)).status).toBe(200);
 const filtered={Model:"Galaxy A10","Yaddaş":"32 GB"};
 expect((await adminAgent.post("/api/searches").send({specs:JSON.stringify(filtered),kateqoriya:"telefon"})).status).toBe(201);
 await prisma.listing.update({where:{id:listingId},data:{status:"ACTIVE"}});
 const result=await request(app).get("/api/listings").query({specs:JSON.stringify(filtered)});
 expect(result.body.items.find((x:{id:string})=>x.id===listingId).specs).toEqual(props);
 expect((await request(app).get("/api/listings").query({specs:JSON.stringify({...filtered,"Yaddaş":"64 GB"})})).body.items.some((x:{id:string})=>x.id===listingId)).toBe(false);
 expect((await request(app).get("/api/listings").query({specs:"{"})).status).toBe(400);
 const copy=await buyerAgent.post(market+"/copy/"+listingId);
 expect((await prisma.draft.findUniqueOrThrow({where:{id:copy.body.id}})).data).toMatchObject({specs:props});
});

it("session rotation and immediate logout across devices",async()=>{
 const tokens=await buyerAgent.get(market+"/devices");
 expect(tokens.body.sessions.some((s:{current:boolean})=>s.current)).toBe(true);
 expect((await buyerAgent.post("/api/auth/refresh")).status).toBe(200);
 const previous=await buyerAgent.post("/api/auth/refresh");
 const cookies=previous.headers["set-cookie"];
 expect((await buyerAgent.post(market+"/logout-all")).status).toBe(200);
 expect((await request(app).get(market+"/devices").set("Cookie",cookies)).status).toBe(401);
});

it("staff and members are separate and role changes invalidate sessions",async()=>{
 const owner=request.agent(app);
 const email="owner"+stamp+"@alver.test";
 const data={firstName:"Test",lastName:"Owner",email,passwordHash:await hashPassword(password),role:"SUPER_ADMIN" as const,emailVerified:true,phone:"+994505111223"};
 await prisma.user.create({data});
 const member=await prisma.user.create({data:{...data,email:"member"+stamp+"@alver.test",role:"USER",phone:"+994505111224"}});
 const client=request.agent(app);
 expect((await owner.post("/api/auth/login").send({email,password})).status).toBe(200);
 expect((await client.post("/api/auth/login").send({email:member.email,password})).status).toBe(200);
 const path="/api/admin/staff", input={email:member.email,previous:"USER",role:"MODERATOR",reviewOnly:true};
 expect((await adminAgent.get(path)).status).toBe(403);
 expect((await adminAgent.post(path).send(input)).status).toBe(403);
 expect((await owner.patch("/api/admin/users/"+member.id).send({role:"ADMIN"})).status).toBe(403);
 expect((await owner.post(path).send({...input,email,previous:"SUPER_ADMIN"})).status).toBe(400);
 expect((await owner.post(path).send(input)).status).toBe(200);
 expect((await client.get("/api/auth/me")).status).toBe(401);
 expect((await client.post("/api/auth/login").send({email:member.email,password})).status).toBe(200);
 expect((await client.get("/api/admin/conversations")).status).toBe(403);
 expect((await client.post("/api/admin/listings/"+listingId+"/approve")).status).toBe(403);
 expect((await owner.get("/api/admin/users?role=ADMIN")).body.items.every((x:any)=>x.role==="USER")).toBe(true);
 expect((await owner.get("/api/admin/users/"+member.id)).status).toBe(404);
 expect((await owner.get(path)).body.items.some((x:any)=>x.id===member.id&&x.reviewOnly)).toBe(true);
 await owner.post(path).send({...input,previous:"MODERATOR",reviewOnly:false,policy:{reports:false,remove:false}}).expect(200);
 await client.post("/api/auth/login").send({email:member.email,password}).expect(200);
 expect((await client.get("/api/admin/permissions")).body.policy).toEqual({reports:false,remove:false});
 await client.delete("/api/admin/listings/"+listingId).expect(403);
 await client.delete("/api/listings/"+listingId).expect(403);
 await client.patch("/api/admin/reports/"+listingId).send({status:"DISMISSED"}).expect(403);
 await client.get("/api/admin/operations-check").expect(403);
 await owner.get("/api/admin/operations-check").expect(200);
 expect((await owner.post(path).send({...input,role:"USER",previous:"MODERATOR"})).status).toBe(200);
 expect((await owner.get("/api/admin/users/"+member.id)).status).toBe(200);
});

it("serializes demo balances and store requests, never charging real money",async()=>{
 const old=process.env.STAGING_MODE;
 const route="/api/market/panel";
 const owner=request.agent(app),client=request.agent(app);
 const email="member"+stamp+"@alver.test";
 await owner.post("/api/auth/login").send({email:"owner"+stamp+"@alver.test",password}).expect(200);
 await client.post("/api/auth/login").send({email,password}).expect(200);
 try{
 process.env.STAGING_MODE="false";
 await client.post(route+"/request").send({kind:"CREDIT",amount:500}).expect(403);
 process.env.STAGING_MODE="true";
 await client.post(route+"/request").send({kind:"CREDIT",amount:500}).expect(200);
 await client.post(route+"/request").send({kind:"CREDIT",amount:500}).expect(409);
 const pending=(await owner.get(route+"/entries?pending=1")).body.items[0];
 const decide=route+"/decision/"+pending.id;
 await adminAgent.post(decide).send({approve:true}).expect(403);
 const results=await Promise.all([1,2].map(()=>owner.post(decide).send({approve:true})));
 expect(results.map(x=>x.status).sort()).toEqual([200,409]);
 expect((await client.get(route+"/mine")).body.testCredit).toBe(500);
 await owner.post(route+"/adjust").send({email,kind:"DEBIT",amount:501,description:"test",reference:crypto.randomUUID()}).expect(409);
 await owner.post(route+"/adjust").send({email,kind:"BONUS",amount:75,description:"test",reference:crypto.randomUUID()}).expect(200);
 const user=await prisma.user.findUniqueOrThrow({where:{email}});
 const testAd=await prisma.listing.create({data:{userId:user.id,categoryId,cityId,title:"QA",slug:"test-"+stamp,description:"Example for wallet validation",price:10,phone:user.phone,status:"ACTIVE",condition:"GOOD",expiresAt:new Date(Date.now()+864000000),searchText:"qa"}});
 const purchase={listingId:testAd.id,plan:"VIP",cost:500,reference:crypto.randomUUID()};
 await client.post(route+"/buy").send({...purchase,cost:1}).expect(409);
 await client.post(route+"/buy").send(purchase).expect(200);
 await client.post(route+"/buy").send(purchase).expect(409);
 const balance=(await client.get(route+"/mine")).body;
 expect([balance.testCredit,balance.testBonus]).toEqual([75,0]);
 await client.post(route+"/request").send({kind:"STORE",name:"Test mağazası"}).expect(200);
 const store=(await adminAgent.get(route+"/entries?type=STORE&pending=1")).body.items[0];
 await adminAgent.post(route+"/decision/"+store.id).send({approve:true}).expect(200);
 expect((await client.get(route+"/mine")).body.storeName).toBe("Test mağazası");
 }finally{if(old===undefined)delete process.env.STAGING_MODE;else process.env.STAGING_MODE=old}
});

it("staff notes, monthly limits and repeated approval preserve the original expiry",async()=>{
 const user=await prisma.user.findUniqueOrThrow({where:{email:userEmail}});
 const route="/api/admin/users/"+user.id;
 await adminAgent.post(route+"/care").send({kind:"NOTE",text:"Daxili qeyd"}).expect(200);
 expect((await adminAgent.get(route)).body.user.adminMemo).toBe("Daxili qeyd");
 expect((await request(app).get("/api/users/"+user.id)).body.user?.adminMemo).toBeUndefined();
 const listing=await prisma.listing.findFirstOrThrow({where:{userId:user.id}});
 await adminAgent.put("/api/admin/limits/"+listing.categoryId).send({kind:"CATEGORY",durationDays:9,monthlyLimit:50}).expect(200);
 await prisma.listing.update({where:{id:listing.id},data:{status:"PENDING"}});
 const endpoint="/api/admin/listings/"+listing.id+"/approve";
 await adminAgent.post(endpoint).expect(200);
 const expiry=async()=>+(await prisma.listing.findUniqueOrThrow({where:{id:listing.id}})).expiresAt;
 const date=await expiry();
 expect(Math.round((date-Date.now())/86400000)).toBe(9);
 await adminAgent.post(endpoint).expect(200);
 expect(await expiry()).toBe(date);
 const report=await prisma.report.findFirstOrThrow();
 const patch="/api/admin/reports/"+report.id;
 await adminAgent.patch(patch).send({status:"RESOLVED",adminNote:"Baxıldı"}).expect(200);
 await adminAgent.patch(patch).send({status:"DISMISSED",adminNote:"Yoxlandı"}).expect(409);
});

it("keeps sold ads closed, counts real changes, records history and separates premium slots",async()=>{
 const user=await prisma.user.findUniqueOrThrow({where:{email:"member"+stamp+"@alver.test"}});
 const path="/api/admin/listings/";
 const stats=async()=>(await adminAgent.get("/api/admin/stats").expect(200)).body.listingsActive;
 const before=await stats();
 const row={userId:user.id,categoryId,cityId,title:"Inspection",description:"Example for visibility validation",price:10,phone:user.phone,status:"ACTIVE" as const,condition:"GOOD" as const,expiresAt:new Date(Date.now()-30000),searchText:"qa"};
 await prisma.listing.create({data:{...row,slug:"expired-"+stamp}});
 expect(await stats()).toBe(before);
 row.expiresAt=new Date(Date.now()+864000000);
 const {id}=await prisma.listing.create({data:{...row,slug:"check-"+stamp}});
 const bulk=async(action:string)=>(await adminAgent.post(path+"bulk").send({ids:[id,id],action}).expect(200)).body.changed;
 expect(await bulk("hide")).toBe(1);
 expect(await bulk("hide")).toBe(0);
 expect(await bulk("restore")).toBe(1);
 expect(await bulk("sold")).toBe(1);
 expect(await bulk("approve")).toBe(0);
 await adminAgent.post(path+id+"/approve").expect(409);
 const detail=(await adminAgent.get(path+id).expect(200)).body;
 expect(detail.listing.status).toBe("SOLD");
 expect(detail.history).toHaveLength(3);
 const premium=await prisma.listing.create({data:{...row,slug:"premium-"+stamp,promotion:"PREMIUM",promotionUntil:new Date(Date.now()+86400000)}});
 await prisma.listing.createMany({data:Array.from({length:9},(_,i)=>({...row,slug:"vip-"+stamp+"-"+i,promotion:"VIP",promotionUntil:new Date(Date.now()+172800000)}))});
 const home=(await request(app).get("/api/home").expect(200)).body;
 expect(home.premium.map((x:any)=>x.id)).toContain(premium.id);
 expect(home.recommended).toHaveLength(8);
 await adminAgent.delete(path+premium.id).expect(200);
 await adminAgent.post(path+premium.id+"/recover").expect(200);
 expect((await prisma.listing.findUniqueOrThrow({where:{id:premium.id}})).status).toBe("PENDING");
});

it("redeems vouchers and refunds only once and enforces store pass expiry",async()=>{
 const old=process.env.STAGING_MODE;
 const route="/api/market/panel";
 const owner=request.agent(app),client=request.agent(app);
 const email="member"+stamp+"@alver.test";
 await owner.post("/api/auth/login").send({email:"owner"+stamp+"@alver.test",password}).expect(200);
 await client.post("/api/auth/login").send({email,password}).expect(200);
 const mine=async()=>(await client.get(route+"/mine").expect(200)).body;
 try{
 process.env.STAGING_MODE="true";
 await owner.post(route+"/voucher").send({email,title:"Yeni il",amount:300}).expect(200);
 const voucher=(await mine()).items.find((i:any)=>i.kind==="VOUCHER");
 const use=()=>client.post(route+"/redeem/"+voucher.id);
 expect((await Promise.all([use(),use()])).map(r=>r.status).sort()).toEqual([200,409]);
 expect((await mine()).testBonus).toBe(300);
 const service=(await mine()).items.find((i:any)=>i.kind==="SERVICE");
 const refund=()=>owner.post(route+"/refund/"+service.id).send({reason:"Test refund"});
 expect((await Promise.all([refund(),refund()])).map(r=>r.status).sort()).toEqual([200,409]);
 const wallet=await mine();
 expect([wallet.testCredit,wallet.testBonus]).toEqual([500,375]);
 await prisma.user.update({where:{email},data:{storeLimit:5,testCredit:4000}});
 await client.post(route+"/pass").send({cost:1500}).expect(200);
 await client.post(route+"/pass").send({cost:1500}).expect(409);
 expect((await mine()).testCredit).toBe(2500);
 expect((await client.get("/api/market/mine").expect(200)).body.store.storeLimit).toBe(30);
 const pass=(await mine()).items.find((i:any)=>i.kind==="PASS");
 await prisma.panelEntry.update({where:{id:pass.id},data:{createdAt:new Date(Date.now()-31*86400000)}});
 expect((await mine()).passUntil).toBeNull();
 expect((await client.get("/api/market/mine").expect(200)).body.store.storeLimit).toBe(5);
 expect((await owner.get(route+"/daily").expect(200)).body.days.length).toBeGreaterThan(0);
 process.env.STAGING_MODE="false";
 await owner.get(route+"/daily").expect(403);
 await client.post(route+"/pass").send({cost:1500}).expect(403);
 }finally{if(old===undefined)delete process.env.STAGING_MODE;else process.env.STAGING_MODE=old}
});

it("handles unavailable mail and allows retry after a failed SMS delivery",async()=>{
 const {config}=await import("../src/config");
 const {vi}=await import("vitest");
 const client=request.agent(app);
 const email="member"+stamp+"@alver.test";
 await client.post("/api/auth/login").send({email,password}).expect(200);
 const saved={prod:config.isProd,expose:config.exposeDevTokens,host:config.smtp.host};
 try{
  config.isProd=true;
  config.exposeDevTokens=false;
  config.smtp.host="";
  await client.post("/api/auth/forgot-password").send({email}).expect(503);
  vi.stubEnv("SMS_GATEWAY_URL","https://sms.example.invalid");
  vi.stubEnv("SMS_GATEWAY_TOKEN","local-test");
  const gateway=vi.fn().mockResolvedValueOnce({ok:false}).mockResolvedValueOnce({ok:true});
  vi.stubGlobal("fetch",gateway);
  await client.post("/api/auth/resend-phone").expect(503);
  const account=await prisma.user.findUniqueOrThrow({where:{email}});
  expect(account.phoneVerifyExp).toBeNull();
  expect(account.phoneVerifyHash).toBeNull();
  const sent=await client.post("/api/auth/resend-phone").expect(200);
  expect(sent.body.devPhoneCode).toBeUndefined();
  await client.post("/api/auth/resend-phone").expect(429);
  expect(gateway).toHaveBeenCalledTimes(2);
 }finally{
  config.isProd=saved.prod;
  config.exposeDevTokens=saved.expose;
  config.smtp.host=saved.host;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
 }
});

it("checks reservations, seller activity, campaign deduplication, expiring passes and fee consent",async()=>{
 const old=process.env.STAGING_MODE;
 process.env.STAGING_MODE="true";
 try{
 const owner=request.agent(app),client=request.agent(app),email="member"+stamp+"@alver.test";
 await owner.post("/api/auth/login").send({email:"owner"+stamp+"@alver.test",password}).expect(200);
 await client.post("/api/auth/login").send({email,password}).expect(200);
 const ad=await prisma.listing.findUniqueOrThrow({where:{slug:"test-"+stamp}});
 await client.post("/api/market/reserve/"+ad.id).send({hours:6}).expect(200);
 await client.post("/api/market/reserve/"+ad.id).send({hours:0}).expect(200);
 await client.get("/api/market/reply/"+ad.userId).expect(200);
 await client.get("/api/market/my-reports").expect(200);
 await client.get("/api/market/estimate").query({category:categoryId,brand:"Samsung",model:"A10",condition:"GOOD"}).expect(200);
 const campaign={emails:[email,email],title:"QA",amount:100,reference:crypto.randomUUID()};
 const firstCampaign=await owner.post("/api/market/panel/campaign").send(campaign);expect(firstCampaign.status,JSON.stringify(firstCampaign.body)).toBe(200);
 await owner.post("/api/market/panel/campaign").send(campaign).expect(409);
 await prisma.panelEntry.updateMany({where:{userId:ad.userId,kind:"PASS"},data:{createdAt:new Date(Date.now()-28*86400000)}});
 const {runExpiryJob}=await import("../src/services/listings");
 await runExpiryJob();await runExpiryJob();
 expect(await prisma.auditLog.count({where:{action:"PASS_EXPIRING"}})).toBe(1);
 const limit={kind:"CATEGORY",monthlyLimit:null,testFee:100};
 await owner.put("/api/admin/limits/"+categoryId).send(limit).expect(200);
 const image=(await client.post("/api/uploads/image").attach("file",png,"test.png").expect(201)).body;
 const body={title:"Test elan test",description:"Sınaq üçün ətraflı məlumat yazılıb",price:45,condition:"GOOD",phone:"+994501112233",categoryId,cityId,districtId,images:[{url:image.url,thumbnailUrl:image.thumbnailUrl,isCover:true}]};
 await client.post("/api/listings").send(body).expect(409);
 await client.post("/api/listings").send({...body,acceptedFee:100}).expect(201);
 expect((await prisma.user.findUniqueOrThrow({where:{email}})).testCredit).toBe(2400);
 }finally{if(old===undefined)delete process.env.STAGING_MODE;else process.env.STAGING_MODE=old}
});

it("restricts free renewal to owners and extends exactly once under concurrent jobs",async()=>{
 const email="member"+stamp+"@alver.test",client=request.agent(app);
 await client.post("/api/auth/login").send({email,password}).expect(200);
 const ad=await prisma.listing.findUniqueOrThrow({where:{slug:"test-"+stamp}});
 const url="/api/market/renew/"+ad.id;
 await client.put(url).send({enabled:true}).expect(409);
 await prisma.category.update({where:{id:categoryId},data:{testFee:0}});
 const outsider=request.agent(app),outsiderEmail="outside"+stamp+"@alver.test";
 await prisma.user.create({data:{firstName:"Test",lastName:"Other",email:outsiderEmail,phone:"+99477"+String(stamp).slice(-7),passwordHash:await hashPassword(password),emailVerified:true}});
 await outsider.post("/api/auth/login").send({email:outsiderEmail,password}).expect(200);
 await outsider.put(url).send({enabled:true}).expect(409);
 await client.put(url).send({enabled:true}).expect(200);
 await client.put(url).send({enabled:false}).expect(200);
 await client.put(url).send({enabled:true}).expect(200);
 const expire=()=>prisma.listing.update({where:{id:ad.id},data:{expiresAt:new Date(Date.now()-3000)}});
 const {runExpiryJob}=await import("../src/services/listings");
 await expire();
 await Promise.all([runExpiryJob(),runExpiryJob()]);
 const next=await prisma.listing.findUniqueOrThrow({where:{id:ad.id}});
 expect(next.status).toBe("ACTIVE");
 expect(next.renewOnce).toBe(false);
 expect(+next.expiresAt).toBeGreaterThan(Date.now());
 expect(await prisma.notification.count({where:{userId:ad.userId,title:"Elan yeniləndi"}})).toBe(1);
 await expire();await runExpiryJob();
 expect((await prisma.listing.findUniqueOrThrow({where:{id:ad.id}})).status).toBe("EXPIRED");
});
it("counts unique recent sessions, checks permissions, settings, spelling and sitemap",async()=>{
 const id=crypto.randomUUID();
 const owner=request.agent(app);
 await owner.post("/api/auth/login").send({email:"owner"+stamp+"@alver.test",password}).expect(200);
 await request(app).get("/api/market/online").expect(401);
 const ordinary=request.agent(app);await ordinary.post("/api/auth/login").send({email:"member"+stamp+"@alver.test",password}).expect(200);
 await ordinary.get("/api/market/online").expect(403);
 await request(app).post("/api/pulse").send({id:"invalid"}).expect(400);
 for(let n=0;n<2;n++)await request(app).post("/api/pulse").send({id}).expect(204);
 expect((await owner.get("/api/market/online").expect(200)).body.count).toBe(1);
 await prisma.visitPulse.update({where:{id},data:{seen:new Date(Date.now()-360000)}});
 expect((await owner.get("/api/market/online").expect(200)).body.count).toBe(0);
 await owner.patch("/api/admin/settings").send({themeColor:"blue"}).expect(200);
 expect((await request(app).get("/api/settings")).body.themeColor).toBe("blue");
 await owner.patch("/api/admin/settings").send({themeColor:"invalid"}).expect(400);
 const ad=await prisma.listing.update({where:{slug:"test-"+stamp},data:{status:"ACTIVE",title:"Samsung Galaxy",expiresAt:new Date(Date.now()+86400000)}});
 expect((await request(app).get("/api/listings?q=Samsugn").expect(200)).body.suggestion).toBe("Samsung");
 const xml=(await request(app).get("/sitemap.xml").expect(200)).text;
 expect(xml).toContain("/kateqoriya/telefon");
 expect(xml).toContain("/elan/"+ad.slug);
});
it("serves 100 local public reads in batches of 10",async()=>{
 const start=Date.now();
 for(let i=0;i<10;i++)await Promise.all(Array.from({length:10},(_,n)=>request(app).get(["/api/home","/api/listings","/api/categories","/api/settings","/api/banners"][n%5]).expect(200)));
 console.log("Local reads (100, concurrency 10) ms",Date.now()-start);
});

it("resolves Magic7 Pro capacities, RAM and colors in saved phone catalogs",async()=>{
 const {formFor,validateSpecs}=await import("../src/services/attributes");
 const cfg=await formFor("telefon");
 const item=cfg.models.find(m=>m.brand==="HONOR"&&m.name==="Magic7 Pro")!;
 expect(item.fields.find(f=>f.label==="Yaddaş")?.options).toEqual(["256 GB","512 GB","1 TB"]);
 expect(item.pairs).toEqual([["256 GB","12 GB"],["512 GB","12 GB"],["512 GB","16 GB"],["1 TB","16 GB"]]);
 const validate=(memory:string,ram:string)=>validateSpecs("telefon",undefined,"HONOR",{Model:item.name,"Yaddaş":memory,RAM:ram,"Rəng":"Zərif mavi","Buraxılış ili":"2024"});
 for(const [memory,ram] of item.pairs)await validate(memory,ram);
 await expect(validate("256 GB","16 GB")).rejects.toThrow("RAM");
 await expect(validate("1 TB","12 GB")).rejects.toThrow("RAM");
 const row=await prisma.siteSetting.findUniqueOrThrow({where:{key:"form:telefon"}});
 try{
  const blank={fields:["Yaddaş","Rəng","RAM","Buraxılış ili"].map((label,i)=>({label,required:i<2,options:[] as string[]}))};
  const save=()=>prisma.siteSetting.update({where:{key:row.key},data:{value:JSON.stringify(cfg)}});
  item.fields=blank.fields;item.pairs=[];
  await save();
  expect((await formFor("telefon")).models.find(m=>m.name===item.name)?.pairs.length).toBe(4);
  item.fields[0].options=["512 GB"];
  await save();
  expect((await formFor("telefon")).models.find(m=>m.name===item.name)?.fields[0].options).toEqual(["512 GB"]);
 }finally{await prisma.siteSetting.update({where:{key:row.key},data:{value:row.value}})}
});

it("has model-specific memory, RAM, colours and year for the entire phone catalog",async()=>{
 const {formFor,schema,validateSpecs}=await import("../src/services/attributes");
 const {families}=await import("../src/services/modelNames");
 const cfg=schema.parse(await formFor("telefon"));
 expect(cfg.models).toHaveLength(704);
 const keys=new Set(cfg.models.map(m=>m.brand+"/"+m.name));
 for(const [brand,prefix,tail] of families)for(const suffix of tail.split(" "))
   expect(keys.has(brand+"/"+prefix+suffix.replace(/_/g," "))).toBe(true);
 for(const m of cfg.models){
   const options=(key:string)=>m.fields.find(f=>f.label===key)?.options||[];
   for(const key of ["Yaddaş","RAM","Rəng","Buraxılış ili"])expect(options(key).length,m.name+key).toBeGreaterThan(0);
   expect(options("Buraxılış ili")[0]).toMatch(/^20[0-9]{2}$/);
   expect(m.pairs.length,m.name).toBeGreaterThan(0);
   expect(m.pairs.every(([s,r])=>/^\d+ (GB|TB)$/.test(s)&&/^[0-9.]+ (GB|MB)$/.test(r)),m.name).toBe(true);
 }
 const good={Model:"Galaxy A52","Yaddaş":"128 GB",RAM:"6 GB","Rəng":"Awesome Blue"};
 await validateSpecs("telefon","samsung","Samsung",good);
 await expect(validateSpecs("telefon","samsung","Samsung",{...good,"Yaddaş":"1 TB"})).rejects.toThrow();
 await expect(validateSpecs("telefon","samsung","Samsung",{...good,"Rəng":"Fake"})).rejects.toThrow();
});
