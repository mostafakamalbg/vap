import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Save, Trash2 } from 'lucide-react';
import { useAgro } from '../../context/AgroContext';
import { isAdminRole, LOGISTIC_OFFICER_ROLE } from '../../../shared/roles';
import {
  getInvoiceSessionForDate,
  getSessionCode,
  getSessionCodeForLabel,
  getSessionLabelForCode,
  getSessionOrder,
  mergeSessionOptions,
  getBangladeshBusinessDate,
} from '../../../shared/sessions';
import { useSessionCatalog } from '../../context/SessionCatalogContext';
import { normalizeOfficerCode } from '../../../shared/codes';
import {
  buildMonthlySalesReports,
  roundAmount
} from '../../../shared/salesReports';
import { readJsonResponse } from '../../utils/api';
import { mergeOfficerRecords } from '../../../shared/officerIdentity';
import { formatBDNumber } from '../../utils/bengali';
import { DEFAULT_DEPOT_ID } from '../../../shared/depots';
import { clearMatchingMonthlyReportDue } from '../../../shared/staleDealerDues';

const amount = (value) => formatBDNumber(value);
const normalizeStoredReport = (report) => {
  const result = clearMatchingMonthlyReportDue(
    report,
    'মেসার্স লিয়ন ট্রেডার্স',
    215322
  );
  return result.updatedPartyCount ? { ...report, parties: result.parties } : report;
};
const emptyParty = () => ({
  slNo: 1,
  nameOfTheParty: '',
  lastMonthDues: 0,
  presentMonth: { sales: 0, return: 0, netSales: 0 },
  lastAndPresent: { netSales: 0, salary: 0, collection: 0, fare: 0, l_c: 0 },
  presentMonthTotalCollection: 0,
  presentMonthNetDues: 0
});

function createReportDraft(depotId = DEFAULT_DEPOT_ID) {
  const date = getBangladeshBusinessDate();
  const now = new Date(`${date}T00:00:00`);
  return {
    personName: '',
    designation: '',
    areaName: '',
    mobileNo: '',
    monthOfReport: `${new Intl.DateTimeFormat('en', { month: 'long' }).format(now)}/${String(now.getFullYear()).slice(-2)}`,
    session: getInvoiceSessionForDate(now.toISOString().slice(0, 10)),
    sessionCode: getSessionCode(getInvoiceSessionForDate(now.toISOString().slice(0, 10))),
    reportingDate: date,
    depotId,
    officerId: '',
    officerCode: '',
    parties: [emptyParty()]
  };
}

async function requestJson(url, options) {
  return readJsonResponse(await fetch(url, options));
}

function partyTotals(party) {
  const sales = roundAmount(party.presentMonth?.sales);
  const returned = roundAmount(party.presentMonth?.return);
  const netSales = sales - returned;
  const balance = roundAmount(party.lastMonthDues) + netSales;
  const totalPaymentAndExpenses = ['salary', 'collection', 'fare', 'l_c'].reduce(
    (sum, field) => sum + roundAmount(party.lastAndPresent?.[field]),
    0
  );
  const officePayment = roundAmount(party.lastAndPresent?.collection)
    + roundAmount(party.lastAndPresent?.fare);
  return { netSales, balance, officePayment, dues: balance - totalPaymentAndExpenses };
}

function ReportField({ label, value, onChange, type = 'text', required = false, ...props }) {
  return (
    <label className="block text-xs font-semibold text-slate-600">
      {label}
      <input
        type={type}
        value={value ?? ''}
        onChange={onChange}
        required={required}
        {...props}
        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
      />
    </label>
  );
}

