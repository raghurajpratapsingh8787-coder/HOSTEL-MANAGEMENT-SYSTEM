export type UserRole = 'SUPER_ADMIN' | 'WARDEN' | 'ACCOUNTANT' | 'STUDENT';

export type Gender = 'MALE' | 'FEMALE' | 'OTHER';
export type GenderEligibility = 'MALE' | 'FEMALE' | 'CO_ED';
export type HostelStatus = 'ACTIVE' | 'INACTIVE' | 'UNDER_RENOVATION';

export type RoomType = 'SINGLE' | 'DOUBLE' | 'TRIPLE' | 'FOUR_SHARING' | 'CUSTOM';
export type RoomStatus =
  | 'AVAILABLE'
  | 'PARTIALLY_OCCUPIED'
  | 'FULLY_OCCUPIED'
  | 'UNDER_MAINTENANCE'
  | 'INACTIVE';

export type BedStatus = 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE';
export type AllocationStatus = 'ACTIVE' | 'CHECKED_IN' | 'TRANSFERRED' | 'CHECKED_OUT';

export type FeeCategory =
  | 'ADMISSION'
  | 'MONTHLY_HOSTEL'
  | 'SECURITY_DEPOSIT'
  | 'MESS'
  | 'ELECTRICITY'
  | 'MAINTENANCE'
  | 'LATE_PAYMENT'
  | 'OTHER';

export type PaymentStatus =
  | 'PENDING'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'OVERDUE'
  | 'REFUNDED'
  | 'CANCELLED';

export type PaymentMethod = 'MANUAL_CASH' | 'BANK_TRANSFER' | 'UPI' | 'CHEQUE' | 'RAZORPAY_TEST';

export type ComplaintCategory =
  | 'ELECTRICITY'
  | 'WATER'
  | 'CLEANING'
  | 'INTERNET'
  | 'FURNITURE'
  | 'BATHROOM'
  | 'ROOM_MAINTENANCE'
  | 'SECURITY'
  | 'OTHER';

export type ComplaintStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'RESOLVED'
  | 'REJECTED'
  | 'REOPENED';

export type MaintenancePriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'ON_LEAVE';
export type AnnouncementCategory =
  | 'HOSTEL_NOTICE'
  | 'MAINTENANCE'
  | 'FEE_REMINDER'
  | 'EVENT'
  | 'EMERGENCY'
  | 'RULE_UPDATE';

