import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useForm } from "react-hook-form";
import { Form } from "@/components/ui/form";
import { isExpressOpen, startPromoCheckout } from "@/lib/promo-checkout";
import SiteNav from "@/components/site-nav";
import SiteFooter from "@/components/site-footer";
import {
  Check,
  CheckCircle2,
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
type VideoLength = "3-5" | "5-10";
type Delivery = "normal" | "express";
type PromoRequest = {
  name: string;
  discord: string;
  gameLink: string;
  gameName: string;
  instructions: string;
};
type RobloxGameLookup = {
  placeId: number | null;
  name: string;
  icon: string | null;
  previewImage?: string | null;
};
type ParsedRobloxLink =
  | { kind: "place"; placeId: string }
  | { kind: "share"; code: string }
  | { kind: "short"; code: string }
  | { kind: "unsupported" }
  | { kind: "invalid" };
type PackageOption = {
  id: PackageId;
  name: string;
  detail: string;
  price: number;
  extendedPrice?: number;
  referencePrice?: number;
  extendedReferencePrice?: number;
  expressPrice: number;
  normalLabel: string;
  expressLabel: string;
  icon: typeof Video;
};

const MAX_STREAM_HOURS = 4;

const packages: PackageOption[] = [
  {
    id: "short",
    name: "Short",
    detail: "30–60 sec",
    price: 15,
    expressPrice: 5,
    normalLabel: "Normal (24 hours)",
    expressLabel: "Express (1 hour)",
    icon: Clapperboard,
  },
  {
    id: "full",
    name: "Full Video",
    detail: "Choose 3–5 or 5–10 min",
    price: 25,
    extendedPrice: 35,
    expressPrice: 10,
    normalLabel: "Normal (24 hours)",
    expressLabel: "Express (2 hours)",
    icon: Video,
  },
  {
    id: "livestream",
    name: "Livestream",
    detail: "Free Short included",
    price: 35,
    expressPrice: 10,
    normalLabel: "Pick a day",
    expressLabel: "Go live today",
    icon: Radio,
  },
  {
    id: "bundle",
    name: "Bundle",
    detail: "1 full video + 2 Shorts · choose length",
    price: 45,
    extendedPrice: 55,
    referencePrice: 55,
    extendedReferencePrice: 65,
    expressPrice: 15,
    normalLabel: "Normal (24 hours)",
    expressLabel: "Express (full video in 2 hours, Shorts same day)",
    icon: Sparkles,
  },
];

function getPackagePrice(option: PackageOption, videoLength: VideoLength): number {
  return videoLength === "5-10" ? option.extendedPrice ?? option.price : option.price;
}

function videoLengthLabel(videoLength: VideoLength): string {
  return videoLength === "5-10" ? "5–10 min" : "3–5 min";
}

const GAME_LOAD_LINES = [
  "[GAME]? I'm in. 😎",
  "[GAME]? Let's cook. 🔥",
  "[GAME]? Say less. 🤝",
  "[GAME]? Bet. 🎮",
  "[GAME]? Oh, this is gonna be fun. 😈",
  "[GAME]? Hit record. 🎬",
  "[GAME]? My chat needs to see this. 👀",
  "Hold up... [GAME]?! 🤯",
];

type GameGlowPalette = {
  primary: string;
  secondary: string;
};

type HueBucket = {
  weight: number;
  hueTotal: number;
  saturationTotal: number;
  lightnessTotal: number;
};

const DEFAULT_GAME_GLOW: GameGlowPalette = {
  primary: "hsla(180 100% 50% / 0.22)",
  secondary: "hsla(280 100% 60% / 0.16)",
};

function pickNextGameLineIndex(previousIndex: number | null): number {
  const availableIndices = GAME_LOAD_LINES
    .map((_, index) => index)
    .filter((index) => index !== previousIndex);
  return availableIndices[Math.floor(Math.random() * availableIndices.length)] ?? 0;
}

function toHsl(red: number, green: number, blue: number) {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 2;
  let hue = 0;

  if (delta !== 0) {
    if (max === r) hue = 60 * (((g - b) / delta) % 6);
    else if (max === g) hue = 60 * ((b - r) / delta + 2);
    else hue = 60 * ((r - g) / delta + 4);
  }
  if (hue < 0) hue += 360;

  const saturation =
    delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  return { hue, saturation, lightness };
}

function hueBucketColor(bucket: HueBucket, alpha: number): string {
  const hue = bucket.hueTotal / bucket.weight;
  const saturation = Math.min(
    94,
    Math.max(66, (bucket.saturationTotal / bucket.weight) * 100),
  );
  const lightness = Math.min(
    58,
    Math.max(38, (bucket.lightnessTotal / bucket.weight) * 100),
  );
  return `hsla(${Math.round(hue)} ${Math.round(saturation)}% ${Math.round(lightness)}% / ${alpha})`;
}

function extractGameGlowPalette(image: HTMLImageElement): GameGlowPalette | null {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;

  try {
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const buckets: HueBucket[] = Array.from({ length: 12 }, () => ({
      weight: 0,
      hueTotal: 0,
      saturationTotal: 0,
      lightnessTotal: 0,
    }));
    let visiblePixels = 0;
    let colorfulPixels = 0;

    for (let offset = 0; offset < pixels.length; offset += 4) {
      const alpha = pixels[offset + 3] / 255;
      if (alpha < 0.5) continue;
      visiblePixels += 1;

      const red = pixels[offset];
      const green = pixels[offset + 1];
      const blue = pixels[offset + 2];
      const { hue, saturation, lightness } = toHsl(red, green, blue);
      if (saturation < 0.2 || lightness < 0.07) continue;

      colorfulPixels += 1;
      const weight = saturation * alpha;
      const bucket = buckets[Math.floor(hue / 30) % buckets.length];
      bucket.weight += weight;
      bucket.hueTotal += hue * weight;
      bucket.saturationTotal += saturation * weight;
      bucket.lightnessTotal += lightness * weight;
    }

    if (visiblePixels === 0 || colorfulPixels / visiblePixels < 0.08) return null;

    const rankedBuckets = buckets
      .filter((bucket) => bucket.weight > 0)
      .sort((a, b) => b.weight - a.weight);
    const primary = rankedBuckets[0];
    if (!primary) return null;

    const primaryHue = primary.hueTotal / primary.weight;
    const secondary =
      rankedBuckets.find((bucket) => {
        const secondaryHue = bucket.hueTotal / bucket.weight;
        const distance = Math.abs(primaryHue - secondaryHue);
        return Math.min(distance, 360 - distance) >= 35 && bucket.weight >= primary.weight * 0.1;
      }) ?? rankedBuckets[1] ?? primary;

    return {
      primary: hueBucketColor(primary, 0.3),
      secondary: hueBucketColor(secondary, 0.2),
    };
  } catch {
    return null;
  }
}

function GameLoadLine({
  name,
  lineIndex,
  testId,
}: {
  name: string;
  lineIndex: number | null;
  testId: string;
}) {
  const [prefix, suffix] = GAME_LOAD_LINES[lineIndex ?? 0].split("[GAME]");
  return (
    <p className="min-w-0 font-display text-base font-bold leading-6 sm:text-lg" data-testid={testId}>
      {prefix}
      <span className="text-xl font-extrabold leading-tight text-primary sm:text-2xl">{name}</span>
      {suffix}
    </p>
  );
}

function isRobloxHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "ro.blox.com" ||
    host === "roblox.com" ||
    host.endsWith(".roblox.com")
  );
}

