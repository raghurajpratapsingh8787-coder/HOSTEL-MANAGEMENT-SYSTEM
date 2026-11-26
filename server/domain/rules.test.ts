import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  canAccessHostel,
  canAccessStudent,
  canTransitionComplaintStatus,
  computeCheckoutSettlement,
  computeInvoiceTotals,
  computeRoomStatus,
  hasRolePermission,
  isSafeInternalAttachmentUrl,
  isSafeUploadFilename,
  sanitizeNoSqlObject,
  validateBedAllocation,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
} from './rules';
import type { BedRecord, HostelRecord, RoomAllocationRecord, RoomRecord, StudentRecord } from '../types';

const mockHostel: HostelRecord = {
  id: 'h1',
  name: 'North Horizon Hall',
  code: 'NHH',
  type: 'UNDERGRADUATE',
  address: '101 North Campus Ave',
  genderEligibility: 'MALE',
  wardenId: 'u_warden',
  contactPhone: '555-0100',
  contactEmail: 'nhh@aegisdorm.edu',
  totalCapacity: 100,
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const mockRoom: RoomRecord = {
  id: 'r1',
  hostelId: 'h1',
  buildingId: 'b1',
  floorId: 'f1',
  roomNumber: '101',
  roomType: 'DOUBLE',
  bedCapacity: 2,
  occupiedBeds: 1,
  availableBeds: 1,
  monthlyFee: 6500,
  facilities: ['Wi-Fi', 'AC'],
  status: 'PARTIALLY_OCCUPIED',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const mockBed: BedRecord = {
  id: 'bed2',
  roomId: 'r1',
  hostelId: 'h1',
  bedLabel: 'B',
  status: 'AVAILABLE',
  occupantStudentId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const mockStudent: StudentRecord = {
  id: 's1',
  userId: 'u_s1',
  studentIdCode: 'STU-2026-001',
  fullName: 'Aarav Sharma',
  email: 'aarav@aegisdorm.edu',
  phone: '555-1234',
  gender: 'MALE',
  course: 'B.Tech',
  department: 'Computer Science',
  academicYear: '2nd Year',
  emergencyContactName: 'Rajesh Sharma',
  emergencyContactPhone: '555-9999',
  guardianName: 'Rajesh Sharma',
  guardianPhone: '555-9999',
  guardianRelation: 'Father',
  address: 'Jaipur, India',
  identityDocType: 'University ID',
  identityDocRef: 'UID-8821',
  hostelId: null,
  roomId: null,
  bedId: null,
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

test('computeRoomStatus reflects occupancy and preserves maintenance state', () => {
  assert.equal(computeRoomStatus(2, 0), 'AVAILABLE');
  assert.equal(computeRoomStatus(2, 1), 'PARTIALLY_OCCUPIED');
  assert.equal(computeRoomStatus(2, 2), 'FULLY_OCCUPIED');
  assert.equal(computeRoomStatus(2, 0, 'UNDER_MAINTENANCE'), 'UNDER_MAINTENANCE');
});

test('validateBedAllocation prevents gender mismatch, capacity overflow, occupied bed, and duplicate active allocation', () => {
  assert.equal(
    validateBedAllocation({
      student: mockStudent,
      hostel: mockHostel,
      room: mockRoom,
      bed: mockBed,
      existingAllocations: [],
    }).valid,
    true
  );

  // Gender eligibility check
  const femaleStudent = { ...mockStudent, gender: 'FEMALE' as const };
  const genderRes = validateBedAllocation({
    student: femaleStudent,
    hostel: mockHostel,
    room: mockRoom,
    bed: mockBed,
    existingAllocations: [],
  });
  assert.equal(genderRes.valid, false);
  assert.equal(genderRes.code, 400);

  // Room capacity exceeded
  const fullRoom = { ...mockRoom, occupiedBeds: 2, availableBeds: 0, status: 'FULLY_OCCUPIED' as const };
  const capRes = validateBedAllocation({
    student: mockStudent,
    hostel: mockHostel,
    room: fullRoom,
    bed: mockBed,
    existingAllocations: [],
  });
  assert.equal(capRes.valid, false);
  assert.equal(capRes.code, 409);

  // Occupied bed
  const occupiedBed = { ...mockBed, status: 'OCCUPIED' as const, occupantStudentId: 's_other' };
  const bedRes = validateBedAllocation({
    student: mockStudent,
    hostel: mockHostel,
    room: mockRoom,
    bed: occupiedBed,
    existingAllocations: [],
  });
  assert.equal(bedRes.valid, false);
  assert.equal(bedRes.code, 409);

  // Duplicate active allocation
  const activeAlloc: RoomAllocationRecord = {
    id: 'a1',
    studentId: 's1',
    hostelId: 'h1',
    buildingId: 'b1',
    floorId: 'f1',
    roomId: 'r1',
    bedId: 'bed1',
    allocationDate: '2026-08-01',
    checkInDate: '2026-08-02',
    expectedCheckoutDate: '2027-05-31',
    actualCheckoutDate: null,
    securityDeposit: 5000,
    depositAdjusted: 0,
    finalPendingDues: 0,
    status: 'CHECKED_IN',
    allocatedByUserId: 'u_admin',
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
  };
  const dupRes = validateBedAllocation({
    student: mockStudent,
    hostel: mockHostel,
    room: mockRoom,
    bed: mockBed,
    existingAllocations: [activeAlloc],
  });
  assert.equal(dupRes.valid, false);
  assert.equal(dupRes.code, 409);
});

test('concurrent bed allocation serialized by mutex allows only one winner', async () => {
  let lock = Promise.resolve();
  const bedState = { ...mockBed };
  const roomState = { ...mockRoom };

  const tryAllocate = (studentId: string) => {
    const next = lock.then(async () => {
      await new Promise((r) => setTimeout(r, 5));
      const check = validateBedAllocation({
        student: { ...mockStudent, id: studentId },
        hostel: mockHostel,
        room: roomState,
        bed: bedState,
        existingAllocations: [],
      });
      if (!check.valid) return { ok: false, error: check.error };
      bedState.status = 'OCCUPIED';
      bedState.occupantStudentId = studentId;
      roomState.occupiedBeds += 1;
      roomState.availableBeds -= 1;
      return { ok: true, studentId };
    });
    lock = next.then(() => undefined, () => undefined);
    return next;
  };

  const [r1, r2] = await Promise.all([tryAllocate('s1'), tryAllocate('s2')]);
  const winners = [r1, r2].filter((r) => r.ok);
  const losers = [r1, r2].filter((r) => !r.ok);
  assert.equal(winners.length, 1);
  assert.equal(losers.length, 1);
  assert.equal(roomState.occupiedBeds, 2);
  assert.equal(roomState.availableBeds, 0);
});

test('computeInvoiceTotals handles partial payments, discounts, late fees, overdue, and refunds', () => {
  const items = [
    { category: 'MONTHLY_HOSTEL' as const, description: 'Room Rent', amount: 6500 },
    { category: 'MESS' as const, description: 'Mess Plan', amount: 3500 },
  ];

  const partial = computeInvoiceTotals({
    items,
    discountAmount: 500,
    lateFeeAmount: 200,
    paidAmount: 4000,
    dueDate: '2026-12-10',
    nowIso: '2026-11-26T00:00:00.000Z',
  });
  assert.equal(partial.subtotal, 10000);
  assert.equal(partial.totalAmount, 9700);
  assert.equal(partial.balanceDue, 5700);
  assert.equal(partial.status, 'PARTIALLY_PAID');

  const overdue = computeInvoiceTotals({
    items,
    paidAmount: 0,
    dueDate: '2026-11-01',
    nowIso: '2026-11-26T00:00:00.000Z',
  });
  assert.equal(overdue.status, 'OVERDUE');

  const paid = computeInvoiceTotals({
    items,
    paidAmount: 10000,
    dueDate: '2026-12-10',
    nowIso: '2026-11-26T00:00:00.000Z',
  });
  assert.equal(paid.status, 'PAID');
  assert.equal(paid.balanceDue, 0);

  const refunded = computeInvoiceTotals({
    items,
    paidAmount: 10000,
    refundedAmount: 10000,
    dueDate: '2026-12-10',
    nowIso: '2026-11-26T00:00:00.000Z',
  });
  assert.equal(refunded.status, 'REFUNDED');
});

test('computeCheckoutSettlement adjusts security deposit against pending dues and damages', () => {
  const withRefund = computeCheckoutSettlement({
    pendingInvoicesTotal: 2500,
    securityDeposit: 5000,
    damageDeduction: 500,
  });
  assert.equal(withRefund.depositAppliedToDues, 3000);
  assert.equal(withRefund.refundableDeposit, 2000);
  assert.equal(withRefund.finalPendingDues, 0);

  const withRemainingDue = computeCheckoutSettlement({
    pendingInvoicesTotal: 7500,
    securityDeposit: 5000,
    damageDeduction: 0,
  });
  assert.equal(withRemainingDue.depositAppliedToDues, 5000);
  assert.equal(withRemainingDue.refundableDeposit, 0);
  assert.equal(withRemainingDue.finalPendingDues, 2500);
});

test('Razorpay HMAC payment and webhook signature verification catches tampering', () => {
  const secret = 'rzp_test_secret_123';
  const orderId = 'order_abc';
  const paymentId = 'pay_xyz';
  const validSig = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

  assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature: validSig, secret }), true);
  assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature: 'bad_sig', secret }), false);

  const payload = JSON.stringify({ event: 'payment.captured', id: 'evt_1' });
  const whSig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  assert.equal(verifyRazorpayWebhookSignature(payload, whSig, secret), true);
  assert.equal(verifyRazorpayWebhookSignature(payload + ' ', whSig, secret), false);
});

