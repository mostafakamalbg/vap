import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isRemovedOfficerIdentity,
  isRemovedOfficerRosterEntry,
  mergeOfficerRecords,
  officerRecordsMatch
} from './officerIdentity.js';

test('officer records with matching code or ID merge without duplicate names', () => {
  const officers = mergeOfficerRecords([
    { id: 'user-1', code: 'SO-01', name: 'Officer One' },
    { officerId: 'user-1', officerCode: 'SO-01', officerName: 'Officer One', salesTargets: { '2026 session': 10 } },
    { id: 'legacy-1', code: 'SO-01', name: 'Officer One', salesTargets: { '2027 session': 20 } }
  ]);

  assert.equal(officers.length, 1);
  assert.equal(officers[0].id, 'user-1');
  assert.equal(officers[0].salesTargets['2026 session'], 10);
  assert.equal(officers[0].salesTargets['2027 session'], 20);
});

test('same-name officers with separate identifiers remain distinct', () => {
  const officers = mergeOfficerRecords([
    { id: 'user-1', name: 'Same Name' },
    { id: 'user-2', name: 'Same Name' }
  ]);

  assert.equal(officers.length, 2);
});

test('officer matching resolves account IDs, officer IDs, codes, and normalized names', () => {
  assert.equal(officerRecordsMatch(
    { _id: 'account-1', officerCode: 'SO-01', officerName: '  SALES   Officer ' },
    { userId: 'account-1', code: 'SO-01', name: 'Sales Officer' }
  ), true);
  assert.equal(officerRecordsMatch(
    { officerId: 'OFF-01', officerName: 'Sales Officer' },
    { id: 'OFF-01', name: 'Other Name' }
  ), true);
  assert.equal(officerRecordsMatch(
    { name: '  Sales   Officer ' },
    { officerName: 'sales officer' }
  ), true);
  assert.equal(officerRecordsMatch(
    { id: 'account-1', name: 'Sales Officer' },
    { id: 'account-2', name: 'Sales Officer' }
  ), false);
});

test('createdBy is a fallback identity and owner names match when an ID is absent', () => {
  assert.equal(officerRecordsMatch(
    { createdBy: 'account-1' },
    { _id: 'account-1', name: 'Sales Officer' }
  ), true);
  assert.equal(officerRecordsMatch(
    { officerName: 'Sales Officer' },
    { officerId: 'OFF-01', name: 'sales officer' }
  ), true);
  assert.equal(officerRecordsMatch(
    { officerId: 'OFF-02', createdBy: 'account-1', officerName: 'Sales Officer' },
    { officerId: 'OFF-01', name: 'Sales Officer' }
  ), false);
});

test('officer matching recognizes assigned officer identity aliases on transaction records', () => {
  const officer = { id: 'OFF-01', officerCode: 'SO-01', name: 'Sales Officer' };

  assert.equal(officerRecordsMatch(
    { id: 'PAY-1', assignedOfficerId: 'OFF-01' },
    officer
  ), true);
  assert.equal(officerRecordsMatch(
    { id: 'PAY-2', assignedOfficerCode: 'SO-01' },
    officer
  ), true);
  assert.equal(officerRecordsMatch(
    { officerName: 'Sales Officer' },
    officer
  ), true);
});

test('officer identities include hierarchy user IDs and nested assigned-officer references', () => {
  assert.equal(officerRecordsMatch(
    { assignedOfficer: { _id: 'account-7', name: 'Sales Officer' } },
    { hierarchyUserId: 'account-7', name: 'Sales Officer' }
  ), true);
  assert.equal(officerRecordsMatch(
    { assignedOfficer: { code: 'SO-07', name: 'Sales Officer' } },
    { officerCode: 'SO-07', name: 'Sales Officer' }
  ), true);
});

test('merging user and officer records preserves display capitalization and target data', () => {
  const [officer] = mergeOfficerRecords([
    { _id: 'account-1', name: 'Sales Officer', officerCode: 'SO-01' },
    { userId: 'account-1', officerName: 'SALES OFFICER', salesTargets: { 'জুলাই - ডিসেম্বর 2026': 10 } }
  ]);

  assert.equal(officer.name, 'Sales Officer');
  assert.equal(officer.salesTargets['জুলাই - ডিসেম্বর 2026'], 10);
});

test('বদিরুল ইসলাম name variants match without changing other officer identities', () => {
  const [officer] = mergeOfficerRecords([
    { id: 'SO-04', code: 'SO-04', name: 'মোঃ বদিরুল ইসলাম' },
    { officerId: 'SO-04', officerCode: '04', officerName: 'মো: বদিউল ইসলাম' }
  ]);

  assert.equal(officer.id, 'SO-04');
  assert.equal(officer.code, 'SO-04');
  assert.equal(officer.name, 'মোঃ বদিরুল ইসলাম');
});

test('only the two exact removed officer identities are excluded from active rosters', () => {
  assert.equal(isRemovedOfficerRosterEntry({
    id: 'OFF-SO-02',
    code: '2',
    name: 'Basir Ahmed',
    designation: 'ফিল্ড সেলস অফিসার (FSO)'
  }), true);
  assert.equal(isRemovedOfficerIdentity({ rosterStatus: 'removed' }), false);
  assert.equal(isRemovedOfficerRosterEntry({ rosterStatus: 'removed' }), true);
  assert.equal(isRemovedOfficerRosterEntry({
    officerCode: 'SO-00',
    officerName: 'মোঃ বদিরুল ইসলাম',
    designation: 'সেলস অফিসার (SO)'
  }), true);

  assert.equal(isRemovedOfficerRosterEntry({
    id: 'SO-04',
    code: '4',
    name: 'মো: বদিরুল ইসলাম',
    designation: 'সেলস অফিসার (SO)'
  }), false);
  assert.equal(isRemovedOfficerRosterEntry({
    code: 'SO-04',
    name: 'মোঃ বদিউল ইসলাম',
    designation: 'সেলস অফিসার (SO)'
  }), false);
  assert.equal(isRemovedOfficerRosterEntry({
    code: 'ASM-01',
    name: 'বশির আহাম্মেদ',
    designation: 'এরিয়া সেলস ম্যানেজার (ASM)'
  }), false);
  assert.equal(isRemovedOfficerIdentity({
    code: 'SO-03',
    name: 'Basir Ahmed',
    designation: 'সেলস অফিসার (SO)'
  }), false);
  assert.equal(isRemovedOfficerIdentity({
    code: 'SO-02',
    name: 'Other Officer',
    designation: 'সেলস অফিসার (SO)'
  }), false);
});
