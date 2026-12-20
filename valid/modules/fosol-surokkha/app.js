const guides = [
  {
    id: 'boro-seed',
    type: 'seed',
    crop: 'ধান',
    season: 'বোরো · বপনের আগে',
    title: 'বোরো ধানের বীজ নির্বাচন',
    summary: 'জমির পানি, এলাকার মৌসুম ও কাঙ্ক্ষিত ফসলের মেয়াদের সঙ্গে মিলিয়ে জাত নির্বাচন করুন।',
    details: [
      'এলাকায় সুপারিশকৃত ও বর্তমান মৌসুমের উপযোগী জাত কৃষি সম্প্রসারণ সেবা থেকে যাচাই করুন।',
      'সিল, জাতের পরিচয়, লট, অঙ্কুরোদ্গমের তথ্য ও প্যাকেটের তারিখ পরীক্ষা করুন।',
      'শোধিত বীজ হলে প্যাকেটের সতর্কতা মানুন; খাবার বা পশুখাদ্য হিসেবে ব্যবহার করবেন না।'
    ],
    note: 'বীজের প্রয়োগের পরিমাণ ও শোধন কেবল প্রত্যয়ন/প্যাকেটের নির্দেশনা অনুযায়ী।'
  },
  {
    id: 'aman-seed',
    type: 'seed',
    crop: 'ধান',
    season: 'আমন · বর্ষা',
    title: 'আমন ধানের মৌসুম ও জাত',
    summary: 'স্থানীয় বৃষ্টিপাত, জমির উচ্চতা, জলাবদ্ধতার ঝুঁকি ও রোপণের সময় বিবেচনা করুন।',
    details: [
      'নিচু, মাঝারি ও উঁচু জমির জন্য জাতের উপযোগিতা আলাদা হতে পারে।',
      'বীজতলা ও রোপণের সময় স্থানীয় কৃষি কর্মকর্তার পরামর্শে ঠিক করুন।',
      'বিশ্বস্ত উৎসের বীজ নিন এবং উৎস/লটের তথ্য সংরক্ষণ করুন।'
    ],
    note: 'কোনো জাতের ফলন বা সহনশীলতা সব এলাকায় একই হবে না।'
  },
  {
    id: 'maize-seed',
    type: 'seed',
    crop: 'ভুট্টা',
    season: 'রবি · বপনের আগে',
    title: 'ভুট্টার বীজ ও হাইব্রিড',
    summary: 'অঞ্চল, মৌসুম, জমির আর্দ্রতা ও বাজারের চাহিদার সাথে মানানসই বীজ বেছে নিন।',
    details: [
      'হাইব্রিড/জাতের নাম, লট, অঙ্কুরোদ্গম, সিল ও মেয়াদ যাচাই করুন।',
      'নিজে উৎপাদিত হাইব্রিডের পরবর্তী প্রজন্ম একই ফল দেবে ধরে নেবেন না।',
      'শোধিত বীজের প্যাকেটের নিরাপত্তা নির্দেশনা পড়ুন।'
    ],
    note: 'বীজের হার ও সারির দূরত্ব জাত এবং স্থানীয় সুপারিশভেদে নির্ধারণ করুন।'
  },
  {
    id: 'potato-seed',
    type: 'seed',
    crop: 'আলু',
    season: 'রবি · রোপণের আগে',
    title: 'আলুর বীজ কন্দ যাচাই',
    summary: 'রোগমুক্ত, সঠিকভাবে সংরক্ষিত এবং নির্ভরযোগ্য উৎসের বীজ কন্দ বাছুন।',
    details: [
      'প্রত্যয়ন/উৎসের ট্যাগ, জাত ও কন্দের স্বাস্থ্য দেখুন।',
      'পচা, কাটা, বিবর্ণ বা অস্বাভাবিক অঙ্কুরযুক্ত কন্দ আলাদা করুন।',
      'জমির পানি নিষ্কাশন ও স্থানীয় রোপণ সময় নিশ্চিত করুন।'
    ],
    note: 'কন্দের আকার, কাটা ও শোধন সম্পর্কে বীজ সরবরাহকারী/কৃষি কর্মকর্তার নির্দেশ মানুন।'
  },
  {
    id: 'rice-blast',
    type: 'disease',
    crop: 'ধান',
    season: 'সব মৌসুম · কুশি থেকে শীষ',
    title: 'ধানের পাতায় চোখের মতো দাগ',
    summary: 'পাতার দাগ রোগ, পুষ্টি বা আবহাওয়াজনিতও হতে পারে; লক্ষণ দেখেই রোগ নিশ্চিত নয়।',
    details: [
      'একাধিক স্থানে আক্রান্ত ও সুস্থ গাছ তুলনা করে দাগের বিস্তার নোট করুন।',
      'বীজের জাত, আগের আবহাওয়া, জমির আর্দ্রতা ও নাইট্রোজেন ব্যবস্থাপনা যাচাই করুন।',
      'রোগ নিশ্চিত করতে নমুনা নিয়ে স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন।'
    ],
    note: 'রোগ নিশ্চিত হলে শুধু ধান ও লক্ষ্য রোগের জন্য নিবন্ধিত পণ্যের বর্তমান লেবেল অনুসরণ করুন।'
  },
  {
    id: 'rice-hopper',
    type: 'pest',
    crop: 'ধান',
    season: 'সব মৌসুম · কুশি থেকে থোড়',
    title: 'গোড়ায় রসচোষা পোকা',
    summary: 'বাদামি গাছফড়িংসহ একাধিক কারণ গাছ হলুদ/শুকনো করতে পারে; গোড়া পরীক্ষা করুন।',
    details: [
      'ক্ষেতের কয়েকটি স্থানে গাছের গোড়া আলতো সরিয়ে পোকা ও উপকারী শিকারি পোকা দেখুন।',
      'অতিরিক্ত ইউরিয়া, ঘন গাছ ও জমে থাকা পানির অবস্থা বিবেচনা করুন।',
      'ক্ষতির মাত্রা ও পোকা নিশ্চিত না করে স্প্রে করবেন না।'
    ],
    note: 'প্রয়োজন হলে ধানের জন্য অনুমোদিত পণ্য ও লেবেলের মাত্রা/বিরতি মেনে চলুন।'
  },
  {
    id: 'rice-borer',
    type: 'pest',
    crop: 'ধান',
    season: 'সব মৌসুম · কুশি / শীষ',
    title: 'মরা ডিগ বা সাদা শীষ',
    summary: 'কাণ্ডের ভেতরের ক্ষতি মাজরা পোকার লক্ষণ হতে পারে; নমুনা দেখে নিশ্চিত করুন।',
    details: [
      'আক্রান্ত কাণ্ড পরীক্ষা করুন এবং নতুন/পুরনো ক্ষতির পার্থক্য লিখুন।',
      'ক্ষেতের অন্য অংশে ক্ষতির বিস্তার ও প্রাকৃতিক শত্রু পর্যবেক্ষণ করুন।',
      'পরিচ্ছন্নতা, ফসল পর্যায় ও স্থানীয় IPM সুপারিশ বিবেচনা করুন।'
    ],
    note: 'কীটনাশক কেবল সুনির্দিষ্ট রোগ/পোকা ও নিবন্ধিত লেবেল নিশ্চিত হলে।'
  },
  {
    id: 'maize-fall-armyworm',
    type: 'pest',
    crop: 'ভুট্টা',
    season: 'রবি · চারা থেকে কচি গাছ',
    title: 'ভুট্টার কচি পাতায় ছিদ্র',
    summary: 'পাতায় সারিবদ্ধ ছিদ্র ও কুঁড়িতে মল দেখা গেলে গাছের ভেতর লার্ভা আছে কি না দেখুন।',
    details: [
      'ক্ষেতের একাধিক জায়গায় আক্রান্ত গাছ গুনে নমুনা পরীক্ষা করুন।',
      'সম্ভব হলে হাতে ডিম/লার্ভা অপসারণ ও আক্রান্ত অংশ ব্যবস্থাপনা করুন।',
      'পরাগায়নকারী ও উপকারী পোকা রক্ষায় নির্বিচার স্প্রে এড়িয়ে চলুন।'
    ],
    note: 'ব্যবস্থা স্থানীয়ভাবে নিশ্চিত ও অনুমোদিত লেবেল-নির্ভর; নির্দিষ্ট মাত্রা এই সাইটে দেওয়া হয় না।'
  },
  {
    id: 'potato-blight',
    type: 'disease',
    crop: 'আলু',
    season: 'রবি · গাছ বৃদ্ধি',
    title: 'আলুর পাতায় দাগ বা পচন',
    summary: 'ছত্রাক, ব্যাকটেরিয়া, পুষ্টি ও আবহাওয়ায় পাতার লক্ষণ মিলতে পারে।',
    details: [
      'নতুন/পুরনো পাতা, দাগের প্রান্ত, জমির ভেজাভাব ও সাম্প্রতিক বৃষ্টি নোট করুন।',
      'জমিতে পানি নিষ্কাশন ও গাছের মধ্যে বায়ু চলাচল ঠিক রাখুন।',
      'রোগ শনাক্তের জন্য আক্রান্ত নমুনা স্থানীয় কৃষি সেবা কেন্দ্রে দেখান।'
    ],
    note: 'আলু ও শনাক্ত রোগের জন্য অনুমোদিত লেবেল ছাড়া ছত্রাকনাশক প্রয়োগ নয়।'
  },
  {
    id: 'vegetable-borer',
    type: 'pest',
    crop: 'সবজি',
    season: 'ফুল ও ফল',
    title: 'ফল/ডগায় ছিদ্র বা মল',
    summary: 'ফল ছিদ্রকারী পোকার লক্ষণ ফসলভেদে ভিন্ন; আক্রান্ত ফল ও গাছ ভালো করে দেখুন।',
    details: [
      'নষ্ট ফল নিয়মিত তুলে নিরাপদে নষ্ট করুন; জমিতে ফেলে রাখবেন না।',
      'ফেরোমন/আঠালো ফাঁদ নির্দিষ্ট পোকার পর্যবেক্ষণে লেবেলমতো ব্যবহার করুন।',
      'ফুলের সময়ে পরাগায়নকারী পোকা রক্ষায় অপ্রয়োজনীয় কীটনাশক এড়িয়ে চলুন।'
    ],
    note: 'ফসল সংগ্রহের বিরতি ও লেবেল-নির্ধারিত সুরক্ষা সময় অক্ষরে অক্ষরে মানুন।'
  },
  {
    id: 'weed-guide',
    type: 'weed',
    crop: 'ধান',
    season: 'রোপণের আগে / প্রাথমিক বৃদ্ধি',
    title: 'আগাছা ব্যবস্থাপনা',
    summary: 'আগাছার ধরন, ফসলের বয়স, জমির পানি ও পদ্ধতি অনুযায়ী সমন্বিত ব্যবস্থাপনা নিন।',
    details: [
      'আগাছার প্রজাতি ও ঘনত্ব দেখে যান্ত্রিক/হাতে দমনের উপযোগিতা যাচাই করুন।',
      'আগাছানাশক বেছে নিলে ফসলের বর্তমান পর্যায় ও সুনির্দিষ্ট লক্ষ্য আগাছা মিলিয়ে নিন।',
      'প্রয়োগের সময়, আবহাওয়া ও পাশের ফসলের ঝুঁকি লেবেল থেকে যাচাই করুন।'
    ],
    note: 'ফসলের জন্য অনুমোদিত লেবেল ছাড়া আগাছানাশক নয়; অন্য পণ্যের সাথে মেশাবেন না।'
  },
  {
    id: 'nutrition',
    type: 'nutrition',
    crop: 'সব ফসল',
    season: 'সব মৌসুম · যেকোনো পর্যায়',
    title: 'সার ও অনুখাদ্যের পরিকল্পনা',
    summary: 'হলুদ পাতা বা কম বৃদ্ধি কেবল পুষ্টির ঘাটতি নয়—পানি, শিকড় ও রোগও কারণ হতে পারে।',
    details: [
      'মাটি পরীক্ষা, ফসল, জমির ইতিহাস ও বৃদ্ধির পর্যায় অনুযায়ী সারের পরিকল্পনা করুন।',
      'পাতার লক্ষণ দেখে একক অনুখাদ্য বেশি প্রয়োগ করবেন না; প্রয়োজনে পরীক্ষা করুন।',
      'সারের প্যাকেটের উপাদান, মেয়াদ ও সংরক্ষণ তথ্য পরীক্ষা করুন।'
    ],
    note: 'সার/অনুখাদ্যের মাত্রা মাটি পরীক্ষা ও স্থানীয় সরকারি সুপারিশ অনুযায়ী; অনুমানভিত্তিক নয়।'
  },
  {
    id: 'ipm',
    type: 'safety',
    crop: 'সব ফসল',
    season: 'সব মৌসুম · যেকোনো পর্যায়',
    title: 'সমন্বিত বালাই ব্যবস্থাপনা (IPM)',
    summary: 'ক্ষেত পর্যবেক্ষণ ও প্রতিরোধের পর প্রয়োজন হলে লক্ষ্যভিত্তিক ব্যবস্থা নিন।',
    details: [
      'ফসল পর্যায়ক্রম, পরিচ্ছন্নতা, সুষম সার ও আক্রান্ত অংশের ব্যবস্থাপনা করুন।',
      'প্রাকৃতিক শত্রু ও পরাগায়নকারী পোকা চিহ্নিত করে সংরক্ষণ করুন।',
      'ফাঁদ/যান্ত্রিক/জৈব পদ্ধতির নির্দেশ ও কার্যকারিতা মাঠে যাচাই করুন।'
    ],
    note: 'প্রতিরোধমূলক বা নির্বিচার কীটনাশক ব্যবহার উপকারী পোকা ও পরিবেশের ক্ষতি করতে পারে।'
  },
  {
    id: 'safe-use',
    type: 'safety',
    crop: 'সব ফসল',
    season: 'প্রয়োগের আগে / পরে',
    title: 'কৃষি রাসায়নিক নিরাপত্তা',
    summary: 'সঠিক শনাক্তকরণ, নিবন্ধিত পণ্য ও লেবেল নির্দেশনা মেনে কাজ করুন।',
    details: [
      'সিল, নিবন্ধন, মেয়াদ, লক্ষ্য ফসল/বালাই ও পণ্যের লেবেল পড়ুন।',
      'লেবেলে নির্ধারিত সুরক্ষা পোশাক ব্যবহার করুন; শিশু, পশু ও জলাশয় থেকে দূরে থাকুন।',
      'ফসল সংগ্রহের বিরতি ও লেবেল-নির্ধারিত সুরক্ষা সময় অক্ষরে অক্ষরে মানুন।'
    ],
    note: 'মাত্রা ও প্রয়োগের জন্য পণ্যের বর্তমান অনুমোদিত লেবেল অনুসরণ করুন; এখানে নির্দিষ্ট ডোজ দেওয়া হয় না।'
  }
];

