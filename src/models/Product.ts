import mongoose, { Schema, Document } from "mongoose";

export type ProductStatus = "pending" | "approved" | "rejected";

export interface IProduct extends Document {
    name: string;
    shortDescription: string;
    description: string;
    category: string;
    tags: string[];
    software: string[];
    assetType: string;

    thumbnail: string;
    images: string[];

    digitalFileKey: string;
    digitalFileName: string;
    digitalFileSize: number;
    digitalFileType: string;

    price: number;
    discountPrice?: number;

    sellerId: string;

    status: ProductStatus;
    rejectionReason?: string;

    isFeatured: boolean;
    totalSales: number;
    averageRating: number;
    reviewCount: number;

    createdAt: Date;
    updatedAt: Date;
    publishedAt?: Date;
}

const productSchema = new Schema<IProduct>(
    {
        name: {
            type: String,
            required: [true, "Product name is required."],
            trim: true,
            maxlength: 150,
        },

        shortDescription: {
            type: String,
            required: [true, "Short description is required."],
            trim: true,
            maxlength: 250,
        },

        description: {
            type: String,
            required: [true, "Product description is required."],
            trim: true,
        },

        category: {
            type: String,
            required: [true, "Product category is required."],
            trim: true,
            index: true,
        },

        tags: {
            type: [String],
            default: [],
        },

        software: {
            type: [String],
            default: [],
        },

        assetType: {
            type: String,
            required: [true, "Asset type is required."],
            trim: true,
            index: true,
        },

        thumbnail: {
            type: String,
            required: [true, "Product thumbnail is required."],
        },

        images: {
            type: [String],
            default: [],
        },

        // Cloudflare R2 object key.
        // Excluded from normal queries for security.
        digitalFileKey: {
            type: String,
            required: true,
            select: false,
        },

        digitalFileName: {
            type: String,
            required: true,
            trim: true,
        },

        digitalFileSize: {
            type: Number,
            required: true,
            min: 0,
        },

        digitalFileType: {
            type: String,
            required: true,
            trim: true,
            lowercase: true,
        },

        price: {
            type: Number,
            required: [true, "Product price is required."],
            min: 0,
        },

        discountPrice: {
            type: Number,
            min: 0,
            validate: {
                validator: function (this: any, value: number | undefined) {
                    return value === undefined || value < this.price;
                },
                message: "Discount price must be lower than regular price.",
            },
        },

        // Better Auth user ID of the seller.
        sellerId: {
            type: String,
            required: true,
            index: true,
        },

        status: {
            type: String,
            enum: ["pending", "approved", "rejected"],
            default: "pending",
            index: true,
        },

        rejectionReason: {
            type: String,
            default: "",
            trim: true,
        },

        isFeatured: {
            type: Boolean,
            default: false,
        },

        totalSales: {
            type: Number,
            default: 0,
            min: 0,
        },

        averageRating: {
            type: Number,
            default: 0,
            min: 0,
            max: 5,
        },

        reviewCount: {
            type: Number,
            default: 0,
            min: 0,
        },

        publishedAt: {
            type: Date,
        },
    },
    {
        timestamps: true,
    },
);

// Product listing and filtering indexes.
productSchema.index({ status: 1, createdAt: -1 });
productSchema.index({ status: 1, category: 1 });
productSchema.index({ status: 1, assetType: 1 });
productSchema.index({ sellerId: 1, createdAt: -1 });
productSchema.index({ status: 1, totalSales: -1 });
productSchema.index({
    name: "text",
    description: "text",
    shortDescription: "text",
    tags: "text",
});

const Product =
    mongoose.models.Product ||
    mongoose.model<IProduct>("Product", productSchema);

export default Product;