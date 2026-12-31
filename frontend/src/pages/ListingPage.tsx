import {SpecTable} from "../components/Attributes";
import {ListingActions} from "../components/Commerce";
import {Storefront,BlockButton,Details} from "./Market";
import { StoreFollow } from "../components/StoreFollow";
import { t } from "../i18n";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Flag, Heart, MapPin, Phone, Share2 } from "lucide-react";
import { useState, useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { ListingGrid } from "../components/ListingCard";
import { Seo } from "../components/Seo";
import { Button, Field, FullSpinner, Pagination, Modal, inputClass } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { formatDate, formatPrice, fullName } from "../format";
import { conditionLabel, reportReasons } from "../labels";
import { Listing } from "../types";

export function ListingPage() {
  const { slug = "" } = useParams();
  const { user } = useAuth();
  const { push } = useToast();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [zoom,setZoom]=useState(false);
  const [photo, setPhoto] = useState(0);
  const [phone, setPhone] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const [reason, setReason] = useState("FAKE");
  const [details, setDetails] = useState("");
  const [amount, setAmount] = useState("");
  const [offerText, setOfferText] = useState("");
  const [savingRating,setSavingRating]=useState(false);
  const [rating, setRating] = useState(0);

  const query = useQuery({
    queryKey: ["listing", slug],
    queryFn: () => api<{ listing: Listing }>(`/api/listings/${slug}`),
  });
  const similar = useQuery({
    queryKey: ["similar", slug],
    queryFn: () => api<{ items: Listing[] }>(`/api/listings/${slug}/similar`),
  });

  useEffect(()=>{setZoom(false);setRating(0);setPhone("");setPhoto(0);setReportOpen(false);setAmount("");setOfferText("");setOfferOpen(false)},[slug,user?.id]);
  useEffect(()=>{
    const item=query.data?.listing;
    if (!item || item.status!=="ACTIVE") return;
    try {
      const seen:string[]=JSON.parse(localStorage.getItem("alver_seen")||"[]");
      localStorage.setItem("alver_seen",JSON.stringify([item.id,...seen.filter(i=>i!==item.id)].slice(0,8)));
    } catch {}
  },[query.data?.listing.id]);
  if (query.isLoading) return <FullSpinner />;
  if (query.isError || !query.data) return <p>Elan tapılmadı.</p>;
  const listing = query.data.listing;
  const images = listing.images || [];
  const active = images[photo] || images[0];

  async function favorite() {
    if (!user) return navigate("/giris");
    try {
      if (listing.isFavorite) await api(`/api/favorites/${listing.id}`, { method: "DELETE" });
      else await api(`/api/favorites/${listing.id}`, { method: "POST" });
      await query.refetch();
    } catch (error) {
      push(error instanceof Error ? error.message : "Alınmadı");
    }
  }

  async function message() {
    if (!user) return navigate(`/giris?next=/elan/${listing.slug}`);
    try {
      const data = await api<{ conversationId: string }>("/api/conversations", { method: "POST", body: JSON.stringify({ listingId: listing.id }) });
      navigate(`/mesajlar/${data.conversationId}`);
    } catch (error) {
      push(error instanceof Error ? error.message : "Mesaj açılmadı");
    }
  }

  async function revealPhone() {
    if (!user) return navigate("/giris");
    try {
      const data = await api<{ phone: string }>(`/api/listings/${listing.id}/phone`, { method: "POST" });
      setPhone(data.phone);
    } catch (error) {
      push(error instanceof Error ? error.message : "Nömrə açılmadı");
    }
  }

  async function share() {
    const url = window.location.origin+window.location.pathname;
    if (navigator.share) await navigator.share({ title: listing.title, url }).catch(() => undefined);
    else {
      await navigator.clipboard.writeText(url);
      push("Link kopyalandı");
    }
  }

  async function sendReport() {
    try {
      await api("/api/reports", { method: "POST", body: JSON.stringify({ listingId: listing.id, reason, details }) });
      void client.invalidateQueries({queryKey:["reports-mine"]});
      setReportOpen(false);
      push("Şikayət qəbul edildi");
    } catch (error) {
      push(error instanceof Error ? error.message : "Şikayət göndərilmədi");
    }
  }

  async function sendOffer() {
    try {
      await api("/api/offers", { method: "POST", body: JSON.stringify({ listingId: listing.id, amount: Number(amount), message: offerText }) });
      setOfferOpen(false);
      push("Təklif göndərildi");
    } catch (error) {
      push(error instanceof Error ? error.message : "Təklif göndərilmədi");
    }
  }

  async function sendReview() {
    if (!listing.user || !rating || savingRating) return;
    setSavingRating(true);
    try {
      await api("/api/reviews", {
        method: "POST",
        body: JSON.stringify({ listingId: listing.id, revieweeId: listing.user.id, rating }),
      });
      push(t("Bal yadda saxlanıldı"));
      client.invalidateQueries({queryKey:["listing",slug]});
      client.invalidateQueries({queryKey:["seller",listing.user.id]});
    } catch (error) {
      push(error instanceof Error ? error.message : t("Xəta"));
    } finally { setSavingRating(false); }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Seo title={listing.title} description={listing.description?.slice(0, 160)} image={active?.url} path={`/elan/${listing.slug}`} />
      <div className="space-y-4">
        <div className="card overflow-hidden">
          <div className="relative aspect-[4/3] bg-brand-50">
            {active&&<button className="absolute inset-0 cursor-zoom-in" onClick={()=>setZoom(true)} aria-label="Şəkli böyüt"><span className="absolute bottom-3 right-3 rounded-full bg-black/65 px-3 py-1 text-xs text-white">{photo+1} / {images.length}　⤢</span></button>}
            {zoom&&active&&<dialog className="m-auto w-full max-w-5xl rounded-2xl bg-black p-0 text-white backdrop:bg-black/75" ref={d=>{if(d&&!d.open)d.showModal()}} onClose={()=>setZoom(false)}>
              <img alt={listing.title} src={active.url} className="max-h-[76vh] w-full object-contain"/>
              <div className="flex items-center justify-between p-3"><button className="p-3" onClick={()=>setPhoto((photo+images.length-1)%images.length)}>←</button><button className="p-3" onClick={()=>setZoom(false)}>{photo+1}/{images.length} · {t("Bağla")} ×</button><button className="p-3" onClick={()=>setPhoto((photo+1)%images.length)}>→</button></div>
            </dialog>}
            {active ? <img src={active.url} alt={listing.title} className="h-full w-full object-contain" /> : null}
          </div>
          {images.length > 1 ? (
            <div className="flex gap-2 overflow-x-auto p-3">
              {images.map((image, index) => (
                <button key={image.url} type="button" onClick={() => setPhoto(index)} className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border ${index === photo ? "border-brand-700" : "border-transparent"}`}>
                  <img src={image.thumbnailUrl} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          ) : null}
          {listing.videos?.[0] ? <video className="w-full" controls src={listing.videos[0].url} /> : null}
        </div>
        <div className="card space-y-3 p-5">
          <div className="text-3xl font-extrabold text-brand-800">{formatPrice(listing.price)}</div>
          <h1 className="text-2xl font-bold">{listing.title}</h1><SpecTable values={listing.specs||{}}/>
          <div className="flex flex-wrap gap-3 text-sm text-mist">
            <span className="inline-flex items-center gap-1"><MapPin size={14} /> {listing.city?.name}{listing.district ? `, ${listing.district.name}` : ""}</span>
            <span>{formatDate(listing.createdAt)}</span>
            <span className="inline-flex items-center gap-1"><Eye size={14} /> {listing.viewCount} baxış</span>
          </div>
          <Details listing={listing}/>
          <p className="whitespace-pre-wrap text-sm leading-6">{listing.description}</p>
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            <Info label={t("Vəziyyət")} value={conditionLabel[listing.condition]} />
            <Info label={t("Kateqoriya")} value={[listing.category?.name, listing.subcategory?.name].filter(Boolean).join(" / ")} />
            {listing.brand ? <Info label={t("Brend")} value={listing.brand} /> : null}
          </div>
        </div>
        {user && listing.user && user.id !== listing.user.id ? (
          <div className="card space-y-3 p-5">
            <h2 className="font-bold">{t("Satıcını qiymətləndir")}</h2>
            <p className="text-sm text-mist">{t("Bu elan üzrə satıcıya mesaj göndərdikdən sonra bal verə bilərsiniz.")}</p>
            <div className="flex flex-wrap items-center">
              {[1,2,3,4,5].map(value=><button key={value} type="button" aria-label={value+" / 5"}
                aria-pressed={rating===value} disabled={savingRating}
                className={"h-11 w-11 rounded-lg text-3xl "+(value<=rating?"text-amber-500":"text-gray-300")}
                onClick={()=>setRating(value)}>★</button>)}
            </div>
            <Button type="button" disabled={!rating||savingRating} onClick={sendReview}>{t("Bal ver")}</Button>
          </div>
        ) : null}
        <section>
          <h2 className="mb-3 text-xl font-bold">{t("Oxşar elanlar")}</h2>
          <ListingGrid items={similar.data?.items || []} />
        </section>
      </div>
      <aside className="space-y-3 lg:sticky lg:top-28 lg:self-start">
        <div className="card space-y-3 p-4">
          <Button className="w-full" type="button" onClick={message}>{t("Mesaj yaz")}</Button>
          <Button className="w-full" variant="ghost" type="button" onClick={revealPhone}>
            <Phone size={16} /> {phone || t("Telefonu göstər")}
          </Button>
          {phone ? <a className="block text-center text-sm font-semibold" href={`tel:${phone}`}>{phone}</a> : <p className="text-center text-sm text-mist">{listing.phoneMasked}</p>}
          <ListingActions listing={listing}/>
          <Button disabled={!!listing.reservedUntil&&Date.parse(listing.reservedUntil)>Date.now()} className="w-full" variant="soft" type="button" onClick={() => (user ? setOfferOpen(true) : navigate("/giris"))}>{t("Təklif et")}</Button>
          <div className="grid grid-cols-3 gap-2">
            <Button variant="ghost" type="button" onClick={favorite}><Heart size={16} className={listing.isFavorite ? "fill-red-500 text-red-500" : ""} /> {t("Favori")}</Button>
            <Button variant="ghost" type="button" onClick={share}><Share2 size={16} /> {t("Paylaş")}</Button>
            <Button variant="ghost" type="button" onClick={() => (user ? setReportOpen(true) : navigate("/giris"))}><Flag size={16} /> {t("Şikayət")}</Button>
          </div>
        </div>
        {listing.user ? (
          <Link to={`/istifadeci/${listing.user.id}`} className="card block p-4">
            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 place-items-center overflow-hidden rounded-full bg-brand-50 font-bold text-brand-800">
                {listing.user.avatarUrl ? <img src={listing.user.avatarUrl} alt="" className="h-full w-full object-cover" /> : listing.user.firstName.slice(0, 1)}
              </span>
              <div>
                <div className="font-bold">{listing.user.storeName||fullName(listing.user)}</div>
                {listing.user.trustedSeller && <span className="text-xs font-bold text-brand-700">✓ Etibarlı satıcı</span>}
                <div className="text-sm font-semibold text-brand-700">{t("Digər elanlara bax →")}</div>
                <div className="text-sm text-mist">{listing.user.isOnline ? "Onlayn" : "Satıcı"} · {listing.user.rating || 0} / 5</div>
                <div className="text-xs text-mist">{listing.user.activeListings || 0} aktiv elan · {listing.user.reviewCount || 0} {t("səs")}</div>
              </div>
            </div>
          </Link>
        ) : null}
      </aside>
      {reportOpen ? (
        <Modal title="Şikayət et" onClose={() => setReportOpen(false)}>
          <div className="space-y-3">
            <Field label="Səbəb">
              <select className={inputClass} value={reason} onChange={(event) => setReason(event.target.value)}>
                {reportReasons.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </Field>
            <Field label="Əlavə qeyd">
              <textarea className={inputClass} rows={4} value={details} onChange={(event) => setDetails(event.target.value)} />
            </Field>
            <Button type="button" onClick={sendReport}>Göndər</Button>
          </div>
        </Modal>
      ) : null}
      {offerOpen ? (
        <Modal title={t("Təklif et")} onClose={() => setOfferOpen(false)}>
          <div className="space-y-3">
            {listing.price>1&&<div className="flex flex-wrap gap-2" aria-label="Hazır məbləğlər">{[...new Set([.8,.9,.95].map(f=>Math.round(listing.price*f)))].filter(v=>v>=1&&v<listing.price).map(v=><button key={v} type="button" aria-pressed={amount===String(v)} onClick={()=>setAmount(String(v))} className="spec-choice">{v} ₼</button>)}</div>}
            <Field label="Məbləğ (AZN)"><input className={inputClass} type="number" min={1} value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
            <Field label="Mesaj"><textarea className={inputClass} rows={3} value={offerText} onChange={(event) => setOfferText(event.target.value)} /></Field>
            <Button type="button" onClick={sendOffer}>Təklifi göndər</Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-paper px-3 py-2">
      <div className="text-xs text-mist">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}

export function SellerPage() {
  const { id:direct,handle } = useParams();
  const lookup=useQuery({queryKey:["shop-slug",handle],enabled:!!handle,queryFn:()=>api<{id:string}>("/api/market/slug/"+handle)});
  const id=direct||lookup.data?.id||"";
  const [category,setCategory]=useState("");
  const categories=useQuery({queryKey:["shop-categories",id],enabled:!!id,queryFn:()=>api<{name:string;slug:string}[]>("/api/market/categories/"+id)});
  const [tab, setTab] = useState<"ACTIVE" | "SOLD">("ACTIVE");
  const [page,setPage]=useState(1);
  useEffect(()=>setPage(1),[tab,id,category]);
  useEffect(()=>setCategory(""),[id]);
  const profile = useQuery({ enabled:!!id,queryKey: ["seller", id], queryFn: () => api<{ user: Listing["user"] }>(`/api/users/${id}`) });
  const listings = useQuery({
    enabled:!!id,queryKey: ["seller-listings", id, tab,page,category],
    queryFn: () => api<{ items: Listing[]; pages:number }>(`/api/users/${id}/listings?status=${tab}&page=${page}&category=${encodeURIComponent(category)}`),
  });
  if (lookup.isLoading||profile.isLoading) return <FullSpinner />;
  if (!profile.data?.user) return <p>İstifadəçi tapılmadı.</p>;
  const seller = profile.data.user;
  return (
    <div className="space-y-6">
      {seller.storeName&&<Storefront id={id}/>}
      <Seo title={seller.storeName||fullName(seller)} path={handle?"/magaza/"+handle:`/istifadeci/${id}`} />
      <div className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
        <span className="grid h-20 w-20 place-items-center overflow-hidden rounded-full bg-brand-50 text-2xl font-bold">
          {seller.avatarUrl ? <img src={seller.avatarUrl} alt="" className="h-full w-full object-cover" /> : seller.firstName.slice(0, 1)}
        </span>
        <div>
          <h1 className="text-2xl font-extrabold">{seller.storeName||fullName(seller)}</h1>
          {seller.storeName && <><p>Mağaza · {fullName(seller)}</p><StoreFollow key={id} id={id}/></>}
          {seller.trustedSeller && <span className="font-bold text-brand-700">✓ Etibarlı satıcı</span>}
          <BlockButton id={id}/>
          <p className="text-sm text-mist">{seller.bio}</p>
          <p className="mt-1 text-sm">{seller.city?.name} · üzv: {formatDate(seller.createdAt)} · reytinq {seller.rating || 0} ({seller.reviewCount || 0})</p>
          <p className="text-sm text-mist">{seller.activeListings || 0} aktiv elan · {seller.soldListings || 0} satılıb · {seller.isOnline ? "onlayn" : "oflayn"}</p>
        </div>
      </div>
      <div className="flex gap-2">
        <Button variant={tab === "ACTIVE" ? "primary" : "ghost"} type="button" onClick={() => setTab("ACTIVE")}>{t("Aktiv elanlar")}</Button>
        <Button variant={tab === "SOLD" ? "primary" : "ghost"} type="button" onClick={() => setTab("SOLD")}>{t("Satılmış elanlar")}</Button>
      </div>
      {seller.storeName&&!!categories.data?.length&&<div className="flex flex-wrap gap-2">{[{slug:"",name:t("Hamısı")},...categories.data].map(c=><button key={c.slug} className={"rounded-full px-4 py-2 text-sm font-semibold "+(category===c.slug?"bg-brand-700 text-white":"bg-paper")} onClick={()=>setCategory(c.slug)}>{c.name}</button>)}</div>}
      <ListingGrid items={listings.data?.items || []} />
      {listings.data && <Pagination page={page} pages={listings.data.pages} onPage={setPage}/> }

    </div>
  );
}

