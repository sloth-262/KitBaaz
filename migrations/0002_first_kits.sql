-- The first 43 kits, moved here from the website's code (src/data/products.ts).
-- Runs once. After that, kits are edited at /admin/kits/, not in this file.
--
-- The text is based on the ACEBOTT catalog V2.0 (2026-08-15) and the ACEBOTT
-- product data sheet. Supplier prices are deliberately not copied: the taka
-- price is Shakil's decision and is kept in the Google Sheet's Prices tab.

/* ---------------- explorer ---------------- */

-- The catalog says 10+, the product sheet says 8+. Chosen: 8+.
INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  1, 'QE001', 'explorer', 'kit', 8,
  'ACEBOTT Smart Home Kit',
  'স্মার্ট হোম কিট',
  'কাঠের একটি স্মার্ট বাড়ি নিজের হাতে বানিয়ে রং করা, তারপর কোড লিখে সেটিকে ভয়েস কমান্ড, মোবাইল অ্যাপ আর ওয়েব পেজ দিয়ে চালানো।',
  '',
  'ভয়েস কমান্ড চিনে বাড়ির জিনিস চালানো (স্পিচ রিকগনিশন)
রঙিন RGB আলো আর লেজার প্রজেকশন নিয়ন্ত্রণ
Wi-Fi দিয়ে মোবাইল অ্যাপ ও ওয়েব পেজ থেকে বাড়ি চালানো (IoT)
ব্লক জুড়ে কোডিং শুরু, পরে Arduino ও Python
ধাপে ধাপে মডেল বানানো ও সমস্যা সমাধান',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino, Python
টিউটোরিয়াল: গল্পভিত্তিক ১৬টি অ্যাডভেঞ্চার মিশন, সাথে অ্যাপ
Easy-Plug মডিউল: প্লাগ করেই সহজে লাগানো যায়
নিজের মতো রং করার জন্য কাঠের বাড়ি',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  2, 'QE005', 'explorer', 'kit', 10,
  'ACEBOTT Smart Home Kit for micro:bit (with micro:bit)',
  'স্মার্ট হোম কিট (micro:bit-সহ)',
  'micro:bit দিয়ে চলা কাঠের স্মার্ট বাড়ি। বোর্ড বক্সেই আছে, Bluetooth-এ অ্যাপ দিয়ে চালানো যায়।',
  '',
  'ভয়েস কমান্ড চিনে বাড়ির জিনিস চালানো
রঙিন RGB আলো আর লেজার প্রজেকশন নিয়ন্ত্রণ
Bluetooth দিয়ে মোবাইল অ্যাপ থেকে বাড়ি চালানো
MakeCode-এ ব্লক জুড়ে কোডিং, পরে Python',
  'কন্ট্রোলার বোর্ড: micro:bit (বক্সে আছে)
কোডিং: ACECode, MakeCode, Python
টিউটোরিয়াল: গল্পভিত্তিক অ্যাডভেঞ্চার মিশন, সাথে অ্যাপ
নিজের মতো রং করার জন্য কাঠের বাড়ি',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  3, 'QE006', 'explorer', 'kit', 10,
  'ACEBOTT Smart Home Kit for micro:bit (without micro:bit)',
  'স্মার্ট হোম কিট (micro:bit ছাড়া)',
  'QE005-এর মতোই কাঠের স্মার্ট বাড়ি, তবে micro:bit বোর্ড নেই। যাদের কাছে আগে থেকে micro:bit আছে তাদের জন্য।',
  'একটি micro:bit বোর্ড লাগবে (বক্সে নেই)।',
  'ভয়েস কমান্ড চিনে বাড়ির জিনিস চালানো
রঙিন RGB আলো আর লেজার প্রজেকশন নিয়ন্ত্রণ
Bluetooth দিয়ে মোবাইল অ্যাপ থেকে বাড়ি চালানো
MakeCode-এ ব্লক জুড়ে কোডিং, পরে Python',
  'কন্ট্রোলার বোর্ড: micro:bit (বক্সে নেই)
কোডিং: ACECode, MakeCode, Python
টিউটোরিয়াল: গল্পভিত্তিক অ্যাডভেঞ্চার মিশন, সাথে অ্যাপ
নিজের মতো রং করার জন্য কাঠের বাড়ি',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  4, 'QE002', 'explorer', 'kit', 10,
  'ACEBOTT Smart Farm Kit',
  'স্মার্ট ফার্ম কিট',
  'বায়ুকল আর গাছসহ কাঠের একটি খামার বানিয়ে সৌরশক্তি, চাষাবাদ আর IoT নিয়ে হাতে-কলমে শেখা।',
  '',
  'সোলার প্যানেলে বিদ্যুৎ তৈরি
