import type { Request, Response } from "express";
import mongoose from "mongoose";
import Product from "../product/Product.js";
import { database } from "../../lib/auth.js";
import { getR2SignedUrl } from "../../services/r2Storage.js";

interface UserRecord {
  _id: string | mongoose.Types.ObjectId;
  name?: string;
  email?: string;
  image?: string;
  phone?: string;
  bio?: string;
  role?: string;
  status?: string;
}

const users = () => database.collection<UserRecord>("user");

const getUserFilter = (userId: string) => {
  const ids: (string | mongoose.Types.ObjectId)[] = [userId];

  if (mongoose.Types.ObjectId.isValid(userId)) {
    ids.push(new mongoose.Types.ObjectId(userId));
  }

  return { _id: { $in: ids } };
};

const getSellerId = (req: Request): string | null => {
  const user = req.user;

  if (!user?.id || user.role?.toLowerCase() !== "seller") {
    return null;
  }

  return user.id;
};

const signMedia = async (value?: string): Promise<string> => {
  if (!value) return "";
  if (value.startsWith("http://") || value.startsWith("https://")) {
    return value;
  }

  try {
    return await getR2SignedUrl(value);
  } catch {
    return "";
  }
};

/**
 * GET /api/seller/profile
 * Get the authenticated Seller's editable profile.
 */
export const getSellerProfile = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const sellerId = getSellerId(req);

    if (!sellerId) {
      res.status(403).json({
        success: false,
        message: "Only Sellers can access this profile.",
      });
      return;
    }

    const seller = await users().findOne(getUserFilter(sellerId));

    if (!seller) {
      res.status(404).json({
        success: false,
        message: "Seller profile not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: {
        id: String(seller._id),
        name: seller.name || "",
        email: seller.email || "",
        image: seller.image || "",
        phone: seller.phone || "",
        bio: seller.bio || "",
        role: seller.role || "",
        status: seller.status || "",
      },
    });
  } catch (error) {
    console.error("Get seller profile error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve seller profile.",
    });
  }
};

/**
 * PATCH /api/seller/profile
 * Update the authenticated Seller's permitted profile fields.
 */
export const updateSellerProfile = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const sellerId = getSellerId(req);

    if (!sellerId) {
      res.status(403).json({
        success: false,
        message: "Only Sellers can update this profile.",
      });
      return;
    }

    const name = String(req.body.name ?? "").trim();
    const phone = String(req.body.phone ?? "").trim();
    const bio = String(req.body.bio ?? "").trim();
    const image = String(req.body.imageUrl ?? "").trim();

    if (!name || name.length > 100) {
      res.status(400).json({
        success: false,
        message: "Name is required and must be 100 characters or fewer.",
      });
      return;
    }

    if (phone.length > 30) {
      res.status(400).json({
        success: false,
        message: "Phone number must be 30 characters or fewer.",
      });
      return;
    }

    if (bio.length > 1000) {
      res.status(400).json({
        success: false,
        message: "Bio must be 1000 characters or fewer.",
      });
      return;
    }

    if (image && !/^https?:\/\/\S+$/i.test(image)) {
      res.status(400).json({
        success: false,
        message: "Please provide a valid profile image URL.",
      });
      return;
    }

    const result = await users().updateOne(
      getUserFilter(sellerId),
      {
        $set: {
          name,
          phone,
          bio,
          image,
          updatedAt: new Date(),
        },
      }
    );

    if (!result.matchedCount) {
      res.status(404).json({
        success: false,
        message: "Seller profile not found.",
      });
      return;
    }

    const updatedSeller = await users().findOne(getUserFilter(sellerId));

    res.status(200).json({
      success: true,
      message: "Seller profile updated successfully.",
      data: {
        id: String(updatedSeller?._id || sellerId),
        name: updatedSeller?.name || "",
        email: updatedSeller?.email || "",
        image: updatedSeller?.image || "",
        phone: updatedSeller?.phone || "",
        bio: updatedSeller?.bio || "",
        role: updatedSeller?.role || "",
        status: updatedSeller?.status || "",
      },
    });
  } catch (error) {
    console.error("Update seller profile error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update seller profile.",
    });
  }
};

/**
 * GET /api/sellers/:sellerId
 * Public Seller profile and approved products.
 */
export const getPublicSellerProfile = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const sellerId = String(req.params.sellerId || "");

    if (!sellerId) {
      res.status(400).json({
        success: false,
        message: "Seller ID is required.",
      });
      return;
    }

    const seller = await users().findOne({
      ...getUserFilter(sellerId),
      role: { $regex: /^seller$/i },
    });

    if (!seller) {
      res.status(404).json({
        success: false,
        message: "Seller not found.",
      });
      return;
    }

    const products = await Product.find({
      sellerId,
      status: "approved",
    })
      .select(
        "name shortDescription description category thumbnail price discountPrice averageRating reviewCount totalSales createdAt"
      )
      .sort({ publishedAt: -1, createdAt: -1 })
      .lean();

    const formattedProducts = await Promise.all(
      products.map(async (product) => ({
        ...product,
        _id: String(product._id),
        thumbnail: await signMedia(product.thumbnail),
      }))
    );

    res.status(200).json({
      success: true,
      data: {
        seller: {
          id: String(seller._id),
          name: seller.name || "PixelMart Seller",
          image: seller.image || "",
          bio: seller.bio || "",
          phone: seller.phone || "",
        },
        products: formattedProducts,
      },
    });
  } catch (error) {
    console.error("Get public seller profile error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve public seller profile.",
    });
  }
};