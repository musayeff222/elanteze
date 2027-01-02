import { t } from "../i18n";
import {PriceChart,ReportHistory} from "../components/Commerce";
import { statusLabel } from "../labels";
import { useState, FormEvent } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Store, Clock, ArrowUpRight, LifeBuoy, MapPin, ShieldBan } from "lucide-react";
import { api, uploadFile } from "../api";
import { Button, Field, FullSpinner, inputClass, Pagination } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useSettings } from "../context/SettingsContext";
import { formatPrice, formatDate, fullName } from "../format";
import { Listing, User } from "../types";

export const root = "/api/market";
function useData<T>(path: string, enabled = true) {
  const { user } = useAuth();
  return useQuery({ queryKey: ["market", user?.id, path], queryFn: () => api<T>(root + path), enabled });
}
export function useAction() {
  const { push } = useToast(),
    client = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function act(path: string, method: string, body?: unknown) {
    if (busy) return;
    setBusy(true);
    try {
      const row = await api<{ id?: string; count?: number }>(root + path, { method, body: JSON.stringify(body) });
      await client.invalidateQueries({ queryKey: ["market"] });
      if(path.startsWith("/panel/decision"))await client.invalidateQueries({queryKey:["directory"]});
      push(row.count !== undefined ? row.count + " istifadəçiyə göndərildi" : "Əməliyyat tamamlandı");
      return row;
    } catch (e) {
      push((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { busy, act };
}
type Shop = {
  trustedSeller: boolean;
  vacation: boolean;
  storeSlug: string | null;
  id: string;
  storeName: string;
  storeAbout: string | null;
  storeHours: string | null;
  storeLogo: string | null;
  avatarUrl: string | null;
  storeCover: string | null;
  storeFeatured: boolean;
  storePlan: string;
  storeLimit: number | null;
  city?: { name: string };
  _count: { listings: number };
};
function Showcase({ shop }: { shop: Shop }) {
  const logo = shop.storeLogo || shop.avatarUrl;
  return (
    <article className="card h-full overflow-hidden">
      <div className="relative h-32 bg-gradient-to-br from-brand-800 via-brand-700 to-emerald-400">
        {shop.storeCover && <img className="h-full w-full object-cover" src={shop.storeCover} alt="" />}
        <span className="absolute -bottom-6 left-5 grid h-16 w-16 place-items-center overflow-hidden rounded-2xl border-4 border-white bg-white text-brand-700 shadow">
          {logo ? <img src={logo} alt="" className="h-full w-full object-cover" /> : <Store size={30} />}
        </span>
        {shop.storeFeatured && (
          <span className="absolute right-3 top-3 rounded-full bg-amber-300 px-3 py-1 text-xs font-bold text-black">
            Seçilmiş
          </span>
        )}
      </div>
      <div className="space-y-2 p-5 pt-9">
        <h2 className="text-xl font-bold">{shop.storeName}</h2>
        {shop.trustedSeller && <p className="text-sm font-bold text-brand-700">✓ {t("Təsdiqlənmiş mağaza")}</p>}
        {shop.vacation && (
          <p className="rounded-xl bg-amber-100 p-2 text-sm text-amber-900">{t("Mağaza tətildədir")}</p>
        )}
        {shop.storeHours && (
          <p className="flex items-center gap-2 text-sm">
            <Clock size={16} className="shrink-0" />
            {shop.storeHours}
          </p>
        )}
        {shop.storeAbout && (
          <p className={"whitespace-pre-wrap text-sm text-mist " + (shop._count ? "line-clamp-2" : "")}>
            {shop.storeAbout}
          </p>
        )}
        {shop._count && (
          <p className="flex items-center gap-2 text-sm font-semibold text-brand-700">
            {shop.city?.name} · {shop._count.listings} aktiv elan <ArrowUpRight size={17} />
          </p>
        )}
      </div>
    </article>
  );
}
export function Storefront({ id }: { id: string }) {
  const shop = useData<Shop>("/shops/" + id);
  return shop.data ? <Showcase shop={shop.data} /> : null;
}
export function Directory() {
  const [page, setPage] = useState(1),
    [q, setQ] = useState("");
  const rows = useData<{ items: Shop[]; pages: number }>("/shops?page=" + page + "&q=" + encodeURIComponent(q));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-extrabold">{t("Mağazalar")}</h1>
        <input
          type="search"
          className={inputClass + " max-w-sm"}
          value={q}
          placeholder={t("Mağaza axtar")}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
      </div>
      {rows.isLoading ? (
        <FullSpinner />
      ) : rows.isError ? (
        <button onClick={() => rows.refetch()}>Yenidən cəhd et</button>
      ) : !rows.data?.items.length ? (
        <div className="card p-12 text-center">
          <Store size={36} className="mx-auto mb-3 text-brand-700" />
          {q ? "Uyğun mağaza tapılmadı" : "Hələ mağaza əlavə edilməyib"}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.data.items.map((shop) => (
            <Link key={shop.id} to={shop.storeSlug ? "/magaza/" + shop.storeSlug : "/istifadeci/" + shop.id}>
              <Showcase shop={shop} />
            </Link>
          ))}
        </div>
      )}
      <Pagination pages={rows.data?.pages || 1} page={page} onPage={setPage} />
    </div>
  );
}
export function Plan({ id }: { id: string }) {
  const query = useData<Shop>("/plan/" + id),
    { busy, act } = useAction();
  const s = query.data;
  if (!s) return null;
  return (
    <form
      className="my-4 grid gap-3 rounded-xl bg-paper p-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void act("/plan/" + id, "PATCH", {
          storePlan: f.get("plan"),
          storeLimit: f.get("limit") ? Number(f.get("limit")) : null,
          storeFeatured: f.has("featured"),
        });
      }}
    >
      <Field label="Mağaza paketi">
        <input
          className={inputClass}
          name="plan"
          minLength={2}
          maxLength={50}
          required
          defaultValue={s.storePlan}
        />
      </Field>
      <Field label="Aylıq yeni elan limiti · boş = limitsiz">
        <input
          className={inputClass}
          type="number"
          min={1}
          max={100000}
          defaultValue={s.storeLimit ?? ""}
          name="limit"
        />
      </Field>
      <label>
        <input type="checkbox" name="featured" defaultChecked={s.storeFeatured} /> Mağazalarda önə çıxar
      </label>
      <Button disabled={busy}>Paketi saxla</Button>
    </form>
  );
}
function Customize({ s, used }: { s: Shop; used: number }) {
  const [images, setImages] = useState({ storeCover: s.storeCover, storeLogo: s.storeLogo });
  const [uploading, setUploading] = useState(false);
  const { push } = useToast(),
    { busy, act } = useAction();
  return (
    <details className="card p-4">
      <summary className="cursor-pointer font-bold">
        Mağazam · {s.storePlan} · {used} / {s.storeLimit ?? "∞"} elan
      </summary>
      <form
        className="mt-4 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void act("/mine", "PATCH", {
            ...images,
            storeSlug: String(f.get("slug")).trim().toLowerCase() || null,
            vacation: f.has("vacation"),
            storeAbout: f.get("about"),
            storeHours: f.get("hours"),
          });
        }}
      >
        <p className="text-sm text-mist">Limit hər ay Bakı vaxtı ilə yenilənir. Silinən elanlar da sayılır.</p>
        <Field label="Mağaza ünvanı · /magaza/">
          <input
            name="slug"
            minLength={3}
            maxLength={60}
            placeholder="neko-gold"
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            className={inputClass}
            defaultValue={s.storeSlug || ""}
          />
        </Field>
        {s.storeSlug && (
          <Link className="block break-all text-brand-700" to={"/magaza/" + s.storeSlug}>
            {location.origin}/magaza/{s.storeSlug}
          </Link>
        )}
        <label className="block">
          <input type="checkbox" name="vacation" defaultChecked={s.vacation} /> {t("Tətil rejimi")}
        </label>
        {(["storeLogo", "storeCover"] as const).map((key) => (
          <div className="space-y-2" key={key}>
            <Field label={key === "storeLogo" ? "Loqo" : "Üzlük şəkli"}>
              <input
                className="block w-full text-sm"
                type="file"
                disabled={uploading || busy}
                accept="image/png,image/jpeg,image/webp"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  e.target.value = "";
                  setUploading(true);
                  try {
                    const img = await uploadFile("/api/uploads/image", file);
                    setImages((old) => ({ ...old, [key]: img.url }));
                  } catch (err) {
                    push((err as Error).message);
                  } finally {
                    setUploading(false);
                  }
                }}
              />
            </Field>
            {images[key] && (
              <>
                <img className="h-24 rounded-xl object-cover" src={images[key]!} alt="" />
                <button
                  className="text-sm text-red-600"
                  type="button"
                  onClick={() => setImages({ ...images, [key]: null })}
                >
                  Sil
                </button>
              </>
            )}
          </div>
        ))}
        <Field label="İş saatları">
          <input className={inputClass} maxLength={160} name="hours" defaultValue={s.storeHours || ""} />
        </Field>
        <Field label="Mağaza haqqında">
          <textarea className={inputClass} maxLength={1200} name="about" defaultValue={s.storeAbout || ""} />
        </Field>
        <Button disabled={busy || uploading}>Vitrini saxla</Button>
      </form>
    </details>
  );
}
export function BlockButton({ id }: { id: string }) {
  const { user } = useAuth(),
    { busy, act } = useAction();
  const rows = useData<{ items: User[] }>("/blocks", !!user && user.id !== id);
  if (!rows.data || !user || user.id === id) return null;
  const blocked = rows.data.items.some((u) => u.id === id);
  return (
    <button
      disabled={busy}
      className="inline-flex items-center gap-1 py-2 text-xs text-red-600"
      onClick={() => {
        if (blocked || confirm("Bu istifadəçi ilə mesajlaşma və təkliflər dayandırılsın?"))
          void act("/blocks/" + id, blocked ? "DELETE" : "PUT");
      }}
    >
      <ShieldBan size={16} />
      {blocked ? "Blokdan çıxar" : "Blokla"}
    </button>
  );
}
export function AccountExtras() {
  const store = useData<{ store: Shop | null; used: number }>("/mine");
  const blocks = useData<{ items: User[] }>("/blocks");
  const drafts = useData<{ items: { id: string; data: { title: string }; updatedAt: string }[] }>("/drafts");
  const { act, busy } = useAction();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-4 text-sm font-semibold text-brand-700">
        <Link to="/destek">{t("Dəstək mərkəzi")} →</Link>
        <Link to="/magazalar">{t("Mağazalar")} →</Link>
      </div>
      <MemberPanel/>
      <ReportHistory/>
      <InstallHelp />
      <DevicePanel />
      <Teams own={store.data?.store} />
      {store.data?.store && <Customize s={store.data.store} used={store.data.used} />}
      {!!drafts.data?.items.length && (
        <details className="card p-4">
          <summary className="cursor-pointer font-bold">
            {t("Qaralamalar")} · {drafts.data.items.length}
          </summary>
          {drafts.data.items.map((d) => (
            <div key={d.id} className="mt-3 flex justify-between gap-3 text-sm">
              <Link to={"/elan-yerlesdir?draft=" + d.id}>
                {d.data.title || "Adsız elan"} · {formatDate(d.updatedAt)} →
              </Link>
              <button
                className="text-red-600"
                disabled={busy}
                onClick={() => confirm("Qaralama silinsin?") && act("/drafts/" + d.id, "DELETE")}
              >
                Sil
              </button>
            </div>
          ))}
        </details>
      )}
      {!!blocks.data?.items.length && (
        <details className="card p-4">
          <summary className="cursor-pointer font-semibold">Bloklananlar · {blocks.data.items.length}</summary>
          {blocks.data.items.map((u) => (
            <div key={u.id} className="flex justify-between gap-2">
              {fullName(u)}
              <BlockButton id={u.id} />
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
export function Details({ listing }: { listing: Listing }) {
  const rows = useData<{ items: { id: string; createdAt: string; amount: number }[] }>(
    "/prices/" + listing.id,
    listing.status === "ACTIVE",
  );
  const cities: Record<string, [number, number]> = {
    baki: [49.87, 40.4],
    gence: [46.36, 40.68],
    sumqayit: [49.67, 40.59],
    mingecevir: [47.05, 40.77],
    lenkeran: [48.85, 38.75],
    seki: [47.17, 41.19],
    sirvan: [48.92, 39.93],
    naxcivan: [45.41, 39.21],
    berde: [47.13, 40.38],
    sabirabad: [48.47, 40.01],
  };
  const point = cities[listing.city?.slug || ""];
  const [show, setShow] = useState(false);
  return (
    <div className="space-y-3 text-sm">
      {rows.data?.items.length ? (
        <details>
          <summary className="cursor-pointer font-bold text-brand-700">
            Qiymət tarixçəsi · {rows.data.items.length}
          </summary>
          <PriceChart items={rows.data.items}/>
          {rows.data.items.map((p) => (
            <p key={p.id} className="flex justify-between border-b py-2">
              <span>{new Date(p.createdAt).toLocaleString("az-AZ")}</span>
              <b>{formatPrice(p.amount)}</b>
            </p>
          ))}
        </details>
      ) : null}
      {listing.city && (
        <details onToggle={(e) => setShow(e.currentTarget.open)}>
          <summary className="cursor-pointer font-bold text-brand-700">Xəritə · {listing.city.name}</summary>
          <p className="my-2 text-mist">Şəhər səviyyəsində təxmini ərazi göstərilir.</p>
          {point && show && (
            <iframe
              title="Təxmini ərazi"
              referrerPolicy="no-referrer"
              className="h-60 w-full rounded-xl border-0"
              src={
                "https://www.openstreetmap.org/export/embed.html?layer=mapnik&bbox=" +
                [point[0] - 0.1, point[1] - 0.06, point[0] + 0.1, point[1] + 0.06].join(",")
              }
            />
          )}
          <a
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 py-2 font-semibold"
            href={
              "https://www.openstreetmap.org/search?query=" +
              encodeURIComponent(listing.city.name + ", Azərbaycan")
            }
          >
            <MapPin size={15} />
            OpenStreetMap ↗
          </a>
        </details>
      )}
    </div>
  );
}

type Ticket = { id: string; subject: string; body: string; answer?: string; user?: User; createdAt: string };
export function Support({ admin = false }: { admin?: boolean }) {
  const { user } = useAuth();
  const [scope,setScope]=useState("shops");
  const { settings, reload } = useSettings();
  const access=useQuery({queryKey:["admin-permissions",user?.id],enabled:admin,queryFn:()=>api<{canWrite:boolean;admin:boolean}>("/api/admin/permissions")});
  const rows = useData<{ items: Ticket[] }>(admin ? "/queue" : "/tickets");
  const { busy, act } = useAction();
  async function submit(e: FormEvent<HTMLFormElement>, path: string) {
    e.preventDefault();
    const el = e.currentTarget,
      f = new FormData(el);
    const data: Record<string, unknown> = {};
    f.forEach((v, k) => (data[k] = v));
    if (path === "/announce") {
      data.shops = f.get("scope") === "shops";
      if(scope==="person"&&!data.recipient)return;
      if (!confirm((scope==="person"?String(data.recipient):data.shops ? "Mağazalara" : "Bütün aktiv istifadəçilərə") + " bildiriş göndərilsin?")) return;
    }
    if (await act(path, path.startsWith("/queue/") ? "PATCH" : "POST", data)) el.reset();
  }
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <LifeBuoy />
        {t(admin ? "Dəstək və idarəetmə" : "Dəstək mərkəzi")}
      </h1>
      {admin && user?.role !== "MODERATOR" && (
        <>
          <Operations />
          <section className="card flex flex-wrap items-center justify-between gap-3 p-5">
            <strong>Texniki rejim · {settings.maintenance ? "aktiv" : "bağlı"}</strong>
            <Button
              disabled={busy}
              variant={settings.maintenance ? "primary" : "danger"}
              onClick={async () => {
                if (
                  confirm(
                    settings.maintenance ? "Sayt yenidən açılsın?" : "Sayt ziyarətçilər üçün müvəqqəti bağlansın?",
                  ) &&
                  (await act("/maintenance", "PUT", { enabled: !settings.maintenance }))
                )
                  reload();
              }}
            >
              {settings.maintenance ? "Saytı aç" : "Texniki rejimə keç"}
            </Button>
          </section>
          <details className="card p-5">
            <summary className="cursor-pointer font-bold">Toplu bildiriş</summary>
            <form className="mt-3 space-y-3" onSubmit={(e) => submit(e, "/announce")}>
              <select className={inputClass} name="scope" value={scope} onChange={e=>setScope(e.target.value)} aria-label="Alıcılar">
                <option value="person">Bir istifadəçi</option>
                <option value="shops">Yalnız mağazalar</option>
                <option value="all">Bütün aktiv istifadəçilər</option>
              </select>
              {scope==="person"&&<input type="email" required className={inputClass} name="recipient" placeholder="İstifadəçinin e-poçtu"/>}
              <input
                name="title"
                className={inputClass}
                minLength={2}
                maxLength={100}
                required
                placeholder="Başlıq"
              />
              <textarea
                name="body"
                className={inputClass}
                minLength={2}
                maxLength={2000}
                required
                placeholder="Mətn"
              />
              <Button disabled={busy}>Saytda göndər</Button>
            </form>
          </details>
        </>
      )}
      {!admin && (
        <form className="card space-y-3 p-5" onSubmit={(e) => submit(e, "/tickets")}>
          <Field label="Mövzu">
            <input name="subject" className={inputClass} minLength={2} maxLength={100} required />
          </Field>
          <Field label="Müraciət">
            <textarea name="body" rows={4} className={inputClass} minLength={2} maxLength={2000} required />
          </Field>
          <Button disabled={busy}>Müraciət göndər</Button>
        </form>
      )}
      <div className="flex items-center justify-between">
        <h2 className="font-bold">Müraciətlər</h2>
        <button className="text-sm text-brand-700" onClick={() => rows.refetch()}>
          Yenilə
        </button>
      </div>
      {rows.isLoading ? (
        <FullSpinner />
      ) : rows.isError ? (
        <p>Yüklənmədi</p>
      ) : !rows.data?.items.length ? (
        <p>Hələ müraciət yoxdur.</p>
      ) : null}
      {rows.data?.items.map((row) => (
        <article key={row.id} className="card space-y-3 p-5">
          <small className="text-mist">
            {row.user && fullName(row.user) + " · "}
            {formatDate(row.createdAt)} · {row.answer ? "Cavablandırılıb" : "Gözləyir"}
          </small>
          <h3 className="font-semibold">{row.subject}</h3>
          <p className="whitespace-pre-wrap">{row.body}</p>
          {row.answer && <p className="whitespace-pre-wrap rounded-xl bg-brand-50 p-3">{row.answer}</p>}
          {admin && access.data?.canWrite && (
            <form className="space-y-2" onSubmit={(e) => submit(e, "/queue/" + row.id)}>
              <textarea
                name="answer"
                required
                minLength={2}
                maxLength={2000}
                placeholder="Cavab"
                className={inputClass}
                defaultValue={row.answer || ""}
              />
              <Button disabled={busy}>{row.answer ? "Cavabı yenilə" : "Cavab ver"}</Button>
            </form>
          )}
        </article>
      ))}
    </div>
  );
}

export function InstallHelp() {
  if (window.matchMedia("(display-mode: standalone)").matches) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold text-brand-700">{t("Bərdədə.az tətbiqini telefona quraşdır")}</summary>
      <p className="my-2">iPhone · Safari-də Paylaş → Əsas ekrana əlavə et</p>
      <p>Android · Chrome menyusu → Tətbiqi quraşdır və ya Əsas ekrana əlavə et</p>
      <p className="mt-2 text-mist">Elanlar və mesajlar üçün internet lazımdır.</p>
    </details>
  );
}

const choices = [
  ["NEW_MESSAGE", "Mesajlar"],
  ["NEW_OFFER", "Təkliflər"],
  ["LISTING_EXPIRING", "Elanın müddəti bitir"],
];
const sections = [
  ["cities","Şəhərlərə görə elanlar"],["categories","Kateqoriyalar"],["banners","Reklamlar"],
  ["premium", "Premium"],
  ["recommended", "Tövsiyə olunan elanlar"],
  ["latest", "Son elanlar"],
  ["popular", "Populyar elanlar"],
  ["recent", "Son baxdıqların"],
];
export function DevicePanel() {
  const { busy, act } = useAction();
  const { data } = useData<{
    pushKey?: string;
    sessions: { device: string; createdAt: string; current: boolean }[];
    muted: string[];
  }>("/devices");
  if (!data) return null;
  return (
    <details className="card p-4">
      <summary className="cursor-pointer font-bold">
        {t("Cihazlar və bildirişlər")} · {data.sessions.length}
      </summary>
      {data.sessions.map((s, i) => (
        <div className="my-3 border-b border-black/10 pb-3 text-sm" key={i}>
          <strong>
            {s.current ? t("Bu cihaz") : ""} {formatDate(s.createdAt)}
          </strong>
          <p className="break-all text-xs text-mist">{s.device || "—"}</p>
        </div>
      ))}
      <Button
        disabled={busy}
        variant="danger"
        onClick={async () => {
          if (confirm(t("Bütün cihazlardan çıxış edilsin?")) && (await act("/logout-all", "POST")))
            location.replace("/giris");
        }}
      >
        {t("Bütün cihazlardan çıx")}
      </Button>
      <form
        className="mt-5 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void act("/preferences", "PUT", { muted: choices.filter(([v]) => !f.has(v)).map(([v]) => v) });
        }}
      >
        {data.pushKey && "PushManager" in window && "serviceWorker" in navigator && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="soft"
              disabled={busy}
              onClick={async () => {
                try {
                  if ((await Notification.requestPermission()) !== "granted") throw Error();
                  const worker = await navigator.serviceWorker.ready;
                  const subscription =
                    (await worker.pushManager.getSubscription()) ||
                    (await worker.pushManager.subscribe({
                      userVisibleOnly: true,
                      applicationServerKey: data.pushKey,
                    }));
                  await act("/push", "PUT", { subscription: subscription.toJSON() });
                } catch {
                  alert("Bildirişlər üçün brauzer icazəsini yoxlayın");
                }
              }}
            >
              Push bildirişlərini aç
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={async () => {
                if (await act("/push", "PUT", { subscription: null })) {
                  const worker = await navigator.serviceWorker.ready;
                  await (await worker.pushManager.getSubscription())?.unsubscribe();
                }
              }}
            >
              Push-u bağla
            </Button>
          </div>
        )}
        <strong>{t("Saytdaxili bildirişlər")}</strong>
        {choices.map(([v, label]) => (
          <label key={v} className="block">
            <input type="checkbox" name={v} defaultChecked={!data.muted.includes(v)} /> {t(label)}
          </label>
        ))}
        <Button disabled={busy}>{t("Yadda saxla")}</Button>
      </form>
    </details>
  );
}

type TeamEntry = { id: string; storeName: string; edit: boolean };
function Teams({ own }: { own?: Shop | null }) {
  const links = useData<TeamEntry[]>("/teams");
  return (
    <>
      {own && <Stats id={own.id} name={own.storeName} owner edit />}
      {links.data?.map((s) => (
        <Stats key={s.id} id={s.id} name={s.storeName} edit={s.edit} />
      ))}
    </>
  );
}
function Stats({ id, name, owner, edit }: { id: string; name: string; owner?: boolean; edit: boolean }) {
  const { data } = useData<{
    followers:number;contacts:number;offers:number;
    rows: { status: string; _count: number; _sum: { calls: number; viewCount: number } }[];
    members: { id: string; firstName: string; lastName: string; edit: boolean }[];
  }>("/stats/" + id);
  const { act, busy } = useAction();
  const { push } = useToast();
  if (!data) return null;
  return (
    <details className="card p-4">
      <summary className="cursor-pointer font-bold">
        {name} · {t("Statistika və komanda")}
      </summary>
      <div className="my-4 grid grid-cols-3 gap-2 text-center text-xs">
        {[
          [t("Elanlar"), data.rows.reduce((n, x) => n + x._count, 0)],
          [t("Baxış"), data.rows.reduce((n, x) => n + x._sum.viewCount, 0)],
          [t("Nömrə açılışı"), data.rows.reduce((n, x) => n + x._sum.calls, 0)],
        ].map(([title, v]) => (
          <div key={title} className="rounded-xl bg-paper py-3">
            <strong className="block text-lg">{v}</strong>
            {title}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        <div className="mb-2 w-full rounded-xl bg-paper p-3 text-sm">
          <b>Son 30 gün</b>
          <p>{data.followers} yeni izləyici · {data.contacts} yeni söhbət · {data.offers} qiymət təklifi</p>
        </div>
        {data.rows.map((x) => (
          <span className="rounded-full bg-paper px-3 py-1" key={x.status}>
            {t(statusLabel[x.status as Listing["status"]])} · {x._count}
          </span>
        ))}
      </div>
      {owner && (
        <>
          <form
            className="my-4 space-y-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget,
                f = new FormData(form);
              if (await act("/team", "PUT", { email: f.get("email"), edit: f.has("edit") })) form.reset();
            }}
          >
            <Field label="Əməkdaşın qeydiyyat e-poçtu">
              <input name="email" type="email" className={inputClass} required />
            </Field>
            <label className="block text-sm">
              <input type="checkbox" name="edit" /> Statistikaya baxmaqla yanaşı qaralama əlavə edə bilər
            </label>
            <Button disabled={busy}>İcazə ver</Button>
          </form>
          {data.members.map((m) => (
            <div key={m.id} className="my-2 flex flex-wrap justify-between gap-2 text-sm">
              {m.firstName} {m.lastName} · {m.edit ? "Qaralama" : "Baxış"}
              <button
                className="text-red-600"
                disabled={busy}
                onClick={() => void act("/team", "PUT", { remove: m.id })}
              >
                İcazəni sil
              </button>
            </div>
          ))}
        </>
      )}
      {edit && (
        <form
          className="mt-5 space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const lines = String(new FormData(form).get("table"))
              .trim()
              .split(/\r?\n/)
              .map((l) => l.split("\t"));
            if (
              lines.length > 30 ||
              lines.some(
                (c) => c.length !== 3 || c[0].trim().length < 3 || !/^\d{1,10}([.,]\d{1,2})?$/.test(c[1].trim()),
              )
            )
              return push("3 sütun seçin. Qiymət yalnız rəqəmlə yazılmalıdır.");
            const rows = lines.map(([title, price, description]) => ({
              title,
              price: price.trim().replace(",", "."),
              description,
            }));
            if (await act("/import/" + id, "POST", { rows })) form.reset();
          }}
        >
          <Field label="Excel faylı · .xlsx">
            <input
              type="file"
              className={inputClass}
              accept=".xlsx"
              onChange={async (e) => {
                const control = e.currentTarget,
                  file = control.files?.[0],
                  area = control.form?.querySelector("textarea");
                if (!file || !area) return;
                area.value = "";
                try {
                  if (file.size > 1024 * 1024) throw Error();
                  const read = (await import("read-excel-file")).default;
                  const rows = await read(file);
                  if (!rows.length || rows.length > 30 || rows.some((r) => r.length !== 3)) throw Error();
                  area.value = rows
                    .map((r) => r.map((v) => String(v ?? "").replace(/[\t\n\r]+/g, " ")).join("\t"))
                    .join("\n");
                } catch {
                  push("3 sütunlu, ən çox 30 sətir və 1 MB olan .xlsx faylı seçin");
                }
                control.value = "";
              }}
            />
          </Field>
          <Field label="Excel-dən qaralamalara köçür">
            <textarea
              className={inputClass}
              name="table"
              rows={4}
              required
              placeholder="Başlıq → Qiymət → Təsvir"
            />
          </Field>
          <p className="text-sm text-mist">
            Başlıqsız fayl seçin və ya Excel-də bu üç sütunu seçib yapışdırın. Ən çox 30 sətir. Mağaza sahibi şəkil
            və kateqoriyanı tamamlayıb yayımlayır.
          </p>
          <Button disabled={busy}>{t("Qaralamalar")}a əlavə et</Button>
        </form>
      )}
    </details>
  );
}
export function Access({ id }: { id: string }) {
  const { user } = useAuth(),
    { act, busy } = useAction();
  const { data } = useData<{ role: string; suspendedUntil: string | null; reviewOnly: boolean }>(
    "/access/" + id,
    ["SUPER_ADMIN", "ADMIN"].includes(user?.role || ""),
  );
  if (!data) return null;
  if (data.role !== "USER") return null;
  return (
    <form
      className="my-3 flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const days = Number(new FormData(e.currentTarget).get("days"));
        if (confirm("Giriş icazəsi dəyişdirilsin?")) void act("/access/" + id, "PUT", { days });
      }}
    >
      <select className="rounded-lg bg-paper p-2" name="days" aria-label="Giriş məhdudiyyəti">
        <option value="1">1 gün</option>
        <option value="7">7 gün</option>
        <option value="30">30 gün</option>
        <option value="0">Məhdudiyyəti sil</option>
      </select>
      <Button disabled={busy} variant="ghost">
        Giriş müddətini dəyiş
      </Button>
      {data.suspendedUntil && Date.parse(data.suspendedUntil) > Date.now() && (
        <span>Giriş bağlıdır · {formatDate(data.suspendedUntil)}</span>
      )}
    </form>
  );
}
function Operations() {
  const { act, busy } = useAction();
  const { data } = useData<{
    days: { day: string; visits: number }[];
    errors: { createdAt: string; meta: { method: string; route: string; error: string } }[];
    risks: { title: string; riskReason: string; userId: string }[];
    blockedWords?: string;
    homeHidden?: string;
  }>("/operations");
  if (!data) return null;
  return (
    <details className="card p-5">
      <summary className="cursor-pointer font-bold">Ana səhifə, moderasiya və sistem</summary>
      <form
        className="my-4 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void act("/operations", "PUT", {
            words: f.get("words"),
            hidden: sections.filter(([v]) => !f.has(v)).map(([v]) => v),
          });
        }}
      >
        <strong>Görünən bölmələr</strong>
        {sections.map(([v, label]) => (
          <label key={v} className="block">
            <input type="checkbox" name={v} defaultChecked={!data.homeHidden?.split(",").includes(v)} /> {label}
          </label>
        ))}
        <Field label="Yoxlamaya göndərilən ifadələr · hər sətirdə bir ifadə">
          <textarea
            name="words"
            rows={4}
            maxLength={4000}
            className={inputClass}
            defaultValue={data.blockedWords}
          />
        </Field>
        <Button disabled={busy}>Yadda saxla</Button>
      </form>
      <h3 className="font-bold">Ana səhifə sorğuları · son 14 qeyd</h3>
      {data.days.map((d) => (
        <div className="my-2 flex items-center gap-3 text-sm" key={d.day}>
          {d.day}
          <progress
            className="min-w-0 flex-1 accent-emerald-600"
            max={Math.max(...data.days.map((v) => v.visits))}
            value={d.visits}
          />
          {d.visits}
        </div>
      ))}
      <h3 className="my-3 font-bold">Şübhəli elanlar · {data.risks.length}</h3>
      {data.risks.map((x, i) => (
        <Link
          key={i}
          className="mb-2 block break-words text-sm text-brand-700"
          to={"/admin/istifadeciler/" + x.userId}
        >
          {x.title} · {x.riskReason} →
        </Link>
      ))}
      <h3 className="my-3 font-bold">Son server xətaları · {data.errors.length}</h3>
      {data.errors.map((x, i) => (
        <p className="break-all text-sm" key={i}>
          {formatDate(x.createdAt)} · {x.meta.method} {x.meta.route} · {x.meta.error}
        </p>
      ))}
    </details>
  );
}

