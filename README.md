# AegisDorm — University Hostel Management System

**Prepared for:** Raghuraj Pratap Singh (`raghurajpratapsingh8787@gmail.com`)

A full-stack college and university Hostel Management System with 4 role-specific portals (**Super Admin**, **Hostel Warden**, **Accountant**, **Student**), Express + TypeScript REST API, 19 MongoDB Mongoose models, atomic transactional bed allocation, fee & receipt management, complaint & maintenance workflows, visitor & leave approvals, attendance roll call, and Socket.IO real-time notifications.

---

## Demo Accounts (Password: `Campus@2026`)

| Role | Name | Email | Scope |
| :--- | :--- | :--- | :--- |
| **Super Admin** | Raghuraj Pratap Singh | `raghurajpratapsingh8787@gmail.com` | All hostels, RBAC, finance, settings & audit logs |
| **Hostel Warden** | Dr. Vikramaditya Rathore | `warden.north@aegisdorm.edu` | Scoped strictly to North Horizon Hall |
| **Accountant** | Ananya Kulkarni | `accounts@aegisdorm.edu` | Fee structures, invoices, payments, refunds & reports |
| **Student** | Aarav Sharma | `aarav.sharma@aegisdorm.edu` | Own profile, room N-101, invoices, complaints & leaves |

---

## Installation & Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (copy `.env.example` to `.env`):
   - Set `MONGODB_URI` to connect MongoDB Atlas (if omitted, the built-in ACID-serialized local transactional store in `data/hostel-db.json` activates automatically).
   - Set `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` for production.
   - Optionally configure `SMTP_*` (Nodemailer) and `RAZORPAY_*` (Test Mode).
3. Seed the database:
   ```bash
   npm run seed
   ```
4. Start the full-stack server (Express API + Socket.IO + Vite frontend on port `3000`):
   ```bash
   npm run dev
   ```
5. Build & run in production:
   ```bash
   npm run build
   npm start
   ```

---

## Testing

Run the automated backend business-logic, concurrency, Razorpay HMAC, and RBAC test suite:

```bash
npm test
```

---

## Architecture & API Endpoints

- **19 Mongoose Models** (`server/models/mongooseModels.ts`): `User`, `Hostel`, `Building`, `Floor`, `Room`, `Bed`, `Student`, `RoomAllocation`, `FeeStructure`, `Invoice`, `Payment`, `Complaint`, `MaintenanceRequest`, `Visitor`, `LeaveRequest`, `Attendance`, `Announcement`, `Notification`, `AuditLog`.
- **Auth (`/api/auth`)**: `POST /login`, `POST /register`, `POST /refresh`, `POST /logout`, `GET /me`, `POST /password-reset/request`, `POST /password-reset/confirm`, `PATCH /profile`, `POST /change-password`, `GET/POST/PATCH /users`.
- **Hostels & Rooms (`/api/hostels`)**: `GET/POST /`, `PATCH /:id`, `POST /buildings`, `POST /floors`, `GET/POST/PATCH/DELETE /rooms`.
- **Students & Allocations (`/api/students`)**: `GET/POST /`, `GET /:id`, `GET/POST /allocations`, `POST /allocations/:id/check-in`, `POST /allocations/:id/transfer`, `POST /allocations/:id/check-out`.
- **Fees (`/api/fees`)**: `GET/POST /structures`, `GET/POST /invoices`, `PATCH /invoices/:id/discount`, `GET/POST /payments`, `POST /refunds`, `POST /razorpay/order`, `POST /razorpay/verify`, `POST /razorpay/webhook`.
- **Operations (`/api/ops`)**: `GET /dashboard`, `GET/POST/PATCH /complaints`, `GET/POST/PATCH /maintenance`, `GET/POST/PATCH /visitors`, `GET/POST/PATCH /leaves`, `GET/POST /attendance`, `GET/POST /announcements`, `GET/PATCH/POST /notifications`, `GET /reports/summary`, `GET /audit-logs`, `GET/PATCH /settings`, `POST/GET /uploads`.
