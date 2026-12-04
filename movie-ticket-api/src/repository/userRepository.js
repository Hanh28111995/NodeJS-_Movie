import User from "../model/userModel.js";
import FavoriteUsers from "../model/favoriteUserModel.js";

class UserRepository {
  async countDocuments(filters = {}) {
    return await User.countDocuments(filters);
  }

  async findAll(filters = {}, options = {}) {
    const skip = options.skip || 0;
    const limit = options.limit || 8;
    return await User.find(filters)
      .select("-password")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();
  }

  async findById(id) {
    return await User.findById(id).select("-password").lean();
  }

  async findOne(query) {
    return await User.findOne(query);
  }

  async create(data) {
    const user = await User.create(data);
    try {
      await FavoriteUsers.create({ user_id: user._id });
    } catch (error) {
      try {
        await User.deleteOne({ _id: user._id });
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          "Could not create a favorite profile or roll back the user",
        );
      }
      throw error;
    }
    return user;
  }

  async updateById(id, updateData) {
    return await User.findByIdAndUpdate(id, updateData, { new: true })
      .select("-password")
      .lean();
  }

  async deleteById(id) {
    const deletedUser = await User.findByIdAndDelete(id);
    if (deletedUser) {
      await FavoriteUsers.deleteOne({ user_id: deletedUser._id });
    }
    return deletedUser;
  }
}

export default new UserRepository();