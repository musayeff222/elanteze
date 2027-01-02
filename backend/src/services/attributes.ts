import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError } from "../lib/errors";
const label = z
  .string()
  .trim()
  .min(1)
  .max(65)
  .refine((v) => !["__proto__", "constructor", "prototype"].includes(v) && !/[<>\u0000-\u001f]/.test(v));
const field = z.object({ label, required: z.boolean(), options: z.array(label).max(120) });
const model = z.object({
  brand: label,
  name: label,
  fields: z.array(field).max(16),
  pairs: z.array(z.tuple([label, label])).max(80),
});
export const schema = z
  .object({ brands: z.array(label).max(150), fields: z.array(field).max(20), models: z.array(model).max(1200) })
  .superRefine((v, c) => {
    const unique = (a: string[]) => new Set(a.map((x) => x.toLowerCase())).size === a.length;
    const fail = () => c.addIssue({ code: "custom", message: "Təkrar ad, uyğunsuz brend və ya yaddaş seçimi" });
    if (!unique(v.brands) || !unique(v.models.map((m) => m.brand + " / " + m.name))) fail();
    const check = (fs: z.infer<typeof field>[]) => {
      if (!unique(["Model", ...fs.map((f) => f.label)]) || fs.some((f) => !unique(f.options))) fail();
    };
    check(v.fields);
    for (const m of v.models) {
      if (!v.brands.includes(m.brand)) fail();
      check([...v.fields, ...m.fields]);
      if (m.pairs.length) {
        const values = (key: string) => m.fields.find((f) => f.label === key)?.options || [];
        if (
          m.pairs.some(([a, b]) => !values("Yaddaş").includes(a) || !values("RAM").includes(b)) ||
          values("Yaddaş").some((a) => !m.pairs.some(([x]) => x === a)) ||
          values("RAM").some((a) => !m.pairs.some(([, x]) => x === a))
        )
          fail();
      }
    }
  });
export const attrs = z.record(label, label).refine((o) => Object.keys(o).length <= 37);
export const filter = z
  .string()
  .max(3000)
  .refine((s) => {
    try {
      return attrs.safeParse(JSON.parse(s)).success;
    } catch {
      return false;
    }
  });
