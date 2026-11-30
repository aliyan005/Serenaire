-- ==============================================================================
-- SERENAIRE — Migration 004: Reference Amenities, Settings & Pakistan Destinations
-- ==============================================================================

INSERT INTO public.platform_settings (id, commission_percentage, tax_percentage, default_cancellation_hours)
VALUES (1, 12.00, 16.00, 48)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.amenities (code, name, name_ur, category) VALUES
  ('wifi', 'High-Speed Wi-Fi', 'تیز رفتار وائی فائی', 'connectivity'),
  ('parking', 'Private Parking', 'نجی پارکنگ', 'facility'),
  ('pool', 'Swimming Pool', 'سوئمنگ پول', 'wellness'),
  ('ac', 'Climate Control / AC', 'ایئر کنڈیشننگ', 'comfort'),
  ('restaurant', 'In-House Restaurant', 'ریستوران', 'dining'),
  ('mountain_view', 'Mountain View', 'پہاڑی منظر', 'scenery'),
  ('family_friendly', 'Family Suites', 'فیملی سہولیات', 'family'),
  ('heating', 'Central Heating', 'مرکزی ہیٹنگ', 'comfort')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.destinations (
  slug, name, name_ur, region, description, description_ur, best_season, travel_info, latitude, longitude, elevation_meters, is_featured
) VALUES
  ('hunza', 'Hunza Valley', 'وادی ہنزہ', 'Gilgit-Baltistan', 'Terraced apricot orchards, Baltit Fort, and panoramic views of Rakaposhi and Ultar Sar.', 'خوبانی کے باغات، بلتت قلعہ اور راکاپوشی کے دلکش نظارے۔', 'April – October', 'Accessible via Karakoram Highway from Gilgit Airport (90 min drive).', 36.316700, 74.650000, 2438, TRUE),
  ('skardu', 'Skardu', 'اسکردو', 'Gilgit-Baltistan', 'Gateway to K2, Shangrila Lake, and Deosai Plains framed by towering granite peaks.', 'کے ٹو، شنگریلا جھیل اور دیوسائی کے میدانوں کا دروازہ۔', 'May – October', 'Daily 1-hour flights from Islamabad International Airport or overland via Babusar/KKH.', 35.297100, 75.633300, 2228, TRUE),
  ('gilgit', 'Gilgit', 'گلگت', 'Gilgit-Baltistan', 'Historic Silk Road hub bridging Hunza, Ghizer, and Naltar alpine lakes.', 'شاہراہِ ریشم کا تاریخی مرکز اور نلتر جھیل کا راستہ۔', 'April – October', 'Direct flights from Islamabad; base for northern expeditions.', 35.920800, 74.308900, 1500, FALSE),
  ('islamabad', 'Islamabad', 'اسلام آباد', 'Islamabad Capital Territory', 'Tree-lined avenues at the foot of the Margalla Hills with diplomatic enclaves and modern hospitality.', 'مارگلہ پہاڑیوں کے دامن میں سرسبز دارالحکومت۔', 'Year-round', 'Served by Islamabad International Airport with expressway links.', 33.684400, 73.047900, 540, TRUE),
  ('lahore', 'Lahore', 'لاہور', 'Punjab', 'Mughal monuments, Walled City heritage courtyards, and vibrant culinary districts.', 'مغل ورثہ، اندرون شہر اور زندہ دل ثقافت کا شہر۔', 'October – March', 'Served by Allama Iqbal International Airport and M-2 Motorway.', 31.520400, 74.358700, 217, TRUE),
  ('murree', 'Murree', 'مری', 'Punjab', 'Pine-covered Himalayan ridge retreat overlooking Kashmir Valley.', 'چنار اور دیودار کے جنگلات سے گھرا پہاڑی مقام۔', 'Year-round', '90 minutes northeast of Islamabad via Murree Expressway.', 33.907000, 73.394300, 2291, FALSE),
  ('swat', 'Swat Valley', 'وادی سوات', 'Khyber Pakhtunkhwa', 'Emerald rivers, Malam Jabba alpine slopes, and Buddhist Gandhara heritage.', 'نیلگوں دریا، مالم جبہ اور گندھارا تہذیب کا مرکز۔', 'April – November', '3 hours from Islamabad via Swat Motorway (M-16).', 35.222700, 72.425800, 980, TRUE),
  ('naran', 'Naran', 'ناران', 'Khyber Pakhtunkhwa', 'Glacial Lake Saif-ul-Mulook and Kunhar River lodges nestled in upper Kaghan.', 'جھیل سیف الملوک اور دریائے کنہار کی خوبصورت وادی۔', 'May – September', 'Accessible from Islamabad via Hazara Motorway and Mansehra.', 34.909300, 73.650700, 2409, FALSE),
  ('kaghan', 'Kaghan Valley', 'وادی کاغان', 'Khyber Pakhtunkhwa', 'Alpine meadows, cedar forests, and mountain passes linking to Gilgit-Baltistan.', 'دیودار کے جنگلات اور سرسبز چراگاہیں۔', 'May – October', 'Gateway via Balakot along the Kunhar River corridor.', 34.778500, 73.526900, 2134, FALSE),
  ('chitral', 'Chitral', 'چترال', 'Khyber Pakhtunkhwa', 'Kalash valleys, Tirich Mir peaks, and centuries-old Shandur polo heritage.', 'کیلاش وادیاں، ترچ میر اور شندور پولو کی روایت۔', 'May – October', 'Reached via Lowari Tunnel or domestic flights from Peshawar/Islamabad.', 35.851800, 71.786400, 1498, FALSE),
  ('fairy-meadows', 'Fairy Meadows', 'فیری میڈوز', 'Gilgit-Baltistan', 'High-altitude alpine pasture facing the monumental Raikot face of Nanga Parbat.', 'نانگا پربت کے دامن میں واقع پُرفضا سبزہ زار۔', 'June – September', '4x4 jeep ascent from Raikot Bridge followed by a 3-hour pine trail trek.', 35.388100, 74.578900, 3300, TRUE),
  ('neelum-valley', 'Neelum Valley', 'وادی نیلم', 'Azad Kashmir', 'Rushing turquoise river, Arang Kel meadows, and wooden mountain chalets.', 'نیلم دریا، ارنگ کیل اور لکڑی کے روایتی کاٹیجز۔', 'April – October', 'Scenic drive north of Muzaffarabad along the Neelum River.', 34.588000, 73.908300, 1981, TRUE)
ON CONFLICT (slug) DO NOTHING;
