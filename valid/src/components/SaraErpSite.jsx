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
      className={className}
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
  logoSrc = "/logos/sara-erp-logo.jpg",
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
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex min-h-14 max-w-7xl items-center gap-2 px-3 py-2 sm:px-4">
          <button type="button" onClick={() => navigate("home")} className="mr-1 flex shrink-0 items-center gap-2 rounded-lg text-left">
            <span className="grid h-9 w-24 place-items-center rounded-lg border border-slate-200 bg-slate-50 px-1.5">
              <Logo src={logoSrc} className="h-8 w-auto max-w-22 object-contain" />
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
              <button type="button" onClick={onOpenTenantLogin} className="hidden rounded-md border border-slate-300 px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 sm:block">
                {isBn ? "বিজনেস লগইন" : "Business Login"}
              </button>
            )}
            {typeof onOpenPortalLogin === "function" && (
              <button type="button" onClick={onOpenPortalLogin} className="hidden rounded-md bg-emerald-700 px-2.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 sm:block">
                {isBn ? "পোর্টাল" : "Portal"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setLang(isBn ? "en" : "bn")}
              className="ml-auto shrink-0 rounded-md border border-slate-300 px-2.5 py-2 text-xs font-black text-slate-800 hover:bg-slate-100"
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
              className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-bold ${
                page === id ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-3 py-6 sm:px-4 md:space-y-8 md:py-8">
        {page === "home" && (
          <div className="space-y-6 md:space-y-8">
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:p-6">
              <div className="grid items-center gap-4 md:grid-cols-12 md:gap-6">
                <div className="space-y-3 md:col-span-8">
                  <span className="inline-block rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-black text-emerald-800">
                    {isBn ? "৭টি মূল খাত • ৩৫টি ইন্ডাস্ট্রি মডিউল" : "7 Core Sectors • 35 Industry Modules"}
                  </span>
                  <h1 className="text-2xl font-black leading-tight md:text-3xl">
                    {textPageHeading("সব ব্যবসার হিসাব, স্টক ও অপারেশন এক প্ল্যাটফর্মে", "Accounting, stock and operations in one platform")}
                  </h1>
                  <p className="max-w-3xl text-sm leading-6 text-slate-600">
                    {isBn
                      ? "নিরাপদ ডেটা আইসোলেশন, লেনদেন, ক্যাশবুক, ব্যাংক, লেজার, লাভ-ক্ষতি, ব্যালেন্স শিট এবং খাতভিত্তিক ড্যাশবোর্ড।"
                      : "Secure tenant isolation, transactions, cashbook, bank, ledger, P&L, balance sheet and industry dashboards."}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => navigate("solutions")} className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-black text-white hover:bg-slate-800">
                      {isBn ? "সমাধান দেখুন" : "Explore Solutions"}
                    </button>
                    <button type="button" onClick={() => navigate("demo-pricing")} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-black text-slate-800 hover:bg-slate-50">
                      {isBn ? "ডেমো ও প্যাকেজ" : "Demo & Pricing"}
                    </button>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center md:col-span-4">
                  <span className="mx-auto grid h-16 w-28 place-items-center rounded-lg border border-slate-200 bg-white">
                    <Logo src={logoSrc} className="h-14 w-auto max-w-24 object-contain" />
                  </span>
                  <p className="mt-3 text-xs font-bold text-slate-500">{isBn ? "ডেভেলপার ও সাপোর্ট" : "Developer & Support"}</p>
                  <p className="mt-1 text-sm font-black">{dev.name}</p>
                  <p className="mt-1 text-xs text-slate-600">{dev.phone}</p>
                </div>
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-black">{isBn ? "৭টি প্রধান ক্যাটাগরি" : "7 Main Categories"}</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {MAIN_CATEGORIES.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => { setSelectedCategory(category.id); navigate("solutions"); }}
                    className="rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-400 hover:shadow-sm"
                  >
                    <span className="text-[11px] font-black text-emerald-700">
                      {isBn ? `ক্যাটাগরি ০${category.order}` : `CATEGORY 0${category.order}`}
                    </span>
                    <h3 className="mt-1.5 text-sm font-black">{isBn ? category.titleBn : category.titleEn}</h3>
                    <p className="mt-1.5 text-xs leading-5 text-slate-600">{isBn ? category.descBn : category.descEn}</p>
                  </button>
                ))}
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
                <button key={module.slug} type="button" onClick={() => navigate("category", module.slug)} className="rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-sm">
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
                    {typeof onOpenTenantLogin === "function" && <button type="button" onClick={onOpenTenantLogin} className="rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-black text-white">{isBn ? "ডেমো বিজনেস লগইন" : "Demo Business Login"}</button>}
                    {typeof onOpenPortalLogin === "function" && <button type="button" onClick={onOpenPortalLogin} className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-black text-slate-800">{isBn ? "প্ল্যাটফর্ম পোর্টাল" : "Platform Portal"}</button>}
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
                  <button type="button" onClick={() => navigate("contact")} className="mt-4 w-full rounded-lg bg-slate-900 px-3 py-2.5 text-xs font-black text-white">{isBn ? "যোগাযোগ করুন" : "Contact Us"}</button>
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
                  <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-black text-white sm:col-span-2">{isBn ? "বার্তা পাঠান" : "Send Message"}</button>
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
