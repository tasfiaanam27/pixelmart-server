import type { Request, Response } from "express";
import mongoose from "mongoose";
import Product from "../product/Product.js";
import Review from "../review/Review.js";

interface UserRecord {
  _id: string;
  name?: string;
  image?: string;
}

const getSellerId = (req: Request): string | null => {
  const user = req.user;

  if (!user?.id || user.role?.toLowerCase() !== "seller") {
    return null;
  }

  return user.id;
};

export const getSellerReviews = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const sellerId = getSellerId(req);

    if (!sellerId) {
      res.status(403).json({
        success: false,
        message: "Only Sellers can access product reviews.",
      });
      return;
    }

    const productId = String(req.query.productId || "").trim();
    const ratingValue = String(req.query.rating || "").trim();

    if (productId && !mongoose.Types.ObjectId.isValid(productId)) {
      res.status(400).json({
        success: false,
        message: "Invalid product ID.",
      });
      return;
    }

    let rating: number | undefined;

    if (ratingValue) {
      rating = Number(ratingValue);

      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        res.status(400).json({
          success: false,
          message: "Rating must be between 1 and 5.",
        });
        return;
      }
    }

    // Always identify products through the authenticated seller's ID.
    const products = await Product.find({ sellerId })
      .select("_id name thumbnail")
      .sort({ createdAt: -1 })
      .lean();

    const productMap = new Map(
      products.map((product) => [
        String(product._id),
        {
          id: String(product._id),
          name: product.name,
          thumbnail: product.thumbnail || "",
        },
      ])
    );

    const ownedProductIds = products.map((product) =>
      String(product._id)
    );

    const filter: Record<string, unknown> = {
      productId: { $in: ownedProductIds },
      status: "published",
    };

    if (productId) {
      if (!productMap.has(productId)) {
        res.status(403).json({
          success: false,
          message: "You do not own this product.",
        });
        return;
      }

      filter.productId = productId;
    }

    if (rating !== undefined) {
      filter.rating = rating;
    }

    const reviews = await Review.find(filter)
      .sort({ createdAt: -1 })
      .lean();

    const reviewerIds = [
      ...new Set(reviews.map((review) => review.userId).filter(Boolean)),
    ];

    const db = mongoose.connection.db;

    if (!db) {
      throw new Error("Database connection is not available.");
    }

    const reviewers = reviewerIds.length
      ? await db
          .collection<UserRecord>("user")
          .find({ _id: { $in: reviewerIds } })
          .toArray()
      : [];

    const reviewerMap = new Map(
      reviewers.map((reviewer) => [
        reviewer._id,
        {
          name: reviewer.name || "PixelMart Customer",
          image: reviewer.image || "",
        },
      ])
    );

    const formattedReviews = reviews.map((review) => ({
      ...review,
      product: productMap.get(review.productId) || {
        id: review.productId,
        name: "Product",
        thumbnail: "",
      },
      reviewer: reviewerMap.get(review.userId) || {
        name: "PixelMart Customer",
        image: "",
      },
    }));

    res.status(200).json({
      success: true,
      message: "Seller product reviews retrieved successfully.",
      data: {
        reviews: formattedReviews,
        products: products.map((product) => ({
          id: String(product._id),
          name: product.name,
        })),
        summary: {
          totalReviews: formattedReviews.length,
          averageRating: formattedReviews.length
            ? Number(
                (
                  formattedReviews.reduce(
                    (total, review) => total + review.rating,
                    0
                  ) / formattedReviews.length
                ).toFixed(2)
              )
            : 0,
        },
      },
    });
  } catch (error) {
    console.error("Get seller reviews error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve seller reviews.",
    });
  }
};