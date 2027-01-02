import { MapPin, Search } from "lucide-react";
import { t } from "../i18n";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { ListingGrid } from "../components/ListingCard";
import { Seo } from "../components/Seo";
import { FullSpinner } from "../components/ui";
import { categoryIcon } from "../labels";
import { Category, City, Listing } from "../types";

type HomeData = {
  hidden:string[];
  latest: Listing[];
  popular: Listing[];
  recommended: Listing[];
  premium: Listing[];
  cityListings: Listing[];
  cities: City[];
  categories: Category[];
};

type Banner = { id: string; title: string; imageUrl: string; link?: string | null };

export function HomePage() {
  const [seen,setSeen]=useState<string[]>(()=>{
    try {const v=JSON.parse(localStorage.getItem("alver_seen")||"[]");return Array.isArray(v)?v.slice(0,8):[]} catch{return []}
  });
  const recent=useQuery({queryKey:["recent",seen],enabled:seen.length>0,queryFn:()=>api<{items:Listing[]}>("/api/listings/recent?ids="+encodeURIComponent(seen.join(",")))});
  const [city, setCity] = useState(localStorage.getItem("alver_city") || "");
  const query = useQuery({
    queryKey: ["home", city],
    queryFn: () => api<HomeData>(`/api/home${city ? `?city=${city}` : ""}`),
  });
  const banners = useQuery({
    queryKey: ["banners",city],
    queryFn: () => api<{ items: Banner[] }>("/api/banners?city="+encodeURIComponent(city)),
  });

  function chooseCity(slug: string) {
    setCity(slug);
    localStorage.setItem("alver_city", slug);
  }

  if (query.isLoading) return <FullSpinner />;
  if (query.isError || !query.data) return <p>Ana səhifə yüklənmədi. Serverin işlədiyini yoxlayın.</p>;
  const data = query.data;

  return (
    <div className="space-y-6 md:space-y-10">
      <Seo />
      <section className="bd-hero">
        <img className="bd-landscape" src="/berde.svg" alt="" />
        <Link className="bd-local" to="/axtaris?seher=berde">
          <MapPin size={16}/>{t("Bərdə elanları")}
        </Link>
        <h1>{t("Axtardığın hər şey")} <strong>{t("Bərdədə!")}</strong></h1>
        <form action="/axtaris" role="search">
          <Search size={20} aria-hidden="true"/>
          <input name="q" aria-label={t("Axtar")} placeholder={t("Məhsul, marka və ya xidmət axtar...")}/>
          {city && <input name="seher" value={city} type="hidden"/>}
          <button>{t("Axtar")}</button>
        </form>
        <div className="bd-actions">
          <Link to="/elan-yerlesdir">＋ {t("Elan yerləşdir")}</Link>
          <Link to="/magazalar">{t("Mağazalar")}</Link>
          <Link to="/axtaris">{t("Bütün elanlar →")}</Link>
        </div>
      </section>

      {!data.hidden?.includes("banners")&&banners.data?.items?.length ? (
        <section className="grid gap-3 md:grid-cols-2">
          {banners.data.items.map((banner) => {
            const card = (
              <img src={banner.imageUrl} alt={banner.title} className="h-36 w-full rounded-3xl object-cover md:h-44" />
            );
            return banner.link ? (
              <a key={banner.id} href={banner.link} className="block overflow-hidden rounded-3xl">
                {card}
              </a>
            ) : (
              <div key={banner.id}>{card}</div>
            );
          })}
        </section>
      ) : null}

      <section hidden={data.hidden?.includes("categories")}>
        <h2 className="mb-4 text-xl font-bold">{t("Kateqoriyalar")}</h2>
        <div className="grid grid-cols-2 gap-3 min-[375px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-6">
          {data.categories.map((category) => {
            const Icon = categoryIcon(category.icon);
            return (
              <Link key={category.id} to={`/kateqoriya/${category.slug}`} className="bd-category card transition-shadow hover:shadow-md flex flex-col items-center gap-2 px-2 py-4 text-center text-sm font-semibold">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
                  <Icon size={22} />
                </span>
                {category.name}
                <span className="text-xs font-medium text-mist">{category.count || 0} elan</span>
              </Link>
            );
          })}
        </div>
      </section>

      {!data.hidden?.includes("premium")&&!!data.premium?.length && <div className="rounded-3xl border border-amber-400/40 bg-amber-400/5 p-3 sm:p-5"><Section title={t("Premium elanlar")} items={data.premium}/></div>}
      {!data.hidden?.includes("recommended")&&<Section title={t("Tövsiyə olunan elanlar")} items={data.recommended.filter(i=>i.promotion!=="PREMIUM")} />}
      {!data.hidden?.includes("latest")&&<Section title={t("Son elanlar")} items={data.latest} />}
      {!data.hidden?.includes("popular")&&<Section title={t("Populyar elanlar")} items={data.popular} />}
      {!data.hidden?.includes("recent")&&seen.length>0 && recent.data?.items.length ? <div>
        <button type="button" className="float-right py-1 text-sm text-brand-700" onClick={()=>{localStorage.removeItem("alver_seen");setSeen([])}}>{t("Tarixçəni sil")}</button>
        <Section title={t("Son baxdıqların")} items={recent.data.items}/>
      </div>:null}

      <section hidden={data.hidden?.includes("cities")}>
        <h2 className="mb-4 text-xl font-bold">{t("Şəhərlərə görə elanlar")}</h2>
        <div className="mb-4 flex gap-2 overflow-x-auto">
          <button type="button" onClick={() => chooseCity("")} className={`rounded-full px-3 py-1.5 text-sm ${city === "" ? "bg-brand-700 text-white" : "bg-white"}`}>
            {t("Hamısı")}
          </button>
          {[...data.cities].sort((a,b)=>Number(b.slug==="berde")-Number(a.slug==="berde")).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => chooseCity(item.slug)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${city === item.slug ? "bg-brand-700 text-white" : "bg-white"}`}
            >
              {item.name} · {item.count || 0}
            </button>
          ))}
        </div>
        {city && data.cityListings.length === 0 ? <p className="text-sm text-mist">Bu şəhərdə hələ elan yoxdur.</p> : null}
        {city ? <ListingGrid items={data.cityListings} /> : <ListingGrid items={data.latest} />}
      </section>
    </div>
  );
}

function Section({ title, items }: { title: string; items: Listing[] }) {
  if (!items.length) return null;
  return (
    <section>
      <h2 className="mb-4 text-xl font-bold">{title}</h2>
      <ListingGrid items={items} />
    </section>
  );
}

