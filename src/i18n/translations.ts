export type Locale = 'en' | 'ur';

export const AMENITY_LABELS: Record<string, { en: string; ur: string }> = {
  wifi: { en: 'High-Speed Wi-Fi', ur: 'وائی فائی' },
  parking: { en: 'Private Parking', ur: 'پارکنگ' },
  pool: { en: 'Swimming Pool', ur: 'سوئمنگ پول' },
  ac: { en: 'Air Conditioning', ur: 'ایئر کنڈیشننگ' },
  restaurant: { en: 'Restaurant', ur: 'ریستوران' },
  mountain_view: { en: 'Mountain View', ur: 'پہاڑی منظر' },
  family_friendly: { en: 'Family Suites', ur: 'فیملی سہولیات' },
  heating: { en: 'Central Heating', ur: 'مرکزی ہیٹنگ' },
};

export const UI_COPY: Record<
  Locale,
  {
    brand: string;
    nav: {
      explore: string;
      destinations: string;
      compare: string;
      owners: string;
      about: string;
      account: string;
      signIn: string;
      signUp: string;
      admin: string;
    };
    hero: {
      eyebrow: string;
      title: string;
      subtitle: string;
      destinationPlaceholder: string;
      checkIn: string;
      checkOut: string;
      guests: string;
      rooms: string;
      searchCta: string;
    };
    sections: {
      destinationsTitle: string;
      destinationsSub: string;
      featuredTitle: string;
      featuredSub: string;
      valueTitle: string;
      valueSub: string;
      whyTitle: string;
      ownerCtaTitle: string;
      ownerCtaSub: string;
      ownerCtaBtn: string;
      newsletterTitle: string;
      newsletterBtn: string;
    };
    actions: {
      viewAndContact: string;
      compareAdd: string;
      compareAdded: string;
      contactHotel: string;
      callHotel: string;
      whatsappHotel: string;
      sendInquiry: string;
      bookStay: string;
      perNight: string;
      halalCertified: string;
      breakfastIncluded: string;
      verifiedProperty: string;
    };
    footer: {
      tagline: string;
      copyright: string;
    };
  }