type PanelEntry={refunded?:boolean;id:string;kind:string;state:string;description:string;amount:number;bonus:number;createdAt:string;user?:{email:string;firstName:string;lastName:string}};
type Rates=Record<string,number>;
type MyPanel={passUntil:string|null;storeLimit:number|null;testCredit:number;testBonus:number;storeName:string|null;items:PanelEntry[];plans:Rates;hasMore:boolean};
const azn=(n:number)=>(n/100).toFixed(2)+" ₼";
const labels:Record<string,string>={CANCELLED:"Ləğv edilib",PASS:"Mağaza +25 · 30 gün",VOUCHER:"Kupon",READY:"İstifadəyə hazır",REFUND:"Geri qaytarma",VIP:"VIP · 7 gün",PREMIUM:"Premium · 7 gün",BUMP:"Yuxarı çək · 1 dəfə",ADD:"Artım",BONUS:"Bonus",DEBIT:"Çıxarış",SERVICE:"Xidmət",CREDIT:"Balans",STORE:"Mağaza",PENDING:"Gözləyir",APPROVED:"Təsdiqlənib",DECLINED:"Rədd edilib"};
function Entry({item}:{item:PanelEntry}){
 return <div className="min-w-0 flex-1 break-words text-sm">
  <strong>{labels[item.kind]} · {item.kind==="STORE"?item.description:azn(item.amount+item.bonus)}</strong>
  {item.user&&<p>{item.user.firstName} {item.user.lastName} · {item.user.email}</p>}
  {item.kind!=="STORE"&&<p>{item.description}</p>}
  <p className="text-xs text-mist">{formatDate(item.createdAt)} · {labels[item.state]} · #{item.id.slice(0,8)}</p>
 </div>
}

