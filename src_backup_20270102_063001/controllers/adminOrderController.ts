import type { Request, Response } from "express";
import mongoose from "mongoose";
import Order from "../models/Order.js";
import { database } from "../lib/auth.js";

const getBuyerDetails = async (buyerId: string) => {
  const users = database.collection("user");

  let buyer = await users.findOne(
    { id: buyerId },
    { projection: { name: 1, email: 1, image: 1 } }
  );

  if (!buyer) {
    buyer = await users.findOne(
      { _id: buyerId as any },
      { projection: { name: 1, email: 1, image: 1 } }
    );
  }

  return {
    id: buyerId,
    name: buyer?.name || "Unknown buyer",
    email: buyer?.email || "",
    image: buyer?.image || "",
  };
};

const attachBuyer = async (order: any) => {
  return {
    ...order,
    _id: String(order._id),
    buyer: await getBuyerDetails(String(order.buyerId)),
  };
};

// GET /api/admin/orders
export const getAdminOrders = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const search = String(req.query.search || "").trim();
    const paymentStatus = String(req.query.paymentStatus || "").trim();
    const orderStatus = String(req.query.orderStatus || "").trim();

    const filter: Record<string, any> = {};

    if (["pending", "paid", "failed", "refunded"].includes(paymentStatus)) {
      filter.paymentStatus = paymentStatus;
    }

    if (["pending", "processing", "completed", "cancelled"].includes(orderStatus)) {
      filter.orderStatus = orderStatus;
    }

    if (search) {
      const matchingUsers = await database.collection("user")
        .find(
          { email: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } },
          { projection: { id: 1, _id: 1 } }
        )
        .limit(300)
        .toArray();

      const matchingBuyerIds = matchingUsers.flatMap((user: any) => [
        user.id,
        String(user._id),
      ]).filter(Boolean);

      const searchConditions: Record<string, any>[] = [
        { stripeSessionId: search },
        { stripePaymentIntentId: search },
      ];

      if (mongoose.Types.ObjectId.isValid(search)) {
        searchConditions.push({ _id: new mongoose.Types.ObjectId(search) });
      }

      if (matchingBuyerIds.length > 0) {
        searchConditions.push({ buyerId: { $in: matchingBuyerIds } });
      }

      filter.$or = searchConditions;
    }

    const [orders, total, paymentCounts, orderCounts] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1 })
        .limit(500)
        .lean(),

      Order.countDocuments(filter),

      Order.aggregate([
        { $group: { _id: "$paymentStatus", count: { $sum: 1 } } },
      ]),

      Order.aggregate([
        { $group: { _id: "$orderStatus", count: { $sum: 1 } } },
      ]),
    ]);

    const data = await Promise.all(orders.map(attachBuyer));

    const summary = {
      total: await Order.countDocuments(),
      paid: 0,
      pendingPayment: 0,
      failed: 0,
      refunded: 0,
      completed: 0,
      processing: 0,
      cancelled: 0,
      pendingOrder: 0,
    };

    for (const item of paymentCounts) {
      if (item._id === "paid") summary.paid = item.count;
      if (item._id === "pending") summary.pendingPayment = item.count;
      if (item._id === "failed") summary.failed = item.count;
      if (item._id === "refunded") summary.refunded = item.count;
    }

    for (const item of orderCounts) {
      if (item._id === "completed") summary.completed = item.count;
      if (item._id === "processing") summary.processing = item.count;
      if (item._id === "cancelled") summary.cancelled = item.count;
      if (item._id === "pending") summary.pendingOrder = item.count;
    }

    res.status(200).json({
      success: true,
      data,
      total,
      summary,
    });
  } catch (error) {
    console.error("Admin order list error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to retrieve orders.",
    });
  }
};

// GET /api/admin/orders/:id
export const getAdminOrderDetails = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = String(req.params.id || "");

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid order ID.",
      });
      return;
    }

    const order = await Order.findById(id).lean();

    if (!order) {
      res.status(404).json({
        success: false,
        message: "Order not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: await attachBuyer(order),
    });
  } catch (error) {
    console.error("Admin order details error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to retrieve order details.",
    });
  }
};