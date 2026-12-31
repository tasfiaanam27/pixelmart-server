import type { Request, Response } from "express";
import mongoose from "mongoose";
import Product from "../models/Product.js";
import Review from "../models/Review.js";

interface UserRecord {
  _id: string;
  name?: string;
  email?: string;
  image?: string;
  role?: string;
}

const getUsersCollection = () => {
  const db = mongoose.connection.db;

  if (!db) {
    throw new Error("Database connection is not available.");
  }

  return db.collection<UserRecord>("user");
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
          .find({
            _id: { $in: reviewerIds },
          })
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
 * Authenticated customers can review products they have purchased.
 */
export const createProductReview = async (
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

    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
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

    if (!comment) {
      res.status(400).json({
        success: false,
        message: "Please provide a review comment.",
      });
      return;
    }

    if (comment.length > 2000) {
      res.status(400).json({
        success: false,
        message: "Review comment cannot exceed 2000 characters.",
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

    // Reviews are restricted to verified purchasers.
    const OrderModel = mongoose.models.Order as
      | mongoose.Model<any>
      | undefined;

    if (!OrderModel) {
      res.status(409).json({
        success: false,
        message: "Product reviews will be available after the order system is implemented.",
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
        message: "You can only review products you have purchased.",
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

    // Recalculate the product's public rating information.
    const ratingSummary = await Review.aggregate([
      {
        $match: {
          productId,
          status: "published",
        },
      },
      {
        $group: {
          _id: null,
          averageRating: { $avg: "$rating" },
          reviewCount: { $sum: 1 },
        },
      },
    ]);

    if (ratingSummary.length > 0) {
      product.averageRating = Number(
        ratingSummary[0].averageRating.toFixed(2)
      );
      product.reviewCount = ratingSummary[0].reviewCount;
      await product.save();
    }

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