function MemberPanel(){
 const {user}=useAuth(),{settings}=useSettings(),[page,setPage]=useState(1);
 const {data,isError}=useData<MyPanel>("/panel/mine?page="+page,user?.role==="USER");
 const {act,busy}=useAction();
 if(user?.role!=="USER")return null;
 if(!data)return <p>{isError?"Müraciətlər yüklənmədi":"Yüklənir…"}</p>;
 return <section className="card space-y-4 p-4 text-sm">
 {settings.staging&&<>
 <div className="rounded-xl bg-brand-700 p-4 text-white">Sınaq balansı<strong className="my-1 block text-2xl">{azn(data.testCredit)}</strong>Bonus · {azn(data.testBonus)}<p className="mt-2 text-xs">Real ödəniş və pul çıxarışı yoxdur.</p></div>
 {data.storeName&&data.storeLimit!=null&&<div className="rounded-xl border p-3">
 <strong>Mağaza · aylıq limit {data.storeLimit+(data.passUntil?25:0)}</strong>
 {data.passUntil?<p>Abunəlik {formatDate(data.passUntil)} tarixinədək aktivdir.</p>:<><p>30 gün ərzində aylıq mağaza limitinə 25 elan əlavə olunur. Digər limitlər qüvvədə qalır. Avtomatik yenilənmir.</p>
 <Button disabled={busy} onClick={()=>{if(confirm("Sınaq balansından "+azn(data.plans.PASS)+" çıxılsın?"))void act("/panel/pass","POST",{cost:data.plans.PASS})}}>Abunə ol · {azn(data.plans.PASS)}</Button></>}</div>}
 <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();void act("/panel/request","POST",{kind:"CREDIT",amount:Math.round(Number(new FormData(e.currentTarget).get("amount"))*100)})}}>
 <input className="min-w-0 flex-1 rounded-xl border p-2" name="amount" type="number" min=".01" step=".01" max="1000" required placeholder="Məbləğ, AZN"/><Button disabled={busy}>Balans sorğusu</Button></form></>}
 {!data.storeName&&<details><summary className="cursor-pointer font-semibold">Mağaza üçün müraciət et</summary>
 <form className="mt-3 space-y-2" onSubmit={e=>{e.preventDefault();void act("/panel/request","POST",{kind:"STORE",name:new FormData(e.currentTarget).get("name")})}}>
 <input name="name" className={inputClass} required minLength={2} maxLength={64} placeholder="Mağaza adı"/><Button disabled={busy}>Göndər</Button></form></details>}
 <details><summary className="cursor-pointer font-semibold">Əməliyyatlar və müraciətlər</summary>
 {data.items.map(item=><div className="border-b py-3" key={item.id}><Entry item={item}/>{settings.staging&&item.state==="READY"&&<Button disabled={busy} onClick={()=>void act("/panel/redeem/"+item.id,"POST")}>Kuponu aktivləşdir</Button>}</div>)}
 {!data.items.length&&<p>Hələ əməliyyat yoxdur</p>}
 <button disabled={page===1} onClick={()=>setPage(page-1)}>← Əvvəlki</button> · {page} · <button disabled={!data.hasMore} onClick={()=>setPage(page+1)}>Növbəti →</button>
 </details></section>
}
export function Purchase({id}:{id:string}){
 const {data}=useData<MyPanel>("/panel/mine?page=1"),client=useQueryClient(),{act,busy}=useAction();
 if(!data)return null;
 return <details className="py-2 text-sm"><summary className="cursor-pointer font-bold text-brand-700">Elanı tanıt · sınaq balansı</summary>
 <p>Balans və bonus · {azn(data.testCredit+data.testBonus)}. Əvvəl bonus istifadə olunur.</p>
 {Object.entries(data.plans).filter(([k])=>k!=="PASS").map(([plan,cost])=><button key={plan} type="button" className="mr-2 mt-2 rounded-lg bg-brand-50 p-2" disabled={busy} onClick={async()=>{
 if(!confirm(labels[plan]+" · "+azn(cost)+" sınaq balansından tutulsun?"))return;
 if(await act("/panel/buy","POST",{listingId:id,plan,cost,reference:crypto.randomUUID()}))await client.invalidateQueries({queryKey:["mine"]})
 }}>{labels[plan]} · {azn(cost)}</button>)}</details>
}

