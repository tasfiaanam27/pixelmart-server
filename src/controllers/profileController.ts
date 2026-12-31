import type { Request, Response } from "express";
import mongoose from "mongoose";

interface UserRecord {
  _id: string;
  name?: string;
  email?: string;
  image?: string;
  phone?: string;
  bio?: string;
  role?: string;
  banned?: boolean;
}

const getUsersCollection = () => {
  const db = mongoose.connection.db;

  if (!db) {
    throw new Error("Database connection is not available.");
  }

  return db.collection<UserRecord>("user");
};

const isBuyer = (req: Request): boolean =>
  req.user?.role?.toLowerCase() === "buyer";

export const getMyProfile = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    if (!req.user || !isBuyer(req)) {
      res.status(403).json({
        success: false,
        message: "Only Buyers can access this profile.",
      });
      return;
    }

    const user = await getUsersCollection().findOne({
      _id: req.user.id,
    });

    if (!user) {
      res.status(404).json({
        success: false,
        message: "User profile not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Profile retrieved successfully.",
      data: {
        name: user.name || "",
        email: user.email || "",
        image: user.image || "",
        phone: user.phone || "",
        bio: user.bio || "",
        role: user.role || req.user.role,
        status: user.banned ? "Blocked" : "Active",
      },
    });
  } catch (error) {
    console.error("Get profile error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to retrieve profile.",
    });
  }
};

export const updateMyProfile = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    if (!req.user || !isBuyer(req)) {
      res.status(403).json({
        success: false,
        message: "Only Buyers can update this profile.",
      });
      return;
    }

    const name = String(req.body.name || "").trim();
    const phone = String(req.body.phone || "").trim();
    const bio = String(req.body.bio || "").trim();
    const image = String(req.body.imageUrl || "").trim();

    if (!name || name.length > 100) {
      res.status(400).json({
        success: false,
        message: "Name is required and cannot exceed 100 characters.",
      });
      return;
    }

    if (phone.length > 30) {
      res.status(400).json({
        success: false,
        message: "Phone number cannot exceed 30 characters.",
      });
      return;
    }

    if (bio.length > 500) {
      res.status(400).json({
        success: false,
        message: "Bio cannot exceed 500 characters.",
      });
      return;
    }

    if (image) {
      try {
        const parsed = new URL(image);
        if (!["http:", "https:"].includes(parsed.protocol)) {
          throw new Error("Invalid image URL");
        }
      } catch {
        res.status(400).json({
          success: false,
          message: "Please provide a valid HTTP or HTTPS image URL.",
        });
        return;
      }
    }

    const users = getUsersCollection();

    const result = await users.findOneAndUpdate(
      { _id: req.user.id },
      {
        $set: {
          name,
          phone,
          bio,
          image,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" }
    );

    if (!result) {
      res.status(404).json({
        success: false,
        message: "User profile not found.",
      });
      return;
    }

    const user = result;

    res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      data: {
        name: user.name || "",
        email: user.email || "",
        image: user.image || "",
        phone: user.phone || "",
        bio: user.bio || "",
        role: user.role || req.user.role,
        status: user.banned ? "Blocked" : "Active",
      },
    });
  } catch (error) {
    console.error("Update profile error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update profile.",
    });
  }
};
