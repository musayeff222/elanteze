import {AccountExtras,root} from "./Market";
import {
  ArrowUpRight,
  Bell,
  Camera,
  Check,
  ChevronRight,
  Eye,
  Heart,
  Image as Photo,
  LayoutGrid,
  LockKeyhole,
  Mail,
  MapPin,
  MessageCircle,
  PackageOpen,
  Pencil,
  Phone,
  Plus,
  Tag,
  Trash2,
  UserRound,
  WalletCards,
} from "lucide-react";
import { SavedSearches } from "../components/MarketTools";
import { FollowedStores } from "../components/StoreFollow";
import { t } from "../i18n";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, uploadFile } from "../api";
import { ListingGrid } from "../components/ListingCard";
import { Seo } from "../components/Seo";
import { Button, Empty, Field, FullSpinner, inputClass } from "../components/ui";
import { useSettings } from "../context/SettingsContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { formatDate, formatPrice } from "../format";
import { statusLabel } from "../labels";
import { AppNotification, City, Listing } from "../types";

export function FavoritesPage() {
  const query = useQuery({ queryKey: ["favorites"], queryFn: () => api<{ items: Listing[] }>("/api/favorites") });
  if (query.isLoading) return <FullSpinner />;
  return (
    <div>
      <Seo title={t("Favorilər")} />
      <h1 className="mb-4 text-2xl font-extrabold">{t("Favorilər")}</h1>
      <SavedSearches />
      <FollowedStores />
      {query.data?.items.length ? (
        <ListingGrid items={query.data.items} onChange={() => query.refetch()} />
      ) : (
        <Empty title="Favori elan yoxdur" />
      )}
    </div>
  );
}

