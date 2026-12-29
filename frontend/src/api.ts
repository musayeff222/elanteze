export class ApiError extends Error {
  status: number;
  errors?: { field: string; message: string }[];

  constructor(status: number, message: string, errors?: { field: string; message: string }[]) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

let refreshing: Promise<boolean> | null = null;

async function refreshSession() {
  if (!refreshing) {
    refreshing = fetch("/api/auth/refresh", { method: "POST", credentials: "include" })
      .then((res) => res.ok)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

export async function api<T>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(path, { ...options, headers, credentials: "include" });
  const skipRefresh =
    path.startsWith("/api/auth/login") ||
    path.startsWith("/api/auth/register") ||
    path.startsWith("/api/auth/refresh") ||
    path.startsWith("/api/auth/forgot-password") ||
    path.startsWith("/api/auth/reset-password");
  if (response.status === 401 && retry && !skipRefresh) {
    const ok = await refreshSession();
    if (ok) return api<T>(path, options, false);
  }
  const data = (await response.json().catch(() => ({}))) as { message?: string; errors?: { field: string; message: string }[] };
  if (!response.ok) throw new ApiError(response.status, data.message || (response.status===413 ? "Fayl server limitini aşır" : "Xəta baş verdi"), data.errors);
  return data as T;
}

async function fitUpload(path:string,file:File) {
  const mb=1024*1024;
  const limited=import.meta.env.VITE_HTTP_CHAT==="true";
  if(path.endsWith("/video")){
    const max=limited?4:30;
    if(file.size>max*mb) throw new Error("Video limiti "+max+" MB. Daha qısa video seçin.");
    return file;
  }
  if(file.size>8*mb) throw new Error("Şəkil limiti 8 MB");
  if(!limited || file.size<=4*mb) return file;
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)) throw new Error("JPG, PNG və ya WEBP seçin");
  const img=await createImageBitmap(file);
  try {
    const scale=Math.min(1,1600/Math.max(img.width,img.height));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(img.width*scale));
    canvas.height=Math.max(1,Math.round(img.height*scale));
    canvas.getContext("2d")!.drawImage(img,0,0,canvas.width,canvas.height);
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/webp",0.82));
    if(!blob || blob.size>4*mb) throw new Error("Şəkli kiçiltmək alınmadı. Daha kiçik fayl seçin.");
    return new File([blob],"photo.webp",{type:blob.type});
  } finally {img.close()}
}

export async function uploadFile(path: string, file: File) {
  file=await fitUpload(path,file);
  const body = new FormData();
  body.append("file", file);
  return api<{ url: string; thumbnailUrl?: string }>(path, { method: "POST", body });
}
