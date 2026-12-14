import React, { useMemo, useState } from 'react';
import { Printer, Save, Trash2 } from 'lucide-react';
import SearchableRecordSelect from './SearchableRecordSelect';
import { formatDealerCode } from '../../../shared/codes';
import { toBn, toBnDate } from '../../utils/bengali';
import CompanyLetterhead from './CompanyLetterhead';
import { getCompanyBranding } from '../../../shared/companyBranding';
import { useAgro } from '../../context/AgroContext';

const today = () => new Date().toISOString().slice(0, 10);
const socialOptions = ['প্রকৃত ব্যবসায়ী', 'ইউপি সদস্য', 'পৌর কাউন্সিলর', 'রাজনীতির সঙ্গে সংশ্লিষ্ট', 'অন্যান্য পেশা'];
const showroomOptions = ['খুচরা', 'পাইকারি', 'কাঁচা', 'আধাপাকা', 'পাকা', 'নিজস্ব', 'ভাড়া', 'সজ্জিত', 'অসজ্জিত'];
const transportOptions = ['সাইকেল', 'মোটর সাইকেল'];
const saleOptions = ['নগদ', 'বাকী'];
const checklistItems = [
  'পরিবেশক হিসেবে নিয়োগ প্রাপ্তির জন্য ও দাবীকৃত ক্রেডিট লিমিট উল্লেখ পূর্বক ছাপানো প্যাডে স্বহস্তে লিখিত একটি দরখাস্ত।',
  'ট্রেড লাইসেন্স এর ফটোকপি।',
  'কীটনাশক লাইসেন্স এর ফটোকপি।',
  'প্রথম শ্রেণীর গেজেটেড কর্মকর্তার কর্তৃক সত্যায়িত তিনকপি পাসপোর্ট সাইজের সদ্যতোলা রঙিন ছবি।',
  'সংশ্লিষ্ট কর্মকর্তার সহায়তায় পূরণকৃত এ্যাপ্রাইজাল ফরম।',
  'নাগরিক সনদপত্র।',
  'জাতীয় পরিচয় পত্রের ফটোকপি।'
];

const emptyAppraisal = () => ({
  id: '',
  documentType: 'appraisal',
  reference: `APP-${today().replace(/-/g, '')}`,
  date: today(),
  dealerId: '',
  establishment: '',
  proprietor: '',
  address: '',
  fatherName: '',
  permanentAddress: '',
  socialStatuses: [],
  pesticideLicenseNo: '',
  licenseIssueDate: '',
  licenseExpiryDate: '',
  showroomTypes: [],
  investmentCapital: '',
  salesmanCount: '',
  transportOptions: [],
  fertilizerAnnualSales: '',
  pesticideAnnualSales: '',
  distributorshipCompany: '',
  distributorshipAmount: '',
  distributorshipYears: '',
  distributorshipDue: '',
  fertilizerBusiness: '',
  retailerCount: '',
  businessAge: '',
  saleTypes: [],
  ownDue: '',
  bankAccountNumber: '',
  bankName: '',
  bankBranch: '',
  bankGuarantee: '',
  recommendation: '',
  logisticsChecklist: []
});

const emptyCheque = () => ({
  id: '',
  documentType: 'cheque',
  reference: `CHQ-${today().replace(/-/g, '')}`,
  date: today(),
  dealerId: '',
  farmName: '',
  proprietor: '',
  marketVillage: '',
  thana: '',
  district: '',
  dealerCode: '',
  phone: '',
  creditStartDate: '',
  chequeNumber: '',
  bankName: '',
  branch: '',
  chequeType: ''
});

function getAddressParts(address = '') {
  const parts = String(address)
    .split(/[,\u060c।]/)
    .map((part) => part.trim())
    .filter(Boolean);
  return {
    marketVillage: parts[0] || '',
    thana: parts[1] || '',
    district: parts.slice(2).join(', ')
  };
}

function Blank({ children }) {
  return children || '........................................';
}

