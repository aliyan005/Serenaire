import { useEffect, useState } from 'react';
import { Scale, SlidersHorizontal, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AMENITY_LABELS } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import { HotelCard } from '../components/HotelCard';
import type { DestinationDto, HotelDto } from '../types/api';

const CATEGORIES = [
  'all',
  'Luxury Resort',
  'Boutique Heritage',
  'Mountain Lodge',
  'City Hotel',
  'Eco Retreat',
];

const AMENITY_CODES = Object.keys(AMENITY_LABELS);

export function ExplorePage() {
  const { searchQuery, navigate, locale, compareList, clearCompare } = useApp();
  const initialParams = new URLSearchParams(searchQuery);

  const [q, setQ] = useState(initialParams.get('q') ?? '');
  const [destination, setDestination] = useState(initialParams.get('destination') ?? '');
  const [category, setCategory] = useState('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minStars, setMinStars] = useState('0');
  const [minRating, setMinRating] = useState('0');
  const [minFoodRating, setMinFoodRating] = useState('0');
  const [breakfast, setBreakfast] = useState(false);
  const [halal, setHalal] = useState(false);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [checkIn, setCheckIn] = useState(initialParams.get('checkIn') ?? '');
  const [checkOut, setCheckOut] = useState(initialParams.get('checkOut') ?? '');
  const [guests, setGuests] = useState(initialParams.get('guests') ?? '');
  const [rooms, setRooms] = useState(initialParams.get('rooms') ?? '1');
  const [sort, setSort] = useState('recommended');
  const [page, setPage] = useState(1);

  const [destinations, setDestinations] = useState<DestinationDto[]>([]);
  const [hotels, setHotels] = useState<HotelDto[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    apiRequest<{ destinations: DestinationDto[] }>('/api/destinations')
      .then((res) => setDestinations(res.destinations))
      .catch(() => {
        // Ignore destination filter preload error
      });
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (destination.trim()) params.set('destination', destination.trim());
    if (category !== 'all') params.set('category', category);
    if (minPrice) params.set('minPrice', minPrice);
    if (maxPrice) params.set('maxPrice', maxPrice);
    if (Number(minStars) > 0) params.set('minStars', minStars);
    if (Number(minRating) > 0) params.set('minRating', minRating);
    if (Number(minFoodRating) > 0) params.set('minFoodRating', minFoodRating);
    if (breakfast) params.set('breakfast', 'true');
    if (halal) params.set('halal', 'true');
    if (selectedAmenities.length > 0) params.set('amenities', selectedAmenities.join(','));
    if (checkIn && checkOut) {
      params.set('checkIn', checkIn);
      params.set('checkOut', checkOut);
    }
    if (guests) params.set('guests', guests);
    if (rooms) params.set('rooms', rooms);
    params.set('sort', sort);
    params.set('page', String(page));

    apiRequest<{ hotels: HotelDto[]; total: number; totalPages: number }>(
      `/api/hotels?${params.toString()}`
    )
      .then((res) => {
        if (!active) return;
        setHotels(res.hotels);
        setTotal(res.total);
        setTotalPages(res.totalPages);
      })
      .catch(() => {
        if (!active) return;
        setHotels([]);
        setTotal(0);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    q,
    destination,
    category,
    minPrice,
    maxPrice,
    minStars,
    minRating,
    minFoodRating,
    breakfast,
    halal,
    selectedAmenities,
    checkIn,
    checkOut,
    guests,
    rooms,
    sort,
    page,
  ]);

  const toggleAmenity = (code: string) => {
    setPage(1);
    setSelectedAmenities((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const resetFilters = () => {
    setQ('');
    setDestination('');
    setCategory('all');
    setMinPrice('');
    setMaxPrice('');
    setMinStars('0');
    setMinRating('0');
    setMinFoodRating('0');
    setBreakfast(false);
    setHalal(false);
    setSelectedAmenities([]);
    setCheckIn('');
    setCheckOut('');
    setGuests('');
    setRooms('1');
    setSort('recommended');
    setPage(1);
  };

  return (
    <section className={`pt-24 ${compareList.length > 0 ? 'pb-32' : 'pb-20'}`}>
      <div className="container-serenaire">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-8 border-b border-[var(--border)]">
          <div>
            <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight">
              Explore Hotels Across Pakistan
            </h1>
            <p className="text-[var(--text-secondary)] mt-2">
              <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                {total}
              </span>{' '}
              verified properties available · Compare prices, ratings & contact directly
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              className="btn-serenaire btn-serenaire-ghost lg:hidden"
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              <span>Filters</span>
            </button>

            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              aria-label="Sort hotels"
              className="rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            >
              <option value="recommended">Recommended</option>
              <option value="price_asc">Lowest Price (PKR)</option>
              <option value="price_desc">Highest Price (PKR)</option>
              <option value="rating_desc">Highest Guest Rating</option>
              <option value="most_reviewed">Most Reviewed</option>
              <option value="best_value">Best Value</option>
            </select>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Filters Sidebar */}
          <aside
            className={`lg:col-span-3 surface-card p-5 space-y-6 ${
              filtersOpen ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-base font-sans">Refine Stays</h2>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Reset all
                </button>
                <button
                  type="button"
                  onClick={() => setFiltersOpen(false)}
                  className="lg:hidden icon-btn !w-8 !h-8"
                  aria-label="Close filters"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Search name or city
              </label>
              <input
                type="text"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                placeholder="e.g. Hunza, Haveli..."
                className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Destination / Region
              </label>
              <select
                value={destination}
                onChange={(e) => {
                  setDestination(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
              >
                <option value="">All Pakistan</option>
                {destinations.map((d) => (
                  <option key={d.id} value={d.slug}>
                    {d.name} ({d.hotelCount})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c === 'all' ? 'All Categories' : c}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Min PKR
                </label>
                <input
                  type="number"
                  value={minPrice}
                  onChange={(e) => {
                    setMinPrice(e.target.value);
                    setPage(1);
                  }}
                  placeholder="10000"
                  className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Max PKR
                </label>
                <input
                  type="number"
                  value={maxPrice}
                  onChange={(e) => {
                    setMaxPrice(e.target.value);
                    setPage(1);
                  }}
                  placeholder="60000"
                  className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-sm font-mono-tabular"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Min Stars
                </label>
                <select
                  value={minStars}
                  onChange={(e) => setMinStars(e.target.value)}
                  className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-sm"
                >
                  <option value="0">Any</option>
                  <option value="3">3+ Stars</option>
                  <option value="4">4+ Stars</option>
                  <option value="5">5 Stars</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Guest Score
                </label>
                <select
                  value={minRating}
                  onChange={(e) => setMinRating(e.target.value)}
                  className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-sm"
                >
                  <option value="0">Any</option>
                  <option value="4">4.0+</option>
                  <option value="4.5">4.5+</option>
                  <option value="4.8">4.8+</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Food Rating
              </label>
              <select
                value={minFoodRating}
                onChange={(e) => setMinFoodRating(e.target.value)}
                className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-sm"
              >
                <option value="0">Any</option>
                <option value="4">4.0+</option>
                <option value="4.5">4.5+</option>
              </select>
            </div>

            <div className="space-y-2 border-t border-[var(--border)] pt-4">
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={breakfast}
                  onChange={(e) => setBreakfast(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>Breakfast included</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={halal}
                  onChange={(e) => setHalal(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>Halal food certified</span>
              </label>
            </div>

            <div className="space-y-2 border-t border-[var(--border)] pt-4">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Facilities & Views
              </p>
              <div className="grid grid-cols-1 gap-2">
                {AMENITY_CODES.map((code) => (
                  <label key={code} className="flex items-center gap-2.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedAmenities.includes(code)}
                      onChange={() => toggleAmenity(code)}
                      className="accent-[var(--accent)]"
                    />
                    <span>{AMENITY_LABELS[code][locale]}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2 border-t border-[var(--border)] pt-4">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Availability Dates
              </p>
              <input
                type="date"
                value={checkIn}
                onChange={(e) => setCheckIn(e.target.value)}
                aria-label="Check-in date"
                className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-xs font-mono-tabular"
              />
              <input
                type="date"
                value={checkOut}
                onChange={(e) => setCheckOut(e.target.value)}
                aria-label="Check-out date"
                className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-xs font-mono-tabular"
              />
            </div>
          </aside>

          {/* Results Grid */}
          <div className="lg:col-span-9">
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {[1, 2, 3, 4].map((k) => (
                  <div key={k} className="surface-card h-96 animate-pulse" />
                ))}
              </div>
            ) : hotels.length === 0 ? (
              <div className="surface-card p-12 text-center">
                <h3 className="font-display text-2xl font-semibold">No matching hotels found</h3>
                <p className="text-sm text-[var(--text-secondary)] mt-2">
                  Adjust your price ceiling, region, or dates to discover available properties across Pakistan.
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="btn-serenaire btn-serenaire-primary mt-6"
                >
                  Clear All Filters
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {hotels.map((hotel) => (
                    <HotelCard key={hotel.id} hotel={hotel} />
                  ))}
                </div>

                {totalPages > 1 && (
                  <div className="mt-10 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="btn-serenaire btn-serenaire-ghost disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <span className="font-mono-tabular text-sm text-[var(--text-secondary)]">
                      Page {page} of {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="btn-serenaire btn-serenaire-ghost disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Comparison Tray Bar */}
        {compareList.length > 0 && (
          <div className="fixed bottom-4 inset-x-4 z-40 max-w-3xl mx-auto surface-card px-4 sm:px-5 py-3 shadow-[var(--shadow-tinted)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm min-w-0">
              <Scale className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
              <span className="truncate">
                <strong className="font-mono-tabular">{compareList.length}</strong>/3:{' '}
                {compareList.map((h) => h.name).join(' · ')}
              </span>
            </div>
            <div className="flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={clearCompare}
                className="icon-btn !w-8 !h-8"
                aria-label="Clear comparison"
              >
                <X className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/compare')}
                className="btn-serenaire btn-serenaire-primary !py-2 !px-4 text-xs flex-1 sm:flex-none"
              >
                Compare Now
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