function getExperienceShareCode(url: URL): string | null {
  const code = url.searchParams.get("code");
  const linkType = url.searchParams.get("type");
  if (
    code &&
    /^[a-z\d_-]{16,64}$/i.test(code) &&
    (!linkType || /^ExperienceDetails$/i.test(linkType))
  ) {
    return code;
  }
  return null;
}

function parseNestedRobloxLink(value: string): ParsedRobloxLink | null {
  try {
    const nested = new URL(value);
    if (nested.protocol === "roblox:") {
      const placeId = nested.searchParams.get("placeId");
      if (placeId && /^\d{1,16}$/.test(placeId)) {
        return { kind: "place", placeId };
      }
      const code = getExperienceShareCode(nested);
      return code ? { kind: "share", code } : null;
    }
    if (
      (nested.protocol === "https:" || nested.protocol === "http:") &&
      isRobloxHost(nested.hostname)
    ) {
      return parseRobloxUrl(nested, false);
    }
  } catch {
    return null;
  }
  return null;
}

function parseRobloxUrl(url: URL, allowShortLink: boolean): ParsedRobloxLink {
  const hostname = url.hostname.toLowerCase();
  if (!isRobloxHost(hostname)) return { kind: "invalid" };

  const pathMatch = url.pathname.match(/\/games\/(\d+)(?:\/|$)/i);
  const queryPlaceId = url.searchParams.get("placeId");
  const placeId = pathMatch?.[1] ?? queryPlaceId;
  if (placeId && /^\d{1,16}$/.test(placeId)) {
    return { kind: "place", placeId };
  }

  if (hostname !== "ro.blox.com") {
    const code = getExperienceShareCode(url);
    if (code && /\/(?:share|share-links)(?:\/|$)/i.test(url.pathname)) {
      return { kind: "share", code };
    }
    return { kind: "unsupported" };
  }

  const directShareCode = getExperienceShareCode(url);
  if (directShareCode) return { kind: "share", code: directShareCode };

  for (const key of ["af_dp", "deep_link_value", "af_web_dp", "link", "url"]) {
    const nested = url.searchParams.get(key);
    if (!nested) continue;
    const parsedNested = parseNestedRobloxLink(nested);
    if (parsedNested && parsedNested.kind !== "invalid") return parsedNested;
  }

  const shortCode = url.pathname.split("/").filter(Boolean)[0];
  if (allowShortLink && shortCode && /^[A-Za-z0-9_-]{2,64}$/.test(shortCode)) {
    return { kind: "short", code: shortCode };
  }
  return { kind: "unsupported" };
}

