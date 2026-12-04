import 'dotenv/config';
import mongoose from 'mongoose';
import dbConnect from '../lib/mongodb.js';
import { Dealer, MonthlySalesCollection } from '../lib/models.js';
import {
  clearMatchingDealerDueFields,
  clearMatchingMonthlyReportDue
} from '../shared/staleDealerDues.js';

const dealerName = 'মেসার্স লিয়ন ট্রেডার্স';
const staleDue = 215322;
const apply = process.argv.includes('--apply');
const confirmed = process.argv.includes('--confirm=CLEAR_LION_TRADERS_STALE_DUES');

if (apply && !confirmed) {
  throw new Error('Apply requires --confirm=CLEAR_LION_TRADERS_STALE_DUES.');
}
if (!process.env.MONGODB_URI?.trim() && !process.env.MONGO_URI?.trim()) {
  throw new Error('Set MONGODB_URI or MONGO_URI before running this cleanup.');
}
if (!await dbConnect()) throw new Error('Could not connect to MongoDB.');

const reportFilter = { 'parties.nameOfTheParty': dealerName };

function createPlan(dealer, reports) {
  const dealerChanges = clearMatchingDealerDueFields(dealer, staleDue);
  const reportChanges = reports.flatMap((report) => {
    const result = clearMatchingMonthlyReportDue(report, dealerName, staleDue);
    return result.updatedPartyCount
      ? [{ id: String(report._id), parties: result.parties, updatedPartyCount: result.updatedPartyCount }]
      : [];
  });
  return { dealerChanges, reportChanges };
}

function printSummary(plan, label) {
  console.log(`${label} ${dealerName} stale due cleanup:`);
  console.log(JSON.stringify({
    dealerFieldsToZero: plan.dealerChanges.clearedFields,
    historyEntriesToZero: plan.dealerChanges.clearedHistoryEntries,
    monthlyReportsToUpdate: plan.reportChanges.length,
    reportPartyRowsToUpdate: plan.reportChanges.reduce(
      (sum, report) => sum + report.updatedPartyCount,
      0
    ),
    staleDueAmount: staleDue,
    invoicesPaymentsExpensesTargetsAndStockChanged: false,
    otherDealersChanged: false
  }, null, 2));
}

try {
  const dealers = await Dealer.find({ shopName: dealerName }).lean();
  if (dealers.length !== 1) {
    throw new Error(`Expected exactly one dealer named "${dealerName}", found ${dealers.length}.`);
  }
  const reports = await MonthlySalesCollection.find(reportFilter).lean();
  const plan = createPlan(dealers[0], reports);

  if (!apply) {
    printSummary(plan, 'Dry run');
    console.log('No records were changed. Review the summary before applying.');
    console.log('Apply with: npm run cleanup:lion-traders-stale-dues -- --apply --confirm=CLEAR_LION_TRADERS_STALE_DUES');
  } else {
    const session = await mongoose.startSession();
    let appliedPlan;
    try {
      await session.withTransaction(async () => {
        const currentDealer = await Dealer.findOne({
          _id: dealers[0]._id,
          shopName: dealerName
        }).session(session).lean();
        if (!currentDealer) throw new Error('The target dealer changed or disappeared; no records were changed.');
        const currentReports = await MonthlySalesCollection.find(reportFilter)
          .session(session)
          .lean();
        const transactionPlan = createPlan(currentDealer, currentReports);

        if (transactionPlan.dealerChanges.clearedFields.length) {
          const result = await Dealer.updateOne(
            { _id: currentDealer._id, shopName: dealerName },
            { $set: transactionPlan.dealerChanges.patch },
            { session, runValidators: true }
          );
          if (result.matchedCount !== 1) {
            throw new Error('The target dealer changed during cleanup; transaction aborted.');
          }
        }

        for (const report of transactionPlan.reportChanges) {
          const result = await MonthlySalesCollection.updateOne(
            { _id: new mongoose.Types.ObjectId(report.id) },
            { $set: { parties: report.parties } },
            { session, runValidators: true }
          );
          if (result.matchedCount !== 1) {
            throw new Error('A matching report changed during cleanup; transaction aborted.');
          }
        }
        appliedPlan = transactionPlan;
      });
    } finally {
      await session.endSession();
    }
    printSummary(appliedPlan, 'Applied');
    console.log('Only the named dealer due fields/history and matching saved report rows were updated.');
  }
} finally {
  await mongoose.disconnect();
}