export default function MonthlySalesReports({ selectedAsm = '', hierarchyOfficers = [] }) {
  const {
    currentUser,
    officers,
    depotInvoices: invoices = [],
    depotPayments: payments = [],
    dealers = [],
    selectedDepotId
  } = useAgro();
  const { sessions: catalogSessions } = useSessionCatalog();
  const canEditReports = isAdminRole(currentUser?.role)
    || currentUser?.role === LOGISTIC_OFFICER_ROLE;
  const [reports, setReports] = useState([]);
  const [allReports, setAllReports] = useState([]);
  const [reportDraft, setReportDraft] = useState(() => createReportDraft(selectedDepotId));
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [sessionFilter, setSessionFilter] = useState('ALL');
  const [selectedReportId, setSelectedReportId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const manuallyCreatingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    requestJson(`/api/reports?depotId=${encodeURIComponent(selectedDepotId)}`)
      .then((records) => {
        if (!cancelled) setAllReports(records.map(normalizeStoredReport));
      })
      .catch((requestError) => { if (!cancelled) setError(requestError.message); });
    return () => { cancelled = true; };
  }, [selectedDepotId]);

  useEffect(() => {
    let cancelled = false;
    const query = new URLSearchParams();
    query.set('depotId', selectedDepotId);
    if (monthFilter !== 'ALL') query.set('month', monthFilter);
    if (sessionFilter !== 'ALL') query.set('sessionCode', sessionFilter);
    requestJson(`/api/reports?${query}`)
      .then((records) => {
        if (cancelled) return;
        setReports(records.map(normalizeStoredReport));
      })
      .catch((requestError) => { if (!cancelled) setError(requestError.message); });
    return () => { cancelled = true; };
  }, [monthFilter, selectedDepotId, sessionFilter]);

  const reportOfficers = useMemo(
    () => mergeOfficerRecords([...officers, ...hierarchyOfficers]),
    [hierarchyOfficers, officers]
  );
  const generatedReports = useMemo(() => buildMonthlySalesReports({
    invoices,
    payments,
    dealers,
    officers: reportOfficers,
    monthFilter,
    sessionFilter
  }), [dealers, invoices, monthFilter, payments, reportOfficers, sessionFilter]);
  const reportEntries = useMemo(() => {
    return [...generatedReports, ...reports];
  }, [generatedReports, reports]);
  const availableMonths = useMemo(() => [...new Set([
    ...allReports.map((report) => report.monthOfReport),
    ...generatedReports.map((report) => report.monthOfReport)
  ].filter(Boolean))], [allReports, generatedReports]);
  const availableSessions = useMemo(() => mergeSessionOptions(
    catalogSessions,
    allReports.map((report) => ({ label: report.session, sessionCode: report.sessionCode || getSessionCode(report.session) })),
    generatedReports.map((report) => ({ label: report.session, sessionCode: report.sessionCode || getSessionCode(report.session) }))
  ).sort((left, right) => getSessionOrder(right.sessionCode) - getSessionOrder(left.sessionCode)),
  [allReports, catalogSessions, generatedReports]);
  const visibleReports = useMemo(() => {
    if (!selectedAsm) return reportEntries;
    const asmOfficers = hierarchyOfficers.filter((officer) => (
      String(officer.hierarchyUserId || officer.id || '') === selectedAsm
      || String(officer.asmId || '') === selectedAsm
    ));
    const ids = new Set(asmOfficers.map((officer) => (
      String(officer.id || officer.officerId || '')
    )).filter(Boolean));
    const codes = new Set(asmOfficers.map((officer) => (
      normalizeOfficerCode(officer.code, officer.designation)
    )).filter(Boolean));
    const names = new Set(asmOfficers.map((officer) => String(officer.name || '')).filter(Boolean));
    return reportEntries.filter((report) => (
      ids.has(String(report.officerId || ''))
      || codes.has(normalizeOfficerCode(report.officerCode))
      || (!report.officerId && !report.officerCode && names.has(String(report.personName || '')))
    ));
  }, [hierarchyOfficers, reportEntries, selectedAsm]);
  const selectedReport = visibleReports.find((report) => (
    (report._id || report.autoKey) === selectedReportId
  ));
  const selectedReportTotals = useMemo(() => (
    (selectedReport?.parties || []).reduce((totals, party) => {
      const values = partyTotals(party);
      return {
        sales: totals.sales + roundAmount(party.presentMonth?.sales),
        returns: totals.returns + roundAmount(party.presentMonth?.return),
        netSales: totals.netSales + values.netSales,
        dues: totals.dues + values.dues
      };
    }, { sales: 0, returns: 0, netSales: 0, dues: 0 })
  ), [selectedReport]);

  useEffect(() => {
    if (!selectedReportId || visibleReports.some((report) => (
      (report._id || report.autoKey) === selectedReportId
    ))) return;
    setSelectedReportId('');
    setReportDraft((current) => (
      current._id === selectedReportId ? createReportDraft(selectedDepotId) : current
    ));
  }, [selectedDepotId, selectedReportId, visibleReports]);

  useEffect(() => {
    if (selectedReportId || manuallyCreatingRef.current || !visibleReports.length) return;
    const report = visibleReports[0];
    setReportDraft(structuredClone(report));
    setSelectedReportId(report._id || report.autoKey);
  }, [selectedReportId, visibleReports]);

  const updateParty = (index, path, value) => {
    setReportDraft((current) => ({
      ...current,
      parties: current.parties.map((party, rowIndex) => {
        if (rowIndex !== index) return party;
        const next = structuredClone(party);
        const keys = path.split('.');
        let target = next;
        keys.slice(0, -1).forEach((key) => { target = target[key]; });
        target[keys[keys.length - 1]] = value;
        return next;
      })
    }));
  };

  const updateReportHeader = (field, value) => {
    setReportDraft((current) => ({ ...current, [field]: value }));
  };

  useEffect(() => {
    const monthPrefix = String(reportDraft.reportingDate || '').slice(0, 7);
    const officerCode = normalizeOfficerCode(reportDraft.officerCode);
    if (!monthPrefix || (!reportDraft.officerId && !officerCode)) return;
    const generated = buildMonthlySalesReports({
      invoices,
      payments,
      dealers,
      officers: reportOfficers,
      monthFilter: monthPrefix,
      sessionFilter: reportDraft.session
    }).find((report) => (
      (reportDraft.officerId && report.officerId === reportDraft.officerId)
      || (officerCode && normalizeOfficerCode(report.officerCode) === officerCode)
      || (!reportDraft.officerId && !officerCode && report.personName === reportDraft.personName)
    ));
    setReportDraft((current) => ({
      ...current,
      parties: generated?.parties
        || (current._id ? current.parties : [emptyParty()])
    }));
  }, [
    dealers,
    invoices,
    payments,
    reportDraft.officerId,
    reportDraft.officerCode,
    reportDraft.personName,
    reportDraft.reportingDate,
    reportDraft.session,
    reportOfficers
  ]);

  const saveReport = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const editingId = reportDraft._id;
      const saved = await requestJson('/api/reports', {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...reportDraft,
          depotId: editingId ? reportDraft.depotId : selectedDepotId
        })
      });
      const normalizedSaved = normalizeStoredReport(saved);
      setAllReports((current) => [
        normalizedSaved,
        ...current.filter((report) => report._id !== normalizedSaved._id)
      ]);
      setReports((current) => [
        normalizedSaved,
        ...current.filter((report) => report._id !== normalizedSaved._id)
      ]);
      setSelectedReportId(normalizedSaved._id);
      setReportDraft({ ...normalizedSaved });
      setMessage('মাসিক বিক্রয় রিপোর্ট সংরক্ষণ হয়েছে।');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const loadReport = (report) => {
    manuallyCreatingRef.current = false;
    setReportDraft(structuredClone(report));
    setSelectedReportId(report._id || report.autoKey);
    setError('');
    setMessage('');
  };

  const deleteReport = async () => {
    if (!selectedReport?._id || !window.confirm('এই মাসিক রিপোর্টটি মুছে ফেলবেন?')) return;
    setBusy(true);
    setError('');
    try {
      await requestJson(`/api/reports?id=${encodeURIComponent(selectedReportId)}`, { method: 'DELETE' });
      setReports((current) => current.filter((report) => report._id !== selectedReportId));
      setAllReports((current) => current.filter((report) => report._id !== selectedReportId));
      setSelectedReportId('');
      setReportDraft(createReportDraft(selectedDepotId));
      setMessage('রিপোর্ট মুছে ফেলা হয়েছে।');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">

      {error && <p role="alert" className="no-print rounded-lg bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>}
      {message && <p role="status" className="no-print rounded-lg bg-blue-50 p-3 text-sm font-semibold text-blue-800">{message}</p>}

      <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="no-print flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-black text-slate-900">মাসিক রিপোর্ট</h2>
            <p className="text-xs text-slate-500">মাস/তারিখ প্রাথমিক ফিল্টার; সেশন রেকর্ডের স্বতন্ত্র তথ্য হিসেবে থাকে।</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="text-xs font-semibold text-slate-600">মাস
              <select value={monthFilter} onChange={(event) => {
                manuallyCreatingRef.current = false;
                setSelectedReportId('');
                setMonthFilter(event.target.value);
              }} className="ml-2 rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="ALL">সকল মাস</option>
                {availableMonths.map((month) => <option key={month} value={month}>{month}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">সেশন
              <select value={sessionFilter === 'ALL' ? 'ALL' : getSessionCodeForLabel(sessionFilter, availableSessions) || sessionFilter} onChange={(event) => {
                manuallyCreatingRef.current = false;
                setSelectedReportId('');
                setSessionFilter(event.target.value);
              }} className="ml-2 rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="ALL">সকল সেশন</option>
                {availableSessions.map((option) => <option key={option.sessionCode} value={option.sessionCode}>{option.label}</option>)}
              </select>
            </label>
            {canEditReports && <button type="button" onClick={() => { manuallyCreatingRef.current = true; setReportDraft(createReportDraft(selectedDepotId)); setSelectedReportId(''); setError(''); setMessage(''); }} className="rounded-lg border border-blue-700 px-3 py-2 text-xs font-bold text-blue-800">নতুন রিপোর্ট</button>}
          </div>
        </div>

        <label className="no-print block max-w-xl text-xs font-semibold text-slate-600">রিপোর্ট নির্বাচন
          <select value={selectedReportId} onChange={(event) => {
            const report = visibleReports.find((item) => (
              (item._id || item.autoKey) === event.target.value
            ));
            if (report) loadReport(report);
            else {
              manuallyCreatingRef.current = true;
              setSelectedReportId('');
              setReportDraft(createReportDraft(selectedDepotId));
            }
          }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
            <option value="">নতুন রিপোর্ট তৈরি করুন</option>
            {visibleReports.map((report) => <option key={report._id || report.autoKey} value={report._id || report.autoKey}>{report.personName} • {report.monthOfReport} • {report.session}{report.autoKey ? ' • অটো' : ''}</option>)}
          </select>
        </label>

        {canEditReports ? <form onSubmit={saveReport} className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs font-semibold text-slate-600">অফিসার
              <select value={reportDraft.officerId || ''} onChange={(event) => {
                const officer = officers.find((item) => item.id === event.target.value);
                setReportDraft((current) => ({
                  ...current,
                  officerId: officer?.id || '',
                  officerCode: normalizeOfficerCode(officer?.code, officer?.designation) || '',
                  personName: officer?.name || current.personName,
                  designation: officer?.designation || current.designation,
                  areaName: officer?.territory || current.areaName,
                  mobileNo: officer?.phone || current.mobileNo
                }));
              }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="">অফিসার নির্বাচন করুন</option>
                {officers.map((officer) => <option key={officer.id} value={officer.id}>{officer.name} • {normalizeOfficerCode(officer.code, officer.designation)}</option>)}
              </select>
            </label>
            <ReportField label="অফিসারের নাম *" value={reportDraft.personName} required onChange={(event) => updateReportHeader('personName', event.target.value)} />
            <ReportField label="পদবি" value={reportDraft.designation} onChange={(event) => updateReportHeader('designation', event.target.value)} />
            <ReportField label="এলাকা" value={reportDraft.areaName} onChange={(event) => updateReportHeader('areaName', event.target.value)} />
            <ReportField label="মোবাইল" value={reportDraft.mobileNo} onChange={(event) => updateReportHeader('mobileNo', event.target.value)} />
            <ReportField label="রিপোর্টের মাস *" value={reportDraft.monthOfReport} required onChange={(event) => updateReportHeader('monthOfReport', event.target.value)} placeholder="October/26" />
            <label className="block text-xs font-semibold text-slate-600">সেশন *
              <select required value={reportDraft.sessionCode || getSessionCodeForLabel(reportDraft.session, availableSessions)} onChange={(event) => {
                const sessionCode = event.target.value;
                updateReportHeader('session', getSessionLabelForCode(sessionCode, availableSessions));
                updateReportHeader('sessionCode', sessionCode);
              }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                {availableSessions.map((option) => <option key={option.sessionCode} value={option.sessionCode}>{option.label}</option>)}
              </select>
            </label>
            <ReportField label="রিপোর্টিং তারিখ *" type="date" value={reportDraft.reportingDate} required onChange={(event) => updateReportHeader('reportingDate', event.target.value)} />
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[1740px] text-xs">
              <thead className="bg-slate-50 text-slate-600"><tr>
                {['ক্রম', 'পার্টির নাম', 'গত মাসের বকেয়া', 'বিক্রয়', 'রিটার্ন', 'নিট বিক্রয়', 'বকেয়াসহ নিট বিক্রয়', 'বেতন', 'কালেকশন', 'ভাড়া', 'L.C', 'মোট অফিস পেমেন্ট', 'নিট বকেয়া', ''].map((column, index) => <th key={`${column}-${index}`} className="px-2 py-3 text-right first:text-center">{column}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {reportDraft.parties.map((party, index) => {
                  const totals = partyTotals(party);
                  return (
                    <tr key={index}>
                      <td className="px-2 py-2 text-center">{index + 1}</td>
                      <td className="px-2 py-2"><input required value={party.nameOfTheParty} onChange={(event) => updateParty(index, 'nameOfTheParty', event.target.value)} className="w-48 rounded border border-slate-300 px-2 py-1.5" placeholder="M/s Nowsad traders" /></td>
                        <td className="px-2 py-2"><input type="number" step="1" value={party.lastMonthDues} onChange={(event) => updateParty(index, 'lastMonthDues', event.target.value)} onBlur={(event) => updateParty(index, 'lastMonthDues', String(roundAmount(event.target.value)))} className="w-28 rounded border border-slate-300 px-2 py-1.5 text-right" /></td>
                        <td className="px-2 py-2"><input type="number" step="1" value={party.presentMonth.sales} onChange={(event) => updateParty(index, 'presentMonth.sales', event.target.value)} onBlur={(event) => updateParty(index, 'presentMonth.sales', String(roundAmount(event.target.value)))} className="w-28 rounded border border-slate-300 px-2 py-1.5 text-right" /></td>
                        <td className="px-2 py-2"><input type="number" step="1" value={party.presentMonth.return} onChange={(event) => updateParty(index, 'presentMonth.return', event.target.value)} onBlur={(event) => updateParty(index, 'presentMonth.return', String(roundAmount(event.target.value)))} className="w-28 rounded border border-slate-300 px-2 py-1.5 text-right" /></td>
                      <td className="px-2 py-2 text-right font-bold text-blue-800">{amount(totals.netSales)}</td>
                      <td className="px-2 py-2 text-right">{amount(totals.balance)}</td>
                      {['salary', 'collection', 'fare', 'l_c'].map((field) => <td key={field} className="px-2 py-2"><input type="number" step="1" value={party.lastAndPresent[field]} onChange={(event) => updateParty(index, `lastAndPresent.${field}`, event.target.value)} onBlur={(event) => updateParty(index, `lastAndPresent.${field}`, String(roundAmount(event.target.value)))} className="w-24 rounded border border-slate-300 px-2 py-1.5 text-right" /></td>)}
                      <td className="px-2 py-2 text-right">{amount(totals.officePayment)}</td>
                      <td className="px-2 py-2 text-right font-bold">{amount(totals.dues)}</td>
                      <td className="px-2 py-2"><button type="button" aria-label="সারি মুছুন" onClick={() => setReportDraft((current) => ({ ...current, parties: current.parties.filter((_, rowIndex) => rowIndex !== index) }))} className="rounded p-1 text-rose-700 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="no-print flex flex-wrap justify-between gap-3">
            <button type="button" onClick={() => setReportDraft((current) => ({ ...current, parties: [...current.parties, { ...emptyParty(), slNo: current.parties.length + 1 }] }))} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700">+ পার্টি যোগ করুন</button>
            <div className="flex gap-2">
              {reportDraft._id && selectedReport?._id && <button type="button" disabled={busy} onClick={deleteReport} className="rounded-lg border border-rose-300 px-4 py-2 text-sm font-bold text-rose-700 disabled:opacity-50">রিপোর্ট মুছুন</button>}
              <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-bold text-white disabled:opacity-50"><Save className="h-4 w-4" />{busy ? 'সংরক্ষণ হচ্ছে…' : 'রিপোর্ট সংরক্ষণ'}</button>
            </div>
          </div>
        </form> : selectedReport ? (
          <div className="overflow-x-auto border-t border-slate-100 pt-4">
            <h3 className="mb-2 font-bold text-slate-800">{selectedReport.personName} • {selectedReport.monthOfReport} • {selectedReport.reportingDate} • {selectedReport.session}</h3>
            <table className="w-full min-w-[700px] text-xs">
              <thead className="bg-slate-50"><tr>
                {['পার্টি', 'বিক্রয়', 'রিটার্ন', 'নিট বিক্রয়', 'বকেয়া'].map((column) => <th key={column} className="px-3 py-2 text-right">{column}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {(Array.isArray(selectedReport.parties) ? selectedReport.parties : []).map((party, index) => {
                  const totals = partyTotals(party);
                  return <tr key={`${party.nameOfTheParty}-${index}`}>
                    <td className="px-3 py-2">{party.nameOfTheParty || '—'}</td>
                    <td className="px-3 py-2 text-right">{amount(party.presentMonth?.sales)}</td>
                    <td className="px-3 py-2 text-right">{amount(party.presentMonth?.return)}</td>
                    <td className="px-3 py-2 text-right">{amount(totals.netSales)}</td>
                    <td className="px-3 py-2 text-right">{amount(totals.dues)}</td>
                  </tr>;
                })}
                <tr className="bg-blue-50 font-black">
                  <td className="px-3 py-2">মোট</td>
                  <td className="px-3 py-2 text-right">{amount(selectedReportTotals.sales)}</td>
                  <td className="px-3 py-2 text-right">{amount(selectedReportTotals.returns)}</td>
                  <td className="px-3 py-2 text-right">{amount(selectedReportTotals.netSales)}</td>
                  <td className="px-3 py-2 text-right">{amount(selectedReportTotals.dues)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : <p className="border-t border-slate-100 pt-4 text-sm text-slate-500">রিপোর্ট দেখতে একটি সংরক্ষিত রিপোর্ট নির্বাচন করুন।</p>}

        {selectedReport && (
          <div className="border-t border-slate-100 pt-4">
            <h3 className="mb-2 font-bold text-slate-800">{selectedReport.personName} • {selectedReport.monthOfReport} • {selectedReport.reportingDate}</h3>
            <p className="mb-3 text-xs text-slate-500">{selectedReport.designation} • {selectedReport.areaName} • {selectedReport.mobileNo} • {selectedReport.session}</p>
          </div>
        )}
      </section>
    </div>
  );
}
