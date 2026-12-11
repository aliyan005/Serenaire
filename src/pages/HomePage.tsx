import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Building2, Compass, PhoneCall, Search, ShieldCheck, Star } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { UI_COPY } from '../i18n/translations';
import { apiRequest, formatPkr } from '../lib/api';
import { getDestinationImage, HERO_PAKISTAN_IMAGE } from '../lib/hotelMedia';
import { HotelCard } from '../components/HotelCard';
import { initHeroCanvas } from '../webgl/heroCanvas';
import type { DestinationDto, HotelDto } from '../types/api';

export function HomePage() {
  const { navigate, locale } = useApp();
  const copy = UI_COPY[locale];
  const heroCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [destinations, setDestinations] = useState<DestinationDto[]>([]);
  const [featuredHotels, setFeaturedHotels] = useState<HotelDto[]>([]);
  const [valueHotels, setValueHotels] = useState<HotelDto[]>([]);
  const [loading, setLoading] = useState(true);

  const [destination, setDestination] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [guests, setGuests] = useState('2');
  const [rooms, setRooms] = useState('1');

  useEffect(() => {
    const cleanup = initHeroCanvas(heroCanvasRef.current);
    return cleanup;
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{ destinations: DestinationDto[] }>('/api/destinations'),
      apiRequest<{ hotels: HotelDto[] }>('/api/hotels?sort=rating_desc&pageSize=6'),
      apiRequest<{ hotels: HotelDto[] }>('/api/hotels?sort=best_value&pageSize=3'),
    ])
      .then(([destRes, featRes, valRes]) => {
        if (!active) return;
        setDestinations(destRes.destinations);
        setFeaturedHotels(featRes.hotels);
        setValueHotels(valRes.hotels);
      })
      .catch(() => {
        // Keep home sections rendered if API is temporarily unavailable
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (destination.trim()) params.set('destination', destination.trim());
    if (checkIn) params.set('checkIn', checkIn);
    if (checkOut) params.set('checkOut', checkOut);
    if (guests) params.set('guests', guests);
    if (rooms) params.set('rooms', rooms);
    navigate(`/explore${params.toString() ? `?${params.toString()}` : ''}`);
  };

  return (
    <>
      {/* Hero with WebGL alpine contour canvas + Hunza photography */}
      <section className="relative pt-24 pb-16 lg:pb-20 overflow-hidden border-b border-[var(--border)]">
        <canvas ref={heroCanvasRef} className="hero-canvas" aria-hidden="true" />

        <div className="container-serenaire relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center py-2 sm:py-4">
              <p className="text-xs sm:text-sm font-medium text-[var(--text-secondary)]">
                {copy.hero.eyebrow}
              </p>
              <h1 className="font-display text-[2rem] sm:text-5xl lg:text-[3.4rem] font-semibold tracking-tight leading-[1.08] mt-3 sm:mt-4">
                {copy.hero.title}
              </h1>
              <p className="mt-4 sm:mt-5 text-sm sm:text-lg text-[var(--text-secondary)] max-w-xl leading-relaxed">
                {copy.hero.subtitle}
              </p>

              <div className="mt-6 sm:mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="/explore"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/explore');
                  }}
                  className="btn-serenaire btn-serenaire-primary"
                >
                  <span>{copy.hero.searchCta}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <a
                  href="/compare"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/compare');
                  }}
                  className="btn-serenaire btn-serenaire-ghost"
                >
                  {copy.nav.compare}
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="surface-card overflow-hidden aspect-[4/3] sm:aspect-[16/10] lg:aspect-auto lg:h-full lg:min-h-[440px] relative shadow-[var(--shadow-tinted)]">
                <img
                  src={HERO_PAKISTAN_IMAGE}
                  alt="Dry-stone luxury lodge overlooking Hunza Valley and Rakaposhi peaks in Pakistan"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 bg-gradient-to-t from-black/80 via-black/35 to-transparent text-[#f7f5ef]">
                  <p className="text-xs font-mono-tabular opacity-90">
                    Hunza Valley · Gilgit-Baltistan · 2,438 m
                  </p>
                  <p className="font-display text-lg sm:text-xl font-semibold mt-1">
                    Rakaposhi Stone Terrace
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Real Database Search Bar */}
          <form
            onSubmit={handleSearch}
            className="mt-8 sm:mt-10 surface-card p-4 sm:p-5 shadow-[var(--shadow-tinted)] grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-12 gap-3 items-end"
          >
            <div className="col-span-2 sm:col-span-4 lg:col-span-4 min-w-0">
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                {copy.nav.destinations}
              </label>
              <input
                type="text"
                list="pk-destinations-list"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder={copy.hero.destinationPlaceholder}
                className="w-full min-w-0 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
              <datalist id="pk-destinations-list">
                {destinations.map((d) => (
                  <option key={d.id} value={d.name} />
                ))}
              </datalist>
            </div>

            <div className="col-span-1 sm:col-span-2 lg:col-span-2 min-w-0">
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                {copy.hero.checkIn}
              </label>
              <input
                type="date"
                value={checkIn}
                onChange={(e) => setCheckIn(e.target.value)}
                className="w-full min-w-0 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 sm:px-3 py-2.5 text-xs sm:text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
            </div>

            <div className="col-span-1 sm:col-span-2 lg:col-span-2 min-w-0">
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                {copy.hero.checkOut}
              </label>
              <input
                type="date"
                value={checkOut}
                onChange={(e) => setCheckOut(e.target.value)}
                className="w-full min-w-0 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 sm:px-3 py-2.5 text-xs sm:text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
            </div>

            <div className="col-span-1 sm:col-span-1 lg:col-span-1 min-w-0">
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                {copy.hero.guests}
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={guests}
                onChange={(e) => setGuests(e.target.value)}
                className="w-full min-w-0 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2.5 text-sm font-mono-tabular"
              />
            </div>

            <div className="col-span-1 sm:col-span-1 lg:col-span-1 min-w-0">
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                {copy.hero.rooms}
              </label>
              <input
                type="number"
                min={1}
                max={6}
                value={rooms}
                onChange={(e) => setRooms(e.target.value)}
                className="w-full min-w-0 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2.5 text-sm font-mono-tabular"
              />
            </div>

            <div className="col-span-2 sm:col-span-2 lg:col-span-2">
              <button type="submit" className="btn-serenaire btn-serenaire-primary w-full !py-3">
                <Search className="w-4 h-4" aria-hidden="true" />
                <span>{copy.hero.searchCta}</span>
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Featured & Top-Rated Hotels */}
      <section className="py-16 lg:py-20">
        <div className="container-serenaire">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight">
                {copy.sections.featuredTitle}
              </h2>
              <p className="text-[var(--text-secondary)] mt-2 max-w-2xl">
                {copy.sections.featuredSub}
              </p>
            </div>
            <a
              href="/explore"
              onClick={(e) => {
                e.preventDefault();
                navigate('/explore');
              }}
              className="btn-serenaire btn-serenaire-ghost"
            >
              View all hotels
            </a>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((k) => (
                <div key={k} className="surface-card h-96 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {featuredHotels.map((hotel) => (
                <HotelCard key={hotel.id} hotel={hotel} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Pakistan Destinations Discovery */}
      <section className="py-16 lg:py-20 border-y border-[var(--border)] bg-[var(--surface-elevated)]">
        <div className="container-serenaire">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight">
                {copy.sections.destinationsTitle}
              </h2>
              <p className="text-[var(--text-secondary)] mt-2 max-w-2xl">
                {copy.sections.destinationsSub}
              </p>
            </div>
            <a
              href="/destinations"
              onClick={(e) => {
                e.preventDefault();
                navigate('/destinations');
              }}
              className="btn-serenaire btn-serenaire-ghost"
            >
              Explore 12 regions
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {destinations.slice(0, 8).map((dest) => {
              const name = locale === 'ur' ? dest.nameUr : dest.name;
              return (
                <article
                  key={dest.id}
                  onClick={() => navigate(`/destinations/${dest.slug}`)}
                  className="surface-card overflow-hidden cursor-pointer group flex flex-col"
                >
                  <div className="aspect-[4/3] overflow-hidden bg-[var(--surface-sage)]">
                    <img
                      src={getDestinationImage(dest.slug)}
                      alt={dest.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {dest.region} · {dest.bestSeason}
                      </p>
                      <h3 className="font-display text-xl font-semibold mt-1">{name}</h3>
                    </div>
                    <div className="mt-3 pt-3 border-t border-[var(--border)] flex items-center justify-between text-xs font-mono-tabular">
                      <span>{dest.hotelCount} verified stays</span>
                      <span className="text-[var(--accent)] font-medium">
                        {dest.averagePricePkr
                          ? `Avg ${formatPkr(dest.averagePricePkr, locale)}`
                          : 'Opening soon'}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Best Value & Why Choose SERENAIRE */}
      <section className="py-16 lg:py-20">
        <div className="container-serenaire">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight">
              {copy.sections.valueTitle}
            </h2>
            <p className="text-[var(--text-secondary)] mt-2">{copy.sections.valueSub}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-16">
            {valueHotels.map((hotel) => (
              <HotelCard key={hotel.id} hotel={hotel} />
            ))}
          </div>

          <div className="border-t border-[var(--border)] pt-14">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mb-8">
              {copy.sections.whyTitle}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="space-y-2.5">
                <Star className="w-5 h-5 text-[var(--gold)]" aria-hidden="true" />
                <h3 className="font-semibold text-lg font-sans">Transparent Rates & Ratings</h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  Compare nightly PKR pricing, guest scores, food ratings, and Halal dining before contacting a property.
                </p>
              </div>
              <div className="space-y-2.5">
                <PhoneCall className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
                <h3 className="font-semibold text-lg font-sans">Direct Hotel Connection</h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  Send stay inquiries straight to the property front desk, reach them via WhatsApp or phone, or confirm a reservation online.
                </p>
              </div>
              <div className="space-y-2.5">
                <ShieldCheck className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
                <h3 className="font-semibold text-lg font-sans">Verified Pakistan Properties</h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  Every hotel passes owner verification and inventory checks across Gilgit-Baltistan, KPK, Punjab, Islamabad, and Kashmir.
                </p>
              </div>
            </div>
          </div>

          {/* Hotel Owner CTA */}
          <div className="mt-16 surface-sage p-8 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent)] mb-2">
                <Building2 className="w-4 h-4" aria-hidden="true" />
                <span>Partner Hospitality Portal</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold">
                {copy.sections.ownerCtaTitle}
              </h2>
              <p className="text-sm sm:text-base text-[var(--text-secondary)] mt-2">
                {copy.sections.ownerCtaSub}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/owner')}
                className="btn-serenaire btn-serenaire-primary"
              >
                <Compass className="w-4 h-4" aria-hidden="true" />
                <span>{copy.sections.ownerCtaBtn}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
