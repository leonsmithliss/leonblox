import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Form } from "@/components/ui/form";
import SiteNav from "@/components/site-nav";
import SiteFooter from "@/components/site-footer";
import {
  Check,
  Clapperboard,
  Clock3,
  Gamepad2,
  LoaderCircle,
  Radio,
  Sparkles,
  Video,
  Zap,
} from "lucide-react";

type PackageId = "short" | "full" | "livestream" | "bundle";
type Delivery = "normal" | "express";
type PromoRequest = {
  name: string;
  contact: string;
  gameLink: string;
  instructions: string;
};
type RobloxGameLookup = {
  placeId: number;
  name: string;
  icon: string | null;
};
type PackageOption = {
  id: PackageId;
  name: string;
  detail: string;
  price: number;
  icon: typeof Video;
  tag?: string;
};

const packages: PackageOption[] = [
  { id: "short", name: "Short", detail: "30–60 sec", price: 15, icon: Clapperboard },
  { id: "full", name: "Full Video", detail: "3–10 min", price: 25, icon: Video },
  { id: "livestream", name: "Livestream", detail: "Free Short included", price: 35, icon: Radio },
  { id: "bundle", name: "Bundle", detail: "1 full video + 2 Shorts", price: 45, icon: Sparkles, tag: "BEST DEAL" },
];

const expressEnabled = import.meta.env.VITE_PROMO_EXPRESS_ENABLED !== "false";

function parsePlaceId(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  try {
    const normalized = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(normalized);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!/(^|\.)roblox\.com$/i.test(url.hostname)) return null;
    const pathMatch = url.pathname.match(/\/games\/(\d+)(?:\/|$)/i);
    if (pathMatch) return pathMatch[1];
    const queryPlaceId = url.searchParams.get("placeId");
    if (queryPlaceId && /^\d+$/.test(queryPlaceId)) return queryPlaceId;
  } catch {
    return null;
  }

  return null;
}

