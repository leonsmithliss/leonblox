import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Form } from "@/components/ui/form";
import SiteNav from "@/components/site-nav";
import SiteFooter from "@/components/site-footer";
import { ArrowRight, Check, Clock3, Gamepad2, Minus, Plus, Sparkles, Zap } from "lucide-react";

type PackageId = "short" | "full" | "livestream" | "bundle";
type PromoRequest = {
  name: string;
  contact: string;
  gameLink: string;
  instructions: string;
};

type PackageOption = {
  id: PackageId;
  name: string;
  price: number;
  detail: string;
  tag?: string;
};

const packages: PackageOption[] = [
  { id: "short", name: "Short", price: 15, detail: "30–60 sec · fast, punchy gameplay" },
  { id: "full", name: "Full Video", price: 25, detail: "3–10 min · a proper deep dive" },
  { id: "livestream", name: "Livestream", price: 35, detail: "Per hour · includes a free Short" },
  { id: "bundle", name: "Bundle", price: 45, detail: "1 full video + 2 Shorts", tag: "BEST DEAL" },
];

const expressEnabled = import.meta.env.VITE_PROMO_EXPRESS_ENABLED !== "false";

export default function Promo() {
  const [gameName, setGameName] = useState("");
  const [selected, setSelected] = useState<PackageId>("bundle");
  const [hours, setHours] = useState(1);
  const [express, setExpress] = useState(false);
  const [handoff, setHandoff] = useState(false);
  const form = useForm<PromoRequest>({
    defaultValues: { name: "", contact: "", gameLink: "", instructions: "" },
  });

  const activePackage = packages.find((option) => option.id === selected)!;
  const canExpress = expressEnabled && (selected === "short" || selected === "full");
  const expressPrice = selected === "short" ? 10 : 15;
  const total = useMemo(
    () => activePackage.price * (selected === "livestream" ? hours : 1) + (canExpress && express ? expressPrice : 0),
    [activePackage.price, canExpress, express, expressPrice, hours, selected],
  );

  function choosePackage(id: PackageId) {
    setSelected(id);
    if (id !== "short" && id !== "full") setExpress(false);
  }

  function handleSubmit(values: PromoRequest) {
    if (!gameName.trim()) {
      document.getElementById("game-name")?.focus();
      return;
    }
    const packageLabel = selected === "livestream" ? `Livestream — ${hours} hour${hours === 1 ? "" : "s"}` : activePackage.name;
    const orderDetails = [
      `Name: ${values.name.trim()}`,
      `Discord or email: ${values.contact.trim()}`,
      `Roblox game: ${gameName.trim()}`,
      `Game link: ${values.gameLink.trim()}`,
      `Package: ${packageLabel}`,
      ...(canExpress && express ? [`Express delivery: ${selected === "short" ? "3 hours (+$10)" : "Same day (+$15)"}`] : []),
      `Total: $${total}`,
      "",
      `Video instructions: ${values.instructions.trim()}`,
      "",
      "I understand there is no on-site payment. Leon will message me first to confirm the order.",
    ].join("\n");
    const subject = encodeURIComponent(`PROMO request — ${gameName.trim() || "Roblox game"}`);
    const body = encodeURIComponent(orderDetails);
    setHandoff(true);
    window.location.href = `mailto:leonbloxofficial@gmail.com?subject=${subject}&body=${body}`;
  }

  return (
    <div className="min-h-[100dvh] w-full overflow-x-hidden bg-background text-foreground">
      <SiteNav />
      <main className="relative mx-auto max-w-7xl px-5 pb-20 pt-32 sm:px-8 md:pt-40">
        <div className="pointer-events-none absolute left-[-180px] top-24 h-96 w-96 rounded-full bg-primary/5 blur-3xl" />
        <div className="pointer-events-none absolute right-[-140px] top-[28rem] h-80 w-80 rounded-full bg-secondary/10 blur-3xl" />

        <section className="relative mb-12 grid items-center gap-10 lg:grid-cols-[1.03fr_.97fr] lg:gap-14">
          <div className="relative z-10">
            <div className="mb-5 inline-flex items-center gap-2 border border-primary/30 bg-primary/5 px-3 py-1.5 font-mono text-[10px] font-bold tracking-[.22em] text-primary">
              <Sparkles className="h-3.5 w-3.5" /> LEONBLOX PROMO SHOP
            </div>
            <h1 className="max-w-2xl font-display text-5xl font-bold leading-[.96] tracking-tight sm:text-6xl md:text-7xl">
              Get your game in front of <span className="text-primary">120K+</span> Roblox fans
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg">
              Pick your drop, tell me what makes your game worth playing, and I’ll bring it to the community.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <div className="inline-flex items-center gap-2 border border-border bg-card/70 px-4 py-3 text-sm">
                <Clock3 className="h-4 w-4 text-primary" />
                <span className="font-display font-bold tracking-wide">24-hour turnaround</span>
              </div>
              <div className="inline-flex items-center gap-2 border border-border bg-card/70 px-4 py-3 text-sm text-muted-foreground">
                <Gamepad2 className="h-4 w-4 text-secondary" /> Made for Roblox games
              </div>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-xl">
            <div className="absolute -inset-2 rotate-[-2deg] border border-secondary/30 bg-secondary/5" />
            <div className="relative aspect-[1.55/1] overflow-hidden border border-primary/50 bg-[#091824] shadow-[0_18px_70px_rgba(0,220,255,.12)]">
              <img src="/images/leonbloxbeach.png" alt="LeonBlox character on a beach" className="absolute inset-0 h-full w-full object-cover object-[63%_center]" />
              <div className="absolute inset-0 bg-gradient-to-r from-[#071018]/95 via-[#071018]/50 to-transparent" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#071018]/60 via-transparent to-[#071018]/20" />
              <div className="absolute left-5 top-5 flex items-center gap-2 font-mono text-[9px] font-bold tracking-[.24em] text-primary sm:left-7 sm:top-7 sm:text-[10px]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-primary" /> GAMEPLAY PREVIEW
              </div>
              <div className="absolute bottom-6 left-5 right-5 sm:bottom-8 sm:left-7">
                <div className="mb-2 font-mono text-[9px] font-bold tracking-[.22em] text-secondary sm:text-[10px]">LEONBLOX TRIES</div>
                <div data-testid="text-thumbnail-title" className="max-w-[78%] font-display text-3xl font-bold uppercase leading-[.95] text-white drop-shadow-[0_2px_8px_rgba(0,0,0,.8)] sm:text-5xl">
                  I PLAYED<br />{gameName.trim() || "YOUR GAME"}!
                </div>
              </div>
              <div className="absolute bottom-4 right-4 border border-white/25 bg-black/40 px-2 py-1 font-mono text-[9px] tracking-widest text-white/80">LB • 01</div>
            </div>
            <div className="absolute -bottom-5 right-4 flex items-center gap-2 border border-border bg-card px-3 py-2 font-mono text-[10px] tracking-wider text-muted-foreground shadow-xl">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" /> THUMBNAIL CONCEPT
            </div>
          </div>
        </section>

        <section className="relative grid items-start gap-8 lg:grid-cols-[1.2fr_.8fr]">
          <div>
            <div className="mb-5 flex items-end justify-between gap-4 border-b border-border pb-4">
              <div>
                <p className="mb-1 font-mono text-[10px] tracking-[.2em] text-primary">01 / CHOOSE YOUR DROP</p>
                <h2 className="font-display text-3xl font-bold sm:text-4xl">Pick a package</h2>
              </div>
              <span className="hidden font-mono text-xs text-muted-foreground sm:block">SELECT ONE</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {packages.map((option, index) => {
                const isSelected = selected === option.id;
                return (
                  <button
                    type="button"
                    key={option.id}
                    data-testid={`button-package-${option.id}`}
                    aria-pressed={isSelected}
                    onClick={() => choosePackage(option.id)}
                    className={`group relative min-h-[142px] overflow-hidden border p-5 text-left transition-all duration-200 hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${option.id === "bundle" ? "shadow-[0_0_26px_rgba(165,71,255,.15)] hover:shadow-[0_0_34px_rgba(165,71,255,.28)]" : ""} ${isSelected ? "border-primary bg-primary/[.09] shadow-[inset_0_0_25px_rgba(0,220,255,.05)]" : "border-border bg-card/55 hover:border-primary/60"}`}
                  >
                    {option.tag && <span className="absolute right-0 top-0 bg-secondary px-3 py-1 font-mono text-[9px] font-bold tracking-[.18em] text-white">{option.tag}</span>}
                    <span className="mb-4 flex items-center justify-between">
                      <span className="font-mono text-[10px] tracking-widest text-muted-foreground">DROP 0{index + 1}</span>
                      <span className={`flex h-5 w-5 items-center justify-center rounded-full border transition-colors ${isSelected ? "border-primary bg-primary text-background" : "border-muted-foreground/40 text-transparent"}`}><Check className="h-3 w-3" /></span>
                    </span>
                    <span className="flex items-end justify-between gap-3">
                      <span>
                        <span className="block font-display text-2xl font-bold tracking-wide">{option.name}</span>
                        <span className="mt-1 block text-xs text-muted-foreground">{option.detail}</span>
                      </span>
                      <span className="shrink-0 font-display text-3xl font-bold text-primary">${option.price}{option.id === "livestream" && <small className="text-xs text-muted-foreground">/hr</small>}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-4 text-center text-xs text-muted-foreground">
              Got a different idea?{" "}
              <a data-testid="link-discord-promo" href="https://discord.gg/pP32EHWq77" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline decoration-primary/40 underline-offset-4 transition-colors hover:text-white">Message me on Discord</a>
            </p>

            <div className="mt-9 border-t border-border pt-6">
              <p className="mb-4 font-mono text-[10px] tracking-[.2em] text-primary">02 / YOUR GAME</p>
              <div className="flex flex-col gap-2">
                <label htmlFor="game-name" className="font-display text-xs font-bold tracking-[.16em] text-muted-foreground">ROBLOX GAME NAME</label>
                <input id="game-name" data-testid="input-game-name" type="text" value={gameName} onChange={(event) => setGameName(event.target.value)} placeholder="e.g. Tower of Chaos" maxLength={48} required className="w-full border border-border bg-card/70 px-4 py-3.5 font-mono text-sm text-foreground placeholder:text-muted-foreground/40 transition-colors focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40" />
                <p className="text-[11px] text-muted-foreground">Your title instantly updates the thumbnail concept above.</p>
              </div>
            </div>
          </div>

          <aside className="relative border border-border bg-card/60 p-5 sm:p-7">
            <div className="absolute left-0 top-0 h-1 w-full bg-gradient-to-r from-primary via-secondary to-transparent" />
            <div className="mb-6 flex items-center justify-between border-b border-border pb-4">
              <div>
                <p className="font-mono text-[10px] tracking-[.2em] text-primary">03 / ORDER DETAILS</p>
                <h2 className="mt-1 font-display text-2xl font-bold">Lock it in</h2>
              </div>
              <div className="flex h-10 w-10 items-center justify-center border border-primary/30 bg-primary/5 text-primary"><Zap className="h-5 w-5" /></div>
            </div>

            {selected === "livestream" && (
              <div className="mb-5 flex items-center justify-between border border-border bg-background/70 p-3" data-testid="control-livestream-hours">
                <div>
                  <span className="block font-display text-sm font-bold tracking-wide">STREAM LENGTH</span>
                  <span className="font-mono text-[10px] text-muted-foreground">${activePackage.price} per hour</span>
                </div>
                <div className="flex items-center gap-3">
                  <button type="button" aria-label="Decrease livestream hours" data-testid="button-hours-decrease" onClick={() => setHours((value) => Math.max(1, value - 1))} disabled={hours <= 1} className="flex h-8 w-8 items-center justify-center border border-border text-muted-foreground transition hover:border-primary hover:text-primary disabled:opacity-30"><Minus className="h-3.5 w-3.5" /></button>
                  <output data-testid="text-livestream-hours" className="min-w-6 text-center font-mono text-sm">{hours}</output>
                  <button type="button" aria-label="Increase livestream hours" data-testid="button-hours-increase" onClick={() => setHours((value) => Math.min(8, value + 1))} className="flex h-8 w-8 items-center justify-center border border-border text-muted-foreground transition hover:border-primary hover:text-primary"><Plus className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            )}

            {canExpress && (
              <button type="button" data-testid="toggle-express" aria-pressed={express} onClick={() => setExpress((value) => !value)} className={`mb-5 flex w-full items-center justify-between gap-4 border p-3 text-left transition-all ${express ? "border-secondary bg-secondary/10" : "border-border bg-background/60 hover:border-secondary/60"}`}>
                <span className="flex items-center gap-3">
                  <span className={`flex h-9 w-9 items-center justify-center ${express ? "bg-secondary text-white" : "bg-secondary/10 text-secondary"}`}><Zap className="h-4 w-4" /></span>
                  <span><span className="block font-display text-sm font-bold tracking-wide">EXPRESS DELIVERY</span><span className="block text-[11px] text-muted-foreground">{selected === "short" ? "Short in 3 hours" : "Full Video same day"}</span></span>
                </span>
                <span className="flex items-center gap-2 font-mono text-xs text-foreground">+${expressPrice}<span className={`h-4 w-4 rounded-full border ${express ? "border-secondary bg-secondary shadow-[inset_0_0_0_3px_hsl(var(--card))]" : "border-muted-foreground/50"}`} /></span>
              </button>
            )}

            <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSubmit)} className="flex flex-col gap-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                <label className="flex flex-col gap-2"><span className="font-display text-[10px] font-bold tracking-[.15em] text-muted-foreground">YOUR NAME</span><input data-testid="input-requester-name" type="text" required {...form.register("name", { required: true })} placeholder="Name or creator name" className="border border-border bg-background px-3 py-3 font-mono text-xs focus:border-primary focus:outline-none" /></label>
                <label className="flex flex-col gap-2"><span className="font-display text-[10px] font-bold tracking-[.15em] text-muted-foreground">DISCORD OR EMAIL</span><input data-testid="input-contact" type="text" required {...form.register("contact", { required: true })} placeholder="How should I reach you?" className="border border-border bg-background px-3 py-3 font-mono text-xs focus:border-primary focus:outline-none" /></label>
              </div>
              <label className="flex flex-col gap-2"><span className="font-display text-[10px] font-bold tracking-[.15em] text-muted-foreground">ROBLOX GAME LINK</span><input data-testid="input-game-link" type="url" required {...form.register("gameLink", { required: true })} placeholder="https://www.roblox.com/games/..." className="border border-border bg-background px-3 py-3 font-mono text-xs focus:border-primary focus:outline-none" /></label>
              <label className="flex flex-col gap-2"><span className="font-display text-[10px] font-bold tracking-[.15em] text-muted-foreground">VIDEO INSTRUCTIONS</span><textarea data-testid="input-video-instructions" required rows={4} {...form.register("instructions", { required: true })} placeholder="What should I try, mention, or make sure viewers see?" className="resize-y border border-border bg-background px-3 py-3 font-mono text-xs leading-5 focus:border-primary focus:outline-none" /></label>

              <div className="mt-1 border-y border-border py-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{selected === "livestream" ? `Livestream · ${hours} hour${hours === 1 ? "" : "s"}` : activePackage.name}</span>
                  <span className="font-mono">${activePackage.price * (selected === "livestream" ? hours : 1)}</span>
                </div>
                {selected === "livestream" && <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground"><span>Bonus Short included</span><span className="font-mono text-primary">FREE</span></div>}
                {canExpress && express && <div className="mt-2 flex items-center justify-between text-sm"><span className="text-muted-foreground">Express delivery</span><span className="font-mono">+${expressPrice}</span></div>}
                <div className="mt-4 flex items-end justify-between">
                  <span className="font-mono text-[10px] tracking-[.2em] text-muted-foreground">TOTAL</span>
                  <span data-testid="text-order-total" className="font-display text-4xl font-bold leading-none text-primary">${total}</span>
                </div>
              </div>
              <p className="text-[11px] leading-5 text-muted-foreground">No payment happens on this site. Send your request and Leon will message you first to confirm everything.</p>
              {handoff && <p data-testid="status-mailto-handoff" role="status" className="border border-primary/30 bg-primary/5 px-3 py-2 text-xs leading-5 text-primary">Your email app should open with the order details ready. Review and send it there; nothing has been emailed automatically.</p>}
              <button data-testid="button-submit-promo" type="submit" className="group flex min-h-12 items-center justify-center gap-2 bg-primary px-5 py-3 font-display text-sm font-bold tracking-[.16em] text-background transition-all hover:bg-primary/85 hover:shadow-[0_0_24px_rgba(0,220,255,.24)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                REQUEST THIS VIDEO <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </button>
            </form>
            </Form>
          </aside>
        </section>

        <section className="mt-16 grid gap-4 border-t border-border pt-8 sm:grid-cols-3">
          {[
            ["01", "Choose your format", "Short, full video, stream, or the best-value bundle."],
            ["02", "Send the brief", "Share your game link and the moments you want featured."],
            ["03", "Leon confirms", "No checkout here. Leon reaches out before anything is booked."],
          ].map(([number, title, detail]) => (
            <div key={number} className="flex gap-4 border-l border-border pl-4" data-testid={`text-step-${number}`}>
              <span className="font-mono text-xs text-secondary">{number}</span>
              <div><h3 className="font-display text-lg font-bold">{title}</h3><p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p></div>
            </div>
          ))}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
