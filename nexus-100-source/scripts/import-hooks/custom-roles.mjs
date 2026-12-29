// Stub that check-parsers.mjs loads before src/lib/employees-catalog.ts.
// Must be named so the Node ESM resolver finds it when employees-catalog.ts asks for './custom-roles'.
export const CUSTOM_ROLES_STORE_KEY = 'superai.karyawan.custom.v1';
export const CUSTOM_ROLE_PREFIX = 'custom-';
export const CUSTOM_ROLES_LIB = 1;
export function isCustomRoleId(id) {
  return typeof id === 'string' && id.startsWith(CUSTOM_ROLE_PREFIX);
}
export function loadCustomRoles() {
  return [];
}
