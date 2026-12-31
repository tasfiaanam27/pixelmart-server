import type { Request, Response } from "express";
import mongoose from "mongoose";
import Product from "../models/Product.js";

interface UserRecord {
  _id: string;
  name?: string;
  email?: string;
  image?: string;
  role?: string;
}

interface ProductWithSeller {
  [key: string]: any;
  sellerId: string;
}

const getUsersCollection = () => {
  const db = mongoose.connection.db;

  if (!db) {
    throw new Error("Database connection is not available.");
  }

  return db.collection<UserRecord>("user");
};

const attachSellerDetails = async (products: ProductWithSeller[]) => {
  if (products.length === 0) {
    return [];
  }

  const sellerIds = [
    ...new Set(products.map((product) => product.sellerId).filter(Boolean)),
  ];

  const users = sellerIds.length
    ? await getUsersCollection()
        .find({
          _id: { $in: sellerIds },
          role: "seller",
        })
        .toArray()
    : [];

  const sellerMap = new Map(
    users.map((user) => [
      user._id,
      {
        id: user._id,
        name: user.name || "PixelMart Seller",
        image: user.image || "",
      },
    ])
  );

  return products.map((product) => ({
    ...product,
    seller: sellerMap.get(product.sellerId) || {
      id: product.sellerId,
      name: "PixelMart Seller",
      image: "",
    },
  }));
};

/**
 * GET /api/products
 * Public product listing with search, filters, sorting and pagination.
 */
export const getProducts = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 12, 1), 50);
    const skip = (page - 1) * limit;

    const filter: Record<string, any> = {
      status: "approved",
    };

    const search = String(req.query.q || req.query.search || "").trim();
    const category = String(req.query.category || "").trim();
    const software = String(req.query.software || "").trim();
    const assetType = String(req.query.assetType || "").trim();

    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
        { category: { $regex: search, $options: "i" } },
        { tags: { $regex: search, $options: "i" } },
        { software: { $regex: search, $options: "i" } },
        { assetType: { $regex: search, $options: "i" } },
      ];
    }

    if (category) {
      filter.category = category;
    }

    if (software) {
      filter.software = software;
    }

    if (assetType) {
      filter.assetType = assetType;
    }

    const sortOption = String(req.query.sort || "newest");

    const sortOptions: Record<string, Record<string, 1 | -1>> = {
      newest: { publishedAt: -1, createdAt: -1 },
      popular: { totalSales: -1, createdAt: -1 },
      "price-low": { price: 1 },
      "price-high": { price: -1 },
      rating: { averageRating: -1, reviewCount: -1 },
    };

    const sort = sortOptions[sortOption] || sortOptions.newest;

    const [productsRaw, total] = await Promise.all([
      Product.find(filter)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      Product.countDocuments(filter),
    ]);

    const products = await attachSellerDetails(
      productsRaw as unknown as ProductWithSeller[]
    );

    res.status(200).json({
      success: true,
      message: "Products retrieved successfully.",
      data: products,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPreviousPage: page > 1,
      },
    });
  } catch (error) {
    console.error("Get products error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve products.",
    });
  }
};

/**
 * GET /api/products/:id
 * Public details for one approved product.
 */
export const getProductById = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const productId = String(req.params.id || "");

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      res.status(400).json({
        success: false,
        message: "Invalid product ID.",
      });
      return;
    }

    const productRaw = await Product.findOne({
      _id: productId,
      status: "approved",
    }).lean();

    if (!productRaw) {
      res.status(404).json({
        success: false,
        message: "Product not found.",
      });
      return;
    }

    const [product] = await attachSellerDetails([
      productRaw as unknown as ProductWithSeller,
    ]);

    res.status(200).json({
      success: true,
      message: "Product retrieved successfully.",
      data: product,
    });
  } catch (error) {
    console.error("Get product details error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve product details.",
    });
  }
};

