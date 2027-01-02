import type { Request, Response } from "express";
import Product from "../product/Product.js";
import Order from "../order/Order.js";

const COMMISSION_RATE = 0.10;

export const getSellerDashboardOverview = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    if (!req.user || req.user.role.toLowerCase() !== "seller") {
      res.status(403).json({
        success: false,
        message: "Only Sellers can access this dashboard.",
      });
      return;
    }

    const sellerId = req.user.id;

    // Get only this Seller's products.
    const products = await Product.find({ sellerId }).lean();

    const totalProducts = products.length;
    const approvedProducts = products.filter(
      (product) => product.status === "approved"
    ).length;
    const pendingProducts = products.filter(
      (product) => product.status === "pending"
    ).length;
    const rejectedProducts = products.filter(
      (product) => product.status === "rejected"
    ).length;

    const averageProductRating =
      totalProducts > 0
        ? products.reduce(
            (sum, product) => sum + (product.averageRating || 0),
            0
          ) / totalProducts
        : 0;

    // Only successfully paid orders are included.
    const paidOrders = await Order.find({
      paymentStatus: "paid",
      "items.sellerId": sellerId,
    })
      .sort({ paidAt: 1 })
      .lean();

    let totalSales = 0;
    let totalGrossSales = 0;
    let totalCommission = 0;
    let totalEarnings = 0;

    const monthlyMap = new Map<
      string,
      { sales: number; earnings: number }
    >();

    const productSalesMap = new Map<
      string,
      {
        productId: string;
        name: string;
        thumbnail: string;
        quantity: number;
        grossSales: number;
        earnings: number;
      }
    >();

    // Prepare the last 6 months using real order data.
    const now = new Date();

    for (let i = 5; i >= 0; i--) {
      const date = new Date(
        now.getFullYear(),
        now.getMonth() - i,
        1
      );

      const key = `${date.getFullYear()}-${String(
        date.getMonth() + 1
      ).padStart(2, "0")}`;

      monthlyMap.set(key, {
        sales: 0,
        earnings: 0,
      });
    }

    for (const order of paidOrders) {
      if (!order.paidAt) continue;

      for (const item of order.items) {
        if (item.sellerId !== sellerId) continue;

        const quantity = item.quantity;
        const gross = item.unitPrice * quantity;
        const commission = gross * COMMISSION_RATE;
        const earnings = gross - commission;

        totalSales += quantity;
        totalGrossSales += gross;
        totalCommission += commission;
        totalEarnings += earnings;

        const paidDate = new Date(order.paidAt);

        const monthKey = `${paidDate.getFullYear()}-${String(
          paidDate.getMonth() + 1
        ).padStart(2, "0")}`;

        const month = monthlyMap.get(monthKey);

        if (month) {
          month.sales += gross;
          month.earnings += earnings;
        }

        const existing = productSalesMap.get(item.productId);

        if (existing) {
          existing.quantity += quantity;
          existing.grossSales += gross;
          existing.earnings += earnings;
        } else {
          productSalesMap.set(item.productId, {
            productId: item.productId,
            name: item.name,
            thumbnail: item.thumbnail,
            quantity,
            grossSales: gross,
            earnings,
          });
        }
      }
    }

    const monthlyStatistics = Array.from(monthlyMap.entries()).map(
      ([month, values]) => ({
        month,
        sales: Number(values.sales.toFixed(2)),
        earnings: Number(values.earnings.toFixed(2)),
      })
    );

    const bestSellingProducts = Array.from(
      productSalesMap.values()
    )
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);

    res.status(200).json({
      success: true,
      message: "Seller dashboard overview retrieved successfully.",
      data: {
        products: {
          total: totalProducts,
          approved: approvedProducts,
          pending: pendingProducts,
          rejected: rejectedProducts,
        },
        sales: {
          totalUnitsSold: totalSales,
          grossSales: Number(totalGrossSales.toFixed(2)),
          commission: Number(totalCommission.toFixed(2)),
          estimatedEarnings: Number(totalEarnings.toFixed(2)),
          averageProductRating: Number(
            averageProductRating.toFixed(2)
          ),
        },
        monthlyStatistics,
        bestSellingProducts,
      },
    });
  } catch (error) {
    console.error("Seller dashboard overview error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve Seller dashboard overview.",
    });
  }
};