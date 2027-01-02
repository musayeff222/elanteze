import { useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { api } from "../api";
import { inputClass } from "./ui";

export type Spec = Record<string, string>;
export type Feature = { label: string; options: string[]; required: boolean };
export type Model = { brand: string; name: string; fields: Feature[]; pairs: [string, string][] };
export type Config = { fields: Feature[]; brands: string[]; models: Model[] };
export const keyFor = (slug: string, sub?: string) =>
  sub === "televizor" || sub === "ehtiyat-hisse" ? sub : slug;
export function useConfig(slug: string) {
  return useQuery({
    queryKey: ["attributes", slug],
    enabled: !!slug,
    queryFn: () => api<Config>("/api/attributes/" + encodeURIComponent(slug)),
  });
}
export function parseSpecs(raw: string | null): Spec {
  try {
    const o = JSON.parse(raw || "{}");
    if (o && typeof o === "object" && !Array.isArray(o) && Object.values(o).every((v) => typeof v === "string"))
      return o;
  } catch {}
  return {};
}
export function fieldsFor(c: Config | undefined, brand: string, s: Spec) {
  const m = c?.models.find((m) => m.name === s.Model && m.brand === brand);
  return [...(m?.fields || []), ...(c?.fields || [])].map((f) =>
    f.label === "RAM" && m?.pairs.length && s["Yaddaş"]
      ? { ...f, options: m.pairs.filter(([a]) => a === s["Yaddaş"]).map(([, b]) => b) }
      : f,
  );
}
const colors: Spec = {
  black: "#252831",
  white: "#f9faf9",
  gray: "#939392",
  graphite: "#535454",
  silver: "#d5d8dc",
  red: "#c62837",
  blue: "#3461ab",
  green: "#397a56",
  pink: "#edb9c9",
  violet: "#816f97",
  purple: "#836698",
  yellow: "#fdd970",
  gold: "#e5c893",
  orange: "#ed812c",
  navy: "#253553",
  mint: "#a9ddcd",
  midnight: "#273043",
  starlight: "#efe8db",
  sage: "#aab6a1",
  teal: "#348b91",
  ultramarine: "#475ac8",
  lemon: "#faf0b6",
  lilac: "#ccc1dd",
  lavender: "#dfd7f5",
  iceblue: "#c1dce8",
  icyblue: "#accdec",
  titanium: "#b7ac99",
  sunset: "#e5a58e",
  shadow: "#a8a9ad",
  silverblue: "#afc1d2",
  whitesilver: "#ecebf0",
};
function color(name: string) {
  const s = name.toLowerCase().replace("(product)", "");
  const precise: Spec = {
    "ay kölgəsi boz":"#9b9b98","zərif mavi":"#adc7df","qrafit qara":"#25272a","ağ":"#fafafa",
    "ice blue": "#b2d5ea",
    "light blue": "#99c5ef",
    "deep blue": "#1e3651",
    "blue titanium": "#43536a",
    "black titanium": "#363639",
    "white titanium": "#e9e7de",
    "desert titanium": "#ceae92",
    "natural titanium": "#a19c92",
    "sky blue": "#b5d5ec",
    "mist blue": "#c0c9df",
    "awesome lightgray": "#dddcd9",
    "awesome olive": "#888870",
    "cosmic orange": "#ee772e",
    "midnight green": "#47554e",
    "alpine green": "#526550",
    "sierra blue": "#a4baca",
    "pacific blue": "#345361",
    "midnight black": "#14161b",
    "deep purple": "#5c5369",
    "lime green": "#c0db87",
    "diamond silver": "#d2d4de",
    "ocean blue": "#327db8",
    "mint green": "#94c7af",
    "peacock blue": "#0b7889",
    "emerald green": "#317962",
  };
  const plain=s.replace(/\s*\([^)]*\)/g,"").trim();
  const shades:Spec={obsidian:"#252629",porcelain:"#ece9df",hazel:"#7e8985",snow:"#f5f5f5",charcoal:"#484848",grey:"#92989a",coral:"#f27965",cream:"#ede4d4",bay:"#749be1",bronze:"#b68469",copper:"#b97858",lime:"#bedb77",phantom:"#444",cyan:"#52c3dc",brown:"#86644b",beige:"#cebfa5",ocean:"#317c99",peach:"#f7b997",lemon:"#f5df73",iceblue:"#c3d7ec",prism:"#cbd8d8",aurora:"#7dbec7",titanium:"#bdb4a8"};
  return precise[s] || plain.split(/[ /-]/).reverse().map(k=>colors[k]||shades[k]).find(Boolean) || (/^#[0-9a-f]{6}$/.test(s) ? s : "#d6d9de");
}
export function Picker({
  label,
  value,
  items,
  onChange,
  free = false,
  clear = false,
  row = false,
}: {
  label: string;
  value: string;
  items: string[];
  onChange: (v: string) => void;
  free?: boolean;
  clear?: boolean;
  row?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    [q, setQ] = useState("");
  const select = (v: string) => {
    onChange(v);
    dialog.current?.close();
  };
  const list = items.filter((v) =>
    v.toLowerCase().replace(/\s/g, "").includes(q.toLowerCase().replace(/\s/g, "")),
  );
  return (
    <div className="min-w-0">
      <button
        aria-label={label}
        type="button"
        className={row?"cat-line variant-row":inputClass + " flex items-center justify-between gap-2 text-left"}
        onClick={() => {
          setQ("");
          dialog.current?.showModal();
          dialog.current?.querySelector("input")?.focus();
        }}
      >
        <span className="min-w-0">
          <span className="block text-xs text-mist">{label}{row?" *":""}</span>
          <strong className="block truncate">{value || (clear ? "Hamısı" : "Seçin")}</strong>
        </span>
        <ChevronDown size={17} />
      </button>
      <dialog
        className="spec-picker" aria-label={label}
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div className="flex max-h-[78dvh] flex-col gap-3 p-5">
          <div className="flex items-center justify-between">
            <strong className="text-lg">{label}</strong>
            <button type="button" aria-label="Bağla" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          <div className="flex items-center gap-2 rounded-2xl bg-paper px-3">
            <Search size={18} />
            <input
              className="min-w-0 flex-1 bg-transparent py-3 outline-none"
              placeholder={label + " axtar"}
              value={q}
              maxLength={65}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (list.length === 1) select(list[0]);
                }
              }}
            />
          </div>
          <div className="overflow-auto overscroll-contain">
            {clear && (
              <button type="button" className="block py-3 text-brand-700" onClick={() => select("")}>
                Hamısı
              </button>
            )}
            {list.map((v) => (
              <button
                key={v}
                type="button"
                className="flex w-full items-center justify-between border-b border-black/5 px-1 py-3 text-left hover:text-brand-700"
                onClick={() => select(v)}
              >
                <span>{v}</span>
                {v === value ? <Check size={18} /> : row?<span className="h-4 w-4 rounded-full border border-current opacity-30"/>:null}
              </button>
            ))}
            {free && q.trim() && !items.includes(q.trim()) && (
              <button type="button" className="py-3 font-bold text-brand-700" onClick={() => select(q.trim())}>
                “{q.trim()}” seç
              </button>
            )}
            {!list.length && !free && <p className="py-5 text-sm text-mist">Uyğun seçim tapılmadı.</p>}
          </div>
        </div>
      </dialog>
    </div>
  );
}
export function Attributes({
  config,
  brand,
  specs,
  phone,
  filter = false,
  change,
}: {
  config: Config;
  brand: string;
  specs: Spec;
  phone: boolean;
  filter?: boolean;
  change: (brand: string, s: Spec) => void;
}) {
  const suggestions:Record<string,string[]>={
    RAM:["4 GB","8 GB","16 GB","24 GB","32 GB","64 GB","128 GB"],
    SSD:["128 GB","256 GB","512 GB","1 TB","2 TB","4 TB"],
    HDD:["500 GB","1 TB","2 TB"],Prosessor:["Intel Core i3","Intel Core i5","Intel Core i7","Intel Core i9","AMD Ryzen 5","AMD Ryzen 7","Apple M1","Apple M2","Apple M3","Apple M4"],
    Videokart:["Intel UHD","Intel Iris Xe","AMD Radeon","NVIDIA GeForce RTX 3060","NVIDIA GeForce RTX 4060"],
    "Mühərrik (L)":["1.0","1.2","1.4","1.5","1.6","1.8","2.0","2.5","3.0","3.5"],
    "Otaq sayı":["1","2","3","4","5","6"]
  };
  const handset=phone&&!filter;
  const models = config.models.filter((m) => m.brand === brand);
  const fields = fieldsFor(config, brand, specs);
  function update(b: string, s: Spec) {
    for (const k of Object.keys(s)) if (!s[k]) delete s[k];
    for (const f of fieldsFor(config, b, s)) {
      if (f.options.length && !f.options.includes(s[f.label])) delete s[f.label];
      if (!filter && f.required && f.options.length === 1) s[f.label] = f.options[0];
    }
    change(b, s);
  }
  return (
    <div className={handset?"phone-variants":"space-y-4"}>
      {!!config.brands.length ? (
        <div className={handset?"variant-selectors":filter ? "space-y-3" : "grid gap-3 sm:grid-cols-2"}>
          <Picker
            label="Marka" row={handset}
            items={config.brands}
            value={brand}
            free={!phone}
            clear={filter}
            onChange={(b) => {
              if (b !== brand) update(b, {});
            }}
          />
          {brand ? (
            <Picker
              label="Model" row={handset}
              items={models.map((m) => m.name)}
              value={specs.Model || ""}
              free={!phone}
              clear={filter}
              onChange={(v) => {
                if (v !== specs.Model) update(brand, { Model: v });
              }}
            />
          ) : (
            <div className="rounded-2xl bg-paper p-3 text-sm text-mist">Model · Əvvəl markanı seçin</div>
          )}
        </div>
      ) : (
        !config.fields.length && (
          <input
            aria-label="Brend"
            value={brand}
            maxLength={65}
            className={inputClass}
            placeholder="Brend (istəyə bağlı)"
            onChange={(e) => change(e.target.value, specs)}
          />
        )
      )}

      {fields.map((f) => {
        const value = specs[f.label] || "";
        const set = (v: string) => {
          const next = { ...specs, [f.label]: v };
          if (f.label === "Yaddaş" && fields.some(x=>x.label==="Yaddaş"&&x.options.length)) delete next.RAM;
          update(brand, next);
        };

        if(!phone&&!f.options.length&&suggestions[f.label])return <Picker key={f.label} label={f.label} items={suggestions[f.label]} value={value} free clear={filter||!f.required} onChange={set}/>;
        if(!filter&&phone&&f.label==="RAM"&&!specs["Yaddaş"]&&models.some(m=>m.name===specs.Model&&m.pairs.length))return <p key={f.label} className="text-sm text-mist">RAM · Əvvəl yaddaşı seçin</p>;
        if(handset&&f.options.length===1&&f.required)return (
          <div key={f.label} className="variant-fixed"><span>{f.label}</span>
          <strong>{f.label==="Rəng"&&<i style={{backgroundColor:color(f.options[0])}}/>}{f.options[0]}</strong></div>
        );
        if ((!handset&&f.options.length > 10) || (filter && f.options.length > 0))
          return (
            <Picker
              key={f.label}
              label={f.label}
              items={f.options}
              value={value}
              clear={filter || !f.required}
              onChange={set}
            />
          );
        return (
          <div key={f.label} className={handset?"variant-options":"space-y-2"}>
            <div className="text-sm font-semibold">
              {f.label}
              {f.required && !filter ? " *" : ""}
            </div>
            {f.options.length ? (
              <div className="flex flex-wrap gap-2">
                {f.options.map((o) => (
                  <button
                    type="button"
                    className="spec-choice"
                    key={o}
                    aria-pressed={o === value}
                    onClick={() => set(!f.required && value === o ? "" : o)}
                  >
                    {f.label === "Rəng" && (
                      <span
                        className="h-5 w-5 rounded-full border border-black/10"
                        style={{ backgroundColor: color(o) }}
                      />
                    )}
                    {o}
                    {o === value && <Check size={15} />}
                  </button>
                ))}
              </div>
            ) : (
              <input
                aria-label={f.label}
                className={inputClass}
                value={value}
                maxLength={65}
                onChange={(e) => set(e.target.value)}
                required={f.required && !filter}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
export function SpecTable({ values }: { values: Spec }) {
  return Object.keys(values).length ? (
    <dl className="divide-y divide-black/5 text-sm">
      {Object.entries(values).map(([k, v]) => (
        <div className="flex justify-between gap-3 py-2" key={k}>
          <dt className="text-mist">{k}</dt>
          <dd className="text-right font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  ) : null;
}
