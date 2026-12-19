import { useEffect, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import {
  ArrowUpRight,
  Gamepad2,
  RefreshCw,
} from "lucide-react";
import SiteFooter from "@/components/site-footer";
import SiteNav from "@/components/site-nav";
import { Button } from "@/components/ui/button";

type RobloxGame = {
  id: number;
  rootPlaceId: number;
  name: string;
  description: string;
  created: string;
  updated: string | null;
  visits: number;
  playing: number;
  maxPlayers: number | null;
  favorites: number;
  genre: string | null;
  subgenre: string | null;
  icon: string | null;
  creatorType: "User" | "Group";
};

type RobloxPortfolio = {
  games: RobloxGame[];
  creatorId: number;
  groupId: number;
  groupName: string;
  groupMemberCount: number | null;
  updatedAt: string;
};

function displayGameName(name: string): string {
  return name
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
    .replace(/\[\s*\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function AnimatedGameVisits() {
  const count = useMotionValue(0);
  const prefersReducedMotion = useReducedMotion();
  const displayCount = useTransform(count, (latest) =>
    new Intl.NumberFormat("en-US").format(Math.floor(latest)),
  );

  useEffect(() => {
    const controls = animate(count, 1_000_000, {
      duration: prefersReducedMotion ? 0 : 1.8,
      ease: "easeOut",
    });
    return () => controls.stop();
  }, [count, prefersReducedMotion]);

  return (
    <motion.span
      aria-label="At least 1,000,000 visits across all Roblox games"
      data-testid="counter-total-game-visits"
    >
      {displayCount}
    </motion.span>
  );
}

function GameCard({ game, index }: { game: RobloxGame; index: number }) {
  const [imageFailed, setImageFailed] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.article
      data-testid={`card-roblox-game-${game.id}`}
      initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
      whileInView={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.42, delay: prefersReducedMotion ? 0 : Math.min((index % 5) * 0.045, 0.18), ease: [0.2, 0.7, 0.2, 1] }}
      whileHover={prefersReducedMotion ? undefined : { y: -5 }}
      className="group overflow-hidden rounded-[1.15rem] border border-transparent bg-transparent text-center focus-within:border-primary/40"
    >
      <a
        href={`https://www.roblox.com/games/${game.rootPlaceId}`}
        target="_blank"
        rel="noopener noreferrer"
        className="block"
        aria-label={`Open ${game.name} on Roblox`}
        data-testid={`link-roblox-game-${game.id}`}
      >
        <div className="relative aspect-square overflow-hidden rounded-[1.15rem] bg-[#202731]">
          {game.icon && !imageFailed ? (
            <img
              src={game.icon}
              alt={`${game.name} Roblox game icon`}
              loading="lazy"
              onError={() => setImageFailed(true)}
              className={`h-full w-full object-cover transition-transform duration-700 ease-out ${prefersReducedMotion ? "" : "group-hover:scale-[1.055]"}`}
              data-testid={`img-roblox-game-${game.id}`}
            />
          ) : (
            <div
              className="flex h-full items-center justify-center bg-[radial-gradient(circle_at_50%_40%,#3a4850,#202731_68%)]"
              data-testid={`img-fallback-roblox-game-${game.id}`}
            >
              <Gamepad2 className="h-11 w-11 text-primary/75" />
            </div>
          )}
          <div className={`absolute inset-0 bg-gradient-to-t from-[#080b10]/55 via-transparent to-transparent opacity-60 transition-opacity duration-500 ${prefersReducedMotion ? "" : "group-hover:opacity-100"}`} />
          <span className={`absolute bottom-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground transition-[transform,opacity] duration-300 ${prefersReducedMotion ? "opacity-100" : "translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100"} group-focus-within:translate-y-0 group-focus-within:opacity-100`}>
            <ArrowUpRight className="h-4 w-4" />
          </span>
        </div>
        <div className="px-1 pb-2 pt-4">
          <h3 className="line-clamp-2 min-h-[2.8rem] text-[15px] font-bold leading-[1.35] tracking-normal text-[#f1f1ec] normal-case group-hover:text-primary">
            {displayGameName(game.name)}
          </h3>
          <span className="mt-2 inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#151a21] px-4 py-2 text-[11px] font-bold tracking-wide text-[#dce0da] transition-colors group-hover:border-primary/35 group-hover:bg-primary group-hover:text-primary-foreground">
            PLAY EXPERIENCE <ArrowUpRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </a>
    </motion.article>
  );
}

function RobloxGamesPage() {
  const [portfolio, setPortfolio] = useState<RobloxPortfolio | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setIsLoading(true);
      setError("");
      try {
        const response = await fetch("/api/roblox-games", { cache: "no-store" });
        if (!response.ok) throw new Error("Roblox game data is temporarily unavailable.");
        const data = (await response.json()) as RobloxPortfolio;
        if (active) setPortfolio(data);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load Roblox games.");
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void load();
    const interval = window.setInterval(() => void load(), 10 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [retryKey]);

  const visibleGames = portfolio?.games ?? [];

  return (
    <main className="min-h-[100dvh] overflow-hidden bg-[#090b0f] text-white selection:bg-primary selection:text-primary-foreground">
      <SiteNav />

      <section className="relative px-5 pb-16 pt-32 sm:px-8 sm:pt-36 lg:px-12 lg:pb-24">
        <div className="pointer-events-none absolute inset-x-0 top-24 h-[360px] bg-[radial-gradient(ellipse_at_45%_0%,rgba(0,255,255,0.075),transparent_68%)]" />
        <div className="relative mx-auto max-w-[1320px]">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.5 }}
            className="flex flex-col items-center border-b border-white/[0.09] py-7 text-center sm:py-9"
            data-testid="stats-portfolio-summary"
          >
            <p className="text-5xl font-black leading-none tracking-[-0.055em] text-primary tabular-nums sm:text-7xl md:text-[5.5rem]">
              <AnimatedGameVisits />
              <span aria-hidden="true">+</span>
            </p>
            <span className="mt-3 text-xs font-bold uppercase tracking-[0.22em] text-[#a7abb0] sm:mt-4 sm:text-sm">Total Game Visits</span>
          </motion.div>

          <section className="pt-4" aria-label="Roblox game collection">
              <div className="mb-10 flex flex-col items-center gap-2 text-center">
                <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.19em] text-primary/75">
                  <span className="h-px w-5 bg-primary/60" />
                  OUR GAMES
                  <span className="h-px w-5 bg-primary/60" />
                </div>
                <p className="mt-1 text-sm text-[#9b9fa4]">Our Growing Portfolio of Games</p>
              </div>

              {isLoading && (
                <div className="mx-auto grid max-w-[1120px] grid-cols-1 gap-x-6 gap-y-9 min-[440px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                  {Array.from({ length: 5 }, (_, index) => (
                    <div key={index} className="animate-pulse overflow-hidden rounded-[1.15rem] border border-white/[0.075] bg-[#11141b]">
                      <div className="aspect-[1.08/1] bg-white/[0.055]" />
                      <div className="space-y-3.5 p-4">
                        <div className="h-4 w-2/3 rounded bg-white/10" />
                        <div className="h-12 rounded-lg bg-white/[0.045]" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!isLoading && error && (
                <div className="rounded-2xl border border-rose-300/20 bg-rose-300/[0.06] p-8 text-center" data-testid="status-games-error">
                  <p className="text-lg font-bold">Couldn’t load the Roblox catalog</p>
                  <p className="mt-2 text-sm text-slate-300">{error}</p>
                  <Button
                    type="button"
                    onClick={() => setRetryKey((key) => key + 1)}
                    className="mt-5 bg-primary font-bold text-primary-foreground hover:bg-primary/80"
                    data-testid="button-retry-games"
                  >
                    <RefreshCw className="mr-2 h-4 w-4" /> Try again
                  </Button>
                </div>
              )}

              {!isLoading && !error && visibleGames.length > 0 && (
                <div className="mx-auto grid max-w-[1120px] grid-cols-1 gap-x-6 gap-y-9 min-[440px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                  {visibleGames.map((game, index) => (
                    <GameCard key={game.id} game={game} index={index} />
                  ))}
                </div>
              )}

              {!isLoading && !error && visibleGames.length === 0 && (
                <div className="rounded-2xl border border-white/10 bg-white/[0.025] py-16 text-center" data-testid="status-no-games">
                  <Gamepad2 className="mx-auto h-8 w-8 text-primary/50" />
                  <p className="mt-3 font-semibold text-white">The selected games aren’t available right now.</p>
                  <p className="mt-1 text-sm text-slate-400">Roblox may be temporarily unavailable. Try again shortly.</p>
                </div>
              )}

            </section>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}

export default RobloxGamesPage;