test('RBAC guards strictly isolate wardens and students while permitting authorized access', () => {
  const warden = { id: 'u_w1', role: 'WARDEN' as const, assignedHostelIds: ['h1'] };
  const student = { id: 'u_s1', role: 'STUDENT' as const, assignedHostelIds: [] };
  const accountant = { id: 'u_a1', role: 'ACCOUNTANT' as const, assignedHostelIds: [] };
  const admin = { id: 'u_admin', role: 'SUPER_ADMIN' as const, assignedHostelIds: [] };

  assert.equal(canAccessHostel(warden, 'h1'), true);
  assert.equal(canAccessHostel(warden, 'h2'), false);
  assert.equal(canAccessHostel(admin, 'h2'), true);

  assert.equal(canAccessStudent(student, { userId: 'u_s1', hostelId: 'h1' }), true);
  assert.equal(canAccessStudent(student, { userId: 'u_s2', hostelId: 'h1' }), false);
  assert.equal(canAccessStudent(warden, { userId: 'u_s1', hostelId: 'h1' }), true);
  assert.equal(canAccessStudent(warden, { userId: 'u_s2', hostelId: 'h2' }), false);

  assert.equal(hasRolePermission(accountant.role, 'audit:view'), false);
  assert.equal(hasRolePermission(accountant.role, 'fees:manage'), true);
  assert.equal(hasRolePermission(admin.role, 'audit:view'), true);
});

