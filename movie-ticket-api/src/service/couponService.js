import * as couponRepository from "../repository/couponRepository.js";
import * as favoriteRepository from "../repository/favoriteRepository.js";
import * as favoriteService from "./favoriteService.js";
import User from "../model/userModel.js";
import { sendError, sendServerError, sendSuccess } from "../helper/client.js";
import { releaseCouponHold } from "./couponHoldService.js";
import { nanoid } from "nanoid";
import mongoose from "mongoose";

const POINTS_TO_VND_RATE = 1000;
const REDEEMED_COUPON_VALIDITY_DAYS = 30;

const ensureUserExists = async (userId) => {
  if (!mongoose.isValidObjectId(userId)) return false;
  return Boolean(await User.exists({ _id: userId }));
};

const parseNumericValue = (val) => {
  if (val === null || val === undefined || val === "") return NaN;
  if (typeof val === "number") return Number.isFinite(val) ? val : NaN;
  if (typeof val === "string") {
    const cleaned = val.replace(/[^\d.-]/g, "").trim();
    if (!cleaned || cleaned === "-" || cleaned === ".") return NaN;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : NaN;
  }
  return NaN;
};

const isValidNumber = (val) => !Number.isNaN(parseNumericValue(val));

export const calculateDiscount = async (code, subtotal, userId) => {
  if (!code) return 0;

  const normalizedCode = String(code).trim();
  const coupon = await couponRepository.getCouponByCode(normalizedCode);
  if (!coupon) throw new Error("COUPON_NOT_FOUND");

  const now = new Date();
  if (
    (coupon.startDate && now < new Date(coupon.startDate)) ||
    (coupon.endDate && now > new Date(coupon.endDate))
  ) {
    throw new Error("COUPON_EXPIRED");
  }

  if (coupon.usedCount >= coupon.totalQuantity) {
    throw new Error("COUPON_USED_UP");
  }

  const couponOwners = await favoriteRepository.getCouponOwners(coupon._id);
  if (
    couponOwners.length > 0 &&
    !couponOwners.some((owner) => String(owner.user_id) === String(userId))
  ) {
    throw new Error("COUPON_OWNER_MISMATCH");
  }

  const cleanSubtotal = parseNumericValue(subtotal);
  if (Number.isNaN(cleanSubtotal) || cleanSubtotal < 0) {
    throw new Error("INVALID_SUBTOTAL");
  }

  const minSubtotal = isValidNumber(coupon.minSubtotal)
    ? parseNumericValue(coupon.minSubtotal)
    : 0;
  if (cleanSubtotal < minSubtotal) {
    throw new Error("COUPON_MIN_SUBTOTAL");
  }

  const discountValue = parseNumericValue(coupon.discountValue);
  let discountAmount;
  if (coupon.discountType === "percentage") {
    discountAmount = (cleanSubtotal * discountValue) / 100;
  } else if (coupon.discountType === "fixed") {
    discountAmount = discountValue;
  } else {
    throw new Error("INVALID_DISCOUNT_TYPE");
  }

  if (isValidNumber(coupon.maxDiscount)) {
    discountAmount = Math.min(
      discountAmount,
      parseNumericValue(coupon.maxDiscount),
    );
  }

  const clampedDiscount = Math.min(Math.max(0, discountAmount), cleanSubtotal);
  return Math.round(clampedDiscount);
};

export const validateCoupon = async (
  res,
  code,
  subtotal,
  userId,
) => {
  try {
    const discount = await calculateDiscount(code, subtotal, userId);
    return sendSuccess(res, "Mã giảm giá hợp lệ", { code, discount });
  } catch (err) {
    const errorMessages = {
      COUPON_NOT_FOUND: "Mã không tồn tại",
      COUPON_EXPIRED: "Mã đã hết hạn",
      COUPON_USED_UP: "Mã đã hết lượt sử dụng",
      COUPON_OWNER_MISMATCH: "Mã giảm giá không thuộc về bạn",
      COUPON_MIN_SUBTOTAL: "Đơn hàng chưa đạt giá trị tối thiểu để dùng mã",
      INVALID_SUBTOTAL: "Giá trị đơn hàng không hợp lệ",
      INVALID_DISCOUNT_TYPE: "Loại giảm giá không hợp lệ",
    };
    return sendError(res, errorMessages[err.message] || "Lỗi xử lý mã", 400);
  }
};