const directory = [
  { icon: '♧', type: 'seed', crop: 'ধান', season: 'বপনের আগে · আমন · বোরো', issue: 'বীজ ও জাত', title: 'ধানের বীজ ও জাত', text: 'এলাকার উপযোগী জাত, বীজের উৎস, লট, অঙ্কুরোদ্গম ও শোধন-তথ্য যাচাই করুন।', guidance: 'সিল, জাত, লট ও মেয়াদ যাচাই করুন; শোধিত বীজ খাবার বা পশুখাদ্য নয়।' },
  { icon: '♧', type: 'seed', crop: 'ভুট্টা', season: 'বপনের আগে · রবি', issue: 'বীজ ও হাইব্রিড', title: 'ভুট্টার বীজ ও হাইব্রিড', text: 'মৌসুম, অঙ্কুরোদ্গম, জাত/হাইব্রিড পরিচয় ও প্রত্যয়ন-তথ্য মিলিয়ে নিন।', guidance: 'হাইব্রিড বীজের পরবর্তী প্রজন্ম একই ফল দেবে ধরে নেবেন না।' },
  { icon: '♧', type: 'seed', crop: 'আলু', season: 'রোপণের আগে · রবি', issue: 'বীজ কন্দ', title: 'প্রত্যয়নযুক্ত বীজ আলু', text: 'রোগমুক্ত কন্দ, নির্ভরযোগ্য উৎস/ট্যাগ এবং সঠিক সংরক্ষণ যাচাই করুন।', guidance: 'পচা, কাটা বা অস্বাভাবিক অঙ্কুরযুক্ত কন্দ বাদ দিন; স্থানীয় জাত-তথ্য নিন।' },
  { icon: '◉', type: 'pest', crop: 'ধান', season: 'কুশি থেকে থোড় · কুশি / শীষ', issue: 'গোড়ার রসচোষা পোকা', title: 'ধানের পোকা ব্যবস্থাপনা', text: 'ক্ষেতে পোকা ও উপকারী শিকারি পোকা একসঙ্গে পর্যবেক্ষণ করে শনাক্ত করুন।', guidance: 'লক্ষ্য পোকা/ফসলের জন্য নিবন্ধিত পণ্য ও বর্তমান লেবেল ছাড়া প্রয়োগ নয়।' },
  { icon: '✳', type: 'disease', crop: 'ধান', season: 'কুশি থেকে শীষ · কুশি / শীষ', issue: 'পাতার দাগ / ছত্রাক', title: 'ধানের রোগ ব্যবস্থাপনা', text: 'লক্ষণ, আবহাওয়া ও নমুনা যাচাই করে রোগের কারণ নিশ্চিত করুন।', guidance: 'শুধু রোগ নিশ্চিত হলে ধান ও লক্ষ্য রোগের জন্য অনুমোদিত লেবেল অনুসরণ করুন।' },
  { icon: '◉', type: 'pest', crop: 'সবজি', season: 'ফুল ও ফল', issue: 'ফল ছিদ্রকারী পোকা', title: 'সবজির ফল সুরক্ষা', text: 'আক্রান্ত ফল সরান, ক্ষতির বিস্তার দেখুন এবং প্রয়োজনমতো ফাঁদভিত্তিক পর্যবেক্ষণ করুন।', guidance: 'পরাগায়নকারী পোকা রক্ষা করুন; ফসল সংগ্রহ-পূর্ব বিরতিকাল মানুন।' },
  { icon: '✳', type: 'disease', crop: 'আলু', season: 'গাছ বৃদ্ধি', issue: 'পাতার দাগ / পচন', title: 'আলুর রোগ ব্যবস্থাপনা', text: 'আক্রান্ত গাছ, পাতার নমুনা, বৃষ্টি ও জমির পানি নিষ্কাশন যাচাই করুন।', guidance: 'রোগ নিশ্চিত ও আলুর জন্য অনুমোদিত নয় এমন পণ্য প্রয়োগ করবেন না।' },
  { icon: '⌁', type: 'weed', crop: 'ধান', season: 'রোপণের আগে / প্রাথমিক বৃদ্ধি', issue: 'আগাছা নিয়ন্ত্রণ', title: 'ধানের আগাছা ব্যবস্থাপনা', text: 'আগাছার ধরন, ফসলের পর্যায় ও জমির পানির অবস্থা অনুযায়ী পদ্ধতি বাছুন।', guidance: 'ফসল/আগাছা ও প্রয়োগ-পর্যায়ের জন্য নির্দিষ্ট লেবেল যাচাই করুন।' },
  { icon: '＋', type: 'nutrition', crop: 'সব ফসল', season: 'যেকোনো পর্যায়', issue: 'পুষ্টি / মাটি পরীক্ষা', title: 'সার ও অনুখাদ্য পরিকল্পনা', text: 'মাটি পরীক্ষা, ফসলের পর্যায় ও স্থানীয় সুপারিশের ভিত্তিতে পুষ্টি পরিকল্পনা করুন।', guidance: 'লক্ষণ দেখে অনুমানভিত্তিক মাত্রা নয়; মাটি পরীক্ষার সুপারিশ নিন।' },
  { icon: '❋', type: 'safety', crop: 'সব ফসল', season: 'যেকোনো পর্যায়', issue: 'উপকারী পোকা / IPM', title: 'জৈব ও IPM সমাধান', text: 'পর্যবেক্ষণ, পরিচ্ছন্নতা, ফাঁদ ও প্রাকৃতিক শত্রু সংরক্ষণকে অগ্রাধিকার দিন।', guidance: 'নির্দিষ্ট লক্ষ্য বালাই ও উপকারী জীবের জন্য পণ্যের নির্দেশ যাচাই করুন।' },
  { icon: '⌂', type: 'safety', crop: 'সব ফসল', season: 'প্রয়োগের আগে / পরে', issue: 'নিরাপত্তা ও সুরক্ষা', title: 'সুরক্ষা সরঞ্জাম ও লেবেল', text: 'লেবেলের নির্দেশিত পোশাক, নিবন্ধন, মেয়াদ ও প্রাথমিক চিকিৎসা তথ্য পড়ুন।', guidance: 'শিশু, পশু ও জলাশয় থেকে দূরে রাখুন; খালি প্যাকেট পুনর্ব্যবহার নয়।' }
];