type Form = z.infer<typeof schema>;
function f(label: string, options: string[] = [], required = true) {
  return { label, options, required };
}
const phones: Form = { brands: ["Samsung", "Apple", "Xiaomi", "Huawei", "HONOR"], fields: [], models: [] };
function phone(
  brand: string,
  name: string,
  storage: string[],
  colors: string[],
  year = "",
  memory: string[] = [],
  sim = "",
) {
  const pairs = memory.flatMap((r, i) => r.split("/").map((x) => [storage[i], x + " GB"] as [string, string]));
  const fields = [f("Yaddaş", storage)];
  if (pairs.length) fields.push(f("RAM", [...new Set(pairs.map((p) => p[1]))]));
  fields.push(f("Rəng", colors));
  if (year) fields.push(f("Buraxılış ili", [year]));
  if (sim) fields.push(f("SIM", [sim]));
  phones.models.push({ brand, name, fields, pairs });
}
// Manufacturer catalogues, market-specific variants only. Capacities are internal storage.
phone("Samsung", "Galaxy A10", ["32 GB"], ["Black", "Blue", "Red"], "2019", ["2"], "Dual SIM");
// Samsung Indonesia A15 and Samsung India A36 / A56 configurations
const a15 = ["Yellow", "Blue", "Blue Black"];
phone("Samsung", "Galaxy A15", ["128 GB", "256 GB"], a15, "", ["8", "8"]);
phone("Samsung", "Galaxy A15 5G", ["256 GB"], a15, "", ["8"]);
phone(
  "Samsung",
  "Galaxy A36 5G",
  ["128 GB", "256 GB"],
  ["Awesome Black", "Awesome Lavender", "Awesome White"],
  "2025",
  ["8", "8/12"],
);
phone(
  "Samsung",
  "Galaxy A56 5G",
  ["128 GB", "256 GB"],
  ["Awesome Olive", "Awesome Lightgray", "Awesome Graphite"],
  "2025",
  ["8", "8/12"],
);
const a = ["Awesome Iceblue", "Awesome Lilac", "Awesome Lemon", "Awesome Navy"];
phone("Samsung", "Galaxy A35 5G", ["128 GB"], a, "2024", ["8"]);
phone("Samsung", "Galaxy A55 5G", ["128 GB", "256 GB"], a, "2024", ["8", "8"]);
for (const n of [24, 25]) {
  const colors =
    n === 24
      ? ["Onyx Black", "Marble Gray", "Cobalt Violet", "Amber Yellow"]
      : ["Navy", "Silver Shadow", "Icyblue", "Mint"];
  const y = "20" + n;
  phone(
    "Samsung",
    "Galaxy S" + n,
    ["128 GB", "256 GB", "512 GB"],
    colors,
    y,
    Array(3).fill(n === 24 ? "8" : "12"),
  );
  phone("Samsung", "Galaxy S" + n + "+", ["256 GB", "512 GB"], colors, y, ["12", "12"]);
  phone(
    "Samsung",
    "Galaxy S" + n + " Ultra",
    ["256 GB", "512 GB", "1 TB"],
    n === 24
      ? ["Titanium Gray", "Titanium Black", "Titanium Violet", "Titanium Yellow"]
      : ["Titanium Silverblue", "Titanium Black", "Titanium Whitesilver", "Titanium Gray"],
    y,
    ["12", "12", "12"],
  );
}
phone(
  "Xiaomi",
  "Redmi Note 13",
  ["128 GB", "256 GB"],
  ["Midnight Black", "Mint Green", "Ice Blue", "Ocean Sunset"],
  "",
  ["6/8", "8"],
  "Dual SIM (Hybrid)",
);
phone(
  "Xiaomi",
  "Redmi Note 14",
  ["128 GB", "256 GB"],
  ["Midnight Black", "Mist Purple", "Lime Green", "Ocean Blue", "Sand Gold"],
  "",
  ["6/8", "8"],
);
phone(
  "HONOR",
  "90",
  ["256 GB", "512 GB"],
  ["Diamond Silver", "Peacock Blue", "Midnight Black", "Emerald Green"],
  "",
  ["8/12", "12"],
);
phone("Huawei", "nova 12i", ["256 GB"], ["Green"], "", ["8"], "Dual SIM");
// https://support.apple.com/en-us/108044
phone("Apple", "iPhone 17e", ["256 GB", "512 GB"], ["Black", "White", "Soft Pink"], "2026");
phone(
  "Apple",
  "iPhone 17 Pro Max",
  ["256 GB", "512 GB", "1 TB", "2 TB"],
  ["Silver", "Cosmic Orange", "Deep Blue"],
  "2025",
);
phone("Apple", "iPhone 17 Pro", ["256 GB", "512 GB", "1 TB"], ["Silver", "Cosmic Orange", "Deep Blue"], "2025");
phone("Apple", "iPhone 17", ["256 GB", "512 GB"], ["Black", "White", "Mist Blue", "Sage", "Lavender"], "2025");
phone(
  "Apple",
  "iPhone Air",
  ["256 GB", "512 GB", "1 TB"],
  ["Space Black", "Cloud White", "Light Gold", "Sky Blue"],
  "2025",
);
phone("Apple", "iPhone 16e", ["128 GB", "256 GB", "512 GB"], ["Black", "White"], "2025");
phone(
  "Apple",
  "iPhone 16 Pro Max",
  ["256 GB", "512 GB", "1 TB"],
  ["Black Titanium", "White Titanium", "Natural Titanium", "Desert Titanium"],
  "2024",
);
phone(
  "Apple",
  "iPhone 16 Pro",
  ["128 GB", "256 GB", "512 GB", "1 TB"],
  ["Black Titanium", "White Titanium", "Natural Titanium", "Desert Titanium"],
  "2024",
);
phone(
  "Apple",
  "iPhone 16 Plus",
  ["128 GB", "256 GB", "512 GB"],
  ["Black", "White", "Pink", "Teal", "Ultramarine"],
  "2024",
);
phone(
  "Apple",
  "iPhone 16",
  ["128 GB", "256 GB", "512 GB"],
  ["Black", "White", "Pink", "Teal", "Ultramarine"],
  "2024",
);
phone(
  "Apple",
  "iPhone 15 Pro Max",
  ["256 GB", "512 GB", "1 TB"],
  ["Black Titanium", "White Titanium", "Blue Titanium", "Natural Titanium"],
  "2023",
);
phone(
  "Apple",
  "iPhone 15 Pro",
  ["128 GB", "256 GB", "512 GB", "1 TB"],
  ["Black Titanium", "White Titanium", "Blue Titanium", "Natural Titanium"],
  "2023",
);
phone(
  "Apple",
  "iPhone 15 Plus",
  ["128 GB", "256 GB", "512 GB"],
  ["Black", "Blue", "Green", "Yellow", "Pink"],
  "2023",
);
phone("Apple", "iPhone 15", ["128 GB", "256 GB", "512 GB"], ["Black", "Blue", "Green", "Yellow", "Pink"], "2023");
phone(
  "Apple",
  "iPhone 14 Pro Max",
  ["128 GB", "256 GB", "512 GB", "1 TB"],
  ["Silver", "Gold", "Space black", "Deep purple"],
  "2022",
);
phone(
  "Apple",
  "iPhone 14 Pro",
  ["128 GB", "256 GB", "512 GB", "1 TB"],
  ["Silver", "Gold", "Space black", "Deep purple"],
  "2022",
);
phone(
  "Apple",
  "iPhone 14 Plus",
  ["128 GB", "256 GB", "512 GB"],
  ["Midnight", "Starlight", "(PRODUCT)RED", "Blue", "Purple", "Yellow"],
  "2022",
);
phone(
  "Apple",
  "iPhone 14",
  ["128 GB", "256 GB", "512 GB"],
  ["Midnight", "Starlight", "(PRODUCT)RED", "Blue", "Purple", "Yellow"],
  "2022",
);
phone(
  "Apple",
  "iPhone SE (3rd generation)",
  ["64 GB", "128 GB", "256 GB"],
  ["(PRODUCT)RED", "Starlight", "Midnight"],
  "2022",
);
phone(
  "Apple",
  "iPhone 13 Pro Max",
  ["128 GB", "256 GB", "512 GB", "1 TB"],
  ["Graphite", "Gold", "Silver", "Sierra blue", "Alpine green"],
  "2021",
);
phone(
  "Apple",
  "iPhone 13 Pro",
  ["128 GB", "256 GB", "512 GB", "1 TB"],
  ["Graphite", "Gold", "Silver", "Sierra blue", "Alpine green"],
  "2021",
);
phone(
  "Apple",
  "iPhone 13",
  ["128 GB", "256 GB", "512 GB"],
  ["(PRODUCT)RED", "Starlight", "Midnight", "Blue", "Pink", "Green"],
  "2021",
);
phone(
  "Apple",
  "iPhone 13 mini",
  ["128 GB", "256 GB", "512 GB"],
  ["(PRODUCT)RED", "Starlight", "Midnight", "Blue", "Pink", "Green"],
  "2021",
);
phone(
  "Apple",
  "iPhone 12 Pro Max",
  ["128 GB", "256 GB", "512 GB"],
  ["Silver", "Graphite", "Gold", "Pacific blue"],
  "2020",
);
phone(
  "Apple",
  "iPhone 12 Pro",
  ["128 GB", "256 GB", "512 GB"],
  ["Silver", "Graphite", "Gold", "Pacific blue"],
  "2020",
);
phone(
  "Apple",
  "iPhone 12",
  ["64 GB", "128 GB", "256 GB"],
  ["Black", "White", "(PRODUCT)RED", "Green", "Blue", "Purple"],
  "2020",
);
phone(
  "Apple",
  "iPhone 12 mini",
  ["64 GB", "128 GB", "256 GB"],
  ["Black", "White", "(PRODUCT)RED", "Green", "Blue", "Purple"],
  "2020",
);
phone(
  "Apple",
  "iPhone 11 Pro",
  ["64 GB", "256 GB", "512 GB"],
  ["Silver", "Space gray", "Gold", "Midnight green"],
  "2019",
);
phone(
  "Apple",
  "iPhone 11 Pro Max",
  ["64 GB", "256 GB", "512 GB"],
  ["Silver", "Space gray", "Gold", "Midnight green"],
  "2019",
);
phone(
  "Apple",
  "iPhone 11",
  ["64 GB", "128 GB", "256 GB"],
  ["Purple", "Green", "Yellow", "Black", "White", "(PRODUCT)RED"],
  "2019",
);
// Apple model identification and regional variants: https://support.apple.com/en-us/108044
for(const model of ["iPhone XS","iPhone XS Max"])phone("Apple",model,["64 GB","256 GB","512 GB"],["Silver","Space Gray","Gold"],"2018");
phone("Apple","iPhone XR",["64 GB","128 GB","256 GB"],["Black","White","Blue","Yellow","Coral","(PRODUCT)RED"],"2018");
phone("Apple","iPhone X",["64 GB","256 GB"],["Silver","Space Gray"],"2017");
for(const model of ["iPhone 8","iPhone 8 Plus"])phone("Apple",model,["64 GB","128 GB","256 GB"],["Gold","Silver","Space Gray","(PRODUCT)RED"],"2017");
for(const model of ["iPhone 7","iPhone 7 Plus"])phone("Apple",model,["32 GB","128 GB","256 GB"],["Black","Jet Black","Gold","Rose Gold","Silver","(PRODUCT)RED"],"2016");
for(const model of ["iPhone SE (1st generation)","iPhone 6s","iPhone 6s Plus"])phone("Apple",model,["16 GB","32 GB","64 GB","128 GB"],["Space Gray","Silver","Gold","Rose Gold"],model.includes("SE")?"2016":"2015");
phone("Apple","iPhone 6",["16 GB","32 GB","64 GB","128 GB"],["Space Gray","Silver","Gold"],"2014");
phone("Apple","iPhone 6 Plus",["16 GB","64 GB","128 GB"],["Space Gray","Silver","Gold"],"2014");

