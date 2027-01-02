import { t } from "../i18n";
import {Quality,Estimate} from "../components/Commerce";
import {useSettings} from "../context/SettingsContext";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { categoryIcon } from "../labels";
import { useAuth } from "../context/AuthContext";
import { Attributes, Spec, fieldsFor, useConfig, keyFor } from "../components/Attributes";
import { ArrowLeft, ChevronRight, Search, Check, Bookmark, Camera, Star, Trash2 } from "lucide-react";
import { FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useBlocker, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, uploadFile } from "../api";
import { Seo } from "../components/Seo";
import { Button, Field, FullSpinner, inputClass } from "../components/ui";
import { useToast } from "../context/ToastContext";
import { conditionLabel } from "../labels";
import { Category, City, Condition, Listing, ListingImage } from "../types";

function suggested(b: string, s: Spec) {
  const parts=s.Model?[s.Model.toLowerCase().startsWith(b.toLowerCase()+" ")?"":b,s.Model,s["Yaddaş"]||s["Prosessor"]||s["Buraxılış ili"],s["Rəng"]||s.RAM]:
    s["Əmlak növü"]?[s["Otaq sayı"]&&s["Otaq sayı"]+" otaqlı",s["Əmlak növü"],s["Sahə (m²)"]&&s["Sahə (m²)"]+" m²",s["Əməliyyat"]]:[];
  return parts.filter(Boolean).join(" ").slice(0,120);
}
type DraftImage = ListingImage & { localId: string };

