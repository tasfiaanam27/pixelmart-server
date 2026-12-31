import type { Request, Response } from "express";
import mongoose from "mongoose";
import type { Document } from "mongodb";
import Product from "../models/Product.js";
import Review from "../models/Review.js";

interface UserRecord extends Document {
  _id: string;  
  name?: string;
  email?: string;
  image?: string;
  role?: string;
}

const getUsersCollection = () => {
  if (!mongoose.connection.db) {
    throw new Error("MongoDB is not connected.");
  }

  return mongoose.connection.db.collection<UserRecord>("user");
};

const getSellerDetails = async (
  sellerIds: string[]
): Promise<Map<string, UserRecord>> => {
  if (sellerIds.length === 0) {
    return new Map();
  }

  const users = await getUsersCollection()
    .find({
      _id: { $in: sellerIds },
      role: "seller",
    })
    .toArray();

  return new Map(users.map((user) => [String(user._id), user]));
};

const attachSeller = async (products: any[]) => {
  const sellerIds = [
    ...new Set(products.map((product) => String(product.sellerId))),
  ];

  const sellers = await getSellerDetails(sellerIds);

  return products.map((product) => {
    const seller = sellers.get(String(product.sellerId));

    return {
      ...product,
      seller: seller
        ? {
            id: String(seller._id),
            name: seller.name || "Creator",
            image: seller.image || "",
          }
        : {
            id: String(product.sellerId),
            name: "Creator",
            image: "",
          },
    };
  });
};

export const getHomepageData = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const [featuredRaw, trendingRaw, creatorProducts, reviewsRaw] =
      await Promise.all([
        Product.find({ status: "approved" })
          .sort({ isFeatured: -1, publishedAt: -1, createdAt: -1 })
          .limit(6)
          .lean(),

        Product.find({ status: "approved" })
          .sort({ totalSales: -1, createdAt: -1 })
          .limit(4)
          .lean(),

        Product.aggregate([
          { $match: { status: "approved" } },
          {
            $group: {
              _id: "$sellerId",
              publishedProductCount: { $sum: 1 },
              totalSales: { $sum: "$totalSales" },
            },
          },
          { $sort: { publishedProductCount: -1, totalSales: -1 } },
          { $limit: 6 },
        ]),

        Review.find({ status: "published" })
          .sort({ createdAt: -1 })
          .limit(4)
          .lean(),
      ]);

    const featuredProducts = await attachSeller(featuredRaw);
    const trendingProducts = await attachSeller(trendingRaw);

    const creatorIds = creatorProducts.map((creator) => String(creator._id));
    const creators = await getSellerDetails(creatorIds);

    const featuredCreators = creatorProducts.map((creator) => {
      const seller = creators.get(String(creator._id));

      return {
        id: String(creator._id),
        name: seller?.name || "Creator",
        image: seller?.image || "",
        publishedProductCount: creator.publishedProductCount,
      };
    });

    const reviewProductIds = [
      ...new Set(reviewsRaw.map((review) => String(review.productId))),
    ];

    const reviewProducts = reviewProductIds.length
      ? await Product.find({
          _id: { $in: reviewProductIds },
          status: "approved",
        })
          .select("name thumbnail")
          .lean()
      : [];

    const productMap = new Map(
      reviewProducts.map((product) => [String(product._id), product])
    );

    const reviewerIds = [
      ...new Set(reviewsRaw.map((review) => String(review.userId))),
    ];

    const reviewerUsers = reviewerIds.length
      ? await getUsersCollection()
          .find({
            _id: { $in: reviewerIds },
          })
          .toArray()
      : [];

    const reviewerMap = new Map(
      reviewerUsers.map((user) => [String(user._id), user])
    );

    const customerReviews = reviewsRaw
      .filter((review) => productMap.has(String(review.productId)))
      .map((review) => {
        const reviewer = reviewerMap.get(String(review.userId));
        const product = productMap.get(String(review.productId));

        return {
          id: String(review._id),
          reviewer: {
            id: String(review.userId),
            name: reviewer?.name || "Customer",
            image: reviewer?.image || "",
          },
          rating: review.rating,
          comment: review.comment,
          product: {
            id: String(product?._id),
            name: product?.name || "",
            thumbnail: product?.thumbnail || "",
          },
          createdAt: review.createdAt,
        };
      });

    res.status(200).json({
      success: true,
      data: {
        featuredProducts,
        trendingProducts,
        featuredCreators,
        customerReviews,
      },
    });
  } catch (error) {
    console.error("Homepage data error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to load homepage data.",
    });
  }
};