খামারে চাষাবাদের মডেল
পোষা প্রাণীকে স্বয়ংক্রিয়ভাবে খাবার দেওয়া
ওয়েব পেজ ও মোবাইল অ্যাপ থেকে খামার চালানো',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino, Python
টিউটোরিয়াল: গল্পভিত্তিক ১৬টি অ্যাডভেঞ্চার মিশন, সাথে অ্যাপ
Easy-Plug মডিউল, রং করার জন্য কাঠের মডেল',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  5, 'QE011', 'explorer', 'kit', 10,
  'ACEBOTT IoT Weather Station Kit',
  'আবহাওয়া স্টেশন কিট',
  'নিজের আবহাওয়া স্টেশন বানিয়ে বাতাস, বৃষ্টি, তাপমাত্রা, ধুলাবালিসহ ৯ ধরনের তথ্য মাপা আর মোবাইলে দেখা।',
  '',
  '৯ ধরনের আবহাওয়ার তথ্য মাপা
সৌরশক্তিতে চার্জ হওয়া যন্ত্র
ওয়েব পেজ ও মোবাইল অ্যাপে তথ্য দেখা (IoT)
সেন্সরের তথ্য নিয়ে কোড লেখা',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino, Python
টিউটোরিয়াল: গল্পভিত্তিক ১৬টি অ্যাডভেঞ্চার মিশন
IPX2 মানের পানিরোধী',
  'বাতাসের গতি মাপার সেন্সর (অ্যানিমোমিটার)
PM2.5 (ধুলাবালি) সেন্সর
UV (অতিবেগুনি রশ্মি) সেন্সর
OLED ডিসপ্লে মডিউল
সোলার চার্জিং প্যানেল ও চার্জিং মডিউল
বায়ুচাপ সেন্সর
কম্পন সেন্সর
DHT11 তাপমাত্রা ও আর্দ্রতা সেন্সর
বৃষ্টির ফোঁটা সেন্সর'
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  6, 'QD001', 'explorer', 'kit', NULL,
  'ACEBOTT ESP32 Smart Car Starter Kit (4WD Mecanum Wheel)',
  'স্মার্ট কার স্টার্টার কিট',
  'চার চাকার মেকানাম হুইলের স্মার্ট কার, যেকোনো দিকে চলতে পারে। এক্সপ্যানশন প্যাক লাগিয়ে ক্যামেরা কার, ট্যাংক, রোবট আর্ম কারসহ নানা গাড়ি বানানো যায়।',
  '',
  'মেকানাম হুইলে সামনে-পেছনে, পাশে ও কোনাকুনি চলা
লাইন ট্র্যাকিং সেন্সর দিয়ে পথ ধরে চলা
IR রিমোট দিয়ে গাড়ি চালানো
LED আর সার্ভো মোটর নিয়ন্ত্রণ',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
মডিউল: কার প্ল্যাটফর্ম, মেকানাম হুইল, LED, ট্রেস সেন্সর, IR রিমোট, সার্ভো
নিচের এক্সপ্যানশন প্যাকগুলো এই কারের সাথেই লাগে',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  7, 'QD002', 'explorer', 'expansion', NULL,
  'ACEBOTT ESP32 Camera Expansion Pack for QD001',
  'ক্যামেরা এক্সপ্যানশন প্যাক',
  'স্মার্ট কারে ক্যামেরা লাগিয়ে ক্যামেরা কার বানানো।',
  'QD001 স্মার্ট কার স্টার্টার কিট লাগবে (এটি তার এক্সপ্যানশন প্যাক)।',
  'গাড়িতে ক্যামেরা লাগানো
ক্যামেরার ছবি দেখে গাড়ি চালানো',
  'QD001 + QD002 = ক্যামেরা কার',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  8, 'QD003', 'explorer', 'expansion', NULL,
  'ACEBOTT AI Vision Expansion Pack for QD001',
  'AI ভিশন এক্সপ্যানশন প্যাক',
  'স্মার্ট কারকে চোখ দেওয়া: AI ক্যামেরা দিয়ে জিনিস চিনতে পারা AI ভিশন কার।',
  'QD001 স্মার্ট কার স্টার্টার কিট লাগবে (এটি তার এক্সপ্যানশন প্যাক)।',
  'AI ক্যামেরা দিয়ে জিনিস চেনা
যা দেখে সেই অনুযায়ী গাড়ি চালানো',
  'QD001 + QD003 = AI ভিশন কার',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  9, 'QD004', 'explorer', 'expansion', NULL,
  'ACEBOTT ESP32 Tank Robot Car Expansion Pack for QD001',
  'রোবট ট্যাংক এক্সপ্যানশন প্যাক',
  'চাকার বদলে চেইন ট্র্যাক লাগিয়ে স্মার্ট কারকে রোবট ট্যাংক বানানো।',
  'QD001 স্মার্ট কার স্টার্টার কিট লাগবে (এটি তার এক্সপ্যানশন প্যাক)।',
  'ট্র্যাক বা চেইন চাকা কীভাবে কাজ করে
উঁচুনিচু পথে চলা গাড়ি বানানো',
  'QD001 + QD004 = রোবট ট্যাংক কার',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  10, 'QD005', 'explorer', 'expansion', NULL,
  'ACEBOTT ESP32 Water Ball Launcher Expansion Pack for QD001',
  'ওয়াটার বল লঞ্চার এক্সপ্যানশন প্যাক',
  'স্মার্ট কারে পানির বল ছোড়ার যন্ত্র লাগিয়ে খেলা। সুরক্ষা চশমা সাথে আছে।',
  'QD001 স্মার্ট কার স্টার্টার কিট লাগবে (এটি তার এক্সপ্যানশন প্যাক)।',
  'লক্ষ্য ঠিক করে বল ছোড়ার যন্ত্র
