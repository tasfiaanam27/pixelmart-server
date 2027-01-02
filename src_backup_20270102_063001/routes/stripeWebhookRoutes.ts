import { Router } from "express";
import Stripe from "stripe";
import { stripe } from "../lib/stripe.js";
import { handleStripeWebhookEvent } from "../controllers/orderController.js";

const router = Router();

router.post("/", async (req, res) => {
  const signature = req.headers["stripe-signature"];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!signature || !webhookSecret) {
    res.status(400).send("Missing Stripe webhook signature or secret.");
    return;
  }

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      signature,
      webhookSecret
    );
  } catch (error) {
    console.error("Stripe webhook signature verification failed:", error);

    res.status(400).send("Invalid Stripe webhook signature.");
    return;
  }

  try {
    await handleStripeWebhookEvent(event);
    res.status(200).json({ received: true });
  } catch (error) {
    console.error("Stripe webhook processing error:", error);
    res.status(500).json({ received: false });
  }
});

export const stripeWebhookRoutes = router;
