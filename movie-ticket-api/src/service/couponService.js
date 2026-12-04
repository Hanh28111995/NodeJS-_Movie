import * as couponRepository from "../repository/couponRepository.js";
import * as couponAssignmentRepository from "../repository/couponAssignmentRepository.js";
import User from "../model/userModel.js";
import { sendError, sendServerError, sendSuccess } from "../helper/client.js";
import { releaseCouponHold } from "./couponHoldService.js";
import mongoose from "mongoose";

const ensureUserExists = async (userId) => {
  if (!mongoose.isValidObjectId(userId)) return false;
  return Boolean(await User.exists({ _id: userId, role: "customer" }));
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

  const isAllowed = await couponAssignmentRepository.isAllowedForUser(
    coupon._id,
    userId,
    { isPublic: coupon.isPublic },
  );
  if (!isAllowed) {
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

export const listCouponAssignments = async (res, couponId, query = {}) => {
  try {
    if (!mongoose.isValidObjectId(couponId))
      return sendError(res, "ID coupon không hợp lệ", 400);
    const coupon = await couponRepository.getCouponById(couponId);
    if (!coupon) return sendError(res, "Không tìm thấy mã giảm giá", 404);

    const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
    const [assignments, total] = await Promise.all([
      couponAssignmentRepository.getCouponAssignments(coupon._id, {
        skip: (page - 1) * limit,
        limit,
      }),
      couponAssignmentRepository.countCouponAssignments(coupon._id),
    ]);

    return sendSuccess(res, "Lấy danh sách phân bổ coupon thành công", {
      assignments,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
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
    if (ownerId)
      await couponAssignmentRepository.assignToUser(
        coupon._id,
        ownerId,
        null,
      );
    return sendSuccess(res, "Tạo mã giảm giá thành công", coupon);
  } catch (error) {
    if (coupon) {
      try {
        await couponAssignmentRepository.deleteAssignmentsForCoupon(coupon._id);
        await couponAssignmentRepository.removeLegacyAssignmentsForCoupon(
          coupon._id,
        );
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
        await couponAssignmentRepository.deleteAssignmentsForCoupon(
          currentCoupon._id,
        );
        await couponAssignmentRepository.removeLegacyAssignmentsForCoupon(
          currentCoupon._id,
        );
        await couponAssignmentRepository.assignToUser(
          currentCoupon._id,
          ownerId,
          null,
        );
      } else {
        await couponAssignmentRepository.deleteAssignmentsForCoupon(
          currentCoupon._id,
        );
        await couponAssignmentRepository.removeLegacyAssignmentsForCoupon(
          currentCoupon._id,
        );
      }
    }
    return sendSuccess(res, "Cập nhật thành công", coupon);
  } catch {
    return sendServerError(res);
  }
};

export const assignCouponToUser = async (
  res,
  couponId,
  userId,
  assignedBy,
) => {
  try {
    const coupon = await couponRepository.getCouponById(couponId);
    if (!coupon) return sendError(res, "Không tìm thấy mã giảm giá", 404);
    if (!(await ensureUserExists(userId)))
      return sendError(res, "Không tìm thấy người dùng", 404);

    await couponAssignmentRepository.assignToUser(
      coupon._id,
      userId,
      assignedBy,
    );
    return sendSuccess(res, "Phân bổ coupon thành công", {
      couponId: coupon._id,
      assignedUserId: userId,
    });
  } catch {
    return sendServerError(res);
  }
};

export const assignCouponToAudience = async (
  res,
  couponId,
  audienceData,
  assignedBy,
) => {
  try {
    if (!mongoose.isValidObjectId(couponId))
      return sendError(res, "ID coupon không hợp lệ", 400);
    const coupon = await couponRepository.getCouponById(couponId);
    if (!coupon) return sendError(res, "Không tìm thấy mã giảm giá", 404);

    const { audience, membershipLevel } = audienceData ?? {};
    const levels = ["Bronze", "Silver", "Gold", "Platinum"];
    if (
      audience !== "all_customers" &&
      audience !== "membership_level"
    ) {
      return sendError(res, "Nhóm nhận coupon không hợp lệ", 400);
    }
    if (
      audience === "membership_level" &&
      !levels.includes(membershipLevel)
    ) {
      return sendError(res, "Hạng thành viên không hợp lệ", 400);
    }

    const result = await couponAssignmentRepository.bulkAssignToAudience({
      couponId: coupon._id,
      audience,
      membershipLevel,
      assignedBy,
    });
    return sendSuccess(res, "Phân bổ coupon hàng loạt thành công", {
      couponId: coupon._id,
      audience,
      ...(audience === "membership_level" ? { membershipLevel } : {}),
      ...result,
    });
  } catch (error) {
    console.error("Could not bulk assign coupon", error);
    return sendServerError(res);
  }
};

export const unassignCouponFromUser = async (res, couponId, userId) => {
  try {
    const coupon = await couponRepository.getCouponById(couponId);
    if (!coupon) return sendError(res, "Không tìm thấy mã giảm giá", 404);
    if (!(await ensureUserExists(userId)))
      return sendError(res, "Không tìm thấy người dùng", 404);
    await couponAssignmentRepository.unassignFromUser(coupon._id, userId);
    await couponAssignmentRepository.removeLegacyAssignmentFromUser(
      coupon._id,
      userId,
    );
    return sendSuccess(res, "Hủy phân bổ coupon thành công", {
      couponId: coupon._id,
      userId,
    });
  } catch {
    return sendServerError(res);
  }
};

export const removeCoupon = async (res, id) => {
  try {
    await couponRepository.deleteCoupon(id);
    await couponAssignmentRepository.deleteAssignmentsForCoupon(id);
    await couponAssignmentRepository.removeLegacyAssignmentsForCoupon(id);
    return sendSuccess(res, "Xóa mã giảm giá thành công", null);
  } catch {
    return sendServerError(res);
  }
};