দূর থেকে নিয়ন্ত্রণ',
  'QD001 + QD005 = ওয়াটার বল লঞ্চার কার
সাথে সুরক্ষা চশমা
আরও মজার জন্য QD006 স্কোরিং টার্গেট নিতে পারেন',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  11, 'QD006', 'explorer', 'accessory', NULL,
  'ACEBOTT Electric Scoring & Shooting Target for QD005',
  'ইলেকট্রিক স্কোরিং টার্গেট',
  'ওয়াটার বল লঞ্চার কারের জন্য স্কোর গোনা টার্গেট বোর্ড।',
  'QD001 স্মার্ট কার আর QD005 ওয়াটার বল লঞ্চার প্যাক লাগবে।',
  'টার্গেটে লাগলে স্বয়ংক্রিয়ভাবে স্কোর গোনা
বন্ধুদের সাথে নিশানা খেলা',
  'QD001 + QD005 + QD006 = ওয়াটার বল লঞ্চার কার ও টার্গেট',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  12, 'QD007', 'explorer', 'expansion', NULL,
  'ACEBOTT ESP32 5-DOF Robot Arm Expansion Pack for QD001',
  'রোবট আর্ম এক্সপ্যানশন প্যাক',
  'স্মার্ট কারে ৫ জয়েন্টের রোবট হাত লাগিয়ে জিনিস ধরা ও সরানো।',
  'QD001 স্মার্ট কার স্টার্টার কিট লাগবে (এটি তার এক্সপ্যানশন প্যাক)।',
  '৫ দিকে নড়তে পারা (5-DOF) রোবট হাত
গাড়ি চালিয়ে জিনিস তুলে আনা',
  'QD001 + QD007 = রোবট আর্ম কার',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  13, 'QD008', 'explorer', 'expansion', NULL,
  'ACEBOTT Solar Energy Expansion Pack for QD001',
  'সোলার এনার্জি এক্সপ্যানশন প্যাক',
  'স্মার্ট কারে সোলার প্যানেল লাগিয়ে সৌরশক্তিতে চলা গাড়ি।',
  'QD001 স্মার্ট কার স্টার্টার কিট লাগবে (এটি তার এক্সপ্যানশন প্যাক)।',
  'সোলার প্যানেল কীভাবে বিদ্যুৎ বানায়
সৌরশক্তিতে গাড়ি চার্জ করা',
  'QD001 + QD008 = সোলার কার',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  14, 'QD009', 'explorer', 'expansion', NULL,
  'ACEBOTT GPS Expansion Pack for QD001',
  'GPS এক্সপ্যানশন প্যাক',
  'স্মার্ট কারে GPS লাগিয়ে গাড়ি কোথায় আছে তা জানা।',
  'QD001 স্মার্ট কার স্টার্টার কিট লাগবে (এটি তার এক্সপ্যানশন প্যাক)।',
  'GPS দিয়ে অবস্থান বের করা
ম্যাপে গাড়ির জায়গা দেখা',
  'QD001 + QD009 = GPS কার
সাথে একটি বাটন ব্যাটারি',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  15, 'QD010', 'explorer', 'accessory', NULL,
  'ACEBOTT PS3 Wireless Controller (Handle Expansion Pack) for QD001',
  'PS3 ওয়্যারলেস কন্ট্রোলার',
  'গেম কন্ট্রোলারের মতো জয়স্টিক দিয়ে স্মার্ট কার চালানো।',
  'QD001 স্মার্ট কার স্টার্টার কিট লাগবে (এটি তার এক্সপ্যানশন প্যাক)।',
  'ওয়্যারলেস কন্ট্রোলার দিয়ে গাড়ি চালানো',
  'QD001 + QD010 = কন্ট্রোলারে চলা স্মার্ট কার
সাথে রিচার্জেবল লিথিয়াম ব্যাটারি',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  16, 'QD011', 'explorer', 'expansion', NULL,
  'ACEBOTT Voice Control Expansion Pack for QD001',
  'ভয়েস কন্ট্রোল এক্সপ্যানশন প্যাক',
  'মুখে বলা কমান্ডে স্মার্ট কার চালানো।',
  'QD001 স্মার্ট কার স্টার্টার কিট লাগবে (এটি তার এক্সপ্যানশন প্যাক)।',
  'ভয়েস কমান্ড চিনে গাড়ি চালানো',
  'QD001 + QD011 = ভয়েস কন্ট্রোল কার',
  ''
);

/* ---------------- microbit ---------------- */

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  17, 'QD024', 'microbit', 'kit', 8,
  'ACEBOTT TinkerBott micro:bit Car (with micro:bit)',
  'টিংকারবট micro:bit কার (micro:bit-সহ)',
  'micro:bit দিয়ে চলা ছোট্ট রোবট কার। লাইন ধরে চলে, বাধা দেখলে সরে যায়, অ্যাপ দিয়েও চালানো যায়।',
  '',
  'ব্লক জুড়ে কোডিং