export const consumeCoupon = async (code, userId) => {
  if (!code) return;
  const coupon = await couponRepository.getCouponByCode(code);
  if (!coupon) return;
  await couponRepository.incrementUsedCount(coupon._id);
  await releaseCouponHold(code, userId); // giải phóng sau cùng
};

export const releaseCouponHoldOnly = async (code, userId) => {
  if (!code) return;
  await releaseCouponHold(code, userId); // Không tăng usedCount khi thất bại/hủy[cite: 5]
};

// ---- Admin CRUD ----
export const listCoupons = async (res) => {
  try {
    const coupons = await couponRepository.getAllCoupons();
    return sendSuccess(res, "Lấy danh sách mã giảm giá thành công", coupons);
  } catch {
    return sendServerError(res);
  }
};

export const listUserCoupons = async (res, userId) => {
  try {
    const coupons = await couponRepository.getCouponsByOwnerId(userId);
    return sendSuccess(res, "Lấy danh sách mã giảm giá thành công", coupons);
  } catch {
    return sendServerError(res);
  }
};

export const createNewCoupon = async (res, data) => {
  let coupon;
  try {
    if (new Date(data.endDate) <= new Date(data.startDate))
      return sendError(res, "endDate phải sau startDate", 400);
    const { owner_id: ownerId, ...couponData } = data;
    if (ownerId && !(await ensureUserExists(ownerId)))
      return sendError(res, "Không tìm thấy người dùng được phân bổ coupon", 404);
    coupon = await couponRepository.createCoupon(couponData);
    if (ownerId) await favoriteRepository.addCoupon(ownerId, coupon._id);
    return sendSuccess(res, "Tạo mã giảm giá thành công", coupon);
  } catch (error) {
    if (coupon) {
      try {
        await favoriteRepository.removeCoupon(coupon._id);
        await couponRepository.deleteCoupon(coupon._id);
      } catch (cleanupError) {
        console.error("Could not remove coupon after creation failure", cleanupError);
      }
    }
    console.error("Could not create coupon", error);
    return sendServerError(res);
  }
};

export const updateExistingCoupon = async (res, id, data) => {
  try {
    const currentCoupon = await couponRepository
      .getAllCoupons()
      .then((list) => list.find((c) => c._id.toString() === id));
    if (!currentCoupon) return sendError(res, "Không tìm thấy mã", 404);

    if (
      data.code &&
      data.code.toUpperCase() !== currentCoupon.code &&
      currentCoupon.usedCount > 0
    ) {
      return sendError(
        res,
        "Chỉ được đổi code khi mã chưa được sử dụng lần nào (usedCount === 0)",
        400,
      );
    }

    const updatedStartDate = data.startDate ?? currentCoupon.startDate;
    const updatedEndDate = data.endDate ?? currentCoupon.endDate;
    if (new Date(updatedEndDate) <= new Date(updatedStartDate))
      return sendError(res, "endDate phải sau startDate", 400);

    const shouldUpdateOwner = Object.prototype.hasOwnProperty.call(
      data,
      "owner_id",
    );
    const { owner_id: ownerId, ...couponData } = data;
    if (shouldUpdateOwner && ownerId && !(await ensureUserExists(ownerId)))
      return sendError(res, "Không tìm thấy người dùng được phân bổ coupon", 404);
    const coupon = Object.keys(couponData).length
      ? await couponRepository.updateCoupon(id, couponData)
      : currentCoupon;
    if (shouldUpdateOwner) {
      if (ownerId) {
        await favoriteRepository.addCoupon(ownerId, currentCoupon._id);
        await favoriteRepository.removeCouponFromOtherUsers(
          ownerId,
          currentCoupon._id,
        );
      } else {
        await favoriteRepository.removeCoupon(currentCoupon._id);
      }
    }
    return sendSuccess(res, "Cập nhật thành công", coupon);
  } catch {
    return sendServerError(res);
  }
};

