import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import type {
  AnnouncementRecord,
  AttendanceRecord,
  AuditLogRecord,
  BedRecord,
  BuildingRecord,
  ComplaintRecord,
  DatabaseState,
  FeeStructureRecord,
  FloorRecord,
  HostelRecord,
  InvoiceRecord,
  LeaveRequestRecord,
  MaintenanceRequestRecord,
  NotificationRecord,
  PaymentRecord,
  RoomAllocationRecord,
  RoomRecord,
  StudentRecord,
  UserRecord,
  VisitorRecord,
} from '../types';
import { computeInvoiceTotals, computeRoomStatus } from '../domain/rules';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'hostel-db.json');

export function genId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function getDemoPassword(): string {
  return process.env.DEMO_USER_PASSWORD?.trim() || 'Campus@2026';
}

export function buildSeedDatabase(): DatabaseState {
  const now = new Date('2026-11-26T09:00:00.000Z').toISOString();
  const passwordHash = bcrypt.hashSync(getDemoPassword(), 10);

  const h1Id = 'hst_north';
  const h2Id = 'hst_emerald';
  const h3Id = 'hst_zenith';

  const users: UserRecord[] = [
    {
      id: 'usr_super_admin',
      fullName: 'Raghuraj Pratap Singh',
      email: 'raghurajpratapsingh8787@gmail.com',
      phone: '+91 98290 44120',
      passwordHash,
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      assignedHostelIds: [h1Id, h2Id, h3Id],
      avatarUrl: '/src/assets/images/avatar_super_admin_1795709443618.jpg',
      refreshTokenHashes: [],
      createdAt: '2026-06-15T08:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'usr_warden_north',
      fullName: 'Dr. Vikramaditya Rathore',
      email: 'warden.north@aegisdorm.edu',
      phone: '+91 98291 11204',
      passwordHash,
      role: 'WARDEN',
      status: 'ACTIVE',
      assignedHostelIds: [h1Id],
      refreshTokenHashes: [],
      createdAt: '2026-06-20T08:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'usr_warden_emerald',
      fullName: 'Prof. Meera Deshmukh',
      email: 'warden.emerald@aegisdorm.edu',
      phone: '+91 98291 11209',
      passwordHash,
      role: 'WARDEN',
      status: 'ACTIVE',
      assignedHostelIds: [h2Id, h3Id],
      refreshTokenHashes: [],
      createdAt: '2026-06-20T08:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'usr_accountant',
      fullName: 'Ananya Kulkarni',
      email: 'accounts@aegisdorm.edu',
      phone: '+91 98291 33410',
      passwordHash,
      role: 'ACCOUNTANT',
      status: 'ACTIVE',
      assignedHostelIds: [],
      refreshTokenHashes: [],
      createdAt: '2026-06-22T08:00:00.000Z',
      updatedAt: now,
    },
  ];

  const hostels: HostelRecord[] = [
    {
      id: h1Id,
      name: 'North Horizon Hall',
      code: 'NHH',
      type: 'UNDERGRADUATE',
      address: 'Block A, North Academic Boulevard, University Campus',
      genderEligibility: 'MALE',
      wardenId: 'usr_warden_north',
      contactPhone: '+91 141 274 8801',
      contactEmail: 'north.horizon@aegisdorm.edu',
      totalCapacity: 14,
      status: 'ACTIVE',
      createdAt: '2026-06-25T08:00:00.000Z',
      updatedAt: now,
    },
    {
      id: h2Id,
      name: 'Emerald Crest Residence',
      code: 'ECR',
      type: 'UNDERGRADUATE',
      address: 'Block B, Botanical Courtyard Road, University Campus',
      genderEligibility: 'FEMALE',
      wardenId: 'usr_warden_emerald',
      contactPhone: '+91 141 274 8802',
      contactEmail: 'emerald.crest@aegisdorm.edu',
      totalCapacity: 12,
      status: 'ACTIVE',
      createdAt: '2026-06-25T08:00:00.000Z',
      updatedAt: now,
    },
    {
      id: h3Id,
      name: 'Zenith Scholars Wing',
      code: 'ZSW',
      type: 'POSTGRADUATE',
      address: 'Research Quad East, University Campus',
      genderEligibility: 'CO_ED',
      wardenId: 'usr_warden_emerald',
      contactPhone: '+91 141 274 8803',
      contactEmail: 'zenith.scholars@aegisdorm.edu',
      totalCapacity: 6,
      status: 'ACTIVE',
      createdAt: '2026-06-26T08:00:00.000Z',
      updatedAt: now,
    },
  ];

  const buildings: BuildingRecord[] = [
    { id: 'bld_nhh_a', hostelId: h1Id, name: 'Aravalli Tower', code: 'AT', floorsCount: 2, createdAt: now, updatedAt: now },
    { id: 'bld_ecr_a', hostelId: h2Id, name: 'Lotus Wing', code: 'LW', floorsCount: 2, createdAt: now, updatedAt: now },
    { id: 'bld_zsw_a', hostelId: h3Id, name: 'Meridian House', code: 'MH', floorsCount: 2, createdAt: now, updatedAt: now },
  ];

  const floors: FloorRecord[] = [
    { id: 'flr_nhh_1', hostelId: h1Id, buildingId: 'bld_nhh_a', floorNumber: 1, label: 'First Floor', createdAt: now, updatedAt: now },
    { id: 'flr_nhh_2', hostelId: h1Id, buildingId: 'bld_nhh_a', floorNumber: 2, label: 'Second Floor', createdAt: now, updatedAt: now },
    { id: 'flr_ecr_1', hostelId: h2Id, buildingId: 'bld_ecr_a', floorNumber: 1, label: 'First Floor', createdAt: now, updatedAt: now },
    { id: 'flr_ecr_2', hostelId: h2Id, buildingId: 'bld_ecr_a', floorNumber: 2, label: 'Second Floor', createdAt: now, updatedAt: now },
    { id: 'flr_zsw_1', hostelId: h3Id, buildingId: 'bld_zsw_a', floorNumber: 1, label: 'Research Floor 1', createdAt: now, updatedAt: now },
    { id: 'flr_zsw_2', hostelId: h3Id, buildingId: 'bld_zsw_a', floorNumber: 2, label: 'Research Floor 2', createdAt: now, updatedAt: now },
  ];

  const roomDefs: Array<{
    id: string;
    hostelId: string;
    buildingId: string;
    floorId: string;
    roomNumber: string;
    roomType: RoomRecord['roomType'];
    bedCapacity: number;
    monthlyFee: number;
    facilities: string[];
    statusOverride?: RoomRecord['status'];
  }> = [
    { id: 'rm_nhh_101', hostelId: h1Id, buildingId: 'bld_nhh_a', floorId: 'flr_nhh_1', roomNumber: 'N-101', roomType: 'DOUBLE', bedCapacity: 2, monthlyFee: 6800, facilities: ['High-Speed Wi-Fi', 'AC', 'Study Desk', 'Attached Bath'] },
    { id: 'rm_nhh_102', hostelId: h1Id, buildingId: 'bld_nhh_a', floorId: 'flr_nhh_1', roomNumber: 'N-102', roomType: 'DOUBLE', bedCapacity: 2, monthlyFee: 6800, facilities: ['High-Speed Wi-Fi', 'AC', 'Study Desk', 'Balcony'] },
    { id: 'rm_nhh_103', hostelId: h1Id, buildingId: 'bld_nhh_a', floorId: 'flr_nhh_1', roomNumber: 'N-103', roomType: 'TRIPLE', bedCapacity: 3, monthlyFee: 5200, facilities: ['High-Speed Wi-Fi', 'Cooler', 'Locker', 'Study Desk'] },
    { id: 'rm_nhh_201', hostelId: h1Id, buildingId: 'bld_nhh_a', floorId: 'flr_nhh_2', roomNumber: 'N-201', roomType: 'SINGLE', bedCapacity: 1, monthlyFee: 9500, facilities: ['High-Speed Wi-Fi', 'AC', 'Attached Bath', 'Mini Fridge'] },
    { id: 'rm_nhh_202', hostelId: h1Id, buildingId: 'bld_nhh_a', floorId: 'flr_nhh_2', roomNumber: 'N-202', roomType: 'FOUR_SHARING', bedCapacity: 4, monthlyFee: 4400, facilities: ['High-Speed Wi-Fi', 'Study Desk', 'Locker'] },
    { id: 'rm_nhh_203', hostelId: h1Id, buildingId: 'bld_nhh_a', floorId: 'flr_nhh_2', roomNumber: 'N-203', roomType: 'DOUBLE', bedCapacity: 2, monthlyFee: 6800, facilities: ['High-Speed Wi-Fi', 'AC', 'Study Desk'], statusOverride: 'UNDER_MAINTENANCE' },

    { id: 'rm_ecr_101', hostelId: h2Id, buildingId: 'bld_ecr_a', floorId: 'flr_ecr_1', roomNumber: 'E-101', roomType: 'DOUBLE', bedCapacity: 2, monthlyFee: 7000, facilities: ['High-Speed Wi-Fi', 'AC', 'Attached Bath', 'Balcony'] },
    { id: 'rm_ecr_102', hostelId: h2Id, buildingId: 'bld_ecr_a', floorId: 'flr_ecr_1', roomNumber: 'E-102', roomType: 'TRIPLE', bedCapacity: 3, monthlyFee: 5400, facilities: ['High-Speed Wi-Fi', 'Study Desk', 'Wardrobe'] },
    { id: 'rm_ecr_103', hostelId: h2Id, buildingId: 'bld_ecr_a', floorId: 'flr_ecr_1', roomNumber: 'E-103', roomType: 'SINGLE', bedCapacity: 1, monthlyFee: 9800, facilities: ['High-Speed Wi-Fi', 'AC', 'Attached Bath'] },
    { id: 'rm_ecr_201', hostelId: h2Id, buildingId: 'bld_ecr_a', floorId: 'flr_ecr_2', roomNumber: 'E-201', roomType: 'DOUBLE', bedCapacity: 2, monthlyFee: 7000, facilities: ['High-Speed Wi-Fi', 'AC', 'Study Desk'] },
    { id: 'rm_ecr_202', hostelId: h2Id, buildingId: 'bld_ecr_a', floorId: 'flr_ecr_2', roomNumber: 'E-202', roomType: 'FOUR_SHARING', bedCapacity: 4, monthlyFee: 4600, facilities: ['High-Speed Wi-Fi', 'Locker', 'Study Desk'] },

    { id: 'rm_zsw_101', hostelId: h3Id, buildingId: 'bld_zsw_a', floorId: 'flr_zsw_1', roomNumber: 'Z-101', roomType: 'SINGLE', bedCapacity: 1, monthlyFee: 11200, facilities: ['Fiber LAN', 'AC', 'Attached Bath', 'Ergonomic Chair'] },
    { id: 'rm_zsw_102', hostelId: h3Id, buildingId: 'bld_zsw_a', floorId: 'flr_zsw_1', roomNumber: 'Z-102', roomType: 'SINGLE', bedCapacity: 1, monthlyFee: 11200, facilities: ['Fiber LAN', 'AC', 'Attached Bath'] },
    { id: 'rm_zsw_201', hostelId: h3Id, buildingId: 'bld_zsw_a', floorId: 'flr_zsw_2', roomNumber: 'Z-201', roomType: 'DOUBLE', bedCapacity: 2, monthlyFee: 8400, facilities: ['Fiber LAN', 'AC', 'Study Desk', 'Attached Bath'] },
    { id: 'rm_zsw_202', hostelId: h3Id, buildingId: 'bld_zsw_a', floorId: 'flr_zsw_2', roomNumber: 'Z-202', roomType: 'DOUBLE', bedCapacity: 2, monthlyFee: 8400, facilities: ['Fiber LAN', 'AC', 'Study Desk'] },
  ];

  const rooms: RoomRecord[] = [];
  const beds: BedRecord[] = [];
  const bedLabels = ['A', 'B', 'C', 'D', 'E', 'F'];

  for (const def of roomDefs) {
    rooms.push({
      id: def.id,
      hostelId: def.hostelId,
      buildingId: def.buildingId,
      floorId: def.floorId,
      roomNumber: def.roomNumber,
      roomType: def.roomType,
      bedCapacity: def.bedCapacity,
      occupiedBeds: 0,
      availableBeds: def.statusOverride === 'UNDER_MAINTENANCE' ? 0 : def.bedCapacity,
      monthlyFee: def.monthlyFee,
      facilities: def.facilities,
      status: def.statusOverride || 'AVAILABLE',
      createdAt: '2026-07-01T08:00:00.000Z',
      updatedAt: now,
    });
    for (let i = 0; i < def.bedCapacity; i++) {
      beds.push({
        id: `bed_${def.id}_${bedLabels[i]}`,
        roomId: def.id,
        hostelId: def.hostelId,
        bedLabel: `Bed ${bedLabels[i]}`,
        status: def.statusOverride === 'UNDER_MAINTENANCE' ? 'MAINTENANCE' : 'AVAILABLE',
        occupantStudentId: null,
        createdAt: '2026-07-01T08:00:00.000Z',
        updatedAt: now,
      });
    }
  }

  const studentSeeds: Array<{
    id: string;
    userId: string;
    code: string;
    name: string;
    email: string;
    phone: string;
    gender: 'MALE' | 'FEMALE';
    course: string;
    dept: string;
    year: string;
    guardian: string;
    guardianPhone: string;
    city: string;
    roomId: string | null;
    bedIndex?: number;
    createdAt: string;
  }> = [
    { id: 'stu_1', userId: 'usr_stu_1', code: 'AD-2026-101', name: 'Aarav Sharma', email: 'aarav.sharma@aegisdorm.edu', phone: '+91 98765 10101', gender: 'MALE', course: 'B.Tech', dept: 'Computer Science', year: '3rd Year', guardian: 'Rajesh Sharma', guardianPhone: '+91 98765 90101', city: 'Jaipur, Rajasthan', roomId: 'rm_nhh_101', bedIndex: 0, createdAt: '2026-07-10T08:00:00.000Z' },
    { id: 'stu_2', userId: 'usr_stu_2', code: 'AD-2026-102', name: 'Rohan Verma', email: 'rohan.verma@aegisdorm.edu', phone: '+91 98765 10102', gender: 'MALE', course: 'B.Tech', dept: 'Electrical Engineering', year: '2nd Year', guardian: 'Suresh Verma', guardianPhone: '+91 98765 90102', city: 'Indore, MP', roomId: 'rm_nhh_101', bedIndex: 1, createdAt: '2026-07-12T08:00:00.000Z' },
    { id: 'stu_3', userId: 'usr_stu_3', code: 'AD-2026-103', name: 'Kabir Malhotra', email: 'kabir.malhotra@aegisdorm.edu', phone: '+91 98765 10103', gender: 'MALE', course: 'B.Tech', dept: 'Mechanical Engineering', year: '2nd Year', guardian: 'Vikram Malhotra', guardianPhone: '+91 98765 90103', city: 'Chandigarh', roomId: 'rm_nhh_102', bedIndex: 0, createdAt: '2026-07-20T08:00:00.000Z' },
    { id: 'stu_4', userId: 'usr_stu_4', code: 'AD-2026-104', name: 'Devansh Joshi', email: 'devansh.joshi@aegisdorm.edu', phone: '+91 98765 10104', gender: 'MALE', course: 'BBA', dept: 'Management Studies', year: '1st Year', guardian: 'Mahesh Joshi', guardianPhone: '+91 98765 90104', city: 'Udaipur, Rajasthan', roomId: 'rm_nhh_103', bedIndex: 0, createdAt: '2026-08-03T08:00:00.000Z' },
    { id: 'stu_5', userId: 'usr_stu_5', code: 'AD-2026-105', name: 'Siddharth Nair', email: 'siddharth.nair@aegisdorm.edu', phone: '+91 98765 10105', gender: 'MALE', course: 'B.Tech', dept: 'Data Science', year: '4th Year', guardian: 'Prakash Nair', guardianPhone: '+91 98765 90105', city: 'Kochi, Kerala', roomId: 'rm_nhh_201', bedIndex: 0, createdAt: '2026-08-14T08:00:00.000Z' },
    { id: 'stu_6', userId: 'usr_stu_6', code: 'AD-2026-106', name: 'Ishaan Chauhan', email: 'ishaan.chauhan@aegisdorm.edu', phone: '+91 98765 10106', gender: 'MALE', course: 'B.Sc', dept: 'Physics', year: '1st Year', guardian: 'Harish Chauhan', guardianPhone: '+91 98765 90106', city: 'Dehradun, UK', roomId: null, createdAt: '2026-09-05T08:00:00.000Z' },
    { id: 'stu_7', userId: 'usr_stu_7', code: 'AD-2026-201', name: 'Priya Singhania', email: 'priya.singhania@aegisdorm.edu', phone: '+91 98765 20101', gender: 'FEMALE', course: 'B.Tech', dept: 'Computer Science', year: '3rd Year', guardian: 'Alok Singhania', guardianPhone: '+91 98765 90201', city: 'Pune, Maharashtra', roomId: 'rm_ecr_101', bedIndex: 0, createdAt: '2026-08-18T08:00:00.000Z' },
    { id: 'stu_8', userId: 'usr_stu_8', code: 'AD-2026-202', name: 'Nandini Rao', email: 'nandini.rao@aegisdorm.edu', phone: '+91 98765 20102', gender: 'FEMALE', course: 'B.Des', dept: 'Product Design', year: '2nd Year', guardian: 'Srinivas Rao', guardianPhone: '+91 98765 90202', city: 'Hyderabad, TS', roomId: 'rm_ecr_101', bedIndex: 1, createdAt: '2026-09-10T08:00:00.000Z' },
    { id: 'stu_9', userId: 'usr_stu_9', code: 'AD-2026-203', name: 'Aditi Chatterjee', email: 'aditi.chatterjee@aegisdorm.edu', phone: '+91 98765 20103', gender: 'FEMALE', course: 'B.Tech', dept: 'Biotechnology', year: '2nd Year', guardian: 'Subhash Chatterjee', guardianPhone: '+91 98765 90203', city: 'Kolkata, WB', roomId: 'rm_ecr_102', bedIndex: 0, createdAt: '2026-09-22T08:00:00.000Z' },
    { id: 'stu_10', userId: 'usr_stu_10', code: 'AD-2026-204', name: 'Kavya Menon', email: 'kavya.menon@aegisdorm.edu', phone: '+91 98765 20104', gender: 'FEMALE', course: 'MBA', dept: 'Finance', year: '1st Year', guardian: 'Ramesh Menon', guardianPhone: '+91 98765 90204', city: 'Bengaluru, KA', roomId: 'rm_ecr_103', bedIndex: 0, createdAt: '2026-10-04T08:00:00.000Z' },
    { id: 'stu_11', userId: 'usr_stu_11', code: 'AD-2026-301', name: 'Arjun Sengupta', email: 'arjun.sengupta@aegisdorm.edu', phone: '+91 98765 30101', gender: 'MALE', course: 'M.Tech', dept: 'Robotics & AI', year: '1st Year', guardian: 'Debashish Sengupta', guardianPhone: '+91 98765 90301', city: 'New Delhi', roomId: 'rm_zsw_101', bedIndex: 0, createdAt: '2026-10-15T08:00:00.000Z' },
    { id: 'stu_12', userId: 'usr_stu_12', code: 'AD-2026-302', name: 'Meghna Iyer', email: 'meghna.iyer@aegisdorm.edu', phone: '+91 98765 30102', gender: 'FEMALE', course: 'Ph.D', dept: 'Computational Biology', year: '2nd Year', guardian: 'Venkatesh Iyer', guardianPhone: '+91 98765 90302', city: 'Chennai, TN', roomId: 'rm_zsw_201', bedIndex: 0, createdAt: '2026-11-02T08:00:00.000Z' },
    { id: 'stu_13', userId: 'usr_stu_13', code: 'AD-2026-107', name: 'Yashvardhan Jadeja', email: 'yash.jadeja@aegisdorm.edu', phone: '+91 98765 10107', gender: 'MALE', course: 'B.Tech', dept: 'Civil Engineering', year: '1st Year', guardian: 'Bhupendra Jadeja', guardianPhone: '+91 98765 90107', city: 'Ahmedabad, GJ', roomId: null, createdAt: '2026-11-12T08:00:00.000Z' },
  ];

  const students: StudentRecord[] = [];
  const roomAllocations: RoomAllocationRecord[] = [];

  for (const s of studentSeeds) {
    users.push({
      id: s.userId,
      fullName: s.name,
      email: s.email,
      phone: s.phone,
      passwordHash,
      role: 'STUDENT',
      status: 'ACTIVE',
      assignedHostelIds: [],
      refreshTokenHashes: [],
      createdAt: s.createdAt,
      updatedAt: now,
    });

    let hostelId: string | null = null;
    let bedId: string | null = null;
    if (s.roomId) {
      const room = rooms.find((r) => r.id === s.roomId)!;
      const roomBeds = beds.filter((b) => b.roomId === room.id);
      const bed = roomBeds[s.bedIndex ?? 0];
      hostelId = room.hostelId;
      bedId = bed.id;
      bed.status = 'OCCUPIED';
      bed.occupantStudentId = s.id;
      room.occupiedBeds += 1;
      room.availableBeds = room.bedCapacity - room.occupiedBeds;
      room.status = computeRoomStatus(room.bedCapacity, room.occupiedBeds, room.status);

      roomAllocations.push({
        id: `alloc_${s.id}`,
        studentId: s.id,
        hostelId: room.hostelId,
        buildingId: room.buildingId,
        floorId: room.floorId,
        roomId: room.id,
        bedId: bed.id,
        allocationDate: '2026-08-01',
        checkInDate: '2026-08-02',
        expectedCheckoutDate: '2027-05-31',
        actualCheckoutDate: null,
        securityDeposit: 10000,
        depositAdjusted: 0,
        finalPendingDues: 0,
        status: 'CHECKED_IN',
        allocatedByUserId: 'usr_super_admin',
        createdAt: s.createdAt,
        updatedAt: now,
      });
    }

    students.push({
      id: s.id,
      userId: s.userId,
      studentIdCode: s.code,
      fullName: s.name,
      email: s.email,
      phone: s.phone,
      gender: s.gender,
      course: s.course,
      department: s.dept,
      academicYear: s.year,
      emergencyContactName: s.guardian,
      emergencyContactPhone: s.guardianPhone,
      guardianName: s.guardian,
      guardianPhone: s.guardianPhone,
      guardianRelation: 'Parent / Guardian',
      address: s.city,
      identityDocType: 'University Enrollment Card',
      identityDocRef: `ID-${s.code}`,
      hostelId,
      roomId: s.roomId,
      bedId,
      status: 'ACTIVE',
      createdAt: s.createdAt,
      updatedAt: now,
    });
  }

  const feeStructures: FeeStructureRecord[] = [
    { id: 'fs_1', hostelId: h1Id, name: 'North Horizon Double Room Rent', category: 'MONTHLY_HOSTEL', roomType: 'DOUBLE', amount: 6800, frequency: 'MONTHLY', dueDayOfMonth: 10, lateFeePerDay: 50, isActive: true, createdAt: now, updatedAt: now },
    { id: 'fs_2', hostelId: h1Id, name: 'Campus Dining Mess Plan', category: 'MESS', roomType: 'ALL', amount: 3600, frequency: 'MONTHLY', dueDayOfMonth: 10, lateFeePerDay: 25, isActive: true, createdAt: now, updatedAt: now },
    { id: 'fs_3', hostelId: h1Id, name: 'Refundable Security Deposit', category: 'SECURITY_DEPOSIT', roomType: 'ALL', amount: 10000, frequency: 'ONE_TIME', dueDayOfMonth: 5, lateFeePerDay: 0, isActive: true, createdAt: now, updatedAt: now },
    { id: 'fs_4', hostelId: h2Id, name: 'Emerald Crest Double Room Rent', category: 'MONTHLY_HOSTEL', roomType: 'DOUBLE', amount: 7000, frequency: 'MONTHLY', dueDayOfMonth: 10, lateFeePerDay: 50, isActive: true, createdAt: now, updatedAt: now },
    { id: 'fs_5', hostelId: h3Id, name: 'Zenith Scholars Single Suite', category: 'MONTHLY_HOSTEL', roomType: 'SINGLE', amount: 11200, frequency: 'MONTHLY', dueDayOfMonth: 10, lateFeePerDay: 75, isActive: true, createdAt: now, updatedAt: now },
    { id: 'fs_6', hostelId: h2Id, name: 'Electricity & Utilities Levy', category: 'ELECTRICITY', roomType: 'ALL', amount: 850, frequency: 'MONTHLY', dueDayOfMonth: 10, lateFeePerDay: 20, isActive: true, createdAt: now, updatedAt: now },
  ];

  const invoiceSeeds: Array<{
    id: string;
    num: string;
    studentId: string;
    hostelId: string;
    period: string;
    rent: number;
    mess: number;
    util: number;
    paid: number;
    discount?: number;
    dueDate: string;
    paidAt?: string;
    method?: PaymentRecord['method'];
  }> = [
    { id: 'inv_1', num: 'INV-2026-0801', studentId: 'stu_1', hostelId: h1Id, period: 'October 2026', rent: 6800, mess: 3600, util: 600, paid: 11000, dueDate: '2026-10-10', paidAt: '2026-10-06T10:15:00.000Z', method: 'UPI' },
    { id: 'inv_2', num: 'INV-2026-0901', studentId: 'stu_1', hostelId: h1Id, period: 'November 2026', rent: 6800, mess: 3600, util: 600, paid: 6000, dueDate: '2026-12-05', paidAt: '2026-11-12T14:20:00.000Z', method: 'BANK_TRANSFER' },
    { id: 'inv_3', num: 'INV-2026-0902', studentId: 'stu_2', hostelId: h1Id, period: 'November 2026', rent: 6800, mess: 3600, util: 600, paid: 0, dueDate: '2026-11-10' },
    { id: 'inv_4', num: 'INV-2026-0903', studentId: 'stu_3', hostelId: h1Id, period: 'November 2026', rent: 6800, mess: 3600, util: 500, paid: 10900, dueDate: '2026-11-10', paidAt: '2026-11-04T09:10:00.000Z', method: 'UPI' },
    { id: 'inv_5', num: 'INV-2026-0904', studentId: 'stu_5', hostelId: h1Id, period: 'November 2026', rent: 9500, mess: 3600, util: 900, paid: 13500, discount: 500, dueDate: '2026-11-10', paidAt: '2026-11-05T11:30:00.000Z', method: 'BANK_TRANSFER' },
    { id: 'inv_6', num: 'INV-2026-0905', studentId: 'stu_7', hostelId: h2Id, period: 'November 2026', rent: 7000, mess: 3600, util: 850, paid: 11450, dueDate: '2026-11-10', paidAt: '2026-11-03T16:40:00.000Z', method: 'UPI' },
    { id: 'inv_7', num: 'INV-2026-0906', studentId: 'stu_8', hostelId: h2Id, period: 'November 2026', rent: 7000, mess: 3600, util: 850, paid: 5000, dueDate: '2026-12-08', paidAt: '2026-11-15T12:00:00.000Z', method: 'MANUAL_CASH' },
    { id: 'inv_8', num: 'INV-2026-0907', studentId: 'stu_10', hostelId: h2Id, period: 'November 2026', rent: 9800, mess: 3600, util: 850, paid: 0, dueDate: '2026-12-10' },
    { id: 'inv_9', num: 'INV-2026-0908', studentId: 'stu_11', hostelId: h3Id, period: 'November 2026', rent: 11200, mess: 3600, util: 1000, paid: 15800, dueDate: '2026-11-10', paidAt: '2026-11-02T10:00:00.000Z', method: 'BANK_TRANSFER' },
    { id: 'inv_10', num: 'INV-2026-0909', studentId: 'stu_12', hostelId: h3Id, period: 'November 2026', rent: 8400, mess: 3600, util: 900, paid: 12900, dueDate: '2026-11-10', paidAt: '2026-11-07T15:10:00.000Z', method: 'UPI' },
  ];

  const invoices: InvoiceRecord[] = [];
  const payments: PaymentRecord[] = [];

  for (const inv of invoiceSeeds) {
    const items = [
      { category: 'MONTHLY_HOSTEL' as const, description: `Hostel Room Rent (${inv.period})`, amount: inv.rent },
      { category: 'MESS' as const, description: `Dining Hall Mess Charges (${inv.period})`, amount: inv.mess },
      { category: 'ELECTRICITY' as const, description: 'Utilities & Electricity Share', amount: inv.util },
    ];
    const calc = computeInvoiceTotals({
      items,
      discountAmount: inv.discount || 0,
      paidAmount: inv.paid,
      dueDate: inv.dueDate,
      nowIso: now,
    });
    invoices.push({
      id: inv.id,
      invoiceNumber: inv.num,
      studentId: inv.studentId,
      hostelId: inv.hostelId,
      billingPeriod: inv.period,
      items,
      subtotal: calc.subtotal,
      discountAmount: inv.discount || 0,
      discountReason: inv.discount ? 'Merit Scholar Fee Waiver' : null,
      lateFeeAmount: 0,
      totalAmount: calc.totalAmount,
      paidAmount: inv.paid,
      refundedAmount: 0,
      balanceDue: calc.balanceDue,
      dueDate: inv.dueDate,
      status: calc.status,
      createdByUserId: 'usr_accountant',
      createdAt: '2026-11-01T08:00:00.000Z',
      updatedAt: now,
    });
    if (inv.paid > 0) {
      payments.push({
        id: `pay_${inv.id}`,
        receiptNumber: `RCP-${inv.num.slice(-4)}`,
        invoiceId: inv.id,
        studentId: inv.studentId,
        hostelId: inv.hostelId,
        amount: inv.paid,
        type: 'PAYMENT',
        method: inv.method || 'UPI',
        referenceId: `TXN-${inv.num.slice(-4)}-${inv.studentId.toUpperCase()}`,
        notes: `Verified payment for ${inv.period}`,
        recordedByUserId: 'usr_accountant',
        paidAt: inv.paidAt || now,
        createdAt: inv.paidAt || now,
      });
    }
  }

  const complaints: ComplaintRecord[] = [
    {
      id: 'cmp_1',
      ticketNumber: 'TKT-2601',
      studentId: 'stu_1',
      hostelId: h1Id,
      roomNumber: 'N-101',
      title: 'Air conditioning cooling fluctuation at night',
      category: 'ELECTRICITY',
      description: 'The split AC unit trips after 45 minutes and displays an E3 compressor code.',
      status: 'IN_PROGRESS',
      assignedStaffName: 'Ramesh Electrical Tech',
      resolutionNotes: 'Capacitor replacement scheduled today afternoon.',
      submittedAt: '2026-11-23T18:30:00.000Z',
      history: [
        { status: 'SUBMITTED', note: 'Complaint logged by student.', actorName: 'Aarav Sharma', timestamp: '2026-11-23T18:30:00.000Z' },
        { status: 'UNDER_REVIEW', note: 'Reviewed by North Horizon Warden.', actorName: 'Dr. Vikramaditya Rathore', timestamp: '2026-11-24T09:00:00.000Z' },
        { status: 'ASSIGNED', note: 'Assigned to HVAC & electrical team.', actorName: 'Dr. Vikramaditya Rathore', timestamp: '2026-11-24T10:15:00.000Z' },
        { status: 'IN_PROGRESS', note: 'Technician inspected outdoor condenser unit.', actorName: 'Ramesh Electrical Tech', timestamp: '2026-11-25T14:00:00.000Z' },
      ],
      createdAt: '2026-11-23T18:30:00.000Z',
      updatedAt: '2026-11-25T14:00:00.000Z',
    },
    {
      id: 'cmp_2',
      ticketNumber: 'TKT-2602',
      studentId: 'stu_3',
      hostelId: h1Id,
      roomNumber: 'N-102',
      title: 'Wi-Fi access point drops in east corridor',
      category: 'INTERNET',
      description: 'Frequent packet loss during online lectures between 6 PM and 10 PM.',
      status: 'SUBMITTED',
      submittedAt: '2026-11-25T20:10:00.000Z',
      history: [
        { status: 'SUBMITTED', note: 'Complaint logged by student.', actorName: 'Kabir Malhotra', timestamp: '2026-11-25T20:10:00.000Z' },
      ],
      createdAt: '2026-11-25T20:10:00.000Z',
      updatedAt: '2026-11-25T20:10:00.000Z',
    },
    {
      id: 'cmp_3',
      ticketNumber: 'TKT-2603',
      studentId: 'stu_7',
      hostelId: h2Id,
      roomNumber: 'E-101',
      title: 'Bathroom washbasin mixer tap leaking',
      category: 'WATER',
      description: 'Hot water valve drips continuously even when fully shut off.',
      status: 'ASSIGNED',
      assignedStaffName: 'Mohan Plumbing Services',
      submittedAt: '2026-11-24T08:45:00.000Z',
      history: [
        { status: 'SUBMITTED', note: 'Complaint logged by student.', actorName: 'Priya Singhania', timestamp: '2026-11-24T08:45:00.000Z' },
        { status: 'ASSIGNED', note: 'Assigned to plumbing maintenance crew.', actorName: 'Prof. Meera Deshmukh', timestamp: '2026-11-24T11:20:00.000Z' },
      ],
      createdAt: '2026-11-24T08:45:00.000Z',
      updatedAt: '2026-11-24T11:20:00.000Z',
    },
    {
      id: 'cmp_4',
      ticketNumber: 'TKT-2604',
      studentId: 'stu_11',
      hostelId: h3Id,
      roomNumber: 'Z-101',
      title: 'Study chair hydraulic lift jammed',
      category: 'FURNITURE',
      description: 'Chair cylinder stays at lowest position.',
      status: 'RESOLVED',
      assignedStaffName: 'Campus Carpentry Unit',
      resolutionNotes: 'Replaced ergonomic chair gas lift cylinder and verified.',
      submittedAt: '2026-11-18T11:00:00.000Z',
      resolvedAt: '2026-11-19T16:30:00.000Z',
      history: [
        { status: 'SUBMITTED', note: 'Logged by resident.', actorName: 'Arjun Sengupta', timestamp: '2026-11-18T11:00:00.000Z' },
        { status: 'RESOLVED', note: 'Cylinder replaced and verified by warden.', actorName: 'Prof. Meera Deshmukh', timestamp: '2026-11-19T16:30:00.000Z' },
      ],
      createdAt: '2026-11-18T11:00:00.000Z',
      updatedAt: '2026-11-19T16:30:00.000Z',
    },
  ];

  const maintenanceRequests: MaintenanceRequestRecord[] = [
    {
      id: 'mnt_1',
      complaintId: 'cmp_1',
      hostelId: h1Id,
      roomId: 'rm_nhh_101',
      roomNumber: 'N-101',
      title: 'Split AC Compressor Capacitor Replacement',
      category: 'ELECTRICITY',
      priority: 'HIGH',
      assignedStaffName: 'Ramesh Electrical Tech',
      estimatedCost: 2400,
      actualCost: 0,
      status: 'IN_PROGRESS',
      notes: 'Spare part issued from central campus store.',
      createdByUserId: 'usr_warden_north',
      createdAt: '2026-11-24T10:20:00.000Z',
      updatedAt: '2026-11-25T14:00:00.000Z',
    },
    {
      id: 'mnt_2',
      complaintId: null,
      hostelId: h1Id,
      roomId: 'rm_nhh_203',
      roomNumber: 'N-203',
      title: 'Full Room Waterproofing & Interior Repaint',
      category: 'ROOM_MAINTENANCE',
      priority: 'MEDIUM',
      assignedStaffName: 'Campus Civil Works',
      estimatedCost: 14500,
      actualCost: 13800,
      status: 'IN_PROGRESS',
      notes: 'Room blocked for maintenance until December 1.',
      createdByUserId: 'usr_super_admin',
      createdAt: '2026-11-20T09:00:00.000Z',
      updatedAt: '2026-11-25T16:00:00.000Z',
    },
    {
      id: 'mnt_3',
      complaintId: 'cmp_3',
      hostelId: h2Id,
      roomId: 'rm_ecr_101',
      roomNumber: 'E-101',
      title: 'Washbasin Mixer Cartridge Swap',
      category: 'WATER',
      priority: 'MEDIUM',
      assignedStaffName: 'Mohan Plumbing Services',
      estimatedCost: 1100,
      actualCost: 0,
      status: 'OPEN',
      notes: 'Scheduled for 2 PM window.',
      createdByUserId: 'usr_warden_emerald',
      createdAt: '2026-11-24T11:25:00.000Z',
      updatedAt: '2026-11-24T11:25:00.000Z',
    },
    {
      id: 'mnt_4',
      complaintId: 'cmp_4',
      hostelId: h3Id,
      roomId: 'rm_zsw_101',
      roomNumber: 'Z-101',
      title: 'Ergonomic Chair Hydraulic Cylinder Swap',
      category: 'FURNITURE',
      priority: 'LOW',
      assignedStaffName: 'Campus Carpentry Unit',
      estimatedCost: 1800,
      actualCost: 1650,
      status: 'COMPLETED',
      notes: 'Tested and signed off.',
      createdByUserId: 'usr_warden_emerald',
      completedAt: '2026-11-19T16:30:00.000Z',
      createdAt: '2026-11-18T12:00:00.000Z',
      updatedAt: '2026-11-19T16:30:00.000Z',
    },
  ];

  const visitors: VisitorRecord[] = [
    {
      id: 'vis_1',
      hostelId: h1Id,
      studentId: 'stu_1',
      visitorName: 'Rajesh Sharma',
      phoneNumber: '+91 98765 90101',
      identityDocRef: 'GOV-DL-4419',
      purpose: 'Parent weekend visit & winter clothes drop-off',
      entryTime: '2026-11-26T09:15:00.000Z',
      exitTime: null,
      approvalStatus: 'APPROVED',
      approvedByUserId: 'usr_warden_north',
      remarks: 'Verified guardian ID at main gate.',
      createdAt: '2026-11-26T09:00:00.000Z',
      updatedAt: '2026-11-26T09:15:00.000Z',
    },
    {
      id: 'vis_2',
      hostelId: h1Id,
      studentId: 'stu_2',
      visitorName: 'Pranav Verma',
      phoneNumber: '+91 98765 88211',
      identityDocRef: 'GOV-ID-9102',
      purpose: 'Sibling delivering academic project hardware',
      entryTime: null,
      exitTime: null,
      approvalStatus: 'PENDING',
      createdAt: '2026-11-26T08:40:00.000Z',
      updatedAt: '2026-11-26T08:40:00.000Z',
    },
    {
      id: 'vis_3',
      hostelId: h2Id,
      studentId: 'stu_7',
      visitorName: 'Sunita Singhania',
      phoneNumber: '+91 98765 77102',
      identityDocRef: 'GOV-PP-3310',
      purpose: 'Family visit',
      entryTime: '2026-11-25T14:00:00.000Z',
      exitTime: '2026-11-25T17:45:00.000Z',
      approvalStatus: 'APPROVED',
      approvedByUserId: 'usr_warden_emerald',
      remarks: 'Checked out within visitor hours.',
      createdAt: '2026-11-25T13:30:00.000Z',
      updatedAt: '2026-11-25T17:45:00.000Z',
    },
  ];

  const leaveRequests: LeaveRequestRecord[] = [
    {
      id: 'lv_1',
      studentId: 'stu_1',
      hostelId: h1Id,
      reason: 'Attending sister wedding ceremony in Jaipur',
      destination: 'Jaipur, Rajasthan',
      departureDate: '2026-11-28',
      expectedReturnDate: '2026-12-01',
      guardianContact: '+91 98765 90101',
      status: 'PENDING',
      createdAt: '2026-11-25T17:00:00.000Z',
      updatedAt: '2026-11-25T17:00:00.000Z',
    },
    {
      id: 'lv_2',
      studentId: 'stu_7',
      hostelId: h2Id,
      reason: 'National Hackathon Finals representation at IIT Bombay',
      destination: 'Mumbai, Maharashtra',
      departureDate: '2026-11-29',
      expectedReturnDate: '2026-12-02',
      guardianContact: '+91 98765 90201',
      status: 'APPROVED',
      wardenRemarks: 'Approved with departmental permission letter verified.',
      reviewedByUserId: 'usr_warden_emerald',
      reviewedAt: '2026-11-25T18:30:00.000Z',
      createdAt: '2026-11-24T12:00:00.000Z',
      updatedAt: '2026-11-25T18:30:00.000Z',
    },
  ];

  const today = '2026-11-26';
  const yesterday = '2026-11-25';
  const attendance: AttendanceRecord[] = [];
  for (const stu of students.filter((s) => s.hostelId)) {
    attendance.push(
      {
        id: `att_${stu.id}_${yesterday}`,
        studentId: stu.id,
        hostelId: stu.hostelId!,
        date: yesterday,
        status: stu.id === 'stu_4' ? 'ABSENT' : 'PRESENT',
        markedByUserId: stu.hostelId === h1Id ? 'usr_warden_north' : 'usr_warden_emerald',
        createdAt: '2026-11-25T21:30:00.000Z',
        updatedAt: '2026-11-25T21:30:00.000Z',
      },
      {
        id: `att_${stu.id}_${today}`,
        studentId: stu.id,
        hostelId: stu.hostelId!,
        date: today,
        status: 'PRESENT',
        markedByUserId: stu.hostelId === h1Id ? 'usr_warden_north' : 'usr_warden_emerald',
        createdAt: '2026-11-26T08:15:00.000Z',
        updatedAt: '2026-11-26T08:15:00.000Z',
      }
    );
  }

  const announcements: AnnouncementRecord[] = [
    {
      id: 'ann_1',
      hostelId: null,
      title: 'Winter Semester Hostel Fee Due Date — December 10',
      content: 'All residents are requested to clear November and December hostel invoices before December 10 to avoid automated late payment surcharges. Receipts are instantly downloadable from the Fee Management portal.',
      category: 'FEE_REMINDER',
      pinned: true,
      publishedByUserId: 'usr_super_admin',
      publishedByName: 'Raghuraj Pratap Singh',
      createdAt: '2026-11-24T09:00:00.000Z',
      updatedAt: '2026-11-24T09:00:00.000Z',
    },
    {
      id: 'ann_2',
      hostelId: h1Id,
      title: 'North Horizon Solar Water Heater Inspection',
      content: 'Hot water supply in Aravalli Tower will undergo preventive maintenance on Saturday from 11:00 AM to 1:30 PM.',
      category: 'MAINTENANCE',
      pinned: false,
      publishedByUserId: 'usr_warden_north',
      publishedByName: 'Dr. Vikramaditya Rathore',
      createdAt: '2026-11-25T11:00:00.000Z',
      updatedAt: '2026-11-25T11:00:00.000Z',
    },
    {
      id: 'ann_3',
      hostelId: null,
      title: 'Updated Campus Gate Curfew & Digital Leave Policy',
      content: 'All overnight leave applications must be submitted at least 24 hours prior to departure via the Student Portal for guardian verification and warden sign-off.',
      category: 'RULE_UPDATE',
      pinned: false,
      publishedByUserId: 'usr_super_admin',
      publishedByName: 'Raghuraj Pratap Singh',
      createdAt: '2026-11-20T10:00:00.000Z',
      updatedAt: '2026-11-20T10:00:00.000Z',
    },
  ];

  const notifications: NotificationRecord[] = [
    {
      id: 'ntf_1',
      userId: 'usr_super_admin',
      title: 'Monthly Occupancy Report Ready',
      message: 'Campus hostel occupancy reached 36.7% across 3 active halls with 2 pending allocations.',
      type: 'INFO',
      link: '/reports',
      isRead: false,
      createdAt: '2026-11-26T08:00:00.000Z',
    },
    {
      id: 'ntf_2',
      userId: 'usr_warden_north',
      title: 'New Visitor Approval Pending',
      message: 'Pranav Verma requested entry to visit Rohan Verma (Room N-101).',
      type: 'WARNING',
      link: '/visitors',
      isRead: false,
      createdAt: '2026-11-26T08:40:00.000Z',
    },
    {
      id: 'ntf_3',
      userId: 'usr_stu_1',
      title: 'Complaint TKT-2601 Updated',
      message: 'Your AC cooling complaint is now In Progress with Ramesh Electrical Tech.',
      type: 'INFO',
      link: '/complaints',
      isRead: false,
      createdAt: '2026-11-25T14:05:00.000Z',
    },
    {
      id: 'ntf_4',
      userId: 'usr_accountant',
      title: 'Overdue Invoice Alert',
      message: 'Invoice INV-2026-0902 for Rohan Verma is past its due date.',
      type: 'ALERT',
      link: '/fees',
      isRead: false,
      createdAt: '2026-11-25T09:00:00.000Z',
    },
  ];

  const auditLogs: AuditLogRecord[] = [
    {
      id: 'aud_1',
      actorUserId: 'usr_super_admin',
      actorName: 'Raghuraj Pratap Singh',
      actorRole: 'SUPER_ADMIN',
      action: 'PLATFORM_INITIALIZED',
      entityType: 'System',
      entityId: 'aegisdorm',
      details: 'Initialized AegisDorm Hostel Management System with 3 hostels and role-based access policies.',
      ipAddress: '127.0.0.1',
      createdAt: '2026-11-20T08:00:00.000Z',
    },
    {
      id: 'aud_2',
      actorUserId: 'usr_warden_north',
      actorName: 'Dr. Vikramaditya Rathore',
      actorRole: 'WARDEN',
      action: 'VISITOR_APPROVED',
      entityType: 'Visitor',
      entityId: 'vis_1',
      details: 'Approved visitor Rajesh Sharma for student Aarav Sharma (North Horizon Hall).',
      ipAddress: '127.0.0.1',
      createdAt: '2026-11-26T09:15:00.000Z',
    },
    {
      id: 'aud_3',
      actorUserId: 'usr_accountant',
      actorName: 'Ananya Kulkarni',
      actorRole: 'ACCOUNTANT',
      action: 'PAYMENT_RECORDED',
      entityType: 'Payment',
      entityId: 'pay_inv_2',
      details: 'Recorded partial payment of ₹6,000 for INV-2026-0901 via Bank Transfer.',
      ipAddress: '127.0.0.1',
      createdAt: '2026-11-12T14:20:00.000Z',
    },
  ];

  return {
    users,
    hostels,
    buildings,
    floors,
    rooms,
    beds,
    students,
    roomAllocations,
    feeStructures,
    invoices,
    payments,
    complaints,
    maintenanceRequests,
    visitors,
    leaveRequests,
    attendance,
    announcements,
    notifications,
    auditLogs,
    processedWebhookIds: [],
    settings: {
      universityName: 'Aegis University Residential Operations',
      academicSession: '2026–2027 Academic Year',
      currencySymbol: '₹',
      curfewTime: '10:30 PM',
      visitorHours: '9:00 AM – 6:30 PM',
      lateFeeGraceDays: 5,
      hostelRules: [
        'Residents must record daily biometric/digital attendance before 10:00 PM.',
        'Overnight leave requires approved digital leave pass with guardian verification at least 24 hours in advance.',
        'Visitors are permitted strictly in designated lounges during 9:00 AM – 6:30 PM after Warden sign-off.',
        'Sub-letting or unauthorized bed swapping is strictly prohibited and subject to disciplinary action.',
        'Electrical heating appliances and unauthorized wiring modifications are not permitted inside hostel rooms.',
        'Quiet study hours are observed daily between 10:30 PM and 6:00 AM across all academic wings.',
      ],
      razorpayEnabled: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
      ownerName: 'Raghuraj Pratap Singh',
      ownerEmail: 'raghurajpratapsingh8787@gmail.com',
    },
  };
}

