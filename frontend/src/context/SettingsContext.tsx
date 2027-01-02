import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { api } from "../api";
import { Settings } from "../types";

const fallback: Settings = {
  siteName: "Bərdədə.az",
  logoUrl: "",
  faviconUrl: "",
  phone: "",
  email: "",
  whatsapp: "",
  instagram: "",
  facebook: "",
  tiktok: "",
  seoTitle: "Bərdədə.az — Bərdə şəhəri və kəndlərində elanlar",
  seoDescription: "Bərdədə.az saytında elan yerləşdirin, axtarın və satıcı ilə birbaşa yazışın.",
};

const SettingsContext = createContext<{ settings: Settings; reload: () => void }>({ settings: fallback, reload: () => undefined });

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(fallback);
  useEffect(()=>{
    document.documentElement.dataset.palette=settings.themeColor||"green";
  },[settings.themeColor]);
  useEffect(()=>{
    if(!window.crypto?.randomUUID)return;
    let id=crypto.randomUUID();
    try{
      const key="alver_visit";
      const saved=sessionStorage.getItem(key);
      if(saved)id=saved as typeof id;else sessionStorage.setItem(key,id);
    }catch{}
    let last=0;
    function ping(){
      if(document.hidden||Date.now()-last<60000||/^\/admin(\/|$)/.test(location.pathname))return;
      last=Date.now();
      void fetch("/api/pulse",{method:"POST",credentials:"omit",headers:{"Content-Type":"application/json"},body:JSON.stringify({id})}).catch(()=>{});
    }
    ping();
    const timer=setInterval(ping,90000);
    document.addEventListener("visibilitychange",ping);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",ping)};
  },[]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    api<Settings>("/api/settings")
      .then((data) => setSettings({ ...fallback, ...data }))
      .catch(() => setSettings(fallback));
  }, [tick]);

  useEffect(() => {
    const href = settings.faviconUrl || "/favicon.svg";
    let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = href;
  }, [settings.faviconUrl]);

  return <SettingsContext.Provider value={{ settings, reload: () => setTick((n) => n + 1) }}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  return useContext(SettingsContext);
}

