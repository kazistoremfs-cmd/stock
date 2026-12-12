/**
 * Dirty Dozen Security Rule Assertion Spec (aligned with security_spec.md & firestore.rules).
 */
export interface MockAuthContext {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export interface DirtyDozenCase {
  id: number;
  name: string;
  expectedDecision: 'PERMISSION_DENIED';
  auth: MockAuthContext | null;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on user items',
    expectedDecision: 'PERMISSION_DENIED',
    auth: null,
    targetPath: '/users/user1/items/item-1',
    operation: 'get',
  },
  {
    id: 2,
    name: 'Unverified email profile create',
    expectedDecision: 'PERMISSION_DENIED',
    auth: { uid: 'user1', email: 'unverified@gmail.com', emailVerified: false },
    targetPath: '/users/user1/private/profile',
    operation: 'create',
    payload: {
      ownerId: 'user1',
      email: 'unverified@gmail.com',
      displayName: 'Test',
      role: 'owner',
    },
  },
  {
    id: 3,
    name: 'Cross-user list on another user items',
    expectedDecision: 'PERMISSION_DENIED',
    auth: { uid: 'user2', email: 'other@gmail.com', emailVerified: true },
    targetPath: '/users/user1/items',
    operation: 'list',
  },
  {
    id: 4,
    name: 'Cross-user write into another user collection',
    expectedDecision: 'PERMISSION_DENIED',
    auth: { uid: 'user2', email: 'other@gmail.com', emailVerified: true },
    targetPath: '/users/user1/items/item-x',
    operation: 'create',
    payload: { ownerId: 'user2', name: 'E7018' },
  },
  {
    id: 5,
    name: 'Owner UID spoofing on create',
    expectedDecision: 'PERMISSION_DENIED',
    auth: { uid: 'user1', email: 'owner@gmail.com', emailVerified: true },
    targetPath: '/users/user1/items/item-x',
    operation: 'create',
    payload: { ownerId: 'user2', name: 'E7018' },
  },
  {
    id: 6,
    name: 'Self-assigned admin role escalation',
    expectedDecision: 'PERMISSION_DENIED',
    auth: { uid: 'user1', email: 'owner@gmail.com', emailVerified: true },
    targetPath: '/users/user1/private/profile',
    operation: 'create',
    payload: {
      ownerId: 'user1',
      email: 'owner@gmail.com',
      displayName: 'User 1',
      role: 'admin',
    },
  },
  {
    id: 7,
    name: 'Shadow field injection on item create',
    expectedDecision: 'PERMISSION_DENIED',
    auth: { uid: 'user1', email: 'owner@gmail.com', emailVerified: true },
    targetPath: '/users/user1/items/item-x',
    operation: 'create',
    payload: {
      ownerId: 'user1',
      name: 'E6013',
      spec: '2.5mm',
      unit: 'প্যাকেট',
      currentStock: 10,
      minStock: 3,
      isVerified: true,
    },
  },
  {
    id: 8,
    name: 'Path ID poisoning with invalid characters',
    expectedDecision: 'PERMISSION_DENIED',
    auth: { uid: 'user1', email: 'owner@gmail.com', emailVerified: true },
    targetPath: '/users/user1/items/bad..id$1',
    operation: 'create',
    payload: { ownerId: 'user1', name: 'E6013' },
  },
  {
    id: 9,
    name: 'Client-forged createdAt timestamp string',
    expectedDecision: 'PERMISSION_DENIED',
    auth: { uid: 'user1', email: 'owner@gmail.com', emailVerified: true },
    targetPath: '/users/user1/items/item-x',
    operation: 'create',
    payload: {
      ownerId: 'user1',
      name: 'E6013',
      createdAt: '2020-01-01T00:00:00Z',
    },
  },
  {
    id: 10,
    name: 'Negative currentStock value poisoning',
    expectedDecision: 'PERMISSION_DENIED',
    auth: { uid: 'user1', email: 'owner@gmail.com', emailVerified: true },
    targetPath: '/users/user1/items/item-x',
    operation: 'update',
    payload: { currentStock: -5 },
  },
  {
    id: 11,
    name: 'Oversized item name (> 120 chars)',
    expectedDecision: 'PERMISSION_DENIED',
    auth: { uid: 'user1', email: 'owner@gmail.com', emailVerified: true },
    targetPath: '/users/user1/items/item-x',
    operation: 'update',
    payload: { name: 'A'.repeat(200) },
  },
  {
    id: 12,
    name: 'Co-manager audit log tampering via update',
    expectedDecision: 'PERMISSION_DENIED',
    auth: { uid: 'co_manager_2', email: 'comanager@gmail.com', emailVerified: true },
    targetPath: '/users/user1/logs/log-1',
    operation: 'update',
    payload: { quantity: 999 },
  },
];
