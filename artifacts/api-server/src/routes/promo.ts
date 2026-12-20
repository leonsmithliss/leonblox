import { Router, type IRouter } from "express";
import { getUncachableStripeClient } from "../stripeClient";
import {
  deliverPromoOrder,
  isExpressEnabled,
  isPromoSession,
  promoLabels,
  promoOrderSchema,
  promoTotal,
} from "../lib/promo-orders";

const router: IRouter = Router();

router.get("/promo/config", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ expressEnabled: isExpressEnabled() });
});

router.post("/promo/checkout", async (req, res): Promise<void> => {
  const parsed = promoOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Check your info and try again." });
    return;
  }
  const order = parsed.data;
  if (order.speed === "express" && !isExpressEnabled()) {
    res.status(409).json({ error: "Express is closed right now. Pick normal speed." });
    return;
  }

  const { item, speed } = promoLabels(order);
  const metadata = {
    type: "promo",
    video: order.video,
    videoLength: order.video === "full" || order.video === "bundle" ? order.videoLength : "",
    item,
    speed,
    gameLink: order.gameLink,
    gameName: order.gameName,
    gameIcon: order.gameIcon,
    name: order.name,
    discord: order.discord,
    streamTime: order.streamTime,
    notes: order.notes,
  };

  try {
    const stripe = await getUncachableStripeClient();
    const host = req.get("host") ?? "www.leonblox.com";
    const site = `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https"}://${host}`;
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: promoTotal(order) * 100,
            product_data: {
              name: `LeonBlox Promo: ${item}`,
              description: `${order.gameName || "Your Roblox game"} - ${speed}`,
            },
          },
        },
      ],
      success_url: `${site}/promo/order?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/promo`,
      metadata,
      payment_intent_data: { metadata },
    });
    res.json({ url: session.url });
  } catch (err) {
    req.log.error({ err }, "PROMO checkout failed");
    res.status(502).json({ error: "Checkout isn't working right now. Try again in a minute." });
  }
});

// The long random Stripe session ID is the buyer's private link.
router.get("/promo/order", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  const id = req.query.session_id;
  if (typeof id !== "string" || !/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(id)) {
    res.status(404).json({ error: "Order not found" });
    return;
  }

  try {
    const stripe = await getUncachableStripeClient();
    const session = await stripe.checkout.sessions.retrieve(id);
    if (!isPromoSession(session)) {
      res.status(404).json({ error: "Order not found" });
      return;
    }
    if (session.payment_status !== "paid") {
      res.status(402).json({ error: "Payment not finished" });
      return;
    }

    // Backup in case the webhook hasn't arrived. It never emails the same order twice.
    deliverPromoOrder(stripe, id).catch((err) => req.log.error({ err }, "PROMO email failed"));

    const m = session.metadata ?? {};
    res.json({
      video: m.video,
      item: m.item,
      speed: m.speed,
      gameName: m.gameName || "Your game",
      gameIcon: m.gameIcon || null,
      total: (session.amount_total ?? 0) / 100,
    });
  } catch (err) {
    req.log.error({ err }, "PROMO order lookup failed");
    const missing = (err as { code?: string }).code === "resource_missing";
    res.status(missing ? 404 : 502).json({ error: missing ? "Order not found" : "Try again in a minute" });
  }
});

export default router;
