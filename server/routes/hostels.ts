import { Router } from 'express';
import { z } from 'zod';
import { dbStore, genId } from '../db/store';
import { computeRoomStatus } from '../domain/rules';
import {
  addAuditLog,
  assertHostelAuthorized,
  authenticate,
  requireRoles,
  type AuthenticatedRequest,
} from '../middleware/security';

const router = Router();
router.use(authenticate);

const hostelSchema = z.object({
  name: z.string().min(2).max(120),
  code: z.string().min(2).max(12),
  type: z.enum(['UNDERGRADUATE', 'POSTGRADUATE', 'SCHOLARS', 'MIXED']),
  address: z.string().min(4).max(240),
  genderEligibility: z.enum(['MALE', 'FEMALE', 'CO_ED']),
  wardenId: z.string().nullable().optional(),
  contactPhone: z.string().min(6).max(30),
  contactEmail: z.string().email(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'UNDER_RENOVATION']).default('ACTIVE'),
});

const buildingSchema = z.object({
  hostelId: z.string().min(1),
  name: z.string().min(2).max(100),
  code: z.string().min(1).max(12),
  floorsCount: z.coerce.number().int().min(1).max(20),
});

const floorSchema = z.object({
  hostelId: z.string().min(1),
  buildingId: z.string().min(1),
  floorNumber: z.coerce.number().int().min(0).max(30),
  label: z.string().min(2).max(60),
});

const roomSchema = z.object({
  hostelId: z.string().min(1),
  buildingId: z.string().min(1),
  floorId: z.string().min(1),
  roomNumber: z.string().min(1).max(24),
  roomType: z.enum(['SINGLE', 'DOUBLE', 'TRIPLE', 'FOUR_SHARING', 'CUSTOM']),
  bedCapacity: z.coerce.number().int().min(1).max(12),
  monthlyFee: z.coerce.number().min(0).max(500000),
  facilities: z.array(z.string()).default([]),
  status: z.enum(['AVAILABLE', 'PARTIALLY_OCCUPIED', 'FULLY_OCCUPIED', 'UNDER_MAINTENANCE', 'INACTIVE']).optional(),
});

router.get('/', (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;

  let hostels = db.hostels;
  if (user.role === 'WARDEN') {
    hostels = hostels.filter((h) => user.assignedHostelIds.includes(h.id));
  } else if (user.role === 'STUDENT') {
    const stu = db.students.find((s) => s.userId === user.id);
    hostels = stu?.hostelId ? hostels.filter((h) => h.id === stu.hostelId) : [];
  }

  const enriched = hostels.map((h) => {
    const rooms = db.rooms.filter((r) => r.hostelId === h.id);
    const totalBeds = rooms.reduce((sum, r) => sum + r.bedCapacity, 0);
    const occupiedBeds = rooms.reduce((sum, r) => sum + r.occupiedBeds, 0);
    const availableBeds = rooms.reduce((sum, r) => sum + r.availableBeds, 0);
    const warden = db.users.find((u) => u.id === h.wardenId);
    const buildings = db.buildings.filter((b) => b.hostelId === h.id);
    const floors = db.floors.filter((f) => f.hostelId === h.id);
    return {
      ...h,
      totalCapacity: totalBeds,
      occupiedBeds,
      availableBeds,
      roomsCount: rooms.length,
      wardenName: warden?.fullName || 'Unassigned',
      buildings,
      floors,
    };
  });

  const wardens =
    user.role === 'SUPER_ADMIN'
      ? db.users
          .filter((u) => u.role === 'WARDEN')
          .map((w) => ({ id: w.id, fullName: w.fullName, email: w.email }))
      : [];

  res.json({ hostels: enriched, wardens });
});

