export const DEVELOPER_INFO = {
  bn: {
    name: "মোঃ মোস্তফা কামাল",
    phone: "01731281536, 01867912167",
    address: "সিএ-01 মেইন রোড, উপশহর, বগুড়া সদর, বগুড়া",
  },
  en: {
    name: "Md. Mostafa Kamal",
    phone: "01731281536, 01867912167",
    address: "CA-01 Main Road, Uposhohor, Bogura Sadar, Bogura",
  },
};

export const SITE_NAV_LABELS = {
  bn: {
    home: "হোম",
    solutions: "সমাধান",
    demoPricing: "ডেমো ও প্যাকেজ",
    about: "ডেভেলপার",
    contact: "যোগাযোগ",
  },
  en: {
    home: "Home",
    solutions: "Solutions",
    demoPricing: "Demo & Pricing",
    about: "About / Developer",
    contact: "Contact",
  },
};

export const MAIN_CATEGORIES = [
  { id: "accounting-finance", order: 1, titleBn: "হিসাবরক্ষণ ও আর্থিক ব্যবস্থাপনা", titleEn: "Accounting, Finance & Administration", descBn: "দৈনিক লেনদেন, ক্যাশবুক, ব্যাংক, লেজার, লাভ-ক্ষতি, ব্যালেন্স শিট ও নির্ভুল আর্থিক রিপোর্টিং।", descEn: "Daily journals, cashbook, bank, ledger, P&L, balance sheet, and financial reports.", demoLabel: "Journal, Ledger & Financial Reports" },
  { id: "healthcare-diagnostic", order: 2, titleBn: "স্বাস্থ্যসেবা, ক্লিনিক ও ডায়াগনস্টিক", titleEn: "Healthcare, Clinic & Diagnostic", descBn: "হাসপাতাল, ক্লিনিক, ডায়াগনস্টিক সেন্টার ও ডেন্টাল সেবার রোগী, টেস্ট ও বিলিং ব্যবস্থাপনা।", descEn: "Patient records, appointments, diagnostic tests, doctors, and billing for care centers.", demoLabel: "Patient, Test & Billing Workflow" },
  { id: "pharmacy-food-hospitality", order: 3, titleBn: "ফার্মেসি, ফুড ও হসপিটালিটি", titleEn: "Pharmacy, Food & Hospitality", descBn: "ফার্মেসি, রেস্টুরেন্ট-ক্যাফে ও ফুড ব্যবসার ব্যাচ/এক্সপায়ারি, অর্ডার, স্টক ও শিফট হিসাব।", descEn: "Batch/expiry control, order/table flow, recipe/stock, and shift closing for food & pharma.", demoLabel: "Batch/Expiry, Order & Shift Sales" },
  { id: "retail-trading-wholesale", order: 4, titleBn: "রিটেইল, ট্রেডিং ও হোলসেল", titleEn: "Retail, Trading & Wholesale", descBn: "বুক স্টোর, পেট শপ, পাইকারি ও খুচরা ব্যবসার ইনভয়েসিং, স্টক, বকেয়া ও কাস্টমার লেজার।", descEn: "Invoicing, inventory, dues, and customer/dealer ledgers for retail and wholesale.", demoLabel: "POS/Invoice, Stock & Due Ledger" },
  { id: "print-production-manufacturing", order: 5, titleBn: "প্রিন্টিং, উৎপাদন ও ম্যানুফ্যাকচারিং", titleEn: "Print, Production & Manufacturing", descBn: "প্রিন্টিং প্রেস, ডিজাইন/কাগজ, জব কস্টিং, ওয়ার্ক অর্ডার, উৎপাদন ও ডেলিভারি ব্যবস্থাপনা।", descEn: "Print orders, design/paper stock, job costing, production batches, and delivery.", demoLabel: "Print Order, Job Costing & Delivery" },
  { id: "energy-utilities-fuel", order: 6, titleBn: "জ্বালানি, ফুয়েল স্টেশন ও ইউটিলিটি", titleEn: "Energy, Fuel Station & Utilities", descBn: "পেট্রোল পাম্প ও ওয়াটার সাপ্লাইয়ের জ্বালানি বা জার ক্রয়, মিটার ও শিফট হিসাব, স্টক ও ক্যাশ ব্যবস্থাপনা।", descEn: "Fuel purchase, pump meter/shift sales, bottle/jar routes, stock, and cash control.", demoLabel: "Pump Meter, Shift Sales & Fuel Stock" },
  { id: "agro-logistics-field", order: 7, titleBn: "এগ্রো, লজিস্টিকস ও ফিল্ড অপারেশন", titleEn: "Agro, Logistics & Field Operations", descBn: "কৃষি-ইনপুট, ডিলার/জোন সেলস, রিটার্ন, পরিবহন ও গুদাম ব্যবস্থাপনার সমন্বিত সমাধান।", descEn: "Agro-input distribution, dealer ledgers, returns, fleet/trips, and warehouse tracking.", demoLabel: "Dealer Ledger, Stock & Return Summary" },
];

