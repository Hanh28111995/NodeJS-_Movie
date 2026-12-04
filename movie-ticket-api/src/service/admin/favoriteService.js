import mongoose from "mongoose";
import * as favoriteRepository from "../../repository/favoriteRepository.js";

const editableFields = new Set([
  "loyaltyPoints",
  "membershipLevel",
  "favoriteCinemas",
  "favoriteMovies",
  "cart",
]);

const tierOf = (points) =>
  points >= 10000
    ? "Platinum"
    : points >= 5000
      ? "Gold"
      : points >= 1000
        ? "Silver"
        : "Bronze";

const createError = (message, statusCode) =>
  Object.assign(new Error(message), { statusCode });

const validateObjectIdArray = (value, field) => {
  if (
    !Array.isArray(value) ||
    value.some((id) => !mongoose.isValidObjectId(id))
  ) {
    throw createError(`${field} must be an array of valid IDs`, 400);
  }
};

const validateCart = (cart) => {
  if (!Array.isArray(cart))
    throw createError("cart must be an array", 400);

  for (const item of cart) {
    if (!item || typeof item !== "object" || Array.isArray(item))
      throw createError("Each cart item must be an object", 400);

    const itemKeys = Object.keys(item);
    const hasTicket = Object.hasOwn(item, "ticket_id");
    const hasOrder = Object.hasOwn(item, "order_id");
    if (
      itemKeys.some((key) => !["ticket_id", "order_id"].includes(key)) ||
      hasTicket === hasOrder
    ) {
      throw createError(
        "Each cart item must contain exactly one of ticket_id or order_id",
        400,
      );
    }

    const itemId = hasTicket ? item.ticket_id : item.order_id;
    if (!mongoose.isValidObjectId(itemId))
      throw createError("Cart item ID is invalid", 400);
  }
};

export const getProfiles = async (query = {}) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;
  const [profiles, total] = await Promise.all([
    favoriteRepository.getAllProfiles({ skip, limit }),
    favoriteRepository.countProfiles(),
  ]);

  return {
    profiles,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getProfileByUserId = async (userId) => {
  if (!mongoose.isValidObjectId(userId))
    throw createError("Invalid user ID", 400);

  const profile = await favoriteRepository.getPopulatedProfileByUserId(userId);
  if (!profile) throw createError("Favorite profile not found", 404);
  return profile;
};

export const updateProfileByUserId = async (userId, data) => {
  if (!mongoose.isValidObjectId(userId))
    throw createError("Invalid user ID", 400);
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw createError("Request body must be an object", 400);

  const fields = Object.keys(data);
  const unsupportedFields = fields.filter((field) => !editableFields.has(field));
  if (unsupportedFields.length)
    throw createError(
      `Fields cannot be updated: ${unsupportedFields.join(", ")}`,
      400,
    );
  if (!fields.length) throw createError("No profile fields provided", 400);

  if (
    Object.hasOwn(data, "loyaltyPoints") &&
    (!Number.isSafeInteger(data.loyaltyPoints) || data.loyaltyPoints < 0)
  ) {
    throw createError("loyaltyPoints must be a non-negative integer", 400);
  }

  if (Object.hasOwn(data, "favoriteCinemas"))
    validateObjectIdArray(data.favoriteCinemas, "favoriteCinemas");
  if (Object.hasOwn(data, "favoriteMovies"))
    validateObjectIdArray(data.favoriteMovies, "favoriteMovies");
  if (Object.hasOwn(data, "cart")) validateCart(data.cart);

  const profileData = { ...data };
  if (
    Object.hasOwn(data, "loyaltyPoints") &&
    !Object.hasOwn(data, "membershipLevel")
  ) {
    profileData.membershipLevel = tierOf(data.loyaltyPoints);
  }

  const profile = await favoriteRepository.updateProfileByUserId(
    userId,
    profileData,
  );
  if (!profile) throw createError("Favorite profile not found", 404);

  return profile;
};
