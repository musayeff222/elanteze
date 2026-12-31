import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode,useEffect,useState } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { App } from "./App";
import { AuthProvider } from "./context/AuthContext";
import { SettingsProvider } from "./context/SettingsContext";
import { SocketProvider } from "./context/SocketContext";
import { ToastProvider } from "./context/ToastContext";
import "./index.css";

try{document.documentElement.classList.toggle("night",localStorage.getItem("alver-theme")==="night")}catch{}
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

function ConnectionStatus(){
 const [offline,setOffline]=useState(!navigator.onLine);
 useEffect(()=>{
  const sync=()=>setOffline(!navigator.onLine);
  window.addEventListener("online",sync);
  window.addEventListener("offline",sync);
  return ()=>{window.removeEventListener("online",sync);window.removeEventListener("offline",sync)};
 },[]);
 return offline?<div role="status" className="pointer-events-none fixed inset-x-3 top-3 z-[200] mx-auto max-w-md rounded-xl bg-amber-100 p-3 text-center text-sm text-amber-950 shadow">İnternet bağlantısı yoxdur. Göndərməzdən əvvəl bağlantını yoxlayın.</div>:null;
}

const router = createBrowserRouter([{ path: "*", element: (
      <ToastProvider>
          <AuthProvider>
            <SettingsProvider>
              <SocketProvider>
                <ConnectionStatus/>
                <App />
              </SocketProvider>
            </SettingsProvider>
          </AuthProvider>
        </ToastProvider>
)}]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);

if(import.meta.env.PROD && "serviceWorker" in navigator){
 window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(()=>undefined));
}
