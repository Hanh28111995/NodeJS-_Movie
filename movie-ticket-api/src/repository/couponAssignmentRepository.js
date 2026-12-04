import mongoose from "mongoose";
import CouponAssignments from "../model/couponAssignmentModel.js";
import FavoriteUsers from "../model/favoriteUserModel.js";
import User from "../model/userModel.js";

const BULK_WRITE_SIZE = 500;

export const isAllowedForUser = async (
  couponId,
  userId,
  { isPublic = true } = {},
) => {
  const [hasAssignments, assignedToUser, hasLegacyAssignments, legacyForUser] =
    await Promise.all([
      CouponAssignments.exists({ couponId }),
      CouponAssignments.exists({ couponId, userId, status: "active" }),
      FavoriteUsers.collection.findOne(
        { coupons: couponId },
        { projection: { _id: 1 } },
      ),
      FavoriteUsers.collection.findOne(
        { coupons: couponId, user_id: new mongoose.Types.ObjectId(userId) },
        { projection: { _id: 1 } },
      ),
    ]);

  if (!hasAssignments && !hasLegacyAssignments)
    return isPublic;
  return Boolean(assignedToUser || legacyForUser);
};

export const removeLegacyAssignmentsForCoupon = (couponId) =>
  FavoriteUsers.collection.updateMany(
    { coupons: couponId },
    { $pull: { coupons: couponId } },
  );

export const removeLegacyAssignmentFromUser = (couponId, userId) =>
  FavoriteUsers.collection.updateOne(
    { user_id: new mongoose.Types.ObjectId(userId) },
    { $pull: { coupons: couponId } },
  );

export const assignToUser = (couponId, userId, assignedBy, source = "admin") =>
  CouponAssignments.updateOne(
    { couponId, userId },
    {
      $set: { status: "active", revokedAt: null, assignedBy, source },
      $setOnInsert: { couponId, userId, assignedAt: new Date() },
    },
    { upsert: true },
  );

export const unassignFromUser = (couponId, userId) =>
  CouponAssignments.updateOne(
    { couponId, userId, status: "active" },
    { $set: { status: "revoked", revokedAt: new Date() } },
  );

export const deleteAssignmentsForCoupon = (couponId) =>
  CouponAssignments.deleteMany({ couponId });

export const getCouponAssignments = (couponId, options = {}) =>
  CouponAssignments.find({ couponId, status: "active" })
    .sort({ createdAt: -1 })
    .skip(options.skip ?? 0)
    .limit(options.limit ?? 50)
    .populate("userId", "username email userphone")
    .lean();

export const countCouponAssignments = (couponId) =>
  CouponAssignments.countDocuments({ couponId, status: "active" });

export const bulkAssignToAudience = async ({
  couponId,
  audience,
  membershipLevel,
  assignedBy,
}) => {
  let cursor;
  if (audience === "all_customers") {
    cursor = User.find({ role: "customer" })
      .select("_id")
      .lean()
      .cursor({ batchSize: BULK_WRITE_SIZE });
  } else {
    cursor = User.aggregate([
      { $match: { role: "customer" } },
      {
        $lookup: {
          from: FavoriteUsers.collection.name,
          localField: "_id",
          foreignField: "user_id",
          as: "favoriteProfile",
        },
      },
      { $unwind: "$favoriteProfile" },
      { $match: { "favoriteProfile.membershipLevel": membershipLevel } },
      { $project: { _id: 1 } },
    ]).cursor({ batchSize: BULK_WRITE_SIZE });
  }

  let targetedCount = 0;
  let assignedCount = 0;
  let batch = [];

  const flush = async () => {
    if (!batch.length) return;
    const activeUserIds = await CouponAssignments.distinct("userId", {
      couponId,
      status: "active",
      userId: { $in: batch },
    });
    assignedCount += batch.length - activeUserIds.length;
    const operations = batch.map((userId) => ({
      updateOne: {
        filter: { couponId, userId },
        update: {
          $set: {
            status: "active",
            revokedAt: null,
            assignedBy,
            source: "bulk",
          },
          $setOnInsert: { couponId, userId, assignedAt: new Date() },
        },
        upsert: true,
      },
    }));
    await CouponAssignments.bulkWrite(operations, {
      ordered: false,
    });
    batch = [];
  };

  for await (const user of cursor) {
    targetedCount += 1;
    batch.push(user._id);
    if (batch.length >= BULK_WRITE_SIZE) await flush();
  }
  await flush();

  return {
    targetedCount,
    assignedCount,
    alreadyAssignedCount: targetedCount - assignedCount,
  };
};