const audienceMessages = {
  farmer: 'ফসল দেখে সমস্যা চিহ্নিত করুন, স্থানীয় পরামর্শ নিন এবং লেবেল পড়েই কৃষি উপকরণ ব্যবহার করুন।',
  officer: 'মাঠ নোটে ফসল/জাত, বয়স, লক্ষণ, বিস্তার, আবহাওয়া ও পূর্ব ইতিহাস অন্তর্ভুক্ত করুন; নমুনা যাচাইয়ের পর পরামর্শ দিন।',
  trade: 'এটি কোনো কোম্পানির বিক্রয়-তালিকা নয়। পণ্যের নাম, নিবন্ধন, ফর্মুলেশন ও লেবেল গ্রাহককে স্পষ্ট করে দেখান; মজুত/মূল্য এখানে নেই।',
  public: 'এখানে প্রকাশ্য শিক্ষামূলক নির্দেশনা আছে; কোনো ব্যক্তিগত, দোকান, টেন্যান্ট বা ব্যবসায়িক রেকর্ড নেই।'
};

const typeNames = {
  seed: 'বীজ',
  pest: 'পোকামাকড়',
  disease: 'রোগ ও ছত্রাক',
  weed: 'আগাছা',
  nutrition: 'সার ও অনুখাদ্য',
  safety: 'নিরাপত্তা / IPM'
};

