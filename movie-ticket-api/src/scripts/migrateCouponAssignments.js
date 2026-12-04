import dotenv from "dotenv";
import mongoose from "mongoose";
import connect from "../config/DB.js";
import Coupons from "../model/couponModel.js";
import FavoriteUsers from "../model/favoriteUserModel.js";
import CouponAssignments from "../model/couponAssignmentModel.js";

dotenv.config();

const migrateCouponAssignments = async () => {
  await connect();
  await CouponAssignments.init();
  const cursor = FavoriteUsers.collection
    .find(
      { coupons: { $exists: true, $type: "array", $ne: [] } },
      { projection: { user_id: 1, coupons: 1 } },
    )
    .batchSize(500);

  let migratedProfiles = 0;
  let migratedAssignments = 0;
  for await (const profile of cursor) {
    const referencedCouponIds = [...new Set(profile.coupons.map(String))].map(
      (couponId) => new mongoose.Types.ObjectId(couponId),
    );
    const couponIds = await Coupons.distinct("_id", {
      _id: { $in: referencedCouponIds },
    });
    if (couponIds.length) {
      const operations = couponIds.map((couponId) => ({
        updateOne: {
          filter: { couponId, userId: profile.user_id },
          update: {
            $set: { status: "active", revokedAt: null },
            $setOnInsert: {
              couponId,
              userId: profile.user_id,
              source: "admin",
              assignedAt: new Date(),
            },
          },
          upsert: true,
        },
      }));
      await CouponAssignments.bulkWrite(operations, { ordered: false });
    }

    await FavoriteUsers.collection.updateOne(
      { _id: profile._id },
      { $unset: { coupons: "" } },
    );
    migratedProfiles += 1;
    migratedAssignments += couponIds.length;
  }

  await FavoriteUsers.collection.updateMany(
    { coupons: { $exists: true } },
    { $unset: { coupons: "" } },
  );
  const indexes = await FavoriteUsers.collection.indexes();
  if (indexes.some((index) => index.name === "coupons_1"))
    await FavoriteUsers.collection.dropIndex("coupons_1");

  console.log(
    `Migrated ${migratedAssignments} coupon assignments from ${migratedProfiles} favorite profiles`,
  );
};

try {
  await migrateCouponAssignments();
} catch (error) {
  console.error("Coupon assignment migration failed", error);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
