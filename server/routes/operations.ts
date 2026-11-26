import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { dbStore, genId } from '../db/store';
import {
  canTransitionComplaintStatus,
  isSafeInternalAttachmentUrl,
  isSafeUploadFilename,
} from '../domain/rules';
import {
  addAuditLog,
  assertHostelAuthorized,
  authenticate,
  getSocketServer,
  pushNotification,
  requireRoles,
  type AuthenticatedRequest,
} from '../middleware/security';

const router = Router();
router.use(authenticate);

// Secure private upload storage with strict MIME/size filtering
const UPLOADS_DIR = path.resolve(process.cwd(), 'private_uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const EXT_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = EXT_MAP[file.mimetype] || '.bin';
      cb(null, `att_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      cb(new Error('Only JPG, PNG, WebP, and PDF files up to 5MB are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const uploadOwners = new Map<string, string>();

router.post('/uploads', requireRoles('SUPER_ADMIN', 'WARDEN', 'STUDENT'), (req: AuthenticatedRequest, res) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      res.status(400).json({ error: (err as Error).message });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded.' });
      return;
    }
    uploadOwners.set(req.file.filename, req.user!.id);
    res.status(201).json({
      filename: req.file.filename,
      url: `/api/ops/uploads/${req.file.filename}`,
      size: req.file.size,
    });
  });
});

router.get('/uploads/:filename', requireRoles('SUPER_ADMIN', 'WARDEN', 'STUDENT'), (req: AuthenticatedRequest, res) => {
  const filename = req.params.filename;
  if (!isSafeUploadFilename(filename)) {
    res.status(400).json({ error: 'Invalid filename.' });
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(403).json({ error: 'Path traversal blocked.' });
    return;
  }

  // Enforce strict ownership / hostel-scope authorization before serving private uploads
  const user = req.user!;
  if (user.role !== 'SUPER_ADMIN') {
    const db = dbStore.getSnapshot();
    const expectedUrl = `/api/ops/uploads/${filename}`;
    const linkedComplaint = db.complaints.find((c) => c.attachmentUrl === expectedUrl);
    const linkedLeave = db.leaveRequests.find((l) => l.supportingDocUrl === expectedUrl);
    const isDirectUploader = uploadOwners.get(filename) === user.id;

    let authorized = isDirectUploader;
    if (!authorized && user.role === 'STUDENT') {
      const stu = db.students.find((s) => s.userId === user.id);
      if (stu) {
        if (linkedComplaint && linkedComplaint.studentId === stu.id) authorized = true;
        if (linkedLeave && linkedLeave.studentId === stu.id) authorized = true;
      }
    } else if (!authorized && user.role === 'WARDEN') {
      if (linkedComplaint && assertHostelAuthorized(user, linkedComplaint.hostelId)) authorized = true;
      if (linkedLeave && assertHostelAuthorized(user, linkedLeave.hostelId)) authorized = true;
    }

    if (!authorized) {
      res.status(403).json({ error: 'Access denied to this private attachment.' });
      return;
    }
  }

  if (!fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Attachment not found.' });
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(resolved);
});

// ================= DASHBOARD ANALYTICS =================
router.get('/dashboard', (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;
  const today = new Date().toISOString().slice(0, 10);

  if (user.role === 'STUDENT') {
    const student = db.students.find((s) => s.userId === user.id) || null;
    const hostel = student?.hostelId ? db.hostels.find((h) => h.id === student.hostelId) : null;
    const room = student?.roomId ? db.rooms.find((r) => r.id === student.roomId) : null;
    const bed = student?.bedId ? db.beds.find((b) => b.id === student.bedId) : null;
    const myInvoices = student ? db.invoices.filter((i) => i.studentId === student.id) : [];
    const pendingDues = myInvoices.reduce((s, i) => s + i.balanceDue, 0);
    const totalPaid = myInvoices.reduce((s, i) => s + i.paidAmount, 0);
    const myComplaints = student ? db.complaints.filter((c) => c.studentId === student.id) : [];
    const myLeaves = student ? db.leaveRequests.filter((l) => l.studentId === student.id) : [];
    const myAttendance = student ? db.attendance.filter((a) => a.studentId === student.id) : [];
    const presentCount = myAttendance.filter((a) => a.status === 'PRESENT').length;
    const attendanceRate = myAttendance.length > 0 ? Math.round((presentCount / myAttendance.length) * 100) : 100;
    const announcements = db.announcements.filter(
      (a) => a.hostelId === null || (student?.hostelId && a.hostelId === student.hostelId)
    );

    res.json({
      role: 'STUDENT',
      student: student
        ? {
            ...student,
            hostelName: hostel?.name || 'Not Allocated',
            hostelAddress: hostel?.address || '—',
            roomNumber: room?.roomNumber || '—',
            roomType: room?.roomType || '—',
            facilities: room?.facilities || [],
            bedLabel: bed?.bedLabel || '—',
          }
        : null,
      stats: {
        pendingDues,
        totalPaid,
        activeComplaints: myComplaints.filter((c) => !['RESOLVED', 'REJECTED'].includes(c.status)).length,
        resolvedComplaints: myComplaints.filter((c) => c.status === 'RESOLVED').length,
        attendanceRate,
        pendingLeaves: myLeaves.filter((l) => l.status === 'PENDING').length,
      },
      announcements: announcements.slice(0, 5),
      recentComplaints: myComplaints.slice(0, 4),
      recentInvoices: myInvoices.slice(0, 4),
      hostelRules: db.settings.hostelRules,
    });
    return;
  }

  const scopedHostels =
    user.role === 'WARDEN'
      ? db.hostels.filter((h) => user.assignedHostelIds.includes(h.id))
      : db.hostels;
  const scopedHostelIds = new Set(scopedHostels.map((h) => h.id));

  const scopedRooms =
    user.role === 'WARDEN' ? db.rooms.filter((r) => scopedHostelIds.has(r.hostelId)) : db.rooms;
  const scopedStudents =
    user.role === 'WARDEN'
      ? db.students.filter((s) => s.hostelId && scopedHostelIds.has(s.hostelId))
      : db.students;
  const scopedInvoices =
    user.role === 'WARDEN' ? db.invoices.filter((i) => scopedHostelIds.has(i.hostelId)) : db.invoices;
  const scopedPayments =
    user.role === 'WARDEN' ? db.payments.filter((p) => scopedHostelIds.has(p.hostelId)) : db.payments;
  const scopedComplaints =
    user.role === 'WARDEN' ? db.complaints.filter((c) => scopedHostelIds.has(c.hostelId)) : db.complaints;
  const scopedMaintenance =
    user.role === 'WARDEN'
      ? db.maintenanceRequests.filter((m) => scopedHostelIds.has(m.hostelId))
      : db.maintenanceRequests;
  const scopedVisitors =
    user.role === 'WARDEN' ? db.visitors.filter((v) => scopedHostelIds.has(v.hostelId)) : db.visitors;

  const totalBeds = scopedRooms.reduce((sum, r) => sum + r.bedCapacity, 0);
  const occupiedBeds = scopedRooms.reduce((sum, r) => sum + r.occupiedBeds, 0);
  const availableBeds = scopedRooms.reduce((sum, r) => sum + r.availableBeds, 0);
  const occupiedRooms = scopedRooms.filter((r) => r.occupiedBeds > 0).length;
  const availableRooms = scopedRooms.filter((r) => r.availableBeds > 0 && r.status !== 'UNDER_MAINTENANCE').length;
  const pendingFeeAmount = scopedInvoices
    .filter((i) => !['CANCELLED', 'REFUNDED'].includes(i.status))
    .reduce((sum, i) => sum + i.balanceDue, 0);
  const totalCollected = scopedPayments
    .filter((p) => p.type === 'PAYMENT')
    .reduce((sum, p) => sum + p.amount, 0);
  const pendingComplaints = scopedComplaints.filter((c) => !['RESOLVED', 'REJECTED'].includes(c.status)).length;
  const pendingMaintenance = scopedMaintenance.filter((m) => !['COMPLETED', 'CANCELLED'].includes(m.status)).length;
  const todaysVisitors = scopedVisitors.filter((v) => v.createdAt.slice(0, 10) === today || v.entryTime?.slice(0, 10) === today).length;

  const hostelOccupancyChart = scopedHostels.map((h) => {
    const hRooms = db.rooms.filter((r) => r.hostelId === h.id);
    const cap = hRooms.reduce((s, r) => s + r.bedCapacity, 0);
    const occ = hRooms.reduce((s, r) => s + r.occupiedBeds, 0);
    const avail = hRooms.reduce((s, r) => s + r.availableBeds, 0);
    return {
      name: h.code,
      fullName: h.name,
      occupied: occ,
      available: avail,
      rate: cap > 0 ? Math.round((occ / cap) * 100) : 0,
    };
  });

  const monthlyFeeChart = [
    { month: 'Jul', collected: 68500, pending: 9200 },
    { month: 'Aug', collected: 84200, pending: 7400 },
    { month: 'Sep', collected: 91800, pending: 6800 },
    { month: 'Oct', collected: 98400, pending: 5100 },
    { month: 'Nov', collected: totalCollected, pending: pendingFeeAmount },
  ];

  const registrationGrowthChart = [
    { month: 'Jul', students: 4 },
    { month: 'Aug', students: 7 },
    { month: 'Sep', students: 9 },
    { month: 'Oct', students: 11 },
    { month: 'Nov', students: scopedStudents.length },
  ];

  const complaintResolutionChart = [
    { name: 'Resolved', value: scopedComplaints.filter((c) => c.status === 'RESOLVED').length },
    { name: 'In Progress', value: scopedComplaints.filter((c) => ['IN_PROGRESS', 'ASSIGNED'].includes(c.status)).length },
    { name: 'Pending Review', value: scopedComplaints.filter((c) => ['SUBMITTED', 'UNDER_REVIEW', 'REOPENED'].includes(c.status)).length },
  ];

  const maintenanceExpenseChart = ['ELECTRICITY', 'WATER', 'ROOM_MAINTENANCE', 'FURNITURE'].map((cat) => {
    const items = scopedMaintenance.filter((m) => m.category === cat);
    const cost = items.reduce((s, m) => s + (m.actualCost || m.estimatedCost), 0);
    return { category: cat.replace('_', ' '), expense: cost };
  });

  res.json({
    role: user.role,
    stats: {
      totalHostels: scopedHostels.length,
      totalRooms: scopedRooms.length,
      occupiedRooms,
      availableRooms,
      totalStudents: scopedStudents.length,
      totalBeds,
      occupiedBeds,
      availableBeds,
      occupancyRate: totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0,
      pendingFeeAmount,
      pendingInvoicesCount: scopedInvoices.filter((i) => ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'].includes(i.status)).length,
      overdueInvoicesCount: scopedInvoices.filter((i) => i.status === 'OVERDUE').length,
      totalCollected,
      pendingComplaints,
      pendingMaintenance,
      todaysVisitors,
      pendingLeaves: db.leaveRequests.filter(
        (l) => l.status === 'PENDING' && (user.role !== 'WARDEN' || scopedHostelIds.has(l.hostelId))
      ).length,
    },
    charts: {
      hostelOccupancyChart,
      monthlyFeeChart,
      registrationGrowthChart,
      complaintResolutionChart,
      maintenanceExpenseChart,
    },
    recentAnnouncements: db.announcements.slice(0, 4),
    recentAuditLogs: user.role === 'SUPER_ADMIN' ? db.auditLogs.slice(0, 6) : [],
  });
});

// ================= COMPLAINTS =================
router.get('/complaints', requireRoles('SUPER_ADMIN', 'WARDEN', 'STUDENT'), (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;
  let items = db.complaints;
  if (user.role === 'STUDENT') {
    const stu = db.students.find((s) => s.userId === user.id);
    items = stu ? items.filter((c) => c.studentId === stu.id) : [];
  } else if (user.role === 'WARDEN') {
    items = items.filter((c) => user.assignedHostelIds.includes(c.hostelId));
  }

  const enriched = items.map((c) => ({
    ...c,
    studentName: db.students.find((s) => s.id === c.studentId)?.fullName || 'Unknown',
    hostelName: db.hostels.find((h) => h.id === c.hostelId)?.name || 'Unknown',
  }));
  res.json({ complaints: enriched });
});

router.post('/complaints', requireRoles('STUDENT', 'WARDEN', 'SUPER_ADMIN'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    studentId: z.string().min(1).optional(),
    title: z.string().min(4).max(140),
    category: z.enum([
      'ELECTRICITY',
      'WATER',
      'CLEANING',
      'INTERNET',
      'FURNITURE',
      'BATHROOM',
      'ROOM_MAINTENANCE',
      'SECURITY',
      'OTHER',
    ]),
    description: z.string().min(8).max(1000),
    roomNumber: z.string().max(30).optional(),
    attachmentUrl: z
      .string()
      .max(260)
      .nullable()
      .optional()
      .refine((val) => isSafeInternalAttachmentUrl(val), {
        message: 'Attachment URL must reference a valid server-uploaded attachment.',
      }),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid complaint details.', details: parsed.error.flatten() });
    return;
  }

  try {
    const created = await dbStore.withTransaction((tx) => {
      const stu =
        req.user!.role === 'STUDENT'
          ? tx.students.find((s) => s.userId === req.user!.id)
          : parsed.data.studentId
            ? tx.students.find((s) => s.id === parsed.data.studentId)
            : req.user!.role === 'WARDEN'
              ? tx.students.find((s) => s.hostelId && req.user!.assignedHostelIds.includes(s.hostelId))
              : tx.students[0];
      if (!stu) throw Object.assign(new Error('Student record not found.'), { status: 404 });

      const hostelId = stu.hostelId || (req.user!.role === 'WARDEN' ? req.user!.assignedHostelIds[0] : tx.hostels[0]?.id);
      if (req.user!.role === 'WARDEN' && (!hostelId || !assertHostelAuthorized(req.user!, hostelId))) {
        throw Object.assign(new Error('Unauthorized hostel scope for complaint submission.'), { status: 403 });
      }
      const room = stu.roomId ? tx.rooms.find((r) => r.id === stu.roomId) : null;
      const now = new Date().toISOString();
      const ticketNumber = `TKT-${String(tx.complaints.length + 2601)}`;
      const complaint = {
        id: genId('cmp'),
        ticketNumber,
        studentId: stu.id,
        hostelId,
        roomNumber: parsed.data.roomNumber?.trim() || room?.roomNumber || 'General',
        title: parsed.data.title.trim(),
        category: parsed.data.category,
        description: parsed.data.description.trim(),
        attachmentUrl: parsed.data.attachmentUrl || null,
        status: 'SUBMITTED' as const,
        submittedAt: now,
        history: [
          {
            status: 'SUBMITTED' as const,
            note: 'Complaint submitted via portal.',
            actorName: req.user!.fullName,
            timestamp: now,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };
      tx.complaints.unshift(complaint);

      // Notify assigned hostel warden + super admin
      const hostel = tx.hostels.find((h) => h.id === hostelId);
      if (hostel?.wardenId) {
        pushNotification(tx, {
          userId: hostel.wardenId,
          title: `New Complaint ${ticketNumber}`,
          message: `${stu.fullName} (Room ${complaint.roomNumber}): ${complaint.title}`,
          type: 'WARNING',
          link: '/complaints',
        });
      }

      addAuditLog(tx, req.user!, {
        action: 'COMPLAINT_SUBMITTED',
        entityType: 'Complaint',
        entityId: complaint.id,
        details: `Logged complaint ${ticketNumber}: ${complaint.title}.`,
        ipAddress: req.ip,
      });
      return complaint;
    });
    res.status(201).json({ complaint: created });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.patch('/complaints/:id', requireRoles('SUPER_ADMIN', 'WARDEN', 'STUDENT'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    status: z.enum(['SUBMITTED', 'UNDER_REVIEW', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED', 'REOPENED']),
    assignedStaffName: z.string().max(120).optional(),
    note: z.string().min(2).max(400),
    createMaintenanceTask: z.boolean().optional(),
    estimatedCost: z.coerce.number().min(0).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid complaint update details.' });
    return;
  }

  try {
    const updated = await dbStore.withTransaction((tx) => {
      const cmp = tx.complaints.find((c) => c.id === req.params.id);
      if (!cmp) throw Object.assign(new Error('Complaint not found.'), { status: 404 });

      if (req.user!.role === 'STUDENT') {
        const stu = tx.students.find((s) => s.userId === req.user!.id);
        if (!stu || cmp.studentId !== stu.id || parsed.data.status !== 'REOPENED') {
          throw Object.assign(new Error('Students can only reopen their own resolved/rejected complaints.'), { status: 403 });
        }
      } else if (req.user!.role === 'WARDEN' && !assertHostelAuthorized(req.user!, cmp.hostelId)) {
        throw Object.assign(new Error('Unauthorized hostel scope.'), { status: 403 });
      }

      if (!canTransitionComplaintStatus(cmp.status, parsed.data.status)) {
        throw Object.assign(new Error(`Invalid transition from ${cmp.status} to ${parsed.data.status}.`), { status: 400 });
      }

      const now = new Date().toISOString();
      cmp.status = parsed.data.status;
      if (parsed.data.assignedStaffName) cmp.assignedStaffName = parsed.data.assignedStaffName.trim();
      if (parsed.data.status === 'RESOLVED') {
        cmp.resolvedAt = now;
        cmp.resolutionNotes = parsed.data.note.trim();
      }
      cmp.history.push({
        status: parsed.data.status,
        note: parsed.data.note.trim(),
        actorName: req.user!.fullName,
        timestamp: now,
      });
      cmp.updatedAt = now;

      if (parsed.data.createMaintenanceTask && parsed.data.assignedStaffName) {
        tx.maintenanceRequests.unshift({
          id: genId('mnt'),
          complaintId: cmp.id,
          hostelId: cmp.hostelId,
          roomNumber: cmp.roomNumber,
          title: cmp.title,
          category: cmp.category,
          priority: 'MEDIUM',
          assignedStaffName: parsed.data.assignedStaffName.trim(),
          estimatedCost: parsed.data.estimatedCost || 0,
          actualCost: 0,
          status: 'OPEN',
          notes: parsed.data.note.trim(),
          createdByUserId: req.user!.id,
          createdAt: now,
          updatedAt: now,
        });
      }

      const student = tx.students.find((s) => s.id === cmp.studentId);
      if (student && req.user!.role !== 'STUDENT') {
        pushNotification(tx, {
          userId: student.userId,
          title: `Complaint ${cmp.ticketNumber} — ${cmp.status.replace('_', ' ')}`,
          message: parsed.data.note.trim(),
          type: cmp.status === 'RESOLVED' ? 'SUCCESS' : 'INFO',
          link: '/complaints',
        });
      }

      addAuditLog(tx, req.user!, {
        action: 'COMPLAINT_UPDATED',
        entityType: 'Complaint',
        entityId: cmp.id,
        details: `Updated ${cmp.ticketNumber} to ${cmp.status}. Note: ${parsed.data.note}`,
        ipAddress: req.ip,
      });
      return cmp;
    });
    res.json({ complaint: updated });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

// ================= MAINTENANCE =================
router.get('/maintenance', requireRoles('SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT'), (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;
  let items = db.maintenanceRequests;
  if (user.role === 'WARDEN') {
    items = items.filter((m) => user.assignedHostelIds.includes(m.hostelId));
  }
  const enriched = items.map((m) => ({
    ...m,
    hostelName: db.hostels.find((h) => h.id === m.hostelId)?.name || 'Unknown',
  }));
  res.json({ maintenanceRequests: enriched });
});

router.post('/maintenance', requireRoles('SUPER_ADMIN', 'WARDEN', 'STUDENT'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    hostelId: z.string().min(1).optional(),
    roomNumber: z.string().min(1).max(30),
    title: z.string().min(3).max(140),
    category: z.enum([
      'ELECTRICITY',
      'WATER',
      'CLEANING',
      'INTERNET',
      'FURNITURE',
      'BATHROOM',
      'ROOM_MAINTENANCE',
      'SECURITY',
      'OTHER',
    ]),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
    assignedStaffName: z.string().min(2).max(120).default('Pending Assignment'),
    estimatedCost: z.coerce.number().min(0).default(0),
    notes: z.string().max(400).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid maintenance request data.' });
    return;
  }

  try {
    const created = await dbStore.withTransaction((tx) => {
      let hostelId = parsed.data.hostelId;
      if (req.user!.role === 'STUDENT') {
        const stu = tx.students.find((s) => s.userId === req.user!.id);
        hostelId = stu?.hostelId || tx.hostels[0]?.id;
      }
      if (!hostelId) throw Object.assign(new Error('Hostel is required.'), { status: 400 });
      if (req.user!.role === 'WARDEN' && !assertHostelAuthorized(req.user!, hostelId)) {
        throw Object.assign(new Error('Unauthorized hostel.'), { status: 403 });
      }
      const now = new Date().toISOString();
      const item = {
        id: genId('mnt'),
        complaintId: null,
        hostelId,
        roomNumber: parsed.data.roomNumber.trim(),
        title: parsed.data.title.trim(),
        category: parsed.data.category,
        priority: parsed.data.priority,
        assignedStaffName: parsed.data.assignedStaffName.trim(),
        estimatedCost: parsed.data.estimatedCost,
        actualCost: 0,
        status: 'OPEN' as const,
        notes: parsed.data.notes.trim(),
        createdByUserId: req.user!.id,
        createdAt: now,
        updatedAt: now,
      };
      tx.maintenanceRequests.unshift(item);
      addAuditLog(tx, req.user!, {
        action: 'MAINTENANCE_CREATED',
        entityType: 'MaintenanceRequest',
        entityId: item.id,
        details: `Created maintenance task "${item.title}" for Room ${item.roomNumber}.`,
        ipAddress: req.ip,
      });
      return item;
    });
    res.status(201).json({ maintenanceRequest: created });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.patch('/maintenance/:id', requireRoles('SUPER_ADMIN', 'WARDEN'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    status: z.enum(['OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
    assignedStaffName: z.string().min(2).max(120).optional(),
    actualCost: z.coerce.number().min(0).optional(),
    notes: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid maintenance update.' });
    return;
  }

  try {
    const updated = await dbStore.withTransaction((tx) => {
      const m = tx.maintenanceRequests.find((item) => item.id === req.params.id);
      if (!m) throw Object.assign(new Error('Maintenance task not found.'), { status: 404 });
      if (!assertHostelAuthorized(req.user!, m.hostelId)) {
        throw Object.assign(new Error('Unauthorized hostel scope.'), { status: 403 });
      }
      if (parsed.data.status) m.status = parsed.data.status;
      if (parsed.data.assignedStaffName) m.assignedStaffName = parsed.data.assignedStaffName.trim();
      if (parsed.data.actualCost !== undefined) m.actualCost = parsed.data.actualCost;
      if (parsed.data.notes !== undefined) m.notes = parsed.data.notes.trim();
      if (parsed.data.status === 'COMPLETED') m.completedAt = new Date().toISOString();
      m.updatedAt = new Date().toISOString();
      return m;
    });
    res.json({ maintenanceRequest: updated });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

// ================= VISITORS =================
router.get('/visitors', requireRoles('SUPER_ADMIN', 'WARDEN', 'STUDENT'), (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;
  let items = db.visitors;
  if (user.role === 'STUDENT') {
    const stu = db.students.find((s) => s.userId === user.id);
    items = stu ? items.filter((v) => v.studentId === stu.id) : [];
  } else if (user.role === 'WARDEN') {
    items = items.filter((v) => user.assignedHostelIds.includes(v.hostelId));
  }
  const enriched = items.map((v) => ({
    ...v,
    studentName: db.students.find((s) => s.id === v.studentId)?.fullName || 'Unknown',
    hostelName: db.hostels.find((h) => h.id === v.hostelId)?.name || 'Unknown',
  }));
  res.json({ visitors: enriched });
});

router.post('/visitors', requireRoles('SUPER_ADMIN', 'WARDEN', 'STUDENT'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    studentId: z.string().min(1).optional(),
    visitorName: z.string().min(2).max(120),
    phoneNumber: z.string().min(7).max(24),
    identityDocRef: z.string().min(3).max(80),
    purpose: z.string().min(3).max(240),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid visitor registration fields.' });
    return;
  }

  try {
    const created = await dbStore.withTransaction((tx) => {
      const stu =
        req.user!.role === 'STUDENT'
          ? tx.students.find((s) => s.userId === req.user!.id)
          : tx.students.find((s) => s.id === parsed.data.studentId);
      if (!stu || !stu.hostelId) {
        throw Object.assign(new Error('Resident student with active hostel allocation required.'), { status: 400 });
      }
      if (req.user!.role === 'WARDEN' && !assertHostelAuthorized(req.user!, stu.hostelId)) {
        throw Object.assign(new Error('Unauthorized hostel.'), { status: 403 });
      }
      const now = new Date().toISOString();
      const autoApprove = req.user!.role === 'SUPER_ADMIN' || req.user!.role === 'WARDEN';
      const vis = {
        id: genId('vis'),
        hostelId: stu.hostelId,
        studentId: stu.id,
        visitorName: parsed.data.visitorName.trim(),
        phoneNumber: parsed.data.phoneNumber.trim(),
        identityDocRef: parsed.data.identityDocRef.trim(),
        purpose: parsed.data.purpose.trim(),
        entryTime: autoApprove ? now : null,
        exitTime: null,
        approvalStatus: autoApprove ? ('APPROVED' as const) : ('PENDING' as const),
        approvedByUserId: autoApprove ? req.user!.id : null,
        createdAt: now,
        updatedAt: now,
      };
      tx.visitors.unshift(vis);
      addAuditLog(tx, req.user!, {
        action: 'VISITOR_REGISTERED',
        entityType: 'Visitor',
        entityId: vis.id,
        details: `Registered visitor ${vis.visitorName} for student ${stu.fullName}.`,
        ipAddress: req.ip,
      });
      return vis;
    });
    res.status(201).json({ visitor: created });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.patch('/visitors/:id', requireRoles('SUPER_ADMIN', 'WARDEN'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    action: z.enum(['APPROVE', 'REJECT', 'CHECK_IN', 'CHECK_OUT']),
    remarks: z.string().max(240).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid visitor action.' });
    return;
  }

  try {
    const updated = await dbStore.withTransaction((tx) => {
      const vis = tx.visitors.find((v) => v.id === req.params.id);
      if (!vis) throw Object.assign(new Error('Visitor record not found.'), { status: 404 });
      if (!assertHostelAuthorized(req.user!, vis.hostelId)) {
        throw Object.assign(new Error('Unauthorized hostel scope.'), { status: 403 });
      }
      const now = new Date().toISOString();
      if (parsed.data.action === 'APPROVE') {
        vis.approvalStatus = 'APPROVED';
        vis.approvedByUserId = req.user!.id;
        vis.entryTime = vis.entryTime || now;
      } else if (parsed.data.action === 'REJECT') {
        vis.approvalStatus = 'REJECTED';
        vis.approvedByUserId = req.user!.id;
      } else if (parsed.data.action === 'CHECK_IN') {
        vis.entryTime = now;
      } else if (parsed.data.action === 'CHECK_OUT') {
        vis.exitTime = now;
      }
      if (parsed.data.remarks) vis.remarks = parsed.data.remarks.trim();
      vis.updatedAt = now;

      addAuditLog(tx, req.user!, {
        action: `VISITOR_${parsed.data.action}`,
        entityType: 'Visitor',
        entityId: vis.id,
        details: `Visitor ${vis.visitorName} marked ${parsed.data.action}.`,
        ipAddress: req.ip,
      });

      const stu = tx.students.find((s) => s.id === vis.studentId);
      if (stu) {
        pushNotification(tx, {
          userId: stu.userId,
          title: `Visitor Update: ${vis.visitorName}`,
          message: `Visitor request status updated (${parsed.data.action.replace('_', ' ')}).`,
          type: parsed.data.action === 'REJECT' ? 'WARNING' : 'INFO',
          link: '/visitors',
        });
      }
      return vis;
    });
    res.json({ visitor: updated });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

// ================= LEAVE REQUESTS =================
router.get('/leaves', requireRoles('SUPER_ADMIN', 'WARDEN', 'STUDENT'), (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;
  let items = db.leaveRequests;
  if (user.role === 'STUDENT') {
    const stu = db.students.find((s) => s.userId === user.id);
    items = stu ? items.filter((l) => l.studentId === stu.id) : [];
  } else if (user.role === 'WARDEN') {
    items = items.filter((l) => user.assignedHostelIds.includes(l.hostelId));
  }
  const enriched = items.map((l) => ({
    ...l,
    studentName: db.students.find((s) => s.id === l.studentId)?.fullName || 'Unknown',
    studentCode: db.students.find((s) => s.id === l.studentId)?.studentIdCode || '—',
    hostelName: db.hostels.find((h) => h.id === l.hostelId)?.name || 'Unknown',
  }));
  res.json({ leaveRequests: enriched });
});

router.post('/leaves', requireRoles('STUDENT'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    reason: z.string().min(5).max(400),
    destination: z.string().min(2).max(160),
    departureDate: z.string().min(8),
    expectedReturnDate: z.string().min(8),
    guardianContact: z.string().min(7).max(24),
    supportingDocUrl: z
      .string()
      .max(260)
      .nullable()
      .optional()
      .refine((val) => isSafeInternalAttachmentUrl(val), {
        message: 'Supporting document URL must reference a valid server-uploaded file.',
      }),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid leave application fields.' });
    return;
  }

  try {
    const created = await dbStore.withTransaction((tx) => {
      const stu = tx.students.find((s) => s.userId === req.user!.id);
      if (!stu || !stu.hostelId) {
        throw Object.assign(new Error('Active hostel allocation required to apply for leave.'), { status: 400 });
      }
      const now = new Date().toISOString();
      const leave = {
        id: genId('lv'),
        studentId: stu.id,
        hostelId: stu.hostelId,
        reason: parsed.data.reason.trim(),
        destination: parsed.data.destination.trim(),
        departureDate: parsed.data.departureDate,
        expectedReturnDate: parsed.data.expectedReturnDate,
        guardianContact: parsed.data.guardianContact.trim(),
        supportingDocUrl: parsed.data.supportingDocUrl || null,
        status: 'PENDING' as const,
        createdAt: now,
        updatedAt: now,
      };
      tx.leaveRequests.unshift(leave);

      const hostel = tx.hostels.find((h) => h.id === stu.hostelId);
      if (hostel?.wardenId) {
        pushNotification(tx, {
          userId: hostel.wardenId,
          title: 'New Leave Application',
          message: `${stu.fullName} requested leave to ${leave.destination} (${leave.departureDate} to ${leave.expectedReturnDate}).`,
          type: 'INFO',
          link: '/visitors',
        });
      }
      return leave;
    });
    res.status(201).json({ leaveRequest: created });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.patch('/leaves/:id', requireRoles('SUPER_ADMIN', 'WARDEN'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    status: z.enum(['APPROVED', 'REJECTED']),
    wardenRemarks: z.string().min(2).max(300),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide status and warden remarks.' });
    return;
  }

  try {
    const updated = await dbStore.withTransaction((tx) => {
      const lv = tx.leaveRequests.find((l) => l.id === req.params.id);
      if (!lv) throw Object.assign(new Error('Leave request not found.'), { status: 404 });
      if (!assertHostelAuthorized(req.user!, lv.hostelId)) {
        throw Object.assign(new Error('Unauthorized hostel scope.'), { status: 403 });
      }
      const now = new Date().toISOString();
      lv.status = parsed.data.status;
      lv.wardenRemarks = parsed.data.wardenRemarks.trim();
      lv.reviewedByUserId = req.user!.id;
      lv.reviewedAt = now;
      lv.updatedAt = now;

      addAuditLog(tx, req.user!, {
        action: `LEAVE_${lv.status}`,
        entityType: 'LeaveRequest',
        entityId: lv.id,
        details: `${lv.status} leave request for student ${lv.studentId}. Remarks: ${lv.wardenRemarks}`,
        ipAddress: req.ip,
      });

      const stu = tx.students.find((s) => s.id === lv.studentId);
      if (stu) {
        pushNotification(tx, {
          userId: stu.userId,
          title: `Leave Request ${lv.status}`,
          message: `Your leave to ${lv.destination} was ${lv.status.toLowerCase()}. Remarks: ${lv.wardenRemarks}`,
          type: lv.status === 'APPROVED' ? 'SUCCESS' : 'WARNING',
          link: '/visitors',
        });
      }
      return lv;
    });
    res.json({ leaveRequest: updated });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

// ================= ATTENDANCE =================
router.get('/attendance', (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;
  const { date, hostelId } = req.query as Record<string, string | undefined>;

  let records = db.attendance;
  if (user.role === 'STUDENT') {
    const stu = db.students.find((s) => s.userId === user.id);
    records = stu ? records.filter((a) => a.studentId === stu.id) : [];
  } else if (user.role === 'WARDEN') {
    records = records.filter((a) => user.assignedHostelIds.includes(a.hostelId));
  }
  if (date) records = records.filter((a) => a.date === date);
  if (hostelId) {
    if (user.role === 'WARDEN' && !assertHostelAuthorized(user, hostelId)) {
      res.status(403).json({ error: 'Access denied to unassigned hostel attendance.' });
      return;
    }
    records = records.filter((a) => a.hostelId === hostelId);
  }

  const enriched = records.map((a) => {
    const stu = db.students.find((s) => s.id === a.studentId);
    const room = stu?.roomId ? db.rooms.find((r) => r.id === stu.roomId) : null;
    const hostel = db.hostels.find((h) => h.id === a.hostelId);
    return {
      ...a,
      studentName: stu?.fullName || 'Unknown',
      studentCode: stu?.studentIdCode || '—',
      roomNumber: room?.roomNumber || '—',
      hostelName: hostel?.name || '—',
    };
  });
  res.json({ attendance: enriched });
});

router.post('/attendance', requireRoles('SUPER_ADMIN', 'WARDEN'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    studentId: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    status: z.enum(['PRESENT', 'ABSENT', 'ON_LEAVE']),
    correctionReason: z.string().max(240).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid attendance fields.' });
    return;
  }

  try {
    const record = await dbStore.withTransaction((tx) => {
      const stu = tx.students.find((s) => s.id === parsed.data.studentId);
      if (!stu || !stu.hostelId) {
        throw Object.assign(new Error('Resident student with active hostel required.'), { status: 400 });
      }
      if (!assertHostelAuthorized(req.user!, stu.hostelId)) {
        throw Object.assign(new Error('Unauthorized hostel scope.'), { status: 403 });
      }
      const now = new Date().toISOString();
      const existing = tx.attendance.find((a) => a.studentId === stu.id && a.date === parsed.data.date);
      if (existing) {
        if (!parsed.data.correctionReason || parsed.data.correctionReason.trim().length < 3) {
          throw Object.assign(new Error('An audit correction reason is required when modifying existing attendance.'), {
            status: 400,
          });
        }
        const prev = existing.status;
        existing.status = parsed.data.status;
        existing.correctionReason = parsed.data.correctionReason.trim();
        existing.correctedByUserId = req.user!.id;
        existing.updatedAt = now;
        addAuditLog(tx, req.user!, {
          action: 'ATTENDANCE_CORRECTED',
          entityType: 'Attendance',
          entityId: existing.id,
          details: `Corrected ${stu.fullName} (${parsed.data.date}) from ${prev} to ${parsed.data.status}. Reason: ${existing.correctionReason}`,
          ipAddress: req.ip,
        });
        return existing;
      }

      const created = {
        id: genId('att'),
        studentId: stu.id,
        hostelId: stu.hostelId,
        date: parsed.data.date,
        status: parsed.data.status,
        markedByUserId: req.user!.id,
        createdAt: now,
        updatedAt: now,
      };
      tx.attendance.unshift(created);
      return created;
    });
    res.status(201).json({ attendance: record });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

// ================= ANNOUNCEMENTS =================
router.get('/announcements', (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;
  let items = db.announcements;
  if (user.role === 'STUDENT') {
    const stu = db.students.find((s) => s.userId === user.id);
    items = items.filter((a) => a.hostelId === null || (stu?.hostelId && a.hostelId === stu.hostelId));
  } else if (user.role === 'WARDEN') {
    items = items.filter((a) => a.hostelId === null || user.assignedHostelIds.includes(a.hostelId));
  }
  const enriched = items.map((a) => ({
    ...a,
    hostelName: a.hostelId ? db.hostels.find((h) => h.id === a.hostelId)?.name || 'Hostel' : 'All Hostels',
  }));
  res.json({ announcements: enriched });
});

router.post('/announcements', requireRoles('SUPER_ADMIN', 'WARDEN'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    hostelId: z.string().nullable().optional(),
    title: z.string().min(4).max(140),
    content: z.string().min(8).max(2000),
    category: z.enum(['HOSTEL_NOTICE', 'MAINTENANCE', 'FEE_REMINDER', 'EVENT', 'EMERGENCY', 'RULE_UPDATE']),
    pinned: z.boolean().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid announcement fields.' });
    return;
  }

  const targetHostelId = parsed.data.hostelId || null;
  if (req.user!.role === 'WARDEN') {
    if (!targetHostelId || !assertHostelAuthorized(req.user!, targetHostelId)) {
      res.status(403).json({ error: 'Wardens can only publish notices to their assigned hostels.' });
      return;
    }
  }

  const created = await dbStore.withTransaction((tx) => {
    const now = new Date().toISOString();
    const ann = {
      id: genId('ann'),
      hostelId: targetHostelId,
      title: parsed.data.title.trim(),
      content: parsed.data.content.trim(),
      category: parsed.data.category,
      pinned: parsed.data.pinned,
      publishedByUserId: req.user!.id,
      publishedByName: req.user!.fullName,
      createdAt: now,
      updatedAt: now,
    };
    tx.announcements.unshift(ann);

    const recipients = tx.students.filter((s) => !targetHostelId || s.hostelId === targetHostelId);
    for (const stu of recipients) {
      pushNotification(tx, {
        userId: stu.userId,
        title: `Notice: ${ann.title}`,
        message: ann.content.slice(0, 120),
        type: ann.category === 'EMERGENCY' ? 'ALERT' : 'INFO',
        link: '/attendance',
      });
    }
    const io = getSocketServer();
    if (io) {
      if (targetHostelId) {
        io.to('role:SUPER_ADMIN').to('role:WARDEN').emit('announcement:new', ann);
        for (const stu of recipients) {
          io.to(`user:${stu.userId}`).emit('announcement:new', ann);
        }
      } else {
        io.emit('announcement:new', ann);
      }
    }
    return ann;
  });

  res.status(201).json({ announcement: created });
});

// ================= NOTIFICATIONS =================
router.get('/notifications', (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const mine = db.notifications.filter((n) => n.userId === req.user!.id);
  res.json({
    notifications: mine,
    unreadCount: mine.filter((n) => !n.isRead).length,
  });
});

router.patch('/notifications/:id/read', async (req: AuthenticatedRequest, res) => {
  await dbStore.withTransaction((tx) => {
    const n = tx.notifications.find((item) => item.id === req.params.id && item.userId === req.user!.id);
    if (n) n.isRead = true;
  });
  res.json({ success: true });
});

router.post('/notifications/read-all', async (req: AuthenticatedRequest, res) => {
  await dbStore.withTransaction((tx) => {
    for (const n of tx.notifications) {
      if (n.userId === req.user!.id) n.isRead = true;
    }
  });
  res.json({ success: true });
});

// ================= REPORTS, AUDIT LOGS & SETTINGS =================
router.get('/audit-logs', requireRoles('SUPER_ADMIN'), (_req, res) => {
  const db = dbStore.getSnapshot();
  res.json({ auditLogs: db.auditLogs });
});

router.get('/reports/summary', requireRoles('SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT'), (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;
  const allowedHostelIds =
    user.role === 'WARDEN' ? new Set(user.assignedHostelIds) : new Set(db.hostels.map((h) => h.id));

  const occupancy = db.hostels
    .filter((h) => allowedHostelIds.has(h.id))
    .map((h) => {
      const rooms = db.rooms.filter((r) => r.hostelId === h.id);
      const totalBeds = rooms.reduce((s, r) => s + r.bedCapacity, 0);
      const occupiedBeds = rooms.reduce((s, r) => s + r.occupiedBeds, 0);
      const availableBeds = rooms.reduce((s, r) => s + r.availableBeds, 0);
      return {
        hostelName: h.name,
        code: h.code,
        genderEligibility: h.genderEligibility,
        rooms: rooms.length,
        totalBeds,
        occupiedBeds,
        availableBeds,
        occupancyPercent: totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0,
      };
    });

  const financial = db.hostels
    .filter((h) => allowedHostelIds.has(h.id))
    .map((h) => {
      const invs = db.invoices.filter((i) => i.hostelId === h.id && i.status !== 'CANCELLED');
      const billed = invs.reduce((s, i) => s + i.totalAmount, 0);
      const collected = invs.reduce((s, i) => s + i.paidAmount, 0);
      const pending = invs.reduce((s, i) => s + i.balanceDue, 0);
      return { hostelName: h.name, invoicesCount: invs.length, billed, collected, pending };
    });

  const maintenance = db.maintenanceRequests
    .filter((m) => allowedHostelIds.has(m.hostelId))
    .map((m) => ({
      id: m.id,
      hostelName: db.hostels.find((h) => h.id === m.hostelId)?.name || '—',
      roomNumber: m.roomNumber,
      title: m.title,
      category: m.category,
      priority: m.priority,
      status: m.status,
      estimatedCost: m.estimatedCost,
      actualCost: m.actualCost,
      assignedStaffName: m.assignedStaffName,
    }));

  const resolvedComplaints = db.complaints.filter(
    (c) => allowedHostelIds.has(c.hostelId) && c.resolvedAt
  );
  const avgResolutionHours =
    resolvedComplaints.length > 0
      ? Math.round(
          resolvedComplaints.reduce((sum, c) => {
            const diff = new Date(c.resolvedAt!).getTime() - new Date(c.submittedAt).getTime();
            return sum + Math.max(1, diff / (1000 * 60 * 60));
          }, 0) / resolvedComplaints.length
        )
      : 0;

  res.json({ occupancy, financial, maintenance, avgResolutionHours });
});

router.get('/settings', (_req, res) => {
  const db = dbStore.getSnapshot();
  res.json({
    settings: {
      ...db.settings,
      razorpayEnabled: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
      mongoConnected: dbStore.isMongoConnected(),
    },
  });
});

router.patch('/settings', requireRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    universityName: z.string().min(3).max(160).optional(),
    academicSession: z.string().min(3).max(80).optional(),
    curfewTime: z.string().min(3).max(30).optional(),
    visitorHours: z.string().min(3).max(60).optional(),
    lateFeeGraceDays: z.coerce.number().int().min(0).max(30).optional(),
    hostelRules: z.array(z.string().min(3).max(300)).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings fields.' });
    return;
  }

  const updated = await dbStore.withTransaction((tx) => {
    Object.assign(tx.settings, parsed.data);
    addAuditLog(tx, req.user!, {
      action: 'SETTINGS_UPDATED',
      entityType: 'PlatformSettings',
      entityId: 'global',
      details: 'Updated university hostel platform configuration.',
      ipAddress: req.ip,
    });
    return tx.settings;
  });
  res.json({ settings: updated });
});

export default router;
