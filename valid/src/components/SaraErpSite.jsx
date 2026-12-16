import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Mail,
  MapPin,
  Menu,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import { DEVELOPER_INFO, INDUSTRY_MODULES, MAIN_CATEGORIES } from '../config/saraErpCatalog';

export default function SaraErpSite() {
  const [language, setLanguage] = useState('bn');
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState(MAIN_CATEGORIES[0].id);
  const [selectedModule, setSelectedModule] = useState(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const isBn = language === 'bn';

  const modulesByCategory = useMemo(
    () => Object.fromEntries(MAIN_CATEGORIES.map((category) => [
      category.id,
      INDUSTRY_MODULES.filter((module) => module.mainCategoryId === category.id),
    ])),
    [],
  );

  const goToCategory = (categoryId) => {
    setActiveCategory(categoryId);
    setMenuOpen(false);
    document.getElementById(categoryId)?.scrollIntoView({ behavior: 'smooth' });
  };

  const submitContact = (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const subject = encodeURIComponent(`SARA ERP inquiry: ${data.get('business') || ''}`);
    const body = encodeURIComponent(
      `Name: ${data.get('name') || ''}\nPhone: ${data.get('phone') || ''}\nBusiness: ${data.get('business') || ''}\nMessage: ${data.get('message') || ''}`,
    );
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
  };

  const developer = isBn ? DEVELOPER_INFO.bn : DEVELOPER_INFO.en;
  const activeCategoryData = MAIN_CATEGORIES.find((category) => category.id === activeCategory);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="flex items-center gap-3 text-left">
            {!logoFailed ? (
              <img
                src="/logos/sara-erp-logo.jpg"
                alt="SARA ERP"
                className="h-10 w-auto max-w-32 object-contain"
                onError={(event) => {
                  setLogoFailed(true);
                  event.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-700 text-sm font-black text-white">SARA</span>
            )}
            <span>
              <span className="block text-sm font-black text-emerald-900">SARA ERP</span>
              <span className="block text-[10px] font-bold text-slate-500">{isBn ? 'বহু-খাত ব্যবস্থাপনা' : 'Multi-industry management'}</span>
            </span>
          </button>

          <nav className="hidden items-center gap-6 md:flex" aria-label="Main navigation">
            <button type="button" onClick={() => document.getElementById('categories')?.scrollIntoView({ behavior: 'smooth' })} className="text-sm font-bold text-slate-600 hover:text-emerald-700">{isBn ? 'খাতসমূহ' : 'Industries'}</button>
            <button type="button" onClick={() => document.getElementById('modules')?.scrollIntoView({ behavior: 'smooth' })} className="text-sm font-bold text-slate-600 hover:text-emerald-700">{isBn ? 'মডিউল' : 'Modules'}</button>
            <button type="button" onClick={() => document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' })} className="text-sm font-bold text-slate-600 hover:text-emerald-700">{isBn ? 'প্যাকেজ' : 'Pricing'}</button>
            <button type="button" onClick={() => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' })} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-black text-white hover:bg-emerald-800">{isBn ? 'যোগাযোগ' : 'Contact'}</button>
          </nav>

          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setLanguage(isBn ? 'en' : 'bn')} className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-black text-slate-700 hover:border-emerald-600">
              {isBn ? 'EN' : 'বাং'}
            </button>
            <button type="button" onClick={() => setMenuOpen((open) => !open)} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-300 md:hidden" aria-label="Menu">
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
            {MAIN_CATEGORIES.map((category) => (
              <button key={category.id} type="button" onClick={() => goToCategory(category.id)} className="block w-full border-b border-slate-100 py-3 text-left text-sm font-bold text-slate-700">
                {isBn ? category.titleBn : category.titleEn}
              </button>
            ))}
          </div>
        )}
      </header>

      <main>
        <section className="relative overflow-hidden bg-slate-950 text-white">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(16,185,129,.24),_transparent_38%),radial-gradient(circle_at_bottom_left,_rgba(34,197,94,.12),_transparent_30%)]" />
          <div className="relative mx-auto grid min-h-[520px] max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.15fr_.85fr]">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-xs font-bold text-emerald-300">
                <ShieldCheck className="h-4 w-4" />
                {isBn ? 'নিরাপদ, ক্লাউডভিত্তিক ও মাল্টি-টেন্যান্ট ERP' : 'Secure, cloud-ready & multi-tenant ERP'}
              </span>
              <h1 className="mt-6 max-w-3xl text-4xl font-black leading-tight sm:text-6xl">
                {isBn ? 'আপনার ব্যবসার জন্য ৩৫টি ERP সলিউশন' : '35 ERP solutions for every growing business'}
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-8 text-slate-300 sm:text-lg">
                {isBn
                  ? 'এক প্ল্যাটফর্মে হিসাব, ইনভেন্টরি, বিক্রয়, কালেকশন, কর্মী ও রিপোর্ট — প্রতিটি খাতের প্রয়োজন অনুযায়ী সাজানো।'
                  : 'Accounting, inventory, sales, collections, staff and reports—configured for the way each industry operates.'}
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <button type="button" onClick={() => document.getElementById('categories')?.scrollIntoView({ behavior: 'smooth' })} className="flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-black text-slate-950 hover:bg-emerald-400">
                  {isBn ? 'সমাধান দেখুন' : 'Explore solutions'} <ArrowRight className="h-4 w-4" />
                </button>
                <a href={`tel:${DEVELOPER_INFO.bn.phone.split(',')[0].trim()}`} className="flex items-center gap-2 rounded-xl border border-slate-600 px-5 py-3 text-sm font-black text-white hover:border-emerald-400">
                  <Phone className="h-4 w-4" /> {DEVELOPER_INFO.bn.phone.split(',')[0].trim()}
                </a>
              </div>
            </div>
            <div className="rounded-3xl border border-white/10 bg-white/5 p-5 backdrop-blur sm:p-8">
              <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">{isBn ? 'কভারেজ' : 'Coverage'}</p>
              <div className="mt-6 grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-white p-5 text-slate-900"><strong className="text-3xl font-black text-emerald-700">35</strong><p className="mt-1 text-xs font-bold text-slate-500">{isBn ? 'ইন্ডাস্ট্রি মডিউল' : 'Industry modules'}</p></div>
                <div className="rounded-2xl bg-white p-5 text-slate-900"><strong className="text-3xl font-black text-emerald-700">7</strong><p className="mt-1 text-xs font-bold text-slate-500">{isBn ? 'মূল ক্যাটাগরি' : 'Main categories'}</p></div>
                <div className="col-span-2 rounded-2xl border border-emerald-400/20 bg-emerald-950/60 p-5">
                  <p className="text-sm font-bold">{isBn ? 'এখনও কাস্টমায়েজ করুন' : 'Still customizable'}</p>
                  <p className="mt-2 text-xs leading-6 text-slate-300">{isBn ? 'বিজনেস ওয়ার্কফ্লো, রোল এবং রিপোর্ট অনুযায়ী সেটআপ।' : 'Set up by business workflow, roles and reporting needs.'}</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="categories" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-black uppercase tracking-[0.18em] text-emerald-700">{isBn ? 'ক্যাটাগরি' : 'Categories'}</p>
            <h2 className="mt-2 text-3xl font-black text-slate-900">{isBn ? '৭টি মূল খাতে সমাধান' : 'Solutions across 7 core sectors'}</h2>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {MAIN_CATEGORIES.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => goToCategory(category.id)}
                className={`rounded-2xl border p-5 text-left transition ${activeCategory === category.id ? 'border-emerald-600 bg-emerald-50 shadow-lg' : 'border-slate-200 bg-white hover:border-emerald-300 hover:shadow-md'}`}
              >
                <span className="text-xs font-black text-emerald-700">{String(category.order).padStart(2, '0')}</span>
                <h3 className="mt-3 text-base font-black">{isBn ? category.titleBn : category.titleEn}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-500">{isBn ? category.descBn : category.descEn}</p>
              </button>
            ))}
          </div>
        </section>

        <section id="modules" className="border-y border-slate-200 bg-white py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-emerald-700">{isBn ? '৩৫টি মডিউল' : '35 Modules'}</p>
                <h2 className="mt-2 text-3xl font-black">{isBn ? 'আপনার খাত বেছে নিন' : 'Choose your industry'}</h2>
              </div>
              {activeCategoryData && <span className="rounded-full bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800">{isBn ? activeCategoryData.titleBn : activeCategoryData.titleEn}</span>}
            </div>

            <div className="mt-8 flex gap-2 overflow-x-auto pb-2">
              {MAIN_CATEGORIES.map((category) => (
                <button key={category.id} type="button" onClick={() => setActiveCategory(category.id)} className={`shrink-0 rounded-full px-4 py-2 text-xs font-black ${activeCategory === category.id ? 'bg-emerald-700 text-white' : 'border border-slate-200 bg-slate-50 text-slate-600'}`}>
                  {isBn ? category.titleBn : category.titleEn}
                </button>
              ))}
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {modulesByCategory[activeCategory]?.map((module) => (
                <button key={module.slug} type="button" onClick={() => setSelectedModule(module)} className="group rounded-2xl border border-slate-200 p-5 text-left transition hover:-translate-y-1 hover:border-emerald-400 hover:shadow-xl">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-emerald-100 text-xs font-black text-emerald-800">{String(module.number).padStart(2, '0')}</span>
                    <ChevronRight className="h-5 w-5 text-slate-300 transition group-hover:text-emerald-700" />
                  </div>
                  <h3 className="mt-4 text-lg font-black">{isBn ? module.titleBn : module.titleEn}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-500">{isBn ? module.summaryBn : module.summaryEn}</p>
                  <p className="mt-4 text-xs font-bold text-emerald-700">{module.demoLabel}</p>
                </button>
              ))}
            </div>
          </div>
        </section>

        {MAIN_CATEGORIES.map((category) => (
          <section key={category.id} id={category.id} className="border-b border-slate-100 py-14">
            <div className="mx-auto max-w-7xl px-4 sm:px-6">
              <div className="grid gap-8 lg:grid-cols-[.38fr_.62fr]">
                <div>
                  <span className="text-xs font-black text-emerald-700">{String(category.order).padStart(2, '0')} / 07</span>
                  <h2 className="mt-3 text-2xl font-black">{isBn ? category.titleBn : category.titleEn}</h2>
                  <p className="mt-3 text-sm leading-7 text-slate-500">{isBn ? category.descBn : category.descEn}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {modulesByCategory[category.id].map((module) => (
                    <button key={module.slug} type="button" onClick={() => setSelectedModule(module)} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-bold text-slate-700 hover:border-emerald-400">
                      <span>{isBn ? module.titleBn : module.titleEn}</span><ChevronRight className="h-4 w-4 text-emerald-600" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        ))}

        <section id="pricing" className="bg-slate-100 py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <h2 className="text-center text-3xl font-black">{isBn ? 'প্যাকেজ ও সেটআপ' : 'Packages & setup'}</h2>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {INDUSTRY_MODULES[0].pricing.map((tier, index) => (
                <article key={tier.tierEn} className={`rounded-2xl border p-6 ${index === 1 ? 'border-emerald-600 bg-emerald-950 text-white shadow-xl' : 'border-slate-200 bg-white'}`}>
                  <p className="text-sm font-black">{isBn ? tier.tierBn : tier.tierEn}</p>
                  <p className={`mt-4 text-2xl font-black ${index === 1 ? 'text-emerald-300' : 'text-emerald-700'}`}>{isBn ? tier.priceBn : tier.priceEn}</p>
                  <p className={`mt-3 text-sm ${index === 1 ? 'text-slate-300' : 'text-slate-500'}`}>{isBn ? tier.noteBn : tier.noteEn}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="contact" className="bg-emerald-950 py-16 text-white">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[.45fr_.55fr]">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-emerald-300">{isBn ? 'ডেমো ও কাস্টম সেটআপ' : 'Demo & custom setup'}</p>
              <h2 className="mt-3 text-3xl font-black">{isBn ? 'আপনার ব্যবসার জন্য কথা বলুন' : 'Talk about your business'}</h2>
              <div className="mt-7 space-y-4 text-sm text-slate-200">
                <p className="flex items-center gap-3"><Phone className="h-5 w-5 text-emerald-300" /> {developer.phone}</p>
                <p className="flex items-start gap-3"><MapPin className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" /> {developer.address}</p>
              </div>
            </div>
            <form onSubmit={submitContact} className="grid gap-3 rounded-2xl bg-white p-5 text-slate-900 sm:grid-cols-2">
              <input name="name" required placeholder={isBn ? 'আপনার নাম' : 'Your name'} className="rounded-lg border border-slate-300 px-4 py-3 text-sm" />
              <input name="phone" required placeholder={isBn ? 'ফোন নম্বর' : 'Phone number'} className="rounded-lg border border-slate-300 px-4 py-3 text-sm" />
              <input name="business" placeholder={isBn ? 'ব্যবসা/প্রতিষ্ঠান' : 'Business / organization'} className="rounded-lg border border-slate-300 px-4 py-3 text-sm sm:col-span-2" />
              <textarea name="message" rows="4" placeholder={isBn ? 'আপনার প্রয়োজন লিখুন' : 'Describe your requirements'} className="rounded-lg border border-slate-300 px-4 py-3 text-sm sm:col-span-2" />
              <button type="submit" className="flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-3 text-sm font-black text-white hover:bg-emerald-800 sm:col-span-2">
                <Mail className="h-4 w-4" /> {isBn ? 'অনুসন্ধান পাঠান' : 'Send inquiry'}
              </button>
            </form>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800 bg-slate-950 py-6 text-slate-400">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>© {new Date().getFullYear()} SARA ERP · {developer.name}</span>
          <span>{DEVELOPER_INFO.bn.phone}</span>
        </div>
      </footer>

      {selectedModule && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="module-title">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-black text-emerald-700">{String(selectedModule.number).padStart(2, '0')} · SARA ERP</p>
                <h2 id="module-title" className="mt-2 text-2xl font-black">{isBn ? selectedModule.titleBn : selectedModule.titleEn}</h2>
              </div>
              <button type="button" onClick={() => setSelectedModule(null)} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200" aria-label="Close"><X className="h-5 w-5" /></button>
            </div>
            <p className="mt-4 text-sm leading-7 text-slate-600">{isBn ? selectedModule.summaryBn : selectedModule.summaryEn}</p>
            <div className="mt-5 space-y-2">
              {(isBn ? selectedModule.featuresBn : selectedModule.featuresEn).map((feature) => (
                <p key={feature} className="flex gap-2 text-sm font-semibold text-slate-700"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> {feature}</p>
              ))}
            </div>
            <button type="button" onClick={() => { setSelectedModule(null); document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' }); }} className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-3 text-sm font-black text-white">
              {isBn ? 'ডেমো চাই' : 'Request demo'} <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
