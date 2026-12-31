import {useState, FormEvent} from "react";
import {Link,Navigate} from "react-router-dom";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {api} from "../api";
import {useAuth} from "../context/AuthContext";
import {useToast} from "../context/ToastContext";
import {roleLabel} from "../labels";
import {Role,User} from "../types";
import {DevicePanel,Requests} from "../pages/Market";
import {Button,inputClass} from "../components/ui";

type Policy={reports:boolean;remove:boolean};
type Person=User & {policy?:Policy;email:string;role:Role;reviewOnly:boolean;storePlan:string;storeLimit:number|null;lastSeenAt:string;_count?:{listings:number}};
const roles:Role[]=["MODERATOR","ADMIN","SUPER_ADMIN"];
export function usePermissions(){
 const {user}=useAuth();
 return useQuery({queryKey:["admin-permissions",user?.id],queryFn:()=>api<{canWrite:boolean;admin:boolean;policy:Policy}>("/api/admin/permissions")}).data;
}
function exportPage(items:Person[]){
 const data=[["Ad","Soyad","Mağaza","Elanlar","Status"],...items.map(p=>[p.firstName,p.lastName,p.storeName||"",String(p._count?.listings||0),p.isBlocked?"Blok":"Aktiv"])];
 const rows=data.map(row=>row.map(value=>{
 const clean=value.replace(/[\r\n\t]/g," ").trim();
 return '"'+(/^[=+@-]/.test(clean)?"'":"")+clean.replaceAll('"','""')+'"';
 }).join(";")).join("\r\n");
 const a=document.createElement("a");
 a.href=URL.createObjectURL(new Blob(["\uFEFF",rows],{type:"text/csv;charset=utf-8;"}));
 a.download="alver.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
export function People({view}:{view:"users"|"stores"|"staff"}){
 const {user}=useAuth(),{push}=useToast(),cache=useQueryClient();
 const staff=view==="staff",stores=view==="stores";
 const allowed=user?.role==="SUPER_ADMIN"||(!staff&&user?.role==="ADMIN");
 const [page,setPage]=useState(1),[q,search]=useState(""),[blocked,filter]=useState("");
 const [target,edit]=useState<Person|null>(null),[busy,setBusy]=useState(false);
 const query=useQuery({queryKey:["directory",view,page,q,blocked],enabled:allowed,queryFn:()=>
 api<{items:Person[];total:number;pages:number}>("/api/admin/"+(staff?"staff":"users")+"?page="+page+"&q="+encodeURIComponent(q)+"&blocked="+blocked+"&stores="+Number(stores))});
 if(!allowed)return <Navigate to="/admin" replace/>;
 async function change(e:FormEvent<HTMLFormElement>){
   e.preventDefault();
   const f=new FormData(e.currentTarget),email=String(f.get("email")).trim(),role=f.get("role") as Role;
   if(busy||!confirm(email+" → "+roleLabel[role]+"\nAktiv sessiyalar bağlanacaq. Təsdiqləyirsiniz?"))return;
   setBusy(true);
   try{
    const r=await api<{message:string}>("/api/admin/staff",{method:"POST",body:JSON.stringify({email,previous:target?.role||"USER",role,policy:{reports:f.has("reports"),remove:f.has("remove")},reviewOnly:f.has("reviewOnly")})});
    push(r.message);edit(null);search("");setPage(1);
    await cache.invalidateQueries({queryKey:["directory"]});
    await cache.invalidateQueries({queryKey:["admin-stats"]});
   }catch(err){push((err as Error).message)}finally{setBusy(false)}
 }
 return <div className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-3">
   <h1 className="text-2xl font-bold">{staff?"İdarə heyəti":stores?"Mağazalar":"İstifadəçilər"} <span className="text-mist">{query.data?.total}</span></h1>
   {!staff&&!!query.data?.items.length&&<button className="text-sm font-semibold text-brand-700" onClick={()=>exportPage(query.data.items)}>Bu səhifəni ixrac et · CSV</button>}
   {staff&&<Button onClick={()=>edit({role:"USER",email:""} as Person)}>+ Əməkdaş əlavə et</Button>}
  </div>
  {stores&&<Requests stores/>}
  {staff&&target&&<form key={target.id||"add"} onSubmit={change} className="card grid gap-4 p-5 sm:grid-cols-2">
   <label>E-poçt<input className={inputClass} required type="email" name="email" readOnly={!!target.id} defaultValue={target.email}/></label>
   <label>Rol<select className={inputClass} name="role" defaultValue={target.id?target.role:"MODERATOR"}>
    {roles.map(r=><option key={r} value={r}>{roleLabel[r]}</option>)}
    {target.id&&<option value="USER">Heyətdən çıxar</option>}
   </select></label>
   <label><input type="checkbox" name="reviewOnly" defaultChecked={target.reviewOnly??true}/> Moderator üçün yalnız baxış</label>
   <fieldset className="space-y-2"><legend className="font-medium">Moderatorun əlavə icazələri</legend>
   <label className="block"><input name="reports" type="checkbox" defaultChecked={target.policy?.reports??true}/> Şikayətləri idarə et</label>
   <label className="block"><input name="remove" type="checkbox" defaultChecked={target.policy?.remove??!!target.id}/> Elanları sil</label>
   <small>Yalnız baxış seçildikdə heç bir dəyişiklik mümkün deyil.</small></fieldset>
   <p className="text-sm text-mist">Yeni əməkdaşın təsdiqlənmiş e-poçtu olan şəxsi hesabı olmalıdır. Baş admin bütün rolları idarə edir.</p>
   <div className="flex gap-3"><Button disabled={busy}>Yadda saxla</Button><button type="button" disabled={busy} onClick={()=>edit(null)}>Ləğv et</button></div>
  </form>}
  <div className="flex gap-2"><input type="search" className={inputClass+" min-w-0"} placeholder={staff?"Ad və ya e-poçt":"Ad, mağaza, telefon və ya e-poçt"} value={q} onChange={e=>{search(e.target.value);setPage(1)}}/>
   {!staff&&<select className="rounded-xl border px-2 text-sm" aria-label="Vəziyyət" value={blocked} onChange={e=>{filter(e.target.value);setPage(1)}}><option value="">Hamısı</option><option value="false">Aktiv</option><option value="true">Blok</option></select>}
  </div>
  {query.isError?<button onClick={()=>query.refetch()}>Yüklənmədi · Yenidən cəhd et</button>:query.isLoading?<p>Yüklənir…</p>:!query.data?.items.length?<p>Nəticə yoxdur</p>:null}
  <div className="card divide-y px-4">
   {query.data?.items.map(p=><article className="flex flex-wrap items-center gap-3 py-4 text-sm" key={p.id}>
    <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-50 font-bold text-brand-700">{p.firstName[0]}{p.lastName[0]}</span>
    <div className="min-w-0 flex-1 basis-40 break-words"><strong>{stores?p.storeName:p.firstName+" "+p.lastName}</strong>
    <p className="text-mist">{p.email}</p>{stores&&<p>{p.firstName} {p.lastName} · {p.storePlan} · Limit {p.storeLimit??"∞"}</p>}</div>
    <span>{staff?roleLabel[p.role]+(p.reviewOnly?" · Yalnız baxış":""):p._count?.listings+" elan"}</span>
    {p.isBlocked&&<span className="text-red-600">Blok</span>}
    {staff?p.id===user?.id?<span>Siz</span>:<button className="rounded-xl bg-brand-50 p-2 text-brand-700" disabled={busy} onClick={()=>{edit(p);window.scrollTo(0,0)}}>Rolu dəyiş</button>:
    <Link className="rounded-xl bg-brand-50 p-2 text-brand-700" to={"/admin/istifadeciler/"+p.id}>İdarə et →</Link>}
   </article>)}
  </div>
  <div className="flex justify-center gap-4"><button disabled={page<=1} onClick={()=>setPage(page-1)}>← Əvvəlki</button>{page} / {query.data?.pages||1}<button disabled={page>=(query.data?.pages||1)} onClick={()=>setPage(page+1)}>Növbəti →</button></div>
 </div>
}

export function Security(){
 const {push}=useToast(),[busy,setBusy]=useState(false);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const form=e.currentTarget,f=new FormData(form);
  if(f.get("newPassword")!==f.get("repeat")) return push("Şifrələr uyğun deyil");
  setBusy(true);
  try{const result=await api<{message:string}>("/api/auth/password",{method:"PATCH",body:JSON.stringify({currentPassword:f.get("currentPassword"),newPassword:f.get("newPassword")})});push(result.message);form.reset()}
  catch(err){push((err as Error).message)}finally{setBusy(false)}
 }
 return <div className="max-w-xl space-y-4"><h1 className="text-2xl font-bold">Hesab təhlükəsizliyi</h1>
 <form className="card space-y-4 p-5" onSubmit={submit}>
 {["Cari şifrə","Yeni şifrə","Yeni şifrəni təkrarla"].map((s,i)=><label className="block" key={s}>{s}<input className={inputClass} name={["currentPassword","newPassword","repeat"][i]} type="password" autoComplete={i?"new-password":"current-password"} required minLength={i?8:1}/></label>)}
 <Button disabled={busy}>Şifrəni dəyiş</Button></form><DevicePanel/></div>
}
