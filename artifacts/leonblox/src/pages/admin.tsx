import { useState, useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";

const SOUND_MAP: Record<string, string> = {
  "vine-boom": "/vine-boom.mp3",
  "evil-laugh": "/evil-laugh.mp3",
  "taco-bell-bong": "/taco-bell-bong.mp3",
  "omg": "/omg.mp3",
  "bruh": "/bruh.mp3",
  "i-got-this": "/i-got-this.mp3",
  "screaming-chicken": "/screaming-chicken.mp3",
  "hee-hee": "/hee-hee.mp3",
  "fahh": "/fahh.mp3",
};

interface Message {
  id: number;
  msg: string;
  sound: string | null;
  played: boolean;
  status: string;
}

interface Signup {
  id: number;
  name: string;
  email: string;
  createdAt: string;
}

function formatDate(iso: string) {
  return (
    new Date(iso).toLocaleString("en-US", {
      timeZone: "America/New_York",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }) + " EST"
  );
}

// ─── Sound Auto-Player ───────────────────────────────────────────
// Runs always-on once admin is logged in; plays sound effects immediately.
function useSoundAutoPlayer() {
  const playingRef = useRef(false);

  useEffect(() => {
    async function checkAndPlay() {
      if (playingRef.current) return;
      const { data } = await supabase
        .from("messages")
        .select("*")
        .eq("status", "approved")
        .eq("played", false)
        .not("sound", "is", null)
        .order("id", { ascending: true })
        .limit(1);

      if (!data || data.length === 0) return;
      const m = data[0];
      if (!m.sound || !SOUND_MAP[m.sound]) {
        // mark played so we don't loop on unknown sounds
        await supabase.from("messages").update({ played: true }).eq("id", m.id);
        return;
      }

      playingRef.current = true;
      // Mark played before playing to prevent double-play
      await supabase.from("messages").update({ played: true }).eq("id", m.id);
      const audio = new Audio(SOUND_MAP[m.sound]);
      audio.volume = 1;
      await audio.play().catch(() => {});
      await new Promise<void>((res) => {
        audio.onended = () => res();
        setTimeout(res, 6000);
      });
      playingRef.current = false;
    }

    const interval = setInterval(checkAndPlay, 1500);
    return () => clearInterval(interval);
  }, []);
}

// ─── Stream Reader ────────────────────────────────────────────────
function StreamReader() {
  const [nowReading, setNowReading] = useState("Nothing yet...");
  const [queue, setQueue] = useState<Message[]>([]);
  const [reading, setReading] = useState(false);
  const processingRef = useRef(false);
  const readingRef = useRef(false);

  useEffect(() => {
    readingRef.current = reading;
  }, [reading]);

  async function refreshQueue() {
    const { data } = await supabase
      .from("messages")
      .select("*")
      .eq("played", false)
      .eq("status", "approved")
      .order("id", { ascending: true });
    setQueue(data ?? []);
  }

  async function processQueue() {
    if (processingRef.current || !readingRef.current) return;

    const { data } = await supabase
      .from("messages")
      .select("*")
      .eq("played", false)
      .eq("status", "approved")
      .order("id", { ascending: true });

    if (!data || data.length === 0) return;

    processingRef.current = true;

    for (const m of data) {
      if (!readingRef.current) break;

      setNowReading(m.msg || "(sound only)");
      setQueue((prev) => prev.filter((x) => x.id !== m.id));

      if (m.sound && SOUND_MAP[m.sound]) {
        const audio = new Audio(SOUND_MAP[m.sound]);
        audio.volume = 1;
        await audio.play().catch(() => {});
        await new Promise<void>((res) => {
          audio.onended = () => res();
          setTimeout(res, 5000);
        });
      }

      if (m.msg && readingRef.current) {
        await new Promise<void>((res) => {
          const utt = new SpeechSynthesisUtterance(m.msg);
          utt.onend = () => res();
          utt.onerror = () => res();
          speechSynthesis.speak(utt);
          setTimeout(res, 10000);
        });
      }

      await supabase.from("messages").update({ played: true }).eq("id", m.id);

      if (readingRef.current) {
        await new Promise<void>((res) => setTimeout(res, 7000));
      }
    }

    setNowReading("Nothing yet...");
    processingRef.current = false;
  }

  useEffect(() => {
    refreshQueue();
    const interval = setInterval(refreshQueue, 2000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!reading) {
      speechSynthesis.cancel();
      setNowReading("Nothing yet...");
      return;
    }
    const interval = setInterval(processQueue, 1500);
    return () => clearInterval(interval);
  }, [reading]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-muted-foreground text-sm font-mono">
          {reading ? "🟢 Reading messages aloud..." : "⚫ Reading paused — queue is live"}
        </p>
        <button
          onClick={() => setReading((r) => !r)}
          className={`font-display font-bold tracking-widest px-6 py-3 text-sm transition-colors ${
            reading
              ? "bg-red-500/20 border border-red-500 text-red-400 hover:bg-red-500/30"
              : "bg-primary text-black hover:bg-primary/80 shadow-[0_0_15px_rgba(0,255,255,0.3)]"
          }`}
        >
          {reading ? "STOP READING" : "START READING"}
        </button>
      </div>

      {reading && (
        <div className="border border-primary/40 bg-primary/5 p-6 text-center shadow-[0_0_20px_rgba(0,255,255,0.1)]">
          <p className="font-display text-xs tracking-widest text-primary/60 mb-3">NOW READING</p>
          <p className="text-2xl md:text-3xl font-bold text-primary drop-shadow-[0_0_8px_rgba(0,255,255,0.6)]">
            {nowReading}
          </p>
        </div>
      )}

      <div className="border border-border bg-card/20">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <p className="font-display text-xs tracking-widest text-muted-foreground">
            APPROVED QUEUE — {queue.length} pending
          </p>
          {queue.length > 0 && !reading && (
            <p className="text-xs font-mono text-primary/60">Hit START READING to play</p>
          )}
        </div>
        {queue.length === 0 ? (
          <p className="px-4 py-6 text-muted-foreground font-mono text-sm text-center">Queue is empty</p>
        ) : (
          <ol className="divide-y divide-border">
            {queue.map((m, i) => (
              <li key={m.id} className="px-4 py-3 flex items-start gap-3">
                <span className="font-display text-xs text-primary/60 mt-1 shrink-0">{i + 1}</span>
                <div>
                  <p className="text-sm text-foreground">{m.msg}</p>
                  {m.sound && (
                    <p className="text-xs text-muted-foreground font-mono mt-0.5">🔊 {m.sound}</p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

// ─── Moderation ───────────────────────────────────────────────────
function Moderation({ secret }: { secret: string }) {
  const [pending, setPending] = useState<Message[]>([]);
  const [acting, setActing] = useState<Record<number, boolean>>({});

  async function fetchPending() {
    const { data } = await supabase
      .from("messages")
      .select("*")
      .eq("status", "pending")
      .order("id", { ascending: true });
    setPending(data ?? []);
  }

  useEffect(() => {
    fetchPending();
    const interval = setInterval(fetchPending, 3000);
    return () => clearInterval(interval);
  }, []);

  async function moderate(id: number, action: "approve" | "decline") {
    setActing((prev) => ({ ...prev, [id]: true }));
    try {
      await fetch("/api/admin/moderate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret, id, action }),
      });
      setPending((prev) => prev.filter((m) => m.id !== id));
    } finally {
      setActing((prev) => ({ ...prev, [id]: false }));
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm font-mono">
        {pending.length === 0
          ? "No messages waiting for review."
          : `${pending.length} message${pending.length !== 1 ? "s" : ""} waiting — APPROVE to send to stream, DECLINE to discard.`}
      </p>

      {pending.length === 0 ? (
        <div className="border border-border bg-card/20 py-16 text-center">
          <p className="text-muted-foreground font-mono text-sm">Nothing to review right now.</p>
        </div>
      ) : (
        <div className="border border-border divide-y divide-border">
          {pending.map((m) => (
            <div key={m.id} className="px-4 py-4 flex items-center gap-4">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-foreground break-words">{m.msg}</p>
                {m.sound && (
                  <p className="text-xs text-muted-foreground font-mono mt-0.5">🔊 {m.sound}</p>
                )}
              </div>
              <div className="flex gap-2 shrink-0">
                <button
                  disabled={acting[m.id]}
                  onClick={() => moderate(m.id, "approve")}
                  className="font-display font-bold tracking-widest px-4 py-2 text-xs bg-primary text-black hover:bg-primary/80 transition-colors disabled:opacity-40 shadow-[0_0_10px_rgba(0,255,255,0.2)]"
                >
                  APPROVE
                </button>
                <button
                  disabled={acting[m.id]}
                  onClick={() => moderate(m.id, "decline")}
                  className="font-display font-bold tracking-widest px-4 py-2 text-xs bg-red-500/20 border border-red-500 text-red-400 hover:bg-red-500/30 transition-colors disabled:opacity-40"
                >
                  DECLINE
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Email List ───────────────────────────────────────────────────
function EmailList({ secret }: { secret: string }) {
  const [signups, setSignups] = useState<Signup[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/admin/signups?secret=${encodeURIComponent(secret)}`)
      .then((r) => r.json())
      .then((data) => { if (Array.isArray(data)) setSignups(data); })
      .finally(() => setLoading(false));
  }, [secret]);

  function handleDownload() {
    window.open(`/api/admin/export-signups?secret=${encodeURIComponent(secret)}`, "_blank");
  }

  if (loading) return <p className="text-muted-foreground font-mono text-sm text-center py-12">Loading...</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <p className="text-muted-foreground text-sm font-mono">{signups.length} subscriber{signups.length !== 1 ? "s" : ""}</p>
        <button
          onClick={handleDownload}
          className="bg-primary text-black font-display font-bold tracking-widest px-6 py-3 text-sm hover:bg-primary/80 transition-colors shadow-[0_0_15px_rgba(0,255,255,0.3)]"
        >
          DOWNLOAD CSV
        </button>
      </div>

      {signups.length === 0 ? (
        <div className="border border-border bg-card/20 py-16 text-center">
          <p className="text-muted-foreground font-mono text-sm">No signups yet.</p>
        </div>
      ) : (
        <div className="border border-border overflow-hidden">
          <div className="grid grid-cols-[1fr_2fr_auto] font-display text-xs tracking-widest text-muted-foreground bg-card/40 border-b border-border">
            <div className="px-4 py-3">NAME</div>
            <div className="px-4 py-3">EMAIL</div>
            <div className="px-4 py-3 text-right">SIGNED UP</div>
          </div>
          {signups.map((s, i) => (
            <div
              key={s.id}
              className={`grid grid-cols-[1fr_2fr_auto] text-sm border-b border-border last:border-0 ${i % 2 === 0 ? "bg-transparent" : "bg-card/10"}`}
            >
              <div className="px-4 py-3 font-medium truncate">{s.name}</div>
              <div className="px-4 py-3 font-mono text-muted-foreground truncate">{s.email}</div>
              <div className="px-4 py-3 font-mono text-muted-foreground text-right text-xs whitespace-nowrap">{formatDate(s.createdAt)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

type PromoAdminOrder = {
  id: string;
  createdAt: number;
  status: string;
  paymentStatus: string;
  amountTotal: number;
  currency: string;
  customerEmail: string | null;
  video: string;
  videoLength: string;
  item: string;
  speed: string;
  gameLink: string;
  gameName: string;
  gameIcon: string;
  name: string;
  discord: string;
  streamTime: string;
  notes: string;
};

function safeRobloxLink(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (
      url.protocol === "https:" &&
      (host === "roblox.com" || host.endsWith(".roblox.com") || host === "ro.blox.com")
    ) {
      return url.toString();
    }
  } catch {
    // Older checkout sessions may contain a malformed link.
  }
  return null;
}

function safeGameIcon(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && (url.hostname === "rbxcdn.com" || url.hostname.endsWith(".rbxcdn.com"))) {
      return url.toString();
    }
  } catch {
    // Ignore malformed image URLs from older sessions.
  }
  return null;
}

function PromoOrders({ secret }: { secret: string }) {
  const [orders, setOrders] = useState<PromoAdminOrder[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  async function loadPage(after?: string, append = false) {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");

    try {
      const query = after ? `?starting_after=${encodeURIComponent(after)}` : "";
      const response = await fetch(`/api/admin/promo-orders${query}`, {
        headers: { "x-admin-secret": secret },
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Could not load PROMO requests.");
      }

      const pageOrders = Array.isArray(payload.orders) ? payload.orders as PromoAdminOrder[] : [];
      setOrders((current) => append ? [...current, ...pageOrders] : pageOrders);
      setHasMore(Boolean(payload.hasMore));
      setCursor(typeof payload.nextCursor === "string" ? payload.nextCursor : null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load PROMO requests.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    void loadPage();
  }, [secret]);

  if (loading) {
    return <p className="py-12 text-center font-mono text-sm text-muted-foreground">Loading PROMO requests...</p>;
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Paid and incomplete checkout requests appear here.
        </p>
        <button
          type="button"
          onClick={() => void loadPage()}
          className="border border-border px-4 py-2 font-display text-xs font-bold tracking-widest transition-colors hover:border-primary hover:text-primary"
        >
          REFRESH
        </button>
      </div>

      {error && (
        <div role="alert" className="border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
          {error}
        </div>
      )}

      {!error && orders.length === 0 ? (
        <div className="border border-border bg-card/20 py-16 text-center">
          <p className="font-mono text-sm text-muted-foreground">No PROMO checkout requests found.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const gameLink = safeRobloxLink(order.gameLink);
            const gameIcon = safeGameIcon(order.gameIcon);
            const paid = order.paymentStatus === "paid";
            const amount = new Intl.NumberFormat("en-US", {
              style: "currency",
              currency: order.currency.toUpperCase(),
            }).format(order.amountTotal / 100);

            return (
              <article key={order.id} className="overflow-hidden border border-border bg-card/20">
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card/30 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`border px-2 py-1 font-display text-[10px] font-bold tracking-widest ${
                      paid
                        ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-300"
                        : "border-amber-400/40 bg-amber-400/10 text-amber-200"
                    }`}>
                      {paid ? "PAID" : (order.paymentStatus || order.status).toUpperCase()}
                    </span>
                    <span className="font-display text-xs font-bold tracking-widest text-primary">
                      {amount}
                    </span>
                  </div>
                  <time className="font-mono text-xs text-muted-foreground">
                    {formatDate(new Date(order.createdAt * 1000).toISOString())}
                  </time>
                </header>

                <div className="grid gap-5 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                  <div className="flex items-start gap-3">
                    {gameIcon ? (
                      <img
                        src={gameIcon}
                        alt=""
                        className="h-16 w-16 rounded-lg border border-border object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-2xl text-primary">
                        🎮
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-display font-bold">{order.gameName || "Roblox game"}</p>
                      <p className="mt-1 break-words text-sm text-muted-foreground">
                        {gameLink ? (
                          <a href={gameLink} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-primary">
                            Open game link
                          </a>
                        ) : "No valid game link"}
                      </p>
                    </div>
                  </div>

                  <dl className="grid gap-x-5 gap-y-3 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="font-display text-[10px] font-bold tracking-widest text-muted-foreground">REQUESTED BY</dt>
                      <dd className="mt-1 break-words">{order.name || "Not provided"}</dd>
                    </div>
                    <div>
                      <dt className="font-display text-[10px] font-bold tracking-widest text-muted-foreground">DISCORD</dt>
                      <dd className="mt-1 break-words">{order.discord || "Not provided"}</dd>
                    </div>
                    {order.customerEmail && (
                      <div>
                        <dt className="font-display text-[10px] font-bold tracking-widest text-muted-foreground">CHECKOUT EMAIL</dt>
                        <dd className="mt-1 break-words">{order.customerEmail}</dd>
                      </div>
                    )}
                    <div>
                      <dt className="font-display text-[10px] font-bold tracking-widest text-muted-foreground">VIDEO</dt>
                      <dd className="mt-1 break-words">{order.item || order.video || "Not provided"}</dd>
                    </div>
                    {order.videoLength && (
                      <div>
                        <dt className="font-display text-[10px] font-bold tracking-widest text-muted-foreground">VIDEO LENGTH</dt>
                        <dd className="mt-1 break-words">{order.videoLength === "5-10" ? "5–10 min" : "3–5 min"}</dd>
                      </div>
                    )}
                    <div>
                      <dt className="font-display text-[10px] font-bold tracking-widest text-muted-foreground">SPEED</dt>
                      <dd className="mt-1 break-words">{order.speed || "Not provided"}</dd>
                    </div>
                    {order.streamTime && (
                      <div>
                        <dt className="font-display text-[10px] font-bold tracking-widest text-muted-foreground">STREAM TIME</dt>
                        <dd className="mt-1 break-words">{order.streamTime}</dd>
                      </div>
                    )}
                    <div className="sm:col-span-2">
                      <dt className="font-display text-[10px] font-bold tracking-widest text-muted-foreground">WHAT TO SHOW</dt>
                      <dd className="mt-1 whitespace-pre-wrap break-words">{order.notes || "No extra instructions"}</dd>
                    </div>
                  </dl>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {hasMore && cursor && (
        <div className="text-center">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadPage(cursor, true)}
            className="border border-primary/50 px-6 py-3 font-display text-xs font-bold tracking-widest text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
          >
            {loadingMore ? "LOADING..." : "LOAD MORE REQUESTS"}
          </button>
        </div>
      )}
    </section>
  );
}

// ─── Main Admin Page ──────────────────────────────────────────────
export default function Admin() {
  const [secret, setSecret] = useState("");
  const [authed, setAuthed] = useState(false);

  // Auto-play sound effects as soon as they're approved — no button needed
  useSoundAutoPlayer();
  const [tab, setTab] = useState<"stream" | "moderation" | "emails" | "promo">("moderation");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/signups?secret=${encodeURIComponent(secret)}`);
      if (res.status === 401) {
        setError("Wrong password.");
        setLoading(false);
        return;
      }
      setAuthed(true);
    } catch {
      setError("Network error. Try again.");
    }
    setLoading(false);
  }

  if (!authed) {
    return (
      <div className="min-h-[100dvh] bg-background text-foreground flex items-center justify-center px-6">
        <div className="w-full max-w-sm">
          <h1 className="font-display font-bold text-3xl tracking-widest text-center mb-8">
            ADMIN <span className="text-primary">ACCESS</span>
          </h1>
          <form onSubmit={handleLogin} className="border border-border bg-card/30 p-8 flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <label className="font-display text-xs tracking-widest text-muted-foreground">PASSWORD</label>
              <input
                type="password"
                required
                autoFocus
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="Enter admin password"
                className="bg-background border border-border px-4 py-3 text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary transition-colors font-mono text-sm"
              />
            </div>
            {error && <p className="text-red-400 text-sm font-mono">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="bg-primary text-black font-display font-bold tracking-widest py-3 text-sm hover:bg-primary/80 transition-colors disabled:opacity-50"
            >
              {loading ? "CHECKING..." : "ENTER"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const tabs = [
    { key: "moderation" as const, label: "MODERATION" },
    { key: "stream" as const, label: "STREAM READER" },
    { key: "emails" as const, label: "EMAIL LIST" },
    { key: "promo" as const, label: "PROMO ORDERS" },
  ];

  return (
    <div className="min-h-[100dvh] bg-background text-foreground px-6 py-12">
      <div className="max-w-4xl mx-auto">

        <h1 className="font-display font-bold text-3xl tracking-widest mb-8">
          LEON<span className="text-primary">BLOX</span> ADMIN
        </h1>

        <div className="flex flex-wrap border-b border-border mb-8">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`font-display text-sm tracking-widest px-6 py-3 transition-colors ${
                tab === t.key
                  ? "text-primary border-b-2 border-primary -mb-px"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "moderation" && <Moderation secret={secret} />}
        {tab === "stream" && <StreamReader />}
        {tab === "emails" && <EmailList secret={secret} />}
        {tab === "promo" && <PromoOrders secret={secret} />}

      </div>
    </div>
  );
}
