import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { dbStore, genId, getDemoPassword } from '../db/store';
import {
  canAccessStudent,
  computeCheckoutSettlement,
  computeRoomStatus,
  validateBedAllocation,
} from '../domain/rules';
import {
  addAuditLog,
  assertHostelAuthorized,
  authenticate,
  pushNotification,
  requireRoles,
  type AuthenticatedRequest,
} from '../middleware/security';

const router = Router();
router.use(authenticate);

const createStudentSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email().max(160),
  phone: z.string().min(7).max(24),
  studentIdCode: z.string().min(3).max(32),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  course: z.string().min(2).max(80),
  department: z.string().min(2).max(80),
  academicYear: z.string().min(2).max(40),
  emergencyContactName: z.string().min(2).max(120),
  emergencyContactPhone: z.string().min(7).max(24),
  guardianName: z.string().min(2).max(120),
  guardianPhone: z.string().min(7).max(24),
  guardianRelation: z.string().min(2).max(40).default('Parent'),
  address: z.string().min(3).max(240),
  identityDocType: z.string().min(2).max(60).default('University Enrollment Card'),
  identityDocRef: z.string().min(3).max(80),
  password: z.string().min(8).max(128).optional(),
});

const allocateSchema = z.object({
  studentId: z.string().min(1),
  hostelId: z.string().min(1),
  roomId: z.string().min(1),
  bedId: z.string().min(1),
  allocationDate: z.string().min(8),
  expectedCheckoutDate: z.string().min(8),
  securityDeposit: z.coerce.number().min(0).max(500000),
});

const transferSchema = z.object({
  targetHostelId: z.string().min(1),
  targetRoomId: z.string().min(1),
  targetBedId: z.string().min(1),
  reason: z.string().min(3).max(240),
});

const checkoutSchema = z.object({
  damageDeduction: z.coerce.number().min(0).max(500000).default(0),
  notes: z.string().max(300).optional(),
});

router.get('/', (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;
  const { search, hostelId, allocated } = req.query as Record<string, string | undefined>;

  let students = db.students;
  if (user.role === 'STUDENT') {
    students = students.filter((s) => s.userId === user.id);
  } else if (user.role === 'WARDEN') {
    students = students.filter(
      (s) => s.hostelId === null || user.assignedHostelIds.includes(s.hostelId)
    );
  }

  if (hostelId) {
    if (user.role === 'WARDEN' && !assertHostelAuthorized(user, hostelId)) {
      res.status(403).json({ error: 'Access denied to unassigned hostel students.' });
      return;
    }
    students = students.filter((s) => s.hostelId === hostelId);
  }
  if (allocated === 'true') students = students.filter((s) => s.roomId !== null);
  if (allocated === 'false') students = students.filter((s) => s.roomId === null);
  if (search) {
    const q = search.toLowerCase();
    students = students.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.studentIdCode.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.department.toLowerCase().includes(q)
    );
  }

  const enriched = students.map((s) => {
    const hostel = s.hostelId ? db.hostels.find((h) => h.id === s.hostelId) : null;
    const room = s.roomId ? db.rooms.find((r) => r.id === s.roomId) : null;
    const bed = s.bedId ? db.beds.find((b) => b.id === s.bedId) : null;
    const pendingDues = db.invoices
      .filter((inv) => inv.studentId === s.id && inv.status !== 'CANCELLED' && inv.status !== 'REFUNDED')
      .reduce((sum, inv) => sum + inv.balanceDue, 0);

    // Accountants receive billing-relevant fields without exposing unrelated private docs
    if (user.role === 'ACCOUNTANT') {
      return {
        id: s.id,
        userId: s.userId,
        studentIdCode: s.studentIdCode,
        fullName: s.fullName,
        email: s.email,
        phone: s.phone,
        course: s.course,
        department: s.department,
        academicYear: s.academicYear,
        hostelId: s.hostelId,
        roomId: s.roomId,
        bedId: s.bedId,
        status: s.status,
        hostelName: hostel?.name || 'Unassigned',
        roomNumber: room?.roomNumber || '—',
        bedLabel: bed?.bedLabel || '—',
        pendingDues,
      };
    }

    return {
      ...s,
      hostelName: hostel?.name || 'Unassigned',
      roomNumber: room?.roomNumber || '—',
      bedLabel: bed?.bedLabel || '—',
      pendingDues,
    };
  });

  res.json({ students: enriched });
});