const cropSelect = document.querySelector('#crop-filter');
const seasonSelect = document.querySelector('#season-filter');
const typeSelect = document.querySelector('#type-filter');
const searchInput = document.querySelector('#search');
const guideGrid = document.querySelector('#guide-grid');
const emptyState = document.querySelector('#empty-state');
const audienceNote = document.querySelector('#audience-note');
const installHelp = document.querySelector('#install-help');
const cropCatalogGrid = document.querySelector('#crop-catalog');
const cropCatalogEmpty = document.querySelector('#crop-catalog-empty');
const cropCatalogError = document.querySelector('#crop-catalog-error');
let currentAudience = 'farmer';
let installPrompt = null;
let cropCatalog = [];

function populateFilters() {
  const catalogCrops = cropCatalog.flatMap((category) => category.crops.map((crop) => crop.name));
  const crops = [...new Set([
    ...catalogCrops,
    ...guides.map((guide) => guide.crop).filter((crop) => crop !== 'সব ফসল')
  ])]
    .sort((a, b) => a.localeCompare(b, 'bn'));
  const seasons = [...new Set(guides.flatMap((guide) => guide.season.split(' · ')))].sort((a, b) => a.localeCompare(b, 'bn'));
  for (const crop of crops) {
    const option = document.createElement('option');
    option.value = crop;
    option.textContent = crop;
    cropSelect.append(option);
  }
  for (const season of seasons) {
    const option = document.createElement('option');
    option.value = season;
    option.textContent = season;
    seasonSelect.append(option);
  }
}

