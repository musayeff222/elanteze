import { Router } from "express";
import { z } from "zod";
import { prisma as db } from "../lib/prisma";
import { HttpError } from "../lib/errors";
import { requireRole } from "../middleware/auth";
import { asyncHandler as run } from "../middleware/asyncHandler";
import { publicListing } from "../services/visibility";

export const panel=Router();
const admins=requireRole("ADMIN","SUPER_ADMIN"), owner=requireRole("SUPER_ADMIN");
const prices=z.object({PASS:z.number().int().positive().max(100000).default(1500),VIP:z.number().int().positive().max(100000),PREMIUM:z.number().int().positive().max(100000),BUMP:z.number().int().positive().max(100000)});
const key="demoPrices";
async function rates(){
 const row=await db.siteSetting.findUnique({where:{key}});
 return row?prices.parse(JSON.parse(row.value)):{PASS:1500,VIP:500,PREMIUM:1000,BUMP:50};
}
function demo(){
 if(process.env.STAGING_MODE!=="true")throw new HttpError(403,"Yalnız sınaq mühitində mümkündür");
}
const amount=z.number().int().min(1).max(100000);
const page=(p:unknown)=>Math.min(100000,Math.max(1,parseInt(String(p),10)||1));
panel.get("/summary",admins,run(async(_req,res)=>{
 const [online,shops,requests,promos,cities]=await Promise.all([
 db.user.count({where:{role:"USER",deletedAt:null,isBlocked:false,lastSeenAt:{gt:new Date(Date.now()-300000)}}}),
 db.user.count({where:{role:"USER",storeName:{not:null},deletedAt:null}}),
 db.panelEntry.count({where:{state:"PENDING",kind:"STORE"}}),
 db.listing.count({where:{requestedPromotion:{not:null},...publicListing()}}),
 db.city.findMany({select:{name:true,_count:{select:{listings:{where:publicListing()}}}}})
 ]);
 res.json({online,shops,requests,promos,cities:cities.map(x=>({name:x.name,count:x._count.listings})).sort((a,b)=>b.count-a.count).slice(0,6)});
}));
panel.get("/mine",run(async(req,res)=>{
 const userId=req.user!.id;
 const [user,items,plans,pass]=await Promise.all([
  db.user.findUniqueOrThrow({where:{id:userId},select:{testCredit:true,testBonus:true,storeName:true,storeLimit:true}}),
  db.panelEntry.findMany({where:{userId},orderBy:{createdAt:"desc"},take:21,skip:(page(req.query.page)-1)*20,select:{id:true,kind:true,state:true,amount:true,bonus:true,description:true,createdAt:true}}),rates(),db.panelEntry.findFirst({where:{userId,kind:"PASS",state:"APPROVED",createdAt:{gt:new Date(Date.now()-30*86400000)}},orderBy:{createdAt:"desc"}})]);
 res.json({...user,passUntil:pass?new Date(+pass.createdAt+30*86400000):null,items:items.slice(0,20),hasMore:items.length>20,plans});
}));
panel.post("/request",requireRole("USER"),run(async(req,res)=>{
 const data=z.discriminatedUnion("kind",[z.object({kind:z.literal("STORE"),name:z.string().trim().min(2).max(64)}),z.object({kind:z.literal("CREDIT"),amount})]).parse(req.body);
 const userId=req.user!.id;
 if(data.kind==="CREDIT")demo();
 if(data.kind==="STORE"&&await db.user.count({where:{id:userId,storeName:{not:null}}}))throw new HttpError(409,"Artıq mağazasınız");
 const done=await db.panelEntry.createMany({skipDuplicates:true,data:[{kind:data.kind,userId,state:"PENDING",amount:data.kind==="CREDIT"?data.amount:0,description:data.kind==="STORE"?data.name:"Sınaq balansı"}]});
 if(!done.count)throw new HttpError(409,"Gözləyən müraciətiniz var");
 res.json({message:"Müraciət göndərildi"});
}));
panel.get("/entries",admins,run(async(req,res)=>{
 const store=req.query.type==="STORE";
 if(!store){demo();if(req.user!.role!=="SUPER_ADMIN")throw new HttpError(403,"Baş admin tələb olunur")}
 const where={kind:store?"STORE":{not:"STORE"},state:req.query.pending==="1"?"PENDING":undefined};
 const [items,count,plans]=await Promise.all([
 db.panelEntry.findMany({where,orderBy:[{createdAt:"desc"},{id:"desc"}],take:30,skip:(page(req.query.page)-1)*30,
 include:{user:{select:{firstName:true,lastName:true,email:true}}}}),db.panelEntry.count({where}),rates()]);
 const totals=store?null:await db.panelEntry.groupBy({by:["kind"],where:{state:{in:["APPROVED","CANCELLED"]},kind:{not:"STORE"},createdAt:{gte:new Date(Date.now()-30*86400000)}},_sum:{amount:true,bonus:true}});
 const refunds=store?[]:await db.panelEntry.findMany({where:{kind:"REFUND",reference:{in:items.map(i=>"refund:"+i.id)}},select:{reference:true}});
 res.json({items:items.map(i=>({...i,refunded:refunds.some(r=>r.reference==="refund:"+i.id)})),count,plans,totals});
}));
panel.post("/decision/:id",admins,run(async(req,res)=>{
 const {approve}=z.object({approve:z.boolean()}).parse(req.body);
 const actor=req.user!.id,state=approve?"APPROVED":"DECLINED";
 await db.$transaction(async tx=>{
  const item=await tx.panelEntry.findFirst({where:{id:req.params.id,state:"PENDING"}});
  if(!item)throw new HttpError(409,"Müraciət artıq işlənib");
  if(item.kind!=="STORE"){demo();if(req.user!.role!=="SUPER_ADMIN"||item.kind!=="CREDIT")throw new HttpError(403,"İcazə yoxdur")}
  const {userId}=item;
  const claim=await tx.panelEntry.updateMany({where:{id:item.id,state:"PENDING"},data:{state,actor}});
  if(!claim.count)throw new HttpError(409,"Artıq işlənib");
  if(approve){
   const updated=await tx.user.updateMany({where:{id:userId,role:"USER",isBlocked:false,deletedAt:null,storeName:item.kind==="STORE"?null:undefined},
    data:item.kind==="STORE"?{storeName:item.description}:{testCredit:{increment:item.amount}}});
   if(!updated.count)throw new HttpError(409,"Hesabın vəziyyətini yoxlayın");
  }
  await tx.notification.create({data:{userId,type:"ANNOUNCEMENT",title:item.description,body:approve?"Müraciət təsdiqləndi":"Müraciət rədd edildi",link:"/hesab"}});
  await tx.auditLog.create({data:{actorId:actor,entity:"PanelEntry",entityId:item.id,action:item.kind+"_"+state,meta:{amount:item.amount}}});
 });
 res.json({message:"Müraciət yeniləndi"});
}));
panel.put("/rates",owner,run(async(req,res)=>{
 demo();const value=JSON.stringify(prices.parse(req.body));
 await db.$transaction([db.siteSetting.upsert({where:{key},create:{key,value},update:{value}}),
 db.auditLog.create({data:{actorId:req.user!.id,entity:"SiteSetting",action:"DEMO_RATES",meta:JSON.parse(value)}})]);
 res.json({message:"Qiymətlər saxlanıldı"});
}));
panel.post("/adjust",owner,run(async(req,res)=>{
 demo();
 const v=z.object({email:z.string().trim().email(),amount,description:z.string().trim().min(3).max(160),kind:z.enum(["ADD","BONUS","DEBIT"]),reference:z.string().uuid()}).parse(req.body);
 const actor=req.user!.id;
 await db.$transaction(async tx=>{
  const target=await tx.user.findFirst({where:{email:v.email.toLowerCase(),role:"USER",deletedAt:null}});
  if(!target)throw new HttpError(404,"İstifadəçi tapılmadı");
  const credit=v.kind==="BONUS"?0:v.kind==="DEBIT"?-v.amount:v.amount,bonus=v.kind==="BONUS"?v.amount:0;
  const updated=await tx.user.updateMany({where:{id:target.id,role:"USER",testCredit:{gte:Math.max(0,-credit)}},data:{testCredit:{increment:credit},testBonus:{increment:bonus}}});
  if(!updated.count)throw new HttpError(409,"Balans kifayət etmir");
  const entry=await tx.panelEntry.create({data:{userId:target.id,kind:v.kind,actor,amount:credit,bonus,state:"APPROVED",description:v.description,reference:v.reference}});
  await tx.auditLog.create({data:{actorId:actor,action:"DEMO_"+v.kind,entity:"PanelEntry",entityId:entry.id,meta:{amount:v.amount}}});
 });
 res.json({message:"Sınaq balansı yeniləndi"});
}));
panel.post("/buy",requireRole("USER"),run(async(req,res)=>{
 demo();
 const v=z.object({listingId:z.string().uuid(),plan:z.enum(["VIP","PREMIUM","BUMP"]),cost:amount,reference:z.string().uuid()}).parse(req.body);
 const userId=req.user!.id,cost=(await rates())[v.plan];
 if(cost!==v.cost)throw new HttpError(409,"Qiymət dəyişib. Səhifəni yeniləyin");
 await db.$transaction(async tx=>{
  const now=new Date(),end=new Date(+now+7*86400000);
  const user=await tx.user.findUniqueOrThrow({where:{id:userId}});
  const bonus=Math.min(cost,user.testBonus),credit=cost-bonus;
  const debit=await tx.user.updateMany({where:{id:userId,role:"USER",testBonus:{gte:bonus},testCredit:{gte:credit}},data:{testBonus:{decrement:bonus},testCredit:{decrement:credit}}});
  if(!debit.count)throw new HttpError(409,"Sınaq balansı kifayət etmir");
  const bump=v.plan==="BUMP";
  const listing=await tx.listing.updateMany({where:{id:v.listingId,userId,...publicListing(),requestedPromotion:null,
    ...(bump?{}:{expiresAt:{gte:end},OR:[{promotionUntil:null},{promotionUntil:{lte:now}}]})},
    data:bump?{bumpedAt:now}:{promotion:v.plan,promotionUntil:end}});
  if(!listing.count)throw new HttpError(409,"Aktiv paketi, gözləyən sorğunu və elanın bitmə tarixini yoxlayın. Paket üçün 7 gün qalmalıdır.");
  const payment=await tx.panelEntry.create({data:{userId,kind:"SERVICE",reference:v.reference,state:"APPROVED",amount:-credit,bonus:-bonus,description:v.plan+" · "+v.listingId}});
  await tx.auditLog.create({data:{actorId:userId,entity:"PanelEntry",entityId:payment.id,action:"PURCHASE",meta:{until:end.toISOString()}}});
 });
 res.json({message:"Sınaq paketi aktivləşdi"});
}));

