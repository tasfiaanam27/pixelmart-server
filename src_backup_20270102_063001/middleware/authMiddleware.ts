import type { Request, Response, NextFunction } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { ObjectId } from "mongodb";
import { auth, database } from "../lib/auth.js";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      session?: {
        id: string;
        userId: string;
      };
    }
  }
}

function userIdQuery(id: string) {
  const conditions: Record<string, unknown>[] = [
    { _id: id },
    { id },
  ];

  if (ObjectId.isValid(id)) {
    conditions.push({ _id: new ObjectId(id) });
  }

  return { $or: conditions };
}

function isCurrentlyBlocked(user: any): boolean {
  if (!user?.banned) return false;

  if (!user.banExpires) return true;

  const expiry = new Date(user.banExpires).getTime();

  return !Number.isNaN(expiry) && expiry > Date.now();
}

export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const sessionData = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!sessionData?.user || !sessionData?.session) {
      res.status(401).json({
        success: false,
        message: "Authentication required. Please log in.",
      });
      return;
    }

    const userId = sessionData.user.id;

    // Always check the latest account status in MongoDB.
    const userRecord = await database
      .collection("user")
      .findOne(userIdQuery(userId));

    if (userRecord && isCurrentlyBlocked(userRecord)) {
      res.status(403).json({
        success: false,
        code: "ACCOUNT_BLOCKED",
        message:
          "Your account has been blocked. Please contact PixelMart support.",
      });
      return;
    }

    req.user = {
      id: userId,
      email: sessionData.user.email,
      name: sessionData.user.name,
      role: sessionData.user.role || "buyer",
    };

    req.session = {
      id: sessionData.session.id,
      userId: sessionData.session.userId,
    };

    next();
  } catch (error) {
    console.error("Authentication middleware error:", error);

    res.status(401).json({
      success: false,
      message: "Invalid or expired session.",
    });
  }
};

export const authorize = (...allowedRoles: string[]) => {
  return (
    req: Request,
    res: Response,
    next: NextFunction
  ): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        message: "You do not have permission to perform this action.",
      });
      return;
    }

    next();
  };
};