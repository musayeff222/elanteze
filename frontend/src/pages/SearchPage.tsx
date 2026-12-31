import { SaveSearch } from "../components/MarketTools";
import { t } from "../i18n";
import { useQuery } from "@tanstack/react-query";
import { SlidersHorizontal } from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { ListingGrid } from "../components/ListingCard";
import { Seo } from "../components/Seo";
import { Button, Empty, FullSpinner, Pagination, inputClass } from "../components/ui";
import { conditionLabel, dateOptions, sortOptions } from "../labels";
import { Category, City, Listing, PageResult } from "../types";

import {Attributes,keyFor,parseSpecs,useConfig} from "../components/Attributes";
export function SearchPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [draft, setDraft] = useState(params.get("q") || "");
  const [mobileFilters, setMobileFilters] = useState(false);
  useEffect(()=>{
    if(!mobileFilters)return;
    const old=document.body.style.overflow;
    document.body.style.overflow="hidden";
    const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setMobileFilters(false)};
    window.addEventListener("keydown",close);
    return ()=>{document.body.style.overflow=old;window.removeEventListener("keydown",close)};
  },[mobileFilters]);
  const categories = useQuery({ queryKey: ["categories"], queryFn: () => api<{ items: Category[] }>("/api/categories") });
  const cities = useQuery({ queryKey: ["cities"], queryFn: () => api<{ items: City[] }>("/api/cities") });

  const category = slug || params.get("kateqoriya") || "";
  const fields=useConfig(keyFor(category,params.get("alt")||""));
  const queryString = useMemo(() => {
    const search = new URLSearchParams();
    const q = params.get("q");
    if (q) search.set("q", q);
    if (category) search.set("category", category);
    const map: Record<string, string> = {
      specs:"specs",alt: "subcategory",
      seher: "city",
      rayon: "district",
      veziyyet: "condition",
      brend: "brand",
      min: "minPrice",
      max: "maxPrice",
      tarix: "date",
      sirala: "sort",
      sehife: "page",
    };
    Object.entries(map).forEach(([from, to]) => {
      const value = params.get(from);
      if (value) search.set(to, value);
    });
    return search.toString();
  }, [params, category]);

  const segment=new URLSearchParams({category:category||"",city:params.get("seher")||""}).toString();
  const ads=useQuery({queryKey:["banners","search",segment],queryFn:()=>api<{items:{id:string;title:string;link:string|null;imageUrl:string}[]}>("/api/banners?"+segment)});
  const listings = useQuery({
    queryKey: ["listings", queryString],
    queryFn: () => api<PageResult<Listing>>(`/api/listings?${queryString}`),
  });

  useEffect(() => {
    setDraft(params.get("q") || "");
  }, [params.get("q")]);

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === "seher") next.delete("rayon");
    if (key === "kateqoriya") next.delete("alt");
    if(["kateqoriya","alt"].includes(key)){next.delete("specs");next.delete("brend");
    if(key==="alt"&&category==="telefon"&&value)next.set("brend",value==="iphone"?"Apple":value==="samsung"?"Samsung":value==="xiaomi"?"Xiaomi":"");}
    if (key !== "sehife") next.delete("sehife");
    if(key==="kateqoriya" && slug) navigate("/axtaris?"+next.toString()); else setParams(next);
  }

  function onSearch(event: FormEvent) {
    event.preventDefault();
    setParam("q", draft.trim());
    setMobileFilters(false);
  }

  const selectedCity = cities.data?.items.find((item) => item.slug === params.get("seher") || item.id === params.get("seher"));
  const categoryName = categories.data?.items.find((item) => item.slug === category)?.name;

  return (
    <div>
      <Seo title={categoryName || params.get("q") || "Axtarış"} path={slug ? `/kateqoriya/${slug}` : "/axtaris"} />
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">{categoryName || t("Axtarış")}</h1>
          <p className="text-sm text-mist">{listings.data ? `${listings.data.total} elan` : ""}</p>
        </div>
        <Button variant="ghost" className="lg:hidden" type="button" onClick={() => setMobileFilters(true)}>
          <SlidersHorizontal size={16} /> {t("Filter")} {Array.from(params.keys()).filter(k=>!["sehife","sirala","q"].includes(k)).length||""}
        </Button>
      </div>
      {ads.data?.items.map(a=><div key={a.id} className="mb-4">{a.link?<a href={a.link} rel="sponsored noopener noreferrer"><img alt={a.title} src={a.imageUrl} className="max-h-48 w-full rounded-xl object-cover"/></a>:<img alt={a.title} src={a.imageUrl} className="max-h-48 w-full rounded-xl object-cover"/>}</div>)}
      <SaveSearch params={params} category={category}/>
      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <aside className={`${mobileFilters ? "fixed inset-0 z-50 overflow-auto bg-white p-4" : "hidden"} lg:static lg:block lg:bg-transparent lg:p-0`}>
          <form onSubmit={onSearch} className="card space-y-3 p-4 pb-24 lg:pb-4">
            <button type="button" className="float-right lg:hidden" onClick={() => setMobileFilters(false)}>Bağla ×</button>
            <input className={inputClass} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={t("Məhsul, marka və ya xidmət axtar...")} />
            <select className={inputClass} value={params.get("kateqoriya") || category} onChange={(event) => {
              setParam("kateqoriya", event.target.value);
            }}>
              <option value="">{t("Bütün kateqoriyalar")}</option>
              {categories.data?.items.map((item) => (
                <option key={item.id} value={item.slug}>{item.name}</option>
              ))}
            </select>
            {categories.data?.items.find(c=>c.slug===category)?.children?.length ? <select aria-label="Alt kateqoriya" className={inputClass} value={params.get("alt")||""} onChange={event=>setParam("alt",event.target.value)}>
              <option value="">{t("Hamısı")}</option>
              {categories.data.items.find(c=>c.slug===category)?.children?.map(c=><option key={c.id} value={c.slug}>{c.name}</option>)}
            </select>:null}
            <select aria-label="Şəhər" className={inputClass} value={params.get("seher") || ""} onChange={(event) => { setParam("seher", event.target.value); }}>
              <option value="">{t("Bütün şəhərlər")}</option>
              {cities.data?.items.map((item) => (
                <option key={item.id} value={item.slug}>{item.name}</option>
              ))}
            </select>
            <select className={inputClass} value={params.get("rayon") || ""} onChange={(event) => setParam("rayon", event.target.value)}>
              <option value="">{t("Bütün rayonlar")}</option>
              {selectedCity?.districts?.map((item) => (
                <option key={item.id} value={item.slug}>{item.name}</option>
              ))}
            </select>
            <select className={inputClass} value={params.get("veziyyet") || ""} onChange={(event) => setParam("veziyyet", event.target.value)}>
              <option value="">{t("Vəziyyət")}</option>
              {Object.entries(conditionLabel).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            {fields.data?<Attributes filter phone={category==="telefon"} config={fields.data} brand={params.get("brend")||""} specs={parseSpecs(params.get("specs"))} change={(b,s)=>{
              const next=new URLSearchParams(params);next.delete("sehife");
              if(category==="telefon"&&b!==params.get("brend"))next.delete("alt");
              if(b)next.set("brend",b);else next.delete("brend");
              if(Object.keys(s).length)next.set("specs",JSON.stringify(s));else next.delete("specs");setParams(next);
            }}/>:<input className={inputClass} placeholder={t("Brend")} value={params.get("brend") || ""} onChange={(event) => setParam("brend", event.target.value)} />}
            <div className="grid grid-cols-2 gap-2">
              <input className={inputClass} type="number" min={0} placeholder="Min ₼" value={params.get("min") || ""} onChange={(event) => setParam("min", event.target.value)} />
              <input className={inputClass} type="number" min={0} placeholder="Maks ₼" value={params.get("max") || ""} onChange={(event) => setParam("max", event.target.value)} />
            </div>
            <select className={inputClass} value={params.get("tarix") || ""} onChange={(event) => setParam("tarix", event.target.value)}>
              {dateOptions.map((item) => (
                <option key={item.label} value={item.value}>{item.label}</option>
              ))}
            </select>
            <select className={inputClass} value={params.get("sirala") || "en-yeni"} onChange={(event) => setParam("sirala", event.target.value)}>
              {sortOptions.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
            <Button type="submit" className="sticky bottom-3 z-10 w-full shadow-lg lg:static lg:shadow-none">{t("Axtar")}</Button>
            <button
              type="button"
              className="w-full text-sm text-mist"
              onClick={() => {
                setDraft("");
                if(slug) navigate("/axtaris"); else setParams(new URLSearchParams());
                setMobileFilters(false);
              }}
            >
              {t("Filteri təmizlə")}
            </button>
            <Button type="button" variant="ghost" className="w-full lg:hidden" onClick={() => setMobileFilters(false)}>
              {t("Nəticələrə bax")}
            </Button>
          </form>
        </aside>
        <div>
          {listings.isError && <button onClick={() => listings.refetch()}>Axtarış alınmadı. Yenidən cəhd et</button>}
          {listings.isLoading ? <FullSpinner /> : null}
          {listings.data?.suggestion&&<button type="button" onClick={()=>setParam("q",listings.data!.suggestion!)} className="w-full rounded-xl bg-brand-50 p-4 text-left text-brand-800">Bunu nəzərdə tuturdunuz? <b className="underline">{listings.data.suggestion}</b></button>}
          {listings.data && listings.data.items.length === 0 ? <Empty title={t("Elan tapılmadı")} text={t("Filteri dəyişib yenidən yoxlayın.")} /> : null}
          {listings.data ? <ListingGrid items={listings.data.items} /> : null}
          {listings.data ? (
            <Pagination page={listings.data.page} pages={listings.data.pages} onPage={(page) => setParam("sehife", String(page))} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

