import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { Gamepad2 } from "lucide-react";
import SiteNav from "@/components/site-nav";

type Order = {
  video: string;
  item: string;
  speed: string;
  gameName: string;
  gameIcon: string | null;
  total: number;
};
type Status = "loading" | "success" | "unpaid" | "error";

const DEFAULT_GLOW: [string, string] = ["0,220,255", "151,67,255"];
const CONFETTI = ["#7df9ff", "#5fe03a", "#ffd23f", "#b44dff", "#ffffff", "#2f8cff"];

// Picks the two strongest colors from the game icon. Falls back to the site colors.
function useIconGlow(icon: string | null | undefined): [string, string] {
  const [glow, setGlow] = useState(DEFAULT_GLOW);
  useEffect(() => {
    setGlow(DEFAULT_GLOW);
    if (!icon) return;
    let active = true;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 32;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(image, 0, 0, 32, 32);
        const { data } = ctx.getImageData(0, 0, 32, 32);
        const buckets = Array.from({ length: 12 }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
        for (let i = 0; i < data.length; i += 4) {
          const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
          const max = Math.max(r, g, b);
          const range = max - Math.min(r, g, b);
          if (range < 80 || max < 70) continue;
          const hue =
            max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
          const bucket = buckets[Math.floor(hue * 2) % 12];
          bucket.weight += range;
          bucket.r += r * range;
          bucket.g += g * range;
          bucket.b += b * range;
        }
        const top = buckets.filter((b) => b.weight > 2000).sort((a, b) => b.weight - a.weight);
        if (!active || top.length === 0) return;
        // Make the color vivid, so it glows instead of looking gray.
        const rgb = (bucket: (typeof top)[number]) => {
          const parts = [bucket.r, bucket.g, bucket.b];
          const low = Math.min(...parts);
          const spread = Math.max(...parts) - low;
          return parts.map((v) => Math.round(25 + ((v - low) / spread) * 200)).join(",");
        };
        setGlow([rgb(top[0]), rgb(top[1] ?? top[0])]);
      } catch {
        // The image host blocked reading colors, so keep the site colors.
      }
    };
    image.src = icon;
    return () => {
      active = false;
    };
  }, [icon]);
  return glow;
}

function Confetti() {
  const bits = useMemo(
    () =>
      Array.from({ length: 40 }, (_, i) => ({
        // Two strips at the sides, so nothing covers the words.
        side: i % 2 ? "right" : "left",
        offset: (i * 37.3) % 100,
        top: 12 + ((i * 41.7) % 80),
        color: CONFETTI[i % CONFETTI.length],
        turn: (i * 47) % 360,
        round: i % 4 === 0,
        delay: (i % 9) * 60,
      })),
    [],
  );
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {(["left", "right"] as const).map((side) => (
        <div
          key={side}
          className="absolute inset-y-0"
          style={{ [side]: 0, width: "max(14px, calc((100vw - 760px) / 2))" }}
        >
          {bits
            .filter((bit) => bit.side === side)
            .map((bit, i) => (
              <span
                key={i}
                className="absolute animate-in fade-in slide-in-from-top-96 fill-mode-both duration-1000 motion-reduce:animate-none"
                style={{ left: `${bit.offset * 0.85}%`, top: `${bit.top}%`, animationDelay: `${bit.delay}ms` }}
              >
                <span
                  className="block"
                  style={{
                    width: 9,
                    height: bit.round ? 9 : 15,
                    borderRadius: bit.round ? "50%" : 2,
                    background: bit.color,
                    transform: `rotate(${bit.turn}deg)`,
                  }}
                />
              </span>
            ))}
        </div>
      ))}
    </div>
  );
}

