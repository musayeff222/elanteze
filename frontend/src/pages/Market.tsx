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
        <h1 className="text-3xl font-extrabold">Mağazalar</h1>
        <input
          type="search"
          className={inputClass + " max-w-sm"}
          value={q}
          placeholder="Mağaza axtar"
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
            <Link key={shop.id} to={"/istifadeci/" + shop.id}>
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
          void act("/mine", "PATCH", { ...images, storeAbout: f.get("about"), storeHours: f.get("hours") });
        }}
      >
        <p className="text-sm text-mist">Limit hər ay Bakı vaxtı ilə yenilənir. Silinən elanlar da sayılır.</p>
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
        <Link to="/destek">Dəstək mərkəzi →</Link>
        <Link to="/magazalar">Mağazalar →</Link>
      </div>
      <InstallHelp />
      {store.data?.store && <Customize s={store.data.store} used={store.data.used} />}
      {!!drafts.data?.items.length && (
        <details className="card p-4">
          <summary className="cursor-pointer font-bold">Qaralamalar · {drafts.data.items.length}</summary>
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
  const { settings, reload } = useSettings();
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
      if (!confirm((data.shops ? "Mağazalara" : "Bütün aktiv istifadəçilərə") + " bildiriş göndərilsin?")) return;
    }
    if (await act(path, path.startsWith("/queue/") ? "PATCH" : "POST", data)) el.reset();
  }
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <LifeBuoy />
        {admin ? "Dəstək və idarəetmə" : "Dəstək mərkəzi"}
      </h1>
      {admin && user?.role !== "MODERATOR" && (
        <>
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
              <select className={inputClass} name="scope" aria-label="Alıcılar">
                <option value="shops">Yalnız mağazalar</option>
                <option value="all">Bütün aktiv istifadəçilər</option>
              </select>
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
          {admin && (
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
      <summary className="cursor-pointer font-semibold text-brand-700">ALVER-i telefona quraşdır</summary>
      <p className="my-2">iPhone · Safari-də Paylaş → Əsas ekrana əlavə et</p>
      <p>Android · Chrome menyusu → Tətbiqi quraşdır və ya Əsas ekrana əlavə et</p>
      <p className="mt-2 text-mist">Elanlar və mesajlar üçün internet lazımdır.</p>
    </details>
  );
}
