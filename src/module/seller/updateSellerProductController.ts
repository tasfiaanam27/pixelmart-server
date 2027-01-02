import type { Request, Response } from "express";
import mongoose from "mongoose";
import Product from "../product/Product.js";
import {
    uploadToR2,
    getR2SignedUrl,
    deleteFromR2,
} from "../../services/r2Storage.js";

type UploadedFiles = {
    [fieldname: string]: Express.Multer.File[];
};

const getSellerId = (req: Request): string | null => {
    const user = req.user;

    if (!user?.id || user.role?.toLowerCase() !== "seller") {
        return null;
    }

    return user.id;
};

const parseList = (value: unknown): string[] => {
    if (Array.isArray(value)) {
        return value.map(String).map((item) => item.trim()).filter(Boolean);
    }

    if (typeof value !== "string" || !value.trim()) return [];

    try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) {
            return parsed.map(String).map((item) => item.trim()).filter(Boolean);
        }
    } catch {
        // Support comma-separated form values.
    }

    return value.split(",").map((item) => item.trim()).filter(Boolean);
};

const signMedia = async (value: string): Promise<string> => {
    if (!value) return "";
    if (/^https?:\/\//i.test(value)) return value;

    try {
        return await getR2SignedUrl(value);
    } catch {
        return "";
    }
};

export const updateMySellerProduct = async (
    req: Request,
    res: Response
): Promise<void> => {
    const uploadedKeys: string[] = [];
    const oldKeysToDelete: string[] = [];

    try {
        const sellerId = getSellerId(req);

        if (!sellerId) {
            res.status(403).json({
                success: false,
                message: "Only Sellers can update products.",
            });
            return;
        }

        const productId = String(req.params.id || "");

        if (!mongoose.Types.ObjectId.isValid(productId)) {
            res.status(400).json({
                success: false,
                message: "Invalid product ID.",
            });
            return;
        }

        const product = await Product.findOne({
            _id: productId,
            sellerId,
        }).select("+digitalFileKey");

        if (!product) {
            res.status(404).json({
                success: false,
                message: "Product not found or you do not own this product.",
            });
            return;
        }

        const name = String(req.body.name ?? "").trim();
        const shortDescription = String(
            req.body.shortDescription ?? ""
        ).trim();
        const description = String(req.body.description ?? "").trim();
        const category = String(req.body.category ?? "").trim();
        const price = Number(req.body.price);

        const discountValue = String(req.body.discountPrice ?? "").trim();
        const discountPrice =
            discountValue === "" ? undefined : Number(discountValue);

        const tags = parseList(req.body.tags);
        const software = parseList(req.body.software);

        if (!name || name.length > 150) {
            res.status(400).json({
                success: false,
                message: "Product name is required and must be 150 characters or fewer.",
            });
            return;
        }

        if (!shortDescription || shortDescription.length > 300) {
            res.status(400).json({
                success: false,
                message: "Short description is required and must be 300 characters or fewer.",
            });
            return;
        }

        if (!description || description.length > 10000) {
            res.status(400).json({
                success: false,
                message: "Description is required and must be 10000 characters or fewer.",
            });
            return;
        }

        if (!category) {
            res.status(400).json({
                success: false,
                message: "Please select a product category.",
            });
            return;
        }

        if (!Number.isFinite(price) || price < 0) {
            res.status(400).json({
                success: false,
                message: "Please enter a valid product price.",
            });
            return;
        }

        if (
            discountPrice !== undefined &&
            (!Number.isFinite(discountPrice) ||
                discountPrice < 0 ||
                discountPrice >= price)
        ) {
            res.status(400).json({
                success: false,
                message: "Discount price must be lower than the regular price.",
            });
            return;
        }

        const files = (req.files || {}) as UploadedFiles;
        const thumbnailFile = files.thumbnail?.[0];
        const imageFiles = files.images || [];
        const digitalFile = files.digitalFile?.[0];

        if ((product.images?.length || 0) + imageFiles.length > 5) {
            res.status(400).json({
                success: false,
                message: "A product can have a maximum of 5 preview images.",
            });
            return;
        }

        let newThumbnailKey: string | undefined;
        const newImageKeys: string[] = [];
        let newDigitalFileKey: string | undefined;

        if (thumbnailFile) {
            newThumbnailKey = await uploadToR2(
                thumbnailFile,
                "thumbnails"
            );
            uploadedKeys.push(newThumbnailKey);
        }

        for (const image of imageFiles) {
            const key = await uploadToR2(image, "previews");
            uploadedKeys.push(key);
            newImageKeys.push(key);
        }

        if (digitalFile) {
            newDigitalFileKey = await uploadToR2(
                digitalFile,
                "digital-products"
            );
            uploadedKeys.push(newDigitalFileKey);
        }

        if (newThumbnailKey && product.thumbnail) {
            oldKeysToDelete.push(product.thumbnail);
        }

        if (newDigitalFileKey && product.digitalFileKey) {
            oldKeysToDelete.push(product.digitalFileKey);
        }

        // Only update seller-editable fields.
        product.name = name;
        product.shortDescription = shortDescription;
        product.description = description;
        product.category = category;
        product.price = price;
        product.discountPrice = discountPrice;
        product.tags = tags;
        product.software = software;

        if (newThumbnailKey) {
            product.thumbnail = newThumbnailKey;
        }

        if (newImageKeys.length) {
            product.images = [...(product.images || []), ...newImageKeys];
        }

        if (newDigitalFileKey && digitalFile) {
            product.digitalFileKey = newDigitalFileKey;
            product.digitalFileName = digitalFile.originalname;
            product.digitalFileSize = digitalFile.size;
            product.digitalFileType =
                digitalFile.mimetype || "application/octet-stream";
        }

        // A seller cannot approve their own product.
        // Any seller edit requires admin review again.
        product.status = "pending";
        product.rejectionReason = undefined;

        await product.save();

        // Delete replaced R2 objects only after the database save succeeds.
        for (const key of oldKeysToDelete) {
            try {
                await deleteFromR2(key);
            } catch (deleteError) {
                console.error("Could not delete replaced R2 object:", deleteError);
            }
        }

        const responseProduct = product.toObject() as Record<string, any>;

        delete responseProduct.digitalFileKey;

        responseProduct.thumbnail = await signMedia(product.thumbnail);
        responseProduct.images = await Promise.all(
            (product.images || []).map((image: string) => signMedia(image))
        );

        res.status(200).json({
            success: true,
            message: "Product updated successfully and submitted for admin review.",
            data: responseProduct,
        });
    } catch (error) {
        // Clean up newly uploaded files if the update fails.
        for (const key of uploadedKeys) {
            try {
                await deleteFromR2(key);
            } catch (deleteError) {
                console.error("R2 cleanup error:", deleteError);
            }
        }

        console.error("Update seller product error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to update product.",
        });
    }
};