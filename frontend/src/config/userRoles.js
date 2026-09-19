export const USER_ROLE_OPTIONS = [
  {
    value: 'individual_client',
    label: 'Individual client',
    color: 'info'
  },
  {
    value: 'organization_client',
    label: 'Organization client',
    color: 'secondary'
  },
  {
    value: 'consultant',
    label: 'Consultant',
    color: 'warning'
  },
  {
    value: 'project_manager',
    label: 'Project manager',
    color: 'primary'
  },
  {
    value: 'technical_reviewer',
    label: 'Technical reviewer',
    color: 'default'
  },
  {
    value: 'finance',
    label: 'Finance',
    color: 'success'
  },
  {
    value: 'admin',
    label: 'Administrator',
    color: 'error'
  },
  {
    value: 'super_admin',
    label: 'Super administrator',
    color: 'error'
  }
];

export const LEGACY_USER_ROLE_OPTIONS = [
  {
    value: 'trainer',
    label: 'Trainer — Legacy',
    color: 'warning'
  }
];

export const ALL_USER_ROLE_OPTIONS = [
  ...USER_ROLE_OPTIONS,
  ...LEGACY_USER_ROLE_OPTIONS
];

// الأدوار التي يمكن لمدير عادي تعيينها.
export const ADMIN_ASSIGNABLE_ROLE_OPTIONS =
  ALL_USER_ROLE_OPTIONS.filter(
    option => !['admin', 'super_admin'].includes(option.value)
  );

export const getAssignableRoleOptions = currentUser => {
  const roles = [
    currentUser?.role,
    ...(currentUser?.roles || [])
  ].filter(Boolean);

  return roles.includes('super_admin')
    ? ALL_USER_ROLE_OPTIONS
    : ADMIN_ASSIGNABLE_ROLE_OPTIONS;
};

export const getUserRoleOption = role =>
  ALL_USER_ROLE_OPTIONS.find(
    option => option.value === role
  );

export const getUserRoleLabel = role =>
  getUserRoleOption(role)?.label || role || 'Unknown';

export const getUserRoleColor = role =>
  getUserRoleOption(role)?.color || 'default';