function TickList({ values = [], options }) {
  const selectedOptions = options.filter((option) => values.includes(option));
  return (
    <span className="document-ticks">
      {selectedOptions.map((option) => (
        <span key={option} className="document-tick-item">
          <span className="document-checkbox">✓</span>{option}
        </span>
      ))}
      {!selectedOptions.length && <span>—</span>}
    </span>
  );
}

function CompanyHeader({ reference, date }) {
  return (
    <>
      <CompanyLetterhead className="agreement-header" />
      <div className="agreement-ref-row">
        <span><strong>রেফারেন্স:</strong> {toBn(reference) || '________________'}</span>
        <span><strong>তারিখ:</strong> {toBnDate(date) || '________________'}</span>
      </div>
    </>
  );
}

function CompanyFooter({ company }) {
  return (
    <footer className="corporate-document-footer">
      {company.address && <p>হেড অফিস: {company.address}।</p>}
      {(company.hotline || company.hotlineAddress) && (
        <p>
          {company.hotline && <>হটলাইন: {toBn(company.hotline)}</>}
          {company.hotline && company.hotlineAddress && ' • '}
          {company.hotlineAddress && <>ঠিকানা: {company.hotlineAddress}</>}।
        </p>
      )}
    </footer>
  );
}

function SignatureLine({ children }) {
  return <div className="corporate-signature"><span>{children}</span></div>;
}

