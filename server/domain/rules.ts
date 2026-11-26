import crypto from 'node:crypto';
import type {
  BedRecord,
  ComplaintStatus,
  HostelRecord,
  InvoiceLineItem,
  PaymentStatus,
  RoomAllocationRecord,
  RoomRecord,
  RoomStatus,
  StudentRecord,
  UserRecord,
  UserRole,
} from '../types';

export function computeRoomStatus(
  bedCapacity: number,
  occupiedBeds: number,
  currentStatus?: RoomStatus
): RoomStatus {
  if (currentStatus === 'UNDER_MAINTENANCE' || currentStatus === 'INACTIVE') {
    return currentStatus;
  }
  if (occupiedBeds <= 0) return 'AVAILABLE';
  if (occupiedBeds >= bedCapacity) return 'FULLY_OCCUPIED';
  return 'PARTIALLY_OCCUPIED';
}

export interface AllocationValidationResult {
  valid: boolean;
  code?: number;
  error?: string;
}

export function validateBedAllocation(params: {
  student: StudentRecord;
  hostel: HostelRecord;
  room: RoomRecord;
  bed: BedRecord;
  existingAllocations: RoomAllocationRecord[];
  isTransfer?: boolean;
}): AllocationValidationResult {
  const { student, hostel, room, bed, existingAllocations, isTransfer = false } = params;

  if (hostel.status !== 'ACTIVE') {
    return { valid: false, code: 400, error: 'Hostel is not active for allocations.' };
  }

  if (
    hostel.genderEligibility !== 'CO_ED' &&
    hostel.genderEligibility !== student.gender
  ) {
    return {
      valid: false,
      code: 400,
      error: `Student gender (${student.gender}) does not meet ${hostel.name} eligibility (${hostel.genderEligibility}).`,
    };
  }

  if (room.status === 'UNDER_MAINTENANCE' || room.status === 'INACTIVE') {
    return { valid: false, code: 400, error: 'Selected room is under maintenance or inactive.' };
  }

  if (room.occupiedBeds >= room.bedCapacity || room.availableBeds <= 0) {
    return { valid: false, code: 409, error: 'Room capacity cannot be exceeded.' };
  }

  if (bed.roomId !== room.id || bed.hostelId !== hostel.id) {
    return { valid: false, code: 400, error: 'Selected bed does not belong to the chosen room and hostel.' };
  }

  if (bed.status !== 'AVAILABLE' || bed.occupantStudentId !== null) {
    return { valid: false, code: 409, error: 'Selected bed is already occupied or unavailable.' };
  }

  if (!isTransfer) {
    const duplicateActive = existingAllocations.find(
      (a) => a.studentId === student.id && (a.status === 'ACTIVE' || a.status === 'CHECKED_IN')
    );
    if (duplicateActive) {
      return {
        valid: false,
        code: 409,
        error: 'Student already has an active room allocation. Use room transfer or checkout first.',
      };
    }
  }

  return { valid: true };
}

export function computeInvoiceTotals(params: {
  items: InvoiceLineItem[];
  discountAmount?: number;
  lateFeeAmount?: number;
  paidAmount?: number;
  refundedAmount?: number;
  dueDate: string;
  nowIso?: string;
  cancelled?: boolean;
}): {
  subtotal: number;
  totalAmount: number;
  balanceDue: number;
  status: PaymentStatus;
} {
  const subtotal = Math.max(
    0,
    Math.round(params.items.reduce((sum, i) => sum + Number(i.amount || 0), 0) * 100) / 100
  );
  const discount = Math.min(subtotal, Math.max(0, Number(params.discountAmount || 0)));
  const lateFee = Math.max(0, Number(params.lateFeeAmount || 0));
  const totalAmount = Math.max(0, Math.round((subtotal - discount + lateFee) * 100) / 100);
  const paid = Math.max(0, Number(params.paidAmount || 0));
  const refunded = Math.max(0, Number(params.refundedAmount || 0));
  const netPaid = Math.max(0, Math.round((paid - refunded) * 100) / 100);
  const balanceDue = Math.max(0, Math.round((totalAmount - netPaid) * 100) / 100);

  let status: PaymentStatus = 'PENDING';
  if (params.cancelled) {
    status = 'CANCELLED';
  } else if (refunded > 0 && refunded >= paid && paid > 0) {
    status = 'REFUNDED';
  } else if (balanceDue <= 0 && totalAmount > 0) {
    status = 'PAID';
  } else if (netPaid > 0 && balanceDue > 0) {
    status = 'PARTIALLY_PAID';
  } else {
    const nowTime = new Date(params.nowIso || new Date().toISOString()).getTime();
    const dueTime = new Date(params.dueDate).getTime();
    status = nowTime > dueTime ? 'OVERDUE' : 'PENDING';
  }

  return { subtotal, totalAmount, balanceDue, status };
}

