import { prisma } from "../lib/prisma";
import { foldAz, sanitizeText } from "../lib/text";

export async function screen(userId:string,title:string,description:string,price:number,phone:string,id?:string) {
  const clean=sanitizeText(title);
  const body=sanitizeText(description);
  const similar=await prisma.listing.findFirst({
    where:{id:id?{not:id}:undefined,status:{in:["PENDING","ACTIVE"]},expiresAt:{gt:new Date()},
      OR:[
        {title:{equals:clean,mode:"insensitive"},OR:[{userId},{phone}]},
        {description:{equals:body,mode:"insensitive"},price,title:{equals:clean,mode:"insensitive"}},
      ]},
    select:{publicNumber:true},
  });
  const reasons:string[]=[];
  if(similar) reasons.push("Oxşar elan #"+similar.publicNumber);
  const text=foldAz(clean+" "+body);
  if(/(beh|avans|evvelceden odenis|ilkin odenis).{0,32}(gonder|kocur|teleb|odeyin)|kart(in)? (pin|cvv)|sms kodu(nu)? (ver|gonder)/i.test(text))
    reasons.push("Öncədən ödəniş və ya məxfi kod tələbi");
  if(/https?:\/\/(bit\.ly|tinyurl\.com|t\.co)\//.test(text)) reasons.push("Qısaldılmış keçid");
  return reasons.join(" · ") || null;
}
