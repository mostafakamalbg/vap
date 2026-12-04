import assert from 'node:assert/strict';
import test from 'node:test';
import { Invoice, InvoiceSequence, Order } from './models.js';
import { reserveNextInvoiceNumber } from './invoiceNumbering.js';

test('invoice numbers start at 3074 per depot, advance independently, and skip occupied numbers', async () => {
  const originalMethods = {
    sequenceUpdateOne: InvoiceSequence.updateOne,
    sequenceFindOneAndUpdate: InvoiceSequence.findOneAndUpdate,
    invoiceExists: Invoice.exists,
    orderExists: Order.exists
  };
  const counters = new Map([['global', 3191]]);
  const existingInvoiceNumbers = new Set(['INV-RNG-3074']);

  InvoiceSequence.updateOne = async (filter, update) => {
    assert.match(filter._id, /^invoice-sequence:/);
    if (!counters.has(filter._id)) counters.set(filter._id, update.$setOnInsert.sequence);
  };
  InvoiceSequence.findOneAndUpdate = async (filter, update) => {
    const sequence = counters.get(filter._id) + update.$inc.sequence;
    counters.set(filter._id, sequence);
    return { sequence };
  };
  Invoice.exists = async ({ $or }) => $or.some((condition) => (
    existingInvoiceNumbers.has(condition.id) || existingInvoiceNumbers.has(condition.invoiceNo)
  )) ? { _id: 'existing-invoice' } : null;
  Order.exists = async () => null;

  try {
    const firstRangpurNumber = await reserveNextInvoiceNumber('rangpur');
    const secondRangpurNumber = await reserveNextInvoiceNumber('rangpur');
    const firstDhakaNumber = await reserveNextInvoiceNumber('dhaka');

    assert.equal(firstRangpurNumber.invoiceNo, 'INV-RNG-3075');
    assert.equal(secondRangpurNumber.invoiceNo, 'INV-RNG-3076');
    assert.equal(firstDhakaNumber.invoiceNo, 'INV-DHK-3074');
    assert.equal(firstRangpurNumber.depotId, 'rangpur');
    assert.equal(firstRangpurNumber.depotCode, 'RNG');
  } finally {
    InvoiceSequence.updateOne = originalMethods.sequenceUpdateOne;
    InvoiceSequence.findOneAndUpdate = originalMethods.sequenceFindOneAndUpdate;
    Invoice.exists = originalMethods.invoiceExists;
    Order.exists = originalMethods.orderExists;
  }
});