router.get('/:id', (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const student = db.students.find((s) => s.id === req.params.id);
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  if (!canAccessStudent(req.user!, student)) {
    res.status(403).json({ error: 'Access denied to this student profile.' });
    return;
  }
  const hostel = student.hostelId ? db.hostels.find((h) => h.id === student.hostelId) : null;
  const room = student.roomId ? db.rooms.find((r) => r.id === student.roomId) : null;
  const bed = student.bedId ? db.beds.find((b) => b.id === student.bedId) : null;
  const allocations = db.roomAllocations.filter((a) => a.studentId === student.id);
  const studentPayload =
    req.user!.role === 'ACCOUNTANT'
      ? {
          id: student.id,
          userId: student.userId,
          studentIdCode: student.studentIdCode,
          fullName: student.fullName,
          email: student.email,
          phone: student.phone,
          course: student.course,
          department: student.department,
          academicYear: student.academicYear,
          hostelId: student.hostelId,
          roomId: student.roomId,
          bedId: student.bedId,
          status: student.status,
          hostelName: hostel?.name || 'Unassigned',
          roomNumber: room?.roomNumber || '—',
          bedLabel: bed?.bedLabel || '—',
        }
      : {
          ...student,
          hostelName: hostel?.name || 'Unassigned',
          roomNumber: room?.roomNumber || '—',
          bedLabel: bed?.bedLabel || '—',
        };
  res.json({
    student: studentPayload,
    allocations,
  });
});

