import type { Request, Response } from "express";
import mongoose from "mongoose";
import Product from "../models/Product.js";
import Review from "../models/Review.js";

interface UserRecord {
  _id: string;
  name?: string;
  email?: string;
  image?: string;
}

const getUsersCollection = () => {
  const db = mongoose.connection.db;

  if (!db) {
    throw new Error("Database connection is not available.");
  }

  return db.collection<UserRecord>("user");
};

const isBuyer = (req: Request): boolean =>
  req.user?.role?.toLowerCase() === "buyer";

const refreshProductRating = async (productId: string): Promise<void> => {
  const summary = await Review.aggregate([
    { $match: { productId, status: "published" } },
    {
      $group: {
        _id: null,
        averageRating: { $avg: "$rating" },
        reviewCount: { $sum: 1 },
      },
    },
  ]);

  await Product.updateOne(
    { _id: productId },
    {
      $set: {
        averageRating: summary.length
          ? Number(summary[0].averageRating.toFixed(2))
          : 0,
        reviewCount: summary.length ? summary[0].reviewCount : 0,
      },
    }
  );
};

/**
 * GET /api/reviews/my
 * Retrieve the authenticated Buyer's own reviews.
 */
export const getMyReviews = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    if (!req.user || !isBuyer(req)) {
      res.status(403).json({
        success: false,
        message: "Only Buyers can access their reviews.",
      });
      return;
    }

    const reviews = await Review.find({ userId: req.user.id })
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      message: "Your reviews were retrieved successfully.",
      data: reviews,
    });
  } catch (error) {
    console.error("Get my reviews error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to retrieve your reviews.",
    });
  }
};

/**
 * GET /api/reviews/:productId
 * Public reviews for an approved product.
 */
export const getProductReviews = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const productId = String(req.params.productId || "");

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      res.status(400).json({
        success: false,
        message: "Invalid product ID.",
      });
      return;
    }

    const product = await Product.findOne({
      _id: productId,
      status: "approved",
    }).select("_id");

    if (!product) {
      res.status(404).json({
        success: false,
        message: "Product not found.",
      });
      return;
    }

    const reviewsRaw = await Review.find({
      productId,
      status: "published",
    })
      .sort({ createdAt: -1 })
      .lean();

    const reviewerIds = [
      ...new Set(reviewsRaw.map((review) => review.userId).filter(Boolean)),
    ];

    const reviewers = reviewerIds.length
      ? await getUsersCollection()
          .find({ _id: { $in: reviewerIds } })
          .toArray()
      : [];

    const reviewerMap = new Map(
      reviewers.map((reviewer) => [
        reviewer._id,
        {
          id: reviewer._id,
          name: reviewer.name || "PixelMart Customer",
          image: reviewer.image || "",
        },
      ])
    );

    const reviews = reviewsRaw.map((review) => ({
      ...review,
      reviewer: reviewerMap.get(review.userId) || {
        id: review.userId,
        name: "PixelMart Customer",
        image: "",
      },
    }));

    res.status(200).json({
      success: true,
      message: "Product reviews retrieved successfully.",
      data: reviews,
    });
  } catch (error) {
    console.error("Get product reviews error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to retrieve product reviews.",
    });
  }
};

/**
 * POST /api/reviews/:productId
 * Create a review after a verified purchase.
 */
export const createProductReview = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    if (!req.user || !isBuyer(req)) {
      res.status(403).json({
        success: false,
        message: "Only Buyers can submit product reviews.",
      });
      return;
    }

    const productId = String(req.params.productId || "");

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      res.status(400).json({
        success: false,
        message: "Invalid product ID.",
      });
      return;
    }

    const rating = Number(req.body.rating);
    const comment = String(req.body.comment || "").trim();

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({
        success: false,
        message: "Rating must be a whole number between 1 and 5.",
      });
      return;
    }

    if (!comment || comment.length > 2000) {
      res.status(400).json({
        success: false,
        message: "Review comment must contain 1–2000 characters.",
      });
      return;
    }

    const product = await Product.findOne({
      _id: productId,
      status: "approved",
    });

    if (!product) {
      res.status(404).json({
        success: false,
        message: "Product not found.",
      });
      return;
    }

    const OrderModel = mongoose.models.Order as
      | mongoose.Model<any>
      | undefined;

    if (!OrderModel) {
      res.status(409).json({
        success: false,
        message: "The order system is not available.",
      });
      return;
    }

    const completedOrder = await OrderModel.findOne({
      buyerId: req.user.id,
      status: "completed",
      "items.productId": productId,
    }).select("_id");

    if (!completedOrder) {
      res.status(403).json({
        success: false,
        message: "You can only review products you have purchased successfully.",
      });
      return;
    }

    const existingReview = await Review.findOne({
      productId,
      userId: req.user.id,
    });

    if (existingReview) {
      res.status(409).json({
        success: false,
        message: "You have already reviewed this product.",
      });
      return;
    }

    const review = await Review.create({
      productId,
      userId: req.user.id,
      rating,
      comment,
      status: "published",
    });

    await refreshProductRating(productId);

    res.status(201).json({
      success: true,
      message: "Your review has been submitted successfully.",
      data: review,
    });
  } catch (error) {
    console.error("Create product review error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to submit your review.",
    });
  }
};

/**
 * PATCH /api/reviews/:reviewId
 * Update only the authenticated Buyer's own review.
 */
export const updateMyReview = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    if (!req.user || !isBuyer(req)) {
      res.status(403).json({
        success: false,
        message: "Only Buyers can update reviews.",
      });
      return;
    }

    const reviewId = String(req.params.reviewId || "");

    if (!mongoose.Types.ObjectId.isValid(reviewId)) {
      res.status(400).json({
        success: false,
        message: "Invalid review ID.",
      });
      return;
    }

    const review = await Review.findOne({
      _id: reviewId,
      userId: req.user.id,
    });

    if (!review) {
      res.status(404).json({
        success: false,
        message: "Review not found or you do not own this review.",
      });
      return;
    }

    const rating = Number(req.body.rating);
    const comment = String(req.body.comment || "").trim();

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({
        success: false,
        message: "Rating must be a whole number between 1 and 5.",
      });
      return;
    }

    if (!comment || comment.length > 2000) {
      res.status(400).json({
        success: false,
        message: "Review comment must contain 1–2000 characters.",
      });
      return;
    }

    review.rating = rating;
    review.comment = comment;
    await review.save();

    await refreshProductRating(review.productId);

    res.status(200).json({
      success: true,
      message: "Your review has been updated successfully.",
      data: review,
    });
  } catch (error) {
    console.error("Update review error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update your review.",
    });
  }
};

/**
 * DELETE /api/reviews/:reviewId
 * Delete only the authenticated Buyer's own review.
 */
export const deleteMyReview = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    if (!req.user || !isBuyer(req)) {
      res.status(403).json({
        success: false,
        message: "Only Buyers can delete reviews.",
      });
      return;
    }

    const reviewId = String(req.params.reviewId || "");

    if (!mongoose.Types.ObjectId.isValid(reviewId)) {
      res.status(400).json({
        success: false,
        message: "Invalid review ID.",
      });
      return;
    }

    const review = await Review.findOne({
      _id: reviewId,
      userId: req.user.id,
    });

    if (!review) {
      res.status(404).json({
        success: false,
        message: "Review not found or you do not own this review.",
      });
      return;
    }

    const productId = review.productId;

    await review.deleteOne();
    await refreshProductRating(productId);

    res.status(200).json({
      success: true,
      message: "Your review has been deleted successfully.",
    });
  } catch (error) {
    console.error("Delete review error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete your review.",
    });
  }
};