class TransactionalStore {
  private state: DatabaseState;
  private txChain: Promise<unknown> = Promise.resolve();
  private mongoConnected = false;

  constructor() {
    this.state = this.loadOrSeed();
  }

  private loadOrSeed(): DatabaseState {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0) {
          return parsed;
        }
      } catch {
        // Fall through and re-seed cleanly
      }
    }
    const seeded = buildSeedDatabase();
    this.persistAtomic(seeded);
    return seeded;
  }

  private persistAtomic(state: DatabaseState): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  }

  public async connectMongoIfConfigured(): Promise<boolean> {
    const uri = process.env.MONGODB_URI?.trim();
    if (!uri) return false;
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
      this.mongoConnected = true;
      return true;
    } catch (err) {
      console.warn('[DB] MongoDB URI unreachable; continuing with local transactional store:', (err as Error).message);
      return false;
    }
  }

  public isMongoConnected(): boolean {
    return this.mongoConnected;
  }

  public getSnapshot(): DatabaseState {
    return this.state;
  }

  /**
   * Executes a serialized atomic transaction with rollback on thrown errors.
   * Guarantees concurrent room/bed allocation & payment writes never race.
   */
  public async withTransaction<T>(fn: (db: DatabaseState) => Promise<T> | T): Promise<T> {
    const run = this.txChain.then(async () => {
      const backup = JSON.stringify(this.state);
      try {
        const result = await fn(this.state);
        this.persistAtomic(this.state);
        return result;
      } catch (err) {
        this.state = JSON.parse(backup) as DatabaseState;
        throw err;
      }
    });
    this.txChain = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  public async resetAndSeed(): Promise<DatabaseState> {
    return this.withTransaction(() => {
      this.state = buildSeedDatabase();
      return this.state;
    });
  }
}

export const dbStore = new TransactionalStore();