export default function PromoOrder() {
  const [status, setStatus] = useState<Status>("loading");
  const [order, setOrder] = useState<Order | null>(null);
  const [copied, setCopied] = useState(false);
  const [first, second] = useIconGlow(order?.gameIcon);

  useEffect(() => {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    document.head.appendChild(robots);

    const id = new URLSearchParams(window.location.search).get("session_id");
    if (!id) {
      setStatus("error");
    } else {
      fetch(`/api/promo/order?session_id=${encodeURIComponent(id)}`, { cache: "no-store" })
        .then(async (response) => {
          if (response.status === 402) return setStatus("unpaid");
          if (!response.ok) return setStatus("error");
          setOrder((await response.json()) as Order);
          setStatus("success");
        })
        .catch(() => setStatus("error"));
    }
    return () => robots.remove();
  }, []);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy your order link:", window.location.href);
    }
  }

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-background text-foreground">
      {status === "success" && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(ellipse 60% 65% at 18% 25%, rgba(${first},.34), transparent 70%), radial-gradient(ellipse 60% 70% at 85% 60%, rgba(${second},.34), transparent 70%)`,
            }}
          />
          <Confetti />
        </>
      )}
      <SiteNav />
      <main className="relative mx-auto flex w-full max-w-[720px] flex-col items-center gap-6 px-5 pb-20 pt-32 text-center sm:pt-36">
        {status === "loading" && <p role="status" className="text-lg text-muted-foreground">Checking your payment...</p>}

        {status === "success" && order && (
          <>
            <h1 className="whitespace-nowrap font-display text-[2.5rem] font-bold leading-none sm:text-7xl">ORDER IN! 🔥</h1>
            <div className="flex w-full flex-wrap items-center gap-5 rounded-2xl border border-white/15 bg-[#0c0e12]/90 p-5 text-left sm:p-6">
              {order.gameIcon ? (
                <img
                  src={order.gameIcon}
                  alt={`${order.gameName} game icon`}
                  className="h-24 w-24 rounded-2xl object-cover sm:h-28 sm:w-28"
                />
              ) : (
                <div className="flex h-24 w-24 items-center justify-center rounded-2xl bg-white/5">
                  <Gamepad2 aria-hidden="true" className="h-10 w-10 text-primary" />
                </div>
              )}
              <div className="min-w-0 flex-1 basis-40">
                <h2 className="break-words text-2xl font-bold normal-case leading-tight text-primary sm:text-3xl">{order.gameName}</h2>
                <p className="mt-1 text-foreground/85">{order.item}</p>
                <p className="text-sm text-foreground/70">{order.speed}</p>
              </div>
              <p className="font-display text-4xl font-bold">${order.total}</p>
            </div>
            <div className="w-full rounded-2xl border border-white/15 bg-[#09090b]/90 px-5 py-8">
              <p className="font-display text-3xl font-bold leading-tight sm:text-4xl">
                {order.video === "livestream" ? "I'll message you to lock in the time" : "I'll message you on Discord soon"}
              </p>
            </div>
            <p className="text-lg font-medium">Keep an eye on your Discord.</p>
            <button
              type="button"
              onClick={copyLink}
              className="min-h-[54px] rounded-xl bg-primary px-8 font-display text-xl font-bold text-primary-foreground transition-transform hover:scale-[1.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white motion-reduce:transition-none"
            >
              {copied ? "Copied!" : "Copy my order link"}
            </button>
            <p className="-mt-3 text-sm text-foreground/75">Save it to check your order anytime.</p>
          </>
        )}

        {(status === "unpaid" || status === "error") && (
          <>
            <h1 className="font-display text-4xl font-bold">
              {status === "unpaid" ? "Payment not finished" : "Can't load this order"}
            </h1>
            <p className="text-foreground/80">
              {status === "unpaid"
                ? "You haven't been charged yet. Go back and try again."
                : "If you already paid, don't pay again. Refresh this page, or email leonbloxofficial@gmail.com."}
            </p>
            <Link href="/promo" className="font-bold text-primary underline underline-offset-4">
              Back to Promo
            </Link>
          </>
        )}
      </main>
    </div>
  );
}