export function NotificationsPage() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["notifications"],
    refetchInterval: 30000,
    queryFn: () => api<{ items: AppNotification[] }>("/api/notifications"),
  });

  async function read(id: string, link?: string | null) {
    await api(`/api/notifications/${id}/read`, { method: "PATCH" });
    client.invalidateQueries({ queryKey: ["notifications"] });
    if (link) window.location.href = link;
  }

  return (
    <div>
      <Seo title={t("Bildirişlər")} />
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">{t("Bildirişlər")}</h1>
        <Button
          variant="ghost"
          type="button"
          onClick={async () => {
            await api("/api/notifications/read-all", { method: "POST" });
            query.refetch();
          }}
        >
          Hamısını oxu
        </Button>
      </div>
      <div className="space-y-2">
        {(query.data?.items || []).length === 0 ? <Empty title="Bildiriş yoxdur" /> : null}
        {query.data?.items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => read(item.id, item.link)}
            className={`card block w-full px-4 py-3 text-left ${item.isRead ? "opacity-70" : ""}`}
          >
            <div className="font-semibold">{item.title}</div>
            <p className="text-sm">{item.body}</p>
            <p className="text-xs text-mist">{formatDate(item.createdAt)}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

export function AccountPage() {
  const { settings } = useSettings();
  const [params, setParams] = useSearchParams();
  const selected = params.get("tab") || "elanlar";
  const tab = ["elanlar", "profil", "teklifler"].includes(selected) ? selected : "elanlar";
  const [filter, setFilter] = useState("");
  const [incoming, setIncoming] = useState(params.get("side")!=="sent");
  useEffect(()=>setIncoming(params.get("side")!=="sent"),[params]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const { user, refreshUser } = useAuth();
  const { push } = useToast();
  const client = useQueryClient();
  const listings = useQuery({
    queryKey: ["mine"],
    queryFn: () => api<{ items: Listing[] }>("/api/listings/mine"),
  });
  const cities = useQuery({ queryKey: ["cities"], queryFn: () => api<{ items: City[] }>("/api/cities") });
  type Offer = {
    sellerTurn:boolean;revision:number;rounds:number[];
    id: string;
    amount: number;
    status: string;
    message?: string | null;
    listing: { title: string; slug: string };
    buyer?: { firstName: string; lastName: string };
  };
  const offers = useQuery({
    queryKey: ["offers"],refetchInterval:15000,
    queryFn: () => api<{sent: Offer[]; received: Offer[]}>("/api/offers"),
  });
  const [firstName, setFirstName] = useState(user?.firstName || "");
  const [lastName, setLastName] = useState(user?.lastName || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [cityId, setCityId] = useState(user?.cityId || "");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  useEffect(() => {
    setFirstName(user?.firstName || "");
    setLastName(user?.lastName || "");
    setBio(user?.bio || "");
    setCityId(user?.cityId || "");
  }, [user?.id, user?.firstName, user?.lastName, user?.cityId, user?.bio]);

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await api("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ firstName, lastName, bio, cityId: cityId || null }),
      });
      await refreshUser();
      push("Profil yeniləndi");
    } catch (error) {
      push(error instanceof Error ? error.message : "Saxlanmadı");
    } finally {
      setSaving(false);
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    try {
      const data = await api<{ message: string }>("/api/auth/password", {
        method: "PATCH",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      push(data.message);
      setCurrentPassword("");
      setNewPassword("");
    } catch (error) {
      push(error instanceof Error ? error.message : "Şifrə dəyişmədi");
    }
  }

  async function uploadAvatar(file: File) {
    setUploading(true);
    try {
      const uploaded = await uploadFile("/api/uploads/image", file);
      await api("/api/auth/me", { method: "PATCH", body: JSON.stringify({ avatarUrl: uploaded.url }) });
      await refreshUser();
      push(t("Şəkil yeniləndi"));
    } catch (e) {
      push((e as Error).message);
    } finally {
      setUploading(false);
    }
  }
  async function manage(item: Listing, sold: boolean) {
    if (!confirm(sold ? "Elan satılmış kimi qeyd edilsin?" : "Elan silinsin?")) return;
    try {
      await api("/api/listings/" + item.id + (sold ? "/sold" : ""), { method: sold ? "POST" : "DELETE" });
      setFilter("");
      await listings.refetch();
    } catch (e) {
      push((e as Error).message);
    }
  }
  async function answer(offer: Offer, status: string) {
    const id=offer.id, revision=offer.revision;
    let amount:number|undefined;
    if(status==="COUNTER"){
      const raw=prompt("Qarşı təklifiniz (₼)");
      if(!raw)return;
      amount=Number(raw.replace(",","."));
      if(!Number.isFinite(amount)||amount<=0)return push("Qiyməti yoxlayın");
    }
    try {
      await api("/api/offers/" + id, { method: "PATCH", body: JSON.stringify({ status,revision,amount }) });
      await client.invalidateQueries({ queryKey: ["offers"] });
    } catch (e) {
      push((e as Error).message);
    }
  }
  const all = listings.data?.items || [];
  const visible = filter ? all.filter((l) => l.status === filter) : all;
  const tabs = [
    { key: "elanlar", title: "Elanlarım", icon: LayoutGrid },
    { key: "teklifler", title: "Təkliflər", icon: Tag },
    { key: "profil", title: "Profil", icon: UserRound },
  ];
  const received = offers.data?.received || [],
    sent = offers.data?.sent || [];
  const waiting = received.filter((o) => o.status === "PENDING").length;
  const summary = [
    { label: "Aktiv elan", value: all.filter((l) => l.status === "ACTIVE").length, icon: LayoutGrid },
    { label: "Baxış", value: all.reduce((n, l) => n + l.viewCount, 0), icon: Eye },
    { label: "Favori", value: all.reduce((n, l) => n + (l._count?.favorites || 0), 0), icon: Heart },
  ];
  return (
    <div className="account">
      <Seo title={t("Hesabım")} />
      <section className="account-cover">
        <div className="account-identity">
          <label className="account-photo">
            {user?.avatarUrl ? (
              <img alt="" src={user.avatarUrl} />
            ) : (
              ((user?.firstName[0] || "") + (user?.lastName[0] || "")).toLocaleUpperCase("az")
            )}
            <span>{uploading ? "…" : <Camera size={15} />}</span>
            <input
              type="file"
              aria-label={t("Profil şəkli")}
              disabled={uploading || saving}
              accept="image/jpeg,image/png,image/webp"
              className="absolute inset-0 w-full cursor-pointer opacity-0"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void uploadAvatar(file);
              }}
            />
          </label>
          <div className="min-w-0">
            <h1 className="line-clamp-2 text-xl font-extrabold tracking-tight md:text-2xl">
              {user?.firstName} {user?.lastName}
            </h1>
            <p className="my-1 flex items-center gap-1 text-xs text-emerald-100">
              {user?.city?.name && (
                <>
                  <MapPin size={13} />
                  {user.city.name} ·{" "}
                </>
              )}
              {t("Üzv")} · {formatDate(user?.createdAt)}
            </p>
            <Link to={"/istifadeci/" + user?.id} className="inline-flex items-center gap-1 text-sm font-semibold">
              {t("Profilə bax")} <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
        <div className="account-stats">
          {summary.map(({ label, value, icon: Icon }) => (
            <div key={label}>
              <b>{listings.data ? value.toLocaleString("az-AZ") : "–"}</b>
              <span>
                <Icon size={14} />
                {t(label)}
              </span>
            </div>
          ))}
        </div>
      </section>
      <div className="account-body">
        <nav className="account-nav card" aria-label={t("Hesabım")}>
          {tabs.map(({ key, title, icon: Icon }) => (
            <button
              key={key}
              aria-current={key === tab ? "page" : undefined}
              onClick={() => setParams({ tab: key })}
            >
              <Icon size={18} />
              {t(title)}
              {key === "teklifler" && waiting > 0 ? (
                <span className="rounded-full bg-brand-700 px-1.5 text-xs text-white">{waiting}</span>
              ) : (
                <ChevronRight className="ml-auto hidden lg:block" size={15} />
              )}
            </button>
          ))}
          <div className="account-shortcuts">
            <Link to="/mesajlar">
              <MessageCircle size={18} />
              {t("Mesajlar")}
            </Link>
            <Link to="/favoriler">
              <Heart size={18} />
              {t("Favorilər")}
            </Link>
            <Link to="/bildirisler">
              <Bell size={18} />
              {t("Bildirişlər")}
            </Link>
          </div>
        </nav>
        <div className="min-w-0 space-y-4">
          <AccountExtras/>
          {tab === "elanlar" && (
            <>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold tracking-tight">{t("Elanlarım")}</h2>
                <Link
                  to="/elan-yerlesdir"
                  className="flex items-center gap-1 rounded-full bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white"
                >
                  <Plus size={17} />
                  {t("Yeni elan")}
                </Link>
              </div>
              {all.length > 0 && (
                <div className="account-filters">
                  {["", ...new Set(all.map((l) => l.status))].map((status) => (
                    <button aria-pressed={filter === status} key={status} onClick={() => setFilter(status)}>
                      {t(status ? statusLabel[status as Listing["status"]] : "Hamısı")} ·{" "}
                      {status ? all.filter((l) => l.status === status).length : all.length}
                    </button>
                  ))}
                </div>
              )}
              {listings.isLoading ? (
                <FullSpinner />
              ) : listings.isError ? (
                <button onClick={() => listings.refetch()}>{t("Yenidən cəhd et")}</button>
              ) : !visible.length ? (
                <div className="card p-10 text-center">
                  <PackageOpen className="mx-auto mb-3 text-brand-700" size={38} />
                  <h3 className="font-bold">{t("Elanınız yoxdur")}</h3>
                  <p className="mt-1 text-sm text-mist">{t("İlk elanınızı yerləşdirin.")}</p>
                </div>
              ) : null}
              {visible.map((listing) => (
                <article className="personal-ad card" key={listing.id}>
                  <Link to={"/elan/" + listing.slug} className="ad-cover">
                    {listing.images?.[0] ? (
                      <img src={listing.images[0].thumbnailUrl || listing.images[0].url} alt="" />
                    ) : (
                      <Photo />
                    )}
                  </Link>
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <span className="status-pill" data-status={listing.status}>
                        {t(statusLabel[listing.status])}
                      </span>
                      <small className="text-mist">{formatDate(listing.createdAt)}</small>
                    </div>
                    <Link to={"/elan/" + listing.slug} className="line-clamp-2 font-bold leading-snug">
                      {listing.title}
                    </Link>
                    <strong className="mt-1 block text-lg text-brand-800">{formatPrice(listing.price)}</strong>
                    <div className="ad-metrics">
                      <span>{t("Nömrə açılışı")} · {listing.calls||0}</span>
                      <span title={t("Baxış")}>
                        <Eye size={15} />
                        {listing.viewCount}
                      </span>
                      <span title={t("Favorilər")}>
                        <Heart size={15} />
                        {listing._count?.favorites || 0}
                      </span>
                      <span title={t("Mesajlar")}>
                        <MessageCircle size={15} />
                        {listing._count?.conversations || 0}
                      </span>
                      <span title={t("Təkliflər")}>
                        <Tag size={15} />
                        {listing._count?.offers || 0}
                      </span>
                    </div>
                  </div>
                  <div className="ad-extra">
                    {listing.promotionUntil && Date.parse(listing.promotionUntil) > Date.now() && (
                      <p>
                        {listing.promotion} · {formatDate(listing.promotionUntil)}
                      </p>
                    )}
                    {settings.staging &&
                      listing.status === "ACTIVE" &&
                      (listing.requestedPromotion ? (
                        <p className="text-sm">Gözləyir · {listing.requestedPromotion}</p>
                      ) : (
                        <details className="my-2 text-sm">
                          <summary className="cursor-pointer font-bold text-brand-700">
                            Elanı tanıt · pulsuz test
                          </summary>
                          <p>Admin təsdiqindən sonra aktivləşir. Ödəniş tutulmur.</p>
                          {["VIP", "PREMIUM", "BUMP"].map((plan) => (
                            <button
                              className="mr-2 mt-2 rounded-lg bg-brand-50 p-2"
                              type="button"
                              key={plan}
                              onClick={async () => {
                                try {
                                  const data = await api<{ message: string }>(
                                    "/api/listings/" + listing.id + "/promotion",
                                    { method: "POST", body: JSON.stringify({ plan }) },
                                  );
                                  push(data.message);
                                  await listings.refetch();
                                } catch (e) {
                                  push((e as Error).message);
                                }
                              }}
                            >
                              {plan === "BUMP" ? "Yuxarı çək" : plan}
                            </button>
                          ))}
                        </details>
                      ))}
                    {listing.rejectionReason && <p className="text-sm text-red-600">{listing.rejectionReason}</p>}
                  </div>
                  <div className="ad-actions flex-wrap">
                    <button onClick={async()=>{try{const row=await api<{id:string}>(root+"/copy/"+listing.id,{method:"POST"});location.assign("/elan-yerlesdir?draft="+row.id)}catch(e){push((e as Error).message)}}}>{t("Kopyala")}</button>
                    {(listing.status==="ACTIVE"||listing.status==="HIDDEN"&&listing.selfHidden)&&<button onClick={async()=>{
                      const hide=listing.status==="ACTIVE";
                      try{await api(root+"/visibility/"+listing.id,{method:"POST",body:JSON.stringify({hide})});setFilter("");await client.invalidateQueries();push(hide?"Elan gizlədildi":"Elan təsdiqə göndərildi")}catch(e){push((e as Error).message)}
                    }}>{t(listing.status==="ACTIVE"?"Gizlət":"Təsdiqə göndər")}</button>}
                    {(listing.status==="EXPIRED"||(listing.status==="ACTIVE"&&listing.expiresAt&&Date.parse(listing.expiresAt)<=Date.now()))&&
                      <button className="text-brand-700" onClick={async()=>{
                        try{await api(root+"/renew/"+listing.id,{method:"POST"});setFilter("");await listings.refetch();push("Elan təsdiqə göndərildi")}catch(e){push((e as Error).message)}
                      }}>Yenilə</button>}
                    <Link to={"/elan/" + listing.slug + "/redakte"}>
                      <Pencil size={15} />
                      {t("Redaktə")}
                    </Link>
                    {listing.status === "ACTIVE" && (
                      <button onClick={() => manage(listing, true)}>
                        <Check size={17} />
                        {t("Satıldı")}
                      </button>
                    )}
                    <button className="text-red-600" onClick={() => manage(listing, false)}>
                      <Trash2 size={15} />
                      {t("Sil")}
                    </button>
                  </div>
                </article>
              ))}
            </>
          )}
          {tab === "profil" ? (
            <div className="profile-settings">
              <form onSubmit={saveProfile} className="card space-y-4 p-5">
                <h2 className="flex items-center gap-2 text-lg font-bold">
                  <UserRound size={20} />
                  {t("Şəxsi məlumatlar")}
                </h2>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t("Ad")}>
                    <input
                      className={inputClass}
                      required
                      minLength={2}
                      maxLength={50}
                      value={firstName}
                      onChange={(event) => setFirstName(event.target.value)}
                    />
                  </Field>
                  <Field label={t("Soyad")}>
                    <input
                      className={inputClass}
                      required
                      minLength={2}
                      maxLength={50}
                      value={lastName}
                      onChange={(event) => setLastName(event.target.value)}
                    />
                  </Field>
                </div>
                <Field label={t("Haqqımda")}>
                  <textarea
                    className={inputClass}
                    maxLength={500}
                    rows={3}
                    value={bio || ""}
                    onChange={(event) => setBio(event.target.value)}
                  />
                </Field>
                <Field label={t("Şəhər")}>
                  <select
                    className={inputClass}
                    value={cityId || ""}
                    onChange={(event) => setCityId(event.target.value)}
                  >
                    <option value="">{t("Seçin")}</option>
                    {cities.data?.items.map((city) => (
                      <option key={city.id} value={city.id}>
                        {city.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Button disabled={saving || uploading} type="submit">
                  {saving ? "…" : t("Yadda saxla")}
                </Button>
              </form>
              <div className="space-y-4">
                <section className="card space-y-3 p-5">
                  <h2 className="font-bold">{t("Əlaqə")}</h2>
                  <p className="flex items-center gap-2 text-sm">
                    <Mail className="shrink-0 text-mist" size={17} />
                    {user?.email}
                    {user?.emailVerified && <Check className="text-brand-700" size={16} />}
                  </p>
                  <p className="flex items-center gap-2 text-sm">
                    <Phone className="shrink-0 text-mist" size={17} />
                    {user?.phone}
                    {user?.phoneVerified && <Check className="text-brand-700" size={16} />}
                  </p>
                  {settings.staging && !user?.emailVerified && (
                    <p className="text-sm">Test rejimi · Elanlar admin təsdiqindən sonra yayımlanır.</p>
                  )}
                  {settings.emailEnabled && !user?.emailVerified ? (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={async () => {
                        try {
                          const data = await api<{ message: string; devVerifyLink?: string }>(
                            "/api/auth/resend-email",
                            { method: "POST" },
                          );
                          push(data.devVerifyLink || data.message);
                        } catch (e) {
                          push((e as Error).message);
                        }
                      }}
                    >
                      E-poçt təsdiqi göndər
                    </Button>
                  ) : null}
                  {settings.smsEnabled && !user?.phoneVerified ? (
                    <div className="space-y-2">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={async () => {
                          try {
                            const data = await api<{ message: string; devPhoneCode?: string }>(
                              "/api/auth/resend-phone",
                              { method: "POST" },
                            );
                            if (data.devPhoneCode) setDevCode(data.devPhoneCode);
                            push(data.message);
                          } catch (e) {
                            push((e as Error).message);
                          }
                        }}
                      >
                        Telefon kodu göndər
                      </Button>
                      {devCode ? <p className="text-sm">Kod: {devCode}</p> : null}
                      <div className="flex gap-2">
                        <input
                          className={inputClass}
                          value={code}
                          onChange={(event) => setCode(event.target.value)}
                          placeholder="6 rəqəmli kod"
                        />
                        <Button
                          type="button"
                          onClick={async () => {
                            try {
                              const data = await api<{ message: string }>("/api/auth/verify-phone", {
                                method: "POST",
                                body: JSON.stringify({ code }),
                              });
                              push(data.message);
                              await refreshUser();
                            } catch (error) {
                              push(error instanceof Error ? error.message : "Kod yanlışdır");
                            }
                          }}
                        >
                          Təsdiqlə
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </section>
                <form onSubmit={savePassword} className="card space-y-3 p-5">
                  <h2 className="flex items-center gap-2 font-bold">
                    <LockKeyhole size={17} />
                    {t("Şifrə")}
                  </h2>
                  <Field label={t("Cari şifrə")}>
                    <input
                      className={inputClass}
                      type="password"
                      required
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(event) => setCurrentPassword(event.target.value)}
                    />
                  </Field>
                  <Field label={t("Yeni şifrə")}>
                    <input
                      className={inputClass}
                      type="password"
                      required
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                    />
                  </Field>
                  <Button type="submit">{t("Şifrəni dəyiş")}</Button>
                </form>
              </div>
            </div>
          ) : null}
          {tab === "teklifler" && (
            <>
              <div className="account-filters">
                <button aria-pressed={incoming} onClick={() => setIncoming(true)}>
                  {t("Gələn")} · {received.length}
                </button>
                <button aria-pressed={!incoming} onClick={() => setIncoming(false)}>
                  {t("Göndərilən")} · {sent.length}
                </button>
              </div>
              {offers.isLoading ? (
                <FullSpinner />
              ) : offers.isError ? (
                <button onClick={() => offers.refetch()}>{t("Yenidən cəhd et")}</button>
              ) : !(incoming ? received : sent).length ? (
                <div className="card p-10 text-center font-semibold">
                  <WalletCards className="mx-auto mb-3 text-brand-700" size={36} />
                  {t("Hələ təklif yoxdur")}
                </div>
              ) : null}
              {(incoming ? received : sent).map((offer) => (
                <article key={offer.id} className="card space-y-2 p-5">
                  <div className="flex flex-wrap justify-between gap-2">
                    <h3 className="font-bold">
                      <Link to={"/elan/" + offer.listing.slug}>{offer.listing.title}</Link>
                    </h3>
                    <span className="status-pill" data-status={offer.status}>
                      {t(
                        offer.status === "ACCEPTED"
                          ? "Qəbul edildi"
                          : offer.status === "REJECTED"
                            ? "Rədd edilib"
                            : "Gözləyir",
                      )}
                    </span>
                  </div>
                  <p className="text-xl font-bold text-brand-700">{formatPrice(Number(offer.amount))}</p>
                  {incoming&&offer.buyer&&<p>{offer.buyer.firstName} {offer.buyer.lastName}</p>}
                  {offer.message&&<p className="text-sm text-mist">{offer.message}</p>}
                  {!!offer.rounds.length&&<p className="text-xs text-mist">Əvvəlki təkliflər · {offer.rounds.map(n=>formatPrice(n)).join(" → ")}</p>}
                  {offer.status==="PENDING"&&(incoming===offer.sellerTurn?<div className="flex flex-wrap gap-2">
                    <Button onClick={()=>answer(offer,"ACCEPTED")}>Qəbul</Button>
                    {offer.revision<30&&<Button variant="soft" onClick={()=>answer(offer,"COUNTER")}>Qarşı təklif</Button>}
                    <Button variant="ghost" onClick={()=>answer(offer,"REJECTED")}>Rədd</Button>
                  </div>:<small>Cavab gözlənilir</small>)}
                </article>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
