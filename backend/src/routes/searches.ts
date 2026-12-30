import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError } from "../lib/errors";
import { foldAz } from "../lib/text";
import { requireAuth } from "../middleware/auth";
import { asyncHandler } from "../middleware/asyncHandler";

const text=z.string().trim().min(1).max(140).optional();
const price=z.string().regex(/^\d{1,10}(\.\d{1,2})?$/).optional();
import {filter} from "../services/attributes";
const filters=z.object({specs:filter.optional(),
  q:text,kateqoriya:text,alt:text,seher:text,rayon:text,brend:text,min:price,max:price,
  veziyyet:z.enum(["NEW","LIKE_NEW","GOOD","FAIR","FOR_PARTS"]).optional(),
  tarix:z.enum(["bu-gun","hefte","ay"]).optional(),sirala:text,
}).strict();
export const searches=Router();
searches.use(requireAuth);
searches.get("/",asyncHandler(async(req,res)=>{
  const items=await prisma.savedSearch.findMany({where:{userId:req.user!.id},orderBy:{createdAt:"desc"}});
  res.json({items});
}));
searches.post("/",asyncHandler(async(req,res)=>{
  const f=filters.parse(req.body);
  if(!Object.keys(f).some(k=>k!=="sirala") || Number(f.min)>Number(f.max)) throw new HttpError(400,"Axtarış şərtlərini yoxlayın");
  const query=new URLSearchParams(f as Record<string,string>).toString();
  if(query.length>1500) throw new HttpError(400,"Axtarış çox uzundur");
  const userId=req.user!.id;
  const result=await prisma.savedSearch.upsert({where:{userId_query:{userId,query}},update:{enabled:true},
    create:{userId,query,filters:{...f,q:foldAz(f.q||"")}}});
  res.status(201).json(result);
}));
searches.patch("/:id",asyncHandler(async(req,res)=>{
  const enabled=z.boolean().parse(req.body.enabled);
  const result=await prisma.savedSearch.updateMany({where:{id:req.params.id,userId:req.user!.id},data:{enabled}});
  if(!result.count) throw new HttpError(404,"Axtarış tapılmadı");
  res.json({enabled});
}));
searches.delete("/:id",asyncHandler(async(req,res)=>{
  await prisma.savedSearch.deleteMany({where:{id:req.params.id,userId:req.user!.id}});
  res.json({ok:true});
}));
