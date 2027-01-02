import type { Request, Response } from "express";
import { database } from "../../lib/auth.js";
import Product from "../product/Product.js";
import Order from "../order/Order.js";
import SellerApplication from "../seller/SellerApplication.js";

interface AuthUserRecord {
  role?: string;
  createdAt?: Date;
}

export const getAdminDashboardOverview = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const usersCollection = database.collection<AuthUserRecord>("user");

    const [
      totalUsers,
      totalSellers,
      totalBuyers,
      totalProducts,
      pendingProducts,
      totalOrders,
      paidOrders,
      pendingApplications,
      categoryDistribution,
      userRecords,
    ] = await Promise.all([
      usersCollection.countDocuments(),
      usersCollection.countDocuments({ role: "seller" }),
      usersCollection.countDocuments({ role: "buyer" }),
      Product.countDocuments(),
      Product.countDocuments({ status: "pending" }),
      Order.countDocuments(),
      Order.find({ paymentStatus: "paid" })
        .select("totalAmount currency paidAt createdAt")
        .lean(),
      SellerApplication.countDocuments({ status: "pending" }),
      Product.aggregate([
        {
          $group: {
            _id: "$category",
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
      ]),
      usersCollection
        .find({}, { projection: { role: 1, createdAt: 1 } })
        .toArray(),
    ]);

    const totalGrossRevenue = paidOrders.reduce(
      (sum, order) => sum + (Number(order.totalAmount) || 0),
      0
    );

    const now = new Date();
    const monthlySales = new Map<
      string,
      { orders: number; revenue: number }
    >();
    const monthlyRegistrations = new Map<string, number>();

    for (let i = 5; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${date.getFullYear()}-${String(
        date.getMonth() + 1
      ).padStart(2, "0")}`;

      monthlySales.set(key, { orders: 0, revenue: 0 });
      monthlyRegistrations.set(key, 0);
    }

    for (const order of paidOrders) {
      const date = new Date(order.paidAt || order.createdAt);
      const key = `${date.getFullYear()}-${String(
        date.getMonth() + 1
      ).padStart(2, "0")}`;

      const month = monthlySales.get(key);

      if (month) {
        month.orders += 1;
        month.revenue += Number(order.totalAmount) || 0;
      }
    }

    for (const user of userRecords) {
      if (!user.createdAt) continue;

      const date = new Date(user.createdAt);
      const key = `${date.getFullYear()}-${String(
        date.getMonth() + 1
      ).padStart(2, "0")}`;

      if (monthlyRegistrations.has(key)) {
        monthlyRegistrations.set(
          key,
          (monthlyRegistrations.get(key) || 0) + 1
        );
      }
    }

    const formatMonth = (key: string) => {
      const [year, month] = key.split("-").map(Number);
      return new Date(year, month - 1, 1).toLocaleDateString("en", {
        month: "short",
        year: "2-digit",
      });
    };

    const monthlySalesStatistics = Array.from(
      monthlySales.entries()
    ).map(([key, value]) => ({
      month: formatMonth(key),
      orders: value.orders,
      revenue: Number(value.revenue.toFixed(2)),
    }));

    const monthlyRegistrationStatistics = Array.from(
      monthlyRegistrations.entries()
    ).map(([key, count]) => ({
      month: formatMonth(key),
      registrations: count,
    }));

    res.status(200).json({
      success: true,
      data: {
        users: {
          total: totalUsers,
          sellers: totalSellers,
          buyers: totalBuyers,
        },
        products: {
          total: totalProducts,
          pending: pendingProducts,
        },
        orders: {
          total: totalOrders,
          paid: paidOrders.length,
        },
        revenue: {
          verifiedGross: Number(totalGrossRevenue.toFixed(2)),
          currency: "USD",
        },
        pendingSellerApplications: pendingApplications,
        monthlySalesStatistics,
        monthlyRegistrationStatistics,
        categoryDistribution: categoryDistribution.map((item) => ({
          category: item._id || "Uncategorized",
          count: item.count,
        })),
      },
    });
  } catch (error) {
    console.error("Admin dashboard overview error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve Admin dashboard overview.",
    });
  }
};