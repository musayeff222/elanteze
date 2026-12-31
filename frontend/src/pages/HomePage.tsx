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
      <section className="relative isolate overflow-hidden rounded-[28px] bg-gradient-to-br from-brand-800 via-brand-700 to-brand-600 px-4 py-6 text-white md:px-10 md:py-10">
        <svg aria-hidden="true" className="absolute -right-8 top-0 -z-10 hidden h-full w-2/5 lg:block" viewBox="0 0 420 280">
          <circle cx="235" cy="156" r="147" fill="#ffffff" opacity=".08"/>
          <g transform="rotate(12 240 150)"><rect x="165" y="30" width="168" height="222" rx="22" fill="#ffce57"/>
          <path d="M210 110h80l10 95h-100z" fill="#fff"/><path d="M228 123v-20a22 22 0 0 1 44 0v20" fill="none" stroke="#134b3b" strokeWidth="7" strokeLinecap="round"/></g>
          <g transform="rotate(-12 128 169)"><rect x="76" y="101" width="104" height="150" rx="19" fill="#103e36"/>
          <rect x="84" y="110" width="88" height="121" rx="12" fill="#c2f5de"/><circle cx="128" cy="241" r="4" fill="white"/>
          <path d="m105 174 17 16 29-37" stroke="#167555" strokeWidth="8" fill="none" strokeLinecap="round"/></g>
        </svg>
        <p className="inline-flex items-center gap-2 rounded-full bg-black/15 px-3 py-1 text-sm text-white"><span className="h-2 w-2 rounded-full bg-amber-300"/>{data.cities.find(c=>c.slug===city)?.name || t("Yaxınlıqdakı elanlar")}</p>
        <h1 className="mt-2 max-w-xl text-3xl font-extrabold leading-tight md:text-5xl">{t("Al, sat, yazış. Hamısı bir yerdə.")}</h1>
        <p className="mt-3 hidden max-w-lg text-white/85 sm:block">{t("Telefon, elektronika, avtomobil və ev əşyaları. Satıcı ilə birbaşa mesajlaş.")}</p>
        <form action="/axtaris" className="relative mt-5 flex max-w-xl gap-2 rounded-2xl bg-white p-1.5 shadow-lg">
          <input name="q" aria-label={t("Axtar")} placeholder={t("Məhsul, marka və ya xidmət axtar...")} className="min-w-0 flex-1 rounded-xl bg-white px-3 text-base text-ink outline-none focus:ring-2 focus:ring-amber-400"/>
          {city&&<input name="seher" value={city} type="hidden"/>}
          <button className="rounded-xl bg-brand-800 px-4 py-3 text-sm font-bold text-white">{t("Axtar")}</button>
        </form>
        <Link to="/elan-yerlesdir" className="mt-4 inline-flex rounded-full bg-ambercta px-5 py-3 text-sm font-bold text-ink">
          {t("Elan yerləşdir")}
        </Link>
        <Link to="/magazalar" className="ml-3 inline-block py-3 text-sm font-semibold">{t("Mağazalar")}</Link>
        <Link className="ml-3 inline-block py-3 text-sm font-semibold underline underline-offset-4" to="/axtaris">{t("Bütün elanlar →")}</Link>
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
              <Link key={category.id} to={`/kateqoriya/${category.slug}`} className="card transition-shadow hover:shadow-md flex flex-col items-center gap-2 px-2 py-4 text-center text-sm font-semibold">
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
          {data.cities.map((item) => (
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