export default function Promo() {
  const [selected, setSelected] = useState<PackageId>("full");
  const [hours, setHours] = useState(1);
  const [delivery, setDelivery] = useState<Delivery>("normal");
  const [game, setGame] = useState<RobloxGameLookup | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupFailed, setLookupFailed] = useState(false);
  const [handoff, setHandoff] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);
  const form = useForm<PromoRequest>({
    defaultValues: { name: "", contact: "", gameLink: "", instructions: "" },
    mode: "onSubmit",
  });
  const gameLink = form.watch("gameLink");

  useEffect(() => {
    activeRequest.current?.abort();
    setGame(null);
    setLookupFailed(false);
    setLookupLoading(false);

    const placeId = parsePlaceId(gameLink ?? "");
    if (!gameLink?.trim()) return;

    if (!placeId) {
      setLookupFailed(true);
      return;
    }

    const controller = new AbortController();
    activeRequest.current = controller;
    const timeout = window.setTimeout(async () => {
      setLookupLoading(true);
      try {
        const response = await fetch(`/api/roblox-games/lookup/${placeId}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Game lookup failed");
        const result = (await response.json()) as RobloxGameLookup;
        if (!controller.signal.aborted) {
          setGame(result);
          setLookupFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setGame(null);
          setLookupFailed(true);
        }
      } finally {
        if (!controller.signal.aborted) setLookupLoading(false);
      }
    }, 450);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [gameLink]);

  const activePackage = packages.find((option) => option.id === selected)!;
  const canExpress = expressEnabled && (selected === "short" || selected === "full");
  const expressPrice = selected === "short" ? 10 : 15;
  const total = useMemo(
    () => activePackage.price * (selected === "livestream" ? hours : 1) + (canExpress && delivery === "express" ? expressPrice : 0),
    [activePackage.price, canExpress, delivery, expressPrice, hours, selected],
  );

  function choosePackage(id: PackageId) {
    setSelected(id);
    if (id !== "short" && id !== "full") setDelivery("normal");
  }

  function handleSubmit(values: PromoRequest) {
    const packageLabel = selected === "livestream"
      ? `Livestream — ${hours} hour${hours === 1 ? "" : "s"}`
      : activePackage.name;
    const deliveryLabel = selected === "short" || selected === "full"
      ? canExpress && delivery === "express"
        ? selected === "short" ? "Express — Short in 3 hours (+$10)" : "Express — Full Video same day (+$15)"
        : "Normal — 24 hours — Free"
      : "Not applicable";
    const orderDetails = [
      `Name: ${values.name.trim()}`,
      `Discord or email: ${values.contact.trim()}`,
      `Roblox game link: ${values.gameLink.trim()}`,
      `Resolved game name: ${game?.name ?? "Not resolved"}`,
      `Package: ${packageLabel}`,
      `Stream hours: ${selected === "livestream" ? hours : "N/A"}`,
      `Delivery: ${deliveryLabel}`,
      `Total: $${total}`,
      `What should I show?: ${values.instructions.trim() || "Not provided"}`,
    ].join("\n");
    const subject = encodeURIComponent(`PROMO request — ${game?.name ?? "Roblox game"}`);
    const body = encodeURIComponent(orderDetails);
    setHandoff(true);
    window.location.href = `mailto:leonbloxofficial@gmail.com?subject=${subject}&body=${body}`;
  }

  return (
    <div className="min-h-[100dvh] w-full overflow-x-hidden bg-background text-foreground">
      <SiteNav />
      <main className="relative mx-auto w-full max-w-[690px] px-4 pb-20 pt-28 sm:px-7 sm:pt-32">
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-20 h-72 w-[min(90vw,660px)] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(0,220,255,.11),rgba(165,71,255,.06)_42%,transparent_72%)]" />
        <div className="relative">
          <header className="mb-9 text-center sm:mb-11">
            <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/[0.06] px-3 py-1.5 font-mono text-[10px] font-bold tracking-[.18em] text-primary">
              <Sparkles className="h-3.5 w-3.5" /> LEONBLOX PROMO
            </span>
            <h1 className="mx-auto max-w-[620px] normal-case text-[2.55rem] font-bold leading-[.98] tracking-[-.035em] sm:text-5xl md:text-[3.35rem]">
              Get your game in front of <span className="text-primary">120K+</span> Roblox fans
            </h1>
          </header>

          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-8">
              <section aria-label="Your Roblox game" className="rounded-2xl border border-white/[.09] bg-[#10131b]/90 p-4 shadow-[0_18px_60px_rgba(0,0,0,.22)] sm:p-6">
                <label htmlFor="promo-game-link" className="mb-2 block font-display text-sm font-bold tracking-[.1em] text-foreground">
                  Paste your Roblox game link
                </label>
                <div className={`flex min-h-14 items-center gap-3 rounded-xl border bg-background/80 px-4 transition-colors focus-within:border-primary/70 ${lookupFailed ? "border-rose-400/50" : "border-white/[.12]"}`}>
                  <Gamepad2 className="h-5 w-5 shrink-0 text-primary" />
                  <input
                    id="promo-game-link"
                    data-testid="input-game-link"
                    type="text"
                    autoComplete="url"
                    required
                    aria-describedby={lookupFailed ? "promo-lookup-error" : undefined}
                    {...form.register("gameLink", { required: true })}
                    placeholder="Paste your Roblox game link"
                    className="min-w-0 flex-1 bg-transparent py-3 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
                  />
                  {lookupLoading && <LoaderCircle aria-label="Looking up game" className="h-5 w-5 shrink-0 animate-spin text-primary motion-reduce:animate-none" data-testid="status-game-loading" />}
                </div>
                {lookupFailed && (
                  <p id="promo-lookup-error" role="status" data-testid="status-game-lookup-error" className="mt-2 text-sm font-medium text-rose-300">
                    Can't find that game, check your link
                  </p>
                )}
                {game && (
                  <div key={game.placeId} data-testid="status-game-resolved" className="mt-4 flex items-center gap-3 rounded-xl border border-primary/35 bg-[linear-gradient(105deg,rgba(0,220,255,.1),rgba(151,67,255,.12))] p-3 shadow-[0_0_28px_rgba(0,220,255,.11),0_0_35px_rgba(151,67,255,.09)] animate-in fade-in slide-in-from-bottom-2 duration-500 motion-reduce:animate-none">
                    {game.icon ? (
                      <img src={game.icon} alt={`${game.name} Roblox game icon`} className="h-14 w-14 shrink-0 rounded-lg border border-white/15 object-cover shadow-[0_0_18px_rgba(0,220,255,.22)]" data-testid="img-resolved-game-icon" />
                    ) : (
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-background/70 text-primary"><Gamepad2 className="h-6 w-6" /></span>
                    )}
                    <p className="min-w-0 text-sm font-semibold leading-5 text-foreground" data-testid="text-resolved-game-name">
                      Let's make a video on <span className="text-primary">{game.name}</span>!
                    </p>
                  </div>
                )}
              </section>

              <section>
                <div className="mb-3 flex items-end justify-between gap-3">
                  <h2 className="normal-case text-2xl font-bold tracking-wide sm:text-[1.7rem]">Pick your video</h2>
                  <span className="pb-1 font-mono text-[10px] tracking-[.14em] text-muted-foreground">CHOOSE ONE</span>
                </div>
                <div className="space-y-2.5">
                  {packages.map((option) => {
                    const Icon = option.icon;
                    const isSelected = selected === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        data-testid={`button-package-${option.id}`}
                        aria-pressed={isSelected}
                        onClick={() => choosePackage(option.id)}
                        className={`relative flex min-h-[78px] w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-[border-color,background-color,box-shadow,transform] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:gap-4 sm:px-5 ${isSelected ? "border-primary/75 bg-primary/[.075] shadow-[0_0_24px_rgba(0,220,255,.13),inset_0_0_20px_rgba(0,220,255,.035)]" : "border-white/[.09] bg-[#10131b]/75 hover:border-white/25"} motion-reduce:transition-none`}
                      >
                        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border ${isSelected ? "border-primary/30 bg-primary/10 text-primary" : "border-white/10 bg-white/[.035] text-muted-foreground"}`}>
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-lg font-bold leading-5 tracking-wide sm:text-xl">{option.name}</span>
                            {option.tag && <span className="rounded-sm bg-secondary px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-[.12em] text-white">{option.tag}</span>}
                          </span>
                          <span className="mt-1 block text-xs leading-4 text-muted-foreground sm:text-[13px]">{option.detail}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className={`font-display text-2xl font-bold tabular-nums ${isSelected ? "text-primary" : "text-foreground"}`}>
                            ${option.price}{option.id === "livestream" && <span className="ml-0.5 text-xs text-muted-foreground">/hour</span>}
                          </span>
                        </span>
                        {isSelected && <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-background" aria-label="Selected"><Check className="h-3.5 w-3.5" /></span>}
                      </button>
                    );
                  })}
                </div>
              </section>

              {canExpress && (
                <section data-testid="section-delivery" className="space-y-3">
                  <h2 className="normal-case text-2xl font-bold tracking-wide">How fast?</h2>
                  <div className="grid gap-2.5">
                    <button
                      type="button"
                      data-testid="button-delivery-normal"
                      aria-pressed={delivery === "normal"}
                      onClick={() => setDelivery("normal")}
                      className={`flex min-h-[62px] items-center justify-between rounded-xl border px-4 text-left transition-colors ${delivery === "normal" ? "border-primary/60 bg-primary/[.06]" : "border-white/[.09] bg-[#10131b]/70 hover:border-white/25"}`}
                    >
                      <span className="flex items-center gap-3"><Clock3 className={`h-4 w-4 ${delivery === "normal" ? "text-primary" : "text-muted-foreground"}`} /><span className="font-display text-base font-bold">Normal <span className="ml-1 font-sans text-xs font-normal text-muted-foreground">— 24 hours —</span></span></span>
                      <span className="font-mono text-xs text-primary">Free</span>
                    </button>
                    <button
                      type="button"
                      data-testid="button-delivery-express"
                      aria-pressed={delivery === "express"}
                      onClick={() => setDelivery("express")}
                      className={`flex min-h-[62px] items-center justify-between rounded-xl border px-4 text-left transition-colors ${delivery === "express" ? "border-secondary/70 bg-secondary/[.08]" : "border-white/[.09] bg-[#10131b]/70 hover:border-white/25"}`}
                    >
                      <span className="flex items-center gap-3"><Zap className={`h-4 w-4 ${delivery === "express" ? "text-secondary" : "text-muted-foreground"}`} /><span className="font-display text-base font-bold">Express: <span className="ml-1 font-sans text-xs font-normal text-muted-foreground">{selected === "short" ? "Short in 3 hours" : "Full Video same day"}</span></span></span>
                      <span className="font-mono text-xs text-secondary">+${expressPrice}</span>
                    </button>
                  </div>
                </section>
              )}

              {selected === "livestream" && (
                <div data-testid="control-livestream-hours" className="flex min-h-14 items-center justify-between rounded-xl border border-white/[.1] bg-[#10131b]/75 px-4 py-2.5">
                  <span className="font-display text-sm font-bold tracking-wide">Stream hours <span className="ml-1 font-sans text-xs font-normal text-muted-foreground">· $35/hour</span></span>
                  <span className="flex items-center gap-3">
                    <button type="button" aria-label="Decrease livestream hours" data-testid="button-hours-decrease" onClick={() => setHours((value) => Math.max(1, value - 1))} disabled={hours <= 1} className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-muted-foreground transition hover:border-primary/50 hover:text-primary disabled:opacity-35"><span aria-hidden="true" className="text-lg leading-none">−</span></button>
                    <output data-testid="text-livestream-hours" className="min-w-5 text-center font-mono text-sm tabular-nums">{hours}</output>
                    <button type="button" aria-label="Increase livestream hours" data-testid="button-hours-increase" onClick={() => setHours((value) => Math.min(8, value + 1))} className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-muted-foreground transition hover:border-primary/50 hover:text-primary"><span aria-hidden="true" className="text-lg leading-none">+</span></button>
                  </span>
                </div>
              )}

              <section className="space-y-4 rounded-2xl border border-white/[.09] bg-[#10131b]/85 p-4 sm:p-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="flex flex-col gap-2">
                    <span className="font-display text-sm font-bold tracking-wide">Your name <span className="text-primary">*</span></span>
                    <input data-testid="input-requester-name" type="text" autoComplete="name" required {...form.register("name", { required: true })} placeholder="Name or creator name" className="min-h-12 rounded-lg border border-white/[.12] bg-background/80 px-3.5 text-sm placeholder:text-muted-foreground/55 focus:border-primary/70 focus:outline-none focus:ring-1 focus:ring-primary/25" />
                  </label>
                  <label className="flex flex-col gap-2">
                    <span className="font-display text-sm font-bold tracking-wide">Discord or email <span className="text-primary">*</span></span>
                    <input data-testid="input-contact" type="text" autoComplete="email" required {...form.register("contact", { required: true })} placeholder="Where can I reach you?" className="min-h-12 rounded-lg border border-white/[.12] bg-background/80 px-3.5 text-sm placeholder:text-muted-foreground/55 focus:border-primary/70 focus:outline-none focus:ring-1 focus:ring-primary/25" />
                  </label>
                </div>
                <label className="flex flex-col gap-2">
                  <span className="font-display text-sm font-bold tracking-wide">What should I show? <span className="font-sans text-xs font-normal text-muted-foreground">Optional</span></span>
                  <textarea data-testid="input-video-instructions" rows={3} {...form.register("instructions")} placeholder="Anything specific you’d like featured?" className="resize-y rounded-lg border border-white/[.12] bg-background/80 px-3.5 py-3 text-sm leading-5 placeholder:text-muted-foreground/55 focus:border-primary/70 focus:outline-none focus:ring-1 focus:ring-primary/25" />
                </label>
              </section>

              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-white/[.1] px-1 pb-3 text-sm">
                  <span className="text-muted-foreground">{selected === "livestream" ? `Livestream · ${hours} hour${hours === 1 ? "" : "s"}` : activePackage.name}{canExpress && delivery === "express" ? " · Express" : ""}</span>
                  <span className="font-mono tabular-nums text-foreground">${total}</span>
                </div>
                {selected === "livestream" && <div className="flex items-center justify-between px-1 text-xs text-muted-foreground"><span>Free Short included</span><span className="font-mono text-primary">FREE</span></div>}
                <button data-testid="button-submit-promo" type="submit" className="group flex min-h-[58px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 font-display text-lg font-bold tracking-[.07em] text-background shadow-[0_0_26px_rgba(0,220,255,.24)] transition-[transform,box-shadow,background-color] duration-200 hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-[0_0_36px_rgba(0,220,255,.38),0_0_48px_rgba(150,70,255,.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none motion-reduce:hover:transform-none">
                  Send request - ${total} <Check className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
                </button>
                <p className="text-center text-xs text-muted-foreground">You don't pay now. I'll message you first.</p>
                {handoff && (
                  <p data-testid="status-mailto-handoff" role="status" className="rounded-lg border border-primary/25 bg-primary/[.06] px-3 py-2.5 text-sm leading-5 text-primary">
                    Your email app should open with the request ready. Review it and send the email yourself; it has not been sent automatically.
                  </p>
                )}
              </div>
            </form>
          </Form>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