function matchesGuide(guide) {
  const query = searchInput.value.trim().toLocaleLowerCase();
  const matchesCrop = !cropSelect.value || guide.crop === cropSelect.value || guide.crop === 'সব ফসল';
  const matchesSeason = !seasonSelect.value || guide.season.toLocaleLowerCase().includes(seasonSelect.value.toLocaleLowerCase());
  const matchesType = !typeSelect.value || guide.type === typeSelect.value;
  const searchable = `${guide.crop} ${guide.season} ${guide.title} ${guide.summary} ${guide.details.join(' ')}`.toLocaleLowerCase();
  return matchesCrop && matchesSeason && matchesType && (!query || searchable.includes(query));
}

function makeGuideCard(guide) {
  const article = document.createElement('article');
  article.className = 'guide-card';

  const meta = document.createElement('div');
  meta.className = 'card-meta';
  const cropTag = document.createElement('span');
  cropTag.className = 'tag';
  cropTag.textContent = guide.crop;
  const typeTag = document.createElement('span');
  typeTag.className = 'tag tag-muted';
  typeTag.textContent = typeNames[guide.type] || 'গাইড';
  meta.append(cropTag, typeTag);

  const heading = document.createElement('h3');
  heading.textContent = guide.title;
  const summary = document.createElement('p');
  summary.textContent = guide.summary;

  const details = document.createElement('details');
  const summaryLine = document.createElement('summary');
  summaryLine.textContent = 'বিস্তারিত নির্দেশনা';
  const list = document.createElement('ul');
  for (const detail of guide.details) {
    const item = document.createElement('li');
    item.textContent = detail;
    list.append(item);
  }
  const note = document.createElement('p');
  note.className = 'dose-note';
  note.textContent = guide.note;
  details.append(summaryLine, list, note);
  article.append(meta, heading, summary, details);
  return article;
}

