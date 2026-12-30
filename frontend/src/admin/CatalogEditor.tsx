import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Config, Feature, Model, useConfig } from "../components/Attributes";
import { Field, inputClass, Button } from "../components/ui";
import { useToast } from "../context/ToastContext";
import { Category } from "../types";
import { api } from "../api";

export function CatalogEditor({ categories }: { categories: Category[] }) {
  const [slug, setSlug] = useState("telefon");
  const query = useConfig(slug);
  return (
    <details className="card mb-4 space-y-4 p-4">
      <summary className="cursor-pointer font-bold">Marka, model və elan xüsusiyyətləri</summary>
      <Field label="Kateqoriya">
        <select className={inputClass} value={slug} onChange={(e) => setSlug(e.target.value)}>
          {categories
            .flatMap((c) => [
              c,
              ...(c.children || []).filter((v) => ["televizor", "ehtiyat-hisse"].includes(v.slug)),
            ])
            .map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
        </select>
      </Field>
      {query.data ? (
        <Editor key={slug} initial={query.data} slug={slug} />
      ) : query.isError ? (
        "Yükləmək mümkün olmadı"
      ) : (
        "Yüklənir…"
      )}
    </details>
  );
}
const split = (s: string) =>
  s
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
function FieldEditor({ fields, update }: { fields: Feature[]; update: (fields: Feature[]) => void }) {
  return (
    <div className="space-y-2">
      {fields.map((f, i) => {
        const edit = (patch: Partial<Feature>) => update(fields.map((v, j) => (i === j ? { ...v, ...patch } : v)));
        return (
          <div
            className="grid items-center gap-2 rounded-xl bg-paper p-3 lg:grid-cols-[1fr_2fr_auto_auto]"
            key={i}
          >
            <input
              aria-label="Sahə adı"
              className={inputClass}
              maxLength={65}
              placeholder="Sahə adı"
              value={f.label}
              onChange={(e) => edit({ label: e.target.value })}
            />
            <input
              aria-label="Seçimlər"
              className={inputClass}
              placeholder="Seçimləri vergüllə ayırın"
              defaultValue={f.options.join(", ")}
              onChange={(e) => edit({ options: split(e.target.value) })}
            />
            <label className="text-sm">
              <input type="checkbox" checked={f.required} onChange={(e) => edit({ required: e.target.checked })} />{" "}
              Məcburi
            </label>
            <button className="p-2 text-sm text-red-700" onClick={() => update(fields.filter((_, j) => j !== i))}>
              Sil
            </button>
          </div>
        );
      })}
      <Button variant="ghost" onClick={() => update([...fields, { label: "", options: [], required: false }])}>
        + Sahə
      </Button>
    </div>
  );
}
function Editor({ initial, slug }: { initial: Config; slug: string }) {
  const [data, set] = useState(initial);
  const [brand, setBrand] = useState(initial.brands[0] || "");
  const [newBrand, setNew] = useState("");
  const [idx, pick] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [version, bump] = useState(0);
  const { push } = useToast(),
    client = useQueryClient();
  const model = data.models[idx];
  function edit(m: Partial<Model>) {
    set({ ...data, models: data.models.map((v, i) => (i === idx ? { ...v, ...m } : v)) });
  }
  function add() {
    const fields =
      slug === "telefon"
        ? ["Yaddaş", "RAM", "Rəng"].map((label) => ({
            label,
            required: label === "Yaddaş" || label === "Rəng",
            options: [],
          }))
        : [];
    pick(data.models.length);
    set({ ...data, models: [...data.models, { brand, name: "", fields, pairs: [] }] });
  }
  async function save() {
    setBusy(true);
    try {
      const res = await api<Config>("/api/attributes/" + slug, { method: "PUT", body: JSON.stringify(data) });
      set(res);
      client.setQueryData(["attributes", slug], res);
      bump((n) => n + 1);
      push("Kataloq saxlanıldı");
    } catch (e) {
      push((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <h3 className="font-bold">Kateqoriyanın ümumi sahələri</h3>
      <p className="text-sm text-mist">
        Seçimlər boş qalarsa sərbəst mətn qəbul edilir. Sahənin adını dəyişmək köhnə elanları yeniləmir.
      </p>
      <FieldEditor
        key={"general" + version}
        fields={data.fields}
        update={(fields) => {
          if (fields.length < data.fields.length) bump((n) => n + 1);
          set({ ...data, fields });
        }}
      />
      <div className="flex flex-wrap gap-2 border-t pt-4">
        <input
          className={inputClass + " max-w-xs"}
          placeholder="Yeni marka"
          value={newBrand}
          maxLength={65}
          onChange={(e) => setNew(e.target.value)}
        />
        <Button
          variant="soft"
          disabled={!newBrand.trim() || data.brands.includes(newBrand.trim())}
          onClick={() => {
            const b = newBrand.trim();
            set({ ...data, brands: [...data.brands, b] });
            setBrand(b);
            setNew("");
            pick(-1);
          }}
        >
          Marka əlavə et
        </Button>
      </div>
      {brand && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Marka">
              <select
                className={inputClass}
                value={brand}
                onChange={(e) => {
                  setBrand(e.target.value);
                  pick(-1);
                }}
              >
                {data.brands.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </Field>
            <Field label="Model">
              <select className={inputClass} value={idx} onChange={(e) => pick(Number(e.target.value))}>
                <option value="-1">Model seçin</option>
                {data.models.map((m, i) =>
                  m.brand === brand ? (
                    <option key={i} value={i}>
                      {m.name || "Yeni model"}
                    </option>
                  ) : null,
                )}
              </select>
            </Field>
          </div>
          <Button variant="soft" onClick={add}>
            + Model əlavə et
          </Button>
        </>
      )}
      {model && (
        <div key={idx + "-" + version} className="space-y-3">
          <Field label="Modelin adı">
            <input
              className={inputClass}
              value={model.name}
              maxLength={65}
              onChange={(e) => edit({ name: e.target.value })}
            />
          </Field>
          <FieldEditor
            fields={model.fields}
            update={(fields) => {
              if (fields.length < model.fields.length) bump((n) => n + 1);
              edit({ fields });
            }}
          />
          <Field label="Yaddaş / RAM cütləri (hər sətirdə bir cüt)">
            <textarea
              className={inputClass}
              placeholder="128 GB / 6 GB"
              defaultValue={model.pairs.map((p) => p.join(" / ")).join("\n")}
              onChange={(e) =>
                edit({
                  pairs: e.target.value
                    .split("\n")
                    .filter((v) => v.trim())
                    .map((line) => line.split("/").map((s) => s.trim()) as [string, string]),
                })
              }
            />
          </Field>
          <p className="text-xs text-mist">
            Cütlər boş olduqda bütün kombinasiyalar mümkündür. RAM məlum deyilsə həmin sahəni silin.
          </p>
          <button
            className="text-sm text-red-700"
            onClick={() => {
              if (confirm("Model siyahıdan çıxarılsın?")) {
                set({ ...data, models: data.models.filter((_, i) => idx !== i) });
                pick(-1);
              }
            }}
          >
            Modeli çıxar
          </button>
        </div>
      )}
      <div className="border-t pt-4">
        <Button disabled={busy} onClick={save}>
          Kataloqu saxla
        </Button>
      </div>
    </div>
  );
}
