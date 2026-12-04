import * as couponService from "../../service/couponService.js";

export const getCoupons = (req, res) => couponService.listCoupons(res);
export const createCoupon = (req, res) =>
  couponService.createNewCoupon(res, req.body);
export const updateCoupon = (req, res) =>
  couponService.updateExistingCoupon(res, req.params.id, req.body);
export const deleteCoupon = (req, res) =>
  couponService.removeCoupon(res, req.params.id);
export const assignCoupon = (req, res) =>
  couponService.assignCouponToUser(
    res,
    req.params.id,
    req.body.user_id,
    req.user.id,
  );
export const bulkAssignCoupon = (req, res) =>
  couponService.assignCouponToAudience(
    res,
    req.params.id,
    req.body,
    req.user.id,
  );
export const getCouponAssignments = (req, res) =>
  couponService.listCouponAssignments(
    res,
    req.params.id,
    req.query,
  );
export const unassignCoupon = (req, res) =>
  couponService.unassignCouponFromUser(
    res,
    req.params.id,
    req.params.userId,
  );
export const validateCoupon = (req, res) =>
  couponService.validateCoupon(
    res,
    req.body.code,
    req.body.subtotal,
    req.user.id,
  );
export const getCouponList = (req, res) =>
  couponService.listUserCoupons(res, req.user.id);