router.post('/', requireRoles('SUPER_ADMIN', 'WARDEN'), async (req: AuthenticatedRequest, res) => {
  const parsed = createStudentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid student registration data.', details: parsed.error.flatten() });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const code = parsed.data.studentIdCode.trim().toUpperCase();
  const passwordHash = await bcrypt.hash(parsed.data.password || getDemoPassword(), 10);

  try {
    const created = await dbStore.withTransaction((tx) => {
      if (tx.users.some((u) => u.email.toLowerCase() === email)) {
        throw Object.assign(new Error('Email is already registered.'), { status: 409 });
      }
      if (tx.students.some((s) => s.studentIdCode.toUpperCase() === code)) {
        throw Object.assign(new Error('Student ID code already exists.'), { status: 409 });
      }
      const now = new Date().toISOString();
      const userId = genId('usr');
      const studentId = genId('stu');

      tx.users.push({
        id: userId,
        fullName: parsed.data.fullName.trim(),
        email,
        phone: parsed.data.phone.trim(),
        passwordHash,
        role: 'STUDENT',
        status: 'ACTIVE',
        assignedHostelIds: [],
        refreshTokenHashes: [],
        createdAt: now,
        updatedAt: now,
      });

      const student = {
        id: studentId,
        userId,
        studentIdCode: code,
        fullName: parsed.data.fullName.trim(),
        email,
        phone: parsed.data.phone.trim(),
        gender: parsed.data.gender,
        course: parsed.data.course.trim(),
        department: parsed.data.department.trim(),
        academicYear: parsed.data.academicYear.trim(),
        emergencyContactName: parsed.data.emergencyContactName.trim(),
        emergencyContactPhone: parsed.data.emergencyContactPhone.trim(),
        guardianName: parsed.data.guardianName.trim(),
        guardianPhone: parsed.data.guardianPhone.trim(),
        guardianRelation: parsed.data.guardianRelation.trim(),
        address: parsed.data.address.trim(),
        identityDocType: parsed.data.identityDocType.trim(),
        identityDocRef: parsed.data.identityDocRef.trim(),
        hostelId: null,
        roomId: null,
        bedId: null,
        status: 'ACTIVE' as const,
        createdAt: now,
        updatedAt: now,
      };
      tx.students.push(student);

      addAuditLog(tx, req.user!, {
        action: 'STUDENT_REGISTERED',
        entityType: 'Student',
        entityId: studentId,
        details: `Registered student ${student.fullName} (${code}).`,
        ipAddress: req.ip,
      });

      return student;
    });
    res.status(201).json({ student: created });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.get('/allocations/list', (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;

  let list = db.roomAllocations;
  if (user.role === 'STUDENT') {
    const stu = db.students.find((s) => s.userId === user.id);
    list = stu ? list.filter((a) => a.studentId === stu.id) : [];
  } else if (user.role === 'WARDEN') {
    list = list.filter((a) => user.assignedHostelIds.includes(a.hostelId));
  }

  const enriched = list.map((a) => {
    const student = db.students.find((s) => s.id === a.studentId);
    const hostel = db.hostels.find((h) => h.id === a.hostelId);
    const building = db.buildings.find((b) => b.id === a.buildingId);
    const floor = db.floors.find((f) => f.id === a.floorId);
    const room = db.rooms.find((r) => r.id === a.roomId);
    const bed = db.beds.find((b) => b.id === a.bedId);
    const pendingInvoices = db.invoices
      .filter((inv) => inv.studentId === a.studentId && inv.status !== 'CANCELLED' && inv.status !== 'REFUNDED')
      .reduce((sum, inv) => sum + inv.balanceDue, 0);

    return {
      ...a,
      studentName: student?.fullName || 'Unknown',
      studentCode: student?.studentIdCode || '—',
      hostelName: hostel?.name || 'Unknown',
      buildingName: building?.name || '—',
      floorLabel: floor?.label || '—',
      roomNumber: room?.roomNumber || '—',
      bedLabel: bed?.bedLabel || '—',
      currentPendingDues: pendingInvoices,
    };
  });

  res.json({ allocations: enriched });
});

/**
 * Atomic, mutex-serialized Room & Bed Allocation
 * Prevents race conditions when two users attempt to allocate the same bed simultaneously.
 */
router.post('/allocations', requireRoles('SUPER_ADMIN', 'WARDEN'), async (req: AuthenticatedRequest, res) => {
  const parsed = allocateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid allocation details.', details: parsed.error.flatten() });
    return;
  }

  if (!assertHostelAuthorized(req.user!, parsed.data.hostelId)) {
    res.status(403).json({ error: 'You are not authorized to allocate rooms in this hostel.' });
    return;
  }

  try {
    const allocation = await dbStore.withTransaction((tx) => {
      const student = tx.students.find((s) => s.id === parsed.data.studentId);
      const hostel = tx.hostels.find((h) => h.id === parsed.data.hostelId);
      const room = tx.rooms.find((r) => r.id === parsed.data.roomId && r.hostelId === parsed.data.hostelId);
      const bed = tx.beds.find((b) => b.id === parsed.data.bedId && b.roomId === parsed.data.roomId);

      if (!student || !hostel || !room || !bed) {
        throw Object.assign(new Error('Student, hostel, room, or bed record not found.'), { status: 404 });
      }

      const validation = validateBedAllocation({
        student,
        hostel,
        room,
        bed,
        existingAllocations: tx.roomAllocations,
      });

      if (!validation.valid) {
        throw Object.assign(new Error(validation.error!), { status: validation.code || 400 });
      }

      const now = new Date().toISOString();
      bed.status = 'OCCUPIED';
      bed.occupantStudentId = student.id;
      bed.updatedAt = now;

      room.occupiedBeds += 1;
      room.availableBeds = room.bedCapacity - room.occupiedBeds;
      room.status = computeRoomStatus(room.bedCapacity, room.occupiedBeds, room.status);
      room.updatedAt = now;

      student.hostelId = hostel.id;
      student.roomId = room.id;
      student.bedId = bed.id;
      student.status = 'ACTIVE';
      student.updatedAt = now;

      const alloc = {
        id: genId('alc'),
        studentId: student.id,
        hostelId: hostel.id,
        buildingId: room.buildingId,
        floorId: room.floorId,
        roomId: room.id,
        bedId: bed.id,
        allocationDate: parsed.data.allocationDate,
        checkInDate: null,
        expectedCheckoutDate: parsed.data.expectedCheckoutDate,
        actualCheckoutDate: null,
        securityDeposit: parsed.data.securityDeposit,
        depositAdjusted: 0,
        finalPendingDues: 0,
        status: 'ACTIVE' as const,
        allocatedByUserId: req.user!.id,
        createdAt: now,
        updatedAt: now,
      };
      tx.roomAllocations.unshift(alloc);

      addAuditLog(tx, req.user!, {
        action: 'ROOM_ALLOCATED',
        entityType: 'RoomAllocation',
        entityId: alloc.id,
        details: `Allocated ${student.fullName} (${student.studentIdCode}) to ${hostel.name} Room ${room.roomNumber} ${bed.bedLabel}.`,
        ipAddress: req.ip,
      });

      pushNotification(tx, {
        userId: student.userId,
        title: 'Room Allocation Confirmed',
        message: `You have been allocated ${hostel.name}, Room ${room.roomNumber} (${bed.bedLabel}).`,
        type: 'SUCCESS',
        link: '/',
      });

      return alloc;
    });

    res.status(201).json({ allocation });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.post('/allocations/:id/check-in', requireRoles('SUPER_ADMIN', 'WARDEN'), async (req: AuthenticatedRequest, res) => {
  try {
    const updated = await dbStore.withTransaction((tx) => {
      const alloc = tx.roomAllocations.find((a) => a.id === req.params.id);
      if (!alloc) throw Object.assign(new Error('Allocation not found.'), { status: 404 });
      if (!assertHostelAuthorized(req.user!, alloc.hostelId)) {
        throw Object.assign(new Error('Unauthorized for this hostel.'), { status: 403 });
      }
      if (alloc.status !== 'ACTIVE') {
        throw Object.assign(new Error('Only pending active allocations can be checked in.'), { status: 400 });
      }
      alloc.status = 'CHECKED_IN';
      alloc.checkInDate = new Date().toISOString().slice(0, 10);
      alloc.updatedAt = new Date().toISOString();
      addAuditLog(tx, req.user!, {
        action: 'STUDENT_CHECKED_IN',
        entityType: 'RoomAllocation',
        entityId: alloc.id,
        details: `Recorded student check-in for allocation ${alloc.id}.`,
        ipAddress: req.ip,
      });
      return alloc;
    });
    res.json({ allocation: updated });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.post('/allocations/:id/transfer', requireRoles('SUPER_ADMIN', 'WARDEN'), async (req: AuthenticatedRequest, res) => {
  const parsed = transferSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid room transfer details.' });
    return;
  }

  try {
    const nextAlloc = await dbStore.withTransaction((tx) => {
      const current = tx.roomAllocations.find((a) => a.id === req.params.id);
      if (!current || (current.status !== 'ACTIVE' && current.status !== 'CHECKED_IN')) {
        throw Object.assign(new Error('Active allocation not found.'), { status: 404 });
      }
      if (!assertHostelAuthorized(req.user!, current.hostelId) || !assertHostelAuthorized(req.user!, parsed.data.targetHostelId)) {
        throw Object.assign(new Error('Unauthorized hostel scope for transfer.'), { status: 403 });
      }

      const student = tx.students.find((s) => s.id === current.studentId)!;
      const targetHostel = tx.hostels.find((h) => h.id === parsed.data.targetHostelId);
      const targetRoom = tx.rooms.find((r) => r.id === parsed.data.targetRoomId && r.hostelId === parsed.data.targetHostelId);
      const targetBed = tx.beds.find((b) => b.id === parsed.data.targetBedId && b.roomId === parsed.data.targetRoomId);
      if (!targetHostel || !targetRoom || !targetBed) {
        throw Object.assign(new Error('Target hostel, room, or bed not found.'), { status: 404 });
      }

      const validation = validateBedAllocation({
        student,
        hostel: targetHostel,
        room: targetRoom,
        bed: targetBed,
        existingAllocations: tx.roomAllocations,
        isTransfer: true,
      });
      if (!validation.valid) {
        throw Object.assign(new Error(validation.error!), { status: validation.code || 400 });
      }

      const now = new Date().toISOString();

      // Release old bed and room atomically
      const oldBed = tx.beds.find((b) => b.id === current.bedId);
      const oldRoom = tx.rooms.find((r) => r.id === current.roomId);
      if (oldBed) {
        oldBed.status = 'AVAILABLE';
        oldBed.occupantStudentId = null;
        oldBed.updatedAt = now;
      }
      if (oldRoom) {
        oldRoom.occupiedBeds = Math.max(0, oldRoom.occupiedBeds - 1);
        oldRoom.availableBeds = oldRoom.bedCapacity - oldRoom.occupiedBeds;
        oldRoom.status = computeRoomStatus(oldRoom.bedCapacity, oldRoom.occupiedBeds, oldRoom.status);
        oldRoom.updatedAt = now;
      }

      current.status = 'TRANSFERRED';
      current.actualCheckoutDate = now.slice(0, 10);
      current.updatedAt = now;

      // Occupy target bed and room
      targetBed.status = 'OCCUPIED';
      targetBed.occupantStudentId = student.id;
      targetBed.updatedAt = now;

      targetRoom.occupiedBeds += 1;
      targetRoom.availableBeds = targetRoom.bedCapacity - targetRoom.occupiedBeds;
      targetRoom.status = computeRoomStatus(targetRoom.bedCapacity, targetRoom.occupiedBeds, targetRoom.status);
      targetRoom.updatedAt = now;

      student.hostelId = targetHostel.id;
      student.roomId = targetRoom.id;
      student.bedId = targetBed.id;
      student.updatedAt = now;

      const created = {
        id: genId('alc'),
        studentId: student.id,
        hostelId: targetHostel.id,
        buildingId: targetRoom.buildingId,
        floorId: targetRoom.floorId,
        roomId: targetRoom.id,
        bedId: targetBed.id,
        allocationDate: now.slice(0, 10),
        checkInDate: now.slice(0, 10),
        expectedCheckoutDate: current.expectedCheckoutDate,
        actualCheckoutDate: null,
        securityDeposit: current.securityDeposit,
        depositAdjusted: 0,
        finalPendingDues: 0,
        status: 'CHECKED_IN' as const,
        transferFromRoomId: current.roomId,
        transferReason: parsed.data.reason.trim(),
        allocatedByUserId: req.user!.id,
        createdAt: now,
        updatedAt: now,
      };
      tx.roomAllocations.unshift(created);

      addAuditLog(tx, req.user!, {
        action: 'ROOM_TRANSFERRED',
        entityType: 'RoomAllocation',
        entityId: created.id,
        details: `Transferred ${student.fullName} from Room ${oldRoom?.roomNumber || '?'} to ${targetHostel.name} Room ${targetRoom.roomNumber} (${targetBed.bedLabel}). Reason: ${parsed.data.reason}`,
        ipAddress: req.ip,
      });

      pushNotification(tx, {
        userId: student.userId,
        title: 'Room Transfer Completed',
        message: `Your room has been transferred to ${targetHostel.name}, Room ${targetRoom.roomNumber} (${targetBed.bedLabel}).`,
        type: 'INFO',
        link: '/',
      });

      return created;
    });
    res.json({ allocation: nextAlloc });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.post('/allocations/:id/check-out', requireRoles('SUPER_ADMIN', 'WARDEN'), async (req: AuthenticatedRequest, res) => {
  const parsed = checkoutSchema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid checkout details.' });
    return;
  }

  try {
    const result = await dbStore.withTransaction((tx) => {
      const alloc = tx.roomAllocations.find((a) => a.id === req.params.id);
      if (!alloc || (alloc.status !== 'ACTIVE' && alloc.status !== 'CHECKED_IN')) {
        throw Object.assign(new Error('Active allocation not found.'), { status: 404 });
      }
      if (!assertHostelAuthorized(req.user!, alloc.hostelId)) {
        throw Object.assign(new Error('Unauthorized for this hostel.'), { status: 403 });
      }

      const pendingInvoicesTotal = tx.invoices
        .filter((inv) => inv.studentId === alloc.studentId && inv.status !== 'CANCELLED' && inv.status !== 'REFUNDED')
        .reduce((sum, inv) => sum + inv.balanceDue, 0);

      const settlement = computeCheckoutSettlement({
        pendingInvoicesTotal,
        securityDeposit: alloc.securityDeposit,
        damageDeduction: parsed.data.damageDeduction,
      });

      const now = new Date().toISOString();
      const bed = tx.beds.find((b) => b.id === alloc.bedId);
      const room = tx.rooms.find((r) => r.id === alloc.roomId);
      const student = tx.students.find((s) => s.id === alloc.studentId);

      if (bed) {
        bed.status = 'AVAILABLE';
        bed.occupantStudentId = null;
        bed.updatedAt = now;
      }
      if (room) {
        room.occupiedBeds = Math.max(0, room.occupiedBeds - 1);
        room.availableBeds = room.bedCapacity - room.occupiedBeds;
        room.status = computeRoomStatus(room.bedCapacity, room.occupiedBeds, room.status);
        room.updatedAt = now;
      }
      if (student) {
        student.hostelId = null;
        student.roomId = null;
        student.bedId = null;
        student.status = 'CHECKED_OUT';
        student.updatedAt = now;
      }

      alloc.status = 'CHECKED_OUT';
      alloc.actualCheckoutDate = now.slice(0, 10);
      alloc.depositAdjusted = settlement.depositAppliedToDues;
      alloc.finalPendingDues = settlement.finalPendingDues;
      alloc.updatedAt = now;

      addAuditLog(tx, req.user!, {
        action: 'STUDENT_CHECKED_OUT',
        entityType: 'RoomAllocation',
        entityId: alloc.id,
        details: `Checked out ${student?.fullName || alloc.studentId}. Deposit adjusted: ${settlement.depositAppliedToDues}, Refundable: ${settlement.refundableDeposit}, Final pending dues: ${settlement.finalPendingDues}.`,
        ipAddress: req.ip,
      });

      if (student) {
        pushNotification(tx, {
          userId: student.userId,
          title: 'Hostel Check-Out Processed',
          message: `Check-out completed. Refundable deposit: ₹${settlement.refundableDeposit}. Remaining dues: ₹${settlement.finalPendingDues}.`,
          type: settlement.finalPendingDues > 0 ? 'WARNING' : 'SUCCESS',
          link: '/fees',
        });
      }

      return { allocation: alloc, settlement };
    });

    res.json(result);
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

export default router;