লাইন ধরে চলা
বাধা চিনে এড়িয়ে চলা
মোবাইল অ্যাপ দিয়ে চালানো',
  'কন্ট্রোলার বোর্ড: micro:bit (বক্সে আছে)
কোডিং: MakeCode (ব্লক কোডিং), Python
টিউটোরিয়াল: ১৬টি লেসন',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  18, 'QD025', 'microbit', 'kit', 8,
  'ACEBOTT TinkerBott micro:bit Car (without micro:bit)',
  'টিংকারবট micro:bit কার (micro:bit ছাড়া)',
  'QD024-এর মতোই টিংকারবট কার, তবে micro:bit বোর্ড নেই।',
  'একটি micro:bit বোর্ড লাগবে (বক্সে নেই)।',
  'ব্লক জুড়ে কোডিং
লাইন ধরে চলা
বাধা চিনে এড়িয়ে চলা
মোবাইল অ্যাপ দিয়ে চালানো',
  'কন্ট্রোলার বোর্ড: micro:bit (বক্সে নেই)
কোডিং: MakeCode (ব্লক কোডিং), Python
টিউটোরিয়াল: ১৬টি লেসন',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  19, 'QD107', 'microbit', 'expansion', 8,
  'ACEBOTT AI Vision Expansion Pack for TinkerBott Car',
  'টিংকারবটের AI ভিশন এক্সপ্যানশন প্যাক',
  'টিংকারবট কারে AI ক্যামেরা লাগিয়ে জিনিস চিনতে শেখানো।',
  'QD024 বা QD025 টিংকারবট কার লাগবে।',
  'AI ক্যামেরা দিয়ে জিনিস চেনা
যা দেখে সেই অনুযায়ী গাড়ি চালানো',
  'QD024 + QD107 = AI ভিশন টিংকারবট',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  20, 'QD108', 'microbit', 'accessory', 8,
  'ACEBOTT Football Arena Kit for TinkerBott Car',
  'টিংকারবটের ফুটবল অ্যারেনা কিট',
  'ফুটবল মাঠের ম্যাপ আর বল ধরার অংশ, টিংকারবট দিয়ে ফুটবল খেলার জন্য।',
  'QD024 বা QD025 টিংকারবট কার লাগবে।',
  'রোবট কার দিয়ে বল ঠেলে গোল করা
বন্ধুদের সাথে রোবট ফুটবল',
  'QD024 + QD108 = ফুটবল খেলার টিংকারবট',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  21, 'QD026', 'microbit', 'kit', 8,
  'ACEBOTT micro:bit Handle Kit (with micro:bit)',
  'micro:bit কন্ট্রোলার কিট (micro:bit-সহ)',
  'জয়স্টিক আর বোতামওয়ালা নিজের গেম কন্ট্রোলার বানিয়ে ওয়্যারলেসে রোবট চালানো।',
  '',
  'ব্লক জুড়ে কোডিং
কন্ট্রোলার দিয়ে রোবট চালানো
ওয়্যারলেস যোগাযোগ',
  'কন্ট্রোলার বোর্ড: micro:bit (বক্সে আছে)
কোডিং: MakeCode (ব্লক কোডিং), Python
টিউটোরিয়াল: ৮টি লেসন',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  22, 'QD027', 'microbit', 'kit', 8,
  'ACEBOTT micro:bit Handle Kit (without micro:bit)',
  'micro:bit কন্ট্রোলার কিট (micro:bit ছাড়া)',
  'QD026-এর মতোই কন্ট্রোলার কিট, তবে micro:bit বোর্ড নেই।',
  'একটি micro:bit বোর্ড লাগবে (বক্সে নেই)।',
  'ব্লক জুড়ে কোডিং
কন্ট্রোলার দিয়ে রোবট চালানো
ওয়্যারলেস যোগাযোগ',
  'কন্ট্রোলার বোর্ড: micro:bit (বক্সে নেই)
কোডিং: MakeCode (ব্লক কোডিং), Python
টিউটোরিয়াল: ৮টি লেসন',
  ''
);

/* ---------------- inventor ---------------- */

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  23, 'QD020', 'inventor', 'kit', 10,
  'ACEBOTT ESP8266 Quadruped Bionic Spider Robot Kit',
  'চার পায়ের মাকড়সা রোবট',
  'চার পায়ে হাঁটা মাকড়সা রোবট বানিয়ে তাকে নাচানো, হাঁটানো আর নতুন নড়াচড়া শেখানো।',
  '',
  'রোবটের কাঠামো নিজে জোড়া দেওয়া
৯টি তৈরি নড়াচড়া
নিজের মতো নড়াচড়া ডিজাইন
ওয়েব পেজ ও অ্যাপ দিয়ে চালানো',
  'কন্ট্রোলার বোর্ড: ESP8266