// Google Pixel hardware specs, https://support.google.com/pixelphone/answer/7158570
// Combined markets. Storage options vary by region.
const pixelSpecs:[string,number,string,string][]=[
 ["6a",6,"128","Chalk,Charcoal,Sage"],
 ["7",8,"128 256","Obsidian,Snow,Lemongrass"],
 ["7 Pro",12,"128 256 512","Obsidian,Snow,Hazel"],
 ["7a",8,"128","Charcoal,Snow,Sea,Coral"],
 ["Fold",12,"256 512","Obsidian,Porcelain"],
 ["8",8,"128 256","Obsidian,Hazel,Rose,Mint"],
 ["8 Pro",12,"128 256 512 1024","Obsidian,Porcelain,Bay,Mint"],
 ["8a",8,"128 256","Obsidian,Porcelain,Bay,Aloe"],
 ["9",12,"128 256","Obsidian,Porcelain,Wintergreen,Peony"],
 ["9 Pro",16,"128 256 512 1024","Obsidian,Porcelain,Hazel,Rose Quartz"],
 ["9 Pro XL",16,"128 256 512 1024","Obsidian,Porcelain,Hazel,Rose Quartz"],
 ["9 Pro Fold",16,"256 512","Obsidian,Porcelain"],
 ["9a",8,"128 256","Obsidian,Porcelain,Iris,Peony"],
 ["10",12,"128 256","Indigo,Frost,Lemongrass,Obsidian"],
 ["10 Pro",16,"128 256 512 1024","Moonstone,Jade,Porcelain,Obsidian"],
 ["10 Pro XL",16,"256 512 1024","Moonstone,Jade,Porcelain,Obsidian"],
 ["10 Pro Fold",16,"256 512 1024","Moonstone,Jade"]
];
for(const [name,ram,storage,colors] of pixelSpecs){
 const capacities=storage.split(" ").map(n=>n==="1024"?"1 TB":n+" GB");
 phone("Google","Pixel "+name,capacities,colors.split(","),"",capacities.map(()=>String(ram)));
}

