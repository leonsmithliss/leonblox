import { Router, type IRouter } from "express";
import { getUncachableStripeClient } from "../stripeClient";
import { isPromoSession } from "../lib/promo-orders";

const router: IRouter = Router();

router.get("/admin/promo-orders", async (req, res): Promise<void> => {
  const adminSecret = process.env.ADMIN_SECRET;
  const providedSecret = req.header("x-admin-secret");

  if (!adminSecret || providedSecret !== adminSecret) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const startingAfter = req.query.starting_after;
  if (
    startingAfter !== undefined &&
    (typeof startingAfter !== "string" || !/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(startingAfter))
  ) {
    res.status(400).json({ error: "Invalid page cursor" });
    return;
  }

  try {
    const stripe = await getUncachableStripeClient();
    const page = await stripe.checkout.sessions.list({
      limit: 100,
      ...(typeof startingAfter === "string" ? { starting_after: startingAfter } : {}),
    });

    const orders = page.data.filter(isPromoSession).map((session) => {
      const metadata = session.metadata ?? {};
      return {
        id: session.id,
        createdAt: session.created,
        status: session.status ?? "unknown",
        paymentStatus: session.payment_status,
        amountTotal: session.amount_total ?? 0,
        currency: session.currency ?? "usd",
        customerEmail: session.customer_details?.email ?? null,
        video: metadata.video ?? "",
        videoLength: metadata.videoLength ?? "",
        item: metadata.item ?? "",
        speed: metadata.speed ?? "",
        gameLink: metadata.gameLink ?? "",
        gameName: metadata.gameName ?? "",
        gameIcon: metadata.gameIcon ?? "",
        name: metadata.name ?? "",
        discord: metadata.discord ?? "",
        streamTime: metadata.streamTime ?? "",
        notes: metadata.notes ?? "",
      };
    });

    res.json({
      orders,
      hasMore: page.has_more,
      nextCursor: page.has_more ? page.data.at(-1)?.id ?? null : null,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch PROMO orders");
    res.status(502).json({ error: "Could not load PROMO orders from Stripe" });
  }
});

export default router;
