import { useState,useSyncExternalStore } from "react";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight,BookmarkPlus,Moon,Sun } from "lucide-react";
import { Link,useNavigate } from "react-router-dom";
import { api } from "../api";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { Listing } from "../types";
import { formatPrice } from "../format";
import { conditionLabel } from "../labels";
import { Modal } from "./ui";
import { t } from "../i18n";

export function ThemeSwitch(){
  const [dark,setDark]=useState(document.documentElement.classList.contains("night"));
  return <button type="button" aria-pressed={dark} aria-label={t("Qaranlıq rejim")} className="rounded-full p-2 hover:bg-paper"
    onClick={()=>{
      document.documentElement.classList.toggle("night",!dark);
      setDark(!dark);
      try{localStorage.setItem("alver-theme",dark?"day":"night")}catch{}
    }}>{dark?<Sun size={19}/>:<Moon size={19}/>}</button>;
}

export function SaveSearch({params,category}:{params:URLSearchParams;category:string}){
  const {user}=useAuth();
  const {push}=useToast();
  const navigate=useNavigate();
  const client=useQueryClient();
  const filters:Record<string,string>={};
  for(const key of ["specs","q","alt","seher","rayon","veziyyet","brend","min","max","tarix","sirala"]){
    const value=params.get(key)?.trim();
    if(value) filters[key]=value;
  }
  if(category) filters.kateqoriya=category;
  if(!Object.keys(filters).some(key=>key!=="sirala"))return null;
  return <button type="button" className="mb-4 inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-bold text-brand-800"
    onClick={async()=>{
      if(!user)return navigate("/giris");
      try{
        await api("/api/searches",{method:"POST",body:JSON.stringify(filters)});
        await client.invalidateQueries({queryKey:["searches"]});
        push(t("Axtarış favorilərə əlavə edildi. Bildirişlər aktivdir."));
      }catch(err){push((err as Error).message)}
    }}><BookmarkPlus size={16}/>{t("Axtarışı yadda saxla")}</button>;
}
type Saved={id:string;query:string;enabled:boolean};
function summary(query:string){
  const labels:Record<string,string>={min:"Min ₼",max:"Maks ₼",veziyyet:"Vəziyyət",sirala:"Sıra"};
  const parts:string[]=[];
  new URLSearchParams(query).forEach((v,k)=>{
    if(k==="specs"){try{for(const [name,value] of Object.entries(JSON.parse(v)))parts.push(name+" "+value)}catch{}return}
    parts.push((labels[k]?labels[k]+" ":"")+v);
  });
  return parts.join(" · ");
}
export function SavedSearches(){
  const {push}=useToast();
  const {user}=useAuth();
  const rows=useQuery({queryKey:["searches",user?.id],enabled:!!user,queryFn:()=>api<{items:Saved[]}>("/api/searches")});
  async function change(row:Saved,remove=false){
    try{
      if(remove&&!confirm(t("Axtarış silinsin?")))return;
      await api("/api/searches/"+row.id,remove?{method:"DELETE"}:{method:"PATCH",body:JSON.stringify({enabled:!row.enabled})});
      await rows.refetch();
    }catch(err){push((err as Error).message)}
  }
  return <section className="mb-6 space-y-2 text-sm">
    <h2 className="text-base font-bold">{t("Yadda saxlanmış axtarışlar")}</h2>
    {rows.isError&&<button onClick={()=>rows.refetch()}>Yenidən cəhd et</button>}
    {rows.data?.items.length===0&&<Link className="text-brand-700" to="/axtaris">{t("Axtarış et")} →</Link>}
    {rows.data?.items.map(row=><div key={row.id} className="card flex flex-wrap items-center gap-3 p-3">
      <Link className="flex-1 font-bold" to={"/axtaris?"+row.query}>{summary(row.query)}</Link>
      <button className="rounded-full bg-paper p-2" aria-pressed={row.enabled} onClick={()=>change(row)}>{t(row.enabled?"Bildiriş aktivdir":"Bildiriş bağlıdır")}</button>
      <button className="p-2 text-red-600" onClick={()=>change(row,true)}>{t("Sil")}</button>
    </div>)}
  </section>;
}

