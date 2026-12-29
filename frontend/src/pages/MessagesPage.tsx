import {BlockButton} from "./Market";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronRight,
  ImagePlus,
  LoaderCircle,
  MessageCircle,
  MessagesSquare,
  Search,
  Send,
  X,
} from "lucide-react";
import { t } from "../i18n";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, KeyboardEvent, useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, uploadFile } from "../api";
import { Seo } from "../components/Seo";
import { FullSpinner } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import { useToast } from "../context/ToastContext";
import { formatDate, formatPrice, formatWhen, fullName } from "../format";
import { ChatMessage, Conversation, User } from "../types";

type Thread = {
  hasMore: boolean;
  messages: ChatMessage[];
  conversation: {
    id: string;
    listing: Conversation["listing"];
    buyer: User;
    seller: User;
  };
};

export function MessagesPage() {
  const { user } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const socket = useSocket();
  const client = useQueryClient();
  const { push } = useToast();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const text = drafts[id || ""] || "";
  const setText = (value: string) => {
    if (id) setDrafts((old) => ({ ...old, [id]: value }));
  };
  const panel = useRef<HTMLDivElement>(null);
  const timeline = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const nearEnd = useRef(true);
  const anchor = useRef<{ id: string; height: number; top: number } | undefined>(undefined);
  const [uploading, setUploading] = useState(false);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!id || !viewport) return;
    const sync = () => {
      panel.current?.style.setProperty("--chat-height", viewport.height + "px");
      panel.current?.style.setProperty("--chat-top", viewport.offsetTop + "px");
      if (nearEnd.current && timeline.current) timeline.current.scrollTop = timeline.current.scrollHeight;
    };
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
    };
  }, [id]);
  useLayoutEffect(() => {
    const el = editor.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight, 116) + "px";
    }
  }, [text, id]);
  const [query, setQuery] = useState("");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [typing, setTyping] = useState(false);
  const [sending, setSending] = useState(false);

  const conversations = useQuery({
    refetchInterval: import.meta.env.VITE_HTTP_CHAT === "true" ? 15000 : false,
    queryKey: ["conversations"],
    queryFn: () => api<{ items: Conversation[] }>("/api/conversations"),
  });
  const thread = useQuery({
    refetchInterval: import.meta.env.VITE_HTTP_CHAT === "true" ? 7500 : false,
    queryKey: ["thread", id],
    enabled: Boolean(id),
    queryFn: () => api<Thread>(`/api/conversations/${id}/messages`),
  });
  const [history, setHistory] = useState<{ id: string; rows: ChatMessage[]; more: boolean }>();
  const [loadingHistory, setLoadingHistory] = useState(false);
  const older = history?.id === id ? history : undefined;
  const rows = Array.from(
    new Map([...(older?.rows || []), ...(thread.data?.messages || [])].map((m) => [m.id, m])).values(),
  );
  async function loadOlder() {
    if (!id || !rows.length || loadingHistory) return;
    setLoadingHistory(true);
    try {
      const page = await api<Thread>(
        "/api/conversations/" + id + "/messages?before=" + encodeURIComponent(rows[0].id),
      );
      if (timeline.current)
        anchor.current = { id, height: timeline.current.scrollHeight, top: timeline.current.scrollTop };
      setHistory({ id, rows: [...page.messages, ...rows], more: page.hasMore });
    } catch {
      push("Əvvəlki mesajlar yüklənmədi");
    } finally {
      setLoadingHistory(false);
    }
  }
  const lastMessage = thread.data?.messages[thread.data.messages.length - 1];
  useEffect(() => {
    if (import.meta.env.VITE_HTTP_CHAT !== "true" || !id || !lastMessage || lastMessage.mine || lastMessage.seenAt)
      return;
    api(`/api/conversations/${id}/read`, { method: "POST" })
      .then(() => client.invalidateQueries({ queryKey: ["conversations"] }))
      .catch(() => undefined);
  }, [id, lastMessage?.id, client]);

  useEffect(() => {
    if (!socket) return;
    const refreshList = () => client.invalidateQueries({ queryKey: ["conversations"] });
    socket.on("message:new", refreshList);
    return () => {
      socket.off("message:new", refreshList);
    };
  }, [socket, client]);

  useEffect(() => {
    if (!socket || !id) return;
    socket.emit("conversation:join", id);
    api(`/api/conversations/${id}/read`, { method: "POST" })
      .then(() => client.invalidateQueries({ queryKey: ["conversations"] }))
      .catch(() => undefined);
    const onMessage = (message: ChatMessage) => {
      if (message.conversationId !== id) return;
      client.setQueryData(["thread", id], (current: Thread | undefined) => {
        if (!current) return current;
        if (current.messages.some((item) => item.id === message.id)) return current;
        return {
          ...current,
          messages: [...current.messages, { ...message, mine: message.senderId === user?.id }],
        };
      });
      api(`/api/conversations/${id}/read`, { method: "POST" }).catch(() => undefined);
    };
    const onSeen = () => client.invalidateQueries({ queryKey: ["thread", id] });
    const onTyping = (payload: { conversationId: string; typing: boolean }) => {
      if (payload.conversationId === id) setTyping(payload.typing);
    };
    socket.on("message:new", onMessage);
    socket.on("message:seen", onSeen);
    socket.on("typing", onTyping);
    return () => {
      socket.emit("conversation:leave", id);
      socket.emit("typing:stop", id);
      socket.off("message:new", onMessage);
      socket.off("message:seen", onSeen);
      socket.off("typing", onTyping);
      setTyping(false);
    };
  }, [socket, id, client, user?.id]);

  useLayoutEffect(() => {
    const el = timeline.current,
      previous = anchor.current;
    if (el && previous && previous.id === id) el.scrollTop = previous.top + el.scrollHeight - previous.height;
    anchor.current = undefined;
  }, [history]);
  useLayoutEffect(() => {
    nearEnd.current = true;
  }, [id]);
  useLayoutEffect(() => {
    const el = timeline.current;
    if (el && (nearEnd.current || lastMessage?.mine)) el.scrollTop = el.scrollHeight;
  }, [id, lastMessage?.id, typing]);

  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (conversations.data?.items || []).filter((item) => {
      if (onlyUnread && item.unread < 1) return false;
      if (!needle) return true;
      const haystack =
        `${fullName(item.other)} ${item.listing.title} ${item.lastMessage?.body || ""}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [conversations.data?.items, onlyUnread, query]);

  async function send(event?: FormEvent, imageUrl?: string) {
    event?.preventDefault();
    if (!id || sending || (!text.trim() && !imageUrl)) return;
    const body = text.trim();
    setSending(true);
    socket?.emit("typing:stop", id);
    try {
      const data = await api<{ message: ChatMessage }>(`/api/messages`, {
        method: "POST",
        body: JSON.stringify({ conversationId: id, body: body || undefined, imageUrl }),
      });
      client.setQueryData(["thread", id], (current: Thread | undefined) => {
        if (!current) return current;
        if (current.messages.some((item) => item.id === data.message.id)) {
          return {
            ...current,
            messages: current.messages.map((item) => (item.id === data.message.id ? data.message : item)),
          };
        }
        return { ...current, messages: [...current.messages, data.message] };
      });
      setDrafts((old) => (old[id] === text ? { ...old, [id]: "" } : old));
      client.invalidateQueries({ queryKey: ["conversations"] });
    } catch (error) {
      push(error instanceof Error ? error.message : "Mesaj göndərilmədi");
    } finally {
      setSending(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && !uploading) {
      event.preventDefault();
      void send();
    }
  }

  async function sendImage(file: File) {
    if (sending || uploading) return;
    setUploading(true);
    try {
      const uploaded = await uploadFile("/api/uploads/image", file);
      await send(undefined, uploaded.url);
    } catch (error) {
      push(error instanceof Error ? error.message : "Şəkil göndərilmədi");
    } finally {
      setUploading(false);
    }
  }

  const other = thread.data
    ? thread.data.conversation.buyer.id === user?.id
      ? thread.data.conversation.seller
      : thread.data.conversation.buyer
    : undefined;
  const cover = thread.data?.conversation.listing.images?.[0];

  const unread = conversations.data?.items.filter((c) => c.unread > 0).length || 0;
  const product = thread.data?.conversation.listing;
  return (
    <div ref={panel} className={"inbox card " + (id ? "chat-open" : "")}>
      <Seo title={t("Mesajlar")} />
      <aside className="thread-list">
        <div className="p-5 pb-3">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
            {t("Mesajlar")}
            {unread > 0 && (
              <span className="rounded-full bg-brand-700 px-2 py-1 text-xs text-white">{unread}</span>
            )}
          </h1>
          <div className="search-chat my-4 flex items-center gap-2 rounded-2xl px-3 text-mist">
            <Search size={18} />
            <input
              className="min-w-0 flex-1 py-3 text-sm outline-none"
              aria-label={t("Axtarış")}
              placeholder={t("Ad, elan və ya mesaj")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button aria-label={t("Təmizlə")} onClick={() => setQuery("")}>
                <X size={17} />
              </button>
            )}
          </div>
          <div className="flex gap-2">
            {[false, true].map((flag) => (
              <button
                key={String(flag)}
                className="inbox-filter"
                aria-pressed={onlyUnread === flag}
                onClick={() => setOnlyUnread(flag)}
              >
                {t(flag ? "Oxunmamış" : "Hamısı")}
              </button>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {conversations.isLoading ? (
            <FullSpinner />
          ) : conversations.isError ? (
            <button className="p-4" onClick={() => conversations.refetch()}>
              {t("Yenidən cəhd et")}
            </button>
          ) : items.length === 0 ? (
            <div className="my-10 px-4 text-center text-sm text-mist">
              <MessageCircle size={34} className="mx-auto mb-3 text-brand-700" />
              {query || onlyUnread ? (
                <>
                  <p>{t("Uyğun yazışma yoxdur")}</p>
                  <button
                    className="mt-3 font-bold text-brand-700"
                    onClick={() => {
                      setQuery("");
                      setOnlyUnread(false);
                    }}
                  >
                    {t("Hamısı")}
                  </button>
                </>
              ) : (
                <>
                  <p>{t("Hələ mesajınız yoxdur")}</p>
                  <Link to="/axtaris" className="mt-3 inline-block font-bold text-brand-700">
                    {t("Elanlara bax")} →
                  </Link>
                </>
              )}
            </div>
          ) : null}
          {items.map((item) => (
            <button
              key={item.id}
              aria-current={item.id === id ? "true" : undefined}
              onClick={() => navigate("/mesajlar/" + item.id)}
              className="chat-row"
            >
              <span className="relative shrink-0">
                <Portrait person={item.other} />
                {item.listing.images?.[0]?.thumbnailUrl && (
                  <img className="chat-miniature" alt="" src={item.listing.images[0].thumbnailUrl} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <strong className="truncate">{fullName(item.other)}</strong>
                  <span className="shrink-0 text-[11px] text-mist">
                    {formatWhen(item.lastMessage?.createdAt || item.lastMessageAt)}
                  </span>
                </span>
                <span className="my-1 block truncate text-xs font-medium text-brand-700">
                  {item.listing.title}
                </span>
                <span className="flex gap-2">
                  <span className={"flex-1 truncate text-sm " + (item.unread ? "font-semibold" : "text-mist")}>
                    {item.lastMessage?.mine ? t("Siz") + " · " : ""}
                    {item.lastMessage?.body ||
                      (item.lastMessage?.imageUrl ? t("Şəkil") : formatPrice(item.listing.price))}
                  </span>
                  {item.unread > 0 && (
                    <span className="rounded-full bg-brand-700 px-2 py-0.5 text-xs text-white">{item.unread}</span>
                  )}
                </span>
              </span>
            </button>
          ))}
        </div>
      </aside>
      <section className="chat-panel">
        {!id ? (
          <div className="m-auto max-w-sm p-6 text-center">
            <div className="chat-art">
              <MessagesSquare size={52} strokeWidth={1.5} />
            </div>
            <h2 className="mt-6 text-xl font-extrabold">{t("Yazışmalarınız")}</h2>
            <p className="mt-2 text-sm leading-relaxed text-mist">
              {t(
                conversations.data?.items.length
                  ? "Mesajları oxumaq üçün söhbət seçin."
                  : "Elanı açıb satıcıya mesaj göndərin.",
              )}
            </p>
            {!conversations.data?.items.length && (
              <Link to="/axtaris" className="mt-4 inline-block font-bold text-brand-700">
                {t("Elanlara bax")} →
              </Link>
            )}
          </div>
        ) : !thread.data || !other || !product ? (
          <div className="p-5">
            <Link to="/mesajlar" className="flex gap-2">
              <ArrowLeft />
              {t("Mesajlar")}
            </Link>
            {thread.isLoading ? (
              <FullSpinner />
            ) : (
              <button onClick={() => thread.refetch()} className="mt-5">
                {t("Yenidən cəhd et")}
              </button>
            )}
          </div>
        ) : (
          <>
            <header className="conversation-head flex shrink-0 items-center gap-3 bg-white p-3 md:px-6">
              <Link to="/mesajlar" className="p-1 md:hidden" aria-label={t("Mesajlar")}>
                <ArrowLeft size={22} />
              </Link>
              <Link to={"/istifadeci/" + other.id} className="flex min-w-0 flex-1 items-center gap-3">
                <Portrait person={other} />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-bold">{fullName(other)}</h2>
                  <p className="text-xs text-mist">
                    {typing
                      ? t("Yazır…")
                      : import.meta.env.VITE_HTTP_CHAT !== "true" && other.isOnline
                        ? t("Onlayn")
                        : t("Profilə bax")}
                  </p>
                </div>
                <ChevronRight size={18} className="text-mist" />
              </Link>
              <BlockButton id={other.id}/>
            </header>
            <Link to={"/elan/" + product.slug} className="product-strip">
              {cover && (
                <img
                  src={cover.thumbnailUrl || cover.url}
                  alt=""
                  className="h-10 w-12 shrink-0 rounded-lg object-cover"
                />
              )}
              <span className="min-w-0 flex-1 line-clamp-2 text-sm font-medium">{product.title}</span>
              <b className="shrink-0 text-sm text-brand-800">{formatPrice(Number(product.price))}</b>
            </Link>
            <div
              className="timeline"
              ref={timeline}
              onScroll={(e) => {
                const el = e.currentTarget;
                nearEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
              }}
            >
              {!rows.length && <p className="my-8 text-center text-sm text-mist">{t("İlk mesajı siz yazın.")}</p>}
              {(older?.more ?? thread.data.hasMore) && (
                <button
                  className="mx-auto block p-3 text-sm font-bold text-brand-700"
                  disabled={loadingHistory}
                  onClick={loadOlder}
                >
                  {loadingHistory ? "…" : t("Əvvəlki mesajlar")}
                </button>
              )}
              {rows.map((m, i) => (
                <div key={m.id}>
                  {(!i || formatDate(rows[i - 1].createdAt) !== formatDate(m.createdAt)) && (
                    <div className="day-label">
                      {formatDate(m.createdAt) === formatDate(new Date().toISOString())
                        ? t("Bu gün")
                        : formatDate(m.createdAt)}
                    </div>
                  )}
                  <div className={"bubble " + (m.mine ? "mine" : "theirs")}>
                    {m.imageUrl && (
                      <a href={m.imageUrl} target="_blank" rel="noreferrer">
                        <img
                          src={m.imageUrl}
                          alt={t("Şəkil")}
                          className="mb-1 max-h-60 rounded-xl"
                          onLoad={() => {
                            if (timeline.current && nearEnd.current)
                              timeline.current.scrollTop = timeline.current.scrollHeight;
                          }}
                        />
                      </a>
                    )}
                    {m.body && <p className="whitespace-pre-wrap">{m.body}</p>}
                    <span className="bubble-time">
                      {new Date(m.createdAt).toLocaleTimeString("az-AZ", {
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                      })}
                      {m.mine &&
                        (m.seenAt ? (
                          <CheckCheck size={16} color="#a7f3d0" aria-label={t("Oxundu")} />
                        ) : m.deliveredAt ? (
                          <CheckCheck size={16} aria-label={t("Çatdı")} />
                        ) : (
                          <Check size={16} aria-label={t("Göndərildi")} />
                        ))}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <form
              className="composer"
              onSubmit={(e) => {
                e.preventDefault();
                if (!uploading) void send();
              }}
            >
              <label
                className="relative grid h-11 w-10 shrink-0 place-items-center rounded-full text-brand-700 focus-within:ring-2"
                title={t("Şəkil göndər")}
              >
                <ImagePlus size={23} />
                <input
                  disabled={uploading || sending}
                  className="absolute inset-0 w-full cursor-pointer opacity-0"
                  aria-label={t("Şəkil göndər")}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void sendImage(file);
                  }}
                />
              </label>
              <textarea
                ref={editor}
                rows={1}
                maxLength={2000}
                value={text}
                placeholder={t("Mesaj yazın")}
                aria-label={t("Mesaj yazın")}
                onChange={(e) => {
                  setText(e.target.value);
                  socket?.emit(e.target.value ? "typing:start" : "typing:stop", id);
                }}
                onKeyDown={onKeyDown}
              />
              <button
                aria-label={t("Göndər")}
                disabled={sending || uploading || !text.trim()}
                type="submit"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-700 text-white disabled:opacity-50"
              >
                {sending || uploading ? <LoaderCircle className="animate-spin" size={20} /> : <Send size={19} />}
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}

function Portrait({ person }: { person: User }) {
  return (
    <span className="chat-avatar">
      {person.avatarUrl ? (
        <img src={person.avatarUrl} className="h-full w-full object-cover" alt="" />
      ) : (
        (person.firstName.slice(0, 1) + person.lastName.slice(0, 1)).toLocaleUpperCase("az")
      )}
    </span>
  );
}