function AppraisalDocument({ form, company }) {
  const companyNames = company.secondaryName
    ? `${company.name} ও ${company.secondaryName}`
    : company.name;
  const companyBusinessAddress = company.isDefaultCompany
    ? 'মাটিডালি, বগুড়া সদর, বগুড়া।'
    : company.address;
  const primaryCompanyName = company.secondaryName || company.name;
  return (
    <article className="corporate-document appraisal-document">
      <section className="corporate-page">
        <CompanyHeader reference={form.reference} date={form.date} />
        <h2 className="corporate-title">এ্যাপ্রাইজাল ফরম</h2>
        <div className="corporate-first-party">
          <strong>প্রথম পক্ষ (কোম্পানি): {companyNames}।</strong>
          {companyBusinessAddress && <p>{companyBusinessAddress}</p>}
        </div>
        <p>প্রতি,<br />{primaryCompanyName},<br />{company.address}</p>
        <p><strong>বিষয়: পরিবেশক নিয়োগের জন্য আবেদন।</strong></p>
        <p>জনাব, আসসালামু আলাইকুম ওয়া রাহমাতুল্লাহ।</p>
        <p className="document-justified">আবেদনকারী একজন সার ও কীটনাশক ব্যবসায়ী এবং {primaryCompanyName}-এর সঙ্গে ব্যবসা করতে আগ্রহী। তাঁর আবেদনের পরিপ্রেক্ষিতে প্রয়োজনীয় তথ্য সংগ্রহ করে মূল্যায়নের জন্য নিচে উপস্থাপন করা হলো।</p>
        <table className="corporate-table appraisal-table">
          <tbody>
            <tr><th>১. ব্যবসা প্রতিষ্ঠানের নাম</th><td><Blank>{form.establishment}</Blank></td></tr>
            <tr><th>২. স্বত্বাধিকারীর নাম</th><td><Blank>{form.proprietor}</Blank></td></tr>
            <tr><th>৩. ঠিকানা</th><td><Blank>{form.address}</Blank></td></tr>
            <tr><th>৪. পিতার নাম</th><td><Blank>{form.fatherName}</Blank></td></tr>
            <tr><th>৫. স্থায়ী ঠিকানা</th><td><Blank>{form.permanentAddress}</Blank></td></tr>
            <tr><th>৬. সামাজিক মর্যাদা</th><td><TickList values={form.socialStatuses} options={socialOptions} /></td></tr>
            <tr><th>৭. কীটনাশক লাইসেন্স</th><td>লাইসেন্স নং: <Blank>{form.pesticideLicenseNo}</Blank> • ইস্যু তাং: <Blank>{toBnDate(form.licenseIssueDate)}</Blank> • মেয়াদ: <Blank>{toBnDate(form.licenseExpiryDate)}</Blank></td></tr>
            <tr><th>৮. শো রুমের ধরন</th><td><TickList values={form.showroomTypes} options={showroomOptions} /></td></tr>
            <tr><th>৯. নিজস্ব বিনিয়োগযুক্ত পুঁজি</th><td>টাকা: <Blank>{form.investmentCapital && toBn(form.investmentCapital)}</Blank></td></tr>
            <tr><th>১০. জনবল / ট্রান্সপোর্ট</th><td>সেলস্ ম্যান: <Blank>{form.salesmanCount && toBn(form.salesmanCount)}</Blank> জন • <TickList values={form.transportOptions} options={transportOptions} /></td></tr>
            <tr><th>১১. বাৎসরিক ব্যবসা</th><td>সার: <Blank>{form.fertilizerAnnualSales && toBn(form.fertilizerAnnualSales)}</Blank> টাকা • কীটনাশক: <Blank>{form.pesticideAnnualSales && toBn(form.pesticideAnnualSales)}</Blank> টাকা</td></tr>
            <tr><th>১২. ডিস্ট্রিবিউটরশিপ</th><td>কোম্পানির নাম: <Blank>{form.distributorshipCompany}</Blank> • ব্যবসার পরিমাণ: <Blank>{form.distributorshipAmount && toBn(form.distributorshipAmount)}</Blank> টাকা • মেয়াদ: <Blank>{form.distributorshipYears && toBn(form.distributorshipYears)}</Blank> বছর • বকেয়া: <Blank>{form.distributorshipDue && toBn(form.distributorshipDue)}</Blank> টাকা</td></tr>
            <tr><th>১৩. সারের ব্যবসা আছে কিনা</th><td><TickList values={form.fertilizerBusiness ? [form.fertilizerBusiness] : []} options={['আছে', 'নাই']} /></td></tr>
            <tr><th>১৪. কত জন রিটেইলার আছে</th><td><Blank>{form.retailerCount && toBn(form.retailerCount)}</Blank> জন / নাই</td></tr>
            <tr><th>১৫. সার-কীটনাশক ব্যবসার বয়স</th><td><Blank>{form.businessAge && toBn(form.businessAge)}</Blank> বছর</td></tr>
            <tr><th>১৬. বিক্রয় ধরন</th><td><TickList values={form.saleTypes} options={saleOptions} /></td></tr>
            <tr><th>১৭. বাকী হয়ে থাকলে কত টাকা বাকী আছে</th><td>নিজস্ব বাকী: <Blank>{form.ownDue && toBn(form.ownDue)}</Blank> টাকা</td></tr>
            <tr><th>১৮. ব্যাংক একাউন্ট বিবরণ</th><td>হিসাব নং: <Blank>{form.bankAccountNumber}</Blank> • ব্যাংক: <Blank>{form.bankName}</Blank> • শাখা: <Blank>{form.bankBranch}</Blank></td></tr>
            <tr><th>১৯. ব্যাংক গ্যারান্টি দিতে সক্ষম কিনা</th><td><TickList values={form.bankGuarantee ? [form.bankGuarantee] : []} options={['সক্ষম', 'সক্ষম নয়']} /></td></tr>
          </tbody>
        </table>
        <div className="corporate-signature-row">
          <SignatureLine>কোম্পানির পক্ষে স্থানীয় প্রতিনিধি</SignatureLine>
          <SignatureLine>দ্বিতীয় পক্ষের স্বাক্ষর ও সিল</SignatureLine>
        </div>
      </section>

      <section className="corporate-page">
        <CompanyHeader reference={form.reference} date={form.date} />
        <h2 className="corporate-title">অফিসার ও আবেদনকারীর ঘোষণা</h2>
        <h3>অফিসারের সুপারিশঃ</h3>
        <p className="document-justified">আবেদনকারী একজন রাজনীতিমুক্ত ও প্রকৃত সার-কীটনাশক ব্যবসায়ী। আবেদনকারীর দেওয়া তথ্য যাচাই করে সঠিক বলে পেয়েছি। তিনি কোম্পানির সব নিয়মনীতি মেনে ব্যবসা করতে আগ্রহী। তাই তাঁকে পরিবেশক হিসেবে নিয়োগের সদয় অনুমতি প্রার্থনা করছি।</p>
        {form.recommendation && <p><strong>অতিরিক্ত মন্তব্য:</strong> {form.recommendation}</p>}
        <div className="corporate-signature-row single-signature"><SignatureLine>অফিসারের স্বাক্ষর ও সিল</SignatureLine></div>
        <h3 className="declaration-heading">আবেদনকারীর ঘোষণাঃ</h3>
        <p className="document-justified">আমি ঘোষণা করছি যে, উপরোক্ত তথ্যাবলি সম্পূর্ণ সত্য। কোনো তথ্য গোপন বা মিথ্যা তথ্য প্রদান করিনি। {primaryCompanyName}-এর সঙ্গে ব্যবসার ক্ষেত্রে কোম্পানির আরোপিত সব শর্ত ও নিয়মনীতি মেনে চলতে অঙ্গীকারবদ্ধ। কোম্পানির নিয়ম অনুযায়ী প্রতি বছরের ২৮ ডিসেম্বর ও ৩০ জুনের মধ্যে সমুদয় বকেয়া টাকা ডিমান্ড ড্রাফটের (ডিডি) মাধ্যমে পরিশোধ করব। অন্যথায়, জামানত হিসেবে জমা দেওয়া চেক নগদায়ন করে কোম্পানি পাওনা আদায় করতে পারবে এবং বার্ষিক বোনাস থেকে পাওনা কর্তন করতে পারবে। এ বিষয়ে আমার কোনো আপত্তি থাকবে না।</p>
        <div className="corporate-signature-row single-signature applicant-signature"><SignatureLine>আবেদনকারীর স্বাক্ষর ও সিল</SignatureLine></div>
        <div className="corporate-document-parties"><span>আবেদনকারী: {form.establishment || '________________'}</span><span>স্বত্বাধিকারী: {form.proprietor || '________________'}</span></div>
      </section>

      <section className="corporate-page">
        <CompanyHeader reference={form.reference} date={form.date} />
        <h2 className="corporate-title">লজিস্টিকস অফিসারের মতামত</h2>
        <p className="document-justified">আবেদনকারীর কাছ থেকে নিচে উল্লিখিত প্রয়োজনীয় কাগজপত্র সেলস অফিসারের মাধ্যমে বুঝে পেয়েছি:</p>
        <ol className="logistics-checklist">
          {checklistItems
            .filter((_, index) => form.logisticsChecklist.includes(String(index)))
            .map((item) => <li key={item}><span className="document-checkbox">✓</span>{item}</li>)}
          {!form.logisticsChecklist.length && <li>প্রাপ্ত কাগজপত্র নির্বাচন করা হয়নি।</li>}
        </ol>
        <div className="approval-statement">পরিবেশক হিসেবে নিয়োগের অনুমোদন দেওয়া হলো।</div>
        <div className="corporate-signature-row approval-signatures">
          <SignatureLine>লজিস্টিক অফিসারের স্বাক্ষর ও সিল</SignatureLine>
          <SignatureLine>হেড অব কোম্পানী</SignatureLine>
        </div>
      </section>
    </article>
  );
}

