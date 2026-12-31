import type { Request, Response } from "express";
import type Stripe from "stripe";
import mongoose from "mongoose";
import Product from "../models/Product.js";
import Order from "../models/Order.js";
import { stripe } from "../lib/stripe.js";

interface CheckoutRequestItem {
  productId: string;
  quantity: number;
}

const CLIENT_URL =
  process.env.CLIENT_URL || "http://localhost:3000";

export const createCheckoutSession = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const buyerId = req.user?.id;

    if (!buyerId) {
      res.status(401).json({
        success: false,
        message: "Please log in to continue.",
      });
      return;
    }

    if (req.user?.role !== "buyer") {
      res.status(403).json({
        success: false,
        message: "Only Buyers can purchase products.",
      });
      return;
    }

    const requestedItems = req.body.items as
      | CheckoutRequestItem[]
      | undefined;

    if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
      res.status(400).json({
        success: false,
        message: "Your cart is empty.",
      });
      return;
    }

    // Validate and combine duplicate product IDs.
    const quantities = new Map<string, number>();

    for (const item of requestedItems) {
      if (
        !item ||
        typeof item.productId !== "string" ||
        !mongoose.Types.ObjectId.isValid(item.productId) ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 20
      ) {
        res.status(400).json({
          success: false,
          message: "One or more cart items are invalid.",
        });
        return;
      }

      const nextQuantity =
        (quantities.get(item.productId) || 0) + item.quantity;

      if (nextQuantity > 20) {
        res.status(400).json({
          success: false,
          message: "Maximum quantity per product is 20.",
        });
        return;
      }

      quantities.set(item.productId, nextQuantity);
    }

    const productIds = [...quantities.keys()];

    const products = await Product.find({
      _id: { $in: productIds },
      status: "approved",
    }).lean();

    if (products.length !== productIds.length) {
      res.status(400).json({
        success: false,
        message: "A product in your cart is no longer available.",
      });
      return;
    }

    const orderItems = products.map((product) => {
      const quantity = quantities.get(String(product._id)) || 1;

      const originalPrice = Number(product.price);
      const discountedPrice =
        typeof product.discountPrice === "number" &&
        product.discountPrice >= 0 &&
        product.discountPrice < originalPrice
          ? product.discountPrice
          : originalPrice;

      return {
        productId: String(product._id),
        sellerId: String(product.sellerId),
        name: product.name,
        thumbnail: product.thumbnail || "",
        quantity,
        unitPrice: discountedPrice,
        originalPrice,
        discount: originalPrice - discountedPrice,
      };
    });

    const subtotal = orderItems.reduce(
      (sum, item) => sum + item.originalPrice * item.quantity,
      0
    );

    const discount = orderItems.reduce(
      (sum, item) => sum + item.discount * item.quantity,
      0
    );

    const totalAmount = Number((subtotal - discount).toFixed(2));

    if (totalAmount <= 0) {
      res.status(400).json({
        success: false,
        message: "The order total must be greater than zero.",
      });
      return;
    }

    // Create the pending order before redirecting to Stripe.
    const order = await Order.create({
      buyerId,
      items: orderItems,
      subtotal: Number(subtotal.toFixed(2)),
      discount: Number(discount.toFixed(2)),
      totalAmount,
      currency: "usd",
      paymentGateway: "stripe",
      paymentStatus: "pending",
      orderStatus: "pending",
    });

    try {
      const checkoutSession = await stripe.checkout.sessions.create({
        mode: "payment",
        line_items: orderItems.map((item) => ({
          quantity: item.quantity,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(item.unitPrice * 100),
            product_data: {
              name: item.name,
              images: item.thumbnail.startsWith("https://")
                ? [item.thumbnail]
                : [],
            },
          },
        })),
        metadata: {
          orderId: String(order._id),
          buyerId,
        },
        client_reference_id: String(order._id),
        success_url: `${CLIENT_URL}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${CLIENT_URL}/payment/cancel?order_id=${order._id}`,
      });

      if (!checkoutSession.url) {
        throw new Error("Stripe did not return a Checkout URL.");
      }

      order.stripeSessionId = checkoutSession.id;
      await order.save();

      res.status(200).json({
        success: true,
        checkoutUrl: checkoutSession.url,
        orderId: String(order._id),
      });
    } catch (stripeError) {
      await Order.findByIdAndUpdate(order._id, {
        paymentStatus: "failed",
        orderStatus: "cancelled",
      });

      throw stripeError;
    }
  } catch (error) {
    console.error("Create checkout session error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to initiate payment. Please try again.",
    });
  }
};

export const getMyOrders = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const buyerId = req.user?.id;

    if (!buyerId) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    const orders = await Order.find({ buyerId })
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      data: orders,
    });
  } catch (error) {
    console.error("Get buyer orders error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to retrieve your orders.",
    });
  }
};

export const getOrderById = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const orderId = String(req.params.id ?? "");
    const buyerId = req.user?.id;

    if (!buyerId) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      res.status(400).json({
        success: false,
        message: "Invalid order ID.",
      });
      return;
    }

    const order = await Order.findOne({
      _id: orderId,
      buyerId,
    }).lean();

    if (!order) {
      res.status(404).json({
        success: false,
        message: "Order not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: order,
    });
  } catch (error) {
    console.error("Get order details error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to retrieve order details.",
    });
  }
};

/**
 * This handler is called only after Stripe signature verification
 * in the webhook route.
 */
export const handleStripeWebhookEvent = async (
  event: Stripe.Event
): Promise<void> => {
  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;

    if (session.payment_status !== "paid") {
      return;
    }

    const orderId = session.metadata?.orderId;

    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
      throw new Error("Stripe event has no valid order ID.");
    }

    const order = await Order.findOne({
      _id: orderId,
      stripeSessionId: session.id,
    });

    if (!order) {
      throw new Error("Matching order was not found for Stripe session.");
    }

    // Idempotency: never process a successful order twice.
    if (order.paymentStatus === "paid") {
      return;
    }

    order.paymentStatus = "paid";
    order.orderStatus = "completed";
    order.stripePaymentIntentId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : undefined;
    order.paidAt = new Date();

    await order.save();

    // Increment product sales only after verified payment.
    for (const item of order.items) {
      await Product.findByIdAndUpdate(item.productId, {
        $inc: {
          totalSales: item.quantity,
        },
      });
    }
  }

  if (event.type === "checkout.session.expired") {
    const session = event.data.object as Stripe.Checkout.Session;

    await Order.findOneAndUpdate(
      {
        stripeSessionId: session.id,
        paymentStatus: "pending",
      },
      {
        paymentStatus: "failed",
        orderStatus: "cancelled",
      }
    );
  }
};
