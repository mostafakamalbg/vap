import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  TrendingUp,
  Award,
  Truck,
  Phone,
  MapPin,
  Package,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  FileText,
  CheckCircle2,
  Leaf
} from 'lucide-react';
import { useAgro } from '../../context/AgroContext';
import { useUiPreferences } from '../../context/UiPreferencesContext';
import { toBn } from '../../utils/bengali';
import { HEAD_OFFICE_ADDRESS, HOTLINE_ADDRESS, HOTLINE_NUMBER } from '../../../shared/companyContact';
import FarmerOpinions from './FarmerOpinions';

const heroSlides = [
  {
    image: '/hero-crops/submitted-corn.jpeg',
    alt: 'দিগন্তজোড়া ভুট্টাক্ষেত',
    title: 'ভুট্টার মাঠে সম্ভাবনার ফসল',
    detail: 'সুস্থ গাছ ও ভালো ফলনে কৃষকের পাশে'
  },
  {
    image: '/hero-crops/submitted-rice-harvest.jpeg',
    alt: 'ধান কাটছেন বাংলাদেশের কৃষকেরা',
    title: 'ধানের মাঠে কৃষকের পরিশ্রম',
    detail: 'ফসলের প্রতিটি ধাপে কৃষকের পাশে'
  },
  {
    image: '/hero-crops/submitted-potatoes.jpeg',
    alt: 'গাছ থেকে তোলা তাজা আলু',
    title: 'আলুর ভালো ফলনে যত্ন ও পরিচর্যা',
    detail: 'মাটির ফসল ঘরে তুলতে সঠিক সুরক্ষা জরুরি'
  },
  {
    image: '/hero-crops/submitted-eggplant.jpeg',
    alt: 'গাছে ঝুলছে বেগুনের ফলন',
    title: 'বেগুনের সতেজ ফলন',
    detail: 'সবজি ক্ষেতের পরিচর্যায় কৃষকের নির্ভরযোগ্য সঙ্গী'
  },
  {
    image: '/hero-crops/submitted-leafy-crops.jpeg',
    alt: 'সারিবদ্ধ সবুজ শাকসবজির ক্ষেত',
    title: 'সবুজ ফসলে ভরে উঠুক বাংলার মাঠ',
    detail: 'সুস্থ ফসলের জন্য চাই যত্নশীল পরিচর্যা'
  },
  {
    image: '/hero-crops/submitted-vegetable-field.jpeg',
    alt: 'সকালের আলোয় সবজির ক্ষেত',
    title: 'সবজির ক্ষেতে নতুন দিনের সম্ভাবনা',
    detail: 'কৃষির প্রতিটি মৌসুমে পাশে আছি'
  },
  {
    image: '/hero-crops/submitted-harvest-cart.jpeg',
    alt: 'গরুর গাড়িতে ফসল নিয়ে ফিরছেন কৃষক',
    title: 'ফসলের ঘরে ফেরা, কৃষকের মুখে হাসি',
    detail: 'কৃষকের পরিশ্রম ও সাফল্যের পাশে আমরা'
  },
  {
    image: '/hero-crops/submitted-farmer-field.jpeg',
    alt: 'ফুলে ভরা ক্ষেতে কাজ করছেন একজন কৃষক',
    title: 'কৃষকের শ্রমেই মাঠ ভরে ওঠে সবুজে',
    detail: 'কৃষকের সমৃদ্ধি ও নিরাপদ ফসল সুরক্ষায় নির্ভরযোগ্য নাম'
  },
  {
    image: '/hero-crops/submitted-tomatoes.jpeg',
    alt: 'গাছে পাকা লাল টমেটো',
    title: 'সতেজ ফসল, সমৃদ্ধ কৃষক',
    detail: 'ফসলের প্রতিটি ধাপে যত্নশীল পরিচর্যা'
  }
];

