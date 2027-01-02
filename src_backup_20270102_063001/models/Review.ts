import mongoose, { Schema, Document } from "mongoose";

export type ReviewStatus = "published" | "hidden";

export interface IReview extends Document {
  productId: string;
  userId: string;
  rating: number;
  comment: string;
  status: ReviewStatus;
  createdAt: Date;
  updatedAt: Date;
}

const reviewSchema = new Schema<IReview>(
  {
    productId: {
      type: String,
      required: true,
      index: true,
    },
    userId: {
      type: String,
      required: true,
      index: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    comment: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    status: {
      type: String,
      enum: ["published", "hidden"],
      default: "published",
      required: true,
      index: true,
    },
  },
  { timestamps: true }
);

reviewSchema.index({ status: 1, createdAt: -1 });
reviewSchema.index({ productId: 1, status: 1 });

const Review =
  mongoose.models.Review ||
  mongoose.model<IReview>("Review", reviewSchema);

export default Review;