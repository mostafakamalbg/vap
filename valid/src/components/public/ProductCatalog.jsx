import React, { useEffect, useState } from 'react';
import {
  Package,
  Search,
  Filter,
  ArrowRight,
  ShieldAlert,
  Sparkles,
  X,
  FileText
} from 'lucide-react';
import { useAgro } from '../../context/AgroContext';
import { useUiPreferences } from '../../context/UiPreferencesContext';
import { toBn } from '../../utils/bengali';
import { sortProductsByCode } from '../../../shared/productSorting';
import { formatBDNumber } from '../../utils/bengali';
import { getCompanyBranding } from '../../../shared/companyBranding';

const categoryDefinitions = [
  { value: 'pesticide', label: 'কীটনাশক', aliases: ['কীটনাশক', 'pesticide', 'pesticides', 'insecticide'] },
  { value: 'nematicide', label: 'নেমাটোডানাশক', aliases: ['নেমাটোডানাশক', 'nematicide'] },
  { value: 'fungicide', label: 'ছত্রাকনাশক', aliases: ['ছত্রাকনাশক', 'fungicide'] },
  { value: 'bactericide', label: 'ব্যাকটেরিয়ানাশক', aliases: ['ব্যাকটেরিয়ানাশক', 'ব্যাকটেরিয়ানাশক', 'bactericide'] },
  { value: 'herbicide', label: 'আগাছানাশক', aliases: ['আগাছানাশক', 'herbicide'] },
  { value: 'bio', label: 'জৈব বালাইনাশক', aliases: ['জৈব বালাইনাশক', 'জৈব বালাই নাশক', 'bio pesticide', 'biopesticide'] },
  { value: 'pgr', label: 'পিজিআর – উদ্ভিদ বৃদ্ধি নিয়ন্ত্রক', aliases: ['পিজিআর', 'গ্রোথ প্রমোটার', 'উদ্ভিদ বৃদ্ধি নিয়ন্ত্রক', 'plant growth regulator', 'pgr'] },
  { value: 'fertilizer', label: 'সার – ফার্টিলাইজার', aliases: ['সার', 'সার ও অনুখাদ্য', 'ফার্টিলাইজার', 'fertilizer', 'fertiliser', 'অনুখাদ্য'] },
  { value: 'seeds', label: 'বীজ', aliases: ['বীজ', 'বীজ অনুখাদ্য', 'seed', 'seeds'] },
  { value: 'miticide', label: 'মাকড়নাশক', aliases: ['মাকড়নাশক', 'মাকড় নাশক', 'miticide', 'acaricide'] },
  { value: 'rodenticide', label: 'ইঁদুরনাশক', aliases: ['ইঁদুরনাশক', 'ইঁদুর নাশক', 'রোডেন্টিসাইড', 'rodenticide', 'rat killer'] },
  { value: 'other', label: 'অন্যান্য পণ্য', aliases: [] },
  { value: 'education', label: 'শিক্ষণীয় তথ্য', aliases: [] },
  { value: 'ALL', label: 'সকল পণ্য – All Products', aliases: [] }
];

function normalizeCategory(value) {
  return String(value || '')
    .normalize('NFC')
    .toLocaleLowerCase()
    .replace(/[\s–—-]+/g, '');
}

function belongsToCategory(productCategory, category) {
  const normalized = normalizeCategory(productCategory);
  if (category.value === 'ALL' || category.value === 'education' || !normalized) return false;
  if (category.value === 'other') {
    return !categoryDefinitions.some((entry) => (
      !['ALL', 'other', 'education'].includes(entry.value)
      && entry.aliases.some((alias) => normalizeCategory(alias) === normalized)
    ));
  }
  return category.aliases.some((alias) => normalizeCategory(alias) === normalized);
}

