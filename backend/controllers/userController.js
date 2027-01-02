const User = require('../models/User');
const AuditTrail = require('../models/AuditTrail');
const mongoSanitize = require('mongo-sanitize');

const USER_ROLES = Object.freeze([
  'individual_client',
  'organization_client',
  'trainer',
  'consultant',
  'project_manager',
  'technical_reviewer',
  'finance',
  'admin',
  'super_admin'
]);

const PRIVILEGED_ROLES = Object.freeze([
  'admin',
  'super_admin'
]);

const getRoles = user => [
  user?.role,
  ...(Array.isArray(user?.roles) ? user.roles : [])
].filter(Boolean);

const hasAnyRole = (user, roles) =>
  getRoles(user).some(role => roles.includes(role));

const isSuperAdministrator = user =>
  hasAnyRole(user, ['super_admin']);

const isPrivilegedUser = user =>
  hasAnyRole(user, PRIVILEGED_ROLES);

const hasInvalidRoles = roles =>
  Array.isArray(roles) &&
  roles.some(role => !USER_ROLES.includes(role));

const normalizeRoles = (role, roles = []) => {
  const normalized = Array.isArray(roles)
    ? roles.filter(item => USER_ROLES.includes(item))
    : [];

  if (role && USER_ROLES.includes(role)) {
    normalized.unshift(role);
  }

  return [...new Set(normalized)];
};

const pickAllowedFields = (source, fields) =>
  fields.reduce((result, field) => {
    if (Object.prototype.hasOwnProperty.call(source, field)) {
      result[field] = source[field];
    }
    return result;
  }, {});


