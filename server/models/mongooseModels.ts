import mongoose, { Schema } from 'mongoose';

/**
 * Complete MongoDB Mongoose schemas & models for all 19 entities.
 * Connected automatically when MONGODB_URI is configured in environment variables.
 */

const userSchema = new Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    phone: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT', 'STUDENT'], required: true, index: true },
    status: { type: String, enum: ['ACTIVE', 'SUSPENDED'], default: 'ACTIVE' },
    assignedHostelIds: [{ type: Schema.Types.ObjectId, ref: 'Hostel' }],
    avatarUrl: { type: String },
    refreshTokenHashes: [{ type: String, select: false }],
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date },
  },
  { timestamps: true }
);

const hostelSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    type: { type: String, enum: ['UNDERGRADUATE', 'POSTGRADUATE', 'SCHOLARS', 'MIXED'], required: true },
    address: { type: String, required: true },
    genderEligibility: { type: String, enum: ['MALE', 'FEMALE', 'CO_ED'], required: true },
    wardenId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    contactPhone: { type: String, required: true },
    contactEmail: { type: String, required: true },
    totalCapacity: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE', 'UNDER_RENOVATION'], default: 'ACTIVE' },
  },
  { timestamps: true }
);

const buildingSchema = new Schema(
  {
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    floorsCount: { type: Number, required: true, min: 1 },
  },
  { timestamps: true }
);
buildingSchema.index({ hostelId: 1, code: 1 }, { unique: true });

const floorSchema = new Schema(
  {
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', required: true, index: true },
    buildingId: { type: Schema.Types.ObjectId, ref: 'Building', required: true, index: true },
    floorNumber: { type: Number, required: true, min: 0 },
    label: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);
floorSchema.index({ buildingId: 1, floorNumber: 1 }, { unique: true });

const roomSchema = new Schema(
  {
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', required: true, index: true },
    buildingId: { type: Schema.Types.ObjectId, ref: 'Building', required: true },
    floorId: { type: Schema.Types.ObjectId, ref: 'Floor', required: true },
    roomNumber: { type: String, required: true, trim: true },
    roomType: { type: String, enum: ['SINGLE', 'DOUBLE', 'TRIPLE', 'FOUR_SHARING', 'CUSTOM'], required: true },
    bedCapacity: { type: Number, required: true, min: 1, max: 12 },
    occupiedBeds: { type: Number, default: 0, min: 0 },
    availableBeds: { type: Number, required: true, min: 0 },
    monthlyFee: { type: Number, required: true, min: 0 },
    facilities: [{ type: String }],
    status: {
      type: String,
      enum: ['AVAILABLE', 'PARTIALLY_OCCUPIED', 'FULLY_OCCUPIED', 'UNDER_MAINTENANCE', 'INACTIVE'],
      default: 'AVAILABLE',
      index: true,
    },
  },
  { timestamps: true }
);
roomSchema.index({ hostelId: 1, roomNumber: 1 }, { unique: true });

const bedSchema = new Schema(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true, index: true },
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', required: true, index: true },
    bedLabel: { type: String, required: true, trim: true },
    status: { type: String, enum: ['AVAILABLE', 'OCCUPIED', 'MAINTENANCE'], default: 'AVAILABLE', index: true },
    occupantStudentId: { type: Schema.Types.ObjectId, ref: 'Student', default: null },
  },
  { timestamps: true }
);
bedSchema.index({ roomId: 1, bedLabel: 1 }, { unique: true });

const studentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    studentIdCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, required: true },
    gender: { type: String, enum: ['MALE', 'FEMALE', 'OTHER'], required: true },
    course: { type: String, required: true },
    department: { type: String, required: true },
    academicYear: { type: String, required: true },
    emergencyContactName: { type: String, required: true },
    emergencyContactPhone: { type: String, required: true },
    guardianName: { type: String, required: true },
    guardianPhone: { type: String, required: true },
    guardianRelation: { type: String, required: true },
    address: { type: String, required: true },
    identityDocType: { type: String, required: true },
    identityDocRef: { type: String, required: true },
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', default: null, index: true },
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', default: null },
    bedId: { type: Schema.Types.ObjectId, ref: 'Bed', default: null },
    status: { type: String, enum: ['ACTIVE', 'CHECKED_OUT', 'SUSPENDED'], default: 'ACTIVE' },
  },
  { timestamps: true }
);