export function computeCheckoutSettlement(params: {
  pendingInvoicesTotal: number;
  securityDeposit: number;
  damageDeduction?: number;
}): {
  depositAppliedToDues: number;
  refundableDeposit: number;
  finalPendingDues: number;
} {
  const damage = Math.max(0, Number(params.damageDeduction || 0));
  const totalOwed = Math.max(0, Number(params.pendingInvoicesTotal || 0)) + damage;
  const deposit = Math.max(0, Number(params.securityDeposit || 0));
  const depositAppliedToDues = Math.min(deposit, totalOwed);
  const refundableDeposit = Math.max(0, Math.round((deposit - depositAppliedToDues) * 100) / 100);
  const finalPendingDues = Math.max(0, Math.round((totalOwed - depositAppliedToDues) * 100) / 100);
  return { depositAppliedToDues, refundableDeposit, finalPendingDues };
}

export function verifyRazorpaySignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  secret: string;
}): boolean {
  if (!params.secret || !params.signature) return false;
  const expected = crypto
    .createHmac('sha256', params.secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(params.signature, 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signature: string,
  webhookSecret: string
): boolean {
  if (!webhookSecret || !signature) return false;
  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signature, 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function canAccessHostel(
  user: Pick<UserRecord, 'role' | 'assignedHostelIds'>,
  hostelId: string
): boolean {
  if (user.role === 'SUPER_ADMIN' || user.role === 'ACCOUNTANT') return true;
  if (user.role === 'WARDEN') {
    return user.assignedHostelIds.includes(hostelId);
  }
  return false;
}

export function canAccessStudent(
  user: Pick<UserRecord, 'id' | 'role' | 'assignedHostelIds'>,
  student: Pick<StudentRecord, 'userId' | 'hostelId'>
): boolean {
  if (user.role === 'SUPER_ADMIN') return true;
  if (user.role === 'ACCOUNTANT') return true;
  if (user.role === 'STUDENT') return student.userId === user.id;
  if (user.role === 'WARDEN') {
    return student.hostelId !== null && user.assignedHostelIds.includes(student.hostelId);
  }
  return false;
}

const ROLE_PERMISSIONS: Record<UserRole, Set<string>> = {
  SUPER_ADMIN: new Set([
    'hostels:manage',
    'rooms:manage',
    'students:manage',
    'allocations:manage',
    'fees:manage',
    'complaints:manage',
    'maintenance:manage',
    'visitors:manage',
    'leaves:manage',
    'attendance:manage',
    'announcements:manage',
    'reports:view',
    'audit:view',
    'settings:manage',
    'users:manage',
  ]),
  WARDEN: new Set([
    'hostels:view_assigned',
    'rooms:manage_assigned',
    'students:manage_assigned',
    'allocations:manage',
    'complaints:manage',
    'maintenance:manage',
    'visitors:manage',
    'leaves:manage',
    'attendance:manage',
    'announcements:manage',
    'reports:view',
  ]),
  ACCOUNTANT: new Set([
    'fees:manage',
    'students:view_billing',
    'reports:view_financial',
    'announcements:view',
  ]),
  STUDENT: new Set([
    'self:view',
    'self:complaints',
    'self:leaves',
    'self:fees',
    'self:attendance',
    'announcements:view',
  ]),
};

export function hasRolePermission(role: UserRole, permission: string): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

const ALLOWED_COMPLAINT_TRANSITIONS: Record<ComplaintStatus, ComplaintStatus[]> = {
  SUBMITTED: ['UNDER_REVIEW', 'ASSIGNED', 'REJECTED'],
  UNDER_REVIEW: ['ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'],
  ASSIGNED: ['IN_PROGRESS', 'RESOLVED', 'REJECTED'],
  IN_PROGRESS: ['RESOLVED', 'REJECTED'],
  RESOLVED: ['REOPENED'],
  REJECTED: ['REOPENED'],
  REOPENED: ['UNDER_REVIEW', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'],
};

export function canTransitionComplaintStatus(
  from: ComplaintStatus,
  to: ComplaintStatus
): boolean {
  if (from === to) return true;
  return ALLOWED_COMPLAINT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function sanitizeNoSqlObject<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeNoSqlObject(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k.startsWith('$') || k.includes('.') || k === '__proto__' || k === 'constructor' || k === 'prototype') {
        continue;
      }
      clean[k] = sanitizeNoSqlObject(v);
    }
    return clean as T;
  }
  return value;
}

export function isSafeUploadFilename(filename: string): boolean {
  return /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|pdf)$/i.test(filename);
}

export function isSafeInternalAttachmentUrl(url: string | null | undefined): boolean {
  if (url === null || url === undefined || url === '') return true;
  if (!url.startsWith('/api/ops/uploads/')) return false;
  const filename = url.slice('/api/ops/uploads/'.length);
  return isSafeUploadFilename(filename);
}
