import {useEffect,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {api} from "../api";
import {useToast} from "../context/ToastContext";
import {useAuth} from "../context/AuthContext";
import type {Listing} from "../types";

export function PriceChart({items}:{items:{amount:number}[]}){
 const values=items.map(p=>p.amount).reverse();
 if(values.length<2)return null;
 const min=Math.min(...values),max=Math.max(...values);
 const points=values.map((v,i)=>[8+i*284/(values.length-1),max===min?45:80-70*(v-min)/(max-min)]);
 const diff=values[values.length-1]-values[0];
 return <figure className="my-3 rounded-xl bg-paper p-3"><figcaption>İlk qeyddən dəyişmə · <b>{diff>0?"+":""}{Number(diff.toFixed(2))} ₼</b></figcaption>
 <svg viewBox="0 0 300 90" role="img" aria-label={"Qiymət tarixçəsi, "+min+" – "+max+" AZN"} className="my-2 w-full text-brand-700">
 {[10,45,80].map(y=><path key={y} d={"M8 "+y+"h284"} stroke="currentColor" opacity=".15"/>)}
 <polyline points={points.map(p=>p.join(",")).join(" ")} stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinejoin="round"/>
 {points.map(([x,y],i)=><circle key={i} cx={x} cy={y} r="3" fill="currentColor"><title>{values[i]} ₼</title></circle>)}</svg>
 <div className="flex justify-between text-xs"><span>İlk · {values[0]} ₼</span><span>Son · {values[values.length-1]} ₼</span></div></figure>;
}

export function ReportHistory(){
 const [page,change]=useState(1);
 const {user}=useAuth();
 const {data,isError}=useQuery({queryKey:["reports-mine",user?.id,page],queryFn:()=>api<{items:{id:string;status:string;listing:{title:string};adminNote:string|null;updatedAt:string}[];more:boolean}>("/api/market/my-reports?page="+page)});
 const status:Record<string,string>={OPEN:"Göndərilib",REVIEWING:"Araşdırılır",RESOLVED:"Həll edilib",DISMISSED:"Rədd edilib"};
 return <details className="card p-4 text-sm"><summary className="cursor-pointer font-bold">Şikayətlərim</summary>
 {!data?<p>{isError?"Yüklənmədi":"Yüklənir…"}</p>:!data.items.length?<p className="mt-2">Şikayət yoxdur</p>:data.items.map(x=><article key={x.id} className="mt-3 border-t pt-3"><b>{x.listing.title}</b><p>{new Date(x.updatedAt).toLocaleDateString("az-AZ")} · {status[x.status]}</p>{x.adminNote&&<p className="mt-1">{x.adminNote}</p>}</article>)}
 {(page>1||data?.more)&&<div className="mt-3 flex justify-between"><button disabled={page===1} onClick={()=>change(page-1)}>Əvvəlki</button><button disabled={!data?.more} onClick={()=>change(page+1)}>Növbəti</button></div>}</details>;
}

function ShareCode({slug}:{slug:string}){
 const [open,toggle]=useState(false);
 const {data,isError}=useQuery({queryKey:["qr",slug],enabled:open,queryFn:async()=>{
  const QR=(await import("qrcode-terminal/vendor/QRCode/index.js")).default;
  const qr=new QR(0,0);
  qr.addData(new URL("/elan/"+encodeURIComponent(slug),location.origin).href);
  qr.make();
  const n=qr.getModuleCount();
  let path="";
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))path+="M"+x+" "+y+"h1v1h-1z";
  return {path,size:n+8};
 }});
 return <details onToggle={e=>toggle(e.currentTarget.open)} className="border-t pt-3 text-center text-sm"><summary className="cursor-pointer font-semibold">QR kodla paylaş</summary>
 {data?<svg role="img" aria-label="Elanın QR kodu" className="mx-auto mt-3 w-full max-w-64 bg-white" shapeRendering="crispEdges" viewBox={"-4 -4 "+data.size+" "+data.size}><path d={data.path} fill="black"/></svg>:<p>{isError?"QR kod hazırlanmadı":"Hazırlanır…"}</p>}</details>
}

