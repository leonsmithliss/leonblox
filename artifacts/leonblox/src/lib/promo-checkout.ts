export type PromoCheckoutInput = {
  video: "short" | "full" | "bundle" | "livestream";
  videoLength?: "3-5" | "5-10";
  speed: "normal" | "express";
  hours?: number;
  gameLink: string;
  gameName?: string;
  gameIcon?: string | null;
  name: string;
  discord: string;
  streamTime?: string;
  notes?: string;
};

// Sends the order to the server, then opens Stripe. Throws a message you can show the buyer.
export async function startPromoCheckout(input: PromoCheckoutInput): Promise<void> {
  const response = await fetch("/api/promo/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...input, gameName: (input.gameName ?? "").slice(0, 100), gameIcon: input.gameIcon ?? "" }),
  });
  const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!response.ok || !data.url) throw new Error(data.error ?? "Checkout isn't working right now.");
  window.location.href = data.url;
}

export async function isExpressOpen(): Promise<boolean> {
  try {
    const response = await fetch("/api/promo/config", { cache: "no-store" });
    return response.ok && (await response.json()).expressEnabled === true;
  } catch {
    return false;
  }
}