panel.post("/campaign",owner,run(async(req,res)=>{
 demo();
 const v=z.object({emails:z.array(z.string().trim().email()).min(1).max(50),amount,title:z.string().trim().min(2).max(60),reference:z.string().uuid()}).parse(req.body);
 const emails=[...new Set(v.emails.map(e=>e.toLowerCase()))];
 const count=await db.$transaction(async tx=>{
  const users=await tx.user.findMany({where:{role:"USER",email:{in:emails},deletedAt:null,isBlocked:false},select:{id:true}});
  if(users.length!==emails.length)throw new HttpError(404,"Siyahıda aktiv olmayan və ya tapılmayan hesab var. Kupon göndərilmədi.");
  const result=await tx.panelEntry.createMany({skipDuplicates:true,data:users.map(u=>({userId:u.id,kind:"VOUCHER",state:"READY",bonus:v.amount,actor:req.user!.id,description:v.title,reference:"campaign-"+v.reference+"-"+u.id}))});
  if(result.count!==users.length)throw new HttpError(409,"Bu kampaniya artıq icra olunub");
  await tx.auditLog.create({data:{actorId:req.user!.id,entity:"Campaign",entityId:v.reference,action:"CAMPAIGN_ISSUED",meta:{amount:v.amount,count:result.count}}});
  return result.count;
 });
 res.json({message:count+" hesaba sınaq kuponu əlavə edildi"});
}));
panel.post("/voucher",owner,run(async(req,res)=>{
 demo();
 const v=z.object({email:z.string().email(),amount,title:z.string().trim().min(2).max(60)}).parse(req.body);
 const user=await db.user.findFirst({where:{role:"USER",email:v.email.toLowerCase(),deletedAt:null,isBlocked:false}});
 if(!user)throw new HttpError(404,"Hesab tapılmadı");
 await db.$transaction(async tx=>{
  const item=await tx.panelEntry.create({data:{userId:user.id,kind:"VOUCHER",state:"READY",bonus:v.amount,actor:req.user!.id,description:v.title}});
  await tx.auditLog.create({data:{actorId:req.user!.id,entity:"PanelEntry",entityId:item.id,action:"VOUCHER_ISSUED",meta:{amount:v.amount}}});
 });
 res.json({message:"Kupon göndərildi"});
}));
panel.post("/redeem/:id",requireRole("USER"),run(async(req,res)=>{
 demo();
 const userId=req.user!.id;
 await db.$transaction(async tx=>{
  const claim=await tx.panelEntry.updateMany({where:{id:req.params.id,userId,kind:"VOUCHER",state:"READY"},data:{state:"APPROVED"}});
  if(!claim.count)throw new HttpError(409,"Kupon aktiv deyil");
  const voucher=await tx.panelEntry.findUniqueOrThrow({where:{id:req.params.id}});
  await tx.user.update({where:{id:userId,role:"USER"},data:{testBonus:{increment:voucher.bonus}}});
 });
 res.json({message:"Bonus əlavə edildi"});
}));
panel.post("/refund/:id",owner,run(async(req,res)=>{
 demo();
 const reason=z.string().trim().min(3).max(150).parse(req.body.reason);
 await db.$transaction(async tx=>{
  const item=await tx.panelEntry.findFirst({where:{id:req.params.id,kind:{in:["SERVICE","PASS"]},state:"APPROVED"}});
  if(!item)throw new HttpError(409,"Əməliyyat qaytarıla bilməz");
  const {userId}=item;
  const claim=await tx.panelEntry.createMany({skipDuplicates:true,data:[{kind:"REFUND",state:"APPROVED",userId,actor:req.user!.id,
    reference:"refund:"+item.id,description:"#"+item.id.slice(0,8)+" · "+reason,amount:-item.amount,bonus:-item.bonus}]});
  if(!claim.count)throw new HttpError(409,"Artıq qaytarılıb");
  await tx.user.update({where:{id:userId},data:{testCredit:{increment:-item.amount},testBonus:{increment:-item.bonus}}});
  if(item.kind==="PASS")await tx.panelEntry.update({where:{id:item.id},data:{state:"CANCELLED"}});
  else{
   const [plan,id]=item.description.split(" · ");
   const event=await tx.auditLog.findFirst({where:{entity:"PanelEntry",entityId:item.id,action:"PURCHASE"}});
   const until=(event?.meta as {until?:string}|null)?.until;
   if(id&&until&&plan!=="BUMP")await tx.listing.updateMany({where:{id,userId,promotion:plan,promotionUntil:new Date(until)},data:{promotion:null,promotionUntil:null}});
  }
  await tx.auditLog.create({data:{actorId:req.user!.id,entity:"PanelEntry",entityId:item.id,action:"REFUND",meta:{reason}}});
 });
 res.json({message:"Sınaq vəsaiti geri qaytarıldı"});
}));
panel.post("/pass",requireRole("USER"),run(async(req,res)=>{
 demo();
 const userId=req.user!.id;
 const cost=z.number().int().parse(req.body.cost);
 if(cost!== (await rates()).PASS)throw new HttpError(409,"Qiymət dəyişib");
 await db.$transaction(async tx=>{
  const debit=await tx.user.updateMany({where:{id:userId,role:"USER",storeName:{not:null},storeLimit:{not:null},testCredit:{gte:cost}},data:{testCredit:{decrement:cost}}});
  if(!debit.count)throw new HttpError(409,"Mağaza limitini və sınaq balansını yoxlayın");
  if(await tx.panelEntry.count({where:{userId,kind:"PASS",state:"APPROVED",createdAt:{gt:new Date(Date.now()-30*86400000)}}}))throw new HttpError(409,"Abunəlik aktivdir");
  await tx.panelEntry.create({data:{userId,kind:"PASS",state:"APPROVED",amount:-cost,description:"30 gün · aylıq mağaza limitinə +25 elan"}});
 });
 res.json({message:"Abunəlik aktivləşdi"});
}));
panel.get("/daily",owner,run(async(_req,res)=>{
 demo();
 const days=await db.$queryRaw<{day:string;credit:number;bonus:number;refund:number}[]>`
 SELECT to_char("createdAt"+interval '4 hours','YYYY-MM-DD') AS day,
 COALESCE(SUM(-amount) FILTER (WHERE kind!='REFUND'),0)::float8 AS credit,
 COALESCE(SUM(-bonus) FILTER (WHERE kind!='REFUND'),0)::float8 AS bonus,
 COALESCE(SUM(amount+bonus) FILTER (WHERE kind='REFUND'),0)::float8 AS refund
 FROM "PanelEntry" WHERE kind IN ('PASS','SERVICE','REFUND') AND state IN ('APPROVED','CANCELLED')
 AND "createdAt">=date_trunc('month',now() AT TIME ZONE 'UTC'+interval '4 hours')-interval '11 months 4 hours'
 GROUP BY 1 ORDER BY 1 DESC`;
 res.json({days});
}));
