import type { Request, Response } from "express";
import mongoose from "mongoose";
import Review from "../models/Review.js";
import Product from "../models/Product.js";

const getUsersCollection = () => {
  const db = mongoose.connection.db;

  if (!db) {
    throw new Error("Database connection is not available.");
  }

  return db.collection("user");
};

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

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

// GET /api/admin/reviews
export const getAdminReviews = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const search = String(req.query.search || "").trim();
    const rating = Number(req.query.rating || 0);
    const status = String(req.query.status || "").trim();

    const filter: Record<string, any> = {};

    if ([1, 2, 3, 4, 5].includes(rating)) {
      filter.rating = rating;
    }

    if (status === "published" || status === "hidden") {
      filter.status = status;
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");

      const [matchingUsers, matchingProducts] = await Promise.all([
        getUsersCollection()
          .find(
            { $or: [{ name: regex }, { email: regex }] },
            { projection: { _id: 1 } }
          )
          .limit(300)
          .toArray(),

        Product.find({ name: regex })
          .select("_id")
          .limit(300)
          .lean(),
      ]);

      const userIds = matchingUsers.map((user: any) => String(user._id));
      const productIds = matchingProducts.map((product: any) =>
        String(product._id)
      );

      const searchConditions: Record<string, any>[] = [
        { comment: regex },
      ];

      if (userIds.length) {
        searchConditions.push({ userId: { $in: userIds } });
      }

      if (productIds.length) {
        searchConditions.push({ productId: { $in: productIds } });
      }

      filter.$or = searchConditions;
    }

    const [reviews, total, counts] = await Promise.all([
      Review.find(filter)
        .sort({ createdAt: -1 })
        .limit(500)
        .lean(),

      Review.countDocuments(filter),

      Review.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
    ]);

    const reviewerIds = [
      ...new Set(reviews.map((review) => review.userId).filter(Boolean)),
    ];

    const productIds = [
      ...new Set(reviews.map((review) => review.productId).filter(Boolean)),
    ];

    const [reviewers, products] = await Promise.all([
      reviewerIds.length
        ? getUsersCollection()
            .find(
              { _id: { $in: reviewerIds } },
              { projection: { name: 1, email: 1, image: 1 } }
            )
            .toArray()
        : [],

      productIds.length
        ? Product.find({
            _id: {
              $in: productIds.filter((id) =>
                mongoose.Types.ObjectId.isValid(id)
              ),
            },
          })
            .select("name thumbnail category")
            .lean()
        : [],
    ]);

    const reviewerMap = new Map(
      reviewers.map((user: any) => [
        String(user._id),
        {
          id: String(user._id),
          name: user.name || "PixelMart Customer",
          email: user.email || "",
          image: user.image || "",
        },
      ])
    );

    const productMap = new Map(
      products.map((product: any) => [
        String(product._id),
        {
          id: String(product._id),
          name: product.name,
          thumbnail: product.thumbnail,
          category: product.category,
        },
      ])
    );

    const data = reviews.map((review) => ({
      ...review,
      _id: String(review._id),
      reviewer: reviewerMap.get(review.userId) || {
        id: review.userId,
        name: "PixelMart Customer",
        email: "",
        image: "",
      },
      product: productMap.get(review.productId) || {
        id: review.productId,
        name: "Deleted product",
        thumbnail: "",
        category: "",
      },
    }));

    const summary = {
      total: await Review.countDocuments(),
      published: 0,
      hidden: 0,
    };

    for (const item of counts) {
      if (item._id === "published") summary.published = item.count;
      if (item._id === "hidden") summary.hidden = item.count;
    }

    res.status(200).json({
      success: true,
      data,
      total,
      summary,
    });
  } catch (error) {
    console.error("Admin review list error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to retrieve reviews.",
    });
  }
};

// PATCH /api/admin/reviews/:id/hide
export const hideAdminReview = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    const reason = String(req.body.reason || "").trim();

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid review ID.",
      });
      return;
    }

    if (!reason || reason.length > 1000) {
      res.status(400).json({
        success: false,
        message: "A moderation reason of 1–1000 characters is required.",
      });
      return;
    }

    const review = await Review.findById(id);

    if (!review) {
      res.status(404).json({
        success: false,
        message: "Review not found.",
      });
      return;
    }

    if (review.status === "hidden") {
      res.status(409).json({
        success: false,
        message: "This review is already hidden.",
      });
      return;
    }

    review.status = "hidden";
    review.moderationReason = reason;
    review.moderatedBy = req.user?.id || "";
    review.moderatedAt = new Date();

    await review.save();
    await refreshProductRating(review.productId);

    res.status(200).json({
      success: true,
      message: "Review hidden successfully.",
    });
  } catch (error) {
    console.error("Hide review error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to hide review.",
    });
  }
};