export function Requests({stores=false}:{stores?:boolean}){
 const {user}=useAuth(),{settings}=useSettings(),{busy,act}=useAction();
 const [page,setPage]=useState(1),[pending,filter]=useState(true);
 const allowed=stores?["ADMIN","SUPER_ADMIN"].includes(user?.role||""):settings.staging&&user?.role==="SUPER_ADMIN";
 const {data,isError}=useData<{items:PanelEntry[];plans:Rates;count:number;totals:{kind:string;_sum:{amount:number;bonus:number}}[]}>("/panel/entries?type="+(stores?"STORE":"TEST")+"&pending="+Number(pending)+"&page="+page,!!allowed);
 if(!allowed)return null;
 if(!data)return <p>{isError?"Məlumat yüklənmədi":"Yüklənir…"}</p>;
 const pages=Math.max(1,Math.ceil(data.count/30));
 return <section className="space-y-4">
 {!stores&&<>
 <h1 className="text-2xl font-bold">Maliyyə · sınaq</h1><p>Real pul əməliyyatı aparılmır. Son 30 günün təsdiqlənmiş əməliyyatları</p>
 <div className="flex flex-wrap gap-2">{data.totals.map(x=><div className="card p-4" key={x.kind}>{labels[x.kind]}<strong className="block">{azn(x._sum.amount+x._sum.bonus)}</strong></div>)}</div>
 <DailyReport/>
 <details className="card p-4"><summary className="cursor-pointer font-bold">Bonus kampaniyası · 1–50 hesab</summary>
 <form className="mt-3 grid gap-2 sm:grid-cols-2" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);const emails=[...new Set(String(f.get("email")).trim().toLowerCase().split(/[,;\s]+/).filter(Boolean))];if(!emails.length||emails.length>50)return alert("1–50 e-poçt ünvanı daxil edin");if(!confirm(emails.length+" hesaba hərəsinə "+f.get("amount")+" AZN sınaq bonusu verilsin?"))return;if(await act("/panel/campaign","POST",{reference:crypto.randomUUID(),emails,title:f.get("title"),amount:Math.round(Number(f.get("amount"))*100)}))form.reset()}}>
 <input required name="title" placeholder="Kampaniyanın adı" className={inputClass} minLength={2} maxLength={60}/>
 <textarea required name="email" placeholder="E-poçt ünvanlarını vergüllə ayırın" className={inputClass}/>
 <input required name="amount" type="number" min=".01" step=".01" max="1000" placeholder="Bonus, AZN" className={inputClass}/><Button disabled={busy}>Kupon göndər</Button></form></details>
 <details className="card p-4"><summary className="cursor-pointer font-bold">Paket qiymətləri</summary>
 <form className="mt-3 grid gap-2 sm:grid-cols-3" onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);void act("/panel/rates","PUT",Object.fromEntries(Object.keys(data.plans).map(k=>[k,Math.round(Number(form.get(k))*100)])))}}>
 {Object.entries(data.plans).map(([k,v])=><label key={k}>{labels[k]} · AZN<input className={inputClass} type="number" min=".01" step=".01" max="1000" required name={k} defaultValue={v/100}/></label>)}<Button disabled={busy}>Yadda saxla</Button></form></details>
 <details className="card p-4"><summary className="cursor-pointer font-bold">Balans düzəlişi</summary>
 <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);
 if(confirm(String(f.get("email"))+" · "+labels[String(f.get("kind"))]+" · "+f.get("amount")+" AZN?")&&await act("/panel/adjust","POST",{email:f.get("email"),amount:Math.round(Number(f.get("amount"))*100),kind:f.get("kind"),description:f.get("description"),reference:crypto.randomUUID()}))form.reset()}}>
 <input name="email" type="email" required placeholder="İstifadəçinin e-poçtu" className={inputClass}/><select name="kind" className={inputClass}><option value="ADD">Əlavə et</option><option value="BONUS">Bonus ver</option><option value="DEBIT">Balansdan sil</option></select>
 <input name="amount" type="number" required min=".01" max="1000" step=".01" className={inputClass} placeholder="Məbləğ, AZN"/><input name="description" required minLength={3} maxLength={160} className={inputClass} placeholder="Səbəb"/><Button disabled={busy}>Təsdiqlə</Button></form></details></>}
 <div className="card space-y-3 p-4"><h2 className="font-bold">{stores?"Mağaza müraciətləri":"Əməliyyatlar"} · {data.count}</h2>
 <label className="text-sm"><input type="checkbox" checked={pending} onChange={e=>{filter(e.target.checked);setPage(1)}}/> Yalnız gözləyənlər</label>
 {data.items.map(item=><div className="flex flex-wrap items-center gap-3 border-t py-3" key={item.id}><Entry item={item}/>
 {item.refunded?<span>Qaytarılıb</span>:["PASS","SERVICE"].includes(item.kind)&&<Button disabled={busy} variant="ghost" onClick={()=>{const reason=prompt("Sınaq vəsaitini tam qaytarmaq üçün səbəbi yazın. Aktiv paket ləğv ediləcək. Birdəfəlik irəli çəkmə geri alınmır.");if(reason)void act("/panel/refund/"+item.id,"POST",{reason})}}>Geri qaytar</Button>}
 {item.state==="PENDING"&&[true,false].map(approve=><Button key={String(approve)} disabled={busy} variant={approve?"primary":"ghost"} onClick={async()=>{
 if(confirm(approve?"Müraciət təsdiqlənsin?":"Müraciət rədd edilsin?")&&await act("/panel/decision/"+item.id,"POST",{approve}))setPage(1)
 }}>{approve?"Təsdiqlə":"Rədd et"}</Button>)}</div>)}
 {!data.items.length&&<p className="text-sm text-mist">Müraciət yoxdur</p>}
 {pages>1&&<div><button disabled={page<=1} onClick={()=>setPage(page-1)}>←</button> {page} / {pages} <button disabled={page>=pages} onClick={()=>setPage(page+1)}>→</button></div>}</div>
 </section>
}
export function ExtraStats(){
 const {user}=useAuth();
 const {data}=useData<{online:number;shops:number;requests:number;promos:number;cities:{name:string;count:number}[]}>("/panel/summary",user?.role==="ADMIN"||user?.role==="SUPER_ADMIN");
 if(!data)return null;
 return <section className="card space-y-3 p-4"><div className="flex flex-wrap gap-4 text-sm">
 <strong>Son 5 dəqiqədə aktiv · {data.online}</strong><Link to="/admin/magazalar">Mağaza · {data.shops} / Müraciət · {data.requests}</Link>
 <Link to="/admin/elanlar?requests=1">Tanıtım sorğuları · {data.promos}</Link></div>
 <div className="flex flex-wrap gap-2"><strong>Aktiv elanlar</strong>{data.cities.map(c=><span className="rounded-lg bg-paper px-2 text-sm" key={c.name}>{c.name} · {c.count}</span>)}</div></section>
}