export function ListingActions({listing}:{listing:Listing}){
 const {user}=useAuth(),client=useQueryClient(),{push}=useToast();
 const [busy,setBusy]=useState(false);
 const reply=useQuery({queryKey:["reply",listing.user?.id],enabled:!!listing.user,queryFn:()=>api<{minutes:number|null}>("/api/market/reply/"+listing.user?.id)});
 async function renew(enabled:boolean){
  setBusy(true);
  try{
   await api("/api/market/renew/"+listing.id,{method:"PUT",body:JSON.stringify({enabled})});
   await client.invalidateQueries({queryKey:["listing"]});
   push(enabled?"Bir dəfə avtomatik yenilənəcək":"Avtomatik yenilənmə söndürüldü");
  }catch(e){push((e as Error).message)}finally{setBusy(false)}
 }
 async function reserve(hours:number){
  setBusy(true);
  try{
   await api("/api/market/reserve/"+listing.id,{method:"POST",body:JSON.stringify({hours})});
   await client.invalidateQueries({queryKey:["listing",listing.slug]});
   for(const key of ["home","listings","mine","similar"])void client.invalidateQueries({queryKey:[key]});
   push(hours?"Elan rezerv edildi":"Rezerv ləğv edildi");
  }catch(e){push((e as Error).message)}finally{setBusy(false)}
 }
 return <div className="space-y-3 text-sm">
 {reply.data?.minutes&&<p>Orta ilk cavab · {reply.data.minutes<60?reply.data.minutes+" dəq":(reply.data.minutes/60).toFixed(1)+" saat"} <small>· son 90 gün</small></p>}
 {listing.reservedUntil&&Date.parse(listing.reservedUntil)>Date.now()&&<p className="rounded-xl bg-amber-100 p-3 font-bold text-amber-900">Rezervdə · {new Date(listing.reservedUntil).toLocaleString("az-AZ")} tarixinədək</p>}
 {listing.status==="ACTIVE"&&listing.user?.id===user?.id&&!!user&&<details><summary className="cursor-pointer font-bold">Rezervi idarə et</summary>
 <p className="my-2">Rezerv müddətində yeni qiymət təklifləri dayandırılır.</p><div className="flex flex-wrap gap-2">{[1,6,24,0].map(h=><button key={h} disabled={busy} className="rounded-lg border p-2" onClick={()=>reserve(h)}>{h?h+" saat":"Ləğv et"}</button>)}</div></details>}
 {listing.status==="ACTIVE"&&user?.role==="USER"&&listing.user?.id===user.id&&<label className="flex items-start gap-2 rounded-xl bg-paper p-3">
 <input type="checkbox" disabled={busy} className="mt-1 h-4 w-4 accent-brand-700" checked={!!listing.renewOnce} onChange={e=>renew(e.target.checked)}/><span>Müddət bitəndə bir dəfə yenilə<small className="block">Yalnız pulsuz kateqoriyalarda. Balansdan pul çıxılmır.</small></span></label>}
 <ShareCode slug={listing.slug}/></div>
}

export function Estimate({category,brand,model,storage,condition,apply}:{category:string;brand:string;model:string;storage:string;condition:string;apply:(v:string)=>void}){
 const params=new URLSearchParams({category,brand,model,storage,condition}).toString();
 const [requested,ask]=useState("");
 const {data,isFetching,isError}=useQuery({queryKey:["estimate",params],enabled:requested===params,queryFn:()=>api<{count:number;median:number|null}>("/api/market/estimate?"+params)});
 if(!brand||!model)return null;
 return <div className="py-3 text-sm"><button className="font-semibold text-brand-700" type="button" onClick={()=>ask(params)}>Oxşar elanların qiymətinə bax</button>
 {requested===params&&(isFetching?<p>Hesablanır…</p>:isError?<p>Qiymət alınmadı</p>:data?.median!=null?<div className="mt-2 rounded-lg bg-paper p-3"><p>{data.count} satıcının eyni model və vəziyyətdəki elanlarının median qiyməti · <b>{Number(data.median.toFixed(2))} ₼</b></p><button className="mt-2 font-semibold text-brand-700" type="button" onClick={()=>apply(data.median!.toFixed(2))}>Qiyməti tətbiq et</button></div>:<p>Hesablamaq üçün ən azı 3 başqa satıcının oxşar elanı lazımdır.</p>)}</div>
}

export function Quality({photos,title,description,price,city}:{photos:number;title:string;description:string;price:string;city:string}){
 const steps:[boolean,string,number][]=[[photos>0,"Şəkil əlavə edin",25],[photos>=3,"Ən azı 3 fərqli şəkil seçin",15],[title.trim().length>=10,"Başlığı dəqiqləşdirin",20],[description.trim().length>=60,"Təsviri 60 simvoladək genişləndirin",20],[!!city,"Şəhəri seçin",10],[price!==""&&Number(price)>=0,"Qiyməti yazın",10]];
 const score=steps.reduce((n,[yes,,v])=>n+(yes?v:0),0);
 return <div className="py-3 text-sm"><div className="flex justify-between"><b>Elanın dolğunluğu</b><span>{score}%</span></div><progress className="my-2 w-full accent-emerald-600" max={100} value={score}/><p>{steps.filter(([ok])=>!ok).map(([,hint])=>hint).join(" · ")||"Məlumatlar tamamdır"}</p></div>
}

export function InstallButton(){
 const [event,setEvent]=useState<(Event&{prompt:()=>Promise<void>})|null>(null);
 useEffect(()=>{
  function ready(e:Event){e.preventDefault();setEvent(e as Event&{prompt:()=>Promise<void>})}
  window.addEventListener("beforeinstallprompt",ready);
  return ()=>window.removeEventListener("beforeinstallprompt",ready);
 },[]);
 if(!event)return null;
 return <button type="button" className="rounded-xl bg-brand-700 px-4 py-3 text-sm font-semibold text-white" onClick={()=>{void event.prompt();setEvent(null)}}>Bərdədə.az tətbiqini quraşdır</button>
}
