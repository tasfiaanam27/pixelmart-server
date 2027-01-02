import type { Request, Response } from "express";
import { ObjectId } from "mongodb";
import { fromNodeHeaders } from "better-auth/node";
import { auth, database } from "../../lib/auth.js";

const users = database.collection("user");
const sessions = database.collection("session");

const allowedRoles = ["admin", "seller", "buyer"] as const;
type AllowedRole = (typeof allowedRoles)[number];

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

function serializeUser(user: any) {
  return {
    id: String(user.id || user._id),
    name: user.name || "",
    email: user.email || "",
    role: user.role || "buyer",
    accountStatus: isCurrentlyBlocked(user) ? "blocked" : "active",
    createdAt: user.createdAt || null,
    image: user.image || null,
  };
}

async function getActiveAdminCount(): Promise<number> {
  const adminUsers = await users.find({ role: "admin" }).toArray();

  return adminUsers.filter((user) => !isCurrentlyBlocked(user)).length;
}

// GET /api/admin/users
export const getAdminUsers = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";

    const role =
      typeof req.query.role === "string" ? req.query.role : "all";

    const status =
      typeof req.query.status === "string" ? req.query.status : "all";

    const query: Record<string, any> = {};

    if (role !== "all") {
      if (!allowedRoles.includes(role as AllowedRole)) {
        res.status(400).json({
          success: false,
          message: "Invalid role filter.",
        });
        return;
      }

      query.role = role;
    }

    if (search) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const expression = new RegExp(escapedSearch, "i");

      query.$or = [
        { name: expression },
        { email: expression },
      ];
    }

    const records = await users
      .find(query, {
        projection: {
          name: 1,
          email: 1,
          role: 1,
          banned: 1,
          banReason: 1,
          banExpires: 1,
          createdAt: 1,
          image: 1,
        },
      })
      .sort({ createdAt: -1 })
      .limit(500)
      .toArray();

    let result = records.map(serializeUser);

    if (status === "blocked") {
      result = result.filter((user) => user.accountStatus === "blocked");
    } else if (status === "active") {
      result = result.filter((user) => user.accountStatus === "active");
    } else if (status !== "all") {
      res.status(400).json({
        success: false,
        message: "Invalid account status filter.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      count: result.length,
      users: result,
    });
  } catch (error) {
    console.error("Get Admin users error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve users.",
    });
  }
};

// GET /api/admin/users/:id
export const getAdminUserDetails = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = String(req.params.id);
    const user = await users.findOne(userIdQuery(id));

    if (!user) {
      res.status(404).json({
        success: false,
        message: "User not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      user: {
        ...serializeUser(user),
        banReason: user.banReason || null,
        banExpires: user.banExpires || null,
      },
    });
  } catch (error) {
    console.error("Get Admin user details error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve user details.",
    });
  }
};

// PATCH /api/admin/users/:id/role
export const changeAdminUserRole = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = String(req.params.id);
    const role = req.body.role as string;

    if (!allowedRoles.includes(role as AllowedRole)) {
      res.status(400).json({
        success: false,
        message: "Role must be Admin, Seller, or Buyer.",
      });
      return;
    }

    const targetUser = await users.findOne(userIdQuery(id));

    if (!targetUser) {
      res.status(404).json({
        success: false,
        message: "User not found.",
      });
      return;
    }

    const currentRole = targetUser.role || "buyer";

    if (currentRole === role) {
      res.status(200).json({
        success: true,
        message: "The user already has this role.",
      });
      return;
    }

    if (
      currentRole === "admin" &&
      role !== "admin" &&
      !isCurrentlyBlocked(targetUser)
    ) {
      const activeAdmins = await getActiveAdminCount();

      if (activeAdmins <= 1) {
        res.status(400).json({
          success: false,
          message: "The only active Admin account cannot be demoted.",
        });
        return;
      }
    }

    await auth.api.setRole({
      headers: fromNodeHeaders(req.headers),
      body: {
        userId: id,
        role: role as AllowedRole,
      },
    });

    res.status(200).json({
      success: true,
      message: `User role changed to ${role}.`,
    });
  } catch (error) {
    console.error("Change user role error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to change user role.",
    });
  }
};

// POST /api/admin/users/:id/block
export const blockAdminUser = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = String(req.params.id);
    const reason =
      typeof req.body.reason === "string" ? req.body.reason.trim() : "";

    if (!reason) {
      res.status(400).json({
        success: false,
        message: "A reason is required to block a user.",
      });
      return;
    }

    const targetUser = await users.findOne(userIdQuery(id));

    if (!targetUser) {
      res.status(404).json({
        success: false,
        message: "User not found.",
      });
      return;
    }

    if (id === req.user!.id) {
      res.status(400).json({
        success: false,
        message: "You cannot block your own Admin account.",
      });
      return;
    }

    if (
      targetUser.role === "admin" &&
      !isCurrentlyBlocked(targetUser)
    ) {
      const activeAdmins = await getActiveAdminCount();

      if (activeAdmins <= 1) {
        res.status(400).json({
          success: false,
          message: "The only active Admin account cannot be blocked.",
        });
        return;
      }
    }

    if (isCurrentlyBlocked(targetUser)) {
      res.status(409).json({
        success: false,
        message: "This account is already blocked.",
      });
      return;
    }

    await auth.api.banUser({
      headers: fromNodeHeaders(req.headers),
      body: {
        userId: id,
        banReason: reason,
      },
    });

    // Explicitly revoke existing sessions as an additional safeguard.
    await sessions.deleteMany({ userId: id });

    res.status(200).json({
      success: true,
      message: "User blocked and existing sessions revoked.",
    });
  } catch (error) {
    console.error("Block user error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to block user.",
    });
  }
};

// POST /api/admin/users/:id/unblock
export const unblockAdminUser = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = String(req.params.id);
    const targetUser = await users.findOne(userIdQuery(id));

    if (!targetUser) {
      res.status(404).json({
        success: false,
        message: "User not found.",
      });
      return;
    }

    if (!isCurrentlyBlocked(targetUser)) {
      res.status(409).json({
        success: false,
        message: "This account is not currently blocked.",
      });
      return;
    }

    await auth.api.unbanUser({
      headers: fromNodeHeaders(req.headers),
      body: { userId: id },
    });

    res.status(200).json({
      success: true,
      message: "User has been unblocked. They can sign in again.",
    });
  } catch (error) {
    console.error("Unblock user error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to unblock user.",
    });
  }
};