কোডিং: ACECode (ব্লক কোডিং), Arduino, Python
টিউটোরিয়াল: ৮টি লেসন',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  24, 'QD021', 'inventor', 'kit', 10,
  'ACEBOTT Bionic Biped Coding Robot Kit',
  'দুই পায়ের হাঁটা রোবট',
  'দুই পায়ে হাঁটা মজার রোবট, মুখোশ বদলে নতুন চরিত্র বানানো যায়।',
  '',
  '৬টি মুখোশে নতুন চরিত্র
১২টি তৈরি নড়াচড়া
নিজের মতো নড়াচড়া ডিজাইন
ওয়েব পেজ ও অ্যাপ দিয়ে চালানো',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino, Python
টিউটোরিয়াল: ৪টি লেসন',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  25, 'QD022', 'inventor', 'kit', 10,
  'ACEBOTT ESP32 4-DOF Robot Arm Kit',
  'রোবট আর্ম কিট (৪ জয়েন্ট)',
  'জয়স্টিকে চলা রোবট হাত, ছোট জিনিস তুলে এক জায়গা থেকে আরেক জায়গায় রাখে।',
  '',
  'জয়স্টিক দিয়ে নিয়ন্ত্রণ
তিন দিকে নড়াচড়া
নড়াচড়া মনে রেখে আবার করা (মেমরি)
ওয়েব পেজ ও অ্যাপ দিয়ে চালানো',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino, Python
টিউটোরিয়াল: ৮টি লেসন',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  26, 'QD023', 'inventor', 'kit', 10,
  'ACEBOTT Motion-Sensing Glove',
  'মোশন-সেন্সিং গ্লাভস',
  'হাতে পরার গ্লাভস, হাতের ইশারা বুঝে রোবট বা গাড়ি চালায়।',
  '',
  'কোড ও ব্লক কোডিং
হাতের ইশারা চেনা
নড়াচড়া ও কাত হওয়া বোঝা (গ্র্যাভিটি সেন্সিং)
Bluetooth যোগাযোগ',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino, Python
টিউটোরিয়াল: ৪টি লেসন',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  27, 'QD028', 'inventor', 'kit', 10,
  'ACEBOTT BattleBolt Battle Car Kit',
  'ব্যাটলবোল্ট ব্যাটল কার',
  'এক কারে দুই মোড: বন্ধুর গাড়ির সাথে লড়াই, নয়তো রোবট ফুটবল।',
  '',
  'কোড ও ব্লক কোডিং
দুই রকম গাড়ি বানানো (ব্যাটল ও ফুটবল)
PS3 কন্ট্রোলার দিয়ে চালানো
অ্যাপ দিয়ে চালানো',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino, Python
টিউটোরিয়াল: ৮টি লেসন
খেলার মাঠের জন্য QD109 অ্যারেনা কিট আলাদা',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  28, 'QD109', 'inventor', 'accessory', 10,
  'ACEBOTT Battle Arena Kit for BattleBolt Car',
  'ব্যাটলবোল্টের অ্যারেনা কিট',
  'এক ম্যাপে দুই অ্যারেনা: একদিকে লড়াইয়ের মাঠ, অন্যদিকে ফুটবল মাঠ।',
  'QD028 ব্যাটলবোল্ট ব্যাটল কার লাগবে।',
  'ব্যাটল মোডে লড়াই
ফুটবল মোডে গোল করা',
  'QD028 + QD109 = ব্যাটল ও ফুটবল অ্যারেনা',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  29, 'QD029', 'inventor', 'kit', 10,
  'ACEBOTT LumiBot AI Coding Kit',
  'লুমিবট AI কোডিং রোবট',
  'কথা বলা AI রোবট: প্রশ্ন করলে উত্তর দেয়, মুখের কথায় চলে, আর নিজে AI ট্রেনিং দেওয়া যায়।',
  '',
  'কোড ও ব্লক কোডিং
AI-এর সাথে কথা বলা (LLM ভয়েস চ্যাট)
মুখের কথায় রোবট চালানো
অ্যাপ দিয়ে দূর থেকে চালানো
হাতে-কলমে AI ট্রেনিং',
  'কন্ট্রোলার বোর্ড: ESP32-S3
কোডিং: ACECode (ব্লক কোডিং), Arduino, Python
টিউটোরিয়াল: ১৬টি লেসন',
  ''
);

/* ---------------- maker ---------------- */

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  30, 'QE200', 'maker', 'kit', 10,
  'ACEBOTT ESP32 Basic Starter Kit',
  'ESP32 বেসিক স্টার্টার কিট',
  'ইলেকট্রনিক্স শেখার শুরুর কিট: ব্রেডবোর্ড, LED, সেন্সর, ডিসপ্লেসহ ২৯ রকমের মডিউল।',
  '',
  'কোড ও ব্লক কোডিং
২৯ রকমের মডিউল দিয়ে সার্কিট বানানো
অনেক প্রজেক্টের লাইব্রেরি
QE201 কাঠের প্যাক দিয়ে আসল জিনিস বানানো',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino, Python
টিউটোরিয়াল: ৩৭টি লেসন',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  31, 'QE201', 'maker', 'expansion', 10,
  'ACEBOTT Wooden Color Board Expansion Pack (for QE200 / QE206)',
  'কাঠের প্রজেক্ট এক্সপ্যানশন প্যাক (QE200 / QE206-এর জন্য)',
  'রঙিন কাঠের বোর্ড দিয়ে স্টার্টার কিটের সার্কিটকে আসল যন্ত্রে রূপ দেওয়া।',
  'QE200 ESP32 বেসিক স্টার্টার কিট বা QE206 Arduino UNO R4 WiFi কিট লাগবে।',
  'স্মার্ট ফ্যান