function renderGuides() {
  const filtered = guides.filter(matchesGuide);
  guideGrid.replaceChildren(...filtered.map(makeGuideCard));
  emptyState.hidden = filtered.length !== 0;
  audienceNote.textContent = audienceMessages[currentAudience];
}

function matchesDirectory(entry) {
  const query = searchInput.value.trim().toLocaleLowerCase();
  const matchesCrop = !cropSelect.value || entry.crop === cropSelect.value || entry.crop === 'সব ফসল';
  const matchesSeason = !seasonSelect.value || entry.season.toLocaleLowerCase().includes(seasonSelect.value.toLocaleLowerCase());
  const matchesType = !typeSelect.value || entry.type === typeSelect.value;
  const searchable = `${entry.crop} ${entry.season} ${entry.issue} ${entry.title} ${entry.text} ${entry.guidance}`
    .toLocaleLowerCase();
  return matchesCrop && matchesSeason && matchesType && (!query || searchable.includes(query));
}

function renderDirectory() {
  const fragment = document.createDocumentFragment();
  const filtered = directory.filter(matchesDirectory);
  for (const entry of filtered) {
    const article = document.createElement('article');
    article.className = 'directory-card';
    const meta = document.createElement('div');
    meta.className = 'card-meta';
    const crop = document.createElement('span');
    crop.className = 'tag';
    crop.textContent = entry.crop;
    const season = document.createElement('span');
    season.className = 'tag tag-muted';
    season.textContent = entry.season;
    meta.append(crop, season);
    const icon = document.createElement('span');
    icon.className = 'directory-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = entry.icon;
    const heading = document.createElement('h3');
    heading.textContent = entry.title;
    const text = document.createElement('p');
    text.textContent = entry.text;
    const issue = document.createElement('p');
    issue.className = 'catalog-issue';
    issue.textContent = `সমস্যা / ধরন: ${entry.issue}`;
    const guidance = document.createElement('p');
    guidance.className = 'catalog-guidance';
    guidance.textContent = entry.guidance;
    article.append(meta, icon, heading, text, issue, guidance);
    fragment.append(article);
  }
  document.querySelector('#directory-grid').replaceChildren(fragment);
  document.querySelector('#directory-empty').hidden = filtered.length !== 0;
}

