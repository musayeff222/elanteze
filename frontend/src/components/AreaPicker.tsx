import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Check, ChevronRight, MapPin, Search, X } from "lucide-react";
import { t } from "../i18n";
import type { City } from "../types";

type Area = NonNullable<City["districts"]>[number];
type Props = {
  areas?: Area[];
  value: string;
  mode: "editor" | "home" | "filter";
  onSelect: (value: string) => void;
  className?: string;
};

export function AreaPicker({ areas = [], value, mode, onSelect, className }: Props) {
  const location = useLocation();
  const navigate = useNavigate();
  const editor = mode === "editor";
  const title = t("Şəhər və ya kənd");
  const selected = areas.find(d => (editor ? d.id : d.slug) === value);
  const label = selected?.name || t(editor ? "Seçin" : "Bütün Bərdə");
  const open = location.hash === "#erazi" && location.state?.areaPicker === mode;
  function back() { navigate(-1); }
  function choose(next: string) {
    if (editor || (mode === "filter" && next === value)) back();
    if (mode !== "filter" || next !== value) onSelect(next);
  }
  return <>
    <button type="button" aria-haspopup="dialog" aria-label={title + " · " + label}
      className={"flex w-full items-center justify-between gap-2 text-left " + (className || "")}
      onClick={() => navigate({pathname:location.pathname, search:location.search, hash:"#erazi"},
        {state:{...location.state, areaPicker:mode}, preventScrollReset:true})}>
      {label}<ChevronRight className="shrink-0 text-brand-700" size={20}/>
    </button>
    {open && createPortal(<AreaPage areas={areas} editor={editor} value={value} back={back} choose={choose}/>,document.body)}
  </>;
}

function fold(s:string) {
  return s.toLocaleLowerCase("az").replaceAll("ə","e").replaceAll("ı","i")
    .normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
}

function AreaPage({areas, editor, value, back, choose}:{
  areas:Area[]; editor:boolean; value:string; back:()=>void; choose:(value:string)=>void
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query,setQuery] = useState("");
  const term = fold(query);
  const options = areas.map(d=>({key:editor?d.id:d.slug, name:d.name, city:d.slug==="merkez"}));
  if (!editor) options.unshift({key:"",name:t("Bütün Bərdə"),city:true});
  const results = options.filter(d=>fold(d.name).includes(term));
  useLayoutEffect(()=>{
    const el=dialog.current!;
    const prev=document.documentElement.style.overflow;
    document.documentElement.style.overflow="hidden";
    el.showModal();
    return ()=>{el.close();document.documentElement.style.overflow=prev;};
  },[]);
  useLayoutEffect(()=>{if(list.current) list.current.scrollTop=0;},[query]);
  return <dialog ref={dialog} aria-labelledby="area-title" onCancel={e=>{e.preventDefault();back();}}
    className="fixed inset-0 m-0 h-[100dvh] max-h-none w-full max-w-none overflow-hidden bg-white p-0 text-ink"
    style={{paddingTop:"env(safe-area-inset-top)"}}>
    <div className="mx-auto flex h-full max-w-2xl flex-col">
      <header className="shrink-0 border-b border-current/10 px-4 pb-3">
        <div className="grid h-16 grid-cols-[44px_1fr_44px] items-center">
          <button type="button" className="grid h-11 place-items-center text-brand-700" aria-label={t("Geri")} onClick={back}><ArrowLeft/></button>
          <h1 id="area-title" className="text-center text-lg font-bold">{t("Şəhər və ya kənd")}</h1>
        </div>
        <div className="flex items-center gap-2 rounded-2xl border border-current/10 bg-paper px-3 focus-within:ring-2 focus-within:ring-brand-600">
          <Search size={19} className="text-mist"/>
          <input ref={search} value={query} placeholder={t("Kənd axtar")} aria-label={t("Kənd axtar")}
            className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none" onChange={e=>setQuery(e.target.value)}
            onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();if(results.length===1)choose(results[0].key);}}}/>
          {query && <button type="button" className="p-2" aria-label={t("Sil")} onClick={()=>{setQuery("");search.current?.focus();}}><X size={18}/></button>}
        </div>
      </header>
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-10">
        {results.map(d=><button key={d.key} type="button" aria-pressed={d.key===value}
          className="flex min-h-14 w-full items-center gap-3 border-b border-current/10 px-2 py-3 text-left hover:bg-brand-50 aria-pressed:font-bold aria-pressed:text-brand-700"
          onClick={()=>choose(d.key)}>
          {d.city && <MapPin size={18} className="text-brand-700"/>}
          {d.name}
          {d.key===value && <Check className="ml-auto" size={21}/>}
        </button>)}
        {!results.length && <p className="p-8 text-center text-mist">{t("Nəticə tapılmadı")}</p>}
      </div>
    </div>
  </dialog>;
}
