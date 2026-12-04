import { BusinessRecord, OfficerDirectory } from './models.js';
import {
  isRemovedOfficerRosterEntry,
  mergeOfficerRecords
} from '../shared/officerIdentity.js';

export async function getOfficerDirectoryRecords() {
  const [legacyRecords, directoryRecords] = await Promise.all([
    BusinessRecord.find({ type: 'officers' }).select('data').lean(),
    OfficerDirectory.find({ rosterStatus: { $ne: 'removed' } }).lean()
  ]);
  const activeSourceRecords = [
    ...legacyRecords.map((record) => record.data),
    ...directoryRecords
  ].filter((record) => record && !isRemovedOfficerRosterEntry(record));
  return mergeOfficerRecords(activeSourceRecords)
    .filter((record) => !isRemovedOfficerRosterEntry(record));
}
