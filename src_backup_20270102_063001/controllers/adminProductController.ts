import type { Request, Response } from "express";
import mongoose from "mongoose";
import Product from "../models/Product.js";
import { database } from "../lib/auth.js";
import {
  getR2SignedUrl,
  deleteFromR2,
} from "../services/r2Storage.js";

const getMediaUrl = async (value: string): Promise<string> => {
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  return getR2SignedUrl(value, 3600);
};

const attachProductDetails = async (product: any) => {
  const [thumbnail, images, seller] = await Promise.all([
    getMediaUrl(product.thumbnail || ""),
    Promise.all((product.images || []).map((image: string) => getMediaUrl(image))),
    database.collection("user").findOne(
      { id: product.sellerId },
      { projection: { name: 1, email: 1, image: 1 } }
    ).then(async (found) => {
      if (found) return found;

      // Some MongoDB adapter records use _id as the Better Auth user ID.
      return database.collection("user").findOne(
        { _id: product.sellerId as any },
        { projection: { name: 1, email: 1, image: 1 } }
      );
    }),
  ]);

  return {
    ...product,
    _id: String(product._id),
    thumbnail,
    images,
    seller: {
      id: product.sellerId,
      name: seller?.name || "Unknown seller",
      email: seller?.email || "",
      image: seller?.image || "",
    },
  };
};

// GET /api/admin/products
export const getAdminProducts = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "").trim();
    const category = String(req.query.category || "").trim();

    const filter: Record<string, any> = {};

    if (["pending", "approved", "rejected", "archived"].includes(status)) {
      filter.status = status;
    }

    if (category) filter.category = category;

    if (search) {
      const regex = new RegExp(
        search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );

      const matchingUsers = await database.collection("user")
        .find(
          { $or: [{ name: regex }, { email: regex }] },
          { projection: { id: 1, _id: 1 } }
        )
        .limit(500)
        .toArray();

      const sellerIds = matchingUsers.flatMap((user: any) => [
        user.id,
        String(user._id),
      ]).filter(Boolean);

      filter.$or = [
        { name: regex },
        { category: regex },
        { sellerId: { $in: sellerIds } },
      ];
    }

    const [products, total, counts, categories] = await Promise.all([
      Product.find(filter)
        .select("-digitalFileKey")
        .sort({ createdAt: -1 })
        .limit(500)
        .lean(),

      Product.countDocuments(filter),

      Product.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),

      Product.distinct("category"),
    ]);

    const data = await Promise.all(products.map(attachProductDetails));

    const summary = {
      total: await Product.countDocuments(),
      pending: 0,
      approved: 0,
      rejected: 0,
      archived: 0,
    };

    for (const item of counts) {
      if (item._id in summary) {
        summary[item._id as keyof typeof summary] = item.count;
      }
    }

    res.status(200).json({
      success: true,
      data,
      total,
      summary,
      categories,
    });
  } catch (error) {
    console.error("Admin product list error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to retrieve products.",
    });
  }
};

// GET /api/admin/products/:id
export const getAdminProductDetails = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = String(req.params.id || "");

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: "Invalid product ID." });
      return;
    }

    const product = await Product.findById(id)
      .select("-digitalFileKey")
      .lean();

    if (!product) {
      res.status(404).json({ success: false, message: "Product not found." });
      return;
    }

    res.status(200).json({
      success: true,
      data: await attachProductDetails(product),
    });
  } catch (error) {
    console.error("Admin product details error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to retrieve product details.",
    });
  }
};

// PATCH /api/admin/products/:id/approve
export const approveAdminProduct = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = String(req.params.id || "");

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: "Invalid product ID." });
      return;
    }

    const product = await Product.findById(id);

    if (!product) {
      res.status(404).json({ success: false, message: "Product not found." });
      return;
    }

    product.status = "approved";
    product.rejectionReason = "";
    product.publishedAt = product.publishedAt || new Date();

    await product.save();

    res.status(200).json({
      success: true,
      message: "Product approved successfully.",
    });
  } catch (error) {
    console.error("Approve product error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to approve product.",
    });
  }
};

// PATCH /api/admin/products/:id/reject
export const rejectAdminProduct = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    const reason = String(req.body.reason || "").trim();

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: "Invalid product ID." });
      return;
    }

    if (!reason) {
      res.status(400).json({
        success: false,
        message: "A rejection reason is required.",
      });
      return;
    }

    const product = await Product.findById(id);

    if (!product) {
      res.status(404).json({ success: false, message: "Product not found." });
      return;
    }

    product.status = "rejected";
    product.rejectionReason = reason;
    product.publishedAt = undefined;

    await product.save();

    res.status(200).json({
      success: true,
      message: "Product rejected.",
    });
  } catch (error) {
    console.error("Reject product error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to reject product.",
    });
  }
};

// PATCH /api/admin/products/:id/archive
export const archiveAdminProduct = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = String(req.params.id || "");

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: "Invalid product ID." });
      return;
    }

    const product = await Product.findById(id);

    if (!product) {
      res.status(404).json({ success: false, message: "Product not found." });
      return;
    }

    product.status = "archived";
    product.publishedAt = undefined;
    product.rejectionReason = "";

    await product.save();

    res.status(200).json({
      success: true,
      message: "Product archived.",
    });
  } catch (error) {
    console.error("Archive product error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to archive product.",
    });
  }
};

// DELETE /api/admin/products/:id
export const deleteAdminProduct = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = String(req.params.id || "");

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: "Invalid product ID." });
      return;
    }

    const product = await Product.findById(id).select("+digitalFileKey");

    if (!product) {
      res.status(404).json({ success: false, message: "Product not found." });
      return;
    }

    const keys = [
      product.thumbnail,
      ...(product.images || []),
      product.digitalFileKey,
    ].filter((key): key is string =>
      Boolean(key) && !/^https?:\/\//i.test(key)
    );

    await Product.findByIdAndDelete(id);

    const deletionResults = await Promise.allSettled(
      [...new Set(keys)].map((key) => deleteFromR2(key))
    );

    deletionResults.forEach((result) => {
      if (result.status === "rejected") {
        console.error("R2 product file deletion failed:", result.reason);
      }
    });

    res.status(200).json({
      success: true,
      message: "Product deleted.",
    });
  } catch (error) {
    console.error("Delete product error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to delete product.",
    });
  }
};