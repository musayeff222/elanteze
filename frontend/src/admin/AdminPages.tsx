import {usePermissions} from "./People";
import {ShieldCheck,Store,KeyRound} from "lucide-react";
import {CatalogEditor} from "./CatalogEditor";
import {Plan,Access,ExtraStats} from "../pages/Market";
import { ThemeSwitch } from "../components/MarketTools";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import {
  ClipboardList,
  Flag,
  FolderTree,
  ImageIcon,
  LayoutDashboard,
  LogOut,
  MapPinned,
  Menu,
  MessageSquare,
  Search,
  Settings,
  Star,
  Tags,
  Users,
  X,
} from "lucide-react";
import { FormEvent, ReactNode, useState } from "react";
import { Link, NavLink, Outlet, useNavigate, useParams } from "react-router-dom";
import { api, uploadFile } from "../api";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";
import { useToast } from "../context/ToastContext";
import { formatDate, formatPrice } from "../format";
import { categoryIcon, reportReasons, roleLabel, statusLabel } from "../labels";
import { Category, Listing, ListingStatus, User } from "../types";

const actionLabel: Record<string, string> = {
  STAFF_LOGIN:"Heyət girişi",STAFF_LOGIN_FAILED:"Uğursuz giriş",USER_NOTE:"Daxili qeyd",USER_NAME:"Ad dəyişdi",USER_MESSAGE:"Şəxsi bildiriş",
  STAFF_ROLE:"Heyət rolu dəyişdi",SESSION_END:"Sessiyalar bağlandı",CHAT_VIEW:"Yazışmaya baxıldı",LISTING_PROMOTION:"Tanıtım dəyişdi",
  BANNER_CREATE:"Banner yaradıldı", BANNER_UPDATE:"Banner yeniləndi", BANNER_DELETE:"Banner silindi",
  USER_UPDATE: "İstifadəçi yeniləndi",
  USER_DELETE: "İstifadəçi silindi",
  LISTING_APPROVE: "Elan təsdiqləndi",
  LISTING_REJECT: "Elan rədd edildi",
  LISTING_HIDE: "Elan gizlədildi",
  LISTING_RESTORE: "Elan bərpa edildi",
  LISTING_FEATURE: "Elan irəli çəkildi",
  LISTING_SOLD: "Elan satıldı",
  LISTING_DELETE: "Elan silindi",
  LISTING_BULK: "Toplu elan əməliyyatı",
  CATEGORY_CREATE: "Kateqoriya yaradıldı",
  CATEGORY_UPDATE: "Kateqoriya yeniləndi",
  CATEGORY_DELETE: "Kateqoriya silindi",
  REPORT_UPDATE: "Şikayət yeniləndi",
  REVIEW_DELETE: "Bal silindi",
  SETTINGS_UPDATE: "Tənzimləmə dəyişdi",
  CITY_CREATE: "Şəhər əlavə edildi",
  CITY_UPDATE: "Şəhər yeniləndi",
  CITY_DELETE: "Şəhər silindi",
  DISTRICT_CREATE: "Rayon əlavə edildi",
  DISTRICT_DELETE: "Rayon silindi",
};

function isAdmin(role?: string) {
  return role === "ADMIN" || role === "SUPER_ADMIN";
}