স্মার্ট ডাস্টবিন
স্মার্ট প্রজাপতি
ইলেকট্রনিক পিয়ানো
স্মার্ট গেট (বেরিয়ার)',
  '৫টি কাঠের প্রজেক্ট',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  32, 'QE202', 'maker', 'kit', 10,
  'ACEBOTT ESP32 Advanced Development Kit',
  'ESP32 অ্যাডভান্সড ডেভেলপমেন্ট কিট',
  'আরও এক ধাপ এগোনো কিট: ২৬ রকমের প্লাগ-ইন মডিউল আর ৪০টির বেশি লেসন।',
  '',
  'কোড ও ব্লক কোডিং
২৬ রকমের মডিউল দিয়ে প্রজেক্ট
অনেক প্রজেক্টের লাইব্রেরি
QE203 কাঠের প্যাক দিয়ে আসল জিনিস বানানো',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino, Python
টিউটোরিয়াল: ৪০+টি লেসন',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  33, 'QE203', 'maker', 'expansion', 10,
  'ACEBOTT ESP32 Advanced Sensor Kit (Wooden Expansion Pack for QE202)',
  'অ্যাডভান্সড কাঠের প্রজেক্ট প্যাক (QE202-এর জন্য)',
  'রঙিন কাঠের বোর্ড দিয়ে অ্যাডভান্সড কিটের ৫টি বড় প্রজেক্ট।',
  'QE202 ESP32 অ্যাডভান্সড ডেভেলপমেন্ট কিট লাগবে।',
  'টাওয়ার ক্রেন
বাস্কেটবল শুটিং মেশিন
ভেন্ডিং মেশিন
স্মার্ট অ্যালার্ম ঘড়ি
টেলিগ্রাফ ট্রান্সমিটার',
  '৫টি কাঠের প্রজেক্ট',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  34, 'QE206', 'maker', 'kit', 10,
  'ACEBOTT Arduino UNO R4 WiFi Starter Kit',
  'Arduino UNO R4 WiFi স্টার্টার কিট',
  'Arduino UNO R4 WiFi বোর্ডসহ ১২০টির বেশি যন্ত্রাংশ, ইলেকট্রনিক্স আর Arduino শেখার জন্য।',
  '',
  'কোড ও ব্লক কোডিং
১২০টির বেশি যন্ত্রাংশ দিয়ে সার্কিট
অনেক প্রজেক্টের লাইব্রেরি
QE201 কাঠের প্যাক দিয়ে আসল জিনিস বানানো',
  'কন্ট্রোলার বোর্ড: Arduino UNO R4 WiFi
কোডিং: ACECode (ব্লক কোডিং), Arduino, Python
টিউটোরিয়াল: ৪৩টি লেসন',
  ''
);

/* ---------------- education ---------------- */

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  35, 'QE023', 'education', 'kit', 8,
  'ACEBOTT Smart Home Education Kit – Level 1',
  'স্মার্ট হোম এডুকেশন কিট – লেভেল ১',
  'স্কুলের ক্লাসের জন্য স্মার্ট হোম পাঠ: স্মার্ট আলো, বিনোদন আর তাপমাত্রা নিয়ন্ত্রণ।',
  '',
  'স্মার্ট আলো
স্মার্ট বিনোদন
তাপমাত্রা ও আর্দ্রতা নিয়ন্ত্রণ
বাস্তব জীবনের সমস্যার সমাধান নিয়ে প্রজেক্ট
সরাসরি চার্জ করা যায়, ব্যাটারি বদলাতে হয় না
App Inventor দিয়ে নিজের মোবাইল অ্যাপ বানানো',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino
টিউটোরিয়াল: ১৬টি লেসন (প্রতিটি ৯০ মিনিট), সাথে টেক্সটবুক ও টিচিং স্লাইড (PPT)
৩-ইন-১ কিট: কন্ট্রোলার বোর্ড একটি, তাই একবারে একটি প্রজেক্ট বানানো যায়
স্যান্ডবক্স ম্যাপ এই কিটে নেই, আলাদা কিনতে হয়',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  36, 'QE024', 'education', 'kit', 8,
  'ACEBOTT Smart Home Education Kit – Level 2',
  'স্মার্ট হোম এডুকেশন কিট – লেভেল ২',
  'লেভেল ১-এর পরের ধাপ: পোষা প্রাণীর খাবার, কাপড় শুকানো, নিরাপত্তা, দরজা আর গাছে পানি দেওয়ার স্মার্ট ব্যবস্থা।',
  '',
  'স্বয়ংক্রিয় পোষা প্রাণীর খাবার
