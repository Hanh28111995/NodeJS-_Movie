import dotenv from "dotenv";
import mongoose from "mongoose";
import connect from "../config/DB.js";
import Coupons from "../model/couponModel.js";

dotenv.config();

const migrateRedeemedCouponVisibility = async () => {
  await connect();
  const result = await Coupons.updateMany(
    { code: /^POINTS-/ },
    { $set: { isPublic: false } },
  );

  console.log(
    `Marked ${result.modifiedCount} redeemed coupons as private`,
  );
};

try {
  await migrateRedeemedCouponVisibility();
} catch (error) {
  console.error("Redeemed coupon visibility migration failed", error);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