let ids:string[]=[];
try{
  const stored=JSON.parse(localStorage.getItem("alver-compare")||"[]");
  if(Array.isArray(stored)) ids=stored.filter(v=>typeof v==="string"&&/^[a-f0-9-]{36}$/.test(v)).slice(0,4);
}catch{}
const listeners=new Set<()=>void>();
function subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn)}}
const useIds=()=>useSyncExternalStore(subscribe,()=>ids);
function update(values:string[]){
  ids=values;
  try{localStorage.setItem("alver-compare",JSON.stringify(ids))}catch{}
  listeners.forEach(fn=>fn());
}
export function CompareButton({id}:{id:string}){
  const values=useIds();
  const checked=values.includes(id);
  const {push}=useToast();
  return <button type="button" aria-label={t("Müqayisə")} title={t("Müqayisə")} aria-pressed={checked}
    className={"absolute bottom-2 right-2 grid h-9 w-9 place-items-center rounded-full shadow "+(checked?"bg-brand-700 text-white":"bg-white/95 text-ink")}
    onClick={event=>{
      event.preventDefault();event.stopPropagation();
      if(checked)update(values.filter(x=>x!==id));
      else if(values.length<4)update([...values,id]);
      else push(t("Ən çox 4 elan seçin"));
    }}><ArrowLeftRight size={17}/></button>;
}
export function CompareTray(){
  const values=useIds();
  const [open,setOpen]=useState(false);
  const {data,isError,isLoading}=useQuery({queryKey:["compare",values],enabled:open&&!!values.length,
    queryFn:()=>api<{items:Listing[]}>("/api/listings/recent?ids="+values.join(","))});
  if(!values.length)return null;
  return <>
    <div className="fixed bottom-24 left-1/2 z-30 flex -translate-x-1/2 items-center whitespace-nowrap rounded-full bg-brand-800 px-3 text-sm font-bold text-white shadow-lg md:bottom-6">
      <button className="p-3" onClick={()=>setOpen(true)}>{t("Müqayisə")} · {values.length}/4</button>
      <button className="p-3" aria-label={t("Təmizlə")} onClick={()=>update([])}>×</button>
    </div>
    {open&&<Modal title={t("Müqayisə")} onClose={()=>setOpen(false)}>
      <div className="flex max-h-[70vh] gap-3 overflow-auto pb-3 text-sm">
        {isError?"Yüklənmədi":isLoading?"…":values.map(id=>{
          const item=data?.items.find(x=>x.id===id);
          return <article key={id} className="w-1/2 min-w-[130px] shrink-0 space-y-2">
            {item?<Link onClick={()=>setOpen(false)} to={"/elan/"+item.slug}>
              <img alt="" className="mb-2 h-24 w-full rounded-xl object-cover" src={item.images?.[0]?.thumbnailUrl}/>
              <b className="line-clamp-2 h-10">{item.title}</b>
              <strong className="block py-2 text-brand-700">{formatPrice(item.price)}</strong>
              {[["Vəziyyət",conditionLabel[item.condition]],["Brend",item.brand],...Object.entries(item.specs||{}),["Şəhər",item.city?.name],["Kateqoriya",item.category?.name]].map(([k,v])=>
                <div key={k} className="border-t py-1"><small className="block text-mist">{t(k!)}</small><span className="block truncate">{v||"—"}</span></div>)}
            </Link>:"Elan aktiv deyil"}
            <button className="block p-1 text-red-600" onClick={()=>{if(values.length===1)setOpen(false);update(values.filter(x=>x!==id))}}>{t("Sil")}</button>
          </article>
        })}
      </div>
    </Modal>}
  </>;
}
