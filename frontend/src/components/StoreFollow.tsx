import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { t } from "../i18n";
import { Button } from "./ui";

export function StoreFollow({id}:{id:string}) {
  const {user}=useAuth();
  const {push}=useToast();
  const client=useQueryClient();
  const path="/api/stores/"+id;
  const key=["store",id,user?.id];
  const {data}=useQuery({queryKey:key, queryFn:()=>api<{count:number;following:boolean}>(path),retry:false});
  const toggle=useMutation({
    mutationFn:(following:boolean)=>api(path+"/follow",{method:following?"DELETE":"PUT"}),
    onError:(err)=>push(err.message),
    onSettled:async()=>{
      await Promise.all([client.invalidateQueries({queryKey:key}),client.invalidateQueries({queryKey:["following"]}),
        client.invalidateQueries({queryKey:["seller",id]})]);
    },
  });
  if(!data) return null;
  return <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
    <strong>{data.count} {t("izləyici")}</strong>
    {!user ? <Link className="font-bold text-brand-700" to="/giris">{t("Mağazanı izlə")}</Link> :
      user.id!==id && <Button type="button" variant={data.following?"ghost":"primary"} disabled={toggle.isPending}
        onClick={()=>toggle.mutate(data.following)}>{t(data.following?"İzləmədən çıx":"Mağazanı izlə")}</Button>}
  </div>;
}

export function FollowedStores(){
  const {user}=useAuth();
  const {data,isError}=useQuery({queryKey:["following",user?.id],enabled:!!user,
    queryFn:()=>api<{items:{id:string;storeName:string;avatarUrl:string|null}[]}>("/api/stores")});
  return <section className="mb-6">
    <h2 className="mb-2 font-bold">{t("İzlədiyim mağazalar")}</h2>
    {isError && <p>{t("Mağazalar yüklənmədi")}</p>}
    {data?.items.length===0 && <p className="text-sm text-mist">{t("Hələ mağaza izləmirsiniz")}</p>}
    <div className="flex flex-wrap gap-2">{data?.items.map(store=>
      <Link key={store.id} className="card inline-flex max-w-full items-center gap-2 px-4 py-2 font-semibold hover:text-brand-700" to={"/istifadeci/"+store.id}>
        {store.avatarUrl && <img src={store.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover"/>}
        <span className="truncate">{store.storeName}</span> →
      </Link>)}</div>
  </section>;
}