function ChequeDocument({ form, company }) {
  const companyNames = company.secondaryName
    ? `${company.name} ও ${company.secondaryName}`
    : company.name;
  const companyBusinessAddress = company.isDefaultCompany
    ? 'মাটিডালি, বগুড়া সদর, বগুড়া।'
    : company.address;
  return (
    <article className="corporate-document cheque-document">
      <section className="corporate-page">
        <CompanyHeader reference={form.reference} date={form.date} />
        <h2 className="corporate-title">চেক প্রদান ও গ্রহণ সম্পর্কিত বিবরণ</h2>
        <div className="corporate-first-party">
          <p><strong>প্রথম পক্ষ (কোম্পানি): {companyNames}।</strong></p>
          {companyBusinessAddress && <p>{companyBusinessAddress}</p>}
        </div>
        <div className="cheque-party">
          <p>প্রথম পক্ষের সঙ্গে দ্বিতীয় পক্ষের চেক প্রদান ও গ্রহণের বিবরণ:</p>
        </div>
        <div className="cheque-fields">
          <p>দ্বিতীয় পক্ষ, ফার্মের নাম: <Blank>{form.farmName}</Blank> প্রোপাইটার: <Blank>{form.proprietor}</Blank></p>
          <p>বাজার/গ্রাম: <Blank>{form.marketVillage}</Blank> উপজেলা: <Blank>{form.thana}</Blank></p>
          <p>জেলা: <Blank>{form.district}</Blank> টোটার আইডি নং: <Blank>{form.dealerCode}</Blank></p>
          <p>মোবাইল নং: <Blank>{form.phone}</Blank></p>
        </div>
        <p className="cheque-declaration">আমি, দ্বিতীয় পক্ষ, <Blank>{toBnDate(form.creditStartDate)}</Blank> তারিখ থেকে প্রথম পক্ষের সঙ্গে বাকিতে ব্যবসা পরিচালনা করে আসছি। বাকির বিপরীতে আমার কাছে পাওনা টাকা আদায়ের জন্য প্রথম পক্ষকে একটি চেক প্রদান করলাম।</p>
        <p>চেকের বিবরণ: চেক নম্বর: <Blank>{form.chequeNumber}</Blank> ব্যাংকের নাম: <Blank>{form.bankName}</Blank></p>
        <p>শাখা: <Blank>{form.branch}</Blank> ধরন: <Blank>{form.chequeType}</Blank></p>
        <p className="cheque-declaration">উপরের সব বিষয় জেনে ও বুঝে, স্বেচ্ছায় এবং সুস্থ মস্তিষ্কে নিচে স্বাক্ষর করলাম।</p>
        <div className="corporate-signature-row cheque-signatures">
          <SignatureLine>কোম্পানির পক্ষে স্থানীয় প্রতিনিধি</SignatureLine>
          <SignatureLine>দ্বিতীয় পক্ষের স্বাক্ষর ও সিল</SignatureLine>
        </div>
        <CompanyFooter company={company} />
      </section>
    </article>
  );
}

