import * as couponService from "../../service/couponService.js";

export const validateCoupon = (req, res) =>
  couponService.validateCoupon(
    res,
    req.body.code,
    req.body.subtotal,
    req.user.id,
  );

export const getCouponList = (req, res) =>
  couponService.listUserCoupons(res, req.user.id);