// @desc    Get all users with filtering, sorting, and pagination
// @route   GET /api/users
// @access  Private/Admin
exports.getUsers = async (req, res, next) => {
  try {
    
    const {
      role,
      status,
      isActive,
      search,
      sort = '-createdAt',
      page = 1,
      limit = 10
    } = req.query;

    // Build query with sanitized inputs
    const query = {};
    
    // Validate and sanitize role
    const validRoles = USER_ROLES;

    // A user can hold several roles: match the main role or any other one.
    if (role && validRoles.includes(role)) {
      query.$and = [{ $or: [{ role }, { roles: role }] }];
    }
    
    // Validate and sanitize status
    const validStatuses = ['active', 'inactive', 'suspended'];
    if (status && validStatuses.includes(status)) {
      query.status = status;
    }
    
    if (isActive) {
      query.isActive = isActive === 'true';
    }
    
    // Sanitize search input and escape regex special characters
    if (search) {
      const sanitizedSearch = mongoSanitize(search);
      const escapedSearch = String(sanitizedSearch).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { name: { $regex: escapedSearch, $options: 'i' } },
        { email: { $regex: escapedSearch, $options: 'i' } }
      ];
    }

    // Validate sort parameter
    const validSortFields = ['createdAt', '-createdAt', 'name', '-name', 'email', '-email', 'role', '-role'];
    const sanitizedSort = validSortFields.includes(sort) ? sort : '-createdAt';

    // Execute query with pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const users = await User.find(query)
      .select('-password')
      .sort(sanitizedSort)
      .limit(parseInt(limit))
      .skip(skip);

    const total = await User.countDocuments(query);

    res.status(200).json({
      success: true,
      count: users.length,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / parseInt(limit)),
      data: users
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single user
// @route   GET /api/users/:id
// @access  Private/Admin
exports.getUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id).select('-password');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.status(200).json({
      success: true,
      data: user
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create user
// @route   POST /api/users
// @access  Private/Admin
exports.createUser = async (req, res, next) => {
  try {
    const sanitizedBody = mongoSanitize(req.body || {});

    const allowedFields = [
      'name',
      'email',
      'password',
      'role',
      'roles',
      'phone',
      'avatar',
      'dateOfBirth',
      'country',
      'language',
      'bio',
      'status',
      'isActive'
    ];

    const createData = pickAllowedFields(
      sanitizedBody,
      allowedFields
    );

    const requestedRole =
      createData.role || 'individual_client';

    if (!USER_ROLES.includes(requestedRole)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user role'
      });
    }

    if (
      createData.roles !== undefined &&
      !Array.isArray(createData.roles)
    ) {
      return res.status(400).json({
        success: false,
        message: 'User roles must be an array'
      });
    }

    if (hasInvalidRoles(createData.roles)) {
      return res.status(400).json({
        success: false,
        message: 'One or more user roles are invalid'
      });
    }

    const requestedRoles = normalizeRoles(
      requestedRole,
      createData.roles
    );

    if (
      !isSuperAdministrator(req.user) &&
      requestedRoles.some(role =>
        PRIVILEGED_ROLES.includes(role)
      )
    ) {
      return res.status(403).json({
        success: false,
        message:
          'Only a super administrator can assign administrative roles'
      });
    }

    createData.role = requestedRole;
    createData.roles = requestedRoles;

    const user = await User.create(createData);

    await AuditTrail.create({
      user: req.user._id,
      action: 'CREATE_USER',
      targetType: 'User',
      targetId: user._id,
      details: `Created user: ${user.email} with role: ${user.role}`,
      metadata: {
        assignedRole: user.role,
        assignedRoles: user.roles
      },
      ipAddress: req.ip
    });

    const safeUser = await User.findById(user._id)
      .select('-password');

    res.status(201).json({
      success: true,
      data: safeUser
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update user
// @route   PUT /api/users/:id
// @access  Private/Admin
exports.updateUser = async (req, res, next) => {
  try {
    const targetUser = await User.findById(req.params.id);

    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const actorIsSuperAdmin =
      isSuperAdministrator(req.user);

    const targetIsPrivileged =
      isPrivilegedUser(targetUser);

    const isSelf =
      String(req.user._id) === String(targetUser._id);

    if (!actorIsSuperAdmin && targetIsPrivileged) {
      return res.status(403).json({
        success: false,
        message:
          'Only a super administrator can modify an administrative account'
      });
    }

    const sanitizedBody = mongoSanitize(req.body || {});

    const allowedFields = [
      'name',
      'email',
      'phone',
      'avatar',
      'dateOfBirth',
      'country',
      'language',
      'bio',
      'role',
      'roles',
      'status',
      'isActive'
    ];

    const updates = pickAllowedFields(
      sanitizedBody,
      allowedFields
    );

    const protectedSelfFields = [
      'role',
      'roles',
      'status',
      'isActive'
    ];

    if (
      isSelf &&
      protectedSelfFields.some(field =>
        Object.prototype.hasOwnProperty.call(
          updates,
          field
        )
      )
    ) {
      return res.status(403).json({
        success: false,
        message:
          'You cannot change your own roles or account status'
      });
    }

    const requestedRole =
      updates.role !== undefined
        ? updates.role
        : targetUser.role;

    const requestedRoles =
      updates.roles !== undefined
        ? updates.roles
        : targetUser.roles;

    if (!USER_ROLES.includes(requestedRole)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user role'
      });
    }

    if (
      requestedRoles !== undefined &&
      !Array.isArray(requestedRoles)
    ) {
      return res.status(400).json({
        success: false,
        message: 'User roles must be an array'
      });
    }

    if (hasInvalidRoles(requestedRoles)) {
      return res.status(400).json({
        success: false,
        message: 'One or more user roles are invalid'
      });
    }

    const normalizedRoles = normalizeRoles(
      requestedRole,
      requestedRoles
    );

    if (
      !actorIsSuperAdmin &&
      normalizedRoles.some(role =>
        PRIVILEGED_ROLES.includes(role)
      )
    ) {
      return res.status(403).json({
        success: false,
        message:
          'Only a super administrator can assign administrative roles'
      });
    }

    const rolesAreChanging =
      updates.role !== undefined ||
      updates.roles !== undefined;

    if (rolesAreChanging) {
      const targetWasSuperAdmin =
        isSuperAdministrator(targetUser);

      const targetWillBeSuperAdmin =
        normalizedRoles.includes('super_admin');

      if (
        targetWasSuperAdmin &&
        !targetWillBeSuperAdmin &&
        targetUser.isActive &&
        targetUser.status === 'active'
      ) {
        const activeSuperAdminCount =
          await User.countDocuments({
            isActive: true,
            status: 'active',
            $or: [
              { role: 'super_admin' },
              { roles: 'super_admin' }
            ]
          });

        if (activeSuperAdminCount <= 1) {
          return res.status(403).json({
            success: false,
            message:
              'The last active super administrator cannot be demoted'
          });
        }
      }

      updates.role = requestedRole;
      updates.roles = normalizedRoles;
      updates.tokenVersion =
        (targetUser.tokenVersion || 0) + 1;
    }

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      {
        returnDocument: 'after',
        runValidators: true
      }
    ).select('-password');

    await AuditTrail.create({
      user: req.user._id,
      action: 'UPDATE_USER',
      targetType: 'User',
      targetId: user._id,
      details: `Updated user: ${user.email}`,
      metadata: {
        updatedFields: Object.keys(updates),
        resultingRole: user.role,
        resultingRoles: user.roles
      },
      ipAddress: req.ip
    });

    res.status(200).json({
      success: true,
      data: user
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete user
// @route   DELETE /api/users/:id
// @access  Private/Admin
exports.deleteUser = async (req, res, next) => {
  try {
    const targetUser = await User.findById(req.params.id);

    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const isSelf =
      String(req.user._id) === String(targetUser._id);

    if (isSelf) {
      return res.status(403).json({
        success: false,
        message: 'You cannot delete your own account'
      });
    }

    const actorIsSuperAdmin =
      isSuperAdministrator(req.user);

    const targetIsPrivileged =
      isPrivilegedUser(targetUser);

    if (!actorIsSuperAdmin && targetIsPrivileged) {
      return res.status(403).json({
        success: false,
        message:
          'Only a super administrator can delete an administrative account'
      });
    }

    const targetIsSuperAdmin =
      isSuperAdministrator(targetUser);

    if (targetIsSuperAdmin) {
      const activeSuperAdminCount =
        await User.countDocuments({
          isActive: true,
          status: 'active',
          $or: [
            { role: 'super_admin' },
            { roles: 'super_admin' }
          ]
        });

      if (activeSuperAdminCount <= 1) {
        return res.status(403).json({
          success: false,
          message:
            'The last active super administrator cannot be deleted'
        });
      }
    }

    await targetUser.deleteOne();

    await AuditTrail.create({
      user: req.user._id,
      action: 'DELETE_USER',
      targetType: 'User',
      targetId: targetUser._id,
      details: `Deleted user: ${targetUser.email}`,
      metadata: {
        deletedRole: targetUser.role,
        deletedRoles: targetUser.roles
      },
      ipAddress: req.ip
    });

    res.status(200).json({
      success: true,
      message: 'User deleted successfully',
      data: {}
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Suspend user
// @route   PUT /api/users/:id/suspend
// @access  Private/Admin
exports.suspendUser = async (req, res, next) => {
  try {
    const { reason = '' } = req.body || {};

    const targetUser = await User.findById(req.params.id);

    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const isSelf =
      String(req.user._id) === String(targetUser._id);

    if (isSelf) {
      return res.status(403).json({
        success: false,
        message: 'You cannot suspend your own account'
      });
    }

    const actorIsSuperAdmin =
      isSuperAdministrator(req.user);

    const targetIsPrivileged =
      isPrivilegedUser(targetUser);

    if (!actorIsSuperAdmin && targetIsPrivileged) {
      return res.status(403).json({
        success: false,
        message:
          'Only a super administrator can suspend an administrative account'
      });
    }

    const targetIsSuperAdmin =
      isSuperAdministrator(targetUser);

    if (targetIsSuperAdmin) {
      const activeSuperAdminCount =
        await User.countDocuments({
          isActive: true,
          status: 'active',
          $or: [
            { role: 'super_admin' },
            { roles: 'super_admin' }
          ]
        });

      if (activeSuperAdminCount <= 1) {
        return res.status(403).json({
          success: false,
          message:
            'The last active super administrator cannot be suspended'
        });
      }
    }

    targetUser.status = 'suspended';
    targetUser.isActive = false;
    targetUser.tokenVersion =
      (targetUser.tokenVersion || 0) + 1;

    await targetUser.save();

    await AuditTrail.create({
      user: req.user._id,
      action: 'SUSPEND_USER',
      targetType: 'User',
      targetId: targetUser._id,
      details:
        `Suspended user: ${targetUser.email}. Reason: ${reason || 'Not provided'}`,
      metadata: {
        reason,
        suspendedRole: targetUser.role,
        suspendedRoles: targetUser.roles,
        sessionsRevoked: true
      },
      ipAddress: req.ip
    });

    const safeUser = await User.findById(targetUser._id)
      .select('-password');

    res.status(200).json({
      success: true,
      message: 'User suspended successfully',
      data: safeUser
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Activate/unsuspend user
// @route   PUT /api/users/:id/activate
// @access  Private/Admin
exports.activateUser = async (req, res, next) => {
  try {
    const targetUser = await User.findById(req.params.id);

    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const actorIsSuperAdmin =
      isSuperAdministrator(req.user);

    const targetIsPrivileged =
      isPrivilegedUser(targetUser);

    if (!actorIsSuperAdmin && targetIsPrivileged) {
      return res.status(403).json({
        success: false,
        message:
          'Only a super administrator can activate an administrative account'
      });
    }

    targetUser.status = 'active';
    targetUser.isActive = true;

    await targetUser.save();

    await AuditTrail.create({
      user: req.user._id,
      action: 'ACTIVATE_USER',
      targetType: 'User',
      targetId: targetUser._id,
      details: `Activated user: ${targetUser.email}`,
      metadata: {
        activatedRole: targetUser.role,
        activatedRoles: targetUser.roles
      },
      ipAddress: req.ip
    });

    const safeUser = await User.findById(targetUser._id)
      .select('-password');

    res.status(200).json({
      success: true,
      message: 'User activated successfully',
      data: safeUser
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get user activity logs
// @route   GET /api/users/:id/activity
// @access  Private/Admin
exports.getUserActivity = async (req, res, next) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const activities = await AuditTrail.find({ user: req.params.id })
      .sort('-createdAt')
      .limit(parseInt(limit))
      .skip(skip)
      .populate('user', 'name email');

    const total = await AuditTrail.countDocuments({ user: req.params.id });

    res.status(200).json({
      success: true,
      count: activities.length,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / parseInt(limit)),
      data: activities
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Reset user password
// @route   POST /api/users/:id/reset-password
// @access  Private/Admin
exports.resetUserPassword = async (req, res, next) => {
  try {
    const { newPassword } = req.body;

    if (!newPassword || newPassword.length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 10 characters'
      });
    }

    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const isSelf =
      String(req.user._id) === String(user._id);

    if (isSelf) {
      return res.status(403).json({
        success: false,
        message:
          'Use the account password-change flow to change your own password'
      });
    }

    if (
      !isSuperAdministrator(req.user) &&
      isPrivilegedUser(user)
    ) {
      return res.status(403).json({
        success: false,
        message:
          'Only a super administrator can reset an administrative account password'
      });
    }

    user.password = newPassword;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    // Log action
    await AuditTrail.create({
      user: req.user._id,
      action: 'RESET_PASSWORD',
      targetType: 'User',
      targetId: user._id,
      details: `Reset password for user: ${user.email}`,
      ipAddress: req.ip
    });

    res.status(200).json({
      success: true,
      message: 'Password reset successfully'
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Bulk update users
// @route   POST /api/users/bulk-update
// @access  Private/Admin
exports.bulkUpdateUsers = async (req, res, next) => {
  try {
    const { userIds, updates } = req.body || {};

    if (
      !Array.isArray(userIds) ||
      userIds.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Please provide an array of user IDs'
      });
    }

    if (
      !updates ||
      typeof updates !== 'object' ||
      Array.isArray(updates)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Please provide an updates object'
      });
    }

    const uniqueUserIds = [
      ...new Set(userIds.map(String))
    ];

    if (
      uniqueUserIds.includes(String(req.user._id))
    ) {
      return res.status(403).json({
        success: false,
        message:
          'You cannot bulk update your own account'
      });
    }

    const sanitizedUpdates =
      mongoSanitize(updates);

    const allowedFields = [
      'status',
      'isActive'
    ];

    const safeUpdates = pickAllowedFields(
      sanitizedUpdates,
      allowedFields
    );

    if (Object.keys(safeUpdates).length === 0) {
      return res.status(400).json({
        success: false,
        message:
          'No permitted bulk-update fields were provided'
      });
    }

    const validStatuses = [
      'active',
      'inactive',
      'suspended'
    ];

    if (
      safeUpdates.status !== undefined &&
      !validStatuses.includes(safeUpdates.status)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user status'
      });
    }

    if (
      safeUpdates.isActive !== undefined &&
      typeof safeUpdates.isActive !== 'boolean'
    ) {
      return res.status(400).json({
        success: false,
        message: 'isActive must be a boolean'
      });
    }

    if (safeUpdates.status === 'suspended') {
      safeUpdates.isActive = false;
    }

    if (safeUpdates.status === 'active') {
      safeUpdates.isActive = true;
    }

    const protectedAccountCount =
      await User.countDocuments({
        _id: { $in: uniqueUserIds },
        $or: [
          {
            role: {
              $in: PRIVILEGED_ROLES
            }
          },
          {
            roles: {
              $in: PRIVILEGED_ROLES
            }
          }
        ]
      });

    if (protectedAccountCount > 0) {
      return res.status(403).json({
        success: false,
        message:
          'Administrative accounts cannot be modified through bulk actions'
      });
    }

    const result = await User.updateMany(
      {
        _id: { $in: uniqueUserIds }
      },
      {
        $set: safeUpdates,
        $inc: { tokenVersion: 1 }
      },
      {
        runValidators: true
      }
    );

    await AuditTrail.create({
      user: req.user._id,
      action: 'BULK_UPDATE_USERS',
      details:
        `Bulk updated ${result.modifiedCount} users`,
      metadata: {
        userCount: uniqueUserIds.length,
        updatedFields: Object.keys(safeUpdates),
        matchedCount: result.matchedCount,
        modifiedCount: result.modifiedCount,
        sessionsRevoked: true
      },
      ipAddress: req.ip
    });

    res.status(200).json({
      success: true,
      message:
        `Successfully updated ${result.modifiedCount} users`,
      data: {
        matchedCount: result.matchedCount,
        modifiedCount: result.modifiedCount
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Bulk delete users
// @route   POST /api/users/bulk-delete
// @access  Private/Admin
exports.bulkDeleteUsers = async (req, res, next) => {
  try {
    const { userIds } = req.body || {};

    if (
      !Array.isArray(userIds) ||
      userIds.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Please provide an array of user IDs'
      });
    }

    const uniqueUserIds = [
      ...new Set(userIds.map(String))
    ];

    if (
      uniqueUserIds.includes(String(req.user._id))
    ) {
      return res.status(403).json({
        success: false,
        message:
          'You cannot include your own account in a bulk deletion'
      });
    }

    const protectedAccountCount =
      await User.countDocuments({
        _id: { $in: uniqueUserIds },
        $or: [
          {
            role: {
              $in: PRIVILEGED_ROLES
            }
          },
          {
            roles: {
              $in: PRIVILEGED_ROLES
            }
          }
        ]
      });

    if (protectedAccountCount > 0) {
      return res.status(403).json({
        success: false,
        message:
          'Administrative accounts cannot be deleted through bulk actions'
      });
    }

    const result = await User.deleteMany({
      _id: { $in: uniqueUserIds }
    });

    await AuditTrail.create({
      user: req.user._id,
      action: 'BULK_DELETE_USERS',
      details:
        `Bulk deleted ${result.deletedCount} users`,
      metadata: {
        userIds: uniqueUserIds,
        requestedCount: uniqueUserIds.length,
        deletedCount: result.deletedCount
      },
      ipAddress: req.ip
    });

    res.status(200).json({
      success: true,
      message:
        `Successfully deleted ${result.deletedCount} users`,
      data: {
        deletedCount: result.deletedCount
      }
    });
  } catch (error) {
    next(error);
  }
};
