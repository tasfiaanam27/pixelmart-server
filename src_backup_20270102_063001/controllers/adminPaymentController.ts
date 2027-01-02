import type { Request, Response } from "express";
import mongoose from "mongoose";
import Order from "../models/Order.js";
import { database } from "../lib/auth.js";

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getBuyer = async (buyerId: string) => {
  const users = database.collection("user");

  const buyer =
    (await users.findOne(
      { _id: buyerId as any },
      { projection: { name: 1, email: 1 } }
    )) ||
    (await users.findOne(
      { id: buyerId },
      { projection: { name: 1, email: 1 } }
    ));

  return {
    id: buyerId,
    name: buyer?.name || "Unknown buyer",
    email: buyer?.email || "",
  };
};

const formatPayment = async (order: any) => ({
  _id: String(order._id),
  orderId: String(order._id),
  transactionId:
    order.stripePaymentIntentId ||
    order.stripeSessionId ||
    "Not available",
  stripePaymentIntentId: order.stripePaymentIntentId || "",
  stripeSessionId: order.stripeSessionId || "",
  buyer: await getBuyer(String(order.buyerId)),
  paymentGateway: order.paymentGateway || "Unknown",
  amount: order.totalAmount,
  currency: order.currency || "usd",
  paymentStatus: order.paymentStatus,
  validationDate: order.paidAt || null,
  createdAt: order.createdAt,
  updatedAt: order.updatedAt,
});

// GET /api/admin/payments
export const getAdminPayments = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "").trim().toLowerCase();
    const gateway = String(req.query.gateway || "").trim().toLowerCase();

    const filter: Record<string, any> = {};

    if (["pending", "paid", "failed", "refunded"].includes(status)) {
      filter.paymentStatus = status;
    }

    if (gateway) {
      filter.paymentGateway = {
        $regex: `^${escapeRegex(gateway)}$`,
        $options: "i",
      };
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");

      const matchingUsers = await database.collection("user")
        .find(
          { email: regex },
          { projection: { _id: 1, id: 1 } }
        )
        .limit(300)
        .toArray();

      const buyerIds = matchingUsers.flatMap((user: any) => [
        user._id ? String(user._id) : "",
        user.id || "",
      ]).filter(Boolean);

      const conditions: Record<string, any>[] = [
        { stripePaymentIntentId: regex },
        { stripeSessionId: regex },
      ];

      if (mongoose.Types.ObjectId.isValid(search)) {
        conditions.push({
          _id: new mongoose.Types.ObjectId(search),
        });
      }

      if (buyerIds.length) {
        conditions.push({ buyerId: { $in: buyerIds } });
      }

      filter.$or = conditions;
    }

    const [orders, total, statusCounts, gateways] = await Promise.all([
      Order.find(filter)
        .sort({ paidAt: -1, createdAt: -1 })
        .limit(500)
        .lean(),

      Order.countDocuments(filter),

      Order.aggregate([
        { $group: { _id: "$paymentStatus", count: { $sum: 1 } } },
      ]),

      Order.distinct("paymentGateway"),
    ]);

    const data = await Promise.all(orders.map(formatPayment));

    const summary = {
      total: await Order.countDocuments(),
      paid: 0,
      pending: 0,
      failed: 0,
      refunded: 0,
      verifiedAmount: 0,
    };

    for (const item of statusCounts) {
      if (item._id === "paid") summary.paid = item.count;
      if (item._id === "pending") summary.pending = item.count;
      if (item._id === "failed") summary.failed = item.count;
      if (item._id === "refunded") summary.refunded = item.count;
    }

    const verified = await Order.aggregate([
      { $match: { paymentStatus: "paid" } },
      { $group: { _id: null, amount: { $sum: "$totalAmount" } } },
    ]);

    summary.verifiedAmount = verified[0]?.amount || 0;

    res.status(200).json({
      success: true,
      data,
      total,
      summary,
      gateways: gateways.filter(Boolean),
    });
  } catch (error) {
    console.error("Admin payment list error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to retrieve payment records.",
    });
  }
};

// GET /api/admin/payments/:orderId
export const getAdminPaymentDetails = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const orderId = String(req.params.orderId || "");

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      res.status(400).json({
        success: false,
        message: "Invalid order ID.",
      });
      return;
    }

    const order = await Order.findById(orderId).lean();

    if (!order) {
      res.status(404).json({
        success: false,
        message: "Payment record not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: await formatPayment(order),
    });
  } catch (error) {
    console.error("Admin payment details error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to retrieve payment details.",
    });
  }
};