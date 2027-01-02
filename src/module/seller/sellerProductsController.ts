import type { Request, Response } from "express";
import Product from "../product/Product.js";
import {
  deleteFromR2,
  getR2SignedUrl,
} from "../../services/r2Storage.js";

const getSellerId = (req: Request): string | null => {
  const user = req.user;

  if (!user?.id || user.role?.toLowerCase() !== "seller") {
    return null;
  }

  return user.id;
};

const signMedia = async (value: string): Promise<string> => {
  if (!value) return "";

  // Preserve existing external URLs.
  if (/^https?:\/\//i.test(value)) return value;

  try {
    return await getR2SignedUrl(value, 3600);
  } catch {
    return "";
  }
};

/**
 * GET /api/seller/products
 * Return only the authenticated seller's products.
 */
export const getMySellerProducts = async (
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

    const products = await Product.find({ sellerId })
      .select("-digitalFileKey")
      .sort({ createdAt: -1 })
      .lean();

    const data = await Promise.all(
      products.map(async (product) => ({
        ...product,
        _id: String(product._id),
        thumbnail: await signMedia(product.thumbnail),
        images: await Promise.all(
          (product.images || []).map((image: string) =>
            signMedia(image)
          )
        ),
      }))
    );

    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("Get seller products error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to load your products.",
    });
  }
};

/**
 * GET /api/seller/products/:id
 * View one of the authenticated seller's products.
 */
export const getMySellerProductById = async (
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

    const product = await Product.findOne({
      _id: req.params.id,
      sellerId,
    })
      .select("-digitalFileKey")
      .lean();

    if (!product) {
      res.status(404).json({
        success: false,
        message: "Product not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: {
        ...product,
        _id: String(product._id),
        thumbnail: await signMedia(product.thumbnail),
        images: await Promise.all(
          (product.images || []).map((image: string) =>
            signMedia(image)
          )
        ),
      },
    });
  } catch (error) {
    console.error("Get seller product details error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to load product details.",
    });
  }
};

/**
 * DELETE /api/seller/products/:id
 * Delete only the authenticated seller's own product.
 */
export const deleteMySellerProduct = async (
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

    const product = await Product.findOne({
      _id: req.params.id,
      sellerId,
    }).select("+digitalFileKey");

    if (!product) {
      res.status(404).json({
        success: false,
        message: "Product not found.",
      });
      return;
    }

    const storageKeys = [
      product.thumbnail,
      ...(product.images || []),
      product.digitalFileKey,
    ].filter(
      (key): key is string =>
        typeof key === "string" &&
        key.length > 0 &&
        !/^https?:\/\//i.test(key)
    );

    await product.deleteOne();

    // Product deletion should not fail just because a storage cleanup fails.
    await Promise.allSettled(
      storageKeys.map((key) => deleteFromR2(key))
    );

    res.status(200).json({
      success: true,
      message: "Product deleted successfully.",
    });
  } catch (error) {
    console.error("Delete seller product error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to delete this product.",
    });
  }
};