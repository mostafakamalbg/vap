import { Dealer } from './models.js';
import { normalizeDealerAssignment } from '../shared/codes.js';
import { getOfficerDirectoryRecords } from './officerDirectory.js';

export async function getDealersWithOfficerCodes() {
  const [officers, dealerRecords] = await Promise.all([
    getOfficerDirectoryRecords(),
    Dealer.find({}).sort({ code: 1 }).lean()
  ]);
  const dealers = dealerRecords.map((dealer) => normalizeDealerAssignment(dealer, officers));
  return { officers, dealers };
}