স্বয়ংক্রিয় কাপড় শুকানোর র‍্যাক
নিরাপত্তা অ্যালার্ম
স্মার্ট দরজা (অ্যাক্সেস কন্ট্রোল)
স্বয়ংক্রিয় গাছে পানি দেওয়া
বাস্তব জীবনের সমস্যার সমাধান নিয়ে প্রজেক্ট
সরাসরি চার্জ করা যায়, ব্যাটারি বদলাতে হয় না
App Inventor দিয়ে নিজের মোবাইল অ্যাপ বানানো',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino
টিউটোরিয়াল: ১৬টি লেসন (প্রতিটি ৯০ মিনিট), সাথে টেক্সটবুক ও টিচিং স্লাইড (PPT)
৫-ইন-১ কিট: কন্ট্রোলার বোর্ড একটি, তাই একবারে একটি প্রজেক্ট বানানো যায়
স্যান্ডবক্স ম্যাপ এই কিটে নেই, আলাদা কিনতে হয়',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  37, 'QE035', 'education', 'kit', 8,
  'ACEBOTT Smart Home Display Kit with Sandbox Map – Year 1',
  'স্মার্ট হোম ডিসপ্লে কিট, স্যান্ডবক্স ম্যাপসহ – বছর ১',
  'স্কুলের এক বছরের পুরো স্মার্ট হোম পাঠ: ৮টি প্রজেক্ট একসাথে সাজিয়ে দেখানোর জন্য ম্যাপ আর ৮টি বোর্ড।',
  '',
  'স্মার্ট আলো ও বিনোদন
তাপমাত্রা ও আর্দ্রতা নিয়ন্ত্রণ
স্বয়ংক্রিয় পোষা প্রাণীর খাবার ও কাপড় শুকানো
নিরাপত্তা অ্যালার্ম ও স্মার্ট দরজা
স্বয়ংক্রিয় গাছে পানি দেওয়া',
  'কন্ট্রোলার বোর্ড: ৮টি ESP32 (Wi-Fi + Bluetooth), ৮টি প্রজেক্ট একসাথে চলে
কোডিং: ACECode (ব্লক কোডিং), Arduino
টিউটোরিয়াল: ৩২টি লেসন (প্রতিটি ৯০ মিনিট), সাথে টেক্সটবুক ও টিচিং স্লাইড (PPT)
স্যান্ডবক্স ম্যাপ সাথে আছে',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  38, 'QE027', 'education', 'kit', 9,
  'ACEBOTT Intelligent Transportation Education Kit – Level 1',
  'স্মার্ট ট্রাফিক এডুকেশন কিট – লেভেল ১',
  'স্কুলের ক্লাসের জন্য শহরের স্মার্ট রাস্তা: স্ট্রিট লাইট, ট্রাফিক লাইট, রাস্তা পারাপার আর পার্কিং।',
  '',
  'স্মার্ট স্ট্রিট লাইট
স্মার্ট ট্রাফিক লাইট
স্মার্ট রাস্তা পারাপার
স্মার্ট পার্কিং
বাস্তব জীবনের সমস্যার সমাধান নিয়ে প্রজেক্ট
সরাসরি চার্জ করা যায়, ব্যাটারি বদলাতে হয় না
App Inventor দিয়ে নিজের মোবাইল অ্যাপ বানানো',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino
টিউটোরিয়াল: ১৬টি লেসন (প্রতিটি ৯০ মিনিট), সাথে টেক্সটবুক ও টিচিং স্লাইড (PPT)
৪-ইন-১ কিট: কন্ট্রোলার বোর্ড একটি, তাই একবারে একটি প্রজেক্ট বানানো যায়
স্যান্ডবক্স ম্যাপ এই কিটে নেই, আলাদা কিনতে হয়',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  39, 'QE028', 'education', 'kit', 9,
  'ACEBOTT SharkBot Intelligent Transportation Education Kit – Level 2',
  'শার্কবট স্মার্ট ট্রাফিক এডুকেশন কিট – লেভেল ২',
  'শার্কবট রোবট কার দিয়ে স্বয়ংক্রিয় গাড়ির পাঠ: কথা শুনে চলা, লাইন ধরে চলা, বাধা এড়ানো।',
  '',
  'ভয়েস কমান্ড চেনা
গাড়িতে গাড়িতে যোগাযোগ (নেটওয়ার্কিং)
এনকোডার মোটর
বাধা এড়িয়ে চলা
লাইন ধরে চলা
বাস্তব জীবনের সমস্যার সমাধান নিয়ে প্রজেক্ট
সরাসরি চার্জ করা যায়, ব্যাটারি বদলাতে হয় না
App Inventor দিয়ে নিজের মোবাইল অ্যাপ বানানো',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino
টিউটোরিয়াল: ১৬টি লেসন (প্রতিটি ৯০ মিনিট), সাথে টেক্সটবুক ও টিচিং স্লাইড (PPT)',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  40, 'QE036', 'education', 'kit', 9,
  'ACEBOTT Intelligent Transportation Display Kit with Sandbox Map – Year 1',
  'স্মার্ট ট্রাফিক ডিসপ্লে কিট, স্যান্ডবক্স ম্যাপসহ – বছর ১',
  'স্কুলের এক বছরের পুরো স্মার্ট ট্রাফিক পাঠ: ম্যাপ, ৪টি বোর্ড আর শার্কবট কার, সব প্রজেক্ট একসাথে।',
  '',
  'স্মার্ট স্ট্রিট লাইট ও ট্রাফিক লাইট