function renderCropCatalog() {
  const query = searchInput.value.trim().toLocaleLowerCase('bn-BD');
  const fragment = document.createDocumentFragment();
  let visibleCount = 0;
  for (const category of cropCatalog) {
    const crops = category.crops.filter((crop) => {
      const matchesCrop = !cropSelect.value || crop.name === cropSelect.value;
      const searchable = `${crop.name} ${crop.varieties.join(' ')}`.toLocaleLowerCase('bn-BD');
      return matchesCrop && (!query || searchable.includes(query));
    });
    if (!crops.length) continue;

    const section = document.createElement('article');
    section.className = 'crop-category-card';
    const heading = document.createElement('h3');
    heading.textContent = category.category;
    const list = document.createElement('dl');
    for (const crop of crops) {
      const name = document.createElement('dt');
      name.textContent = crop.name;
      const varieties = document.createElement('dd');
      varieties.textContent = crop.varieties.join(' · ');
      list.append(name, varieties);
      visibleCount += 1;
    }
    section.append(heading, list);
    fragment.append(section);
  }
  cropCatalogGrid.replaceChildren(fragment);
  cropCatalogEmpty.hidden = visibleCount !== 0 || !cropCatalog.length;
}

function renderAllResults() {
  renderGuides();
  renderDirectory();
  renderCropCatalog();
}