const roomAllocationSchema = new Schema(
  {
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', required: true, index: true },
    buildingId: { type: Schema.Types.ObjectId, ref: 'Building', required: true },
    floorId: { type: Schema.Types.ObjectId, ref: 'Floor', required: true },
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    bedId: { type: Schema.Types.ObjectId, ref: 'Bed', required: true },
    allocationDate: { type: Date, required: true },
    checkInDate: { type: Date, default: null },
    expectedCheckoutDate: { type: Date, required: true },
    actualCheckoutDate: { type: Date, default: null },
    securityDeposit: { type: Number, required: true, min: 0 },
    depositAdjusted: { type: Number, default: 0, min: 0 },
    finalPendingDues: { type: Number, default: 0 },
    status: { type: String, enum: ['ACTIVE', 'CHECKED_IN', 'TRANSFERRED', 'CHECKED_OUT'], default: 'ACTIVE', index: true },
    transferFromRoomId: { type: Schema.Types.ObjectId, ref: 'Room', default: null },
    transferReason: { type: String, default: null },
    allocatedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

const feeStructureSchema = new Schema(
  {
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', required: true, index: true },
    name: { type: String, required: true },
    category: {
      type: String,
      enum: ['ADMISSION', 'MONTHLY_HOSTEL', 'SECURITY_DEPOSIT', 'MESS', 'ELECTRICITY', 'MAINTENANCE', 'LATE_PAYMENT', 'OTHER'],
      required: true,
    },
    roomType: { type: String, enum: ['SINGLE', 'DOUBLE', 'TRIPLE', 'FOUR_SHARING', 'CUSTOM', 'ALL'], default: 'ALL' },
    amount: { type: Number, required: true, min: 0 },
    frequency: { type: String, enum: ['ONE_TIME', 'MONTHLY', 'SEMESTER'], default: 'MONTHLY' },
    dueDayOfMonth: { type: Number, default: 10, min: 1, max: 28 },
    lateFeePerDay: { type: Number, default: 50, min: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const invoiceSchema = new Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', required: true, index: true },
    billingPeriod: { type: String, required: true },
    items: [
      {
        category: { type: String, required: true },
        description: { type: String, required: true },
        amount: { type: Number, required: true, min: 0 },
      },
    ],
    subtotal: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    discountReason: { type: String, default: null },
    lateFeeAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    refundedAmount: { type: Number, default: 0, min: 0 },
    balanceDue: { type: Number, required: true, min: 0 },
    dueDate: { type: Date, required: true },
    status: {
      type: String,
      enum: ['PENDING', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'REFUNDED', 'CANCELLED'],
      default: 'PENDING',
      index: true,
    },
    createdByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

const paymentSchema = new Schema(
  {
    receiptNumber: { type: String, required: true, unique: true },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', required: true },
    amount: { type: Number, required: true, min: 0.01 },
    type: { type: String, enum: ['PAYMENT', 'REFUND'], default: 'PAYMENT' },
    method: { type: String, enum: ['MANUAL_CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE', 'RAZORPAY_TEST'], required: true },
    referenceId: { type: String, required: true, unique: true },
    gatewayOrderId: { type: String, default: null },
    gatewayPaymentId: { type: String, default: null, sparse: true },
    notes: { type: String, default: null },
    recordedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    paidAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const complaintSchema = new Schema(
  {
    ticketNumber: { type: String, required: true, unique: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', required: true, index: true },
    roomNumber: { type: String, required: true },
    title: { type: String, required: true },
    category: {
      type: String,
      enum: ['ELECTRICITY', 'WATER', 'CLEANING', 'INTERNET', 'FURNITURE', 'BATHROOM', 'ROOM_MAINTENANCE', 'SECURITY', 'OTHER'],
      required: true,
    },
    description: { type: String, required: true },
    attachmentUrl: { type: String, default: null },
    status: {
      type: String,
      enum: ['SUBMITTED', 'UNDER_REVIEW', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED', 'REOPENED'],
      default: 'SUBMITTED',
      index: true,
    },
    assignedStaffName: { type: String, default: null },
    resolutionNotes: { type: String, default: null },
    submittedAt: { type: Date, default: Date.now },
    resolvedAt: { type: Date, default: null },
    history: [
      {
        status: String,
        note: String,
        actorName: String,
        timestamp: Date,
      },
    ],
  },
  { timestamps: true }
);

const maintenanceRequestSchema = new Schema(
  {
    complaintId: { type: Schema.Types.ObjectId, ref: 'Complaint', default: null },
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', required: true, index: true },
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', default: null },
    roomNumber: { type: String, required: true },
    title: { type: String, required: true },
    category: { type: String, required: true },
    priority: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], default: 'MEDIUM' },
    assignedStaffName: { type: String, required: true },
    estimatedCost: { type: Number, default: 0, min: 0 },
    actualCost: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'], default: 'OPEN', index: true },
    notes: { type: String, default: '' },
    createdByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const visitorSchema = new Schema(
  {
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    visitorName: { type: String, required: true },
    phoneNumber: { type: String, required: true },
    identityDocRef: { type: String, required: true },
    purpose: { type: String, required: true },
    entryTime: { type: Date, default: null },
    exitTime: { type: Date, default: null },
    approvalStatus: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING', index: true },
    approvedByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    remarks: { type: String, default: null },
  },
  { timestamps: true }
);

const leaveRequestSchema = new Schema(
  {
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', required: true, index: true },
    reason: { type: String, required: true },
    destination: { type: String, required: true },
    departureDate: { type: Date, required: true },
    expectedReturnDate: { type: Date, required: true },
    guardianContact: { type: String, required: true },
    supportingDocUrl: { type: String, default: null },
    status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING', index: true },
    wardenRemarks: { type: String, default: null },
    reviewedByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const attendanceSchema = new Schema(
  {
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', required: true, index: true },
    date: { type: String, required: true },
    status: { type: String, enum: ['PRESENT', 'ABSENT', 'ON_LEAVE'], required: true },
    markedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    correctionReason: { type: String, default: null },
    correctedByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);
attendanceSchema.index({ studentId: 1, date: 1 }, { unique: true });

const announcementSchema = new Schema(
  {
    hostelId: { type: Schema.Types.ObjectId, ref: 'Hostel', default: null, index: true },
    title: { type: String, required: true },
    content: { type: String, required: true },
    category: {
      type: String,
      enum: ['HOSTEL_NOTICE', 'MAINTENANCE', 'FEE_REMINDER', 'EVENT', 'EMERGENCY', 'RULE_UPDATE'],
      required: true,
    },
    pinned: { type: Boolean, default: false },
    publishedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    publishedByName: { type: String, required: true },
  },
  { timestamps: true }
);

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    type: { type: String, enum: ['INFO', 'SUCCESS', 'WARNING', 'ALERT'], default: 'INFO' },
    link: { type: String },
    isRead: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

const auditLogSchema = new Schema(
  {
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, enum: ['SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT', 'STUDENT'], required: true },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true },
    entityId: { type: String, required: true },
    details: { type: String, required: true },
    ipAddress: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const MongooseModels = {
  User: mongoose.models.User || mongoose.model('User', userSchema),
  Hostel: mongoose.models.Hostel || mongoose.model('Hostel', hostelSchema),
  Building: mongoose.models.Building || mongoose.model('Building', buildingSchema),
  Floor: mongoose.models.Floor || mongoose.model('Floor', floorSchema),
  Room: mongoose.models.Room || mongoose.model('Room', roomSchema),
  Bed: mongoose.models.Bed || mongoose.model('Bed', bedSchema),
  Student: mongoose.models.Student || mongoose.model('Student', studentSchema),
  RoomAllocation: mongoose.models.RoomAllocation || mongoose.model('RoomAllocation', roomAllocationSchema),
  FeeStructure: mongoose.models.FeeStructure || mongoose.model('FeeStructure', feeStructureSchema),
  Invoice: mongoose.models.Invoice || mongoose.model('Invoice', invoiceSchema),
  Payment: mongoose.models.Payment || mongoose.model('Payment', paymentSchema),
  Complaint: mongoose.models.Complaint || mongoose.model('Complaint', complaintSchema),
  MaintenanceRequest: mongoose.models.MaintenanceRequest || mongoose.model('MaintenanceRequest', maintenanceRequestSchema),
  Visitor: mongoose.models.Visitor || mongoose.model('Visitor', visitorSchema),
  LeaveRequest: mongoose.models.LeaveRequest || mongoose.model('LeaveRequest', leaveRequestSchema),
  Attendance: mongoose.models.Attendance || mongoose.model('Attendance', attendanceSchema),
  Announcement: mongoose.models.Announcement || mongoose.model('Announcement', announcementSchema),
  Notification: mongoose.models.Notification || mongoose.model('Notification', notificationSchema),
  AuditLog: mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema),
};