স্মার্ট রাস্তা পারাপার ও পার্কিং
ভয়েস কমান্ডে চলা গাড়ি
বাধা এড়ানো ও লাইন ধরে চলা
এনকোডার মোটর ও গাড়ির নেটওয়ার্কিং',
  'কন্ট্রোলার বোর্ড: ৪টি ESP32 ও ১টি শার্কবট কার, ৫টি প্রজেক্ট একসাথে চলে
কোডিং: ACECode (ব্লক কোডিং), Arduino
টিউটোরিয়াল: ৩২টি লেসন (প্রতিটি ৯০ মিনিট), সাথে টেক্সটবুক ও টিচিং স্লাইড (PPT)
স্যান্ডবক্স ম্যাপ সাথে আছে',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  41, 'QE031', 'education', 'kit', 10,
  'ACEBOTT Smart Factory Education Kit – Level 1',
  'স্মার্ট ফ্যাক্টরি এডুকেশন কিট – লেভেল ১',
  'স্কুলের ক্লাসের জন্য কারখানার অটোমেশন: রোবট আর্ম, কনভেয়র বেল্ট আর স্মার্ট গুদাম।',
  '',
  'স্মার্ট রোবট আর্ম
স্মার্ট কনভেয়র বেল্ট
স্মার্ট গুদাম
বাস্তব জীবনের সমস্যার সমাধান নিয়ে প্রজেক্ট
সরাসরি চার্জ করা যায়, ব্যাটারি বদলাতে হয় না
App Inventor দিয়ে নিজের মোবাইল অ্যাপ বানানো',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino
টিউটোরিয়াল: ১৬টি লেসন (প্রতিটি ৯০ মিনিট), সাথে টেক্সটবুক ও টিচিং স্লাইড (PPT)
৩-ইন-১ কিট: কন্ট্রোলার বোর্ড একটি, তাই একবারে একটি প্রজেক্ট বানানো যায়
স্যান্ডবক্স ম্যাপ এই কিটে নেই, আলাদা কিনতে হয়',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  42, 'QE032', 'education', 'kit', 10,
  'ACEBOTT TruckBott Smart Factory Education Kit – Level 2',
  'ট্রাকবট স্মার্ট ফ্যাক্টরি এডুকেশন কিট – লেভেল ২',
  'ট্রাকবট রোবট গাড়ি, ফর্কলিফট বা ডাম্প ট্রাক হিসেবে বানানো যায়, কারখানায় মাল আনা-নেওয়ার পাঠ।',
  '',
  'ভয়েস কমান্ড চেনা
গাড়ির নেটওয়ার্কিং
এনকোডার মোটর
বাধা এড়ানো ও লাইন ধরে চলা
ফর্কলিফট আর ডাম্প ট্রাক (দুই রকম বডি)
বাস্তব জীবনের সমস্যার সমাধান নিয়ে প্রজেক্ট
সরাসরি চার্জ করা যায়, ব্যাটারি বদলাতে হয় না
App Inventor দিয়ে নিজের মোবাইল অ্যাপ বানানো',
  'কন্ট্রোলার বোর্ড: ESP32 (Wi-Fi + Bluetooth)
কোডিং: ACECode (ব্লক কোডিং), Arduino
টিউটোরিয়াল: ১৬টি লেসন (প্রতিটি ৯০ মিনিট), সাথে টেক্সটবুক ও টিচিং স্লাইড (PPT)',
  ''
);

INSERT INTO kits (sort, code, series, kind, age_min, name, name_bn, summary_bn, requires_bn, learn_bn, specs_bn, box_bn) VALUES (
  43, 'QE037', 'education', 'kit', 10,
  'ACEBOTT Smart Factory Display Kit with Sandbox Map – Year 1',
  'স্মার্ট ফ্যাক্টরি ডিসপ্লে কিট, স্যান্ডবক্স ম্যাপসহ – বছর ১',
  'স্কুলের এক বছরের পুরো স্মার্ট ফ্যাক্টরি পাঠ: ম্যাপ, ৩টি বোর্ড আর ট্রাকবট, সব প্রজেক্ট একসাথে।',
  '',
  'স্মার্ট রোবট আর্ম
স্মার্ট বাছাই (সর্টিং)
স্মার্ট গুদাম
মাল আনা-নেওয়া (হ্যান্ডলিং)
স্মার্ট লজিস্টিক ব্যবস্থা',
  'কন্ট্রোলার বোর্ড: ৩টি ESP32 ও ১টি ট্রাকবট কার, ৪টি প্রজেক্ট একসাথে চলে
কোডিং: ACECode (ব্লক কোডিং), Arduino
টিউটোরিয়াল: ৩২টি লেসন (প্রতিটি ৯০ মিনিট), সাথে টেক্সটবুক ও টিচিং স্লাইড (PPT)
স্যান্ডবক্স ম্যাপ সাথে আছে',
  ''
);
