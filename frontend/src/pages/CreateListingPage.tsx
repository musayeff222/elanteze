import { t } from "../i18n";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { categoryIcon } from "../labels";
import { useAuth } from "../context/AuthContext";
import { Attributes, Spec, fieldsFor, useConfig, keyFor, SpecTable } from "../components/Attributes";
import { ArrowLeft, ArrowRight, X, Check, Bookmark, Package, Camera, Star, Trash2 } from "lucide-react";
import { FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useBlocker, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, uploadFile } from "../api";
import { Seo } from "../components/Seo";
import { Button, Field, FullSpinner, inputClass } from "../components/ui";
import { useToast } from "../context/ToastContext";
import { conditionLabel } from "../labels";
import { Category, City, Condition, Listing, ListingImage } from "../types";

function suggested(b: string, s: Spec) {
  return s.Model ? [b, s.Model, s["Yaddaş"], s["Rəng"]].filter(Boolean).join(" ").slice(0, 120) : "";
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
  const [step, setStep] = useState(0);
  const [images, setImages] = useState<DraftImage[]>([]);
  const [videoUrl, setVideoUrl] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [condition, setCondition] = useState<Condition>("GOOD");
  const [brand, setBrand] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [cityId, setCityId] = useState("");
  const [districtId, setDistrictId] = useState("");
  const { user } = useAuth();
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
  }, [step]);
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
  const phoneMode = category?.slug === "telefon";
  const config = useConfig(keyFor(category?.slug || "", child?.slug));
  const city = cities.data?.items.find((item) => item.id === cityId);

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
      setStep(1);
      return;
    }
    const cover = images.findIndex((image) => image.isCover);
    const payload = {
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
  const steps = ["Məhsul", "Elan", "Əlaqə", "Önizləmə"];
  const cover = images.find((i) => i.isCover) || images[0];
  function choose(id: string, sub = "") {
    if (categoryId === id && subcategoryId === sub) return;
    setCategoryId(id);
    setSubcategoryId(sub);
    setBrand("");
    setSpecs({});
    if (!manual) setTitle("");
  }
  function change(b: string, s: Spec) {
    setBrand(b);
    setSpecs(s);
    if (phoneMode)
      setSubcategoryId(
        category?.children?.find((c) => c.slug === (b === "Apple" ? "iphone" : b.toLowerCase()))?.id || "",
      );
    if (!manual) setTitle(suggested(b, s));
  }
  function advance() {
    if (step === 0) {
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
    }
    if (step === 1) {
      if (!images.length) return push("Ən azı bir şəkil əlavə edin");
      if (title.trim().length < 5 || description.trim().length < 20)
        return push("Başlıq ən azı 5, açıqlama 20 simvol olmalıdır");
      if (!price || Number(price) < 0 || Number(price) > 10000000) return push("Qiyməti yoxlayın");
    }
    if (step === 2) {
      if (!city || (city.districts?.length && !districtId)) return push("Şəhər və rayon seçin");
      if (!/^(?:994|0)?[0-9]{9}$/.test(phone.replace(/[^0-9]/g, ""))) return push("Telefon nömrəsini yoxlayın");
    }
    setStep(step + 1);
  }
  const back = (to: number) => {
    setStep(to);
  };
  const phoneCategory = categories.data?.items.find((c) => c.slug === "telefon");
  return (
    <form
      ref={formRef}
      className="ad-editor"
      onSubmit={(e) => {
        if (step === 3) void submit(e);
        else {
          e.preventDefault();
          advance();
        }
      }}
    >
      <Seo title={listingId ? "Elanı redaktə et" : "Elan yerləşdir"} />
      <header className="editor-head">
        <div className="editor-row">
          <button
            type="button"
            className="editor-icon"
            aria-label="Əvvəlki addım"
            disabled={busy || !!uploads}
            onClick={() => (step ? back(step - 1) : closeEditor())}
          >
            <ArrowLeft size={21} />
          </button>
          <h1 className="flex-1 text-base font-extrabold sm:text-xl">
            {listingId ? "Elanı redaktə et" : "Elan yerləşdir"}
          </h1>
          {!slug && (
            <button
              type="button"
              className="editor-icon editor-save"
              aria-label={draftId ? "Qaralamanı yenilə" : "Qaralama saxla"}
              disabled={busy || !!uploads || !dirty}
              onClick={() => saveDraft()}
            >
              {draftId && !dirty ? <Check size={19} /> : <Bookmark size={19} />}
              <span className="hidden sm:inline">
                {draftId && !dirty ? "Saxlanıldı" : draftId ? "Qaralamanı yenilə" : "Qaralama saxla"}
              </span>
            </button>
          )}
          <button
            type="button"
            className="editor-icon"
            aria-label="Bağla"
            disabled={busy || !!uploads}
            onClick={closeEditor}
          >
            <X size={21} />
          </button>
        </div>
        <nav className="editor-steps" aria-label="Elanın addımları">
          {steps.map((name, i) => (
            <button
              type="button"
              key={name}
              disabled={i >= step || busy || !!uploads}
              aria-current={step === i ? "step" : undefined}
              onClick={() => back(i)}
              data-done={i < step}
            >
              <span>{i < step ? <Check size={13} /> : i + 1}</span>
              {name}
            </button>
          ))}
          <div className="editor-track">
            <div style={{ width: (step + 1) * 25 + "%" }} />
          </div>
        </nav>
      </header>
      <div className="editor-scroll" ref={content}>
        <main className="editor-inner">
          <section key={step} className="editor-panel card min-w-0 space-y-5 p-4 sm:p-7">
            {step === 0 && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl font-bold">{category ? "Məhsul haqqında" : "Nə satırsınız?"}</h2>
                  {category && (
                    <button type="button" className="text-sm font-bold text-brand-700" onClick={() => choose("")}>
                      Dəyiş
                    </button>
                  )}
                </div>
                {!category ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {categories.data?.items.map((c) => {
                      const Icon = categoryIcon(c.icon);
                      return (
                        <button
                          type="button"
                          className="group flex flex-col items-start gap-3 rounded-2xl border border-black/10 p-3 text-left transition hover:border-brand-700 hover:bg-brand-50 sm:p-4"
                          key={c.id}
                          onClick={() => choose(c.id)}
                        >
                          <span className="rounded-xl bg-brand-50 p-2 text-brand-700">
                            <Icon size={24} />
                          </span>
                          <span className="text-sm font-semibold">{c.name}</span>
                        </button>
                      );
                    })}
                    {categories.isLoading && <p>Yüklənir…</p>}
                    {categories.isError && (
                      <button type="button" onClick={() => categories.refetch()}>
                        Yenidən cəhd et
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-3 rounded-2xl bg-paper p-4 text-sm font-bold">
                      <Package size={20} className="shrink-0 text-brand-700" />
                      {phoneMode
                        ? "Elektronika › Telefonlar › Mobil telefonlar"
                        : category.name + (child ? " › " + child.name : "")}
                    </div>
                    {!phoneMode && !!category.children?.length && (
                      <div className="flex flex-wrap gap-2">
                        {category.slug === "elektronika" && phoneCategory && (
                          <button type="button" className="spec-choice" onClick={() => choose(phoneCategory.id)}>
                            Mobil telefonlar
                          </button>
                        )}
                        {category.children.map((c) => (
                          <button
                            type="button"
                            className="spec-choice"
                            aria-pressed={c.id === subcategoryId}
                            key={c.id}
                            onClick={() => choose(category.id, c.id)}
                          >
                            {c.name}
                          </button>
                        ))}
                      </div>
                    )}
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
                    {specs.Model && title && (
                      <div className="rounded-2xl bg-brand-50 px-4 py-3 text-sm">
                        <span className="text-xs text-mist">Elanın başlığı</span>
                        <p className="font-semibold text-brand-800">{title}</p>
                      </div>
                    )}
                    {phoneMode && (
                      <p className="text-xs leading-5 text-mist">
                        Modelə uyğun seçimlər göstərilir. Komplektasiya regiona görə dəyişə bilər. Modeliniz
                        yoxdursa,{" "}
                        <a className="underline" href="/destek" target="_blank" rel="noreferrer">
                          dəstəyə yazın
                        </a>
                        .
                      </p>
                    )}
                  </>
                )}
              </>
            )}
            {step === 1 && (
              <>
                <h2 className="text-xl font-bold">Şəkillər və elan məlumatı</h2>
                <div
                  className="rounded-3xl border-2 border-dashed border-brand-100 bg-brand-50 px-4 py-10 text-center"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (event.dataTransfer.files.length) void track(addFiles(event.dataTransfer.files));
                  }}
                >
                  <Camera className="mx-auto mb-2 text-brand-700" size={32} />
                  <p className="font-semibold">Şəkilləri buraya atın</p>
                  <p className="text-sm text-mist">JPG, PNG və ya WEBP. Ən çox 10 şəkil, hər biri 8 MB.</p>
                  <label className="mt-3 inline-block cursor-pointer rounded-full bg-white px-4 py-2 text-sm font-semibold">
                    Fayl seç
                    <input
                      className="hidden"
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
                <div className="grid gap-3 sm:grid-cols-2">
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
                  <Field label={t("Vəziyyət")}>
                    <select
                      className={inputClass}
                      value={condition}
                      onChange={(e) => setCondition(e.target.value as Condition)}
                    >
                      {Object.entries(conditionLabel).map(([v, k]) => (
                        <option value={v} key={v}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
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
              </>
            )}
            {step === 2 && (
              <>
                <h2 className="text-xl font-bold">Ünvan və əlaqə</h2>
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
                <Field label={t("Telefon")}>
                  <input
                    className={inputClass}
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="+99450XXXXXXX"
                    required
                  />
                </Field>
              </>
            )}
            {step === 3 && (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold">Elanın önizləməsi</h2>
                  <button type="button" className="text-sm font-semibold text-brand-700" onClick={() => back(1)}>
                    Redaktə et
                  </button>
                </div>
                <img
                  className="max-h-96 w-full rounded-2xl bg-paper object-contain"
                  src={cover?.url}
                  alt={title}
                />
                <div className="flex flex-wrap gap-2">
                  {images.map((i) => (
                    <img className="h-14 w-14 rounded-lg object-cover" key={i.url} alt="" src={i.thumbnailUrl} />
                  ))}
                </div>
                {videoUrl && <video controls src={videoUrl} className="max-h-60 w-full" />}
                <div>
                  <strong className="text-2xl text-brand-700">{price} ₼</strong>
                  <h2 className="text-xl font-bold">{title}</h2>
                  <p className="text-sm text-mist">
                    {category?.name} · {conditionLabel[condition]} · {city?.name}{" "}
                    {city?.districts?.find((d) => d.id === districtId)?.name} · {phone}
                  </p>
                </div>
                <SpecTable values={{ ...(brand ? { Marka: brand } : {}), ...specs }} />
                <p className="whitespace-pre-wrap">{description}</p>
              </>
            )}
          </section>
          <aside className="card sticky top-0 hidden space-y-4 p-5 lg:block">
            <h2 className="text-sm font-semibold text-mist">Elan kartı</h2>
            {cover ? (
              <img className="aspect-[4/3] w-full rounded-2xl object-cover" src={cover.thumbnailUrl} alt="" />
            ) : (
              <div className="grid aspect-[4/3] place-items-center rounded-2xl bg-paper text-brand-700/50">
                <Camera size={42} strokeWidth={1.4} />
              </div>
            )}
            <div>
              <strong className="text-xl">{price ? price + " ₼" : "— ₼"}</strong>
              <p className="font-semibold">
                {title || [brand, specs.Model].filter(Boolean).join(" ") || category?.name || "Elanın başlığı"}
              </p>
            </div>
            <SpecTable values={specs} />
            <p className="text-xs text-mist">Məlumatları daxil etdikcə kart yenilənir.</p>
          </aside>
        </main>
      </div>
      <footer className="editor-actions">
        <div className="editor-row">
          <button
            type="button"
            className="editor-prev"
            disabled={busy || !!uploads}
            onClick={() => (step ? back(step - 1) : closeEditor())}
          >
            <ArrowLeft size={17} /> Geri
          </button>
          <Button
            type="submit"
            className="editor-next"
            disabled={busy || !!uploads || (!step && (!category || !config.data))}
          >
            {busy ? "Saxlanılır…" : uploads ? "Yüklənir…" : step === 3 ? "Elanı yayımla" : "Davam et"}
            {step < 3 && <ArrowRight size={18} />}
          </Button>
        </div>
      </footer>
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