test('NoSQL sanitizer, complaint transitions, and upload filename validator block unsafe inputs', () => {
  const dirty = { email: 'a@b.com', $ne: '', nested: { 'a.b': 1, safe: 'ok' } };
  const clean = sanitizeNoSqlObject(dirty) as Record<string, unknown>;
  assert.equal('$ne' in clean, false);
  assert.deepEqual(clean.nested, { safe: 'ok' });

  assert.equal(canTransitionComplaintStatus('SUBMITTED', 'UNDER_REVIEW'), true);
  assert.equal(canTransitionComplaintStatus('SUBMITTED', 'RESOLVED'), false);
  assert.equal(canTransitionComplaintStatus('RESOLVED', 'REOPENED'), true);

  assert.equal(isSafeUploadFilename('receipt_123.pdf'), true);
  assert.equal(isSafeUploadFilename('../../etc/passwd'), false);
  assert.equal(isSafeUploadFilename('shell.sh'), false);

  assert.equal(isSafeInternalAttachmentUrl(null), true);
  assert.equal(isSafeInternalAttachmentUrl(''), true);
  assert.equal(isSafeInternalAttachmentUrl('/api/ops/uploads/att_1732645200_ab12cd34.png'), true);
  assert.equal(isSafeInternalAttachmentUrl('javascript:alert(1)'), false);
  assert.equal(isSafeInternalAttachmentUrl('https://evil.example/payload.png'), false);
  assert.equal(isSafeInternalAttachmentUrl('/api/ops/uploads/../secret.pdf'), false);
});