> = {
  en: {
    brand: 'SERENAIRE',
    nav: {
      explore: 'Hotels',
      destinations: 'Destinations',
      compare: 'Compare',
      owners: 'For Owners',
      about: 'About',
      account: 'My Account',
      signIn: 'Sign In',
      signUp: 'Sign Up',
      admin: 'Admin',
    },
    hero: {
      eyebrow: 'Pakistan Hospitality Discovery & Direct Hotel Connection',
      title: 'Compare transparent rates. Connect directly with verified stays across Pakistan.',
      subtitle:
        'Explore mountain lodges, heritage havelis, and city sanctuaries from Hunza to Lahore—inspect real room prices, guest ratings, and reach the hotel desk directly.',
      destinationPlaceholder: 'Where in Pakistan? (e.g. Hunza, Skardu, Lahore)',
      checkIn: 'Check-in',
      checkOut: 'Check-out',
      guests: 'Guests',
      rooms: 'Rooms',
      searchCta: 'Search Stays',
    },
    sections: {
      destinationsTitle: 'Regions of Pakistan',
      destinationsSub:
        'Live property counts and average nightly rates across twelve signature valleys and cities.',
      featuredTitle: 'Featured & Top-Rated Stays',
      featuredSub:
        'Every listing displays verified nightly PKR rates, food & guest scores, and direct property contact.',
      valueTitle: 'Best-Value Escapes',
      valueSub: 'Balanced comfort, complimentary breakfast, and clear cancellation terms.',
      whyTitle: 'Why travelers & hotels trust SERENAIRE',
      ownerCtaTitle: 'Own a hotel, lodge, or boutique haveli in Pakistan?',
      ownerCtaSub:
        'Connect directly with domestic and international travelers, manage room inventory, and respond to guest inquiries in one portal.',
      ownerCtaBtn: 'List Your Property',
      newsletterTitle: 'Seasonal valley openings & curated property notes',
      newsletterBtn: 'Subscribe',
    },
    actions: {
      viewAndContact: 'View & Contact',
      compareAdd: 'Compare',
      compareAdded: 'In Compare',
      contactHotel: 'Contact Hotel Directly',
      callHotel: 'Call Front Desk',
      whatsappHotel: 'WhatsApp Desk',
      sendInquiry: 'Send Direct Inquiry',
      bookStay: 'Confirm Reservation',
      perNight: '/ night',
      halalCertified: 'Halal Kitchen',
      breakfastIncluded: 'Breakfast Included',
      verifiedProperty: 'Verified Property',
    },
    footer: {
      tagline: 'Connecting travelers directly to trusted stays across Pakistan.',
      copyright: '© 2026 SERENAIRE',
    },
  },
  ur: {
    brand: 'سیرینیئر',
    nav: {
      explore: 'ہوٹلز',
      destinations: 'مقامات',
      compare: 'موازنہ',
      owners: 'ہوٹل مالکان',
      about: 'تعارف و رابطہ',
      account: 'میرا اکاؤنٹ',
      signIn: 'سائن ان',
      signUp: 'سائن اپ',
      admin: 'ایڈمن',
    },
    hero: {
      eyebrow: 'پاکستان بھر کے ہوٹلز سے براہِ راست رابطہ اور قیمتوں کا موازنہ',
      title: 'شفاف کرایے دیکھیں اور پاکستان بھر کے تصدیق شدہ ہوٹلز سے براہِ راست رابطہ کریں۔',
      subtitle:
        'ہنزہ، اسکردو، اسلام آباد، لاہور، سوات اور وادی نیلم کے بہترین ہوٹلز کی قیمتیں، ریٹنگز اور سہولیات دیکھیں اور فوری بکنگ یا براہِ راست رابطہ کریں۔',
      destinationPlaceholder: 'کہاں قیام کرنا ہے؟ (مثلاً ہنزہ، اسکردو، لاہور)',
      checkIn: 'آمد',
      checkOut: 'روانگی',
      guests: 'مہمان',
      rooms: 'کمرے',
      searchCta: 'ہوٹل تلاش کریں',
    },
    sections: {
      destinationsTitle: 'پاکستان کے منتخب مقامات',
      destinationsSub: 'بارہ شہروں اور وادیوں میں دستیاب ہوٹلز اور اوسط کرایوں کی تفصیل۔',
      featuredTitle: 'نمایاں اور اعلیٰ درجہ بندی والے ہوٹلز',
      featuredSub: 'ہر ہوٹل کے ساتھ کمرے کا کرایہ، مہمانوں کی ریٹنگ اور براہِ راست رابطے کی سہولت موجود ہے۔',
      valueTitle: 'بہترین معیار اور مناسب قیمت',
      valueSub: 'ناشتہ، حلال کھانے اور واضح شرائط کے ساتھ پُرسکون قیام۔',
      whyTitle: 'مسافر اور ہوٹل مالکان سیرینیئر کو کیوں منتخب کرتے ہیں',
      ownerCtaTitle: 'کیا آپ کا پاکستان میں ہوٹل، لاج یا گیسٹ ہاؤس ہے؟',
      ownerCtaSub:
        'ملکی اور غیر ملکی مسافروں سے براہِ راست جڑیں، کمروں کے نرخ منظم کریں اور مہمانوں کے پیغامات کا فوری جواب دیں۔',
      ownerCtaBtn: 'اپنا ہوٹل رجسٹر کریں',
      newsletterTitle: 'نئے کھلنے والے ریزورٹس اور موسمی سفری رہنمائی',
      newsletterBtn: 'سبسکرائب کریں',
    },
    actions: {
      viewAndContact: 'تفصیل اور رابطہ',
      compareAdd: 'موازنہ کریں',
      compareAdded: 'موازنے میں شامل',
      contactHotel: 'ہوٹل سے براہِ راست رابطہ کریں',
      callHotel: 'فون کریں',
      whatsappHotel: 'واٹس ایپ رابطہ',
      sendInquiry: 'ہوٹل کو پیغام بھیجیں',
      bookStay: 'بکنگ مکمل کریں',
      perNight: '/ رات',
      halalCertified: 'حلال کچن',
      breakfastIncluded: 'ناشتہ شامل',
      verifiedProperty: 'تصدیق شدہ ہوٹل',
    },
    footer: {
      tagline: 'پاکستان بھر میں مسافروں کو معیاری ہوٹلز سے جوڑنے والا پلیٹ فارم۔',
      copyright: '© 2026 SERENAIRE',
    },
  },
};
