import type { Request, Response } from "express";
import Order from "../models/Order.js";

type SellerSale = {
  orderId: string;
  productId: string;
  productName: string;
  thumbnail: string;
  purchaseDate: Date;
  quantity: number;
  unitPrice: number;
  grossSale: number;
  commission: number;
  netEarnings: number;
};

const getSellerId = (req: Request): string | null => {
  const user = req.user;

  if (!user?.id || user.role?.toLowerCase() !== "seller") {
    return null;
  }

  return user.id;
};

const getSellerFinancialData = async (sellerId: string) => {
  const orders = await Order.find({
    paymentStatus: "paid",
    "items.sellerId": sellerId,
  })
    .sort({ paidAt: -1, createdAt: -1 })
    .lean();

  const sales: SellerSale[] = [];

  for (const order of orders) {
    const purchaseDate = order.paidAt || order.createdAt;

    for (const item of order.items) {
      if (String(item.sellerId) !== sellerId) continue;

      const quantity = Number(item.quantity) || 0;
      const unitPrice = Number(item.unitPrice) || 0;
      const grossSale = unitPrice * quantity;
      const commission = grossSale * 0.1;
      const netEarnings = grossSale - commission;

      sales.push({
        orderId: String(order._id),
        productId: String(item.productId),
        productName: item.name,
        thumbnail: item.thumbnail || "",
        purchaseDate,
        quantity,
        unitPrice,
        grossSale,
        commission,
        netEarnings,
      });
    }
  }

  const totals = sales.reduce(
    (result, sale) => ({
      totalUnitsSold: result.totalUnitsSold + sale.quantity,
      grossSales: result.grossSales + sale.grossSale,
      commission: result.commission + sale.commission,
      netEarnings: result.netEarnings + sale.netEarnings,
    }),
    {
      totalUnitsSold: 0,
      grossSales: 0,
      commission: 0,
      netEarnings: 0,
    }
  );

  return {
    totals: {
      ...totals,
      grossSales: Number(totals.grossSales.toFixed(2)),
      commission: Number(totals.commission.toFixed(2)),
      netEarnings: Number(totals.netEarnings.toFixed(2)),
    },
    sales,
  };
};

/**
 * GET /api/seller/sales
 */
export const getSellerSales = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const sellerId = getSellerId(req);

    if (!sellerId) {
      res.status(403).json({
        success: false,
        message: "Seller access required.",
      });
      return;
    }

    const data = await getSellerFinancialData(sellerId);

    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("Get seller sales error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to load sales information.",
    });
  }
};

/**
 * GET /api/seller/earnings
 */
export const getSellerEarnings = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const sellerId = getSellerId(req);

    if (!sellerId) {
      res.status(403).json({
        success: false,
        message: "Seller access required.",
      });
      return;
    }

    const data = await getSellerFinancialData(sellerId);

    res.status(200).json({
      success: true,
      data: {
        totals: data.totals,
        history: data.sales,
      },
    });
  } catch (error) {
    console.error("Get seller earnings error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to load earnings information.",
    });
  }
};