// HONOR regional variants: /cn/news/honor-magic7-launch/ and /uk/phones/honor-magic7-pro/buy/.
// The AZ specification lists grey, blue and black. White is also available in China.
phone("HONOR","Magic7 Pro",["256 GB","512 GB","1 TB"],
  ["Ay kölgəsi boz","Zərif mavi","Qrafit qara","Ağ"],"2024",["12","12/16","16"]);

// Catalog provenance and regional naming rules are documented in ops/phones.md.
import variants from "./phoneVariants.json";
const appleRam:Record<string,string>={
  "iPhone 17e": "8",
  "iPhone 17 Pro Max": "12",
  "iPhone 17 Pro": "12",
  "iPhone 17": "8",
  "iPhone Air": "12",
  "iPhone 16e": "8",
  "iPhone 16 Pro Max": "8",
  "iPhone 16 Pro": "8",
  "iPhone 16 Plus": "8",
  "iPhone 16": "8",
  "iPhone 15 Pro Max": "8",
  "iPhone 15 Pro": "8",
  "iPhone 15 Plus": "6",
  "iPhone 15": "6",
  "iPhone 14 Pro Max": "6",
  "iPhone 14 Pro": "6",
  "iPhone 14 Plus": "6",
  "iPhone 14": "6",
  "iPhone SE (3rd generation)": "4",
  "iPhone 13 Pro Max": "6",
  "iPhone 13 Pro": "6",
  "iPhone 13": "4",
  "iPhone 13 mini": "4",
  "iPhone 12 Pro Max": "6",
  "iPhone 12 Pro": "6",
  "iPhone 12": "4",
  "iPhone 12 mini": "4",
  "iPhone 11 Pro": "4",
  "iPhone 11 Pro Max": "4",
  "iPhone 11": "4",
  "iPhone XS": "4",
  "iPhone XS Max": "4",
  "iPhone XR": "3",
  "iPhone X": "3",
  "iPhone 8": "2",
  "iPhone 8 Plus": "3",
  "iPhone 7": "2",
  "iPhone 7 Plus": "3",
  "iPhone SE (1st generation)": "2",
  "iPhone 6s": "2",
  "iPhone 6s Plus": "2",
  "iPhone 6": "1",
  "iPhone 6 Plus": "1"
};
const extraYears:Record<string,string>={
  "Galaxy A15":"2023","Galaxy A15 5G":"2023","Redmi Note 13":"2024","Redmi Note 14":"2025",
  "90":"2023","nova 12i":"2024","Pixel 6a":"2022","Pixel 7":"2022","Pixel 7 Pro":"2022",
  "Pixel Fold":"2023","Pixel 7a":"2023","Pixel 8":"2023","Pixel 8 Pro":"2023","Pixel 8a":"2024",
  "Pixel 9":"2024","Pixel 9 Pro":"2024","Pixel 9 Pro XL":"2024","Pixel 9 Pro Fold":"2024",
  "Pixel 9a":"2025","Pixel 10":"2025","Pixel 10 Pro":"2025","Pixel 10 Pro XL":"2025","Pixel 10 Pro Fold":"2025"
};
for(const model of phones.models){
  if(model.brand==="Apple"){
    const ram=appleRam[model.name]+" GB";
    model.fields.splice(1,0,f("RAM",[ram]));
    model.pairs=model.fields[0].options.map(storage=>[storage,ram]);
  }
  if(extraYears[model.name])model.fields.push(f("Buraxılış ili",[extraYears[model.name]]));
}
type Variant=[string,string,string,[string,string][],string[]];
for(const [brand,name,year,pairs,colors] of variants as Variant[]){
  if(!phones.brands.includes(brand))phones.brands.push(brand);
  const storage=[...new Set(pairs.map(([v])=>v))];
  const ram=[...new Set(pairs.map(([,v])=>v))];
  phones.models.push({brand,name,pairs,fields:[f("Yaddaş",storage),f("RAM",ram),f("Rəng",colors),f("Buraxılış ili",[year])]});
}
phones.models.sort((a,b)=>a.name.localeCompare(b.name,"en",{numeric:true}));
schema.parse(phones);
const cars={
 Mazda:["3","6","CX-3","CX-5","CX-9"],Audi:["A3","A4","A5","A6","A7","A8","Q3","Q5","Q7","Q8"],
 Renault:["Logan","Megane","Clio","Duster","Kangoo","Fluence"],Opel:["Astra","Vectra","Zafira","Insignia","Corsa"],
 Geely:["Coolray","Atlas","Monjaro","Emgrand"],Changan:["CS35 Plus","CS55 Plus","CS75 Plus","UNI-K","UNI-V","UNI-T"],
 Mitsubishi:["Lancer","Pajero","Outlander","ASX","L200"],Volvo:["S60","S90","XC40","XC60","XC90"],
 Škoda:["Octavia","Superb","Fabia","Kodiaq"],Porsche:["Cayenne","Panamera","Macan","911","Taycan"],
 Toyota:["Prius","Corolla","Camry","RAV4","Land Cruiser","Yaris","Highlander","Auris"],
 "Mercedes-Benz":["C 180","C 200","E 200","E 220","E 250","E 350","S 500","GLE 350"],
 BMW:["320i","520i","525i","530i","X3","X5","X6","X7"],Hyundai:["Accent","Elantra","Sonata","Tucson","Santa Fe","Kona","i30"],
 Kia:["Rio","Cerato","Optima","Sportage","Sorento","K5"],Ford:["Fusion","Focus","Transit","Escape","Mondeo"],
 Nissan:["Sunny","Sentra","Teana","X-Trail","Qashqai","Leaf"],LADA:["2106","2107","Niva","Priora","Granta","Vesta"],
 Chevrolet:["Cruze","Aveo","Malibu","Cobalt","Spark"],Volkswagen:["Polo","Passat","Golf","Tiguan","Jetta"],
 Honda:["Civic","Accord","CR-V","Fit","Insight"],Lexus:["RX 350","ES 350","LX 570","NX 300"],
 BYD:["Dolphin","Seal","Atto 3","Song Plus"],Tesla:["Model 3","Model Y","Model S","Model X"]
};
const empty: Form = { brands: [], models: [], fields: [] };
const forms: Record<string, Form> = {
  telefon: phones,
  avtomobil: {
    ...empty,
    brands:Object.keys(cars),
    models:Object.entries(cars).flatMap(([brand,names])=>names.map(name=>({brand,name,fields:[],pairs:[]}))),
    fields: [
      f(
        "Buraxılış ili",
        Array.from({ length: 100 }, (_, i) => String(new Date().getFullYear() - i)),
      ),
      f("Mühərrik (L)",[],false),
      f("Ban növü",["Sedan","Hetçbek","Universal","SUV","Kupe","Pikap","Miniven","Furqon","Digər"],false),
      f("Ötürücü",["Ön","Arxa","Tam"],false),
      f("Yanacaq", ["Benzin", "Dizel", "Hibrid", "Elektrik", "Qaz"]),
      f("Sürətlər qutusu", ["Avtomat", "Mexaniki", "Variator", "Robot"]),
      f("Yürüş (km)", [], false),
    ],
  },
  "dasinmaz-emlak": {
    ...empty,
    fields: [
      f("Əməliyyat", ["Satış", "Kirayə"]),
      f("Əmlak növü", ["Mənzil", "Həyət evi", "Villa", "Obyekt", "Torpaq"]),
      f("Sahə (m²)"),
      f("Otaq sayı", [], false),
      f("Mərtəbə", [], false),
      f("Binanın mərtəbə sayı",[],false),
      f("Təmir",["Təmirsiz","Qismən təmirli","Təmirli"],false),
      f("İpoteka",["Mümkündür","Mümkün deyil"],false),
      f("Çıxarış", ["Var", "Yoxdur"], false),
    ],
  },
  komputer: {
    ...empty,
    brands: ["Apple", "ASUS", "Acer", "Lenovo", "Dell", "HP", "MSI"],
    fields: [f("Prosessor"), f("RAM"), f("SSD", [], false), f("Videokart", [], false),f("HDD",[],false),f("Ekran ölçüsü",[],false),f("Əməliyyat sistemi",["Windows","macOS","Linux","ChromeOS","Yoxdur","Digər"],false)],
  },
  televizor: {
    ...empty,
    brands: ["Samsung", "LG", "Sony", "TCL", "Xiaomi"],
    fields: [f("Ekran (düym)"), f("Görüntü imkanı", ["HD", "Full HD", "4K", "8K", "Digər"])],
  },
  saatlar: {
    ...empty,
    brands: ["Casio", "Seiko", "Tissot", "Citizen", "Apple", "Samsung"],
    fields: [f("Material"), f("Mexanizm", ["Avtomatik", "Mexaniki", "Kvars", "Elektron", "Ağıllı saat"])],
  },
};
export async function formFor(slug: string, sub?: string) {
  const key = sub === "televizor" || sub === "ehtiyat-hisse" ? sub : slug;
  const row = await prisma.siteSetting.findUnique({ where: { key: "form:" + key } });
  if(!row)return Object.hasOwn(forms,key)?forms[key]:empty;
  const saved=schema.parse(JSON.parse(row.value));
  if(key==="telefon"){
    // Preserve custom admin choices while upgrading older catalog revisions.
    const defaults=new Map(phones.models.filter(m=>m.fields.some(f=>f.label==="Yaddaş"&&f.options.length))
      .map(m=>[m.brand+" / "+m.name,m]));
    const placeholder=[f("Yaddaş"),f("Rəng"),f("RAM",[],false),f("Buraxılış ili",[],false)];
    saved.models=saved.models.map(m=>{
      const known=defaults.get(m.brand+" / "+m.name);
      if(!known||known.fields.some(f=>saved.fields.some(x=>x.label===f.label)))return m;
      const blank=!m.pairs.length&&m.fields.length===placeholder.length&&m.fields.every((x,i)=>
        !x.options.length&&x.label===placeholder[i].label&&x.required===placeholder[i].required);
      const original=m.fields.every(x=>known.fields.some(y=>x.label===y.label&&x.required===y.required&&
        JSON.stringify(x.options)===JSON.stringify(y.options)))&&
        (JSON.stringify(m.pairs)===JSON.stringify(known.pairs)||(m.brand==="Apple"&&!m.pairs.length));
      if(!blank&&(!original||m.fields.length===known.fields.length))return m;
      return structuredClone(known);
    });
  }
  return saved;
}
export async function validateSpecs(
  slug: string,
  sub: string | undefined,
  brand: string | null | undefined,
  values: Record<string, string>,
) {
  const config = await formFor(slug, sub);
  const model = config.models.find((m) => m.brand === brand && m.name === values.Model);
  if (slug === "telefon") {
    const child = ({ iphone: "Apple", samsung: "Samsung", xiaomi: "Xiaomi" } as Record<string, string>)[sub || ""];
    if (!model || (child && child !== brand)) throw new HttpError(400, "Uyğun telefon markası və model seçin");
  }
  if (config.brands.length && (!brand || !values.Model)) throw new HttpError(400, "Marka və model seçin");
  const fields = [...config.fields, ...(model?.fields || [])];
  for (const field of fields) {
    if(slug==="telefon"&&field.required&&field.options.length===1&&!values[field.label])
      values[field.label]=field.options[0];
    const val = values[field.label];
    if ((field.required && !val) || (val && field.options.length && !field.options.includes(val)))
      throw new HttpError(400, field.label + " seçimini yoxlayın");
  }
  if (model?.pairs.length && !model.pairs.some(([s, r]) => s === values["Yaddaş"] && r === values.RAM))
    throw new HttpError(400, "RAM və yaddaş uyğun deyil");
  if (
    Object.keys(values).some((k) => !(k === "Çatdırılma" && values[k] === "Bəli") && !(k === "Model" && config.brands.length) && !fields.some((f) => f.label === k))
  )
    throw new HttpError(400, "Uyğunsuz xüsusiyyət");
  return values;
}