export function CreateListingPage() {
  const { slug } = useParams(),
    [params] = useSearchParams();
  const draftId = slug ? "" : params.get("draft") || "";
  return <ListingEditor key={slug || draftId || "new"} initialId={draftId} />;
}
function ListingEditor({ initialId }: { initialId: string }) {
  const client = useQueryClient();
  const [draftId, setDraftId] = useState(initialId);
  const [hydrated, setHydrated] = useState(!initialId);

  const { slug } = useParams();
  const navigate = useNavigate();
  const { push } = useToast();
  const [screen, show] = useState<"categories"|"children"|"form">(slug ? "form" : "categories");
  const [parent, browse] = useState<Category>();
  const [query, search] = useState("");
  const feed = useQuery({
    queryKey:["home",""], enabled:screen==="categories", staleTime:120000,
    queryFn:()=>api<{latest:Listing[],popular:Listing[],recommended:Listing[]}>("/api/home")
  });
  const samples = [...(feed.data?.latest||[]), ...(feed.data?.popular||[]), ...(feed.data?.recommended||[])];
  const [images, setImages] = useState<DraftImage[]>([]);
  const [videoUrl, setVideoUrl] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [condition, setCondition] = useState<Condition>("GOOD");
  const [brand, setBrand] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const { user } = useAuth();
  const [cityId, setCityId] = useState(user?.cityId || "");
  const [districtId, setDistrictId] = useState("");

  const [phone, setPhone] = useState(user?.phone || "");
  const [manual, setManual] = useState(false);
  const [specs, setSpecs] = useState<Spec>({});
  const [uploads, setUploads] = useState(0);
  async function track(work: Promise<void>) {
    setUploads((n) => n + 1);
    try {
      await work;
    } finally {
      setUploads((n) => n - 1);
    }
  }
  const [busy, setBusy] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [listingId, setListingId] = useState<string | null>(null);

  const categories = useQuery({
    queryKey: ["categories"],
    queryFn: () => api<{ items: Category[] }>("/api/categories"),
  });
  const cities = useQuery({ queryKey: ["cities"], queryFn: () => api<{ items: City[] }>("/api/cities") });
  const existing = useQuery({
    queryKey: ["edit-listing", slug],
    enabled: Boolean(slug),
    queryFn: () => api<{ listing: Listing }>(`/api/listings/${slug}`),
  });

  useEffect(() => {
    const listing = existing.data?.listing;
    if (!listing || listingId) return;
    setSpecs(listing.specs || {});
    setManual(listing.title !== suggested(listing.brand || "", listing.specs || {}));
    setListingId(listing.id);
    setTitle(listing.title);
    setDescription(listing.description || "");
    setPrice(String(listing.price));
    setCondition(listing.condition);
    setBrand(listing.brand || "");
    setCategoryId(listing.category?.id || "");
    setSubcategoryId(listing.subcategory?.id || "");
    setCityId(listing.city?.id || "");
    setDistrictId(listing.district?.id || "");
    setPhone(listing.phone || "");
    setImages((listing.images || []).map((image, index) => ({ ...image, localId: image.id || String(index) })));
    setVideoUrl(listing.videos?.[0]?.url || "");
  }, [existing.data]);

  const draft = {
    specs,
    title,
    description,
    price,
    condition,
    brand,
    phone,
    categoryId,
    subcategoryId,
    cityId,
    districtId,
    videoUrl,
    images,
  };
  const saved = useQuery({
    queryKey: ["loadDraft", initialId],
    enabled: !!initialId && !hydrated,
    queryFn: () => api<{ items: { id: string; data: typeof draft }[] }>("/api/market/drafts"),
  });
  const record = saved.data?.items.find((item) => item.id === initialId);
  useEffect(() => {
    if (hydrated || !record) return;
    const d = record.data;
    setSpecs(d.specs || {});
    setManual(!!d.title && d.title !== suggested(d.brand, d.specs || {}));
    setTitle(d.title);
    setDescription(d.description);
    setPrice(d.price);
    setBrand(d.brand);
    setPhone(d.phone);
    setCategoryId(d.categoryId);
    setSubcategoryId(d.subcategoryId);
    setCityId(d.cityId);
    setDistrictId(d.districtId);
    setVideoUrl(d.videoUrl);
    setCondition(d.condition);
    setImages(d.images.map((img, i) => ({ ...img, localId: String(i) })));
    if(d.categoryId) show("form");
    setHydrated(true);
  }, [record, hydrated]);
  const formRef = useRef<HTMLFormElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const prompt = useRef<HTMLDialogElement>(null);
  const leaving = useRef(false);
  const ready = hydrated && (!slug || !!listingId);
  const snapshot = JSON.stringify(draft);
  const [baseline, setBaseline] = useState<string>();
  useLayoutEffect(() => {
    if (ready && baseline === undefined) setBaseline(snapshot);
  }, [ready, baseline, snapshot]);
  const dirty = baseline !== undefined && baseline !== snapshot;
  const pending = dirty || !!uploads || busy;
  const blocker = useBlocker(() => !leaving.current && pending);
  const blocked = blocker.state === "blocked";
  useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!leaving.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);
  useLayoutEffect(() => {
    const dialog = prompt.current;
    if (blocked && !dialog?.open) dialog?.showModal();
    if (!blocked) dialog?.close();
  }, [blocked]);
  useLayoutEffect(() => {
    if (!ready) return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    const fit = () => {
      if (viewport.scale !== 1) return;
      formRef.current?.style.setProperty("--editor-height", viewport.height + "px");
      formRef.current?.style.setProperty("--editor-top", viewport.offsetTop + "px");
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        content.current?.contains(active) &&
        active.matches("input,textarea,select") &&
        !active.closest("dialog")
      ) {
        active.scrollIntoView({ block: "nearest" });
      }
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, [ready]);
  useLayoutEffect(() => {
    content.current?.scrollTo(0, 0);
  }, [screen]);
  function closeEditor() {
    if (!busy && !uploads) navigate(slug || draftId ? "/hesab" : "/", { replace: true });
  }
  const [saveError, setSaveError] = useState("");
  async function saveDraft(exit = false) {
    if (uploads || busy) return;
    setBusy(true);
    try {
      const row = await api<{ id: string }>("/api/market/drafts/" + (draftId || "new"), {
        method: "PUT",
        body: JSON.stringify(draft),
      });
      setDraftId(row.id);
      setBaseline(snapshot);
      setSaveError("");
      client.removeQueries({ queryKey: ["loadDraft"] });
      await client.invalidateQueries({ queryKey: ["market"] });
      push("Qaralama hesabınızda saxlanıldı");
      if (exit && blocker.state === "blocked") {
        leaving.current = true;
        blocker.proceed();
      }
    } catch (e) {
      if (exit) setSaveError((e as Error).message);
      else push((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const category = categories.data?.items.find((item) => item.id === categoryId);
  const child = category?.children?.find((c) => c.id === subcategoryId);
  const {settings}=useSettings();
  const fee=settings.staging&&!listingId?category?.testFee||0:0;
  const phoneMode = category?.slug === "telefon";
  const config = useConfig(keyFor(category?.slug || "", child?.slug));
  const city = cities.data?.items.find((item) => item.id === cityId);

  useEffect(()=>{
    if(!phoneMode||!config.data||!specs.Model)return;
    const next={...specs};
    let edited=false;
    for(const f of fieldsFor(config.data,brand,specs)){
      if(f.options.length&&next[f.label]&&!f.options.includes(next[f.label])){
        delete next[f.label];edited=true;
      }
      if(f.required&&f.options.length===1&&next[f.label]!==f.options[0]){
        next[f.label]=f.options[0];edited=true;
      }
    }
    if(edited)setSpecs(next);
  },[phoneMode,config.data,brand,specs]);

  async function addFiles(files: FileList | File[]) {
    const list = Array.from(files).slice(0, 10 - images.length);
    for (const file of list) {
      if (!file.type.startsWith("image/")) {
        push("Yalnız şəkil faylı seçin");
        continue;
      }
      try {
        const saved = await uploadFile("/api/uploads/image?listing=1", file);
        setImages((prev) =>
          prev.length >= 10
            ? prev
            : [
                ...prev,
                {
                  localId: saved.url,
                  url: saved.url,
                  thumbnailUrl: saved.thumbnailUrl || saved.url,
                  isCover: prev.length === 0,
                },
              ],
        );
      } catch (error) {
        push(error instanceof Error ? error.message : "Şəkil yüklənmədi");
      }
    }
  }

  async function addVideo(file: File) {
    try {
      const saved = await uploadFile("/api/uploads/video", file);
      setVideoUrl(saved.url);
    } catch (error) {
      push(error instanceof Error ? error.message : "Video yüklənmədi");
    }
  }

  function reorder(from: number, to: number) {
    setImages((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (uploads || busy) return push("Yükləmə tamamlanana qədər gözləyin");
    if (!images.length) {
      push("Ən azı bir şəkil əlavə edin");

      return;
    }
    const cover = images.findIndex((image) => image.isCover);
    if(fee&&!confirm("Elanı təqdim edərkən sınaq balansından "+(fee/100).toFixed(2)+" ₼ çıxılacaq. Davam edilsin?"))return;
    const payload = {
      ...(!listingId?{acceptedFee:fee}:{}),
      specs,
      title,
      description,
      price: Number(price),
      condition,
      brand: brand || null,
      phone,
      categoryId,
      subcategoryId: subcategoryId || null,
      cityId,
      districtId: districtId || null,
      images: images.map((image, index) => ({
        url: image.url,
        thumbnailUrl: image.thumbnailUrl,
        isCover: cover === -1 ? index === 0 : index === cover,
      })),
      videos: videoUrl ? [{ url: videoUrl }] : [],
    };
    setBusy(true);
    try {
      const path = listingId ? `/api/listings/${listingId}` : "/api/listings";
      const method = listingId ? "PATCH" : "POST";
      const data = await api<{ listing: Listing; message: string }>(path, {
        method,
        body: JSON.stringify(payload),
      });
      if (draftId && !listingId) {
        try {
          await api("/api/market/drafts/" + draftId, { method: "DELETE" });
        } catch {
          push("Qaralama silinmədi");
        }
        client.removeQueries({ queryKey: ["loadDraft"] });
        client.invalidateQueries({ queryKey: ["market"] });
      }
      client.invalidateQueries({queryKey:["market"]});
      client.invalidateQueries({ queryKey: ["mine"] });
      push(data.message);
      leaving.current = true;
      navigate((data.listing as Listing).status === "PENDING" ? "/hesab" : "/elan/" + data.listing.slug, {
        replace: true,
      });
    } catch (error) {
      push(error instanceof Error ? error.message : "Elan saxlanmadı");
    } finally {
      setBusy(false);
    }
  }

  const missing = (message: string) => (
    <main className="mx-auto max-w-md p-8">
      <h1 className="mb-4 text-xl font-bold">{message}</h1>
      <Button onClick={() => navigate("/hesab", { replace: true })}>Hesaba qayıt</Button>
    </main>
  );
  if (!hydrated) return saved.isLoading || record ? <FullSpinner /> : missing("Qaralama tapılmadı.");
  if (slug && (existing.isLoading || (existing.data && !listingId))) return <FullSpinner />;
  if (slug && !listingId) return missing("Elan tapılmadı.");
  function choose(id: string, sub = "") {
    if (categoryId === id && subcategoryId === sub) return;
    setCategoryId(id);
    setSubcategoryId(sub);
    setBrand("");
    setSpecs(specs.Çatdırılma ? {Çatdırılma:"Bəli"} : {});
    if (!manual) setTitle("");
  }
  function change(b: string, s: Spec) {
    setBrand(b);
    setSpecs(specs.Çatdırılma ? {...s,Çatdırılma:"Bəli"} : s);
    if (phoneMode)
      setSubcategoryId(
        category?.children?.find((c) => c.slug === (b === "Apple" ? "iphone" : b.toLowerCase()))?.id || "",
      );
    if (!manual) setTitle(suggested(b, s));
  }
  const details=(
          <section className="sheet-details">
                    {config.data ? (
                      <Attributes
                        config={config.data}
                        brand={brand}
                        specs={specs}
                        phone={phoneMode}
                        change={change}
                      />
                    ) : config.isError ? (
                      <button type="button" onClick={() => config.refetch()}>
                        Yenidən cəhd et
                      </button>
                    ) : (
                      <p>Yüklənir…</p>
                    )}
          </section>
  );
  function publish(e:FormEvent) {
    e.preventDefault();
    if(screen!=="form") return;
      if (!category) return push("Kateqoriya seçin");
      if (!config.data) return push("Xüsusiyyətlər yüklənir");
      if (config.data.brands.length && (!brand || !specs.Model)) return push("Marka və model seçin");
      if (phoneMode && !config.data.models.some((m) => m.brand === brand && m.name === specs.Model))
        return push("Kataloqdan model seçin");
      const missing = fieldsFor(config.data, brand, specs).find(
        (f) =>
          (f.required && !specs[f.label]?.trim()) ||
          (specs[f.label] && f.options.length && !f.options.includes(specs[f.label])),
      );
      if (missing) return push(missing.label + " seçimini yoxlayın");
      if (!images.length) return push("Ən azı bir şəkil əlavə edin");
      if (title.trim().length < 5 || description.trim().length < 20)
        return push("Başlıq ən azı 5, açıqlama 20 simvol olmalıdır");
      if (!price || Number(price) < 0 || Number(price) > 10000000) return push("Qiyməti yoxlayın");
      if (!city || (city.districts?.length && !districtId)) return push("Şəhər və rayon seçin");
      if (!/^(?:994|0)?[0-9]{9}$/.test(phone.replace(/[^0-9]/g, ""))) return push("Telefon nömrəsini yoxlayın");

    void submit(e);
  }
  const all=categories.data?.items || [];
  function children(c:Category){
    const links=c.slug==="elektronika" ? all.filter(x=>["komputer","telefon"].includes(x.slug)) : [];
    return [...links,...(c.children||[]).filter(x=>!links.some(y=>y.slug===x.slug))];
  }
  function open(c:Category){
    if(children(c).length && c.slug!=="telefon"){
      browse(c);
      show("children");
    } else select(c);
  }
  function select(c:Category, sub?:Category){
    choose(c.id,sub?.id);
    search("");
    show("form");
  }
  function back(){
    if(screen==="children") show("categories");
    else if(screen==="categories" && category) show("form");
    else closeEditor();
  }
  function clear(){
    if(!window.confirm("Formadakı məlumatlar təmizlənsin? Saxlanmış qaralama silinməyəcək.")) return;
    setTitle("");setManual(false);setDescription("");setPrice("");setCondition("GOOD");
    setCategoryId("");setSubcategoryId("");setSpecs({});setBrand("");setImages([]);setVideoUrl("");
    setCityId(user?.cityId||"");setDistrictId("");setPhone(user?.phone||"");setDraftId("");
    search("");show("categories");
  }
  function thumb(c:Category){
    const Icon=categoryIcon(c.icon);
    const image=samples.find(x=>x.category?.id===c.id && x.images?.length)?.images?.[0];
    const src=c.imageUrl || image?.thumbnailUrl || image?.url;
    return <span className="cat-photo"><Icon size={23}/>{src && <img src={src} alt="" loading="lazy" onError={e=>e.currentTarget.hidden=true}/>}</span>
  }
  const heading=screen==="children"?parent?.name:slug?"Elanı redaktə et":"Yeni elan";
  const matches=all.filter(c=>[c.name,...children(c).map(x=>x.name)].join(" ").toLocaleLowerCase("az").includes(query.trim().toLocaleLowerCase("az")));
  return (
    <form ref={formRef} className="ad-editor listing-sheet" onSubmit={publish}>
      <Seo title={heading||"Yeni elan"}/>
      <header className="editor-head">
        <div className="sheet-bar">
          <button type="button" aria-label="Geri" onClick={back} disabled={busy||!!uploads}><ArrowLeft size={22}/></button>
          <h1>{heading}</h1>
          {screen==="form"&&!slug && <button type="button" onClick={clear} disabled={busy||!!uploads}>Sil</button>}
        </div>
        {screen==="categories" && <label className="cat-search"><Search size={19}/><input type="search" aria-label="Kateqoriya axtar" placeholder="Kateqoriya axtar" value={query} onChange={e=>search(e.target.value)}/></label>}
      </header>
      <div className="editor-scroll" ref={content}>
        <main className="sheet-main" key={screen}>
        {screen==="categories" ? <section>
          {categories.isLoading ? <p>Yüklənir…</p>:categories.isError ?
            <button type="button" onClick={()=>categories.refetch()}>Yenidən cəhd et</button>:
            !matches.length ? <p>Kateqoriya tapılmadı</p>:
            matches.map(c=><button className="cat-line" type="button" key={c.id} onClick={()=>open(c)}>
              {thumb(c)}<span>{c.name}<small>{children(c).map(x=>x.name).join(", ")}</small></span><ChevronRight size={17}/>
            </button>)}
        </section>:screen==="children" && parent ? <section>
          {children(parent).map(c=><button type="button" className="cat-line" key={c.id}
            onClick={()=>all.some(x=>x.id===c.id)?open(c):select(parent,c)}>
            <span>{c.name}</span>{all.some(x=>x.id===c.id)?<ChevronRight size={18}/>:<i data-selected={c.id===subcategoryId}/>}
          </button>)}
        </section>:<>
          <section>
            <button type="button" className="cat-line" disabled={busy||!!uploads} onClick={()=>show("categories")}>
              {category && thumb(category)}<span><small>Kateqoriya *</small>{child?.name||category?.name||"Seçin"}</span><ChevronRight size={20}/>
            </button>
          </section>
          {phoneMode&&details}
          <section>
            <button className="cat-line" type="button" role="switch" aria-checked={condition==="NEW"} onClick={()=>setCondition(condition==="NEW"?"GOOD":"NEW")}><span>Yeni?</span><b/></button>
            {condition!=="NEW" && <>
                  <Field label={t("Vəziyyət")}>
                    <select
                      className={inputClass}
                      value={condition}
                      onChange={(e) => setCondition(e.target.value as Condition)}
                    >
                      {Object.entries(conditionLabel).filter(([v])=>v!=="NEW").map(([v, k]) => (
                        <option value={v} key={v}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </Field>

            </>}
            <button className="cat-line" type="button" role="switch" aria-checked={!!specs.Çatdırılma} onClick={()=>{
              const next={...specs};
              if(next.Çatdırılma) delete next.Çatdırılma;
              else next.Çatdırılma="Bəli";
              setSpecs(next)
            }}><span>Çatdırılma?</span><b/></button>
          </section>
          {!phoneMode&&details}
          <section className="sheet-media">
                <div
                  className="photo-box"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (event.dataTransfer.files.length) void track(addFiles(event.dataTransfer.files));
                  }}
                >
                  <Camera className="mx-auto mb-2 text-brand-700" size={32} />
                  <span>Foto əlavə et</span>
                  <label>
                    <input
                      aria-label="Foto əlavə et"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={(event) => {
                        if (event.target.files) void track(addFiles(event.target.files));
                        event.target.value = "";
                      }}
                    />
                  </label>
                </div>

                <small>JPG, PNG, WEBP · 10 şəkilədək · hər biri 8 MB-dək</small>
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                  {images.map((image, index) => (
                    <div
                      key={image.localId}
                      draggable
                      onDragStart={() => setDragIndex(index)}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={() => {
                        if (dragIndex !== null) reorder(dragIndex, index);
                        setDragIndex(null);
                      }}
                      className="relative aspect-square overflow-hidden rounded-2xl bg-paper"
                    >
                      <img src={image.thumbnailUrl} alt="" className="h-full w-full object-cover" />
                      {index>0 && <button type="button" className="absolute bottom-1 left-1 rounded-full bg-white p-2" aria-label="Şəkli sola çək" onClick={()=>reorder(index,index-1)}><ArrowLeft size={16}/></button>}
                      <button
                        type="button"
                        aria-label="Örtük şəkli et"
                        className="absolute left-2 top-2 rounded-full bg-white p-1"
                        onClick={() =>
                          setImages((prev) => prev.map((item, i) => ({ ...item, isCover: i === index })))
                        }
                      >
                        <Star size={16} className={image.isCover ? "fill-ambercta text-ambercta" : ""} />
                      </button>
                      <button
                        type="button"
                        aria-label="Şəkli sil"
                        className="absolute right-2 top-2 rounded-full bg-white p-1"
                        onClick={() => setImages((prev) => prev.filter((_, i) => i !== index))}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>
                <details><summary>Video əlavə et</summary>
                <label className="block text-sm">
                  Video (istəyə bağlı, MP4/WEBM, {import.meta.env.VITE_HTTP_CHAT === "true" ? 4 : 30} MB)
                  <input
                    className="mt-2 block w-full"
                    type="file"
                    accept="video/mp4,video/webm"
                    onChange={(event) => event.target.files?.[0] && void track(addVideo(event.target.files[0]))}
                  />
                </label>
                {videoUrl ? (
                  <button type="button" className="text-sm text-red-700" onClick={() => setVideoUrl("")}>
                    Videonu sil
                  </button>
                ) : null}
                </details>
          </section>
          <section>
                  <Field label="Qiymət (₼)">
                    <input
                      className={inputClass}
                      required
                      type="number"
                      min={0}
                      max={10000000}
                      step="0.01"
                      placeholder="0"
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                    />
                  </Field>
                <Estimate category={categoryId} brand={brand} model={specs.Model||""} condition={condition} storage={specs["Yaddaş"]||""} apply={setPrice}/>
                <Field label={t("Şəhər")}>
                  <select
                    className={inputClass}
                    value={cityId}
                    onChange={(event) => {
                      setCityId(event.target.value);
                      setDistrictId("");
                    }}
                    required
                  >
                    <option value="">Seçin</option>
                    {cities.data?.items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </Field>
                {!!city?.districts?.length && (
                <Field label="Rayon">
                  <select
                    className={inputClass}
                    value={districtId}
                    onChange={(event) => setDistrictId(event.target.value)}
                    required={Boolean(city?.districts?.length)}
                  >
                    <option value="">Seçin</option>
                    {city?.districts?.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </Field>
                )}
          </section>
          <section>
                <Field label="Elanın başlığı">
                  <input
                    required
                    minLength={5}
                    maxLength={120}
                    className={inputClass}
                    value={title}
                    onChange={(e) => {
                      setManual(!!e.target.value);
                      setTitle(e.target.value);
                    }}
                  />
                </Field>
                {manual&&suggested(brand,specs)&&<button type="button" className="break-words text-left text-sm text-brand-700" onClick={()=>{setTitle(suggested(brand,specs));setManual(false)}}>Avtomatik başlıq · {suggested(brand,specs)}</button>}
                <Field label="Açıqlama">
                  <textarea
                    className={inputClass}
                    rows={5}
                    minLength={20}
                    maxLength={5000}
                    required
                    placeholder="İstifadə müddəti, komplektasiya və qüsurlar barədə yazın…"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </Field>
                <p className="text-right text-xs text-mist">{description.length} / 5000 · minimum 20</p>

          </section>
          <section>
            <div className="contact-line"><small>Adınız</small>{user?.firstName} {user?.lastName}</div>
            {user?.email && <div className="contact-line"><small>E-mail</small>{user.email}</div>}
                <Field label={t("Telefon")}>
                  <input
                    className={inputClass}
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="+99450XXXXXXX"
                    required
                  />
                </Field>

          </section>
          <section><Quality title={title} description={description} price={price} city={cityId} photos={new Set(images.map(i=>i.url)).size}/>
          {fee>0&&<p className="font-semibold">Elan haqqı · {(fee/100).toFixed(2)} ₼ · sınaq balansı</p>}</section>
          <section className="sheet-submit">
            <Button type="submit" disabled={busy||!!uploads||!config.data}>{busy?"Saxlanılır…":uploads?"Yüklənir…":slug?"Dəyişiklikləri saxla":"Elan əlavə et"}</Button>
            {!slug && <button type="button" disabled={busy||!!uploads} onClick={()=>saveDraft()}>{draftId&&!dirty?<Check size={17}/>:<Bookmark size={17}/>} {draftId&&!dirty?"Qaralama saxlanıldı":"Qaralama kimi saxla"}</button>}
          </section>
        </>}
        </main>
      </div>
      <dialog
        ref={prompt}
        className="editor-exit"
        aria-labelledby="exit-title"
        onCancel={(e) => {
          e.preventDefault();
          if (!busy && blocker.state === "blocked") {
            setSaveError("");
            blocker.reset();
          }
        }}
      >
        {blocked && (
          <div className="space-y-4 p-6">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
              <Bookmark size={24} />
            </div>
            <h2 id="exit-title" className="text-xl font-bold">
              {slug ? "Dəyişiklikləri saxlamadan çıxırsınız?" : "Elanı qaralama kimi saxlamaq istəyirsiniz?"}
            </h2>
            <p className="text-sm leading-6 text-mist">
              {slug
                ? "Çıxsanız, elanın əvvəlki versiyası qalacaq."
                : "Qaralamanı daha sonra hesabınızdan açıb davam edə bilərsiniz."}
            </p>
            {saveError && (
              <p role="alert" className="text-sm text-red-600">
                {saveError}
              </p>
            )}
            {!slug && (
              <Button
                type="button"
                className="w-full"
                disabled={busy || !!uploads}
                onClick={() => saveDraft(true)}
              >
                {busy ? "Saxlanılır…" : "Saxla və çıx"}
              </Button>
            )}
            <Button
              type="button"
              className="w-full"
              variant="soft"
              disabled={busy}
              onClick={() => {
                setSaveError("");
                blocker.reset();
              }}
            >
              Davam et
            </Button>
            <button
              type="button"
              className="w-full py-2 text-sm font-semibold text-red-600"
              disabled={busy || !!uploads}
              onClick={() => {
                leaving.current = true;
                blocker.proceed();
              }}
            >
              Saxlamadan çıx
            </button>
          </div>
        )}
      </dialog>
    </form>
  );
}
