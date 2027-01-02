import type { Request, Response } from "express";
import { ObjectId, type Document } from "mongodb";
import { database } from "../../lib/auth.js";

interface UserRecord extends Document {
  _id: string | ObjectId;
  name?: string;
  email?: string;
  image?: string;
  phone?: string;
  bio?: string;
  role?: string;
  banned?: boolean;
  updatedAt?: Date;
}

const getUsersCollection = () =>
  database.collection<UserRecord>("user");

const isBuyer = (req: Request): boolean =>
  req.user?.role?.toLowerCase() === "buyer";

// Support both string IDs and MongoDB ObjectIds.
const getUserIdQuery = (id: string) => {
  const ids: (string | ObjectId)[] = [id];

  if (ObjectId.isValid(id)) {
    const objectId = new ObjectId(id);

    if (objectId.toString() === id) {
      ids.push(objectId);
    }
  }

  return { _id: { $in: ids } };
};

const formatProfile = (user: UserRecord, fallbackRole?: string) => ({
  name: user.name || "",
  email: user.email || "",
  image: user.image || "",
  phone: user.phone || "",
  bio: user.bio || "",
  role: user.role || fallbackRole || "buyer",
  status: user.banned ? "Blocked" : "Active",
});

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

    const user = await getUsersCollection().findOne(
      getUserIdQuery(req.user.id)
    );

    if (!user) {
      console.error("Profile not found:", {
        userId: req.user.id,
        database: database.databaseName,
        collection: "user",
      });

      res.status(404).json({
        success: false,
        message: "User profile not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Profile retrieved successfully.",
      data: formatProfile(user, req.user.role),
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

    const user = await getUsersCollection().findOneAndUpdate(
      getUserIdQuery(req.user.id),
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

    if (!user) {
      res.status(404).json({
        success: false,
        message: "User profile not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      data: formatProfile(user, req.user.role),
    });
  } catch (error) {
    console.error("Update profile error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update profile.",
    });
  }
};