export default function ProductCatalog({
  onSelectProductForInvoice,
  actionLabel = 'চালানে যোগ করুন',
  initialCategory = 'ALL'
}) {
  const { products, currentUser } = useAgro();
  const company = getCompanyBranding(currentUser);
  const { t, language } = useUiPreferences();
  const localizedActionLabel = language === 'en'
    ? actionLabel === 'অর্ডার করুন' ? 'Place Order' : 'Add to Invoice'
    : actionLabel;
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [activeModalProduct, setActiveModalProduct] = useState(null);

  useEffect(() => {
    setSelectedCategory(initialCategory);
  }, [initialCategory]);

  const categories = categoryDefinitions.map((category) => ({
    ...category,
    count: category.value === 'ALL'
      ? products.length
      : products.filter((product) => belongsToCategory(product.category, category)).length
  }));
  const selectedCategoryDetails = categories.find((category) => category.value === selectedCategory);

  const filtered = sortProductsByCode(products).filter((p) => {
    const matchCat = selectedCategory === 'ALL'
      || (selectedCategoryDetails && belongsToCategory(p.category, selectedCategoryDetails));
    const matchSearch =
      (p.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.generic || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.description || '').toLowerCase().includes(searchTerm.toLowerCase());
    return matchCat && matchSearch;
  });

  return (
    <div className="py-8 px-4 max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div className="text-center max-w-2xl mx-auto space-y-2">
        <span className="text-emerald-700 font-bold text-xs uppercase tracking-wider">
          {company.isDefaultCompany ? t('catalog.tagline') : company.name}
        </span>
        <h1 className="text-3xl font-black text-slate-800">
          {t('catalog.heading')} ({products.length})
        </h1>
        <p className="text-slate-500 text-sm">
          {t('catalog.details')}
        </p>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={t('catalog.search')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
          {categories.map((cat) => (
            <button
              key={cat.value}
              onClick={() => setSelectedCategory(cat.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition ${
                selectedCategory === cat.value
                  ? 'bg-emerald-700 text-white shadow'
                  : 'border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cat.label} ({language === 'bn' ? toBn(cat.count) : cat.count})
            </button>
          ))}
        </div>
      </div>

      {/* Products Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.map((prod, idx) => (
          <div
            key={prod.id}
            className="bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-lg transition p-5 flex flex-col justify-between"
          >
            <div>
              <div className="flex justify-between items-start gap-2 mb-2">
                <span className="bg-emerald-50 text-emerald-900 text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-emerald-200">
                  {categories.find((category) => belongsToCategory(prod.category, category))?.label || prod.category}
                </span>
                <span className="text-slate-400 font-mono text-xs">#{idx + 1}</span>
              </div>

              <h3 className="text-lg font-bold text-slate-800">{prod.name}</h3>
              <p className="text-xs font-semibold text-emerald-700 mt-0.5">{prod.generic}</p>
              <p className="text-xs text-slate-500 mt-2 line-clamp-3 leading-relaxed">
                {prod.description}
              </p>

              {/* Pack Sizes & Cartoon Ratio List */}
              <div className="mt-4 pt-3 border-t border-slate-100 space-y-1.5">
                <p className="text-[11px] font-bold text-slate-700 uppercase">{t('catalog.packRatio')}</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {prod.variants.map((v) => (
                    <div
                      key={v.sku}
                      className="bg-slate-100 border border-slate-300 rounded p-1.5 text-[11px] flex justify-between items-center"
                    >
                      <span className="font-bold text-slate-800">{v.size}</span>
                      <span className="text-slate-700 font-mono">× {formatBDNumber(v.packPerBox)} {t('catalog.units')}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between">
              <button
                onClick={() => setActiveModalProduct(prod)}
                className="text-xs font-bold text-emerald-700 hover:text-emerald-800 hover:underline"
              >
              {t('catalog.detailsButton')}
              </button>

              {onSelectProductForInvoice && (
                <button
                  onClick={() => onSelectProductForInvoice(prod.id)}
                  className="bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 shadow"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{localizedActionLabel}</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {selectedCategory === 'education' && (
        <section className="space-y-3 rounded-xl border border-emerald-100 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-black text-slate-900">পণ্য ব্যবহারের আগে গুরুত্বপূর্ণ তথ্য</h2>
          <p className="text-sm leading-6 text-slate-600">পণ্য নির্বাচন ও ব্যবহারের আগে প্যাকেটের লেবেল, অনুমোদিত ফসল, মাত্রা, সতর্কতা এবং অপেক্ষাকাল ভালোভাবে পড়ুন। ফসল বা রোগ শনাক্তকরণে নিশ্চিত না হলে কৃষি কর্মকর্তা বা অনুমোদিত বিশেষজ্ঞের পরামর্শ নিন।</p>
        </section>
      )}
      {filtered.length === 0 && selectedCategory !== 'education' && (
        <div className="text-center py-16 bg-white rounded-xl border border-slate-200 p-8 space-y-2">
          <p className="text-slate-500 font-medium text-sm">{t('catalog.notFound')}</p>
          <button
            onClick={() => { setSearchTerm(''); setSelectedCategory('ALL'); }}
            className="text-xs font-bold text-emerald-700 hover:underline"
          >
            {t('catalog.reset')}
          </button>
        </div>
      )}

      {/* Product Detail Modal */}
      {activeModalProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex justify-between items-start border-b border-slate-200 pb-3">
              <div>
                <span className="text-[11px] font-bold text-emerald-700 uppercase">{activeModalProduct.category}</span>
                <h3 className="text-xl font-black text-slate-900">{activeModalProduct.name}</h3>
                <p className="text-xs text-slate-700 font-medium">{activeModalProduct.generic}</p>
              </div>
              <button
                onClick={() => setActiveModalProduct(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              <div>
                <h4 className="font-bold text-slate-900 mb-1">{t('catalog.usage')}</h4>
                <p className="leading-relaxed bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                  {activeModalProduct.description}
                </p>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 mb-1.5">{t('catalog.rates')}</h4>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-slate-700 font-bold">
                      <tr>
                        <th className="p-2">{t('catalog.size')}</th>
                        <th className="p-2 text-center">{t('catalog.packaging')}</th>
                        <th className="p-2 text-right">{t('catalog.tp')}</th>
                        <th className="p-2 text-right">{t('catalog.mrp')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {activeModalProduct.variants.map((v) => (
                        <tr key={v.sku}>
                          <td className="p-2 font-bold text-slate-800">{v.size}</td>
                          <td className="p-2 text-center">{formatBDNumber(v.packPerBox)} {v.unit} / {t('catalog.box')}</td>
                          <td className="p-2 text-right font-mono font-semibold">৳{formatBDNumber(v.tp)}</td>
                          <td className="p-2 text-right font-mono text-slate-500">৳{v.mrp ? formatBDNumber(v.mrp) : '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800">
                <p className="font-bold mb-0.5">{t('catalog.dealerBenefit')}</p>
                <p>{t('catalog.dealerBenefitDetails')}</p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                onClick={() => setActiveModalProduct(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                {t('catalog.close')}
              </button>
              {onSelectProductForInvoice && (
                <button
                  onClick={() => {
                    const id = activeModalProduct.id;
                    setActiveModalProduct(null);
                    onSelectProductForInvoice(id);
                  }}
                  className="bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-2 rounded-lg text-xs font-bold shadow"
                >
                  {t('catalog.createMemo')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
