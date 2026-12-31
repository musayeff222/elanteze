import {useEffect,useRef,useState} from "react";
import {Navigate} from "react-router-dom";
import {useSettings} from "../context/SettingsContext";
import {Seo} from "../components/Seo";
const sizes=[[320,568],[360,800],[393,852],[430,932],[844,390]];
const pages=[["Ana səhifə","/"],["Axtarış","/axtaris"],["Telefon","/kateqoriya/telefon"],["Avtomobil","/kateqoriya/avtomobil"],["Mağazalar","/magazalar"],["Giriş","/giris"],["Şifrə bərpası","/sifre-unutdum"],["Yeni elan","/elan-yerlesdir"]];
export default function MobilePreview(){
 const {settings}=useSettings();
 const [[w,h],resize]=useState(sizes[2]);
 const [url,choose]=useState("/");
 const frame=useRef<HTMLIFrameElement>(null);
 const [result,setResult]=useState("");
 useEffect(()=>{
  const measure=()=>{
   const doc=frame.current?.contentDocument;
   if(!doc?.body.innerText.trim()||!doc.documentElement.clientWidth)return setResult("");
   const overflow=doc.documentElement.scrollWidth-doc.documentElement.clientWidth;
   setResult(overflow>1?"Üfüqi daşma · "+overflow+" px":"En uyğundur");
  };
  measure();
  const timer=setInterval(measure,700);
  return ()=>clearInterval(timer);
 },[url,w,h]);
 if(window.top!==window.self||settings.staging===false)return <Navigate to="/" replace/>;
 if(!settings.staging)return <p>Sınaq mühiti yoxlanılır…</p>;
 return <main className="min-h-screen bg-[#e6eee9] px-2 py-4 text-[#14211b]">
 <Seo title="Mobil baxış"/>
 <section className="mx-auto max-w-4xl rounded-2xl bg-[#fff] p-4 shadow-sm">
 <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-xl font-bold">Mobil baxış</h1>
 <select className="rounded-xl border bg-[#fff] p-2 text-ink" aria-label="Səhifə" value={url} onChange={e=>{setResult("");choose(e.target.value)}}>
 {pages.map(([name,path])=><option key={path} value={path}>{name}</option>)}</select>
 <a href={url} className="font-bold text-brand-700">Səhifəyə keç →</a></div>
 <div className="mt-3 flex flex-wrap items-center gap-2">{sizes.map(size=><button key={size[0]} aria-pressed={size[0]===w} onClick={()=>resize(size)}
 className={"rounded-lg px-3 py-2 text-sm "+(size[0]===w?"bg-brand-700 text-white":"bg-paper text-ink")}>{size.join(" × ")}</button>)}
 <output className="text-sm font-semibold">{result||"Yüklənir…"}</output></div>
 <p className="mt-3 text-xs">Sınaq saytı · Ekran ölçüsü dəyişir. Hesab əməliyyatları sınaq bazasında saxlanılır.</p>
 </section>
 <div className="mt-4 overflow-auto"><iframe ref={frame} key={url} width={w} height={h} style={{width:w,height:h,maxWidth:"none"}} title="Mobil ekran" src={url} className="mx-auto block rounded-xl border-0 bg-white"/></div>
 </main>;
}
