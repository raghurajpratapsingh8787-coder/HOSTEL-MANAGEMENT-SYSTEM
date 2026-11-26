import 'dotenv/config';
import { dbStore, getDemoPassword } from '../db/store';

async function main() {
  const state = await dbStore.resetAndSeed();
  console.log(`Seeded AegisDorm database successfully:`);
  console.log(`- Users: ${state.users.length}`);
  console.log(`- Hostels: ${state.hostels.length}, Rooms: ${state.rooms.length}, Beds: ${state.beds.length}`);
  console.log(`- Students: ${state.students.length}, Allocations: ${state.roomAllocations.length}`);
  console.log(`- Invoices: ${state.invoices.length}, Payments: ${state.payments.length}`);
  console.log(`- Demo accounts password: ${getDemoPassword()}`);
  console.log(`  Super Admin: raghurajpratapsingh8787@gmail.com`);
  console.log(`  Warden:      warden.north@aegisdorm.edu`);
  console.log(`  Accountant:  accounts@aegisdorm.edu`);
  console.log(`  Student:     aarav.sharma@aegisdorm.edu`);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
