import assert from 'node:assert/strict';
import test from 'node:test';
import { Invoice, InvoiceSequence, Order } from './models.js';
import { runWithCompanyId } from './companyContext.js';
import {
  getNextDamageReturnNumber,
  getNextInvoiceNumber,
  reserveNextDamageReturnNumber,
  reserveNextInvoiceNumber
} from './invoiceNumbering.js';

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

test('invoice number preview uses the latest saved invoice without reserving a number', async () => {
  const originalFind = Invoice.find;
  const savedInvoices = [
    { id: 'INV-RNG-3074', invoiceNo: 'INV-RNG-3074', seqNumber: 3074 },
    { id: 'INV-RNG-3081', invoiceNo: 'INV-RNG-3081', seqNumber: 3081 }
  ];
  Invoice.find = (filter) => {
    assert.deepEqual(filter, {
      $or: [
        { depotId: 'rangpur' },
        { depotId: { $exists: false } },
        { depotId: null },
        { depotId: '' }
      ]
    });
    return {
      select: () => ({
        lean: async () => savedInvoices
      })
    };
  };

  try {
    const nextNumber = await getNextInvoiceNumber('rangpur');
    assert.equal(nextNumber.invoiceNo, 'INV-RNG-3082');
    assert.equal(nextNumber.seqNumber, 3082);
    assert.deepEqual(savedInvoices.map((invoice) => invoice.invoiceNo), [
      'INV-RNG-3074',
      'INV-RNG-3081'
    ]);
  } finally {
    Invoice.find = originalFind;
  }
});

test('new companies use isolated invoice sequence keys and invoice numbers', async () => {
  const originalMethods = {
    sequenceUpdateOne: InvoiceSequence.updateOne,
    sequenceFindOneAndUpdate: InvoiceSequence.findOneAndUpdate,
    invoiceExists: Invoice.exists,
    orderExists: Order.exists
  };
  const counters = new Map();
  InvoiceSequence.updateOne = async (filter, update) => {
    if (!counters.has(filter._id)) counters.set(filter._id, update.$setOnInsert.sequence);
  };
  InvoiceSequence.findOneAndUpdate = async (filter, update) => {
    const sequence = counters.get(filter._id) + update.$inc.sequence;
    counters.set(filter._id, sequence);
    return { sequence };
  };
  Invoice.exists = async () => null;
  Order.exists = async () => null;

  try {
    const number = await runWithCompanyId('c_12345678901234567890123456789012', () => (
      reserveNextInvoiceNumber('rangpur')
    ));
    assert.match(number.id, /^C[0-9A-F]{12}-INV-RNG-3074$/);
    assert.equal(number.id, number.invoiceNo);
    assert.ok([...counters.keys()][0].startsWith('C123456789012-invoice-sequence:'));
  } finally {
    InvoiceSequence.updateOne = originalMethods.sequenceUpdateOne;
    InvoiceSequence.findOneAndUpdate = originalMethods.sequenceFindOneAndUpdate;
    Invoice.exists = originalMethods.invoiceExists;
    Order.exists = originalMethods.orderExists;
  }
});

test('invoice number preview preserves a saved number prefix and padding', async () => {
  const originalFind = Invoice.find;
  Invoice.find = () => ({
    select: () => ({
      lean: async () => [{ id: 'INV-001', invoiceNo: 'INV-001' }]
    })
  });

  try {
    const nextNumber = await getNextInvoiceNumber('rangpur');
    assert.equal(nextNumber.invoiceNo, 'INV-002');
  } finally {
    Invoice.find = originalFind;
  }
});

test('regular invoice preview ignores dedicated damage return serials', async () => {
  const originalFind = Invoice.find;
  Invoice.find = () => ({
    select: () => ({
      lean: async () => [{
        id: 'DR-RNG-0001',
        invoiceNo: 'DR-RNG-0001',
        seqNumber: 1,
        invoiceType: 'depot_factory_return',
        damageReturnNo: 'DR-RNG-0001'
      }]
    })
  });

  try {
    const nextNumber = await getNextInvoiceNumber('rangpur');
    assert.equal(nextNumber.invoiceNo, 'INV-RNG-3074');
  } finally {
    Invoice.find = originalFind;
  }
});

test('damage return serials are independent and sequential per depot', async () => {
  const originalMethods = {
    invoiceFind: Invoice.find,
    sequenceUpdateOne: InvoiceSequence.updateOne,
    sequenceFindOneAndUpdate: InvoiceSequence.findOneAndUpdate,
    invoiceExists: Invoice.exists,
    orderExists: Order.exists
  };
  const savedInvoices = [
    { depotId: 'rangpur', invoiceType: 'depot_factory_return', damageReturnNo: 'DR-RNG-0004' },
    { depotId: 'dhaka', invoiceType: 'depot_factory_return', damageReturnNo: 'DR-DHK-0009' },
    { depotId: 'head-office', invoiceType: 'depot_factory_return', damageReturnNo: 'DR-HOF-0002' }
  ];
  const counters = new Map();
  Invoice.find = (filter) => ({
    select: () => ({
      lean: async () => savedInvoices.filter((invoice) => (
        invoice.invoiceType === filter.invoiceType
        && (filter.depotId
          ? invoice.depotId === filter.depotId
          : invoice.depotId === 'rangpur')
      ))
    })
  });
  InvoiceSequence.updateOne = async (filter, update) => {
    if (update.$setOnInsert && !counters.has(filter._id)) {
      counters.set(filter._id, update.$setOnInsert.sequence);
    }
    if (update.$max) {
      counters.set(filter._id, Math.max(counters.get(filter._id), update.$max.sequence));
    }
  };
  InvoiceSequence.findOneAndUpdate = async (filter, update) => {
    const sequence = counters.get(filter._id) + update.$inc.sequence;
    counters.set(filter._id, sequence);
    return { sequence };
  };
  Invoice.exists = async () => null;
  Order.exists = async () => null;

  try {
    const rangpurPreview = await getNextDamageReturnNumber('rangpur');
    const firstRangpur = await reserveNextDamageReturnNumber('rangpur');
    const secondRangpur = await reserveNextDamageReturnNumber('rangpur');
    const firstDhaka = await reserveNextDamageReturnNumber('dhaka');
    const firstHeadOffice = await reserveNextDamageReturnNumber('head-office');

    assert.equal(rangpurPreview.damageReturnNo, 'DR-RNG-0005');
    assert.equal(firstRangpur.damageReturnNo, 'DR-RNG-0005');
    assert.equal(secondRangpur.damageReturnNo, 'DR-RNG-0006');
    assert.equal(firstDhaka.damageReturnNo, 'DR-DHK-0010');
    assert.equal(firstHeadOffice.damageReturnNo, 'DR-HOF-0003');
    assert.equal(firstRangpur.depotId, 'rangpur');
    assert.equal(firstDhaka.depotId, 'dhaka');
  } finally {
    Invoice.find = originalMethods.invoiceFind;
    InvoiceSequence.updateOne = originalMethods.sequenceUpdateOne;
    InvoiceSequence.findOneAndUpdate = originalMethods.sequenceFindOneAndUpdate;
    Invoice.exists = originalMethods.invoiceExists;
    Order.exists = originalMethods.orderExists;
  }
});
