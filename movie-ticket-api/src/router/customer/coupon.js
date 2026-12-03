import { Router } from "express";
import * as couponController from "../../controller/customer/coupon.js";

const customerCouponRouter = Router();
customerCouponRouter.post("/validate", couponController.validateCoupon);
customerCouponRouter.get("/list", couponController.getCouponList);
export default customerCouponRouter;