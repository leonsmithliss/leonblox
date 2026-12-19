import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import path from "path";
import { fileURLToPath } from "url";
import router from "./routes";
import { logger } from "./lib/logger";
import { WebhookHandlers } from "./webhookHandlers";
import { getUncachableStripeClient } from "./stripeClient";
import { deliverPromoOrder, isPromoSession } from "./lib/promo-orders";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

app.post(
  "/api/stripe/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    const signature = req.headers["stripe-signature"];
    if (!signature) return res.status(400).json({ error: "Missing stripe-signature" });

    // PROMO orders: check that the event really came from Stripe, then email the order.
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (webhookSecret) {
      let event;
      const stripe = await getUncachableStripeClient();
      try {
        event = stripe.webhooks.constructEvent(req.body as Buffer, signature, webhookSecret);
      } catch (err) {
        logger.warn({ err }, "Stripe webhook signature check failed");
        return res.status(400).json({ error: "Invalid signature" });
      }
      if (event.type === "checkout.session.completed" && isPromoSession(event.data.object)) {
        try {
          // A 500 makes Stripe send the event again later, so the order isn't lost.
          if (!(await deliverPromoOrder(stripe, event.data.object.id))) {
            return res.status(500).json({ error: "Order email not sent" });
          }
          return res.status(200).json({ received: true });
        } catch (err) {
          logger.error({ err }, "PROMO order failed");
          return res.status(500).json({ error: "Order not handled" });
        }
      }
    }

    // stripe-replit-sync requires DATABASE_URL which is only available in Replit dev.
    // On Render (production) we acknowledge the event and skip the sync — the actual
    // payment flow runs through /api/stripe/verify-payment instead.
    if (!process.env.DATABASE_URL) {
      return res.status(200).json({ received: true, note: "sync skipped — no DATABASE_URL" });
    }

    try {
      const sig = Array.isArray(signature) ? signature[0] : signature;
      await WebhookHandlers.processWebhook(req.body as Buffer, sig);
      res.status(200).json({ received: true });
    } catch (error: any) {
      logger.error({ err: error }, "Stripe webhook error");
      res.status(400).json({ error: "Webhook processing error" });
    }
  }
);

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

const staticDir = path.resolve(__dirname, "../../leonblox/dist/public");
app.use(express.static(staticDir));
app.get("/*path", (_req, res) => {
  res.sendFile(path.join(staticDir, "index.html"));
});

export default app;