export function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const badges = useQuery({
    queryKey: ["admin-badges"],
    queryFn: () => api<{ pending: number; reports: number }>("/api/admin/badges"),
  });
  const admin = isAdmin(user?.role);
  const {settings}=useSettings();
  const links = [
    { to: "/admin", label: "Panel", icon: LayoutDashboard, end: true },
    ...(admin ? [{ to: "/admin/istifadeciler", label: "İstifadəçilər", icon: Users, end: false }] : []),
    ...(admin?[{to:"/admin/magazalar",label:"Mağazalar",icon:Store,end:false}]:[]),
    ...(user?.role==="SUPER_ADMIN"?[{to:"/admin/heyet",label:"İdarə heyəti",icon:ShieldCheck,end:false}]:[]),
    ...(settings.staging&&user?.role==="SUPER_ADMIN"?[{to:"/admin/maliyye",label:"Maliyyə · sınaq",icon:ClipboardList,end:false}]:[]),
    { to: "/admin/elanlar", label: "Elanlar", icon: Tags, end: false, badge: badges.data?.pending },
    ...(admin ? [{ to: "/admin/kateqoriyalar", label: "Kateqoriyalar", icon: FolderTree, end: false }] : []),
    ...(admin ? [{ to: "/admin/seherler", label: "Şəhərlər", icon: MapPinned, end: false }] : []),
    ...(admin ? [{ to: "/admin/bannerler", label: "Bannerlər", icon: ImageIcon, end: false }] : []),
    { to: "/admin/sikayetler", label: "Şikayətlər", icon: Flag, end: false, badge: badges.data?.reports },
    ...(admin ? [{ to: "/admin/reyler", label: "Qiymətləndirmələr", icon: Star, end: false }] : []),
    ...(admin?[{ to: "/admin/yazismalar", label: "Yazışmalar", icon: MessageSquare, end: false }]:[]),
    { to: "/admin/teklifler", label: "Təkliflər", icon: Tags, end: false },
    {to:"/admin/destek",label:"Dəstək və idarəetmə",icon:MessageSquare,end:false},
    {to:"/admin/tehlukesizlik",label:"Təhlükəsizlik",icon:KeyRound,end:false},
    { to: "/admin/jurnal", label: "Jurnal", icon: ClipboardList, end: false },
    ...(user?.role === "SUPER_ADMIN" ? [{ to: "/admin/tenzimlemeler", label: "Tənzimləmələr", icon: Settings, end: false }] : []),
  ];

  return (
    <div className="min-h-screen bg-[#eef1f4] text-ink">
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-[#0c1412] text-white transition md:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex h-16 shrink-0 items-center justify-between px-5">
          <Link to="/admin" className="text-lg font-extrabold" onClick={() => setOpen(false)}>Bərdədə.az idarə</Link>
          <button className="md:hidden" type="button" onClick={() => setOpen(false)} aria-label="Bağla"><X size={18} /></button>
        </div>
        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-6">
          {links.map((item) => (
            <div key={item.to}>{["/admin/istifadeciler","/admin/elanlar","/admin/tehlukesizlik"].includes(item.to)&&<p className="px-3 pb-1 pt-4 text-xs font-medium uppercase tracking-wider text-white/60">{item.to.endsWith("elanlar")?"Moderasiya":item.to.endsWith("istifadeciler")?"Hesablar":"Sistem"}</p>}
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setOpen(false)}
              className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${isActive ? "bg-white text-[#0c1412]" : "text-white/80 hover:bg-white/10"}`}
            >
              <item.icon size={16} />
              <span className="flex-1">{item.label}</span>
              {item.badge ? <span className="rounded-full bg-amber-400 px-2 text-xs font-bold text-ink">{item.badge}</span> : null}
            </NavLink></div>
          ))}
        </nav>
      </aside>
      {open ? <button className="fixed inset-0 z-30 bg-black/40 md:hidden" type="button" aria-label="Menyunu bağla" onClick={() => setOpen(false)} /> : null}
      <div className="md:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-black/5 bg-white px-4">
          <button className="md:hidden" type="button" onClick={() => setOpen(true)} aria-label="Menyu"><Menu /></button>
          <form
            className="relative hidden max-w-md flex-1 sm:block"
            onSubmit={(event) => {
              event.preventDefault();
              navigate(`/admin/elanlar?q=${encodeURIComponent(q.trim())}`);
            }}
          >
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-mist" size={16} />
            <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Elan axtar..." className="w-full rounded-full border border-black/10 bg-[#f4f6f8] py-2 pl-9 pr-3 text-sm outline-none" />
          </form>
          <div className="ml-auto flex items-center gap-3">
            <ThemeSwitch/>
            <a href="/" className="text-sm font-semibold text-mist">Sayta bax</a>
            <div className="text-right text-sm">
              <div className="font-semibold">{user?.firstName} {user?.lastName}</div>
              <div className="text-xs text-mist">{roleLabel[user?.role || "USER"]}</div>
            </div>
            <button
              type="button"
              className="grid h-10 w-10 place-items-center rounded-full bg-[#f4f6f8]"
              aria-label="Çıxış"
              onClick={async () => {
                await logout();
                navigate("/admin/giris");
              }}
            >
              <LogOut size={16} />
            </button>
          </div>
        </header>
        <main className="min-w-0 overflow-x-auto break-words p-3 md:p-6 [&_table]:min-w-[640px]"><Outlet /></main>
      </div>
    </div>
  );
}

function PageTitle({ title, text }: { title: string; text?: string }) {
  return (
    <div className="mb-5">
      <h1 className="text-2xl font-extrabold">{title}</h1>
      {text ? <p className="text-sm text-mist">{text}</p> : null}
    </div>
  );
}

function Pill({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "green" | "amber" | "red" }) {
  const color = { slate: "bg-slate-100 text-slate-700", green: "bg-emerald-50 text-emerald-800", amber: "bg-amber-50 text-amber-900", red: "bg-red-50 text-red-700" }[tone];
  return <span className={`rounded-full px-2 py-1 text-xs font-semibold ${color}`}>{children}</span>;
}

function statusTone(status: string): "slate" | "green" | "amber" | "red" {
  if (status === "ACTIVE" || status === "RESOLVED" || status === "ACCEPTED") return "green";
  if (status === "PENDING" || status === "OPEN" || status === "REVIEWING") return "amber";
  if (status === "REJECTED" || status === "DISMISSED") return "red";
  return "slate";
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (!isAdmin(user?.role)) return <p className="rounded-2xl bg-white p-6 text-sm">Bu bölmə yalnız admin üçündür.</p>;
  return children;
}

type Stats = {
  usersTotal: number;
  usersActive: number;
  listingsTotal: number;
  listingsActive: number;
  listingsPending: number;
  listingsSold: number;
  reportsOpen: number;
  messagesTotal: number;
  listingsByDay: { date: string; count: number }[];
  usersByDay: { date: string; count: number }[];
  listingsByCategory: { name: string; count: number }[];
  recentAudit: { id: string; action: string; createdAt: string; actor?: { firstName: string; lastName: string } | null }[];
  latestListings: { id: string; title: string; slug: string; status: ListingStatus; price: number; createdAt: string }[];
  latestReports: { id: string; reason: string; status: string; listing: { title: string; slug: string } }[];
  latestPeople: { id: string; firstName: string; lastName: string; email: string; role: string; createdAt: string }[];
};

export function AdminDashboard() {
  const live=useQuery({queryKey:["admin-online"],queryFn:()=>api<{count:number}>("/api/market/online"),refetchInterval:60000,retry:false});
  const query = useQuery({ queryKey: ["admin-stats"], queryFn: () => api<Stats>("/api/admin/stats") });
  if(query.isError) return <button onClick={()=>query.refetch()}>Məlumat yüklənmədi · Yenidən cəhd et</button>;
  if (query.isLoading || !query.data) return <p>Yüklənir...</p>;
  const stats = query.data;
  const cards = [
    ["Aktiv sessiyalar · son 5 dəq",live.isError?"—":live.data?.count??"…"],
    ["İstifadəçilər", stats.usersTotal],
    ["Aktiv istifadəçilər", stats.usersActive],
    ["Elanlar", stats.listingsTotal],
    ["Aktiv elanlar", stats.listingsActive],
    ["Gözləyən", stats.listingsPending],
    ["Satılmış", stats.listingsSold],
    ["Açıq şikayət", stats.reportsOpen],
    ["Mesajlar", stats.messagesTotal],
  ];
  return (
    <div className="space-y-6">
      <PageTitle title="Panel" text="Bu gün platformada nə baş verir." />
      <ExtraStats/>
      <OperationsCheck/>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {cards.map(([label, value]) => (
          <article key={String(label)} className="rounded-2xl border border-black/5 bg-white p-4">
            <p className="text-sm text-mist">{label}</p>
            <p className="mt-2 text-3xl font-extrabold">{value}</p>
          </article>
        ))}
      </div>
      <InsightsPanel/>
      <div className="grid gap-4 lg:grid-cols-2">
        <Chart title="Yeni elanlar, 14 gün" rows={stats.listingsByDay} />
        <Chart title="Yeni istifadəçilər, 14 gün" rows={stats.usersByDay} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Son elanlar">
          {stats.latestListings.map((item) => (
            <Link key={item.id} to={`/elan/${item.slug}`} className="flex items-center justify-between gap-3 border-t border-black/5 py-2 text-sm first:border-0">
              <span className="truncate">{item.title}</span>
              <Pill tone={statusTone(item.status)}>{statusLabel[item.status]}</Pill>
            </Link>
          ))}
        </Panel>
        <Panel title="Son şikayətlər">
          {stats.latestReports.map((item) => (
            <Link key={item.id} to={`/admin/sikayetler`} className="block border-t border-black/5 py-2 text-sm first:border-0">
              <span className="font-medium">{item.listing.title}</span>
              <span className="mt-1 block text-mist">{reportReasons.find((reason) => reason.value === item.reason)?.label}</span>
            </Link>
          ))}
        </Panel>
        <Panel title="Son istifadəçilər">
          {stats.latestPeople.map((item) => (
            <div key={item.id} className="flex items-center justify-between border-t border-black/5 py-2 text-sm first:border-0">
              <span>{item.firstName} {item.lastName}</span>
              
            </div>
          ))}
        </Panel>
      </div>
      <Panel title="Son əməliyyatlar">
        {stats.recentAudit.map((item) => (
          <div key={item.id} className="flex justify-between gap-3 border-t border-black/5 py-2 text-sm first:border-0">
            <span>{actionLabel[item.action] || item.action}</span>
            <span className="text-mist">{item.actor ? `${item.actor.firstName} ${item.actor.lastName}` : "Sistem"} · {formatDate(item.createdAt)}</span>
          </div>
        ))}
      </Panel>
    </div>
  );
}

function Chart({ title, rows }: { title: string; rows: { date: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <section className="rounded-2xl border border-black/5 bg-white p-4">
      <h2 className="mb-4 font-bold">{title}</h2>
      <div className="flex h-36 items-end gap-1">
        {rows.map((row) => (
          <div key={row.date} className="flex-1 rounded-t bg-[#0c1412]" style={{ height: `${Math.max(4, (row.count / max) * 100)}%` }} title={`${row.date}: ${row.count}`} />
        ))}
      </div>
    </section>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-black/5 bg-white p-4">
      <h2 className="mb-2 font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Limit({item,category=false,refresh}:{item:{id:string;testFee?:number;monthlyLimit?:number|null;durationDays?:number|null},category?:boolean;refresh:()=>Promise<unknown>}){
 const {push}=useToast();
 const {user}=useAuth(),{settings}=useSettings(),cache=useQueryClient();
 return <details className="my-3 text-sm"><summary className="cursor-pointer font-bold">Elan limiti · {item.monthlyLimit??"Limitsiz"}{category?" / "+(item.durationDays?item.durationDays+" gün":"Standart müddət"):""}</summary>
 <form className="flex flex-wrap items-end gap-2 py-2" onSubmit={async e=>{
   e.preventDefault();const f=new FormData(e.currentTarget);
   try{push((await api<{message:string}>("/api/admin/limits/"+item.id,{method:"PUT",body:JSON.stringify({kind:category?"CATEGORY":"USER",testFee:f.has("fee")?Math.round(Number(f.get("fee"))*100):undefined,monthlyLimit:f.get("limit")?Number(f.get("limit")):null,durationDays:f.get("days")?Number(f.get("days")):null})})).message);await refresh();void cache.invalidateQueries({queryKey:["categories"]})}catch(err){push((err as Error).message)}
 }}>
 {category&&user?.role==="SUPER_ADMIN"&&settings.staging&&<label>Yeni elan haqqı · sınaq AZN<input name="fee" type="number" min="0" max="1000" step=".01" required className="block w-36 rounded-lg border p-2" defaultValue={(item.testFee||0)/100}/></label>}
 <label>Aylıq elan sayı<input className="block w-36 rounded-lg border p-2" type="number" placeholder="Limitsiz" name="limit" min="0" max="100000" defaultValue={item.monthlyLimit??""}/></label>
 {category&&<label>Yayım (gün)<input className="block w-36 rounded-lg border p-2" name="days" type="number" placeholder="Standart" min="1" max="365" defaultValue={item.durationDays??""}/></label>}
 <button className="rounded-lg bg-brand-700 p-2 text-white">Yadda saxla</button></form></details>
}
export function AdminUserDetailPage() {
  const { id = "" } = useParams();
  const { user: me } = useAuth();
  const { push } = useToast();
  const query = useQuery({ queryKey: ["admin-user", id], queryFn: () => api<{ user: User & { adminMemo?:string;blockReason?:string;testCredit?:number;testBonus?:number; listings: Listing[]; emailVerified: boolean; phoneVerified: boolean } }>(`/api/admin/users/${id}`) });
  if (!isAdmin(me?.role)) return <AdminOnly><span /></AdminOnly>;
  if(query.isError) return <button onClick={()=>query.refetch()}>Məlumat yüklənmədi · Yenidən cəhd et</button>;
  if (query.isLoading || !query.data) return <p>Yüklənir...</p>;
  const person = query.data.user;
  async function save(body: { blockReason?:string;isBlocked?: boolean; storeName?:string|null; trustedSeller?:boolean }) {
    try {
      const data = await api<{ message: string }>(`/api/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(body) });
      push(data.message);
      query.refetch();
    } catch (error) {
      push(error instanceof Error ? error.message : "Yenilənmədi");
    }
  }
  return (
    <div className="space-y-4">
      <PageTitle title={`${person.firstName} ${person.lastName}`} text={person.email} />
      <section className="rounded-2xl border border-black/5 bg-white p-4 text-sm">
        <p>{person.phone}</p>
        <form key={person.storeName || "personal"} className="my-3 flex flex-wrap items-center gap-2" onSubmit={e=>{
          e.preventDefault();
          const value=String(new FormData(e.currentTarget).get("store")||"").trim();
          if (!value) return;
          void save({storeName:value});
        }}>
          <input className="rounded-xl border p-2" name="store" required placeholder="Mağaza adı" minLength={2} maxLength={64} defaultValue={person.storeName||""}/>
          <button className="rounded-xl bg-paper p-2">{person.storeName?"Mağaza adını yenilə":"Mağaza et"}</button>
          {person.storeName && <button type="button" className="rounded-xl p-2 text-red-700" onClick={()=>{
            if(window.confirm("Mağaza statusu və bütün izləyicilər silinəcək. Davam edilsin?")) void save({storeName:null});
          }}>Şəxsi profilə çevir</button>}
          <button type="button" className="rounded-xl bg-brand-50 p-2" onClick={()=>save({trustedSeller:!person.trustedSeller})}>{person.trustedSeller?"Etibar nişanını sil":"Etibarlı satıcı nişanı ver"}</button>
        </form>
        {person.testCredit!==undefined&&<p className="my-2">Sınaq balansı · {(person.testCredit/100).toFixed(2)} ₼ · Bonus {((person.testBonus||0)/100).toFixed(2)} ₼</p>}
        {person.blockReason&&<p>Blok səbəbi · {person.blockReason}</p>}
        <div className="my-3 flex flex-wrap gap-3">
          {["Adı dəyiş","Daxili qeyd","Bildiriş göndər"].map((label,i)=><button key={label} className="rounded-xl border p-2" onClick={async()=>{
            const text=prompt(label,i===0?person.firstName+" "+person.lastName:i===1?person.adminMemo||"":"");
            if(!text?.trim()||(i===2&&!confirm(person.firstName+" · Bildiriş göndərilsin?")))return;
            try{push((await api<{message:string}>("/api/admin/users/"+id+"/care",{method:"POST",body:JSON.stringify({kind:["NAME","NOTE","MESSAGE"][i],text})})).message);query.refetch()}catch(e){push((e as Error).message)}
          }}>{label}</button>)}
        </div>
        {person.adminMemo&&<p className="mb-3 break-words rounded-xl bg-paper p-3">Daxili qeyd · {person.adminMemo}</p>}
        <Limit item={person} refresh={query.refetch}/>
        <Access id={person.id}/>
        {person.storeName&&<Plan id={person.id}/>}
        <p className="text-mist">{person.bio}</p>
        <p className="mt-2">E-poçt: {person.emailVerified ? "təsdiqli" : "təsdiqsiz"} · Telefon: {person.phoneVerified ? "təsdiqli" : "təsdiqsiz"}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="rounded-full border px-3 py-2" onClick={async()=>{
            if(!confirm("Aktiv sessiyalar bağlansın?"))return;
            try{push((await api<{message:string}>("/api/admin/users/"+id+"/sessions",{method:"POST"})).message)}catch(e){push((e as Error).message)}
          }}>Sessiyaları bağla</button>
          <Link className="rounded-full border px-3 py-2" to={"/admin/elanlar?owner="+id}>Bütün elanlar</Link>
          <button className="rounded-full bg-[#f4f6f8] px-4 py-2 font-semibold" type="button" onClick={()=>{if(person.isBlocked)return void save({isBlocked:false});const blockReason=prompt("Blok səbəbi");if(blockReason?.trim())void save({isBlocked:true,blockReason})}}>{person.isBlocked ? "Blokdan çıxar" : "Blokla"}</button>
          {me?.role === "SUPER_ADMIN" ? (
            <button className="rounded-full bg-red-600 px-4 py-2 font-semibold text-white" type="button" onClick={async () => {
              if (!confirm("İstifadəçi silinsin?")) return;
              await api(`/api/admin/users/${id}`, { method: "DELETE" });
              push("İstifadəçi silindi");
            }}>Sil</button>
          ) : null}
        </div>
      </section>
      <h2 className="font-bold">Elanları</h2>
      <div className="space-y-2">
        {person.listings?.map((listing) => (
          <Link key={listing.id} to={`/elan/${listing.slug}`} className="block rounded-2xl border border-black/5 bg-white px-4 py-3 text-sm">
            {listing.title} · {formatPrice(listing.price)} · {statusLabel[listing.status]}
          </Link>
        ))}
      </div>
    </div>
  );
}