const BASE_SECTIONS = {
  featuresBn: ["বহু-প্রতিষ্ঠান ও নিরাপদ ডেটা আইসোলেশন", "দৈনিক লেনদেন, ক্যাশবুক, ব্যাংক ও লেজার", "লাভ-ক্ষতি (P&L), ব্যালেন্স শিট ও কাস্টম রিপোর্ট", "রোল-ভিত্তিক ইউজার অ্যাক্সেস ও অডিট লগ"],
  featuresEn: ["Multi-company & isolated tenant data", "Daily journal, cashbook, bank & ledger", "Profit & loss, balance sheet & exportable reports", "Role-based access & activity audit trail"],
  pricing: [
    { tierBn: "স্টার্টার", tierEn: "Starter", priceBn: "যোগাযোগ সাপেক্ষ", priceEn: "Custom Quote", noteBn: "একক শাখা ও মূল হিসাব", noteEn: "Single branch & core accounting" },
    { tierBn: "গ্রোথ", tierEn: "Growth", priceBn: "জনপ্রিয় প্যাকেজ", priceEn: "Most Popular", noteBn: "ইনভেন্টরি, রিপোর্ট ও একাধিক ইউজার", noteEn: "Inventory, reports & multi-user" },
    { tierBn: "এন্টারপ্রাইজ", tierEn: "Enterprise", priceBn: "কাস্টম সেটআপ", priceEn: "Tailored Setup", noteBn: "কাস্টম ওয়ার্কফ্লো ও ডেডিকেটেড সাপোর্ট", noteEn: "Custom workflows & priority support" },
  ],
};

