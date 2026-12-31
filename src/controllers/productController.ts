import type { Request, Response } from "express";
import mongoose from "mongoose";
import Product from "../models/Product.js";

interface BetterAuthUser {
  _id: string;
  name?: string;
  email?: string;
  image?: string;
  role?: string;
}

const getQueryString = (value: unknown): string => {
  return typeof value === "string" ? value.trim() : "";
};

const getPositiveNumber = (
  value: unknown,
  fallback: number
): number => {
  const parsed = Number(value);

  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : fallback;
};

const getOptionalNumber = (
  value: unknown
): number | undefined => {
  if (typeof value !== "string" || value.trim() === "") {
    return undefined;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : undefined;
};

const escapeRegex = (value: string): string => {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

/**
 * Attach Better Auth seller information to products.
 */
const attachSellerDetails = async (products: any[]) => {
  if (products.length === 0) {
    return [];
  }

  const db = mongoose.connection.db;

  if (!db) {
    throw new Error("Database connection is not available.");
  }

  const sellerIds = [
    ...new Set(
      products
        .map((product) => String(product.sellerId))
        .filter(Boolean)
    ),
  ];

  const usersCollection =
    db.collection<BetterAuthUser>("user");

  const sellers = await usersCollection
    .find({
      _id: { $in: sellerIds },
    })
    .project({
      _id: 1,
      name: 1,
      image: 1,
    })
    .toArray();

  const sellerMap = new Map(
    sellers.map((seller) => [
      String(seller._id),
      {
        id: String(seller._id),
        name: seller.name || "PixelMart Seller",
        image: seller.image || "",
      },
    ])
  );

  return products.map((product) => ({
    ...product,
    _id: String(product._id),
    seller:
      sellerMap.get(String(product.sellerId)) || {
        id: String(product.sellerId),
        name: "PixelMart Seller",
        image: "",
      },
  }));
};

/**
 * GET /api/products
 *
 * Public product listing.
 *
 * Supports:
 * - Search by product name, description and tags
 * - Category filtering
 * - Minimum and maximum price
 * - Minimum rating
 * - File type filtering
 * - Price low to high
 * - Price high to low
 * - Recently added
 * - Best selling / most popular
 * - Pagination
 *
 * Only approved products are returned.
 */
export const getProducts = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const search = getQueryString(req.query.q);
    const category = getQueryString(req.query.category);
    const fileType = getQueryString(req.query.fileType);

    const sortOption =
      getQueryString(req.query.sort) || "newest";

    const minPrice = getOptionalNumber(req.query.minPrice);
    const maxPrice = getOptionalNumber(req.query.maxPrice);
    const minRating = getOptionalNumber(req.query.minRating);

    const page = Math.max(
      1,
      Math.floor(getPositiveNumber(req.query.page, 1))
    );

    const limit = Math.min(
      48,
      Math.max(
        1,
        Math.floor(getPositiveNumber(req.query.limit, 12))
      )
    );

    // Validate price range.
    if (
      minPrice !== undefined &&
      maxPrice !== undefined &&
      minPrice > maxPrice
    ) {
      res.status(400).json({
        success: false,
        message:
          "Minimum price cannot be greater than maximum price.",
      });
      return;
    }

    // Validate rating.
    if (
      minRating !== undefined &&
      (minRating < 0 || minRating > 5)
    ) {
      res.status(400).json({
        success: false,
        message: "Rating must be between 0 and 5.",
      });
      return;
    }

    // Public users can only see approved products.
    const filter: Record<string, any> = {
      status: "approved",
    };

    // Search product name, description and tags.
    if (search) {
      const searchRegex = new RegExp(
        escapeRegex(search),
        "i"
      );

      filter.$or = [
        { name: searchRegex },
        { description: searchRegex },
        { tags: searchRegex },
      ];
    }

    // Category filter.
    if (category) {
      filter.category = category;
    }

    // Price range filter.
    if (
      minPrice !== undefined ||
      maxPrice !== undefined
    ) {
      const priceFilter: Record<string, number> = {};

      if (minPrice !== undefined) {
        priceFilter.$gte = minPrice;
      }

      if (maxPrice !== undefined) {
        priceFilter.$lte = maxPrice;
      }

      filter.price = priceFilter;
    }

    // Minimum rating filter.
    if (minRating !== undefined) {
      filter.averageRating = {
        $gte: minRating,
      };
    }

    // File type filter maps to the Product model's assetType.
    if (fileType) {
      filter.assetType = fileType;
    }

    // Sorting options.
    let sort: Record<string, 1 | -1>;

    switch (sortOption) {
      case "price_asc":
        sort = {
          price: 1,
          createdAt: -1,
        };
        break;

      case "price_desc":
        sort = {
          price: -1,
          createdAt: -1,
        };
        break;

      case "best-selling":
        sort = {
          totalSales: -1,
          createdAt: -1,
        };
        break;

      case "newest":
      default:
        sort = {
          createdAt: -1,
        };
        break;
    }

    // Fetch products, total count and available filter options.
    const [
      products,
      total,
      categories,
      fileTypes,
    ] = await Promise.all([
      Product.find(filter)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      Product.countDocuments(filter),

      Product.distinct("category", {
        status: "approved",
      }),

      Product.distinct("assetType", {
        status: "approved",
      }),
    ]);

    // Attach seller details.
    const productsWithSellers =
      await attachSellerDetails(products);

    res.status(200).json({
      success: true,

      data: productsWithSellers,

      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },

      filters: {
        categories: categories
          .filter(
            (item): item is string =>
              typeof item === "string"
          )
          .sort((a, b) => a.localeCompare(b)),

        fileTypes: fileTypes
          .filter(
            (item): item is string =>
              typeof item === "string"
          )
          .sort((a, b) => a.localeCompare(b)),
      },
    });
  } catch (error) {
    console.error("Get products error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to load products.",
    });
  }
};

/**
 * GET /api/products/:id
 *
 * Public product details.
 * Only approved products can be viewed publicly.
 */
export const getProductById = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    // Convert Express route parameter to a string.
    // This fixes the string | string[] TypeScript error.
    const id = String(req.params.id ?? "");

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid product ID.",
      });
      return;
    }

    const product = await Product.findOne({
      _id: id,
      status: "approved",
    }).lean();

    if (!product) {
      res.status(404).json({
        success: false,
        message: "Product not found.",
      });
      return;
    }

    const [productWithSeller] =
      await attachSellerDetails([product]);

    res.status(200).json({
      success: true,
      data: productWithSeller,
    });
  } catch (error) {
    console.error("Get product details error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to load product details.",
    });
  }
};
