import React, { useMemo, useState } from "react";
import {
  DEVELOPER_INFO,
  INDUSTRY_MODULES,
  MAIN_CATEGORIES,
  SITE_NAV_LABELS,
} from "../config/saraErpCatalog";

const PAGES = ["home", "solutions", "demo-pricing", "about", "contact", "category"];

function Logo({ src, className = "h-8 w-auto", alt = "SARA ERP" }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span className="grid h-9 min-w-16 place-items-center rounded-lg border border-emerald-100 bg-emerald-50 px-2 text-xs font-black text-emerald-800">
        SARA ERP
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={`${className} brand-logo-image object-contain`}
      onError={(event) => {
        if (event.currentTarget.src.endsWith("/logos/sara-erp-logo.jpg")) {
          event.currentTarget.src = "/logos/sara-erp-logo.png";
          return;
        }
        setFailed(true);
      }}
    />
  );
}

export default function SaraErpSite({
  logoSrc = "/logos/sara-erp-logo.png",
  onOpenPortalLogin,
  onOpenTenantLogin,
}) {
  const [lang, setLang] = useState("bn");
  const [page, setPage] = useState("home");
  const [activeSlug, setActiveSlug] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [demoQty, setDemoQty] = useState(10);
  const [demoRate, setDemoRate] = useState(1250);
  const [demoDiscount, setDemoDiscount] = useState(0);
  const [lead, setLead] = useState({ name: "", company: "", phone: "", email: "", message: "" });
  const [submitted, setSubmitted] = useState(false);

  const isBn = lang === "bn";
  const dev = DEVELOPER_INFO[lang];
  const nav = SITE_NAV_LABELS[lang];
  const activeModule = useMemo(
    () => INDUSTRY_MODULES.find((item) => item.slug === activeSlug) || null,
    [activeSlug],
  );
  const filteredModules = useMemo(
    () => selectedCategory === "all"
      ? INDUSTRY_MODULES
      : INDUSTRY_MODULES.filter((item) => item.mainCategoryId === selectedCategory),
    [selectedCategory],
  );
  const demoTotal = Math.max(
    0,
    Number(demoQty || 0) * Number(demoRate || 0) - Number(demoDiscount || 0),
  );

  const navigate = (nextPage, slug = null) => {
    if (PAGES.includes(nextPage)) setPage(nextPage);
    setActiveSlug(slug);
    setSubmitted(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const submitLead = (event) => {
    event.preventDefault();
    if (!lead.name.trim() || !lead.phone.trim()) return;
    setSubmitted(true);
  };

  const navItems = [
    ["home", nav.home],
    ["solutions", nav.solutions],
    ["demo-pricing", nav.demoPricing],
    ["about", nav.about],
    ["contact", nav.contact],
  ];

  const textPageHeading = (bn, en) => isBn ? bn : en;

  return (
    <div className="sara-public-site min-h-screen bg-slate-50 font-sans text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex min-h-14 max-w-7xl items-center gap-2 px-3 py-2 sm:px-4">
          <button type="button" onClick={() => navigate("home")} className="mr-1 flex shrink-0 items-center gap-2.5 rounded-lg text-left">
            <span className="grid h-10 w-28 place-items-center rounded-xl border border-slate-200 bg-white px-2 shadow-sm">
              <Logo src={logoSrc} className="h-9 w-auto max-w-24" />
            </span>
            <span className="hidden text-sm font-black leading-tight text-slate-900 lg:block">
              SARA ERP
              <span className="block text-[10px] font-bold text-slate-500">Business Management</span>
            </span>
          </button>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="SARA ERP pages">
            {navItems.map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`rounded-md px-2.5 py-2 text-xs font-bold transition ${
                  page === id ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-1.5">
            {typeof onOpenTenantLogin === "function" && (
              <button type="button" onClick={onOpenTenantLogin} className="sara-secondary-button hidden rounded-lg px-3 py-2 text-xs font-black sm:block">
                {isBn ? "বিজনেস লগইন" : "Business Login"}
              </button>
            )}
            {typeof onOpenPortalLogin === "function" && (
              <button type="button" onClick={onOpenPortalLogin} className="sara-primary-button hidden rounded-lg px-3 py-2 text-xs font-black sm:block">
                {isBn ? "পোর্টাল" : "Portal"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setLang(isBn ? "en" : "bn")}
              className="ml-auto shrink-0 rounded-full border border-slate-300 bg-white px-3 py-2 text-xs font-black text-slate-800 shadow-sm hover:border-emerald-500 hover:text-emerald-700"
            >
              {isBn ? "English" : "বাংলা"}
            </button>
          </div>
        </div>

        <nav className="flex max-w-7xl gap-1 overflow-x-auto px-3 pb-2 lg:hidden" aria-label="Mobile SARA ERP pages">
          {navItems.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => navigate(id)}
              className={`shrink-0 rounded-lg px-3 py-2 text-xs font-black ${
                page === id ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-3 py-5 sm:px-4 md:py-7">
        {page === "home" && (
          <div className="space-y-7 md:space-y-9">
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-emerald-950 to-blue-950 px-5 py-8 text-white shadow-xl md:px-8 md:py-10">
              <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-cyan-400/15 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-emerald-400/15 blur-3xl" />
              <div className="relative grid items-center gap-7 lg:grid-cols-[1.05fr_.95fr]">
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-emerald-100">
                    <span className="h-2 w-2 rounded-full bg-lime-300" />
                    {isBn ? "বাংলাদেশের ব্যবসার জন্য SARA ERP" : "SARA ERP for businesses in Bangladesh"}
                  </div>
                  <h1 className="mt-4 max-w-2xl text-3xl font-black leading-tight tracking-tight md:text-5xl">
                    {textPageHeading("হিসাব থেকে অপারেশন — সব এক ERP প্ল্যাটফর্মে", "One ERP platform for finance and operations")}
                  </h1>
                  <p className="mt-4 max-w-xl text-sm leading-7 text-slate-200 md:text-base">
                    {isBn
                      ? "অ্যাকাউন্টিং, ইনভেন্টরি, বিক্রয়, ক্রয়, কর্মী ও রিপোর্ট পরিচালনা করুন একই নির্ভরযোগ্য ব্যবস্থায়। ৭টি ক্যাটাগরি এবং ৩৫টি খাতভিত্তিক মডিউল থেকে আপনার ব্যবসার উপযোগী সমাধান বেছে নিন।"
                      : "Manage accounting, inventory, sales, purchasing, staff and reporting in one dependable workspace. Choose from 7 categories and 35 industry-focused modules."}
                  </p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button type="button" onClick={() => navigate("solutions")} className="sara-primary-button rounded-lg px-5 py-3 text-sm font-black">
                      {isBn ? "ERP মডিউল দেখুন" : "Explore ERP Modules"}
                    </button>
                    <button type="button" onClick={() => navigate("demo-pricing")} className="rounded-lg border border-white/30 bg-white/10 px-5 py-3 text-sm font-black text-white shadow-sm transition hover:border-white/60 hover:bg-white/15">
                      {isBn ? "ডেমো ও মূল্য জানুন" : "Request Demo & Pricing"}
                    </button>
                  </div>
                  <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-slate-200">
                    <span>{isBn ? "✓ ৭টি ব্যবসা ক্যাটাগরি" : "✓ 7 business categories"}</span>
                    <span>{isBn ? "✓ ৩৫টি ইন্ডাস্ট্রি মডিউল" : "✓ 35 industry modules"}</span>
                    <span>{isBn ? "✓ পৃথক টেন্যান্ট ডেটা" : "✓ Isolated tenant data"}</span>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/15 bg-white/10 p-3 shadow-2xl backdrop-blur-md md:p-4">
                  <div className="overflow-hidden rounded-xl bg-white text-slate-900">
                    <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="grid h-9 w-24 place-items-center rounded-md border border-slate-200 bg-white px-1">
                          <Logo src={logoSrc} className="h-8 w-auto max-w-20" />
                        </span>
                        <span className="text-xs font-black">{isBn ? "ব্যবসার সারাংশ" : "Business Overview"}</span>
                      </div>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-800">{isBn ? "লাইভ প্রিভিউ" : "Live Preview"}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-3">
                      {[
                        [isBn ? "মোট বিক্রয়" : "Total Sales", "৳ ২,৪৮,৫০০", "from-emerald-500 to-teal-600"],
                        [isBn ? "মোট কালেকশন" : "Collections", "৳ ১,৮৬,২০০", "from-blue-500 to-indigo-600"],
                        [isBn ? "স্টক আইটেম" : "Stock Items", "১,২৪৮", "from-violet-500 to-fuchsia-600"],
                      ].map(([label, amount, color]) => (
                        <div key={label} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                          <span className={`mb-2 block h-1 w-8 rounded-full bg-gradient-to-r ${color}`} />
                          <p className="text-[11px] font-semibold text-slate-500">{label}</p>
                          <p className="mt-1 text-sm font-black text-slate-900">{amount}</p>
                        </div>
                      ))}
                      <div className="col-span-2 rounded-lg border border-slate-100 bg-slate-50 p-3 sm:col-span-3">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-black">{isBn ? "আর্থিক কার্যক্রম" : "Financial Activity"}</p>
                          <p className="text-[10px] font-semibold text-slate-500">{isBn ? "সাপ্তাহিক" : "This week"}</p>
                        </div>
                        <div className="mt-3 flex h-16 items-end gap-2">
                          {[38, 58, 45, 76, 52, 88, 68, 96, 61, 80, 56, 90].map((height, index) => (
                            <span
                              key={`${height}-${index}`}
                              style={{ height: `${height}%` }}
                              className={`flex-1 rounded-t-sm ${index > 8 ? "bg-gradient-to-t from-blue-600 to-cyan-400" : "bg-gradient-to-t from-emerald-600 to-lime-400"}`}
                            />
                          ))}
                        </div>
                      </div>
                      <div className="col-span-2 flex items-center justify-between rounded-lg bg-gradient-to-r from-emerald-50 to-blue-50 px-3 py-2 sm:col-span-3">
                        <span className="text-[11px] font-bold text-slate-700">{isBn ? "লেনদেন, স্টক ও রিপোর্ট একই জায়গায়" : "Transactions, stock & reports in one place"}</span>
                        <span className="text-sm font-black text-emerald-700">↗</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-black uppercase tracking-wider text-emerald-700">{isBn ? "এক প্ল্যাটফর্মে" : "ONE CONNECTED PLATFORM"}</p>
                  <h2 className="mt-1 text-2xl font-black">{isBn ? "প্রয়োজনীয় ERP মডিউল" : "Core ERP Modules"}</h2>
                </div>
                <button type="button" onClick={() => navigate("solutions")} className="sara-secondary-button rounded-lg px-4 py-2 text-xs font-black">
                  {isBn ? "সব ৩৫টি মডিউল" : "View all 35 modules"} →
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {INDUSTRY_MODULES.slice(0, 6).map((module, index) => {
                  const accents = [
                    "from-emerald-500 to-teal-600",
                    "from-blue-500 to-indigo-600",
                    "from-violet-500 to-fuchsia-600",
                    "from-amber-500 to-orange-600",
                    "from-cyan-500 to-blue-600",
                    "from-rose-500 to-pink-600",
                  ];
                  return (
                    <button key={module.slug} type="button" onClick={() => navigate("category", module.slug)} className="sara-card group rounded-xl border border-slate-200 bg-white p-4 text-left">
                      <span className={`grid h-10 w-10 place-items-center rounded-lg bg-gradient-to-br ${accents[index]} text-xs font-black text-white shadow-sm`}>
                        {String(module.number).padStart(2, "0")}
                      </span>
                      <h3 className="mt-3 text-base font-black">{isBn ? module.titleBn : module.titleEn}</h3>
                      <p className="mt-1.5 text-sm leading-6 text-slate-600">{isBn ? module.summaryBn : module.summaryEn}</p>
                      <span className="mt-3 inline-flex items-center gap-1 text-xs font-black text-emerald-700">
                        {isBn ? "মডিউল বিস্তারিত" : "Module details"} <span className="transition group-hover:translate-x-1">→</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-3">
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-blue-700">{isBn ? "খাতভিত্তিক সমাধান" : "INDUSTRY SOLUTIONS"}</p>
                <h2 className="mt-1 text-2xl font-black">{isBn ? "আপনার ব্যবসার ক্যাটাগরি বেছে নিন" : "Choose your business category"}</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {MAIN_CATEGORIES.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => { setSelectedCategory(category.id); navigate("solutions"); }}
                    className="sara-card rounded-xl border border-slate-200 bg-white p-4 text-left"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="grid h-9 w-9 place-items-center rounded-lg bg-gradient-to-br from-emerald-100 via-cyan-100 to-blue-100 text-xs font-black text-emerald-900">
                        0{category.order}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600">
                        {INDUSTRY_MODULES.filter((module) => module.mainCategoryId === category.id).length} {isBn ? "মডিউল" : "modules"}
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-black">{isBn ? category.titleBn : category.titleEn}</h3>
                    <p className="mt-1.5 text-sm leading-6 text-slate-600">{isBn ? category.descBn : category.descEn}</p>
                  </button>
                ))}
              </div>
            </section>

            <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-blue-700 via-indigo-700 to-violet-700 px-5 py-6 text-white shadow-lg md:flex md:items-center md:justify-between md:gap-6 md:px-7">
              <div className="pointer-events-none absolute -right-8 -top-20 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
              <div className="relative">
                <p className="text-xs font-black uppercase tracking-wider text-blue-100">{isBn ? "আপনার পরবর্তী পদক্ষেপ" : "YOUR NEXT STEP"}</p>
                <h2 className="mt-1 text-xl font-black md:text-2xl">{isBn ? "আপনার ব্যবসার জন্য সঠিক ERP সেটআপ খুঁজুন" : "Find the right ERP setup for your business"}</h2>
                <p className="mt-1 text-sm text-blue-100">{isBn ? "ডেমো, মডিউল নির্বাচন ও কাস্টম মূল্য জানতে আমাদের সাথে কথা বলুন।" : "Talk with us about a demo, module selection and a tailored quote."}</p>
              </div>
              <div className="relative mt-4 flex shrink-0 flex-wrap gap-2 md:mt-0">
                <button type="button" onClick={() => navigate("contact")} className="rounded-lg bg-white px-4 py-2.5 text-sm font-black text-indigo-800 shadow-md transition hover:-translate-y-0.5 hover:bg-blue-50">
                  {isBn ? "পরামর্শ নিন" : "Get a Consultation"}
                </button>
                {typeof onOpenTenantLogin === "function" && (
                  <button type="button" onClick={onOpenTenantLogin} className="rounded-lg border border-white/50 bg-white/10 px-4 py-2.5 text-sm font-black text-white transition hover:bg-white/20">
                    {isBn ? "বিজনেস লগইন" : "Business Login"}
                  </button>
                )}
              </div>
            </section>
          </div>
        )}

        {page === "solutions" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-black text-emerald-700">{isBn ? "সলিউশন ডিরেক্টরি" : "SOLUTIONS DIRECTORY"}</p>
                <h1 className="mt-1 text-2xl font-black">{isBn ? "সমাধান ও ৩৫টি ইন্ডাস্ট্রি মডিউল" : "Solutions & 35 Industry Modules"}</h1>
              </div>
              <p className="text-xs font-bold text-slate-500">{filteredModules.length} / 35 {isBn ? "মডিউল" : "modules"}</p>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              <button type="button" onClick={() => setSelectedCategory("all")} className={`shrink-0 rounded-full px-3 py-2 text-xs font-black ${selectedCategory === "all" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
                {isBn ? "সব ক্যাটাগরি" : "All Categories"}
              </button>
              {MAIN_CATEGORIES.map((category) => (
                <button key={category.id} type="button" onClick={() => setSelectedCategory(category.id)} className={`shrink-0 rounded-full px-3 py-2 text-xs font-black ${selectedCategory === category.id ? "bg-emerald-700 text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
                  {isBn ? category.titleBn : category.titleEn}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredModules.map((module) => (
                <button key={module.slug} type="button" onClick={() => navigate("category", module.slug)} className="sara-card rounded-xl border border-slate-200 bg-white p-4 text-left">
                  <div className="flex items-start justify-between gap-3">
                    <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-black text-slate-600">#{module.number}</span>
                    <span className="text-right text-[10px] font-bold text-emerald-700">{module.demoLabel}</span>
                  </div>
                  <h2 className="mt-3 text-sm font-black">{isBn ? module.titleBn : module.titleEn}</h2>
                  <p className="mt-1.5 text-xs leading-5 text-slate-600">{isBn ? module.summaryBn : module.summaryEn}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {page === "category" && activeModule && (
          <div className="space-y-6">
            <button type="button" onClick={() => navigate("solutions")} className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-black text-slate-700">
              ← {isBn ? "সব সমাধান" : "All Solutions"}
            </button>

            <section className="rounded-xl border border-slate-200 bg-white p-4 md:p-6">
              <div className="grid gap-4 md:grid-cols-12">
                <div className="flex min-h-32 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-4 md:col-span-4">
                  <span className="grid h-20 w-32 place-items-center rounded-lg border border-slate-200 bg-white">
                    <Logo src={logoSrc} className="h-16 w-auto max-w-28 object-contain" alt={isBn ? activeModule.imageAltBn : activeModule.imageAltEn} />
                  </span>
                </div>
                <div className="md:col-span-8">
                  <p className="text-xs font-black text-emerald-700">{isBn ? "১. পরিচিতি ও প্রিভিউ" : "1. Overview & Preview"}</p>
                  <h1 className="mt-1 text-2xl font-black">{isBn ? activeModule.titleBn : activeModule.titleEn}</h1>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{isBn ? activeModule.summaryBn : activeModule.summaryEn}</p>
                </div>
              </div>
            </section>

            {[
              ["২. বিস্তারিত ফিচার", "2. Key Features", "features"],
              ["৩. Software Dashboard Preview", "3. Software Dashboard Preview", "dashboard"],
              ["৪. Live Interactive Demo", "4. Live Interactive Demo", "demo"],
              ["৫. Demo Login", "5. Demo Login", "login"],
              ["৬. Pricing & Subscription", "6. Pricing & Subscription", "pricing"],
              ["৭. Contact / Get Started", "7. Contact / Get Started", "contact"],
            ].map(([bnTitle, enTitle, section]) => (
              <section key={section} className="rounded-xl border border-slate-200 bg-white p-4 md:p-6">
                <h2 className="text-lg font-black">{isBn ? bnTitle : enTitle}</h2>

                {section === "features" && (
                  <ul className="mt-3 grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
                    {(isBn ? activeModule.featuresBn : activeModule.featuresEn).map((feature) => (
                      <li key={feature} className="rounded-lg bg-slate-50 px-3 py-2.5">• {feature}</li>
                    ))}
                  </ul>
                )}

                {section === "dashboard" && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {[activeModule.demoLabel, isBn ? "স্টক ও লেজার — সিঙ্কড" : "Stock & Ledger — Synced", "100% Tenant Isolated"].map((item) => (
                      <div key={item} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm font-black text-slate-800">{item}</div>
                    ))}
                  </div>
                )}

                {section === "demo" && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-4">
                    {[
                      ["qty", isBn ? "পরিমাণ" : "Quantity", demoQty, setDemoQty],
                      ["rate", isBn ? "হার (টাকা)" : "Rate", demoRate, setDemoRate],
                      ["discount", isBn ? "ডিসকাউন্ট" : "Discount", demoDiscount, setDemoDiscount],
                    ].map(([id, label, value, setter]) => (
                      <label key={id} className="text-xs font-bold text-slate-700">
                        {label}
                        <input type="number" value={value} onChange={(event) => setter(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                      </label>
                    ))}
                    <div className="rounded-lg bg-emerald-50 p-3">
                      <p className="text-xs font-bold text-emerald-800">{isBn ? "মোট হিসাব" : "Calculated Total"}</p>
                      <p className="mt-1 text-lg font-black text-emerald-900">৳ {demoTotal.toLocaleString()}</p>
                    </div>
                  </div>
                )}

                {section === "login" && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {typeof onOpenTenantLogin === "function" && <button type="button" onClick={onOpenTenantLogin} className="sara-primary-button rounded-lg px-4 py-2.5 text-xs font-black">{isBn ? "ডেমো বিজনেস লগইন" : "Demo Business Login"}</button>}
                    {typeof onOpenPortalLogin === "function" && <button type="button" onClick={onOpenPortalLogin} className="sara-secondary-button rounded-lg px-4 py-2.5 text-xs font-black">{isBn ? "প্ল্যাটফর্ম পোর্টাল" : "Platform Portal"}</button>}
                  </div>
                )}

                {section === "pricing" && (
                  <div className="mt-3 grid gap-3 md:grid-cols-3">
                    {activeModule.pricing.map((plan) => (
                      <div key={plan.tierEn} className="rounded-lg border border-slate-200 p-4">
                        <p className="text-sm font-black">{isBn ? plan.tierBn : plan.tierEn}</p>
                        <p className="mt-1 text-base font-black text-emerald-700">{isBn ? plan.priceBn : plan.priceEn}</p>
                        <p className="mt-2 text-xs leading-5 text-slate-600">{isBn ? plan.noteBn : plan.noteEn}</p>
                      </div>
                    ))}
                  </div>
                )}

                {section === "contact" && (
                  <button type="button" onClick={() => navigate("contact")} className="mt-3 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-black text-white">
                    {isBn ? "Get Started / যোগাযোগ" : "Get Started / Contact"}
                  </button>
                )}
              </section>
            ))}
          </div>
        )}

        {page === "demo-pricing" && (
          <div className="space-y-6">
            <div>
              <p className="text-xs font-black text-emerald-700">{isBn ? "ডেমো ও প্যাকেজ" : "DEMO & PRICING"}</p>
              <h1 className="mt-1 text-2xl font-black">{isBn ? "ইন্টারঅ্যাকটিভ হিসাব এবং সাবস্ক্রিপশন" : "Interactive calculation and subscriptions"}</h1>
            </div>
            <section className="rounded-xl border border-slate-200 bg-white p-4 md:p-6">
              <h2 className="text-lg font-black">{isBn ? "লাইভ ডেমো ক্যালকুলেটর" : "Live demo calculator"}</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-4">
                {[["quantity", isBn ? "পরিমাণ" : "Quantity", demoQty, setDemoQty], ["rate", isBn ? "হার" : "Rate", demoRate, setDemoRate], ["discount", isBn ? "ডিসকাউন্ট" : "Discount", demoDiscount, setDemoDiscount]].map(([id, label, value, setter]) => (
                  <label key={id} className="text-xs font-bold">{label}<input type="number" value={value} onChange={(event) => setter(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
                ))}
                <div className="rounded-lg bg-emerald-50 p-3"><p className="text-xs font-bold text-emerald-800">{isBn ? "মোট" : "Total"}</p><p className="mt-1 text-lg font-black text-emerald-900">৳ {demoTotal.toLocaleString()}</p></div>
              </div>
            </section>
            <section className="grid gap-3 md:grid-cols-3">
              {INDUSTRY_MODULES[0].pricing.map((plan) => (
                <article key={plan.tierEn} className="rounded-xl border border-slate-200 bg-white p-4 md:p-5">
                  <p className="text-sm font-black">{isBn ? plan.tierBn : plan.tierEn}</p>
                  <p className="mt-2 text-xl font-black text-emerald-700">{isBn ? plan.priceBn : plan.priceEn}</p>
                  <p className="mt-2 text-xs leading-5 text-slate-600">{isBn ? plan.noteBn : plan.noteEn}</p>
                  <button type="button" onClick={() => navigate("contact")} className="sara-primary-button mt-4 w-full rounded-lg px-3 py-2.5 text-xs font-black">{isBn ? "যোগাযোগ করুন" : "Contact Us"}</button>
                </article>
              ))}
            </section>
          </div>
        )}

        {page === "about" && (
          <div className="space-y-6">
            <div>
              <p className="text-xs font-black text-emerald-700">{isBn ? "ডেভেলপার পরিচিতি" : "DEVELOPER PROFILE"}</p>
              <h1 className="mt-1 text-2xl font-black">{isBn ? "ডেভেলপার ও সাপোর্ট" : "Developer & Support"}</h1>
            </div>
            <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-12 md:p-6">
              <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-6 md:col-span-4">
                <span className="grid h-24 w-40 place-items-center rounded-lg border border-slate-200 bg-white">
                  <Logo src={logoSrc} className="h-20 w-auto max-w-36 object-contain" />
                </span>
              </div>
              <div className="grid content-center gap-2 text-sm md:col-span-8">
                <p><strong>{isBn ? "নাম:" : "Name:"}</strong> {dev.name}</p>
                <p><strong>{isBn ? "মোবাইল:" : "Phone:"}</strong> {DEVELOPER_INFO.bn.phone}</p>
                <p><strong>{isBn ? "ঠিকানা:" : "Address:"}</strong> {dev.address}</p>
              </div>
            </section>
          </div>
        )}

        {page === "contact" && (
          <div className="grid gap-4 md:grid-cols-12">
            <section className="rounded-xl border border-slate-200 bg-white p-4 md:col-span-7 md:p-6">
              <h1 className="text-xl font-black">{isBn ? "যোগাযোগ ও ডেমো অনুরোধ" : "Contact & Demo Request"}</h1>
              {submitted ? (
                <div className="mt-4 rounded-lg bg-emerald-50 p-4 text-sm font-bold text-emerald-900">
                  {isBn ? "ধন্যবাদ! আপনার বার্তা নোট করা হয়েছে।" : "Thank you! Your inquiry has been noted."}
                </div>
              ) : (
                <form onSubmit={submitLead} className="mt-4 grid gap-3 sm:grid-cols-2">
                  <input required value={lead.name} onChange={(event) => setLead({ ...lead, name: event.target.value })} placeholder={isBn ? "আপনার নাম *" : "Your name *"} className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm" />
                  <input value={lead.company} onChange={(event) => setLead({ ...lead, company: event.target.value })} placeholder={isBn ? "প্রতিষ্ঠানের নাম" : "Company name"} className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm" />
                  <input required type="tel" value={lead.phone} onChange={(event) => setLead({ ...lead, phone: event.target.value })} placeholder={isBn ? "মোবাইল নম্বর *" : "Phone number *"} className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm" />
                  <input type="email" value={lead.email} onChange={(event) => setLead({ ...lead, email: event.target.value })} placeholder={isBn ? "ইমেইল" : "Email"} className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm" />
                  <textarea rows="4" value={lead.message} onChange={(event) => setLead({ ...lead, message: event.target.value })} placeholder={isBn ? "প্রয়োজন লিখুন..." : "Describe your requirements..."} className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm sm:col-span-2" />
                  <button type="submit" className="sara-primary-button rounded-lg px-4 py-2.5 text-sm font-black sm:col-span-2">{isBn ? "বার্তা পাঠান" : "Send Message"}</button>
                </form>
              )}
            </section>
            <aside className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 md:col-span-5 md:p-6">
              <span className="grid h-16 w-28 place-items-center rounded-lg border border-slate-200 bg-slate-50"><Logo src={logoSrc} className="h-12 w-auto max-w-24 object-contain" /></span>
              <h2 className="text-lg font-black">{isBn ? "ডেভেলপার পরিচিতি" : "Developer Profile"}</h2>
              <p className="text-sm"><strong>{isBn ? "নাম:" : "Name:"}</strong> {dev.name}</p>
              <p className="text-sm"><strong>{isBn ? "মোবাইল:" : "Phone:"}</strong> {dev.phone}</p>
              <p className="text-sm"><strong>{isBn ? "ঠিকানা:" : "Address:"}</strong> {dev.address}</p>
            </aside>
          </div>
        )}
      </main>

      <footer className="mt-6 border-t border-slate-200 bg-white py-4 text-xs text-slate-600">
        <div className="mx-auto flex max-w-7xl flex-col gap-1 px-3 sm:flex-row sm:justify-between sm:px-4">
          <strong>{DEVELOPER_INFO.bn.name} ({DEVELOPER_INFO.en.name})</strong>
          <span>{DEVELOPER_INFO.bn.phone} · SARA ERP</span>
        </div>
      </footer>
    </div>
  );
}
