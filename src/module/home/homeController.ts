import type { Request, Response } from "express";
import mongoose from "mongoose";
import type { Document } from "mongodb";

import Product from "../product/Product.js";
import Review from "../review/Review.js";
import { getR2SignedUrl } from "../../services/r2Storage.js";

interface UserRecord extends Document {
  _id: string | mongoose.Types.ObjectId;
  name?: string;
  email?: string;
  image?: string;
  role?: string;
}

const getUsersCollection = () => {
  if (!mongoose.connection.db) {
    throw new Error("MongoDB is not connected.");
  }

  return mongoose.connection.db.collection("user");
};

// Match both string IDs and ObjectIds, following sellerProfileController.
const getUserFilter = (userId: string) => {
  const ids: (string | mongoose.Types.ObjectId)[] = [userId];

  if (mongoose.Types.ObjectId.isValid(userId)) {
    ids.push(new mongoose.Types.ObjectId(userId));
  }

  return {
    _id: { $in: ids },
  };
};

// Retrieve seller information from Better Auth.
const getSellerDetails = async (
  sellerIds: string[]
): Promise<Map<string, UserRecord>> => {
  if (sellerIds.length === 0) {
    return new Map<string, UserRecord>();
  }

  const allIds = sellerIds.flatMap((id) => {
    const ids: (string | mongoose.Types.ObjectId)[] = [id];

    if (mongoose.Types.ObjectId.isValid(id)) {
      ids.push(new mongoose.Types.ObjectId(id));
    }

    return ids;
  });

  const users = await getUsersCollection()
    .find({
      _id: { $in: allIds },
      role: { $regex: /^seller$/i },
    } as any)
    .toArray();

  const sellerMap = new Map<string, UserRecord>();

  users.forEach((user) => {
    sellerMap.set(String(user._id), user as unknown as UserRecord);
  });

  // Map both possible ID representations to the same seller.
  sellerIds.forEach((id) => {
    const seller = users.find(
      (user) => String(user._id) === id
    );

    if (seller) {
      sellerMap.set(id, seller as unknown as UserRecord);
    }
  });

  return sellerMap;
};

// Convert private R2 storage keys into temporary display URLs.
const getDisplayMediaUrl = async (
  value?: string
): Promise<string> => {
  if (!value || typeof value !== "string") {
    return "";
  }

  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  try {
    return await getR2SignedUrl(value, 3600);
  } catch (error) {
    console.error("Homepage media signing error:", error);
    return "";
  }
};

// Attach seller information and signed images to products.
const attachSeller = async (products: any[]) => {
  if (products.length === 0) {
    return [];
  }

  const sellerIds = [
    ...new Set(
      products.map((product) => String(product.sellerId))
    ),
  ];

  const sellers = await getSellerDetails(sellerIds);

  return Promise.all(
    products.map(async (product) => {
      const seller = sellers.get(String(product.sellerId));

      const [thumbnail, images] = await Promise.all([
        getDisplayMediaUrl(product.thumbnail),

        Promise.all(
          (Array.isArray(product.images) ? product.images : []).map(
            (image: string) => getDisplayMediaUrl(image)
          )
        ),
      ]);

      return {
        ...product,
        _id: String(product._id),
        thumbnail,
        images,

        seller: {
          id: String(seller?._id || product.sellerId),
          name: seller?.name || "PixelMart Seller",
          image: seller?.image || "",
        },
      };
    })
  );
};

// GET /api/home
export const getHomepageData = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const [
      featuredRaw,
      trendingRaw,
      creatorProducts,
      reviewsRaw,
    ] = await Promise.all([
      // Featured products.
      Product.find({
        status: "approved",
      })
        .sort({
          isFeatured: -1,
          publishedAt: -1,
          createdAt: -1,
        })
        .limit(6)
        .lean(),

      // Trending products.
      Product.find({
        status: "approved",
      })
        .sort({
          totalSales: -1,
          createdAt: -1,
        })
        .limit(4)
        .lean(),

      // Featured creators.
      Product.aggregate([
        {
          $match: {
            status: "approved",
          },
        },
        {
          $group: {
            _id: "$sellerId",
            publishedProductCount: {
              $sum: 1,
            },
            totalSales: {
              $sum: "$totalSales",
            },
          },
        },
        {
          $sort: {
            publishedProductCount: -1,
            totalSales: -1,
          },
        },
        {
          $limit: 6,
        },
      ]),

      // Latest published reviews.
      Review.find({
        status: "published",
      })
        .sort({
          createdAt: -1,
        })
        .limit(4)
        .lean(),
    ]);

    // Product images and seller details.
    const [featuredProducts, trendingProducts] =
      await Promise.all([
        attachSeller(featuredRaw),
        attachSeller(trendingRaw),
      ]);

    // Get creator details using the corrected ID matching.
    const creatorIds = [
      ...new Set(
        creatorProducts.map((creator) => String(creator._id))
      ),
    ];

    const creators = await getSellerDetails(creatorIds);

    const featuredCreators = creatorProducts.map((creator) => {
      const seller = creators.get(String(creator._id));

      return {
        id: String(seller?._id || creator._id),
        name: seller?.name || "PixelMart Seller",
        image: seller?.image || "",
        publishedProductCount: creator.publishedProductCount,
      };
    });

    // Retrieve products associated with reviews.
    const reviewProductIds = [
      ...new Set(
        reviewsRaw.map((review) => String(review.productId))
      ),
    ];

    const reviewProducts = reviewProductIds.length
      ? await Product.find({
          _id: {
            $in: reviewProductIds,
          },
          status: "approved",
        })
          .select("name thumbnail")
          .lean()
      : [];

    const productMap = new Map(
      reviewProducts.map((product) => [
        String(product._id),
        product,
      ])
    );

    // Retrieve reviewer information.
    const reviewerIds = [
      ...new Set(
        reviewsRaw.map((review) => String(review.userId))
      ),
    ];

    const reviewerUsers = reviewerIds.length
      ? await getUsersCollection()
          .find({
            _id: {
              $in: reviewerIds,
            },
          } as any)
          .toArray()
      : [];

    const reviewerMap = new Map<string, UserRecord>();

    reviewerUsers.forEach((user) => {
      reviewerMap.set(
        String(user._id),
        user as unknown as UserRecord
      );
    });

    const customerReviews = await Promise.all(
      reviewsRaw
        .filter((review) =>
          productMap.has(String(review.productId))
        )
        .map(async (review) => {
          const reviewer = reviewerMap.get(
            String(review.userId)
          );

          const product = productMap.get(
            String(review.productId)
          );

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
              thumbnail: await getDisplayMediaUrl(
                product?.thumbnail
              ),
            },

            createdAt: review.createdAt,
          };
        })
    );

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