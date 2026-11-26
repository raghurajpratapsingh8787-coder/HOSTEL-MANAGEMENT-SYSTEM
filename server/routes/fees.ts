import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { dbStore, genId } from '../db/store';
import {
  computeInvoiceTotals,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
} from '../domain/rules';
import {
  addAuditLog,
  authenticate,
  pushNotification,
  requireRoles,
  type AuthenticatedRequest,
} from '../middleware/security';

const router = Router();

/**
 * Razorpay Webhook (unauthenticated route protected by HMAC-SHA256 signature verification
 * and idempotent webhook event tracking to prevent duplicate payment records).
 */
router.post('/razorpay/webhook', async (req, res) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret) {
    res.status(503).json({ error: 'Razorpay webhook secret is not configured.' });
    return;
  }
  const signature = String(req.headers['x-razorpay-signature'] || '');
  const rawBody = (req as import('express').Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body || {});
  if (!verifyRazorpayWebhookSignature(rawBody, signature, secret)) {
    res.status(401).json({ error: 'Invalid Razorpay webhook signature.' });
    return;
  }

  const eventId = String(req.headers['x-razorpay-event-id'] || req.body?.payload?.payment?.entity?.id || '');
  if (!eventId) {
    res.status(400).json({ error: 'Missing webhook event identifier.' });
    return;
  }

  try {
    const outcome = await dbStore.withTransaction((tx) => {
      if (tx.processedWebhookIds.includes(eventId)) {
        return { duplicate: true };
      }
      tx.processedWebhookIds.push(eventId);
      const paymentEntity = req.body?.payload?.payment?.entity;
      const invoiceId = paymentEntity?.notes?.invoiceId;
      const amount = Number(paymentEntity?.amount || 0) / 100;
      if (invoiceId && amount > 0) {
        const invoice = tx.invoices.find((i) => i.id === invoiceId);
        if (invoice && !tx.payments.some((p) => p.gatewayPaymentId === paymentEntity.id)) {
          const now = new Date().toISOString();
          tx.payments.unshift({
            id: genId('pay'),
            receiptNumber: `RCP-${Date.now().toString().slice(-5)}`,
            invoiceId: invoice.id,
            studentId: invoice.studentId,
            hostelId: invoice.hostelId,
            amount,
            type: 'PAYMENT',
            method: 'RAZORPAY_TEST',
            referenceId: paymentEntity.id,
            gatewayOrderId: paymentEntity.order_id || null,
            gatewayPaymentId: paymentEntity.id,
            notes: 'Verified Razorpay test webhook capture',
            recordedByUserId: 'usr_accountant',
            paidAt: now,
            createdAt: now,
          });
          invoice.paidAmount += amount;
          const totals = computeInvoiceTotals({
            items: invoice.items,
            discountAmount: invoice.discountAmount,
            lateFeeAmount: invoice.lateFeeAmount,
            paidAmount: invoice.paidAmount,
            refundedAmount: invoice.refundedAmount,
            dueDate: invoice.dueDate,
          });
          invoice.balanceDue = totals.balanceDue;
          invoice.status = totals.status;
          invoice.updatedAt = now;
        }
      }
      return { duplicate: false };
    });
    res.json({ received: true, duplicate: outcome.duplicate });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// All remaining fee routes require authenticated sessions
router.use(authenticate);

const feeStructureSchema = z.object({
  hostelId: z.string().min(1),
  name: z.string().min(2).max(120),
  category: z.enum([
    'ADMISSION',
    'MONTHLY_HOSTEL',
    'SECURITY_DEPOSIT',
    'MESS',
    'ELECTRICITY',
    'MAINTENANCE',
    'LATE_PAYMENT',
    'OTHER',
  ]),
  roomType: z.enum(['SINGLE', 'DOUBLE', 'TRIPLE', 'FOUR_SHARING', 'CUSTOM', 'ALL']).default('ALL'),
  amount: z.coerce.number().min(0).max(1000000),
  frequency: z.enum(['ONE_TIME', 'MONTHLY', 'SEMESTER']).default('MONTHLY'),
  dueDayOfMonth: z.coerce.number().int().min(1).max(28).default(10),
  lateFeePerDay: z.coerce.number().min(0).max(5000).default(50),
});

const invoiceCreateSchema = z.object({
  studentId: z.string().min(1),
  billingPeriod: z.string().min(3).max(60),
  dueDate: z.string().min(8),
  items: z
    .array(
      z.object({
        category: z.enum([
          'ADMISSION',
          'MONTHLY_HOSTEL',
          'SECURITY_DEPOSIT',
          'MESS',
          'ELECTRICITY',
          'MAINTENANCE',
          'LATE_PAYMENT',
          'OTHER',
        ]),
        description: z.string().min(2).max(160),
        amount: z.coerce.number().min(1).max(1000000),
      })
    )
    .min(1),
  discountAmount: z.coerce.number().min(0).default(0),
  discountReason: z.string().max(160).optional(),
  lateFeeAmount: z.coerce.number().min(0).default(0),
});

const recordPaymentSchema = z.object({
  invoiceId: z.string().min(1),
  amount: z.coerce.number().positive(),
  method: z.enum(['MANUAL_CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE']),
  referenceId: z.string().min(3).max(80),
  notes: z.string().max(240).optional(),
});

const discountSchema = z.object({
  discountAmount: z.coerce.number().min(0),
  discountReason: z.string().min(3).max(160),
});

const refundSchema = z.object({
  invoiceId: z.string().min(1),
  amount: z.coerce.number().positive(),
  method: z.enum(['MANUAL_CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE']).default('BANK_TRANSFER'),
  referenceId: z.string().min(3).max(80),
  notes: z.string().min(3).max(240),
});

router.get('/structures', requireRoles('SUPER_ADMIN', 'ACCOUNTANT', 'WARDEN'), (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;
  let structures = db.feeStructures;
  if (user.role === 'WARDEN') {
    structures = structures.filter((s) => user.assignedHostelIds.includes(s.hostelId));
  }
  const enriched = structures.map((s) => ({
    ...s,
    hostelName: db.hostels.find((h) => h.id === s.hostelId)?.name || 'All Hostels',
  }));
  res.json({ structures: enriched });
});

router.post('/structures', requireRoles('SUPER_ADMIN', 'ACCOUNTANT'), async (req: AuthenticatedRequest, res) => {
  const parsed = feeStructureSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid fee structure fields.', details: parsed.error.flatten() });
    return;
  }
  const created = await dbStore.withTransaction((tx) => {
    const now = new Date().toISOString();
    const fs = {
      id: genId('fs'),
      ...parsed.data,
      name: parsed.data.name.trim(),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    tx.feeStructures.unshift(fs);
    addAuditLog(tx, req.user!, {
      action: 'FEE_STRUCTURE_CREATED',
      entityType: 'FeeStructure',
      entityId: fs.id,
      details: `Created fee structure "${fs.name}" (${fs.category}, ₹${fs.amount}).`,
      ipAddress: req.ip,
    });
    return fs;
  });
  res.status(201).json({ structure: created });
});

router.get('/invoices', (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;
  const { status, hostelId, studentId } = req.query as Record<string, string | undefined>;

  let invoices = db.invoices;
  if (user.role === 'STUDENT') {
    const stu = db.students.find((s) => s.userId === user.id);
    invoices = stu ? invoices.filter((i) => i.studentId === stu.id) : [];
  } else if (user.role === 'WARDEN') {
    invoices = invoices.filter((i) => user.assignedHostelIds.includes(i.hostelId));
  }

  if (status) invoices = invoices.filter((i) => i.status === status);
  if (hostelId) {
    if (user.role === 'WARDEN' && !user.assignedHostelIds.includes(hostelId)) {
      res.status(403).json({ error: 'Access denied to unassigned hostel invoices.' });
      return;
    }
    invoices = invoices.filter((i) => i.hostelId === hostelId);
  }
  if (studentId && user.role !== 'STUDENT') invoices = invoices.filter((i) => i.studentId === studentId);

  const enriched = invoices.map((inv) => {
    const student = db.students.find((s) => s.id === inv.studentId);
    const hostel = db.hostels.find((h) => h.id === inv.hostelId);
    const invPayments = db.payments.filter((p) => p.invoiceId === inv.id);
    return {
      ...inv,
      studentName: student?.fullName || 'Unknown',
      studentCode: student?.studentIdCode || '—',
      studentEmail: student?.email || '',
      hostelName: hostel?.name || 'Unassigned',
      payments: invPayments,
    };
  });

  res.json({
    invoices: enriched,
    razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
  });
});

router.post('/invoices', requireRoles('SUPER_ADMIN', 'ACCOUNTANT'), async (req: AuthenticatedRequest, res) => {
  const parsed = invoiceCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid invoice payload.', details: parsed.error.flatten() });
    return;
  }

  try {
    const created = await dbStore.withTransaction((tx) => {
      const student = tx.students.find((s) => s.id === parsed.data.studentId);
      if (!student) throw Object.assign(new Error('Student not found.'), { status: 404 });

      const calc = computeInvoiceTotals({
        items: parsed.data.items,
        discountAmount: parsed.data.discountAmount,
        lateFeeAmount: parsed.data.lateFeeAmount,
        paidAmount: 0,
        dueDate: parsed.data.dueDate,
      });

      const now = new Date().toISOString();
      const invNum = `INV-${new Date().getFullYear()}-${String(tx.invoices.length + 1001).padStart(4, '0')}`;
      const invoice = {
        id: genId('inv'),
        invoiceNumber: invNum,
        studentId: student.id,
        hostelId: student.hostelId || tx.hostels[0]?.id || 'hst_north',
        billingPeriod: parsed.data.billingPeriod.trim(),
        items: parsed.data.items,
        subtotal: calc.subtotal,
        discountAmount: parsed.data.discountAmount,
        discountReason: parsed.data.discountReason?.trim() || null,
        lateFeeAmount: parsed.data.lateFeeAmount,
        totalAmount: calc.totalAmount,
        paidAmount: 0,
        refundedAmount: 0,
        balanceDue: calc.balanceDue,
        dueDate: parsed.data.dueDate,
        status: calc.status,
        createdByUserId: req.user!.id,
        createdAt: now,
        updatedAt: now,
      };
      tx.invoices.unshift(invoice);

      addAuditLog(tx, req.user!, {
        action: 'INVOICE_GENERATED',
        entityType: 'Invoice',
        entityId: invoice.id,
        details: `Generated invoice ${invNum} for ${student.fullName} (₹${invoice.totalAmount}).`,
        ipAddress: req.ip,
      });

      pushNotification(tx, {
        userId: student.userId,
        title: `New Fee Invoice ${invNum}`,
        message: `An invoice of ₹${invoice.totalAmount.toLocaleString()} for ${invoice.billingPeriod} is due on ${invoice.dueDate}.`,
        type: 'INFO',
        link: '/fees',
      });

      return invoice;
    });
    res.status(201).json({ invoice: created });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.patch('/invoices/:id/discount', requireRoles('SUPER_ADMIN', 'ACCOUNTANT'), async (req: AuthenticatedRequest, res) => {
  const parsed = discountSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid discount details.' });
    return;
  }

  try {
    const updated = await dbStore.withTransaction((tx) => {
      const inv = tx.invoices.find((i) => i.id === req.params.id);
      if (!inv) throw Object.assign(new Error('Invoice not found.'), { status: 404 });
      if (parsed.data.discountAmount > inv.subtotal) {
        throw Object.assign(new Error('Discount cannot exceed invoice subtotal.'), { status: 400 });
      }
      inv.discountAmount = parsed.data.discountAmount;
      inv.discountReason = parsed.data.discountReason.trim();
      const calc = computeInvoiceTotals({
        items: inv.items,
        discountAmount: inv.discountAmount,
        lateFeeAmount: inv.lateFeeAmount,
        paidAmount: inv.paidAmount,
        refundedAmount: inv.refundedAmount,
        dueDate: inv.dueDate,
      });
      inv.totalAmount = calc.totalAmount;
      inv.balanceDue = calc.balanceDue;
      inv.status = calc.status;
      inv.updatedAt = new Date().toISOString();

      addAuditLog(tx, req.user!, {
        action: 'FEE_DISCOUNT_APPLIED',
        entityType: 'Invoice',
        entityId: inv.id,
        details: `Applied ₹${inv.discountAmount} discount to ${inv.invoiceNumber}: ${inv.discountReason}.`,
        ipAddress: req.ip,
      });
      return inv;
    });
    res.json({ invoice: updated });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.get('/payments', (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;
  let payments = db.payments;
  if (user.role === 'STUDENT') {
    const stu = db.students.find((s) => s.userId === user.id);
    payments = stu ? payments.filter((p) => p.studentId === stu.id) : [];
  } else if (user.role === 'WARDEN') {
    payments = payments.filter((p) => user.assignedHostelIds.includes(p.hostelId));
  }

  const enriched = payments.map((p) => {
    const student = db.students.find((s) => s.id === p.studentId);
    const invoice = db.invoices.find((i) => i.id === p.invoiceId);
    const hostel = db.hostels.find((h) => h.id === p.hostelId);
    return {
      ...p,
      studentName: student?.fullName || 'Unknown',
      studentCode: student?.studentIdCode || '—',
      invoiceNumber: invoice?.invoiceNumber || '—',
      billingPeriod: invoice?.billingPeriod || '—',
      hostelName: hostel?.name || '—',
    };
  });

  res.json({ payments: enriched });
});

router.post('/payments', requireRoles('SUPER_ADMIN', 'ACCOUNTANT'), async (req: AuthenticatedRequest, res) => {
  const parsed = recordPaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment record fields.', details: parsed.error.flatten() });
    return;
  }

  try {
    const result = await dbStore.withTransaction((tx) => {
      const inv = tx.invoices.find((i) => i.id === parsed.data.invoiceId);
      if (!inv) throw Object.assign(new Error('Invoice not found.'), { status: 404 });
      if (inv.status === 'CANCELLED') {
        throw Object.assign(new Error('Cannot record payment against a cancelled invoice.'), { status: 400 });
      }
      if (parsed.data.amount > inv.balanceDue) {
        throw Object.assign(
          new Error(`Payment amount (₹${parsed.data.amount}) exceeds remaining balance due (₹${inv.balanceDue}).`),
          { status: 400 }
        );
      }
      const refClean = parsed.data.referenceId.trim();
      if (tx.payments.some((p) => p.referenceId.toLowerCase() === refClean.toLowerCase())) {
        throw Object.assign(new Error('Duplicate payment reference ID detected.'), { status: 409 });
      }

      const now = new Date().toISOString();
      const payment = {
        id: genId('pay'),
        receiptNumber: `RCP-${String(tx.payments.length + 2001)}`,
        invoiceId: inv.id,
        studentId: inv.studentId,
        hostelId: inv.hostelId,
        amount: parsed.data.amount,
        type: 'PAYMENT' as const,
        method: parsed.data.method,
        referenceId: refClean,
        notes: parsed.data.notes?.trim() || null,
        recordedByUserId: req.user!.id,
        paidAt: now,
        createdAt: now,
      };
      tx.payments.unshift(payment);

      inv.paidAmount = Math.round((inv.paidAmount + parsed.data.amount) * 100) / 100;
      const calc = computeInvoiceTotals({
        items: inv.items,
        discountAmount: inv.discountAmount,
        lateFeeAmount: inv.lateFeeAmount,
        paidAmount: inv.paidAmount,
        refundedAmount: inv.refundedAmount,
        dueDate: inv.dueDate,
      });
      inv.balanceDue = calc.balanceDue;
      inv.status = calc.status;
      inv.updatedAt = now;

      const student = tx.students.find((s) => s.id === inv.studentId);
      addAuditLog(tx, req.user!, {
        action: 'PAYMENT_RECORDED',
        entityType: 'Payment',
        entityId: payment.id,
        details: `Recorded ₹${payment.amount} (${payment.method}, Ref: ${payment.referenceId}) for ${inv.invoiceNumber}. New status: ${inv.status}.`,
        ipAddress: req.ip,
      });

      if (student) {
        pushNotification(tx, {
          userId: student.userId,
          title: `Payment Receipt ${payment.receiptNumber}`,
          message: `Payment of ₹${payment.amount.toLocaleString()} for ${inv.invoiceNumber} has been confirmed.`,
          type: 'SUCCESS',
          link: '/fees',
        });
      }

      return { payment, invoice: inv };
    });

    res.status(201).json(result);
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.post('/refunds', requireRoles('SUPER_ADMIN', 'ACCOUNTANT'), async (req: AuthenticatedRequest, res) => {
  const parsed = refundSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid refund details.' });
    return;
  }

  try {
    const result = await dbStore.withTransaction((tx) => {
      const inv = tx.invoices.find((i) => i.id === parsed.data.invoiceId);
      if (!inv) throw Object.assign(new Error('Invoice not found.'), { status: 404 });
      const refundable = inv.paidAmount - inv.refundedAmount;
      if (parsed.data.amount > refundable) {
        throw Object.assign(new Error(`Refund exceeds net paid amount (₹${refundable}).`), { status: 400 });
      }
      const now = new Date().toISOString();
      const refund = {
        id: genId('ref'),
        receiptNumber: `RFD-${String(tx.payments.length + 3001)}`,
        invoiceId: inv.id,
        studentId: inv.studentId,
        hostelId: inv.hostelId,
        amount: parsed.data.amount,
        type: 'REFUND' as const,
        method: parsed.data.method,
        referenceId: parsed.data.referenceId.trim(),
        notes: parsed.data.notes.trim(),
        recordedByUserId: req.user!.id,
        paidAt: now,
        createdAt: now,
      };
      tx.payments.unshift(refund);

      inv.refundedAmount = Math.round((inv.refundedAmount + parsed.data.amount) * 100) / 100;
      const calc = computeInvoiceTotals({
        items: inv.items,
        discountAmount: inv.discountAmount,
        lateFeeAmount: inv.lateFeeAmount,
        paidAmount: inv.paidAmount,
        refundedAmount: inv.refundedAmount,
        dueDate: inv.dueDate,
      });
      inv.balanceDue = calc.balanceDue;
      inv.status = calc.status;
      inv.updatedAt = now;

      addAuditLog(tx, req.user!, {
        action: 'REFUND_RECORDED',
        entityType: 'Payment',
        entityId: refund.id,
        details: `Issued ₹${refund.amount} refund against ${inv.invoiceNumber}. Reason: ${refund.notes}.`,
        ipAddress: req.ip,
      });

      return { refund, invoice: inv };
    });
    res.status(201).json(result);
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.post('/razorpay/order', requireRoles('SUPER_ADMIN', 'ACCOUNTANT', 'STUDENT'), async (req: AuthenticatedRequest, res) => {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    res.status(503).json({
      error: 'Razorpay test credentials are not configured on the server. Use verified manual payment recording via the Accounts office.',
      configured: false,
    });
    return;
  }

  const schema = z.object({ invoiceId: z.string().min(1), amount: z.coerce.number().positive() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid order request.' });
    return;
  }

  const db = dbStore.getSnapshot();
  const inv = db.invoices.find((i) => i.id === parsed.data.invoiceId);
  if (!inv) {
    res.status(404).json({ error: 'Invoice not found.' });
    return;
  }
  if (req.user!.role === 'STUDENT') {
    const stu = db.students.find((s) => s.userId === req.user!.id);
    if (!stu || inv.studentId !== stu.id) {
      res.status(403).json({ error: 'You can only initiate payments for your own invoices.' });
      return;
    }
  }
  if (inv.status === 'CANCELLED' || parsed.data.amount > inv.balanceDue) {
    res.status(400).json({ error: 'Payment amount exceeds remaining invoice balance or invoice is cancelled.' });
    return;
  }

  const orderId = `order_test_${crypto.randomBytes(8).toString('hex')}`;
  res.json({
    orderId,
    keyId,
    amountInPaise: Math.round(parsed.data.amount * 100),
    currency: 'INR',
  });
});

router.post('/razorpay/verify', requireRoles('SUPER_ADMIN', 'ACCOUNTANT', 'STUDENT'), async (req: AuthenticatedRequest, res) => {
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keySecret) {
    res.status(503).json({ error: 'Razorpay gateway is not configured.' });
    return;
  }
  const schema = z.object({
    invoiceId: z.string().min(1),
    orderId: z.string().min(1),
    paymentId: z.string().min(1),
    signature: z.string().min(10),
    amount: z.coerce.number().positive(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Razorpay verification payload.' });
    return;
  }

  const valid = verifyRazorpaySignature({
    orderId: parsed.data.orderId,
    paymentId: parsed.data.paymentId,
    signature: parsed.data.signature,
    secret: keySecret,
  });
  if (!valid) {
    res.status(400).json({ error: 'Payment signature verification failed.' });
    return;
  }

  try {
    const result = await dbStore.withTransaction((tx) => {
      if (tx.payments.some((p) => p.gatewayPaymentId === parsed.data.paymentId)) {
        throw Object.assign(new Error('Duplicate payment record prevented.'), { status: 409 });
      }
      const inv = tx.invoices.find((i) => i.id === parsed.data.invoiceId);
      if (!inv) throw Object.assign(new Error('Invoice not found.'), { status: 404 });
      if (req.user!.role === 'STUDENT') {
        const stu = tx.students.find((s) => s.userId === req.user!.id);
        if (!stu || inv.studentId !== stu.id) {
          throw Object.assign(new Error('You can only verify payments for your own invoices.'), { status: 403 });
        }
      }
      if (inv.status === 'CANCELLED') {
        throw Object.assign(new Error('Cannot record payment against a cancelled invoice.'), { status: 400 });
      }
      if (parsed.data.amount > inv.balanceDue) {
        throw Object.assign(new Error('Payment amount exceeds remaining invoice balance.'), { status: 400 });
      }

      const now = new Date().toISOString();
      const payment = {
        id: genId('pay'),
        receiptNumber: `RCP-${String(tx.payments.length + 2001)}`,
        invoiceId: inv.id,
        studentId: inv.studentId,
        hostelId: inv.hostelId,
        amount: parsed.data.amount,
        type: 'PAYMENT' as const,
        method: 'RAZORPAY_TEST' as const,
        referenceId: parsed.data.paymentId,
        gatewayOrderId: parsed.data.orderId,
        gatewayPaymentId: parsed.data.paymentId,
        notes: 'Signature-verified Razorpay Test Mode capture',
        recordedByUserId: req.user!.id,
        paidAt: now,
        createdAt: now,
      };
      tx.payments.unshift(payment);
      inv.paidAmount = Math.round((inv.paidAmount + parsed.data.amount) * 100) / 100;
      const calc = computeInvoiceTotals({
        items: inv.items,
        discountAmount: inv.discountAmount,
        lateFeeAmount: inv.lateFeeAmount,
        paidAmount: inv.paidAmount,
        refundedAmount: inv.refundedAmount,
        dueDate: inv.dueDate,
      });
      inv.balanceDue = calc.balanceDue;
      inv.status = calc.status;
      inv.updatedAt = now;
      return { payment, invoice: inv };
    });
    res.json(result);
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

export default router;