function InputField({ form, setForm, name, label, type = 'text', className = '' }) {
  return (
    <label className={`text-xs font-bold text-slate-700 ${className}`}>
      {label}
      <input
        type={type}
        value={form[name] || ''}
        onChange={(event) => setForm((previous) => ({ ...previous, [name]: event.target.value }))}
        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal"
      />
    </label>
  );
}

function CheckField({ form, setForm, name, label, options }) {
  const values = Array.isArray(form[name]) ? form[name] : [];
  return (
    <fieldset className="rounded-lg border border-slate-200 p-3">
      <legend className="px-1 text-xs font-bold text-slate-700">{label}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {options.map((option) => (
          <label key={option} className="flex items-center gap-1.5 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={values.includes(option)}
              onChange={() => setForm((previous) => ({
                ...previous,
                [name]: values.includes(option)
                  ? values.filter((value) => value !== option)
                  : [...values, option]
              }))}
            />
            {option}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function DistributorForms({
  type,
  dealers,
  getDealerSummary,
  documents,
  saveDocument,
  deleteDocument
}) {
  const { currentUser } = useAgro();
  const company = getCompanyBranding(currentUser);
  const isAppraisal = type === 'appraisal';
  const [form, setForm] = useState(() => isAppraisal ? emptyAppraisal() : emptyCheque());
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const currentDocuments = documents
    .filter((document) => document.documentType === type)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  const dealerItems = useMemo(() => dealers, [dealers]);
  const autoFillDealer = (dealerId) => {
    const dealer = dealers.find((entry) => entry.id === dealerId);
    if (!dealer) {
      setForm((previous) => ({ ...previous, dealerId }));
      return;
    }
    const address = getAddressParts(dealer.address);
    const dealerSummary = getDealerSummary(dealer.id);
    setForm((previous) => ({
      ...previous,
      dealerId,
      ...(isAppraisal ? {
        establishment: dealer.shopName || '',
        proprietor: dealer.proprietor || '',
        address: dealer.address || '',
        permanentAddress: dealer.address || '',
        ownDue: String(dealerSummary?.currentDue ?? dealer.openingDue ?? '')
      } : {
        farmName: dealer.shopName || '',
        proprietor: dealer.proprietor || '',
        marketVillage: address.marketVillage,
        thana: address.thana || dealer.zone || '',
        district: address.district,
        dealerCode: formatDealerCode(dealer.code || dealer.id),
        phone: dealer.phone || ''
      })
    }));
    setError('');
    setMessage('');
  };

  const reset = () => {
    setForm(isAppraisal ? emptyAppraisal() : emptyCheque());
    setError('');
    setMessage('');
  };

  const loadDocument = (document) => {
    setForm({
      ...(isAppraisal ? emptyAppraisal() : emptyCheque()),
      ...document
    });
    setError('');
    setMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSave = (event) => {
    event.preventDefault();
    if (!form.reference.trim() || !form.date || !form.dealerId) {
      setError('রেফারেন্স, তারিখ ও ডিলার নির্বাচন করুন।');
      return;
    }
    const document = saveDocument({
      ...form,
      documentType: type,
      dealerName: dealers.find((dealer) => dealer.id === form.dealerId)?.shopName || '',
      reference: form.reference.trim()
    });
    setForm(document);
    setMessage('ফরম সংরক্ষণ হয়েছে।');
    setError('');
  };

  const handleDelete = (document) => {
    if (!window.confirm(`${document.reference || document.establishment || document.farmName} ফরমটি মুছবেন?`)) return;
    deleteDocument(document.id);
    if (form.id === document.id) reset();
  };

  const report = isAppraisal
    ? <AppraisalDocument form={form} company={company} />
    : <ChequeDocument form={form} company={company} />;

  return (
    <div className="space-y-5">
      <header className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h1 className="text-xl font-black text-slate-900">{isAppraisal ? 'পরিবেশক এ্যাপ্রাইজাল ফরম' : 'চেক প্রদান ও গ্রহণ সম্পর্কিত বিবরণ'}</h1>
          <p className="text-sm text-slate-500">ডিলার নির্বাচন করলে বিদ্যমান পরিচিতি, বিক্রয় ও বকেয়ার তথ্য স্বয়ংক্রিয়ভাবে বসবে।</p>
        </div>
        <button type="button" onClick={reset} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700">নতুন ফরম</button>
      </header>

      {error && <p role="alert" className="no-print rounded-lg bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>}
      {message && <p role="status" className="no-print rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{message}</p>}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(320px,0.8fr)_minmax(0,1.2fr)]">
        <form onSubmit={handleSave} className="no-print space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-black text-slate-900">{form.id ? 'ফরম সম্পাদনা' : 'ফরমের তথ্য'}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <InputField form={form} setForm={setForm} name="reference" label="রেফারেন্স (Ref) *" />
            <InputField form={form} setForm={setForm} name="date" label="তারিখ *" type="date" />
            <div className="sm:col-span-2">
              <SearchableRecordSelect
                label="ডিলার নির্বাচন করে স্বয়ংক্রিয় তথ্য পূরণ করুন *"
                items={dealerItems}
                value={form.dealerId}
                onChange={autoFillDealer}
                placeholder="ডিলার নির্বাচন করুন"
                searchPlaceholder="কোড বা নাম দিয়ে খুঁজুন"
                optionLabel={(dealer) => `${formatDealerCode(dealer.code)} • ${dealer.shopName}`}
                searchText={(dealer) => `${formatDealerCode(dealer.code)} ${dealer.shopName || ''} ${dealer.proprietor || ''}`}
              />
            </div>
            {isAppraisal ? (
              <>
                <InputField form={form} setForm={setForm} name="establishment" label="ব্যবসা প্রতিষ্ঠানের নাম" />
                <InputField form={form} setForm={setForm} name="proprietor" label="স্বত্বাধিকারীর নাম" />
                <InputField form={form} setForm={setForm} name="address" label="ঠিকানা" className="sm:col-span-2" />
                <InputField form={form} setForm={setForm} name="fatherName" label="পিতার নাম" />
                <InputField form={form} setForm={setForm} name="permanentAddress" label="স্থায়ী ঠিকানা" />
                <CheckField form={form} setForm={setForm} name="socialStatuses" label="সামাজিক মর্যাদা" options={socialOptions} />
                <InputField form={form} setForm={setForm} name="pesticideLicenseNo" label="কীটনাশক লাইসেন্স নং" />
                <InputField form={form} setForm={setForm} name="licenseIssueDate" label="লাইসেন্স ইস্যু তারিখ" type="date" />
                <InputField form={form} setForm={setForm} name="licenseExpiryDate" label="লাইসেন্স মেয়াদ" type="date" />
                <CheckField form={form} setForm={setForm} name="showroomTypes" label="শো রুমের ধরন" options={showroomOptions} />
                <InputField form={form} setForm={setForm} name="investmentCapital" label="নিজস্ব বিনিয়োগযুক্ত পুঁজি (৳)" type="number" />
                <InputField form={form} setForm={setForm} name="salesmanCount" label="সেলস্ ম্যান (জন)" type="number" />
                <CheckField form={form} setForm={setForm} name="transportOptions" label="ট্রান্সপোর্ট" options={transportOptions} />
                <InputField form={form} setForm={setForm} name="fertilizerAnnualSales" label="বাৎসরিক সার ব্যবসা (৳)" type="number" />
                <InputField form={form} setForm={setForm} name="pesticideAnnualSales" label="বাৎসরিক কীটনাশক ব্যবসা (৳)" type="number" />
                <InputField form={form} setForm={setForm} name="distributorshipCompany" label="ডিস্ট্রিবিউটরশীপ কোম্পানি" />
                <InputField form={form} setForm={setForm} name="distributorshipAmount" label="কত টাকার ব্যবসা (৳)" type="number" />
                <InputField form={form} setForm={setForm} name="distributorshipYears" label="কত বছর যাবৎ" type="number" />
                <InputField form={form} setForm={setForm} name="distributorshipDue" label="বাকী কত টাকা (৳)" type="number" />
                <label className="text-xs font-bold text-slate-700">সারের ব্যবসা আছে কিনা<select value={form.fertilizerBusiness} onChange={(event) => setForm((previous) => ({ ...previous, fertilizerBusiness: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"><option value="">নির্বাচন করুন</option><option>আছে</option><option>নাই</option></select></label>
                <InputField form={form} setForm={setForm} name="retailerCount" label="রিটেইলার সংখ্যা" type="number" />
                <InputField form={form} setForm={setForm} name="businessAge" label="ব্যবসার বয়স (বছর)" type="number" />
                <CheckField form={form} setForm={setForm} name="saleTypes" label="বিক্রয় ধরন" options={saleOptions} />
                <InputField form={form} setForm={setForm} name="ownDue" label="নিজস্ব বাকী (৳)" type="number" />
                <InputField form={form} setForm={setForm} name="bankAccountNumber" label="ব্যাংক হিসাব নং" />
                <InputField form={form} setForm={setForm} name="bankName" label="ব্যাংকের নাম" />
                <InputField form={form} setForm={setForm} name="bankBranch" label="ব্যাংক শাখা" />
                <label className="text-xs font-bold text-slate-700">ব্যাংক গ্যারান্টি দিতে সক্ষম কিনা<select value={form.bankGuarantee} onChange={(event) => setForm((previous) => ({ ...previous, bankGuarantee: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"><option value="">নির্বাচন করুন</option><option>সক্ষম</option><option>সক্ষম নয়</option></select></label>
                <label className="text-xs font-bold text-slate-700 sm:col-span-2">অফিসারের অতিরিক্ত সুপারিশ<textarea rows={2} value={form.recommendation} onChange={(event) => setForm((previous) => ({ ...previous, recommendation: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
                <fieldset className="rounded-lg border border-slate-200 p-3 sm:col-span-2">
                  <legend className="px-1 text-xs font-bold text-slate-700">লজিস্টিক কাগজপত্র গ্রহণ</legend>
                  <div className="grid gap-2 sm:grid-cols-2">{checklistItems.map((item, index) => <label key={item} className="flex items-start gap-2 text-xs font-normal text-slate-700"><input type="checkbox" checked={form.logisticsChecklist.includes(String(index))} onChange={() => setForm((previous) => ({ ...previous, logisticsChecklist: previous.logisticsChecklist.includes(String(index)) ? previous.logisticsChecklist.filter((value) => value !== String(index)) : [...previous.logisticsChecklist, String(index)] }))} />{item}</label>)}</div>
                </fieldset>
              </>
            ) : (
              <>
                <InputField form={form} setForm={setForm} name="farmName" label="দ্বিতীয় পক্ষ, ফার্মের নাম" />
                <InputField form={form} setForm={setForm} name="proprietor" label="প্রোপাইটার" />
                <InputField form={form} setForm={setForm} name="marketVillage" label="বাজার / গ্রাম" />
                <InputField form={form} setForm={setForm} name="thana" label="উপজেলা" />
                <InputField form={form} setForm={setForm} name="district" label="জেলা" />
                <InputField form={form} setForm={setForm} name="dealerCode" label="ডিলার আইডি নং" />
                <InputField form={form} setForm={setForm} name="phone" label="মোবাইল নং" />
                <InputField form={form} setForm={setForm} name="creditStartDate" label="বাকী ব্যবসা শুরুর তারিখ" type="date" />
                <InputField form={form} setForm={setForm} name="chequeNumber" label="চেক নং" />
                <InputField form={form} setForm={setForm} name="bankName" label="ব্যাংকের নাম" />
                <InputField form={form} setForm={setForm} name="branch" label="শাখা" />
                <InputField form={form} setForm={setForm} name="chequeType" label="চেকের ধরন" />
              </>
            )}
          </div>
          <button type="submit" className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-3 font-black text-white hover:bg-emerald-800"><Save className="h-4 w-4" /> {form.id ? 'ফরম আপডেট করুন' : 'ফরম সংরক্ষণ করুন'}</button>
        </form>

        <section className="space-y-3">
          <div className="no-print flex justify-end">
            <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 font-bold text-white"><Printer className="h-4 w-4" /> {isAppraisal ? '৩ পৃষ্ঠার এ্যাপ্রাইজাল প্রিন্ট' : 'চেক ফরম প্রিন্ট'}</button>
          </div>
          {report}
        </section>
      </div>

      <section className="no-print overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <h2 className="border-b border-slate-100 px-5 py-4 font-black text-slate-900">সংরক্ষিত {isAppraisal ? 'এ্যাপ্রাইজাল' : 'চেক প্রদান' } ফরম</h2>
        <div className="divide-y divide-slate-100">
          {currentDocuments.map((document) => (
            <div key={document.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div><p className="font-bold text-slate-800">{document.establishment || document.farmName || document.dealerName || 'ডিলার'} • {document.proprietor || 'স্বত্বাধিকারী'}</p><p className="text-xs text-slate-500">{document.reference} • {toBnDate(document.date)}</p></div>
              <div className="flex gap-2">
                <button type="button" onClick={() => loadDocument(document)} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">খুলুন / প্রিন্ট</button>
                <button type="button" onClick={() => handleDelete(document)} aria-label="ফরম মুছুন" className="rounded-lg p-1.5 text-rose-700 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          ))}
          {!currentDocuments.length && <p className="p-6 text-center text-sm text-slate-500">এখনও কোনো ফরম সংরক্ষণ করা হয়নি।</p>}
        </div>
      </section>
    </div>
  );
}