type Day={day:string;credit:number;bonus:number;refund:number};
function DailyReport(){
 const {data,isError}=useData<{days:Day[]}>("/panel/daily");
 const [monthly,setMonthly]=useState(false);
 if(!data)return <p>{isError?"Hesabat alınmadı":"Yüklənir…"}</p>;
 const grouped=new Map<string,Day>();
 for(const d of data.days){
  const day=monthly?d.day.slice(0,7):d.day;
  const row=grouped.get(day)||{day,credit:0,bonus:0,refund:0};
  row.credit+=d.credit;row.bonus+=d.bonus;row.refund+=d.refund;grouped.set(day,row);
 }
 const rows=[...grouped.values()];
 const headers=["Tarix","Balans","Bonus","Qaytarma","Xalis"];
 function exportData(){
  const csv=[headers,...rows.map(d=>[d.day,...[d.credit,d.bonus,d.refund,d.credit+d.bonus-d.refund].map(v=>(v/100).toFixed(2))])].map(r=>r.join(";")).join("\r\n");
  const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download="sinaq-"+(monthly?"ay":"gun")+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section className="card min-w-0 space-y-3 p-4 text-sm">
 <h2 className="font-bold">Xidmət satışı · son 12 ay · sınaq AZN</h2>
 <div className="flex flex-wrap justify-between gap-3"><label><input type="checkbox" checked={monthly} onChange={e=>setMonthly(e.target.checked)}/> Aylar üzrə</label><button onClick={exportData} disabled={!rows.length} className="font-bold text-brand-700">Excel üçün CSV ↓</button></div>
 {!rows.length?<p>Satış yoxdur</p>:<div className="max-h-72 overflow-auto"><table className="w-full whitespace-nowrap text-right"><thead><tr>{headers.map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(d=><tr className="border-t" key={d.day}><td className="p-2">{d.day}</td>{[d.credit,d.bonus,d.refund,d.credit+d.bonus-d.refund].map((v,i)=><td className="p-2" key={i}>{(v/100).toFixed(2)}</td>)}</tr>)}</tbody></table></div>}
 </section>
}
