import type { Request, Response } from "express";
import mongoose from "mongoose";
import path from "node:path";

import Product from "../models/Product.js";
import {
    uploadToR2,
    getR2SignedUrl,
    deleteFromR2,
} from "../services/r2Storage.js";

import { PRODUCT_CATEGORIES } from "../constants/productCategories.js";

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
    fallback: number,
): number => {
    const parsed = Number(value);

    return Number.isFinite(parsed) && parsed > 0
        ? parsed
        : fallback;
};

const getOptionalNumber = (
    value: unknown,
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
 * Generate a temporary URL for private R2 media.
 * Existing absolute URLs are preserved for older products.
 */
const getDisplayMediaUrl = async (
    value: unknown,
): Promise<string> => {
    if (typeof value !== "string" || !value) {
        return "";
    }

    if (/^https?:\/\//i.test(value)) {
        return value;
    }

    return getR2SignedUrl(value, 3600);
};

/**
 * Attach signed media URLs to products.
 */
const attachProductMedia = async (products: any[]) => {
    return Promise.all(
        products.map(async (product) => {
            const [thumbnail, images] = await Promise.all([
                getDisplayMediaUrl(product.thumbnail),
                Promise.all(
                    (Array.isArray(product.images) ? product.images : []).map(
                        (image: unknown) => getDisplayMediaUrl(image),
                    ),
                ),
            ]);

            return {
                ...product,
                _id: String(product._id),
                thumbnail,
                images,
            };
        }),
    );
};

/**
 * Attach Better Auth seller information and signed media URLs.
 */
const attachSellerDetails = async (products: any[]) => {
    if (products.length === 0) {
        return [];
    }

    const [productsWithMedia, db] = await Promise.all([
        attachProductMedia(products),
        Promise.resolve(mongoose.connection.db),
    ]);

    if (!db) {
        throw new Error("Database connection is not available.");
    }

    const sellerIds = [
        ...new Set(
            products
                .map((product) => String(product.sellerId))
                .filter(Boolean),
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
        ]),
    );

    return productsWithMedia.map((product) => ({
        ...product,
        seller:
            sellerMap.get(String(product.sellerId)) || {
                id: String(product.sellerId),
                name: "PixelMart Seller",
                image: "",
            },
    }));
};

/**
 * Delete R2 objects uploaded during an unsuccessful request.
 */
const cleanupR2Files = async (keys: string[]): Promise<void> => {
    if (keys.length === 0) return;

    const results = await Promise.allSettled(
        keys.map((key) => deleteFromR2(key)),
    );

    results.forEach((result) => {
        if (result.status === "rejected") {
            console.error("R2 cleanup failed:", result.reason);
        }
    });
};

/**
 * GET /api/products/categories
 */
export const getProductCategories = async (
    req: Request,
    res: Response
): Promise<void> => {
    try {
        res.status(200).json({
            success: true,
            data: [...PRODUCT_CATEGORIES],
        });
    } catch (error) {
        console.error("Get product categories error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch product categories.",
        });
    }
};

/**
 * GET /api/products
 *
 * Public approved-product listing.
 */