router.post('/', requireRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res) => {
  const parsed = hostelSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid hostel details.', details: parsed.error.flatten() });
    return;
  }

  try {
    const created = await dbStore.withTransaction((tx) => {
      const code = parsed.data.code.trim().toUpperCase();
      if (tx.hostels.some((h) => h.code === code || h.name.toLowerCase() === parsed.data.name.trim().toLowerCase())) {
        throw Object.assign(new Error('A hostel with this name or code already exists.'), { status: 409 });
      }
      const now = new Date().toISOString();
      const hostelId = genId('hst');
      const hostel = {
        id: hostelId,
        name: parsed.data.name.trim(),
        code,
        type: parsed.data.type,
        address: parsed.data.address.trim(),
        genderEligibility: parsed.data.genderEligibility,
        wardenId: parsed.data.wardenId || null,
        contactPhone: parsed.data.contactPhone.trim(),
        contactEmail: parsed.data.contactEmail.trim().toLowerCase(),
        totalCapacity: 0,
        status: parsed.data.status,
        createdAt: now,
        updatedAt: now,
      };
      tx.hostels.push(hostel);

      if (hostel.wardenId) {
        const warden = tx.users.find((u) => u.id === hostel.wardenId && u.role === 'WARDEN');
        if (warden && !warden.assignedHostelIds.includes(hostelId)) {
          warden.assignedHostelIds.push(hostelId);
        }
      }

      // Bootstrap default Block A and Floor 1 so rooms can be added smoothly
      const bldId = genId('bld');
      tx.buildings.push({
        id: bldId,
        hostelId,
        name: `${hostel.name} Main Block`,
        code: `${code}1`,
        floorsCount: 1,
        createdAt: now,
        updatedAt: now,
      });
      tx.floors.push({
        id: genId('flr'),
        hostelId,
        buildingId: bldId,
        floorNumber: 1,
        label: 'First Floor',
        createdAt: now,
        updatedAt: now,
      });

      addAuditLog(tx, req.user!, {
        action: 'HOSTEL_CREATED',
        entityType: 'Hostel',
        entityId: hostelId,
        details: `Created hostel ${hostel.name} (${hostel.code}).`,
        ipAddress: req.ip,
      });
      return hostel;
    });

    res.status(201).json({ hostel: created });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.patch('/:id', requireRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res) => {
  const parsed = hostelSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid hostel update payload.' });
    return;
  }

  try {
    const updated = await dbStore.withTransaction((tx) => {
      const hostel = tx.hostels.find((h) => h.id === req.params.id);
      if (!hostel) throw Object.assign(new Error('Hostel not found.'), { status: 404 });

      const prevWardenId = hostel.wardenId;
      Object.assign(hostel, {
        ...parsed.data,
        ...(parsed.data.code ? { code: parsed.data.code.trim().toUpperCase() } : {}),
        updatedAt: new Date().toISOString(),
      });

      if (parsed.data.wardenId !== undefined && parsed.data.wardenId !== prevWardenId) {
        if (parsed.data.wardenId) {
          const newWarden = tx.users.find((u) => u.id === parsed.data.wardenId && u.role === 'WARDEN');
          if (newWarden && !newWarden.assignedHostelIds.includes(hostel.id)) {
            newWarden.assignedHostelIds.push(hostel.id);
          }
        }
      }

      addAuditLog(tx, req.user!, {
        action: 'HOSTEL_UPDATED',
        entityType: 'Hostel',
        entityId: hostel.id,
        details: `Updated hostel ${hostel.name}.`,
        ipAddress: req.ip,
      });
      return hostel;
    });
    res.json({ hostel: updated });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.post('/buildings', requireRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res) => {
  const parsed = buildingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid building payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const created = await dbStore.withTransaction((tx) => {
      const hostel = tx.hostels.find((h) => h.id === parsed.data.hostelId);
      if (!hostel) throw Object.assign(new Error('Hostel not found.'), { status: 404 });
      const now = new Date().toISOString();
      const bld = {
        id: genId('bld'),
        hostelId: hostel.id,
        name: parsed.data.name.trim(),
        code: parsed.data.code.trim().toUpperCase(),
        floorsCount: parsed.data.floorsCount,
        createdAt: now,
        updatedAt: now,
      };
      tx.buildings.push(bld);
      for (let i = 1; i <= bld.floorsCount; i++) {
        tx.floors.push({
          id: genId('flr'),
          hostelId: hostel.id,
          buildingId: bld.id,
          floorNumber: i,
          label: `Floor ${i}`,
          createdAt: now,
          updatedAt: now,
        });
      }
      addAuditLog(tx, req.user!, {
        action: 'BUILDING_CREATED',
        entityType: 'Building',
        entityId: bld.id,
        details: `Added building ${bld.name} (${bld.floorsCount} floors) to ${hostel.name}.`,
        ipAddress: req.ip,
      });
      return bld;
    });
    res.status(201).json({ building: created });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.post('/floors', requireRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res) => {
  const parsed = floorSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid floor payload.' });
    return;
  }
  try {
    const created = await dbStore.withTransaction((tx) => {
      const building = tx.buildings.find((b) => b.id === parsed.data.buildingId && b.hostelId === parsed.data.hostelId);
      if (!building) throw Object.assign(new Error('Building not found for hostel.'), { status: 404 });
      if (tx.floors.some((f) => f.buildingId === building.id && f.floorNumber === parsed.data.floorNumber)) {
        throw Object.assign(new Error('This floor number already exists in the selected building.'), { status: 409 });
      }
      const now = new Date().toISOString();
      const floor = {
        id: genId('flr'),
        hostelId: parsed.data.hostelId,
        buildingId: building.id,
        floorNumber: parsed.data.floorNumber,
        label: parsed.data.label.trim(),
        createdAt: now,
        updatedAt: now,
      };
      tx.floors.push(floor);
      building.floorsCount = tx.floors.filter((f) => f.buildingId === building.id).length;
      return floor;
    });
    res.status(201).json({ floor: created });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.get('/rooms', (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;
  const { hostelId, floorId, roomType, status, search } = req.query as Record<string, string | undefined>;

  let rooms = db.rooms;
  if (user.role === 'WARDEN') {
    rooms = rooms.filter((r) => user.assignedHostelIds.includes(r.hostelId));
  } else if (user.role === 'STUDENT') {
    const stu = db.students.find((s) => s.userId === user.id);
    rooms = stu?.roomId ? rooms.filter((r) => r.id === stu.roomId) : [];
  }

  if (hostelId) {
    if (user.role === 'WARDEN' && !assertHostelAuthorized(user, hostelId)) {
      res.status(403).json({ error: 'Access denied to unassigned hostel.' });
      return;
    }
    rooms = rooms.filter((r) => r.hostelId === hostelId);
  }
  if (floorId) rooms = rooms.filter((r) => r.floorId === floorId);
  if (roomType) rooms = rooms.filter((r) => r.roomType === roomType);
  if (status) rooms = rooms.filter((r) => r.status === status);
  if (search) {
    const q = search.toLowerCase();
    rooms = rooms.filter((r) => r.roomNumber.toLowerCase().includes(q));
  }

  const enriched = rooms.map((r) => {
    const hostel = db.hostels.find((h) => h.id === r.hostelId);
    const building = db.buildings.find((b) => b.id === r.buildingId);
    const floor = db.floors.find((f) => f.id === r.floorId);
    const roomBeds = db.beds
      .filter((b) => b.roomId === r.id)
      .map((b) => {
        const occ = b.occupantStudentId ? db.students.find((s) => s.id === b.occupantStudentId) : null;
        return {
          ...b,
          occupantName: occ?.fullName || null,
          occupantCode: occ?.studentIdCode || null,
        };
      });
    return {
      ...r,
      hostelName: hostel?.name || 'Unknown',
      buildingName: building?.name || 'Main Block',
      floorLabel: floor?.label || 'Floor 1',
      beds: roomBeds,
    };
  });

  res.json({ rooms: enriched });
});

router.post('/rooms', requireRoles('SUPER_ADMIN', 'WARDEN'), async (req: AuthenticatedRequest, res) => {
  const parsed = roomSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid room details.', details: parsed.error.flatten() });
    return;
  }

  if (!assertHostelAuthorized(req.user!, parsed.data.hostelId)) {
    res.status(403).json({ error: 'You are not authorized to manage rooms in this hostel.' });
    return;
  }

  try {
    const created = await dbStore.withTransaction((tx) => {
      const hostel = tx.hostels.find((h) => h.id === parsed.data.hostelId);
      if (!hostel) throw Object.assign(new Error('Hostel not found.'), { status: 404 });
      const roomNum = parsed.data.roomNumber.trim().toUpperCase();
      if (tx.rooms.some((r) => r.hostelId === hostel.id && r.roomNumber.toUpperCase() === roomNum)) {
        throw Object.assign(new Error(`Room ${roomNum} already exists in ${hostel.name}.`), { status: 409 });
      }
      const now = new Date().toISOString();
      const roomId = genId('rm');
      const status: import('../types').RoomStatus =
        parsed.data.status === 'UNDER_MAINTENANCE' || parsed.data.status === 'INACTIVE'
          ? parsed.data.status
          : 'AVAILABLE';

      const room = {
        id: roomId,
        hostelId: hostel.id,
        buildingId: parsed.data.buildingId,
        floorId: parsed.data.floorId,
        roomNumber: roomNum,
        roomType: parsed.data.roomType,
        bedCapacity: parsed.data.bedCapacity,
        occupiedBeds: 0,
        availableBeds: status === 'AVAILABLE' ? parsed.data.bedCapacity : 0,
        monthlyFee: parsed.data.monthlyFee,
        facilities: parsed.data.facilities,
        status,
        createdAt: now,
        updatedAt: now,
      };
      tx.rooms.push(room);

      const letters = 'ABCDEFGHIJKL';
      for (let i = 0; i < room.bedCapacity; i++) {
        tx.beds.push({
          id: genId('bed'),
          roomId,
          hostelId: hostel.id,
          bedLabel: `Bed ${letters[i] || i + 1}`,
          status: status === 'AVAILABLE' ? 'AVAILABLE' : 'MAINTENANCE',
          occupantStudentId: null,
          createdAt: now,
          updatedAt: now,
        });
      }

      hostel.totalCapacity = tx.rooms
        .filter((r) => r.hostelId === hostel.id)
        .reduce((sum, r) => sum + r.bedCapacity, 0);

      addAuditLog(tx, req.user!, {
        action: 'ROOM_CREATED',
        entityType: 'Room',
        entityId: roomId,
        details: `Created room ${roomNum} (${room.roomType}, ${room.bedCapacity} beds) in ${hostel.name}.`,
        ipAddress: req.ip,
      });

      return room;
    });
    res.status(201).json({ room: created });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.patch('/rooms/:id', requireRoles('SUPER_ADMIN', 'WARDEN'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    roomType: z.enum(['SINGLE', 'DOUBLE', 'TRIPLE', 'FOUR_SHARING', 'CUSTOM']).optional(),
    bedCapacity: z.coerce.number().int().min(1).max(12).optional(),
    monthlyFee: z.coerce.number().min(0).max(500000).optional(),
    facilities: z.array(z.string()).optional(),
    status: z.enum(['AVAILABLE', 'PARTIALLY_OCCUPIED', 'FULLY_OCCUPIED', 'UNDER_MAINTENANCE', 'INACTIVE']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid room update details.' });
    return;
  }

  try {
    const updated = await dbStore.withTransaction((tx) => {
      const room = tx.rooms.find((r) => r.id === req.params.id);
      if (!room) throw Object.assign(new Error('Room not found.'), { status: 404 });
      if (!assertHostelAuthorized(req.user!, room.hostelId)) {
        throw Object.assign(new Error('Unauthorized for this hostel.'), { status: 403 });
      }

      if (parsed.data.bedCapacity !== undefined) {
        if (parsed.data.bedCapacity < room.occupiedBeds) {
          throw Object.assign(
            new Error(`Cannot reduce capacity below currently occupied beds (${room.occupiedBeds}).`),
            { status: 400 }
          );
        }
        const currentBeds = tx.beds.filter((b) => b.roomId === room.id);
        if (parsed.data.bedCapacity > currentBeds.length) {
          const letters = 'ABCDEFGHIJKL';
          const now = new Date().toISOString();
          for (let i = currentBeds.length; i < parsed.data.bedCapacity; i++) {
            tx.beds.push({
              id: genId('bed'),
              roomId: room.id,
              hostelId: room.hostelId,
              bedLabel: `Bed ${letters[i] || i + 1}`,
              status: 'AVAILABLE',
              occupantStudentId: null,
              createdAt: now,
              updatedAt: now,
            });
          }
        } else if (parsed.data.bedCapacity < currentBeds.length) {
          let toRemove = currentBeds.length - parsed.data.bedCapacity;
          tx.beds = tx.beds.filter((b) => {
            if (b.roomId === room.id && b.status === 'AVAILABLE' && toRemove > 0) {
              toRemove--;
              return false;
            }
            return true;
          });
        }
        room.bedCapacity = parsed.data.bedCapacity;
      }

      if (parsed.data.roomType) room.roomType = parsed.data.roomType;
      if (parsed.data.monthlyFee !== undefined) room.monthlyFee = parsed.data.monthlyFee;
      if (parsed.data.facilities) room.facilities = parsed.data.facilities;

      if (parsed.data.status === 'UNDER_MAINTENANCE' || parsed.data.status === 'INACTIVE') {
        if (room.occupiedBeds > 0) {
          throw Object.assign(
            new Error('Transfer or check out current occupants before marking room under maintenance/inactive.'),
            { status: 409 }
          );
        }
        room.status = parsed.data.status;
        room.availableBeds = 0;
        for (const b of tx.beds.filter((bed) => bed.roomId === room.id)) {
          b.status = 'MAINTENANCE';
        }
      } else if (parsed.data.status === 'AVAILABLE') {
        for (const b of tx.beds.filter((bed) => bed.roomId === room.id && bed.occupantStudentId === null)) {
          b.status = 'AVAILABLE';
        }
        room.availableBeds = room.bedCapacity - room.occupiedBeds;
        room.status = computeRoomStatus(room.bedCapacity, room.occupiedBeds);
      } else {
        room.availableBeds =
          room.status === 'UNDER_MAINTENANCE' || room.status === 'INACTIVE'
            ? 0
            : room.bedCapacity - room.occupiedBeds;
        room.status = computeRoomStatus(room.bedCapacity, room.occupiedBeds, room.status);
      }

      room.updatedAt = new Date().toISOString();
      addAuditLog(tx, req.user!, {
        action: 'ROOM_UPDATED',
        entityType: 'Room',
        entityId: room.id,
        details: `Updated room ${room.roomNumber} (status=${room.status}, capacity=${room.bedCapacity}, fee=${room.monthlyFee}).`,
        ipAddress: req.ip,
      });
      return room;
    });
    res.json({ room: updated });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.delete('/rooms/:id', requireRoles('SUPER_ADMIN', 'WARDEN'), async (req: AuthenticatedRequest, res) => {
  try {
    await dbStore.withTransaction((tx) => {
      const room = tx.rooms.find((r) => r.id === req.params.id);
      if (!room) throw Object.assign(new Error('Room not found.'), { status: 404 });
      if (!assertHostelAuthorized(req.user!, room.hostelId)) {
        throw Object.assign(new Error('Unauthorized for this hostel.'), { status: 403 });
      }
      if (room.occupiedBeds > 0) {
        throw Object.assign(new Error('Cannot delete a room with active occupants.'), { status: 409 });
      }
      tx.rooms = tx.rooms.filter((r) => r.id !== room.id);
      tx.beds = tx.beds.filter((b) => b.roomId !== room.id);
      addAuditLog(tx, req.user!, {
        action: 'ROOM_DELETED',
        entityType: 'Room',
        entityId: room.id,
        details: `Deleted vacant room ${room.roomNumber}.`,
        ipAddress: req.ip,
      });
    });
    res.json({ success: true });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

export default router;