for (const control of [cropSelect, seasonSelect, typeSelect]) {
  control.addEventListener('change', renderAllResults);
}
searchInput.addEventListener('input', renderAllResults);
document.querySelector('#clear-filters').addEventListener('click', () => {
  cropSelect.value = '';
  seasonSelect.value = '';
  typeSelect.value = '';
  searchInput.value = '';
  renderAllResults();
});

for (const tab of document.querySelectorAll('[data-audience]')) {
  tab.addEventListener('click', () => {
    currentAudience = tab.dataset.audience;
    for (const candidate of document.querySelectorAll('[data-audience]')) {
      const selected = candidate === tab;
      candidate.classList.toggle('is-active', selected);
      candidate.setAttribute('aria-pressed', String(selected));
    }
    renderGuides();
  });
  tab.setAttribute('aria-pressed', String(tab.dataset.audience === currentAudience));
}

function showInstallHelp(message) {
  installHelp.textContent = message;
  installHelp.hidden = false;
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
});

window.addEventListener('appinstalled', () => {
  installPrompt = null;
  showInstallHelp('ফসল সুরক্ষা আপনার ডিভাইসে ইনস্টল হয়েছে।');
});

for (const button of document.querySelectorAll('[data-install]')) {
  button.addEventListener('click', async () => {
    if (!installPrompt) {
      const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent)
        || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      showInstallHelp(isIos
        ? 'Safari-তে Share চাপুন, তারপর “Add to Home Screen” নির্বাচন করুন।'
        : 'ব্রাউজারের মেনু থেকে “Install app” বা “Add to Home Screen” নির্বাচন করুন। HTTPS সংযোগ প্রয়োজন।');
      return;
    }
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') showInstallHelp('অ্যাপ ইনস্টল হচ্ছে—কিছুক্ষণের মধ্যে হোম স্ক্রিনে পাবেন।');
      else showInstallHelp('ইনস্টল বাতিল হয়েছে। ব্রাউজার মেনু থেকে পরে আবার চেষ্টা করুন।');
    } catch (error) {
      console.error('Install prompt failed:', error instanceof Error ? error.name : 'UnknownError');
      showInstallHelp('এখন ইনস্টল করা যায়নি। ব্রাউজারের Install app মেনু ব্যবহার করুন।');
    } finally {
      installPrompt = null;
    }
  });
}

document.querySelector('#year').textContent = String(new Date().getFullYear());
renderDirectory();
renderGuides();
fetch('./data/crops.json')
  .then((response) => {
    if (!response.ok) throw new Error(`Crop catalog request failed: ${response.status}`);
    return response.json();
  })
  .then((data) => {
    cropCatalog = data;
    populateFilters();
    renderAllResults();
  })
  .catch((error) => {
    console.error('Fosol crop catalog failed to load:', error instanceof Error ? error.message : 'UnknownError');
    cropCatalogError.hidden = false;
  });

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' })
      .catch((error) => console.error('Service worker registration failed:', error instanceof Error ? error.message : 'UnknownError'));
  }, { once: true });
}
