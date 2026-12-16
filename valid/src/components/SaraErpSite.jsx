import React, { useMemo, useState } from "react";
import { DEVELOPER_INFO, INDUSTRY_MODULES, MAIN_CATEGORIES } from "../config/saraErpCatalog";

export default function SaraErpSite({
  logoSrc = "/logos/sara-erp-logo.jpg",
  onOpenPortalLogin,
  onOpenTenantLogin,
}) {
  const [lang, setLang] = useState("bn");
  const [route, setRoute] = useState({ page: "home", slug: null });
  const [selectedMainCat, setSelectedMainCat] = useState("all");
  const [demoQty, setDemoQty] = useState(10);
  const [demoRate, setDemoRate] = useState(1250);
  const [demoDiscount, setDemoDiscount] = useState(0);
  const [leadForm, setLeadForm] = useState({
    name: "",
    company: "",
    phone: "",
    email: "",
    message: "",
  });
  const [leadSubmitted, setLeadSubmitted] = useState(false);

  const dev = DEVELOPER_INFO[lang];

  const activeCategory = useMemo(() => {
    if (route.page !== "category" || !route.slug) return null;
    return INDUSTRY_MODULES.find((item) => item.slug === route.slug) || null;
  }, [route]);

  const filteredModules = useMemo(() => {
    if (selectedMainCat === "all") return INDUSTRY_MODULES;
    return INDUSTRY_MODULES.filter((module) => module.mainCategoryId === selectedMainCat);
  }, [selectedMainCat]);

  const demoTotal = Math.max(
    0,
    Number(demoQty || 0) * Number(demoRate || 0) - Number(demoDiscount || 0),
  );

  const handleLogoError = (event) => {
    if (event.currentTarget.src.endsWith("/logos/sara-erp-logo.jpg")) {
      event.currentTarget.src = "/logos/sara-erp-logo.png";
      return;
    }
    event.currentTarget.style.display = "none";
  };

  const goHome = () => setRoute({ page: "home", slug: null });
  const goCategory = (slug) => {
    setLeadSubmitted(false);
    setRoute({ page: "category", slug });
  };
  const goContact = () => {
    setLeadSubmitted(false);
    setRoute({ page: "contact", slug: null });
  };

  const handleLeadSubmit = (event) => {
    event.preventDefault();
    if (!leadForm.name.trim() || !leadForm.phone.trim()) return;
    setLeadSubmitted(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <button type="button" onClick={goHome} className="flex items-center gap-3 text-left">
            <img
              src={logoSrc}
              alt="SARA ERP Business Management"
              className="h-11 w-auto rounded object-contain"
              onError={handleLogoError}
            />
            <div>
              <div className="text-sm font-bold tracking-tight text-slate-900">
                SARA ERP BUSINESS MANAGEMENT
              </div>
              <div className="text-xs text-slate-500">
                {lang === "bn"
                  ? "মাল্টি-ইন্ডাস্ট্রি বিজনেস ম্যানেজমেন্ট প্ল্যাটফর্ম"
                  : "Multi-Industry Business Management Platform"}
              </div>
            </div>
          </button>

          <nav className="flex flex-wrap items-center gap-2 text-sm">
            <button
              type="button"
              onClick={goHome}
              className={`rounded-lg px-3 py-1.5 font-medium ${
                route.page === "home" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              {lang === "bn" ? "হোম পেজ" : "Home"}
            </button>
            <button
              type="button"
              onClick={goContact}
              className={`rounded-lg px-3 py-1.5 font-medium ${
                route.page === "contact" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              {lang === "bn" ? "যোগাযোগ" : "Contact"}
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === "bn" ? "en" : "bn")}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              {lang === "bn" ? "English" : "বাংলা"}
            </button>
            {typeof onOpenTenantLogin === "function" && (
              <button
                type="button"
                onClick={onOpenTenantLogin}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                {lang === "bn" ? "বিজনেস লগইন" : "Business Login"}
              </button>
            )}
            {typeof onOpenPortalLogin === "function" && (
              <button
                type="button"
                onClick={onOpenPortalLogin}
                className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                {lang === "bn" ? "পোর্টাল লগইন" : "Portal Login"}
              </button>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8">
        {route.page === "home" && (
          <div className="space-y-12">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-10">
              <div className="grid items-center gap-8 md:grid-cols-12">
                <div className="space-y-4 md:col-span-8">
                  <span className="inline-block rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                    {lang === "bn"
                      ? "৭টি মেইন ক্যাটাগরি • ৩৫টি খাতভিত্তিক সমাধান"
                      : "7 Core Categories • 35 Industry Modules"}
                  </span>
                  <h1 className="text-2xl font-bold leading-snug text-slate-900 md:text-4xl">
                    {lang === "bn"
                      ? "সব ব্যবসার হিসাব, স্টক ও অপারেশন এক প্ল্যাটফর্মে"
                      : "All-in-One Business Accounting, Stock & Operations"}
                  </h1>
                  <p className="text-sm leading-relaxed text-slate-600 md:text-base">
                    {lang === "bn"
                      ? "SARA ERP Business Management প্রতিটি প্রতিষ্ঠানের নিরাপদ ডেটা আইসোলেশনসহ লেনদেন, ক্যাশবুক, ব্যাংক, লেজার, লাভ-ক্ষতি, ব্যালেন্স শিট এবং খাতভিত্তিক ড্যাশবোর্ড ও ডেমো সুবিধা দেয়।"
                      : "SARA ERP Business Management delivers isolated company data, journals, cashbook, bank, ledger, P&L, balance sheet, and industry-ready workflows."}
                  </p>
                  <div className="flex flex-wrap gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => goCategory(INDUSTRY_MODULES[0].slug)}
                      className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                    >
                      {lang === "bn" ? "ক্যাটাগরি ও ডেমো দেখুন" : "Explore Categories & Demo"}
                    </button>
                    <button
                      type="button"
                      onClick={goContact}
                      className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      {lang === "bn" ? "যোগাযোগ করুন" : "Contact Us"}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center rounded-xl border border-slate-100 bg-slate-50 p-6 text-center md:col-span-4">
                  <img
                    src={logoSrc}
                    alt="SARA ERP Logo"
                    className="mb-3 h-20 w-auto object-contain"
                    onError={handleLogoError}
                  />
                  <div className="text-xs font-medium text-slate-600">
                    {lang === "bn" ? "ডেভেলপার ও সাপোর্ট" : "Developer & Support"}
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900">{dev.name}</div>
                  <div className="mt-1 text-xs text-slate-600">{dev.phone}</div>
                  <div className="mt-1 text-xs text-slate-500">{dev.address}</div>
                </div>
              </div>
            </section>

            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {lang === "bn" ? "৭টি প্রধান ক্যাটাগরি" : "7 Main Categories"}
                  </h2>
                  <p className="text-sm text-slate-600">
                    {lang === "bn"
                      ? "যেকোনো ক্যাটাগরি নির্বাচন করে সংশ্লিষ্ট ৩৫টি খাতের পেজ দেখুন"
                      : "Select a main category to filter the 35 industry solutions"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMainCat("all")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    selectedMainCat === "all"
                      ? "bg-emerald-700 text-white"
                      : "border border-slate-300 bg-white text-slate-700"
                  }`}
                >
                  {lang === "bn" ? "সব ৩৫টি ক্যাটাগরি" : "All 35 Categories"}
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {MAIN_CATEGORIES.map((category) => {
                  const active = selectedMainCat === category.id;
                  return (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() => setSelectedMainCat(category.id)}
                      className={`rounded-xl border p-4 text-left transition ${
                        active
                          ? "border-emerald-700 bg-emerald-50/40 ring-1 ring-emerald-700"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="text-xs font-bold text-emerald-700">
                        {lang === "bn" ? `ক্যাটাগরি ০${category.order}` : `CATEGORY 0${category.order}`}
                      </div>
                      <div className="mt-1 text-sm font-bold text-slate-900">
                        {lang === "bn" ? category.titleBn : category.titleEn}
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        {lang === "bn" ? category.descBn : category.descEn}
                      </p>
                      <div className="mt-3 text-[11px] font-medium text-slate-500">
                        Demo: {category.demoLabel}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-4">
              <h2 className="text-xl font-bold text-slate-900">
                {lang === "bn"
                  ? `খাতভিত্তিক পেজসমূহ (${filteredModules.length}টি)`
                  : `Industry Pages (${filteredModules.length})`}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredModules.map((module) => (
                  <div
                    key={module.slug}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>#{module.number}</span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                          {module.demoLabel}
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-bold text-slate-900">
                        {lang === "bn" ? module.titleBn : module.titleEn}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        {lang === "bn" ? module.summaryBn : module.summaryEn}
                      </p>
                    </div>
                    <div className="mt-4 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => goCategory(module.slug)}
                        className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        {lang === "bn" ? "ক্যাটাগরি পেজ ও ডেমো খুলুন" : "Open Category & Demo"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {route.page === "category" && activeCategory && (
          <div className="space-y-6">
            <button
              type="button"
              onClick={goHome}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              ← {lang === "bn" ? "হোম পেজে ফিরুন" : "Back to Home"}
            </button>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="grid gap-6 md:grid-cols-12">
                <div className="flex items-center justify-center rounded-xl bg-slate-100 p-6 md:col-span-5">
                  <img
                    src={logoSrc}
                    alt={lang === "bn" ? activeCategory.imageAltBn : activeCategory.imageAltEn}
                    className="h-28 w-auto object-contain"
                    onError={handleLogoError}
                  />
                </div>
                <div className="space-y-2 md:col-span-7">
                  <div className="text-xs font-bold text-emerald-700">
                    {lang === "bn" ? "১. পরিচিতি ও প্রিভিউ" : "1. Overview & Preview"}
                  </div>
                  <h1 className="text-2xl font-bold text-slate-900">
                    {lang === "bn" ? activeCategory.titleBn : activeCategory.titleEn}
                  </h1>
                  <p className="text-sm leading-relaxed text-slate-600">
                    {lang === "bn" ? activeCategory.summaryBn : activeCategory.summaryEn}
                  </p>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                {lang === "bn" ? "২. বিস্তারিত ফিচার" : "2. Key Features"}
              </h2>
              <ul className="mt-3 grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
                {(lang === "bn" ? activeCategory.featuresBn : activeCategory.featuresEn).map((feature) => (
                  <li key={feature} className="rounded-lg bg-slate-50 px-3 py-2">• {feature}</li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                {lang === "bn" ? "৩. Software Dashboard Preview" : "3. Software Dashboard Preview"}
              </h2>
              <div className="mt-3 grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-xs text-slate-500">{lang === "bn" ? "আজকের লেনদেন" : "Today's Activity"}</div>
                  <div className="mt-1 text-lg font-bold text-slate-900">{activeCategory.demoLabel}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-xs text-slate-500">{lang === "bn" ? "স্টক ও লেজার স্ট্যাটাস" : "Stock & Ledger"}</div>
                  <div className="mt-1 text-lg font-bold text-emerald-700">
                    {lang === "bn" ? "সক্রিয় ও সিঙ্কড" : "Active & Synced"}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-xs text-slate-500">{lang === "bn" ? "ডেটা আইসোলেশন" : "Tenant Isolation"}</div>
                  <div className="mt-1 text-lg font-bold text-slate-900">100% Isolated</div>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                {lang === "bn" ? "৪. Live Interactive Demo" : "4. Live Interactive Demo"}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {lang === "bn"
                  ? "ডামি হিসাব ক্যালকুলেটর (কোনো লাইভ ডাটাবেস পরিবর্তন হয় না)"
                  : "Sample calculation preview (no live database mutation)"}
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-4">
                <label className="text-xs font-medium text-slate-700">
                  {lang === "bn" ? "পরিমাণ / ইউনিট" : "Quantity"}
                  <input type="number" value={demoQty} onChange={(event) => setDemoQty(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  {lang === "bn" ? "হার (টাকা)" : "Rate"}
                  <input type="number" value={demoRate} onChange={(event) => setDemoRate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  {lang === "bn" ? "ডিসকাউন্ট" : "Discount"}
                  <input type="number" value={demoDiscount} onChange={(event) => setDemoDiscount(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <div className="flex flex-col justify-center rounded-xl bg-emerald-50 p-3">
                  <span className="text-xs text-emerald-800">{lang === "bn" ? "মোট হিসাব" : "Calculated Total"}</span>
                  <span className="text-lg font-bold text-emerald-900">৳ {demoTotal.toLocaleString()}</span>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                {lang === "bn" ? "৫. Demo Login" : "5. Demo Login"}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {lang === "bn" ? "ডেমো পরিবেশে লগইন করে ওয়ার্কফ্লো যাচাই করুন।" : "Access the demo environment to inspect sample workflows."}
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                <button type="button" onClick={() => (typeof onOpenTenantLogin === "function" ? onOpenTenantLogin() : goContact())} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800">
                  {lang === "bn" ? "ডেমো বিজনেস লগইন" : "Demo Business Login"}
                </button>
                <button type="button" onClick={() => (typeof onOpenPortalLogin === "function" ? onOpenPortalLogin() : goContact())} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                  {lang === "bn" ? "প্ল্যাটফর্ম পোর্টাল লগইন" : "Platform Portal Login"}
                </button>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                {lang === "bn" ? "৬. Pricing & Subscription" : "6. Pricing & Subscription"}
              </h2>
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                {activeCategory.pricing.map((plan) => (
                  <div key={plan.tierEn} className="rounded-xl border border-slate-200 p-4">
                    <div className="text-sm font-bold text-slate-900">{lang === "bn" ? plan.tierBn : plan.tierEn}</div>
                    <div className="mt-1 text-base font-bold text-emerald-700">{lang === "bn" ? plan.priceBn : plan.priceEn}</div>
                    <p className="mt-2 text-xs text-slate-600">{lang === "bn" ? plan.noteBn : plan.noteEn}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                {lang === "bn" ? "৭. Contact / Get Started" : "7. Contact / Get Started"}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {lang === "bn"
                  ? `${activeCategory.titleBn} চালু করতে নিচে তথ্য দিন বা সরাসরি কল করুন (${dev.phone})।`
                  : `Submit your details to get started with ${activeCategory.titleEn} or call ${dev.phone}.`}
              </p>
              <div className="mt-4">
                <button type="button" onClick={goContact} className="rounded-lg bg-emerald-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800">
                  {lang === "bn" ? "Get Started / যোগাযোগ ফর্ম খুলুন" : "Open Get Started / Contact Form"}
                </button>
              </div>
            </section>
          </div>
        )}

        {route.page === "contact" && (
          <div className="grid gap-6 md:grid-cols-12">
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:col-span-7">
              <h1 className="text-xl font-bold text-slate-900">
                {lang === "bn" ? "যোগাযোগ ও ডেমো অনুরোধ" : "Contact & Demo Request"}
              </h1>
              {leadSubmitted ? (
                <div className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
                  {lang === "bn"
                    ? "ধন্যবাদ! আপনার বার্তাটি নোট করা হয়েছে। দ্রুত যোগাযোগ করা হবে।"
                    : "Thank you! Your inquiry has been noted for follow-up."}
                </div>
              ) : (
                <form onSubmit={handleLeadSubmit} className="space-y-3">
                  <input type="text" required placeholder={lang === "bn" ? "আপনার নাম *" : "Your Name *"} value={leadForm.name} onChange={(event) => setLeadForm({ ...leadForm, name: event.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <input type="text" placeholder={lang === "bn" ? "প্রতিষ্ঠানের নাম" : "Company Name"} value={leadForm.company} onChange={(event) => setLeadForm({ ...leadForm, company: event.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <input type="tel" required placeholder={lang === "bn" ? "মোবাইল নম্বর *" : "Phone Number *"} value={leadForm.phone} onChange={(event) => setLeadForm({ ...leadForm, phone: event.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <input type="email" placeholder={lang === "bn" ? "ইমেইল (ঐচ্ছিক)" : "Email (Optional)"} value={leadForm.email} onChange={(event) => setLeadForm({ ...leadForm, email: event.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <textarea rows={3} placeholder={lang === "bn" ? "কোন ক্যাটাগরি বা কী প্রয়োজন তা লিখুন..." : "Write your category or requirement..."} value={leadForm.message} onChange={(event) => setLeadForm({ ...leadForm, message: event.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <button type="submit" className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800">
                    {lang === "bn" ? "বার্তা পাঠান" : "Send Message"}
                  </button>
                </form>
              )}
            </div>

            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:col-span-5">
              <img src={logoSrc} alt="SARA ERP" className="h-14 w-auto object-contain" onError={handleLogoError} />
              <h2 className="text-lg font-bold text-slate-900">{lang === "bn" ? "ডেভেলপার পরিচিতি" : "Developer Profile"}</h2>
              <div className="text-sm text-slate-800"><strong>{lang === "bn" ? "নাম:" : "Name:"}</strong> {dev.name}</div>
              <div className="text-sm text-slate-800"><strong>{lang === "bn" ? "মোবাইল:" : "Phone:"}</strong> {dev.phone}</div>
              <div className="text-sm text-slate-800"><strong>{lang === "bn" ? "ঠিকানা:" : "Address:"}</strong> {dev.address}</div>
            </div>
          </div>
        )}
      </main>

      <footer className="mt-12 border-t border-slate-200 bg-white py-6 text-xs text-slate-600">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-2 px-4 sm:flex-row sm:items-center">
          <div><strong>{DEVELOPER_INFO.bn.name}</strong> ({DEVELOPER_INFO.en.name}) — {DEVELOPER_INFO.bn.address}</div>
          <div>{DEVELOPER_INFO.bn.phone} | SARA ERP Business Management</div>
        </div>
      </footer>
    </div>
  );
}