export interface UserRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: UserRole;
  status: 'ACTIVE' | 'SUSPENDED';
  assignedHostelIds: string[];
  avatarUrl?: string;
  refreshTokenHashes: string[];
  passwordResetTokenHash?: string | null;
  passwordResetExpiresAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HostelRecord {
  id: string;
  name: string;
  code: string;
  type: 'UNDERGRADUATE' | 'POSTGRADUATE' | 'SCHOLARS' | 'MIXED';
  address: string;
  genderEligibility: GenderEligibility;
  wardenId: string | null;
  contactPhone: string;
  contactEmail: string;
  totalCapacity: number;
  status: HostelStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BuildingRecord {
  id: string;
  hostelId: string;
  name: string;
  code: string;
  floorsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface FloorRecord {
  id: string;
  hostelId: string;
  buildingId: string;
  floorNumber: number;
  label: string;
  createdAt: string;
  updatedAt: string;
}

export interface RoomRecord {
  id: string;
  hostelId: string;
  buildingId: string;
  floorId: string;
  roomNumber: string;
  roomType: RoomType;
  bedCapacity: number;
  occupiedBeds: number;
  availableBeds: number;
  monthlyFee: number;
  facilities: string[];
  status: RoomStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BedRecord {
  id: string;
  roomId: string;
  hostelId: string;
  bedLabel: string;
  status: BedStatus;
  occupantStudentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StudentRecord {
  id: string;
  userId: string;
  studentIdCode: string;
  fullName: string;
  email: string;
  phone: string;
  gender: Gender;
  course: string;
  department: string;
  academicYear: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelation: string;
  address: string;
  identityDocType: string;
  identityDocRef: string;
  hostelId: string | null;
  roomId: string | null;
  bedId: string | null;
  status: 'ACTIVE' | 'CHECKED_OUT' | 'SUSPENDED';
  createdAt: string;
  updatedAt: string;
}

export interface RoomAllocationRecord {
  id: string;
  studentId: string;
  hostelId: string;
  buildingId: string;
  floorId: string;
  roomId: string;
  bedId: string;
  allocationDate: string;
  checkInDate: string | null;
  expectedCheckoutDate: string;
  actualCheckoutDate: string | null;
  securityDeposit: number;
  depositAdjusted: number;
  finalPendingDues: number;
  status: AllocationStatus;
  transferFromRoomId?: string | null;
  transferReason?: string | null;
  allocatedByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface FeeStructureRecord {
  id: string;
  hostelId: string;
  name: string;
  category: FeeCategory;
  roomType: RoomType | 'ALL';
  amount: number;
  frequency: 'ONE_TIME' | 'MONTHLY' | 'SEMESTER';
  dueDayOfMonth: number;
  lateFeePerDay: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceLineItem {
  category: FeeCategory;
  description: string;
  amount: number;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  studentId: string;
  hostelId: string;
  billingPeriod: string;
  items: InvoiceLineItem[];
  subtotal: number;
  discountAmount: number;
  discountReason?: string | null;
  lateFeeAmount: number;
  totalAmount: number;
  paidAmount: number;
  refundedAmount: number;
  balanceDue: number;
  dueDate: string;
  status: PaymentStatus;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  receiptNumber: string;
  invoiceId: string;
  studentId: string;
  hostelId: string;
  amount: number;
  type: 'PAYMENT' | 'REFUND';
  method: PaymentMethod;
  referenceId: string;
  gatewayOrderId?: string | null;
  gatewayPaymentId?: string | null;
  notes?: string | null;
  recordedByUserId: string;
  paidAt: string;
  createdAt: string;
}

export interface ComplaintHistoryEntry {
  status: ComplaintStatus;
  note: string;
  actorName: string;
  timestamp: string;
}

export interface ComplaintRecord {
  id: string;
  ticketNumber: string;
  studentId: string;
  hostelId: string;
  roomNumber: string;
  title: string;
  category: ComplaintCategory;
  description: string;
  attachmentUrl?: string | null;
  status: ComplaintStatus;
  assignedStaffName?: string | null;
  resolutionNotes?: string | null;
  submittedAt: string;
  resolvedAt?: string | null;
  history: ComplaintHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceRequestRecord {
  id: string;
  complaintId?: string | null;
  hostelId: string;
  roomId?: string | null;
  roomNumber: string;
  title: string;
  category: ComplaintCategory;
  priority: MaintenancePriority;
  assignedStaffName: string;
  estimatedCost: number;
  actualCost: number;
  status: 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  notes: string;
  createdByUserId: string;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VisitorRecord {
  id: string;
  hostelId: string;
  studentId: string;
  visitorName: string;
  phoneNumber: string;
  identityDocRef: string;
  purpose: string;
  entryTime: string | null;
  exitTime: string | null;
  approvalStatus: ApprovalStatus;
  approvedByUserId?: string | null;
  remarks?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LeaveRequestRecord {
  id: string;
  studentId: string;
  hostelId: string;
  reason: string;
  destination: string;
  departureDate: string;
  expectedReturnDate: string;
  guardianContact: string;
  supportingDocUrl?: string | null;
  status: ApprovalStatus;
  wardenRemarks?: string | null;
  reviewedByUserId?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  hostelId: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  markedByUserId: string;
  correctionReason?: string | null;
  correctedByUserId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AnnouncementRecord {
  id: string;
  hostelId: string | null; // null = campus-wide
  title: string;
  content: string;
  category: AnnouncementCategory;
  pinned: boolean;
  publishedByUserId: string;
  publishedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'INFO' | 'SUCCESS' | 'WARNING' | 'ALERT';
  link?: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  ipAddress: string;
  createdAt: string;
}

export interface PlatformSettings {
  universityName: string;
  academicSession: string;
  currencySymbol: string;
  curfewTime: string;
  visitorHours: string;
  lateFeeGraceDays: number;
  hostelRules: string[];
  razorpayEnabled: boolean;
  ownerName: string;
  ownerEmail: string;
}

export interface DatabaseState {
  users: UserRecord[];
  hostels: HostelRecord[];
  buildings: BuildingRecord[];
  floors: FloorRecord[];
  rooms: RoomRecord[];
  beds: BedRecord[];
  students: StudentRecord[];
  roomAllocations: RoomAllocationRecord[];
  feeStructures: FeeStructureRecord[];
  invoices: InvoiceRecord[];
  payments: PaymentRecord[];
  complaints: ComplaintRecord[];
  maintenanceRequests: MaintenanceRequestRecord[];
  visitors: VisitorRecord[];
  leaveRequests: LeaveRequestRecord[];
  attendance: AttendanceRecord[];
  announcements: AnnouncementRecord[];
  notifications: NotificationRecord[];
  auditLogs: AuditLogRecord[];
  processedWebhookIds: string[];
  settings: PlatformSettings;
}
