export type UserRole = 'SUPER_ADMIN' | 'WARDEN' | 'ACCOUNTANT' | 'STUDENT';

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  status: 'ACTIVE' | 'SUSPENDED';
  assignedHostelIds: string[];
  avatarUrl: string | null;
  createdAt: string;
}

export interface StudentProfile {
  id: string;
  userId: string;
  studentIdCode: string;
  fullName: string;
  email: string;
  phone: string;
  gender?: 'MALE' | 'FEMALE' | 'OTHER';
  course: string;
  department: string;
  academicYear: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianRelation?: string;
  address?: string;
  identityDocType?: string;
  identityDocRef?: string;
  hostelId: string | null;
  roomId: string | null;
  bedId: string | null;
  status: 'ACTIVE' | 'CHECKED_OUT' | 'SUSPENDED';
  hostelName?: string;
  roomNumber?: string;
  bedLabel?: string;
  pendingDues?: number;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'INFO' | 'SUCCESS' | 'WARNING' | 'ALERT';
  link?: string;
  isRead: boolean;
  createdAt: string;
}

export interface HostelItem {
  id: string;
  name: string;
  code: string;
  type: 'UNDERGRADUATE' | 'POSTGRADUATE' | 'SCHOLARS' | 'MIXED';
  address: string;
  genderEligibility: 'MALE' | 'FEMALE' | 'CO_ED';
  wardenId: string | null;
  wardenName: string;
  contactPhone: string;
  contactEmail: string;
  totalCapacity: number;
  occupiedBeds: number;
  availableBeds: number;
  roomsCount: number;
  status: 'ACTIVE' | 'INACTIVE' | 'UNDER_RENOVATION';
  buildings: Array<{ id: string; hostelId: string; name: string; code: string; floorsCount: number }>;
  floors: Array<{ id: string; hostelId: string; buildingId: string; floorNumber: number; label: string }>;
}

export interface RoomBedItem {
  id: string;
  roomId: string;
  hostelId: string;
  bedLabel: string;
  status: 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE';
  occupantStudentId: string | null;
  occupantName: string | null;
  occupantCode: string | null;
}

export interface RoomItem {
  id: string;
  hostelId: string;
  buildingId: string;
  floorId: string;
  hostelName: string;
  buildingName: string;
  floorLabel: string;
  roomNumber: string;
  roomType: 'SINGLE' | 'DOUBLE' | 'TRIPLE' | 'FOUR_SHARING' | 'CUSTOM';
  bedCapacity: number;
  occupiedBeds: number;
  availableBeds: number;
  monthlyFee: number;
  facilities: string[];
  status: 'AVAILABLE' | 'PARTIALLY_OCCUPIED' | 'FULLY_OCCUPIED' | 'UNDER_MAINTENANCE' | 'INACTIVE';
  beds: RoomBedItem[];
}

export interface AllocationItem {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  hostelId: string;
  hostelName: string;
  buildingName: string;
  floorLabel: string;
  roomId: string;
  roomNumber: string;
  bedId: string;
  bedLabel: string;
  allocationDate: string;
  checkInDate: string | null;
  expectedCheckoutDate: string;
  actualCheckoutDate: string | null;
  securityDeposit: number;
  depositAdjusted: number;
  finalPendingDues: number;
  currentPendingDues: number;
  status: 'ACTIVE' | 'CHECKED_IN' | 'TRANSFERRED' | 'CHECKED_OUT';
  transferReason?: string | null;
}

export interface FeeStructureItem {
  id: string;
  hostelId: string;
  hostelName: string;
  name: string;
  category: string;
  roomType: string;
  amount: number;
  frequency: 'ONE_TIME' | 'MONTHLY' | 'SEMESTER';
  dueDayOfMonth: number;
  lateFeePerDay: number;
  isActive: boolean;
}

export interface PaymentItem {
  id: string;
  receiptNumber: string;
  invoiceId: string;
  invoiceNumber?: string;
  billingPeriod?: string;
  studentId: string;
  studentName?: string;
  studentCode?: string;
  hostelName?: string;
  amount: number;
  type: 'PAYMENT' | 'REFUND';
  method: string;
  referenceId: string;
  notes?: string | null;
  paidAt: string;
}

export interface InvoiceItem {
  id: string;
  invoiceNumber: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  studentEmail: string;
  hostelId: string;
  hostelName: string;
  billingPeriod: string;
  items: Array<{ category: string; description: string; amount: number }>;
  subtotal: number;
  discountAmount: number;
  discountReason?: string | null;
  lateFeeAmount: number;
  totalAmount: number;
  paidAmount: number;
  refundedAmount: number;
  balanceDue: number;
  dueDate: string;
  status: 'PENDING' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'REFUNDED' | 'CANCELLED';
  payments: PaymentItem[];
  createdAt: string;
}

export interface ComplaintItem {
  id: string;
  ticketNumber: string;
  studentId: string;
  studentName: string;
  hostelId: string;
  hostelName: string;
  roomNumber: string;
  title: string;
  category: string;
  description: string;
  attachmentUrl?: string | null;
  status: 'SUBMITTED' | 'UNDER_REVIEW' | 'ASSIGNED' | 'IN_PROGRESS' | 'RESOLVED' | 'REJECTED' | 'REOPENED';
  assignedStaffName?: string | null;
  resolutionNotes?: string | null;
  submittedAt: string;
  resolvedAt?: string | null;
  history: Array<{ status: string; note: string; actorName: string; timestamp: string }>;
}

export interface MaintenanceItem {
  id: string;
  complaintId?: string | null;
  hostelId: string;
  hostelName: string;
  roomNumber: string;
  title: string;
  category: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  assignedStaffName: string;
  estimatedCost: number;
  actualCost: number;
  status: 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  notes: string;
  createdAt: string;
  completedAt?: string | null;
}

export interface VisitorItem {
  id: string;
  hostelId: string;
  hostelName: string;
  studentId: string;
  studentName: string;
  visitorName: string;
  phoneNumber: string;
  identityDocRef: string;
  purpose: string;
  entryTime: string | null;
  exitTime: string | null;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  remarks?: string | null;
  createdAt: string;
}

export interface LeaveRequestItem {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  hostelId: string;
  hostelName: string;
  reason: string;
  destination: string;
  departureDate: string;
  expectedReturnDate: string;
  guardianContact: string;
  supportingDocUrl?: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  wardenRemarks?: string | null;
  createdAt: string;
}

export interface AttendanceItem {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  roomNumber: string;
  hostelId: string;
  hostelName: string;
  date: string;
  status: 'PRESENT' | 'ABSENT' | 'ON_LEAVE';
  correctionReason?: string | null;
  updatedAt: string;
}

export interface AnnouncementItem {
  id: string;
  hostelId: string | null;
  hostelName: string;
  title: string;
  content: string;
  category: string;
  pinned: boolean;
  publishedByName: string;
  createdAt: string;
}

export interface AuditLogItem {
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

export interface PlatformSettingsItem {
  universityName: string;
  academicSession: string;
  currencySymbol: string;
  curfewTime: string;
  visitorHours: string;
  lateFeeGraceDays: number;
  hostelRules: string[];
  razorpayEnabled: boolean;
  mongoConnected?: boolean;
  ownerName: string;
  ownerEmail: string;
}