export const getProducts = async (
    req: Request,
    res: Response,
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
            Math.floor(getPositiveNumber(req.query.page, 1)),
        );

        const limit = Math.min(
            48,
            Math.max(
                1,
                Math.floor(getPositiveNumber(req.query.limit, 12)),
            ),
        );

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

        const filter: Record<string, any> = {
            status: "approved",
        };

        if (search) {
            const searchRegex = new RegExp(
                escapeRegex(search),
                "i",
            );

            filter.$or = [
                { name: searchRegex },
                { description: searchRegex },
                { shortDescription: searchRegex },
                { tags: searchRegex },
            ];
        }

        if (category) {
            filter.category = category;
        }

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

        if (minRating !== undefined) {
            filter.averageRating = {
                $gte: minRating,
            };
        }

        if (fileType) {
            filter.assetType = fileType;
        }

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

        const [
            products,
            total,
            fileTypes,
        ] = await Promise.all([
            Product.find(filter)
                .sort(sort)
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),

            Product.countDocuments(filter),

            Product.distinct("assetType", {
                status: "approved",
            }),
        ]);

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
                categories: [...PRODUCT_CATEGORIES],

                fileTypes: fileTypes
                    .filter(
                        (item): item is string =>
                            typeof item === "string",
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
 * Public approved-product details.
 */
export const getProductById = async (
    req: Request,
    res: Response,
): Promise<void> => {
    try {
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

/**
 * POST /api/products/seller
 *
 * Authenticated seller product creation.
 * Files are uploaded directly to private Cloudflare R2.
 * All new products require admin approval.
 */
export const createSellerProduct = async (
    req: Request,
    res: Response,
): Promise<void> => {
    const files = (req.files || {}) as Record<
        string,
        Express.Multer.File[]
    >;

    const uploadedR2Keys: string[] = [];
    let productSaved = false;

    try {
        const user = req.user;
        const sellerId = user?.id;
        const sellerRole = user?.role?.toLowerCase();

        if (!user || !sellerId || sellerRole !== "seller") {
            res.status(403).json({
                success: false,
                message: "Only sellers can create products.",
            });
            return;
        }

        const thumbnail = files.thumbnail?.[0];
        const digitalFile = files.digitalFile?.[0];
        const images = files.images || [];

        const name = getQueryString(req.body.name);
        const shortDescription = getQueryString(
            req.body.shortDescription,
        );
        const description = getQueryString(req.body.description);
        const category = getQueryString(req.body.category);
        const assetType = getQueryString(req.body.assetType);

        const price = Number(req.body.price);

        const discountPrice =
            req.body.discountPrice === undefined ||
                req.body.discountPrice === ""
                ? undefined
                : Number(req.body.discountPrice);

        let tags: unknown;
        let software: unknown;

        try {
            tags = JSON.parse(req.body.tags || "[]");
            software = JSON.parse(req.body.software || "[]");
        } catch {
            res.status(400).json({
                success: false,
                message: "Invalid tags or software values.",
            });
            return;
        }

        if (
            !Array.isArray(tags) ||
            !Array.isArray(software) ||
            tags.some((tag) => typeof tag !== "string") ||
            software.some((item) => typeof item !== "string")
        ) {
            res.status(400).json({
                success: false,
                message: "Invalid tags or software values.",
            });
            return;
        }

        if (
            !name ||
            !shortDescription ||
            !description ||
            !category ||
            !assetType ||
            !thumbnail ||
            !digitalFile
        ) {
            res.status(400).json({
                success: false,
                message:
                    "Please complete all required fields and upload a thumbnail and digital product file.",
            });
            return;
        }

        if (
            name.length > 150 ||
            shortDescription.length > 250
        ) {
            res.status(400).json({
                success: false,
                message:
                    "Product name or short description exceeds its character limit.",
            });
            return;
        }

        if (!Number.isFinite(price) || price < 0) {
            res.status(400).json({
                success: false,
                message: "Enter a valid product price.",
            });
            return;
        }

        if (
            discountPrice !== undefined &&
            (
                !Number.isFinite(discountPrice) ||
                discountPrice < 0 ||
                discountPrice >= price
            )
        ) {
            res.status(400).json({
                success: false,
                message:
                    "Discount price must be lower than the regular price.",
            });
            return;
        }

        if (
            tags.length > 10 ||
            tags.some(
                (tag) =>
                    tag.trim().length === 0 ||
                    tag.length > 40,
            ) ||
            software.length > 10 ||
            software.some(
                (item) =>
                    item.trim().length === 0 ||
                    item.length > 60,
            )
        ) {
            res.status(400).json({
                success: false,
                message: "Tags or software values are invalid.",
            });
            return;
        }

        if (images.length > 5) {
            res.status(400).json({
                success: false,
                message:
                    "You can upload a maximum of five preview images.",
            });
            return;
        }

        // Only predefined active categories are accepted.
        const validCategory = PRODUCT_CATEGORIES.some(
            (item) =>
                item.toLowerCase() === category.trim().toLowerCase(),
        );

        if (!validCategory) {
            res.status(400).json({
                success: false,
                message: "Please select a valid product category.",
            });
            return;
        }

        // Upload files to private R2 storage.
        const thumbnailKey = await uploadToR2(
            thumbnail,
            "thumbnails",
        );
        uploadedR2Keys.push(thumbnailKey);

        const imageKeys: string[] = [];

        for (const image of images) {
            const imageKey = await uploadToR2(
                image,
                "previews",
            );

            imageKeys.push(imageKey);
            uploadedR2Keys.push(imageKey);
        }

        const digitalFileKey = await uploadToR2(
            digitalFile,
            "digital-products",
        );
        uploadedR2Keys.push(digitalFileKey);

        const digitalExtension = path
            .extname(digitalFile.originalname)
            .toLowerCase();

        const product = await Product.create({
            name,
            shortDescription,
            description,
            category,

            tags: tags.map((tag: string) =>
                tag.trim().toLowerCase(),
            ),

            software: software.map((item: string) =>
                item.trim(),
            ),

            assetType,

            // Store R2 object keys, not public URLs.
            thumbnail: thumbnailKey,
            images: imageKeys,

            price,

            ...(discountPrice !== undefined
                ? { discountPrice }
                : {}),

            sellerId,

            // Sellers cannot approve their own products.
            status: "pending",
            isFeatured: false,

            digitalFileKey,
            digitalFileName: path.basename(
                digitalFile.originalname,
            ),
            digitalFileSize: digitalFile.size,
            digitalFileType: digitalExtension,
        });

        productSaved = true;

        const thumbnailUrl = await getR2SignedUrl(
            thumbnailKey,
            3600,
        );

        res.status(201).json({
            success: true,
            message:
                "Product submitted successfully and is awaiting admin approval.",

            data: {
                _id: String(product._id),
                name: product.name,
                category: product.category,
                status: product.status,
                thumbnail: thumbnailUrl,
                price: product.price,
            },
        });
    } catch (error) {
        // Only remove uploaded objects if the database record
        // was not successfully created.
        if (!productSaved) {
            await cleanupR2Files(uploadedR2Keys);
        }

        console.error("Create seller product error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to create product.",
        });
    }
};