export const assignCouponToUser = async (res, couponId, userId) => {
  try {
    const coupon = await couponRepository.getCouponById(couponId);
    if (!coupon) return sendError(res, "Không tìm thấy mã giảm giá", 404);
    if (!(await ensureUserExists(userId)))
      return sendError(res, "Không tìm thấy người dùng", 404);

    await favoriteRepository.addCoupon(userId, coupon._id);
    await favoriteRepository.removeCouponFromOtherUsers(userId, coupon._id);
    return sendSuccess(res, "Phân bổ coupon thành công", {
      couponId: coupon._id,
      assignedUserId: userId,
    });
  } catch {
    return sendServerError(res);
  }
};

export const unassignCouponFromUser = async (res, couponId, userId) => {
  try {
    const coupon = await couponRepository.getCouponById(couponId);
    if (!coupon) return sendError(res, "Không tìm thấy mã giảm giá", 404);
    if (!(await ensureUserExists(userId)))
      return sendError(res, "Không tìm thấy người dùng", 404);
    await favoriteRepository.removeCouponFromUser(userId, coupon._id);
    return sendSuccess(res, "Hủy phân bổ coupon thành công", {
      couponId: coupon._id,
      userId,
    });
  } catch {
    return sendServerError(res);
  }
};

export const redeemPointsForCoupon = async (res, userId, points) => {
  if (!Number.isSafeInteger(points) || points <= 0)
    return sendError(res, "Số điểm đổi phải là số nguyên dương", 400);

  const discountValue = points * POINTS_TO_VND_RATE;
  if (!Number.isSafeInteger(discountValue))
    return sendError(res, "Số điểm đổi vượt quá giới hạn", 400);

  const startDate = new Date();
  const endDate = new Date(
    startDate.getTime() + REDEEMED_COUPON_VALIDITY_DAYS * 24 * 60 * 60 * 1000,
  );
  let coupon;
  let pointsSpent = false;

  try {
    coupon = await couponRepository.createCoupon({
      code: `POINTS-${nanoid(10).toUpperCase()}`,
      discountType: "fixed",
      discountValue,
      maxDiscount: discountValue,
      minSubtotal: 0,
      totalQuantity: 1,
      usedCount: 0,
      startDate,
      endDate,
    });

    const profile = await favoriteRepository.redeemPoints(userId, points);
    if (!profile) {
      await couponRepository.deleteCoupon(coupon._id);
      coupon = null;
      return sendError(res, "Bạn không có đủ điểm để đổi coupon", 400);
    }
    pointsSpent = true;

    await favoriteService.refreshMembershipLevel(
      userId,
      profile.loyaltyPoints,
    );
    await favoriteRepository.addCoupon(userId, coupon._id);
    return sendSuccess(res, "Đổi điểm thành coupon thành công", {
      coupon,
      pointsSpent: points,
      remainingPoints: profile.loyaltyPoints,
    });
  } catch (error) {
    if (pointsSpent) {
      try {
        const refundedProfile = await favoriteRepository.addPoints(
          userId,
          points,
        );
        if (refundedProfile)
          await favoriteService.refreshMembershipLevel(
            userId,
            refundedProfile.loyaltyPoints,
          );
        else
          console.error("Could not refund points after coupon redemption failure");
      } catch (refundError) {
        console.error("Could not refund points after coupon redemption failure", refundError);
      }
    }
    if (coupon) {
      try {
        await favoriteRepository.removeCoupon(coupon._id);
        await couponRepository.deleteCoupon(coupon._id);
      } catch (cleanupError) {
        console.error("Could not remove coupon after redemption failure", cleanupError);
      }
    }
    console.error("Could not redeem points for coupon", error);
    return sendServerError(res);
  }
};

export const removeCoupon = async (res, id) => {
  try {
    await couponRepository.deleteCoupon(id);
    await favoriteRepository.removeCoupon(id);
    return sendSuccess(res, "Xóa mã giảm giá thành công", null);
  } catch {
    return sendServerError(res);
  }
};
