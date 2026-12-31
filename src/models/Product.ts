import mongoose, { Schema, Document } from "mongoose";

export type ProductStatus = "pending" | "approved" | "rejected";

export interface IProduct extends Document {
  name: string;
  description: string;
  category: string;
  tags: string[];
  software: string[];
  assetType: string;
  thumbnail: string;
  images: string[];
  price: number;
  discountPrice?: number;
  sellerId: string;
  status: ProductStatus;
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
    name: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true, index: true },
    tags: [{ type: String, trim: true, lowercase: true }],
    software: [{ type: String, trim: true }],
    assetType: { type: String, required: true, trim: true },
    thumbnail: { type: String, required: true, trim: true },
    images: [{ type: String, trim: true }],
    price: { type: Number, required: true, min: 0 },
    discountPrice: { type: Number, min: 0 },
    sellerId: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      required: true,
      index: true,
    },
    isFeatured: { type: Boolean, default: false, index: true },
    totalSales: { type: Number, default: 0, min: 0, index: true },
    averageRating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
    publishedAt: { type: Date },
  },
  { timestamps: true }
);

productSchema.index({ status: 1, isFeatured: 1, createdAt: -1 });
productSchema.index({ status: 1, totalSales: -1 });
productSchema.index({
  name: "text",
  description: "text",
  tags: "text",
});

const Product =
  mongoose.models.Product ||
  mongoose.model<IProduct>("Product", productSchema);

export default Product;