function Mini({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button className="rounded-full bg-[#f4f6f8] px-3 py-1.5 text-xs font-semibold" type="button" onClick={onClick}>{children}</button>;
}

export function AdminCategoriesPage() {
  const { push } = useToast();
  const query = useQuery({ queryKey: ["admin-categories"], queryFn: () => api<{ items: Category[] }>("/api/admin/categories") });
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const [icon, setIcon] = useState("LayoutGrid");
  async function create(event: FormEvent) {
    event.preventDefault();
    try {
      await api("/api/admin/categories", { method: "POST", body: JSON.stringify({ name, parentId: parentId || null, icon, sortOrder: 0, isActive: true }) });
      setName("");
      query.refetch();
    } catch (error) {
      push(error instanceof Error ? error.message : "Yaradılmadı");
    }
  }
  return (
    <AdminOnly>
      <PageTitle title="Kateqoriyalar" />
      <CatalogEditor categories={query.data?.items||[]}/>
      <form onSubmit={create} className="mb-4 grid gap-2 rounded-2xl border border-black/5 bg-white p-4 md:grid-cols-4">
        <input className="rounded-2xl border px-3 py-2 text-sm" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ad" required />
        <select className="rounded-2xl border px-3 py-2 text-sm" value={parentId} onChange={(event) => setParentId(event.target.value)}>
          <option value="">Əsas kateqoriya</option>
          {query.data?.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <select className="rounded-2xl border px-3 py-2 text-sm" value={icon} onChange={(event) => setIcon(event.target.value)}>
          {["Smartphone", "Tv", "Car", "Home", "Sofa", "Shirt", "Laptop", "Baby", "Dumbbell", "Wrench", "LayoutGrid"].map((item) => <option key={item}>{item}</option>)}
        </select>
        <button className="rounded-full bg-[#0c1412] text-sm font-bold text-white" type="submit">Əlavə et</button>
      </form>
      <div className="space-y-3">
        {query.data?.items.map((category) => {
          const Icon = categoryIcon(category.icon);
          return (
            <article key={category.id} className="rounded-2xl border border-black/5 bg-white p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold"><Icon size={18} /> {category.name}</div>
                <div className="flex gap-2">
                  <Mini onClick={async () => { await api(`/api/admin/categories/${category.id}`, { method: "PATCH", body: JSON.stringify({ isActive: category.isActive === false }) }); query.refetch(); }}>{category.isActive === false ? "Aktiv et" : "Deaktiv et"}</Mini>
                  <button className="text-sm text-red-600" type="button" onClick={async () => {
                    try { await api(`/api/admin/categories/${category.id}`, { method: "DELETE" }); query.refetch(); } catch (error) { push(error instanceof Error ? error.message : "Silinmədi"); }
                  }}>Sil</button>
                </div>
              </div>
              <Limit item={category} category refresh={query.refetch}/>
              <div className="mt-3 flex flex-wrap gap-2">
                {category.children?.map((child) => (
                  <span key={child.id} className="rounded-full bg-[#f4f6f8] px-3 py-1 text-sm">{child.name}
                    <button className="ml-2" type="button" onClick={async () => {
                      try { await api(`/api/admin/categories/${child.id}`, { method: "DELETE" }); query.refetch(); } catch (error) { push(error instanceof Error ? error.message : "Silinmədi"); }
                    }}>×</button>
                  </span>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </AdminOnly>
  );
}

type CityRow = { id: string; name: string; slug: string; districts: { id: string; name: string }[]; _count: { listings: number } };

export function AdminCitiesPage() {
  const { push } = useToast();
  const query = useQuery({ queryKey: ["admin-cities"], queryFn: () => api<{ items: CityRow[] }>("/api/admin/cities") });
  const [name, setName] = useState("");
  const [districtName, setDistrictName] = useState<Record<string, string>>({});
  return (
    <AdminOnly>
      <PageTitle title="Şəhərlər və rayonlar" />
      <form className="mb-4 flex gap-2" onSubmit={async (event) => {
        event.preventDefault();
        try {
          await api("/api/admin/cities", { method: "POST", body: JSON.stringify({ name }) });
          setName("");
          query.refetch();
        } catch (error) {
          push(error instanceof Error ? error.message : "Əlavə olunmadı");
        }
      }}>
        <input className="rounded-2xl border px-3 py-2 text-sm" value={name} onChange={(event) => setName(event.target.value)} placeholder="Yeni şəhər" required />
        <button className="rounded-full bg-[#0c1412] px-4 text-sm font-bold text-white" type="submit">Əlavə et</button>
      </form>
      <div className="space-y-3">
        {query.data?.items.map((city) => (
          <article key={city.id} className="rounded-2xl border border-black/5 bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">{city.name} <span className="text-sm font-normal text-mist">{city._count.listings} elan</span></h2>
              <button className="text-sm text-red-600" type="button" onClick={async () => {
                try { await api(`/api/admin/cities/${city.id}`, { method: "DELETE" }); query.refetch(); } catch (error) { push(error instanceof Error ? error.message : "Silinmədi"); }
              }}>Şəhəri sil</button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {city.districts.map((district) => (
                <span key={district.id} className="rounded-full bg-[#f4f6f8] px-3 py-1 text-sm">{district.name}
                  <button className="ml-2" type="button" onClick={async () => {
                    try { await api(`/api/admin/districts/${district.id}`, { method: "DELETE" }); query.refetch(); } catch (error) { push(error instanceof Error ? error.message : "Silinmədi"); }
                  }}>×</button>
                </span>
              ))}
            </div>
            <form className="mt-3 flex gap-2" onSubmit={async (event) => {
              event.preventDefault();
              try {
                await api(`/api/admin/cities/${city.id}/districts`, { method: "POST", body: JSON.stringify({ name: districtName[city.id] || "" }) });
                setDistrictName((prev) => ({ ...prev, [city.id]: "" }));
                query.refetch();
              } catch (error) {
                push(error instanceof Error ? error.message : "Rayon əlavə olunmadı");
              }
            }}>
              <input className="rounded-full border px-3 py-1.5 text-sm" value={districtName[city.id] || ""} onChange={(event) => setDistrictName((prev) => ({ ...prev, [city.id]: event.target.value }))} placeholder="Rayon" />
              <button className="text-sm font-semibold" type="submit">Əlavə et</button>
            </form>
          </article>
        ))}
      </div>
    </AdminOnly>
  );
}

type BannerRow={categorySlug?:string|null;citySlug?:string|null;id:string;title:string;imageUrl:string;link?:string|null;isActive:boolean;sortOrder:number};
const blankBanner={id:"",title:"",imageUrl:"",link:"",isActive:true,sortOrder:0};
export function AdminBannersPage(){
  const {push}=useToast();
  const client=useQueryClient();
  const [form,setForm]=useState<BannerRow>(blankBanner);
  const [busy,setBusy]=useState(false);
  const path="/api/admin/banners";
  const categories=useQuery({queryKey:["categories"],queryFn:()=>api<{items:Category[]}>("/api/categories")});
  const cities=useQuery({queryKey:["cities"],queryFn:()=>api<{items:{slug:string;name:string}[]}>("/api/cities")});
  const query=useQuery({queryKey:["admin-banners"],queryFn:()=>api<{items:BannerRow[]}>(path)});
  async function save(id:string,changes?:Partial<BannerRow>){
    setBusy(true);
    try{
      await api(path+(id?"/"+id:""),{method:!changes?"DELETE":id?"PATCH":"POST",body:JSON.stringify(changes)});
      if(id===form.id)setForm(blankBanner);
      await Promise.all([query.refetch(),client.invalidateQueries({queryKey:["banners"]})]);
      push("Yadda saxlanıldı");
    }catch(err){push((err as Error).message)}finally{setBusy(false)}
  }
  return <AdminOnly>
    <PageTitle title="Bannerlər" text="Kiçik sıra nömrəsi olan reklam əvvəl görünür."/>
    <form className="card mb-5 grid gap-3 p-4 text-sm" onSubmit={e=>{
      e.preventDefault();
      const {id,title,link,isActive,imageUrl,sortOrder}=form;
      void save(id,{title,imageUrl,link:link||null,isActive,sortOrder,citySlug:form.citySlug||null,categorySlug:form.categorySlug||null});
    }}>
      <input className="rounded-xl border p-3" value={form.title} placeholder="Başlıq" minLength={2} maxLength={80} required onChange={e=>setForm({...form,title:e.target.value})}/>
      <input className="rounded-xl border p-3" placeholder="Keçid · /axtaris və ya https://" value={form.link||""} onChange={e=>setForm({...form,link:e.target.value})}/>
      <div className="flex flex-wrap items-center gap-4">
        <select aria-label="Şəhər" className="rounded-lg border p-2" value={form.citySlug||""} onChange={e=>setForm({...form,citySlug:e.target.value})}><option value="">Bütün şəhərlər</option>{cities.data?.items.map(c=><option key={c.slug} value={c.slug}>{c.name}</option>)}</select>
        <select aria-label="Kateqoriya" className="rounded-lg border p-2" value={form.categorySlug||""} onChange={e=>setForm({...form,categorySlug:e.target.value})}><option value="">Bütün kateqoriyalar</option>{categories.data?.items.map(c=><option key={c.slug} value={c.slug}>{c.name}</option>)}</select>
        <label>Sıra <input className="w-20 rounded-lg border p-2" type="number" min={0} max={9999} required value={form.sortOrder} onChange={e=>setForm({...form,sortOrder:Number(e.target.value)})}/></label>
        <label><input type="checkbox" checked={form.isActive} onChange={e=>setForm({...form,isActive:e.target.checked})}/> Aktiv</label>
      </div>
      <input disabled={busy} type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
        const file=e.target.files?.[0];if(!file)return;
        e.target.value="";setBusy(true);
        try{const img=await uploadFile("/api/uploads/image",file);setForm(old=>({...old,imageUrl:img.url}))}
        catch(err){push((err as Error).message)}finally{setBusy(false)}
      }}/>
      {form.imageUrl&&<img className="h-28 rounded-xl object-cover" src={form.imageUrl} alt={form.title}/>}
      <button disabled={busy||!form.imageUrl} className="rounded-full bg-brand-700 p-3 font-bold text-white disabled:opacity-50">{form.id?"Dəyişiklikləri saxla":"Banner əlavə et"}</button>
      {form.id&&<button type="button" disabled={busy} onClick={()=>setForm(blankBanner)}>Ləğv et</button>}
    </form>
    {query.isError&&<p>Bannerlər yüklənmədi</p>}
    <div className="grid gap-3 lg:grid-cols-2">{query.data?.items.map(row=><article key={row.id} className="card overflow-hidden">
      <img src={row.imageUrl} alt={row.title} className="h-36 w-full object-cover"/>
      <div className="space-y-2 p-4 text-sm">
        <strong>{row.sortOrder} · {row.title} · {row.isActive?"Aktiv":"Gizli"}</strong>
        <p>{row.link}</p>
        <div className="flex gap-4">
          <button disabled={busy} onClick={()=>{setForm(row);window.scrollTo(0,0)}}>Redaktə et</button>
          <button disabled={busy} onClick={()=>save(row.id,{isActive:!row.isActive})}>{row.isActive?"Gizlət":"Göstər"}</button>
          <button disabled={busy} className="text-red-600" onClick={()=>{if(confirm("Banner silinsin?"))void save(row.id)}}>Sil</button>
        </div>
      </div>
    </article>)}</div>
  </AdminOnly>
}

function Pager({page,setPage,more}:{page:number;setPage:(n:number)=>void;more?:boolean}){
 return page>1||more?<div className="flex justify-center gap-4 py-4 text-sm"><button disabled={page===1} onClick={()=>setPage(page-1)}>← Əvvəlki</button>{page}<button disabled={!more} onClick={()=>setPage(page+1)}>Növbəti →</button></div>:null
}
export function AdminReportsPage() {
  const [page,setPage]=useState(1);
  const access=usePermissions(),cache=useQueryClient();
  const [status,filter]=useState(""),[busy,working]=useState(false);
  async function resolve(id:string,decision:string){
    if(busy)return;
    const note=prompt("Nəticə qeydi",decision==="RESOLVED"?"Şikayət həll edildi":"Şikayət əsassızdır");
    if(note===null||!note.trim())return;
    working(true);
    try{
      await api("/api/admin/reports/"+id,{method:"PATCH",body:JSON.stringify({status:decision,adminNote:note})});
      push("Şikayət bağlandı");
      await Promise.all(["admin-badges","admin-stats","admin-reports"].map(k=>cache.invalidateQueries({queryKey:[k]})));
    }catch(err){push((err as Error).message)}finally{working(false)}
  }
  const { push } = useToast();
  const query = useQuery({
    queryKey: ["admin-reports",page,status],
    queryFn: () => api<{ hasMore:boolean; items: { id: string; reason: string; details?: string | null; status: string; listing: { title: string; slug: string }; reporter: { firstName: string; lastName: string } }[] }>("/api/admin/reports?page="+page+"&status="+status),
  });
  return (
    <div>
      <PageTitle title="Şikayətlər" /><select aria-label="Status" className="mb-3 rounded-xl border p-2" value={status} onChange={e=>{filter(e.target.value);setPage(1)}}><option value="">Hamısı</option><option value="OPEN">Açıq</option><option value="REVIEWING">Baxılır</option><option value="RESOLVED">Həll edildi</option><option value="DISMISSED">Rədd edildi</option></select>
        {query.isError?<button onClick={()=>query.refetch()}>Yüklənmədi · Yenidən cəhd et</button>:query.isLoading?<p>Yüklənir…</p>:!query.data?.items.length?<p>Nəticə yoxdur</p>:null}
        <Pager page={page} setPage={setPage} more={query.data?.hasMore}/>
      <div className="space-y-3">
        {query.data?.items.map((report) => (
          <article key={report.id} className="rounded-2xl border border-black/5 bg-white p-4 text-sm">
            <div className="flex items-start justify-between gap-3">
              <Link to={`/elan/${report.listing.slug}`} className="font-semibold">{report.listing.title}</Link>
              <Pill tone={statusTone(report.status)}>{report.status}</Pill>
            </div>
            <p className="mt-1">{reportReasons.find((item) => item.value === report.reason)?.label}</p>
            <p className="text-mist">{report.details}</p>
            <p className="mt-1 text-mist">{report.reporter.firstName} {report.reporter.lastName}</p>
            {access?.canWrite&&access.policy?.reports&&["OPEN","REVIEWING"].includes(report.status)&&<div className="mt-3 flex gap-2">
              <Mini onClick={()=>resolve(report.id,"RESOLVED")}>Həll et</Mini>
              <Mini onClick={()=>resolve(report.id,"DISMISSED")}>Rədd et</Mini>
            </div>}
          </article>
        ))}
      </div>
    </div>
  );
}

export function AdminReviewsPage() {
  const [page,setPage]=useState(1);
  const query = useQuery({
    queryKey: ["admin-reviews",page],
    queryFn: () => api<{ hasMore:boolean; items: { id: string; rating: number; reviewer: { firstName: string; lastName: string }; reviewee: { firstName: string; lastName: string }; listing: { title: string } }[] }>("/api/admin/reviews?page="+page),
  });
  return (
    <AdminOnly>
      <PageTitle title="Qiymətləndirmələr" />
        {query.isError?<button onClick={()=>query.refetch()}>Yüklənmədi · Yenidən cəhd et</button>:query.isLoading?<p>Yüklənir…</p>:!query.data?.items.length?<p>Nəticə yoxdur</p>:null}
        <Pager page={page} setPage={setPage} more={query.data?.hasMore}/>
      <div className="space-y-2">
        {query.data?.items.map((review) => (
          <article key={review.id} className="flex items-center justify-between rounded-2xl border border-black/5 bg-white p-4 text-sm">
            <div>
              <p className="font-semibold">{review.reviewer.firstName} → {review.reviewee.firstName} · {review.rating}/5</p>
              <p>{review.listing.title}</p>

            </div>
            <button className="rounded-full bg-red-600 px-3 py-1.5 text-xs font-semibold text-white" type="button" onClick={async () => { await api(`/api/admin/reviews/${review.id}`, { method: "DELETE" }); query.refetch(); }}>Sil</button>
          </article>
        ))}
      </div>
    </AdminOnly>
  );
}

type ConversationRow = {
  id: string;
  lastMessageAt: string;
  listing: { title: string; slug: string; price: number };
  buyer: { firstName: string; lastName: string };
  seller: { firstName: string; lastName: string };
  messages: { body?: string | null }[];
  _count: { messages: number };
};

export function AdminConversationsPage() {
  const [page,setPage]=useState(1);
  const [chatPage,setChatPage] = useState(1);
  const { id } = useParams();
  const list = useQuery({ queryKey: ["admin-chats",page], queryFn: () => api<{ hasMore:boolean; items: ConversationRow[] }>("/api/admin/conversations?page="+page) });
  const detail = useQuery({
    queryKey: ["admin-chat", id, chatPage],
    enabled: Boolean(id),
    queryFn: () => api<{ conversation: { hasMore:boolean; listing: { title: string; slug: string }; buyer: { firstName: string; lastName: string }; seller: { firstName: string; lastName: string }; messages: { id: string; body?: string | null; imageUrl?: string | null; createdAt: string; sender: { firstName: string; lastName: string } }[] } }>(`/api/admin/conversations/${id}?page=${chatPage}`),
  });
  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <div>
        <PageTitle title="Yazışmalar" text="Yalnız baxış. Mesaj göndərilmir." />
        {list.isError?<button onClick={()=>list.refetch()}>Yüklənmədi · Yenidən cəhd et</button>:list.isLoading?<p>Yüklənir…</p>:!list.data?.items.length?<p>Nəticə yoxdur</p>:null}
        <Pager page={page} setPage={setPage} more={list.data?.hasMore}/>
        <div className="space-y-2">
          {list.data?.items.map((item) => (
            <Link onClick={()=>setChatPage(1)} key={item.id} to={`/admin/yazismalar/${item.id}`} className={`block rounded-2xl border bg-white p-3 text-sm ${item.id === id ? "border-[#0c1412]" : "border-black/5"}`}>
              <div className="font-semibold">{item.listing.title}</div>
              <div className="text-mist">{item.buyer.firstName} → {item.seller.firstName} · {item._count.messages} mesaj</div>
              <div className="truncate">{item.messages[0]?.body || "Şəkil və ya boş mesaj"}</div>
            </Link>
          ))}
        </div>
      </div>
      <section className="rounded-2xl border border-black/5 bg-white p-4">
        {!id ? <p className="text-sm text-mist">Yazışma seçin.</p> : null}
        {detail.data ? (
          <div className="space-y-3">
            <Link className="font-bold" to={`/elan/${detail.data.conversation.listing.slug}`}>{detail.data.conversation.listing.title}</Link>
            <p className="text-sm text-mist">{detail.data.conversation.buyer.firstName} və {detail.data.conversation.seller.firstName}</p>
            <div className="flex justify-between"><button disabled={!detail.data.conversation.hasMore} onClick={()=>setChatPage(chatPage+1)}>← Əvvəlki</button>
            <button disabled={chatPage===1} onClick={()=>setChatPage(chatPage-1)}>Daha yeni →</button></div>
            {detail.data.conversation.messages.map((message) => (
              <article key={message.id} className="rounded-2xl bg-[#f4f6f8] px-3 py-2 text-sm">
                <div className="text-xs font-semibold">{message.sender.firstName} {message.sender.lastName}</div>
                {message.imageUrl ? <img src={message.imageUrl} alt="" className="mt-2 max-h-40 rounded-xl" /> : null}
                <p>{message.body}</p>
                <p className="text-xs text-mist">{formatDate(message.createdAt)}</p>
              </article>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}

export function AdminOffersPage() {
  const [page,setPage]=useState(1);
  const query = useQuery({
    queryKey: ["admin-offers",page],
    queryFn: () => api<{ hasMore:boolean; items: { id: string; amount: number; status: string; message?: string | null; createdAt: string; listing: { title: string; slug: string; price: number }; buyer: { firstName: string; lastName: string } }[] }>("/api/admin/offers?page="+page),
  });
  return (
    <div>
      <PageTitle title="Təkliflər" text="Alıcıların qiymət təklifləri. Yalnız baxış." />
        {query.isError?<button onClick={()=>query.refetch()}>Yüklənmədi · Yenidən cəhd et</button>:query.isLoading?<p>Yüklənir…</p>:!query.data?.items.length?<p>Nəticə yoxdur</p>:null}
        <Pager page={page} setPage={setPage} more={query.data?.hasMore}/>
      <div className="overflow-x-auto rounded-2xl border border-black/5 bg-white">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs uppercase text-mist"><tr><th className="px-4 py-3">Elan</th><th>Alıcı</th><th>Təklif</th><th>Status</th><th>Tarix</th></tr></thead>
          <tbody>
            {query.data?.items.map((offer) => (
              <tr key={offer.id} className="border-t border-black/5">
                <td className="px-4 py-3"><Link to={`/elan/${offer.listing.slug}`}>{offer.listing.title}</Link><div className="text-mist">Elan: {formatPrice(offer.listing.price)}</div></td>
                <td>{offer.buyer.firstName} {offer.buyer.lastName}</td>
                <td>{formatPrice(offer.amount)}<div className="text-mist">{offer.message}</div></td>
                <td><Pill tone={statusTone(offer.status)}>{{ PENDING: "Gözləyir", ACCEPTED: "Qəbul edilib", REJECTED: "Rədd edilib" }[offer.status] || offer.status}</Pill></td>
                <td>{formatDate(offer.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminAuditPage() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["admin-audit", q, page],
    queryFn: () => api<{ items: { id: string; action: string; meta?:Record<string,unknown>; entity: string; entityId?:string; createdAt: string; actor?: { firstName: string; lastName: string } | null }[]; page: number; pages: number }>(`/api/admin/audit?q=${encodeURIComponent(q)}&page=${page}`),
  });
  return (
    <div>
      <PageTitle title="Əməliyyat jurnalı" />
      {query.isError&&<button onClick={()=>query.refetch()}>Jurnal yüklənmədi · Yenidən cəhd et</button>}
      <div className="mb-3 flex flex-wrap gap-2">{[["","Hamısı"],["STAFF_LOGIN","Girişlər"],["STAFF_ROLE","Rollar"],["LISTING_","Elanlar"],["CHAT_VIEW","Yazışmalara baxış"]].map(([key,label])=><button key={key} className={"rounded-xl px-3 py-2 text-sm "+(q===key?"bg-brand-700 text-white":"bg-white")} onClick={()=>{setQ(key);setPage(1)}}>{label}</button>)}</div>
      <input className="mb-4 rounded-2xl border px-3 py-2 text-sm" value={q} onChange={(event) => { setQ(event.target.value); setPage(1); }} placeholder="Ad, əməliyyat, obyekt və ya ID" />
      <div className="overflow-x-auto rounded-2xl border border-black/5 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-mist"><tr><th className="px-4 py-3">Əməliyyat</th><th>Kim</th><th>Obyekt</th><th>Tarix</th></tr></thead>
          <tbody>
            {query.data?.items.map((item) => (
              <tr key={item.id} className="border-t border-black/5">
                <td className="px-4 py-3">{actionLabel[item.action] || item.action}
                {item.meta&&Object.keys(item.meta).length>0&&<details><summary className="cursor-pointer text-xs text-brand-700">Ətraflı</summary>{Object.entries(item.meta).map(([k,v])=><p key={k}>{k} · {String(v)}</p>)}</details>}</td>
                <td>{item.actor ? `${item.actor.firstName} ${item.actor.lastName}` : "—"}</td>
                <td>{item.entity}<small className="block text-mist">{item.entityId}</small></td>
                <td>{new Date(item.createdAt).toLocaleString("az-AZ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {query.data && query.data.pages > 1 ? (
        <div className="mt-3 flex gap-2">
          <Mini onClick={() => setPage((value) => Math.max(1, value - 1))}>Əvvəlki</Mini>
          <span className="py-1 text-sm">{query.data.page} / {query.data.pages}</span>
          <Mini onClick={() => setPage(Math.min(query.data.pages,page+1))}>Növbəti</Mini>
        </div>
      ) : null}
    </div>
  );
}

export function AdminSettingsPage() {
  const { user } = useAuth();
  const { push } = useToast();
  const { reload } = useSettings();
  const query = useQuery({ queryKey: ["admin-settings"], queryFn: () => api<Record<string, string>>("/api/admin/settings"), enabled: user?.role === "SUPER_ADMIN" });
  const [form, setForm] = useState<Record<string, string> | null>(null);
  if (user?.role !== "SUPER_ADMIN") return <p className="rounded-2xl bg-white p-6 text-sm">Tənzimləmələr yalnız baş admin üçündür.</p>;
  const data = form || query.data;
  if (query.isError)return <button onClick={()=>query.refetch()}>Yüklənmədi · Yenidən cəhd et</button>;
  if (!data) return <p>Yüklənir...</p>;
  function set(key: string, value: string) {
    setForm({ ...(form || query.data || {}), [key]: value });
  }
  const fields: [string, string][] = [
    ["siteName", "Sayt adı"],
    ["phone", "Telefon"],
    ["email", "E-poçt"],
    ["whatsapp", "WhatsApp"],
    ["instagram", "Instagram"],
    ["facebook", "Facebook"],
    ["tiktok", "TikTok"],
    ["seoTitle", "SEO başlıq"],
    ["seoDescription", "SEO açıqlama"],
  ];
  return (
    <form className="max-w-2xl space-y-3 rounded-2xl border border-black/5 bg-white p-5" onSubmit={async (event) => {
      event.preventDefault();
      try {
        await api("/api/admin/settings", { method: "PATCH", body: JSON.stringify(form || query.data) });
        push("Tənzimləmələr yadda saxlandı");
        reload();
        query.refetch();
      } catch (error) {
        push(error instanceof Error ? error.message : "Saxlanmadı");
      }
    }}>
      <PageTitle title="Tənzimləmələr" />
      <fieldset><legend className="text-sm font-bold">Saytın əsas rəngi</legend>
      <div className="mt-2 flex flex-wrap gap-2">{[["green","Yaşıl","#0b6244"],["blue","Mavi","#1d4ed8"],["plum","Bənövşəyi","#6d28d9"],["rust","Kərpic","#9a3412"]].map(([key,name,hex])=><button type="button" key={key} className="spec-choice" aria-pressed={(data.themeColor||"green")===key} onClick={()=>set("themeColor",key)}><span className="h-5 w-5 rounded-full" style={{backgroundColor:hex}}/>{name}</button>)}</div>
      </fieldset>
      {fields.map(([key, label]) => (
        <label key={key} className="block text-sm font-medium">
          {label}
          {key === "seoDescription" ? (
            <textarea className="mt-1 w-full rounded-2xl border px-3 py-2" rows={3} value={data[key] || ""} onChange={(event) => set(key, event.target.value)} />
          ) : (
            <input className="mt-1 w-full rounded-2xl border px-3 py-2" value={data[key] || ""} onChange={(event) => set(key, event.target.value)} />
          )}
        </label>
      ))}
      <label className="block text-sm">Logo
        <input className="mt-2 block" type="file" accept="image/jpeg,image/png,image/webp" onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          const uploaded = await uploadFile("/api/uploads/image", file);
          set("logoUrl", uploaded.url);
        }} />
      </label>
      <label className="block text-sm">Favicon
        <input className="mt-2 block" type="file" accept="image/jpeg,image/png,image/webp" onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          const uploaded = await uploadFile("/api/uploads/image", file);
          set("faviconUrl", uploaded.url);
        }} />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={data.autoApproveListings === "true"} onChange={(event) => set("autoApproveListings", event.target.checked ? "true" : "false")} />
        Elanlar avtomatik təsdiqlənsin
      </label>
      <button className="rounded-full bg-[#0c1412] px-5 py-2 text-sm font-bold text-white" type="submit">Yadda saxla</button>
    </form>
  );
}

export { AdminListingsPage } from "./AdminListings";


const measures:Record<string,string>={
  users:"Qeydiyyat",listings:"Yeni elan",sold:"Satılmış",messages:"Mesaj",
  offers:"Təklif",favorites:"Favori",searches:"Saxlanan axtarış",follows:"Mağaza izləməsi",reports:"Şikayət"
};
type Insights={current:Record<string,number>;previous:Record<string,number>;top:{id:string;title:string;viewCount:number}[]};
function InsightsPanel(){
  const [days,setDays]=useState(30);
  const {data,isError}=useQuery({queryKey:["insights",days],queryFn:()=>api<Insights>("/api/admin/insights?days="+days)});
  return <section className="card space-y-4 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-bold">Əvvəlki dövrlə müqayisə</h2>
      <select className="rounded-xl border p-2" aria-label="Dövr" value={days} onChange={e=>setDays(Number(e.target.value))}>
        {[7,30,90].map(n=><option key={n} value={n}>Son {n} gün</option>)}
      </select>
    </div>
    {!data?(isError?"Statistika yüklənmədi":"Yüklənir…"):<>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
        {Object.entries(measures).map(([k,label])=>{
          const diff=data.current[k]-data.previous[k];
          return <div key={k} className="rounded-xl bg-paper p-3 text-sm">
            <div>{label}</div><b className="mr-3 text-xl">{data.current[k]}</b>
            <span className="text-mist">əvvəl {data.previous[k]} ({diff>0?"+":""}{diff})</span>
          </div>
        })}
      </div>
      <h3 className="font-semibold">Dövrdə yaradılan elanlar · ən çox baxılanlar</h3>
      {data.top.map(item=><div key={item.id} className="flex justify-between gap-3 text-sm"><span>{item.title}</span><b>{item.viewCount}</b></div>)}
    </>}
  </section>
}

function OperationsCheck(){
 const {user}=useAuth();
 const enabled=user?.role==="ADMIN"||user?.role==="SUPER_ADMIN";
 const {data,isError,refetch}=useQuery({queryKey:["admin-check",user?.id],enabled,queryFn:()=>api<{
  backup:string|null;checks:Record<string,boolean>;risks:{user?:{id:string;firstName:string;lastName:string};count:number}[]
 }>("/api/admin/operations-check")});
 if(!enabled)return null;
 if(!data)return isError?<button onClick={()=>refetch()}>Sistem məlumatı alınmadı · Yenilə</button>:null;
 return <div className="grid gap-4 lg:grid-cols-2">
 <section className="card space-y-3 p-4"><div className="flex justify-between"><h2 className="font-bold">Sistem vəziyyəti</h2><button onClick={()=>refetch()} className="text-sm text-brand-700">Yenilə</button></div>
 <p className="text-sm">Verilənlər bazası ilə bağlantı var</p>
 <div className="flex flex-wrap gap-2">{Object.entries(data.checks).map(([key,v])=><span className={"rounded-lg px-2 py-1 text-xs "+(v?"bg-emerald-50 text-emerald-900":"bg-amber-50 text-amber-900")} key={key}>{key} · {v?"ayarlanıb":"natamam"}</span>)}</div>
 <p className="text-xs text-mist">Yalnız ayarlar yoxlanılır. Mesaj göndərilmir.</p>
 <p className="border-t pt-3 text-sm">Son ehtiyat nüsxəsi · {data.backup?new Date(data.backup).toLocaleString("az-AZ"):"Qeyd yoxdur"}</p>
 {data.backup&&Date.now()-Date.parse(data.backup)>36*3600000&&<p className="text-amber-700">36 saatdan çox vaxt keçib.</p>}</section>
 <section className="card space-y-3 p-4"><h2 className="font-bold">Yoxlanmalı hesablar</h2>
 <p className="text-xs text-mist">Risk işarəsi olan aktiv və gözləyən elanlara görə ilk 10 satıcı. Hesablar avtomatik bloklanmır.</p>
 {!data.risks.length&&<p className="text-sm">Yoxlama üçün hesab yoxdur</p>}
 {data.risks.map(({user:u,count})=>u&&<Link key={u.id} className="flex justify-between border-t py-2 text-sm" to={"/admin/elanlar?risk=1&owner="+u.id}><span>{u.firstName} {u.lastName}</span><strong>{count} elan →</strong></Link>)}
 <Link className="block text-sm text-brand-700" to="/admin/elanlar?risk=1">Bütün riskli elanlar →</Link></section></div>
}