const RAW_INDUSTRIES = [
  ["accounting-finance","general-accounting","General Accounting & Ledger ERP","জেনারেল অ্যাকাউন্টিং ও লেজার","লেনদেন, ক্যাশবুক, ব্যাংক, লেজার, লাভ-ক্ষতি, ব্যালেন্স শিট ও আর্থিক রিপোর্ট।","Journals, cashbook, bank, ledgers, P&L, balance sheet, and financial reports.","Journal, Ledger & Financial Reports"],
  ["accounting-finance","multi-branch-finance","Multi-Branch Finance ERP","মাল্টি-ব্রাঞ্চ ফাইন্যান্স","একাধিক শাখার আয়-ব্যয়, ইন্টার-ব্রাঞ্চ ট্রান্সফার ও সমন্বিত আর্থিক প্রতিবেদন।","Multi-branch income/expense, inter-branch transfers, and consolidated statements.","Branch Cash, Transfer & Consolidated P&L"],
  ["accounting-finance","billing-receivable","Billing & Receivable ERP","বিলিং ও বকেয়া ব্যবস্থাপনা","দ্রুত ইনভয়েসিং, গ্রাহক/ডিলার বকেয়া ট্র্যাকিং, কালেকশন ও স্টেটমেন্ট।","Fast invoicing, customer/dealer receivables, collection tracking, and statements.","Invoice, Due Aging & Collection"],
  ["accounting-finance","inventory-accounting","Inventory Accounting ERP","ইনভেন্টরি অ্যাকাউন্টিং","স্টক ইন-আউট, কস্ট ভ্যালুয়েশন, লো-স্টক অ্যালার্ট ও স্টক লেজার।","Stock movement, valuation costing, low-stock alerts, and item ledgers.","Stock Valuation & Item Ledger"],
  ["accounting-finance","payroll-hr-admin","Payroll & HR Admin ERP","পেরোল ও এইচআর অ্যাডমিন","কর্মচারী প্রোফাইল, হাজিরা, বেতন-ভাতা, অ্যাডভান্স ও স্যালারি শিট।","Staff records, attendance, salary/allowances, advances, and payroll sheets.","Attendance, Advance & Payroll Sheet"],
  ["healthcare-diagnostic","hospital-clinic","Hospital & Clinic ERP","হসপিটাল ও ক্লিনিক","রোগী নিবন্ধন, অ্যাপয়েন্টমেন্ট, ডাক্তার/চেম্বার, ওয়ার্ড/বেড ও বিলিং হিসাব।","Patient registration, appointments, doctor/chamber schedules, wards, and billing.","Patient Queue, Doctor & Hospital Bill"],
  ["healthcare-diagnostic","diagnostic-center","Diagnostic Center ERP","ডায়াগনস্টিক সেন্টার","টেস্ট বুকিং, স্যাম্পল/রিপোর্ট স্ট্যাটাস, রেফারেল কমিশন ও কালেকশন রিপোর্ট।","Test booking, sample/report tracking, referral commissions, and daily collection.","Test Booking, Report & Commission"],
  ["healthcare-diagnostic","dental-clinic","Dental Clinic ERP","ডেন্টাল ক্লিনিক","রোগীর চিকিৎসা নোট, সিটিং শিডিউল, প্রসিডিউর বিল ও কিস্তি/পেমেন্ট হিসাব।","Dental chart notes, sitting schedules, treatment billing, and payment history.","Sitting Schedule & Treatment Bill"],
  ["healthcare-diagnostic","pathology-lab","Pathology & Lab ERP","প্যাথলজি ও ল্যাব","ল্যাব টেস্ট প্যানেল, রিএজেন্ট/কিট স্টক ও রিপোর্ট ডেলিভারি লগ।","Lab test panels, reagent/kit inventory, and report delivery logs.","Lab Panel, Reagent & Report Log"],
  ["healthcare-diagnostic","medical-equipment-care","Medical Equipment ERP","মেডিকেল ইকুইপমেন্ট কেয়ার","মেডিকেল যন্ত্রপাতির ক্রয়, সার্ভিস/মেইনটেন্যান্স লগ ও ওয়ারেন্টি ট্র্যাকিং।","Medical equipment tracking, maintenance logs, and service/warranty reminders.","Asset Service & Maintenance Log"],
  ["pharmacy-food-hospitality","pharmacy-medicine","Pharmacy & Medicine ERP","ফার্মেসি ও মেডিসিন","ওষুধের ব্যাচ ও মেয়াদ (Expiry) নিয়ন্ত্রণ, পারচেজ, কাউন্টার সেলস ও স্টক।","Medicine batch & expiry tracking, purchase, retail/wholesale sales, and stock.","Batch/Expiry, Purchase & Pharmacy POS"],
  ["pharmacy-food-hospitality","restaurant-cafe","Restaurant & Cafe ERP","রেস্টুরেন্ট ও ক্যাফে","টেবিল/অর্ডার ম্যানেজমেন্ট, কিচেন অর্ডার, উপকরণ স্টক ও শিফট ক্লোজিং।","Table/order flow, kitchen tickets, ingredient stock, and shift cash closing.","Order/Table, Ingredient & Shift Sales"],
  ["pharmacy-food-hospitality","bakery-confectionery","Bakery & Confectionery ERP","বেকারি ও কনফেকশনারি","দৈনিক বেকিং ব্যাচ, কাঁচামাল ব্যবহার, প্যাকেজিং ও শোরুম বিক্রয় হিসাব।","Daily baking batches, raw material usage, packaging, and counter sales.","Baking Batch & Counter Sales"],
  ["pharmacy-food-hospitality","catering-event-food","Catering & Event ERP","ক্যাটারিং ও ইভেন্ট ফুড","ইভেন্ট বুকিং, মেনু কস্টিং, খাবার পরিমাণ হিসাব ও অ্যাডভান্স/ফাইনাল বিল।","Event bookings, menu costing, food quantity estimation, and event billing.","Event Menu Costing & Invoice"],
  ["pharmacy-food-hospitality","sweetmeat-dairy","Sweetmeat & Dairy ERP","মিষ্টি ও ডেইরি শপ","দুধ সংগ্রহ, মিষ্টি/দই উৎপাদন, পচনশীল স্টক ও দৈনিক বিক্রয় হিসাব।","Milk collection, sweet/dairy production, perishable stock, and daily sales.","Milk/Batch Stock & Daily Sales"],
  ["retail-trading-wholesale","book-store-library","Book Store & Library ERP","বুক স্টোর ও লাইব্রেরি","বই/প্রকাশনা ক্যাটালগ, ক্যাটাগরি ও লেখকভিত্তিক স্টক, বিক্রয় ও সদস্য হিসাব।","Book catalog, subject/author stock, sales, and library member/issue records.","Book Stock, Sales & Member Log"],
  ["retail-trading-wholesale","pet-shop","Pet Shop ERP","পেট শপ","পেট ফুড, অ্যাক্সেসরিজ, কেয়ার/গ্রুমিং বুকিং ও স্টক ব্যবস্থাপনা।","Pet food, accessories, grooming/care appointments, and inventory tracking.","Pet Care Booking & Product Stock"],
  ["retail-trading-wholesale","wholesale-distribution","Wholesale & Distribution ERP","হোলসেল ও ডিস্ট্রিবিউশন","পাইকারি অর্ডার, চালান, কাস্টমার/ডিলার ক্রেডিট লিমিট ও কালেকশন।","Wholesale orders, challans, credit limits, and customer/dealer collections.","Wholesale Order, Credit & Ledger"],
  ["retail-trading-wholesale","retail-pos-shop","Retail & Super Shop ERP","রিটেইল ও সুপার শপ","দ্রুত বিলিং, ডিসকাউন্ট, বারকোড/আইটেম স্টক ও দৈনিক ক্যাশ মিল।","Fast checkout, discounts, item stock alerts, and daily cash reconciliation.","Quick Billing & Stock Alert"],
  ["retail-trading-wholesale","electronics-mobile-shop","Electronics & Mobile ERP","ইলেকট্রনিক্স ও মোবাইল শপ","সিরিয়াল/IMEI নম্বর, ওয়ারেন্টি ট্র্যাকিং, সার্ভিস/রিপেয়ার ও বিক্রয় হিসাব।","Serial/IMEI tracking, warranty records, repair tickets, and sales.","Serial/IMEI, Warranty & Sales"],
  ["print-production-manufacturing","printing-press","Printing Press & Digital Printing ERP","প্রিন্টিং প্রেস ও ডিজিটাল প্রিন্টিং","প্রিন্ট অর্ডার, ডিজাইন, কাগজ, কাজের খরচ, উৎপাদন ও ডেলিভারি।","Print order, design, paper, job cost, production, and delivery.","Print Order, Job Costing & Delivery"],
  ["print-production-manufacturing","garments-textile","Garments & Textile ERP","গার্মেন্টস ও টেক্সটাইল","কাপড় ও অ্যাক্সেসরিজ স্টক, কাটিং/উৎপাদন লট ও অর্ডার কস্টিং।","Fabric & trims stock, cutting/production lots, and order costing.","Fabric Stock, Lot & Order Cost"],
  ["print-production-manufacturing","packaging-carton","Packaging & Carton ERP","প্যাকেজিং ও কার্টন","বোর্ড/রোল স্টক, সাইজ/ডাই স্পেসিফিকেশন, প্রোডাকশন ও ডেলিভারি।","Board/roll stock, size/die specs, production run, and delivery.","Board Stock & Carton Production"],
  ["print-production-manufacturing","food-agro-processing","Food & Agro Processing ERP","ফুড ও এগ্রো প্রসেসিং","কাঁচামাল সংগ্রহ, প্রসেসিং ব্যাচ, প্যাকিং স্টক ও ব্যাচ কস্টিং।","Raw material intake, processing batches, packing stock, and batch costing.","Processing Batch & Pack Stock"],
  ["print-production-manufacturing","light-engineering","Light Engineering ERP","লাইট ইঞ্জিনিয়ারিং","ওয়ার্ক অর্ডার, পার্টস/মেটেরিয়াল স্টক, ওয়ার্কশপ খরচ ও বিলিং।","Work orders, parts/material stock, workshop costing, and billing.","Work Order, Parts & Job Cost"],
  ["energy-utilities-fuel","petrol-pump-fuel","Petrol Pump & Fuel Station ERP","পেট্রোল পাম্প ও ফুয়েল স্টেশন","জ্বালানি ক্রয়, পাম্প মিটার, বিক্রয়, শিফট, স্টক ও ক্যাশ হিসাব।","Fuel purchase, pump meter, sales, shift, stock, and cash accounting.","Pump Meter, Shift Sales & Fuel Stock"],
  ["energy-utilities-fuel","water-supply-bottling","Water Supply & Bottling ERP","ওয়াটার সাপ্লাই ও বটলিং","জার/বোতল স্টক, ডেলিভারি রুট, খালি জার রিটার্ন ও মাসিক বিলিং।","Jar/bottle stock, delivery routes, empty return tracking, and monthly billing.","Jar Stock, Route & Empty Return"],
  ["energy-utilities-fuel","lpg-cylinder-agency","LPG Cylinder Agency ERP","এলপিজি সিলিন্ডার এজেন্সি","ভর্তি ও খালি সিলিন্ডারের হিসাব, ডিস্ট্রিবিউশন, ডিপো স্টক ও ক্যাশ।","Filled/empty cylinder tracking, distribution, depot stock, and cash.","Cylinder Stock & Refill Ledger"],
  ["energy-utilities-fuel","cng-auto-fuel","CNG & Auto Fuel ERP","সিএনজি ও অটো ফুয়েল","শিফটভিত্তিক ডিসপেনসার হিসাব, মিটার লগ, মেইনটেন্যান্স ও কালেকশন।","Shift dispenser accounting, meter logs, maintenance, and collections.","Shift Meter & Station Collection"],
  ["energy-utilities-fuel","utility-service-meter","Utility & Meter Billing ERP","ইউটিলিটি ও মিটার বিলিং","মিটার রিডিং, মাসিক বিল তৈরি, পেমেন্ট কালেকশন ও বকেয়া রিপোর্ট।","Meter readings, monthly bill generation, payment collection, and dues.","Meter Reading, Bill & Due Report"],
  ["agro-logistics-field","agro-chemical-seed","Agro Chemical & Seed ERP","এগ্রো কেমিক্যাল ও সীড","পণ্য/ব্যাচ/কার্টন স্টক, ডিলার লেজার, ড্যামেজ রিটার্ন ও বিক্রয় রিপোর্ট।","Product/batch/carton stock, dealer ledgers, damage returns, and sales.","Dealer Ledger, Stock & Return"],
  ["agro-logistics-field","fertilizer-feed-supply","Fertilizer & Feed Supply ERP","ফার্টিলাইজার ও ফিড সাপ্লাই","গুদাম স্টক, ডিলার/খামারি অর্ডার, ক্রেডিট ও সেটেলমেন্ট হিসাব।","Warehouse stock, dealer/farm orders, credit, and settlement ledgers.","Stock, Credit & Settlement"],
  ["agro-logistics-field","transport-fleet-trip","Transport & Fleet ERP","ট্রান্সপোর্ট ও ফ্লিট","গাড়ি ও ট্রিপ লগ, ট্রিপ/জ্বালানি খরচ, ভাড়া ও চালান ব্যবস্থাপনা।","Vehicle & trip logs, trip/fuel expenses, freight charges, and challans.","Trip Log, Expense & Freight"],
  ["agro-logistics-field","cold-storage-warehouse","Cold Storage & Warehouse ERP","কোল্ড স্টোরেজ ও ওয়্যারহাউস","চেম্বার/লট স্টোরেজ, ইন/আউট স্টক, ভাড়া হিসাব ও রিলিজ অর্ডার।","Chamber/lot storage, in/out stock, storage rent, and release orders.","Storage Lot, Rent & Release"],
  ["agro-logistics-field","field-sales-collection","Field Sales & Collection ERP","ফিল্ড সেলস ও কালেকশন","জোন/অফিসার টার্গেট, অর্ডার, কালেকশন ও ফিল্ড পারফরম্যান্স রিপোর্ট।","Zone/officer targets, orders, collections, and field performance reports.","Zone Target, Order & Collection"],
];

export const INDUSTRY_MODULES = RAW_INDUSTRIES.map(
  ([mainCategoryId, slug, titleEn, titleBn, summaryBn, summaryEn, demoLabel], idx) => ({
    number: idx + 1,
    slug,
    mainCategoryId,
    titleBn,
    titleEn,
    summaryBn,
    summaryEn,
    demoLabel,
    imageAltBn: `${titleBn} — SARA ERP ড্যাশবোর্ড ও অপারেশন প্রিভিউ`,
    imageAltEn: `${titleEn} — SARA ERP Dashboard & Operations Preview`,
    featuresBn: BASE_SECTIONS.featuresBn,
    featuresEn: BASE_SECTIONS.featuresEn,
    pricing: BASE_SECTIONS.pricing,
  })
);
