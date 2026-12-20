import type Stripe from "stripe";
import { z } from "zod";
import { sendMail } from "./mailer";

// All PROMO prices live here, in US dollars. The browser never decides the price.
export const PROMO_PACKAGES = {
  short: { name: "Short", price: 15, expressPrice: 5, normal: "Normal (24 hours)", express: "Express (1 hour)" },
  full: {
    name: "Full Video",
    price: 25,
    extendedPrice: 35,
    expressPrice: 10,
    normal: "Normal (24 hours)",
    express: "Express (2 hours)",
  },
  bundle: {
    name: "Bundle (1 full video + 2 Shorts)",
    price: 45,
    extendedPrice: 55,
    referencePrice: 55,
    extendedReferencePrice: 65,
    expressPrice: 15,
    normal: "Normal (24 hours)",
    express: "Express (full video in 2 hours, Shorts same day)",
  },
  livestream: { name: "Livestream + free Short", price: 35, expressPrice: 10, normal: "Pick a day", express: "Go live today" },
} as const;

export const MAX_STREAM_HOURS = 4;

// Express is off unless PROMO_EXPRESS_ENABLED is exactly "true".
export function isExpressEnabled(): boolean {
  return process.env.PROMO_EXPRESS_ENABLED === "true";
}

function isRobloxLink(value: string): boolean {
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return /(^|\.)roblox\.com$/i.test(url.hostname) || url.hostname.toLowerCase() === "ro.blox.com";
  } catch {
    return false;
  }
}

function isRobloxImage(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /(^|\.)rbxcdn\.com$/i.test(url.hostname);
  } catch {
    return false;
  }
}

const text = (max: number) => z.string().trim().max(max);

// Stripe allows 500 characters per metadata value, so every limit stays under that.
export const promoOrderSchema = z.object({
  video: z.enum(["short", "full", "bundle", "livestream"]),
  videoLength: z.enum(["3-5", "5-10"]).default("3-5"),
  speed: z.enum(["normal", "express"]).default("normal"),
  hours: z.number().int().min(1).max(MAX_STREAM_HOURS).default(1),
  gameLink: text(450).min(1).refine(isRobloxLink, "That is not a Roblox link"),
  gameName: text(100).default(""),
  gameIcon: text(450).default("").transform((v) => (v && isRobloxImage(v) ? v : "")),
  name: text(80).min(1),
  discord: text(80).min(2),
  streamTime: text(120).default(""),
  notes: text(450).default(""),
});

export type PromoOrder = z.infer<typeof promoOrderSchema>;

export function promoTotal(order: Pick<PromoOrder, "video" | "videoLength" | "speed" | "hours">): number {
  const pkg = PROMO_PACKAGES[order.video];
  const basePrice =
    order.video === "full"
      ? order.videoLength === "5-10"
        ? PROMO_PACKAGES.full.extendedPrice
        : PROMO_PACKAGES.full.price
      : order.video === "bundle"
        ? order.videoLength === "5-10"
          ? PROMO_PACKAGES.bundle.extendedPrice
          : PROMO_PACKAGES.bundle.price
        : pkg.price;
  const hours = order.video === "livestream" ? order.hours : 1;
  return basePrice * hours + (order.speed === "express" ? pkg.expressPrice : 0);
}

export function promoLabels(order: Pick<PromoOrder, "video" | "videoLength" | "speed" | "hours">) {
  const pkg = PROMO_PACKAGES[order.video];
  const videoLength = order.videoLength === "5-10" ? "5–10 min" : "3–5 min";
  const item =
    order.video === "livestream"
      ? `${order.hours} hour livestream + a free Short`
      : order.video === "full"
        ? `${pkg.name} (${videoLength})`
        : order.video === "bundle"
          ? `${pkg.name}, ${videoLength} full video`
          : pkg.name;
  return { item, speed: order.speed === "express" ? pkg.express : pkg.normal };
}

export function isPromoSession(session: Stripe.Checkout.Session): boolean {
  return session.metadata?.type === "promo";
}

const inProgress = new Map<string, Promise<boolean>>();

// Emails a paid order once. Returns false if the email could not be sent, so it can be retried.
export function deliverPromoOrder(stripe: Stripe, sessionId: string): Promise<boolean> {
  const running = inProgress.get(sessionId);
  if (running) return running;
  const job = deliver(stripe, sessionId).finally(() => inProgress.delete(sessionId));
  inProgress.set(sessionId, job);
  return job;
}

async function deliver(stripe: Stripe, sessionId: string): Promise<boolean> {
  // Always read a fresh copy, so a repeated webhook or page reload sees the "emailed" mark.
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  if (!isPromoSession(session) || session.payment_status !== "paid") return true;
  const m = session.metadata ?? {};
  if (m.emailed === "yes") return true;

  const game = (m.gameName || "Roblox game").replace(/[\r\n]+/g, " ");
  const sent = await sendMail(
    `PAID PROMO: ${m.item} for ${game} ($${(session.amount_total ?? 0) / 100})`,
    [
      "New paid PROMO order!",
      "",
      `Video: ${m.item}`,
      `Speed: ${m.speed}`,
      `Paid: $${((session.amount_total ?? 0) / 100).toFixed(2)}`,
      "",
      `Game: ${game}`,
      `Link: ${m.gameLink}`,
      "",
      `Name: ${m.name}`,
      `Discord: ${m.discord}`,
      `Email: ${session.customer_details?.email ?? "none"}`,
      ...(m.streamTime ? [`Best stream time: ${m.streamTime}`] : []),
      `What to show: ${m.notes || "You decide"}`,
      "",
      `Stripe order: ${session.id}`,
    ].join("\n"),
  );
  if (!sent) return false;

  await stripe.checkout.sessions.update(sessionId, { metadata: { emailed: "yes" } });
  return true;
}