export default function Home({ onNavigate }) {
  const { products } = useAgro();
  const { t } = useUiPreferences();
  const [activeSlide, setActiveSlide] = useState(0);
  const [publicDashboard, setPublicDashboard] = useState(null);
  const [dashboardError, setDashboardError] = useState('');
  const featured = products;

  useEffect(() => {
    let cancelled = false;
    const loadDashboard = async () => {
      try {
        const response = await fetch('/api/public-dashboard', { cache: 'no-store' });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'লাইভ ড্যাশবোর্ড ডেটা লোড করা যায়নি।');
        if (!cancelled) {
          setPublicDashboard(result);
          setDashboardError('');
        }
      } catch (error) {
        if (!cancelled) setDashboardError(error.message);
      }
    };
    const recordVisit = async () => {
      let visitorId = '';
      try {
        visitorId = localStorage.getItem('vap_public_visitor_id_v1') || '';
        if (!visitorId) {
          visitorId = globalThis.crypto?.randomUUID?.()
            || `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
          localStorage.setItem('vap_public_visitor_id_v1', visitorId);
        }
      } catch {
        visitorId = `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
      }
      const response = await fetch('/api/public-dashboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'ভিজিট রেকর্ড করা যায়নি।');
    };
    recordVisit().then(loadDashboard).catch((error) => {
      if (!cancelled) setDashboardError(error.message);
      loadDashboard();
    });
    const timer = window.setInterval(loadDashboard, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % heroSlides.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [activeSlide]);

  return (
    <div className="space-y-16 pb-16">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-emerald-900 via-emerald-800 to-green-900 text-white py-10 sm:py-20 px-3 sm:px-6 lg:px-8">
        <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:16px_16px]"></div>
        
        <div className="max-w-7xl mx-auto relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-7 sm:gap-12 items-center">
          <div className="lg:col-span-7 space-y-4 sm:space-y-6">
            <div className="relative left-1/2 h-64 w-screen max-w-none -translate-x-1/2 overflow-hidden border-y border-white/30 bg-emerald-950 shadow-2xl sm:left-auto sm:h-96 sm:w-full sm:translate-x-0 sm:rounded-2xl sm:border">
              {heroSlides.map((slide, index) => (
                <div
                  key={slide.image}
                  className={`absolute inset-0 transition-opacity duration-700 ${activeSlide === index ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
                  aria-hidden={activeSlide !== index}
                >
                  <img src={slide.image} alt={slide.alt} loading={index === activeSlide ? 'eager' : 'lazy'} decoding="async" className="h-full w-full object-cover object-center" />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#0b3b2e]/90 via-[#0b3b2e]/65 to-[#0b3b2e]/30" />
                  <div className="absolute bottom-8 left-4 right-3 text-white sm:bottom-9 sm:left-6">
                    <p className="text-sm font-black sm:text-lg">{slide.title}</p>
                    <p className="mt-1 text-[10px] text-emerald-50 sm:text-xs">{slide.detail}</p>
                  </div>
                </div>
              ))}
              <button
                type="button"
                aria-label="আগের স্লাইড"
                onClick={() => setActiveSlide((current) => (current - 1 + heroSlides.length) % heroSlides.length)}
                className="absolute left-3 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/60 bg-emerald-950/60 text-white shadow-lg transition hover:bg-emerald-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:left-4 sm:h-11 sm:w-11"
              >
                <ChevronLeft className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="পরের স্লাইড"
                onClick={() => setActiveSlide((current) => (current + 1) % heroSlides.length)}
                className="absolute right-3 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/60 bg-emerald-950/60 text-white shadow-lg transition hover:bg-emerald-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:right-4 sm:h-11 sm:w-11"
              >
                <ChevronRight className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
              </button>
              <div className="absolute bottom-3 left-4 flex gap-1.5 sm:left-6">
                {heroSlides.map((slide, index) => (
                  <button
                    key={slide.image}
                    type="button"
                    aria-label={`${index + 1} নম্বর স্লাইড দেখুন`}
                    aria-pressed={activeSlide === index}
                    onClick={() => setActiveSlide(index)}
                    className={`h-1.5 rounded-full transition-all ${activeSlide === index ? 'w-6 bg-amber-400' : 'w-2 bg-white/70'}`}
                  />
                ))}
              </div>
            </div>

            <div className="inline-flex items-center gap-2 bg-emerald-800/80 border border-emerald-600/50 px-3.5 py-1.5 rounded-full text-xs font-semibold text-emerald-200">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>কৃষকের সমৃদ্ধি ও নিরাপদ ফসল সুরক্ষায় নির্ভরযোগ্য নাম</span>
            </div>

            <h1 className="home-company-heading flex flex-col items-start gap-2 font-black tracking-tight">
              <span className="home-company-line">
                <img src="/logos/valid-logo.png" alt="" className="brand-logo-image" />
                <span>{t('brand.first')}</span>
              </span>
              <span className="home-company-line text-emerald-300">
                <img src="/logos/mahananda-logo-transparent.png" alt="" className="brand-logo-image" />
                <span>{t('brand.second')}</span>
              </span>
            </h1>

            <p className="text-base sm:text-lg text-emerald-100/90 leading-relaxed max-w-2xl">
              উন্নত মানের কীটনাশক, ছত্রাকনাশক, সার ও ফলনবর্ধক বায়ো-স্টিমুল্যান্ট সরবরাহকারী।
              নিশিন্দারা, বগুড়া কেন্দ্র হতে সমগ্র দেশের ডিলার ও কৃষকদের সেবায় আমরা নিবেদিত।
            </p>

            {/* Quick Contact & Action Buttons */}
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                onClick={() => onNavigate('new-invoice')}
                className="flex items-center gap-2 bg-white text-emerald-900 hover:bg-emerald-50 px-6 py-3 rounded-xl font-black text-sm shadow-xl hover:shadow-2xl transition transform hover:-translate-y-0.5"
              >
                <FileText className="w-4 h-4 text-emerald-700" />
                <span>বিক্রয় ইনভয়েস তৈরি করুন</span>
              </button>

              <button
                onClick={() => onNavigate('website-products')}
                className="flex items-center gap-2 bg-emerald-700/80 hover:bg-emerald-700 border border-emerald-500 text-white px-6 py-3 rounded-xl font-bold text-sm transition"
              >
                <Package className="w-4 h-4" />
                <span>অনুমোদিত {products.length}টি পণ্য ক্যাটালগ</span>
              </button>

              <a
                href={`tel:${HOTLINE_NUMBER}`}
                className="flex items-center gap-2 bg-amber-500 hover:bg-amber-600 text-slate-900 px-5 py-3 rounded-xl font-extrabold text-sm shadow transition"
              >
                <Phone className="w-4 h-4" />
                <span>{toBn(HOTLINE_NUMBER)}</span>
              </a>
            </div>

            {/* Quick Highlights */}
            <div className="grid grid-cols-3 gap-4 pt-6 border-t border-emerald-700/50 text-xs">
              <div>
                <p className="font-extrabold text-white text-lg sm:text-xl">{products.length}+</p>
                <p className="text-emerald-200">রেজিস্টার্ড পণ্য সম্ভার</p>
              </div>
              <div>
                <p className="font-extrabold text-white text-lg sm:text-xl">১০০%</p>
                <p className="text-emerald-200">মান নিয়ন্ত্রিত উৎপাদন</p>
              </div>
              <div>
                <p className="font-extrabold text-white text-lg sm:text-xl">২৪/৭</p>
                <p className="text-emerald-200">বগুড়া ডিস্ট্রিবিউশন ডিপো</p>
              </div>
            </div>
          </div>

          {/* Right Hero Card / Quick Specs */}
          <div className="lg:col-span-5">
            <div className="bg-white/10 backdrop-blur-md border border-white/20 p-6 sm:p-8 rounded-2xl shadow-2xl text-white space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
                  <Leaf className="w-6 h-6 text-emerald-300" />
                </div>
                <div>
                  <h3 className="font-bold text-lg leading-tight">ডিস্ট্রিবিউশন ও প্রধান কার্যালয়</h3>
                  <p className="text-xs text-emerald-200">{HEAD_OFFICE_ADDRESS}</p>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">কীটনাশক গ্রুপ:</strong> মহাথ্রিন ১০ ইসি, মেট্রোফস ৪৮ ইসি, রেনজিট ৫৫ ইসি, মহাপ্রিড ২০এস এল, রিবোটিন ১.৮ ইসি ইত্যাদি।
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">ছত্রাকনাশক গ্রুপ:</strong> রিফাজিম ৫০ ডব্লিউপি, নেটজেব ৮০ ডব্লিউপি, রেন্টাজল ২৫০ ইসি, স্টার টপ ৩২.৫ ইসি।
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">সার ও অনুখাদ্য:</strong> ফরমেট জিংক ৩৬%, ভলিয়াম বোরন ১৭%, মহাকা জিংক, মহা ম্যাগ, জামপা পটাশ।
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">ফলন বর্ধক পিজিআর:</strong> নিউ সুপার ফলন প্লাস, এম-রুট ও মহা বাড়ন্ত ট্যাবলেট।
                  </span>
                </div>
              </div>

              <div className="pt-2">
                <button
                  onClick={() => onNavigate('inventory')}
                  className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-bold rounded-lg text-xs transition text-center shadow"
                >
                  ডিপো স্টক ও ইনভেন্টরি দেখুন →
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4 Feature Highlights */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition">
            <div className="w-12 h-12 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center mb-4">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-800 text-base mb-1">গুণগত মানের নিশ্চয়তা</h3>
            <p className="text-slate-500 text-xs leading-relaxed">
              উন্নত ল্যাব টেস্ট ও আন্তর্জাতিক প্রযুক্তিতে প্রক্রিয়াজাত রাসায়নিক ফর্মুলেশন।
            </p>
          </div>

          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition">
            <div className="w-12 h-12 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center mb-4">
              <Truck className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-800 text-base mb-1">দ্রুত চালান সরবরাহ</h3>
            <p className="text-slate-500 text-xs leading-relaxed">
              বগুড়া ডিপো হতে দেশের যেকোনো প্রান্তে ডিলারদের নিকট দ্রুততম সময়ে মালামাল পৌঁছানো।
            </p>
          </div>

          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition">
            <div className="w-12 h-12 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center mb-4">
              <Award className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-800 text-base mb-1">কৃষকের শতভাগ আস্থা</h3>
            <p className="text-slate-500 text-xs leading-relaxed">
              মাজরা, পোকা, ছত্রাক দমন এবং আলুর নাবি ধসা প্রতিরোধে সর্বোচ্চ কার্যকর ফলাফল।
            </p>
          </div>

          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition">
            <div className="w-12 h-12 rounded-lg bg-purple-50 text-purple-700 flex items-center justify-center mb-4">
              <TrendingUp className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-800 text-base mb-1">ডিলার কমিশন ও সুযোগ</h3>
            <p className="text-slate-500 text-xs leading-relaxed">
              আকর্ষণীয় ডিলার কমিশন, অফার প্যাক এবং ডেমেজ পণ্যের সহজ ও ঝামেলামুক্ত সমন্বয়।
            </p>
          </div>
        </div>
      </section>

      {/* Featured Products Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-3 border-b border-slate-200 pb-4">
          <div>
            <span className="text-emerald-700 font-bold text-xs uppercase tracking-wider">
              ভ্যালিড ও মহানন্দা এগ্রো
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-800 mt-1">
              প্রধান জনপ্রিয় পণ্যসমূহ
            </h2>
          </div>
          <button
            onClick={() => onNavigate('website-products')}
            className="flex items-center gap-1.5 text-emerald-700 hover:text-emerald-800 font-bold text-sm"
          >
            <span>সকল {products.length}টি পণ্য দেখুন</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {featured.map((prod) => (
            <div
              key={prod.id}
              className="bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-lg transition flex flex-col justify-between p-5 group"
            >
              <div>
                <div className="flex justify-between items-start gap-2 mb-2">
                  <span className="bg-emerald-50 text-emerald-800 text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-emerald-200">
                    {prod.category}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {prod.variants.length} টি প্যাক সাইজ
                  </span>
                </div>

                <h3 className="text-lg font-bold text-slate-800 group-hover:text-emerald-700 transition">
                  {prod.name}
                </h3>
                <p className="text-xs font-medium text-emerald-800 mt-0.5">{prod.generic}</p>
                <p className="text-xs text-slate-500 mt-2 line-clamp-2 leading-relaxed">
                  {prod.description}
                </p>

                {/* Available Pack sizes */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-1.5">
                  {prod.variants.map((v) => (
                    <span
                      key={v.sku}
                      className="bg-slate-50 border border-slate-200 text-slate-700 text-[11px] px-2 py-0.5 rounded font-medium"
                    >
                      {v.size} × {v.packPerBox}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase">টিপি প্রারম্ভিক</span>
                  <p className="text-sm font-black text-slate-800 font-mono">
                    ৳{prod.variants[0]?.tp} - ৳{prod.variants[prod.variants.length - 1]?.tp}
                  </p>
                </div>
                <button
                  onClick={() => onNavigate('website-products')}
                  className="bg-emerald-50 group-hover:bg-emerald-700 group-hover:text-white text-emerald-800 px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1"
                >
                  <span>পণ্য দেখুন</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl space-y-5 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">পণ্য বিভাগ</span>
            <h2 className="mt-1 text-2xl font-black text-slate-900">জনপ্রিয় ক্যাটাগরি</h2>
          </div>
          <button type="button" onClick={() => onNavigate('website-products')} className="text-sm font-bold text-emerald-700 hover:text-emerald-900">
            আরও ক্যাটাগরি দেখুন &gt;
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ['pesticide', 'কীটনাশক', '/hero-crops/potatoes.jpg'],
            ['fungicide', 'ছত্রাকনাশক', '/hero-crops/submitted-eggplant.jpeg'],
            ['herbicide', 'আগাছানাশক', '/hero-crops/green-fields.jpg'],
            ['fertilizer', 'সার', '/hero-crops/farmer-seedlings.jpg'],
            ['pgr', 'পিজিআর', '/hero-crops/submitted-corn.jpeg'],
            ['bio', 'জৈব বালাইনাশক', '/hero-crops/rice-fields.jpg'],
            ['seeds', 'বীজ অনুখাদ্য', '/hero-crops/beans.jpg'],
            ['nematicide', 'নেমাটোডানাশক', '/hero-crops/submitted-potatoes.jpeg'],
            ['miticide', 'মাকড়নাশক', '/hero-crops/submitted-tomatoes.jpeg'],
            ['rodenticide', 'ইঁদুরনাশক', '/hero-crops/submitted-rice-harvest.jpeg'],
            ['bactericide', 'ব্যাকটেরিয়ানাশক', '/hero-crops/mustard-field.webp']
          ].map(([category, label, image]) => (
            <button key={category} type="button" onClick={() => onNavigate('website-products', category)} className="group relative h-36 overflow-hidden rounded-xl border border-slate-200 bg-slate-900 text-left shadow-sm">
              <img src={image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-80 transition duration-300 group-hover:scale-105 group-hover:opacity-95" />
              <span className="absolute inset-0 bg-gradient-to-t from-[#0b3b2e]/90 via-[#0b3b2e]/45 to-[#0b3b2e]/15" />
              <span className="absolute bottom-3 left-3 right-2 text-sm font-black text-white">{label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl space-y-5 px-4 sm:px-6 lg:px-8">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">সংগঠন ও মাঠপর্যায়</span>
          <h2 className="mt-1 text-2xl font-black text-slate-900">লাইভ কার্যক্রম বোর্ড</h2>
        </div>
        {dashboardError && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-xs font-semibold text-amber-800">{dashboardError}</p>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['কোম্পানির ইমপ্লয়ী', publicDashboard?.organization?.employees],
            ['অফিসার', publicDashboard?.organization?.officers],
            ['ডিলার', publicDashboard?.organization?.dealers],
            ['লজিস্টিক অফিস / অফিসার', publicDashboard?.organization?.logisticOfficers]
          ].map(([label, count]) => (
            <div key={label} className="rounded-xl border border-emerald-100 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500">{label}</p>
              <p className="mt-1 text-2xl font-black text-emerald-800">{toBn(Number.isFinite(Number(count)) ? Number(count) : 0)}</p>
            </div>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-[0.7fr_1.3fr]">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            {[
              ['কাস্টমার ভিজিট', publicDashboard?.engagement?.customerVisits],
              ['কৃষক এনগেজমেন্ট', publicDashboard?.engagement?.engagedFarmers]
            ].map(([label, count]) => (
              <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="text-xs font-semibold text-slate-500">{label}</p>
                <p className="mt-1 text-2xl font-black text-slate-900">{toBn(Number.isFinite(Number(count)) ? Number(count) : 0)}</p>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="font-bold text-slate-800">জেলাভিত্তিক কৃষক এনগেজমেন্ট</h3>
            <div className="mt-3 space-y-2">
              {(publicDashboard?.engagement?.districts || []).map((district) => (
                <div key={district.district} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                  <span className="font-semibold text-slate-700">{district.district}</span>
                  <span className="text-xs text-emerald-800">{toBn(district.count)} জন{district.farmers?.length ? ` • ${district.farmers.join(', ')}` : ''}</span>
                </div>
              ))}
              {(!publicDashboard?.engagement?.districts || publicDashboard.engagement.districts.length === 0) && (
                <p className="text-sm text-slate-500">অনুমোদিত কৃষক এনগেজমেন্ট এখনো নেই।</p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Production & Depot Information Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-gradient-to-r from-slate-900 to-slate-800 rounded-2xl text-white p-8 sm:p-12 shadow-xl grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          <div className="space-y-4">
            <span className="text-emerald-400 text-xs font-bold uppercase tracking-wider">
              নিশিন্দারা, বগুড়া কেন্দ্র
            </span>
            <h2 className="text-2xl sm:text-3xl font-black">
              আধুনিক উৎপাদন ও স্বয়ংক্রিয় ডিস্ট্রিবিউশন হাব
            </h2>
            <p className="text-slate-300 text-sm leading-relaxed">
              উত্তরবঙ্গসহ সারা দেশের কৃষকদের নিকট মানসম্মত ফসল সুরক্ষা সামগ্রী দ্রুত সরবরাহের জন্য
              বগুড়ার নিশিন্দারায় আমাদের সেন্ট্রাল ডিপো ও অফিস নিরবচ্ছিন্ন সেবা প্রদান করছে।
            </p>
            <div className="space-y-2 text-xs text-slate-300 pt-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-400" />
                <span>হেড অফিস: {HEAD_OFFICE_ADDRESS}</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-emerald-400" />
                <span>হটলাইন: {toBn(HOTLINE_NUMBER)} • {HOTLINE_ADDRESS}</span>
              </div>
            </div>
          </div>

          <div className="bg-white/10 p-6 rounded-xl border border-white/10 space-y-4">
            <h3 className="font-bold text-base text-emerald-300">ডিলারশিপ ও ব্যবসায়িক সুবিধা</h3>
            <ul className="text-xs text-slate-200 space-y-2">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>সহজ শর্তে অনুমোদিত ডিলারশিপ প্রদান</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>অনলাইন ইনভয়েস, চালান ও বাকি-বকেয়ার স্বচ্ছ হিসাব</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>ভাঙা বা নষ্ট ডেমেজ মালের সহজ ও দ্রুত সমন্বয় নীতি</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>দক্ষ ফিল্ড অফিসার ও এগ্রোনোমিস্টদের নিয়মিত মাঠ পরামর্শ</span>
              </li>
            </ul>

            <div className="pt-2">
              <a
                href={`tel:${HOTLINE_NUMBER}`}
                className="inline-flex items-center justify-center w-full bg-emerald-500 hover:bg-emerald-400 text-slate-900 font-bold py-2.5 rounded-lg text-xs transition"
              >
                ডিলার হতে কল করুন: {toBn(HOTLINE_NUMBER)}
              </a>
              <button type="button" onClick={() => onNavigate('dealer-access')} className="mt-2 inline-flex w-full items-center justify-center rounded-lg border border-white/30 bg-white/10 py-2.5 text-xs font-bold text-white transition hover:bg-white/20">
                ডিলার লগইন / নিবন্ধন
              </button>
            </div>
          </div>
        </div>
      </section>

      <FarmerOpinions />

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-2xl border border-emerald-100 bg-white shadow-sm">
          <div className="grid gap-8 bg-gradient-to-r from-emerald-50 to-white p-6 sm:p-10 md:grid-cols-[1fr_auto] md:items-center">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">কৃষক ও ডিলারদের পাশে</span>
              <h2 className="mt-2 text-2xl font-black text-slate-900 sm:text-3xl">আপনাদের আস্থাই আমাদের অনুপ্রেরণা</h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600">
                পণ্য, সরবরাহ ও মাঠপর্যায়ের সহায়তা নিয়ে আপনার প্রকৃত অভিজ্ঞতা আমাদের জানান।
                আপনাদের মতামত ভবিষ্যতে সেবার মান উন্নত করতে সাহায্য করবে।
              </p>
            </div>
            <a href={`tel:${HOTLINE_NUMBER}`} className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white shadow transition hover:bg-emerald-800">
              <Phone className="h-4 w-4" /> মতামত জানাতে কল করুন
            </a>
          </div>
          <div className="grid divide-y divide-slate-100 md:grid-cols-3 md:divide-x md:divide-y-0">
            {[
              ['কৃষকের পাশে', 'ফসল সুরক্ষায় প্রয়োজনীয় পণ্য ও তথ্য'],
              ['ডিলারের আস্থা', 'স্বচ্ছ বিক্রয় ও অর্ডার ব্যবস্থাপনা'],
              ['দ্রুত সহায়তা', 'যোগাযোগ ও সরবরাহে নির্ভরযোগ্য সেবা']
            ].map(([title, detail]) => (
              <div key={title} className="p-5 sm:p-6">
                <div className="mb-2 flex items-center gap-2 text-amber-500"><Award className="h-4 w-4" /><span className="text-xs font-bold text-slate-700">{title}</span></div>
                <p className="text-xs leading-relaxed text-slate-500">{detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