function parseRobloxLink(value: string): ParsedRobloxLink {
  const trimmed = value.trim();
  if (!trimmed) return { kind: "invalid" };

  try {
    const normalized = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(normalized);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return { kind: "invalid" };
    }
    return parseRobloxUrl(url, true);
  } catch {
    return { kind: "invalid" };
  }
}

export default function Promo() {
  const prefersReducedMotion = useReducedMotion();
  const [expressOpen, setExpressOpen] = useState(false);
  const [selected, setSelected] = useState<PackageId>("full");
  const [videoLength, setVideoLength] = useState<VideoLength>("3-5");
  const [hours, setHours] = useState(1);
  const [delivery, setDelivery] = useState<Delivery>("normal");
  const [game, setGame] = useState<RobloxGameLookup | null>(null);
  const [gameGlow, setGameGlow] = useState<GameGlowPalette>(DEFAULT_GAME_GLOW);
  const [gameLineIndex, setGameLineIndex] = useState<number | null>(null);
  const [lookupState, setLookupState] = useState<
    "idle" | "loading" | "resolved" | "fallback" | "invalid"
  >("idle");
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const activeRequest = useRef<AbortController | null>(null);
  const lookupGeneration = useRef(0);
  const lineGeneration = useRef<number | null>(null);
  const previousGameLineIndex = useRef<number | null>(null);
  const form = useForm<PromoRequest>({
    defaultValues: { name: "", discord: "", gameLink: "", gameName: "", instructions: "" },
    mode: "onSubmit",
  });
  const gameLink = form.watch("gameLink");
  const manualGameName = form.watch("gameName");
  const gameImageUrl = game?.icon || game?.previewImage || null;
  const gameIsLoaded = Boolean(game);
  const lookupLoading = lookupState === "loading";

  useEffect(() => {
    if (!gameLink?.trim()) {
      setGameGlow(DEFAULT_GAME_GLOW);
      return;
    }
    if (!gameImageUrl) {
      if (gameIsLoaded) setGameGlow(DEFAULT_GAME_GLOW);
      return;
    }

    let active = true;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (!active) return;
      setGameGlow(extractGameGlowPalette(image) ?? DEFAULT_GAME_GLOW);
    };
    image.onerror = () => {
      if (active) setGameGlow(DEFAULT_GAME_GLOW);
    };
    image.src = gameImageUrl;

    return () => {
      active = false;
      image.onload = null;
      image.onerror = null;
    };
  }, [gameImageUrl, gameIsLoaded, gameLink]);

  const pickGameLineForLookup = useCallback((lookupId: number) => {
    if (lineGeneration.current === lookupId) return;
    const nextIndex = pickNextGameLineIndex(previousGameLineIndex.current);
    previousGameLineIndex.current = nextIndex;
    lineGeneration.current = lookupId;
    setGameLineIndex(nextIndex);
  }, []);

  useEffect(() => {
    const lookupId = lookupGeneration.current + 1;
    lookupGeneration.current = lookupId;
    activeRequest.current?.abort();
    setGame(null);
    setLookupState("idle");
    form.setValue("gameName", "", {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    });

    if (!gameLink?.trim()) return;

    const parsedLink = parseRobloxLink(gameLink);
    if (parsedLink.kind === "invalid") {
      setLookupState("invalid");
      return;
    }
    if (parsedLink.kind === "unsupported") {
      const timeout = window.setTimeout(() => {
        pickGameLineForLookup(lookupId);
        setLookupState("fallback");
      }, 450);
      return () => window.clearTimeout(timeout);
    }

    const controller = new AbortController();
    activeRequest.current = controller;
    setLookupState("loading");
    const timeout = window.setTimeout(async () => {
      try {
        const endpoint =
          parsedLink.kind === "place"
            ? `/api/roblox-games/lookup/${parsedLink.placeId}`
            : parsedLink.kind === "share"
              ? `/api/roblox-games/lookup-share/${parsedLink.code}`
              : `/api/roblox-games/lookup-short/${parsedLink.code}`;
        const response = await fetch(endpoint, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Game lookup failed");
        const result = (await response.json()) as RobloxGameLookup;
        if (!controller.signal.aborted && result.name?.trim()) {
          pickGameLineForLookup(lookupId);
          setGame(result);
          setLookupState("resolved");
        } else if (!controller.signal.aborted) {
          pickGameLineForLookup(lookupId);
          setGame(null);
          setLookupState("fallback");
        }
      } catch {
        if (!controller.signal.aborted) {
          pickGameLineForLookup(lookupId);
          setGame(null);
          setLookupState("fallback");
        }
      }
    }, 450);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [gameLink, form.setValue, pickGameLineForLookup]);

  useEffect(() => {
    let active = true;
    isExpressOpen().then((open) => {
      if (active) setExpressOpen(open);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!expressOpen) setDelivery("normal");
  }, [expressOpen]);

  const activePackage = packages.find((option) => option.id === selected)!;
  const activeBasePrice = getPackagePrice(activePackage, videoLength);
  const canExpress = expressOpen;
  const expressPrice = activePackage.expressPrice;
  const total = useMemo(
    () => activeBasePrice * (selected === "livestream" ? hours : 1) + (canExpress && delivery === "express" ? expressPrice : 0),
    [activeBasePrice, canExpress, delivery, expressPrice, hours, selected],
  );

  function choosePackage(id: PackageId) {
    setSelected(id);
  }

  async function handleSubmit(values: PromoRequest) {
    if (submittingRef.current) return;

    const gameName = game?.name ?? values.gameName.trim();
    if (!gameName) {
      const parsedLink = parseRobloxLink(values.gameLink);
      if (parsedLink.kind !== "invalid") {
        pickGameLineForLookup(lookupGeneration.current);
      }
      setLookupState(parsedLink.kind === "invalid" ? "invalid" : "fallback");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setCheckoutError(null);

    try {
      await startPromoCheckout({
        video: selected,
        videoLength,
        speed: canExpress ? delivery : "normal",
        hours: selected === "livestream" ? hours : 1,
        gameLink: values.gameLink.trim(),
        gameName,
        gameIcon: game?.icon ?? game?.previewImage ?? null,
        name: values.name.trim(),
        discord: values.discord.trim(),
        notes: values.instructions.trim() || undefined,
      });
    } catch (error) {
      setCheckoutError(
        error instanceof Error && error.message
          ? error.message
          : "Checkout isn't working right now.",
      );
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="relative isolate min-h-[100dvh] w-full overflow-x-hidden bg-background text-foreground">
      <AnimatePresence initial={false} mode="sync">
        <motion.div
          key={`${gameGlow.primary}-${gameGlow.secondary}`}
          aria-hidden="true"
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 1.2, ease: "easeInOut" }}
          className="pointer-events-none absolute inset-0 z-0"
          style={{
            backgroundImage: `linear-gradient(135deg, ${gameGlow.primary} 0%, ${gameGlow.secondary} 52%, ${gameGlow.primary} 100%)`,
          }}
        />
      </AnimatePresence>
      <div className="relative z-10">
        <SiteNav gameTinted />
        <main className="relative mx-auto w-full max-w-[690px] px-4 pb-20 pt-28 sm:px-7 sm:pt-32">
          <div className="relative z-10">
          <header className="mb-9 text-center sm:mb-11">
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
                <div className={`flex min-h-14 items-center gap-3 rounded-xl border bg-background/80 px-4 transition-colors focus-within:border-primary/70 ${lookupState === "invalid" ? "border-rose-400/50" : "border-white/[.12]"}`}>
                  <Gamepad2 className="h-5 w-5 shrink-0 text-primary" />
                  <input
                    id="promo-game-link"
                    data-testid="input-game-link"
                    type="text"
                    autoComplete="url"
                    required
                    aria-describedby={lookupState === "invalid" ? "promo-lookup-error" : undefined}
                    {...form.register("gameLink", { required: true })}
                    placeholder="Paste your Roblox game link"
                    className="min-w-0 flex-1 bg-transparent py-3 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
                  />
                  {lookupLoading && <LoaderCircle aria-label="Looking up game" className="h-5 w-5 shrink-0 animate-spin text-primary motion-reduce:animate-none" data-testid="status-game-loading" />}
                </div>
                {lookupState === "invalid" && (
                  <p id="promo-lookup-error" role="status" data-testid="status-game-lookup-error" className="mt-2 text-sm font-medium text-rose-300">
                    That doesn’t look like a Roblox link. Please paste a roblox.com or ro.blox.com link.
                  </p>
                )}
                {game && (
                  <div key={game.placeId ?? game.name} data-testid="status-game-resolved" className="mt-4 flex items-center gap-3 rounded-xl border border-primary/35 bg-[linear-gradient(105deg,rgba(0,220,255,.1),rgba(151,67,255,.12))] p-3 shadow-[0_0_28px_rgba(0,220,255,.11),0_0_35px_rgba(151,67,255,.09)] animate-in fade-in slide-in-from-bottom-2 duration-500 motion-reduce:animate-none">
                    {game.icon || game.previewImage ? (
                      <img src={game.icon ?? game.previewImage ?? undefined} alt={`${game.name} Roblox game artwork`} className="h-14 w-14 shrink-0 rounded-lg border border-white/15 object-cover shadow-[0_0_18px_rgba(0,220,255,.22)]" data-testid="img-resolved-game-icon" />
                    ) : (
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-background/70 text-primary"><Gamepad2 className="h-6 w-6" /></span>
                    )}
                    <GameLoadLine name={game.name} lineIndex={gameLineIndex} testId="text-resolved-game-name" />
                  </div>
                )}
                {lookupState === "fallback" && (
                  <div data-testid="status-game-fallback" className="mt-4 rounded-xl border border-emerald-400/30 bg-emerald-400/[.06] p-4 shadow-[0_0_24px_rgba(52,211,153,.07)] animate-in fade-in slide-in-from-bottom-2 duration-500 motion-reduce:animate-none">
                    <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-emerald-300">
                      <CheckCircle2 aria-hidden="true" className="h-5 w-5" />
                      Got your link!
                    </p>
                    <label htmlFor="promo-game-name" className="mb-2 block font-display text-sm font-bold tracking-[.08em] text-foreground">
                      What's your game called?
                    </label>
                    <input
                      id="promo-game-name"
                      data-testid="input-game-name"
                      type="text"
                      required
                      {...form.register("gameName", { required: true })}
                      placeholder="Type your game's name"
                      className="min-h-12 w-full rounded-lg border border-white/[.12] bg-background/80 px-3.5 text-sm placeholder:text-muted-foreground/55 focus:border-primary/70 focus:outline-none focus:ring-1 focus:ring-primary/25"
                    />
                    {manualGameName?.trim() && (
                      <div className="mt-4 flex items-center gap-3 rounded-lg border border-primary/20 bg-primary/[.045] px-3 py-3">
                        <Gamepad2 aria-hidden="true" className="h-6 w-6 shrink-0 text-primary" />
                        <GameLoadLine
                          name={manualGameName.trim()}
                          lineIndex={gameLineIndex}
                          testId="text-fallback-game-name"
                        />
                      </div>
                    )}
                  </div>
                )}
                {lookupState === "invalid" && (
                  <div className="mt-4 rounded-xl border border-white/[.09] bg-background/50 p-4">
                    <label htmlFor="promo-game-name" className="mb-2 block font-display text-sm font-bold tracking-[.08em] text-foreground">
                      What's your game called?
                    </label>
                    <input
                      id="promo-game-name"
                      data-testid="input-game-name"
                      type="text"
                      required
                      {...form.register("gameName", { required: true })}
                      placeholder="Type your game's name"
                      className="min-h-12 w-full rounded-lg border border-white/[.12] bg-background/80 px-3.5 text-sm placeholder:text-muted-foreground/55 focus:border-primary/70 focus:outline-none focus:ring-1 focus:ring-primary/25"
                    />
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
                    const isBundle = option.id === "bundle";
                    const displayedPrice = getPackagePrice(option, videoLength);
                    const bundleReferencePrice =
                      videoLength === "5-10"
                        ? option.extendedReferencePrice
                        : option.referencePrice;
                    const rowAppearance = isBundle
                      ? isSelected
                        ? "border-[#efce75]/75 bg-[#d5ad53]/[.09] shadow-[0_0_28px_rgba(218,180,82,.2),inset_0_0_20px_rgba(218,180,82,.06)]"
                        : "border-[#d5ad53]/45 bg-[#d5ad53]/[.025] shadow-[0_0_18px_rgba(218,180,82,.11)] hover:border-[#efce75]/70"
                      : isSelected
                        ? "border-primary/75 bg-primary/[.075] shadow-[0_0_24px_rgba(0,220,255,.13),inset_0_0_20px_rgba(0,220,255,.035)]"
                        : "border-white/[.09] bg-[#10131b]/75 hover:border-white/25";
                    const iconAppearance = isBundle
                      ? "border-[#d5ad53]/35 bg-[#d5ad53]/10 text-[#f0d17c]"
                      : isSelected
                        ? "border-primary/30 bg-primary/10 text-primary"
                        : "border-white/10 bg-white/[.035] text-muted-foreground";
                    return (
                      <div key={option.id} className="space-y-2.5">
                        <button
                          type="button"
                          data-testid={`button-package-${option.id}`}
                          aria-pressed={isSelected}
                          onClick={() => choosePackage(option.id)}
                          className={`relative isolate flex min-h-[78px] w-full items-center gap-3 overflow-hidden rounded-xl border px-3.5 py-3 text-left transition-[border-color,background-color,box-shadow,transform] duration-200 focus-visible:outline-none focus-visible:ring-2 ${isBundle ? "focus-visible:ring-[#eac76a]" : "focus-visible:ring-primary"} sm:gap-4 sm:px-5 ${rowAppearance} motion-reduce:transition-none`}
                        >
                          {isBundle && !prefersReducedMotion && (
                            <motion.span
                              aria-hidden="true"
                              initial={{ x: "-130%", opacity: 0 }}
                              animate={{ x: ["-130%", "430%"], opacity: [0, 0.8, 0] }}
                              transition={{
                                duration: 1.15,
                                delay: 0.4,
                                repeat: Infinity,
                                repeatDelay: 2.7,
                                ease: "easeInOut",
                              }}
                              className="pointer-events-none absolute inset-y-0 left-0 z-0 w-1/3 bg-gradient-to-r from-transparent via-[#fff0b8]/25 to-transparent"
                            />
                          )}
                          <span className={`relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border ${iconAppearance}`}>
                            <Icon className="h-5 w-5" />
                          </span>
                          <span className="relative z-10 min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="font-display text-lg font-bold leading-5 tracking-wide sm:text-xl">{option.name}</span>
                            </span>
                            <span className="mt-1 block text-xs leading-4 text-muted-foreground sm:text-[13px]">{option.detail}</span>
                          </span>
                          {isBundle ? (
                            <span className="relative z-10 shrink-0 text-right">
                              <span className="flex items-baseline justify-end gap-1.5 whitespace-nowrap">
                                <span className="font-display text-2xl font-bold tabular-nums text-[#f0d17c]">${displayedPrice}</span>
                                {bundleReferencePrice !== undefined && (
                                  <span className="font-display text-xs font-medium tabular-nums text-muted-foreground/70 line-through">${bundleReferencePrice}</span>
                                )}
                              </span>
                              <span className="mt-1 flex items-center justify-end gap-1 whitespace-nowrap font-display text-[11px] font-semibold leading-4 text-[#e7c36b]">
                                🔥 Save $10
                                {isSelected && (
                                  <span aria-label="Selected" className="flex h-4 w-4 items-center justify-center rounded-full bg-[#eac76a] text-[#181205]">
                                    <Check className="h-3 w-3" />
                                  </span>
                                )}
                              </span>
                            </span>
                          ) : (
                            <span className="relative z-10 shrink-0 text-right">
                              <span className={`font-display text-2xl font-bold tabular-nums ${isSelected ? "text-primary" : "text-foreground"}`}>
                                ${displayedPrice}{option.id === "livestream" && <span className="ml-0.5 text-xs text-muted-foreground">/hour</span>}
                              </span>
                            </span>
                          )}
                          {isSelected && !isBundle && <span className="absolute right-2 top-2 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-background" aria-label="Selected"><Check className="h-3.5 w-3.5" /></span>}
                        </button>

                        {isSelected && option.id === "livestream" && (
                          <div data-testid="control-livestream-hours" className="flex min-h-14 items-center justify-between rounded-xl border border-white/[.1] bg-[#10131b]/75 px-4 py-2.5">
                            <span className="font-display text-sm font-bold tracking-wide">Stream hours <span className="ml-1 font-sans text-xs font-normal text-muted-foreground">· $35/hour · max {MAX_STREAM_HOURS}</span></span>
                            <span className="flex items-center gap-3">
                              <button type="button" aria-label="Decrease livestream hours" data-testid="button-hours-decrease" onClick={() => setHours((value) => Math.max(1, value - 1))} disabled={hours <= 1} className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-muted-foreground transition hover:border-primary/50 hover:text-primary disabled:opacity-35"><span aria-hidden="true" className="text-lg leading-none">−</span></button>
                              <output data-testid="text-livestream-hours" className="min-w-5 text-center font-mono text-sm tabular-nums">{hours}</output>
                              <button type="button" aria-label="Increase livestream hours" data-testid="button-hours-increase" onClick={() => setHours((value) => Math.min(MAX_STREAM_HOURS, value + 1))} disabled={hours >= MAX_STREAM_HOURS} className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-muted-foreground transition hover:border-primary/50 hover:text-primary disabled:opacity-35"><span aria-hidden="true" className="text-lg leading-none">+</span></button>
                            </span>
                          </div>
                        )}

                        {isSelected && (option.id === "full" || option.id === "bundle") && (
                          <section data-testid="control-video-length" className="rounded-xl border border-white/[.1] bg-[#10131b]/75 p-3.5">
                            <h3 className="mb-2.5 font-display text-xs font-bold tracking-[.1em] text-muted-foreground">
                              FULL VIDEO LENGTH
                            </h3>
                            <div className="grid grid-cols-2 gap-2">
                              {(["3-5", "5-10"] as const).map((length) => {
                                const isLengthSelected = videoLength === length;
                                const lengthPrice = getPackagePrice(option, length);
                                return (
                                  <button
                                    key={length}
                                    type="button"
                                    data-testid={`button-video-length-${length}`}
                                    aria-pressed={isLengthSelected}
                                    onClick={() => setVideoLength(length)}
                                    className={`flex min-h-12 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                                      isLengthSelected
                                        ? isBundle
                                          ? "border-[#eac76a]/65 bg-[#d5ad53]/10 text-[#f0d17c]"
                                          : "border-primary/65 bg-primary/[.08] text-primary"
                                        : "border-white/[.09] bg-background/50 text-foreground hover:border-white/25"
                                    }`}
                                  >
                                    <span className="font-display text-sm font-bold">{videoLengthLabel(length)}</span>
                                    <span className="font-mono text-xs">${lengthPrice}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </section>
                        )}
                      </div>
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
                      className={`flex min-h-[62px] items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left transition-colors ${delivery === "normal" ? "border-primary/60 bg-primary/[.06]" : "border-white/[.09] bg-[#10131b]/70 hover:border-white/25"}`}
                    >
                      <span className="flex items-center gap-3"><Clock3 className={`h-4 w-4 shrink-0 ${delivery === "normal" ? "text-primary" : "text-muted-foreground"}`} /><span className="font-display text-base font-bold">{activePackage.normalLabel}</span></span>
                      <span className="shrink-0 font-mono text-xs text-primary">Free</span>
                    </button>
                    <button
                      type="button"
                      data-testid="button-delivery-express"
                      aria-pressed={delivery === "express"}
                      onClick={() => setDelivery("express")}
                      className={`flex min-h-[62px] items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left transition-colors ${delivery === "express" ? "border-secondary/70 bg-secondary/[.08]" : "border-white/[.09] bg-[#10131b]/70 hover:border-white/25"}`}
                    >
                      <span className="flex items-center gap-3"><Zap className={`h-4 w-4 shrink-0 ${delivery === "express" ? "text-secondary" : "text-muted-foreground"}`} /><span className="font-display text-base font-bold">{activePackage.expressLabel}</span></span>
                      <span className="shrink-0 font-mono text-xs text-secondary">+${expressPrice}</span>
                    </button>
                  </div>
                </section>
              )}

              <section className="space-y-4 rounded-2xl border border-white/[.09] bg-[#10131b]/85 p-4 sm:p-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="flex flex-col gap-2">
                    <span className="font-display text-sm font-bold tracking-wide">Your name <span className="text-primary">*</span></span>
                    <input data-testid="input-requester-name" type="text" autoComplete="name" required {...form.register("name", { required: true })} placeholder="Name or creator name" className="min-h-12 rounded-lg border border-white/[.12] bg-background/80 px-3.5 text-sm placeholder:text-muted-foreground/55 focus:border-primary/70 focus:outline-none focus:ring-1 focus:ring-primary/25" />
                  </label>
                  <label className="flex flex-col gap-2">
                    <span className="font-display text-sm font-bold tracking-wide">Discord username <span className="text-primary">*</span></span>
                    <input data-testid="input-contact" type="text" autoComplete="username" required minLength={2} {...form.register("discord", { required: true, minLength: 2 })} placeholder="Your Discord username" className="min-h-12 rounded-lg border border-white/[.12] bg-background/80 px-3.5 text-sm placeholder:text-muted-foreground/55 focus:border-primary/70 focus:outline-none focus:ring-1 focus:ring-primary/25" />
                  </label>
                </div>
                <label className="flex flex-col gap-2">
                  <span className="font-display text-sm font-bold tracking-wide">What should I show? <span className="font-sans text-xs font-normal text-muted-foreground">Optional</span></span>
                  <textarea data-testid="input-video-instructions" rows={3} {...form.register("instructions")} placeholder="Anything specific you’d like featured?" className="resize-y rounded-lg border border-white/[.12] bg-background/80 px-3.5 py-3 text-sm leading-5 placeholder:text-muted-foreground/55 focus:border-primary/70 focus:outline-none focus:ring-1 focus:ring-primary/25" />
                </label>
              </section>

              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-white/[.1] px-1 pb-3 text-sm">
                  <span className="text-muted-foreground">
                    {selected === "livestream"
                      ? `Livestream · ${hours} hour${hours === 1 ? "" : "s"}`
                      : selected === "full" || selected === "bundle"
                        ? `${activePackage.name} · ${videoLengthLabel(videoLength)}`
                        : activePackage.name}
                    {canExpress && delivery === "express" ? " · Express" : ""}
                  </span>
                  <span className="font-mono tabular-nums text-foreground">${total}</span>
                </div>
                {selected === "livestream" && <div className="flex items-center justify-between px-1 text-xs text-muted-foreground"><span>Free Short included</span><span className="font-mono text-primary">FREE</span></div>}
                <button
                  data-testid="button-submit-promo"
                  type="submit"
                  disabled={submitting}
                  aria-busy={submitting}
                  className="group flex min-h-[58px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 font-display text-lg font-bold tracking-[.07em] text-background shadow-[0_0_26px_rgba(0,220,255,.24)] transition-[transform,box-shadow,background-color] duration-200 hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-[0_0_36px_rgba(0,220,255,.38),0_0_48px_rgba(150,70,255,.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none motion-reduce:hover:transform-none"
                >
                  {submitting ? (
                    <>
                      Opening checkout...
                      <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                    </>
                  ) : (
                    <>
                      Pay now - ${total} <Check className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
                    </>
                  )}
                </button>
                {checkoutError && (
                  <p role="alert" data-testid="status-checkout-error" className="rounded-lg border border-rose-400/25 bg-rose-400/[.06] px-3 py-2.5 text-center text-sm text-rose-200">
                    {checkoutError}
                  </p>
                )}
                <p className="text-center text-xs text-muted-foreground">
                  Time starts when you pay. Paid videos are marked as sponsored.
                </p>
                <p className="text-center text-xs text-muted-foreground">
                  Got a question first? Message me on{" "}
                  <a
                    href="https://discord.gg/pP32EHWq77"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline underline-offset-2 hover:text-primary/80"
                  >
                    Discord
                  </a>{" "}
                  or email{" "}
                  <a
                    href="mailto:leonbloxofficial@gmail.com"
                    className="text-primary underline underline-offset-2 hover:text-primary/80"
                  >
                    leonbloxofficial@gmail.com
                  </a>
                  .
                </p>
              </div>
            </form>
          </Form>
          </div>
        </main>
        <SiteFooter gameTinted />
      </div>
    </div>
  );
}
