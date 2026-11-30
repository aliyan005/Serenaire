import { useEffect, useState } from 'react';
import { PhoneCall, Scale, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AMENITY_LABELS, UI_COPY } from '../i18n/translations';
import { apiRequest, formatPkr } from '../lib/api';
import { getHotelGallery } from '../lib/hotelMedia';
import type { HotelDto, RoomTypeDto } from '../types/api';

interface ComparedHotel extends HotelDto {
  rooms: RoomTypeDto[];
}

interface CompareBadges {
  bestRatedId?: string | null;
  lowestPriceId?: string | null;
  bestValueId?: string | null;
}

export function ComparePage() {
  const { compareList, toggleCompare, clearCompare, navigate, locale } = useApp();
  const copy = UI_COPY[locale];

  const [allHotels, setAllHotels] = useState<HotelDto[]>([]);
  const [compared, setCompared] = useState<ComparedHotel[]>([]);
  const [badges, setBadges] = useState<CompareBadges>({});

  useEffect(() => {
    apiRequest<{ hotels: HotelDto[] }>('/api/hotels?pageSize=24').then((res) =>
      setAllHotels(res.hotels)
    );
  }, []);

  useEffect(() => {
    if (compareList.length === 0) {
      setCompared([]);
      setBadges({});
      return;
    }
    const ids = compareList.map((h) => h.id).join(',');
    apiRequest<{ hotels: ComparedHotel[]; badges: CompareBadges }>(
      `/api/compare?ids=${encodeURIComponent(ids)}`
    ).then((res) => {
      setCompared(res.hotels);
      setBadges(res.badges);
    });
  }, [compareList]);

  return (
    <section className="pt-24 pb-20">
      <div className="container-serenaire">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-8 border-b border-[var(--border)]">
          <div>
            <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight">
              Compare Up to 3 Hotels
            </h1>
            <p className="text-[var(--text-secondary)] mt-2">
              Side-by-side comparison of PKR pricing, ratings, food quality, facilities, and cancellation policies.
            </p>
          </div>
          {compareList.length > 0 && (
            <button
              type="button"
              onClick={clearCompare}
              className="btn-serenaire btn-serenaire-ghost text-xs"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Selection</span>
            </button>
          )}
        </div>

        {/* Quick hotel picker when < 3 selected */}
        {compareList.length < 3 && allHotels.length > 0 && (
          <div className="mt-6 surface-sage p-5">
            <p className="text-xs font-medium text-[var(--accent)] mb-3">
              Select properties to add ({compareList.length}/3 selected)
            </p>
            <div className="flex flex-wrap gap-2">
              {allHotels.map((h) => {
                const selected = compareList.some((c) => c.id === h.id);
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => toggleCompare(h)}
                    className={`btn-serenaire !py-2 !px-3.5 text-xs ${
                      selected ? 'btn-serenaire-primary' : 'btn-serenaire-ghost bg-[var(--surface)]'
                    }`}
                  >
                    {h.name} · {h.city}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {compared.length === 0 ? (
          <div className="mt-10 surface-card p-12 text-center">
            <Scale className="w-8 h-8 text-[var(--accent)] mx-auto mb-3" aria-hidden="true" />
            <h2 className="font-display text-2xl font-semibold">Select hotels above to compare</h2>
            <p className="text-sm text-[var(--text-secondary)] mt-2">
              Pick any 2 or 3 properties to inspect real nightly rates, guest scores, and direct hotel contact lines.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Stacked Comparison Cards */}
            <div className="mt-8 space-y-5 md:hidden">
              {compared.map((h) => {
                const labels: string[] = [];
                if (badges.bestRatedId === h.id) labels.push('Best Rated');
                if (badges.lowestPriceId === h.id) labels.push('Lowest Price');
                if (badges.bestValueId === h.id) labels.push('Best Value');
                return (
                  <article key={h.id} className="surface-card p-4 space-y-3">
                    <div className="aspect-[16/10] rounded-[8px] overflow-hidden bg-[var(--surface-sage)]">
                      <img
                        src={getHotelGallery(h.slug, h.images)[0]}
                        alt={h.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div>
                      {labels.length > 0 && (
                        <p className="text-xs font-medium text-[var(--accent)]">
                          {labels.join(' · ')}
                        </p>
                      )}
                      <h3 className="font-display text-xl font-semibold mt-0.5">{h.name}</h3>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {h.city} · {h.category} · {h.starRating}-Star
                      </p>
                    </div>
                    <dl className="divide-y divide-[var(--border)] text-xs">
                      <div className="py-2 flex justify-between gap-2">
                        <dt className="text-[var(--text-secondary)]">Starting Price</dt>
                        <dd className="font-mono-tabular font-bold">
                          {formatPkr(h.startingPricePkr, locale)} {copy.actions.perNight}
                        </dd>
                      </div>
                      <div className="py-2 flex justify-between gap-2">
                        <dt className="text-[var(--text-secondary)]">Guest / Food Score</dt>
                        <dd className="font-mono-tabular">
                          ★ {h.guestRating.toFixed(1)} · Food {h.foodRating.toFixed(1)} ({h.reviewCount})
                        </dd>
                      </div>
                      <div className="py-2 flex justify-between gap-2">
                        <dt className="text-[var(--text-secondary)]">Dining</dt>
                        <dd className="text-end">
                          {h.breakfastIncluded ? 'Breakfast Included' : 'Room Only'} ·{' '}
                          {h.halalFoodAvailable ? 'Halal Certified' : 'Ask Desk'}
                        </dd>
                      </div>
                      <div className="py-2">
                        <dt className="text-[var(--text-secondary)] mb-1">Facilities</dt>
                        <dd>
                          {h.amenities.map((c) => AMENITY_LABELS[c]?.[locale] ?? c).join(' · ')}
                        </dd>
                      </div>
                    </dl>
                    <button
                      type="button"
                      onClick={() => navigate(`/hotels/${h.slug}`)}
                      className="btn-serenaire btn-serenaire-primary w-full text-xs"
                    >
                      <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{copy.actions.viewAndContact}</span>
                    </button>
                  </article>
                );
              })}
            </div>

            {/* Desktop Side-by-Side Comparison Matrix */}
            <div className="mt-8 hidden md:block overflow-x-auto surface-card">
              <table className="w-full min-w-[720px] text-sm text-start border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)]">
                    <th className="p-5 text-start font-semibold text-[var(--text-secondary)] w-48 align-top">
                      Property
                    </th>
                  {compared.map((h) => {
                    const labels: string[] = [];
                    if (badges.bestRatedId === h.id) labels.push('Best Rated');
                    if (badges.lowestPriceId === h.id) labels.push('Lowest Price');
                    if (badges.bestValueId === h.id) labels.push('Best Value');
                    return (
                      <th key={h.id} className="p-5 text-start align-top border-s border-[var(--border)]">
                        <div className="aspect-[16/10] rounded-[8px] overflow-hidden mb-3 bg-[var(--surface-sage)]">
                          <img
                            src={getHotelGallery(h.slug, h.images)[0]}
                            alt={h.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        {labels.length > 0 && (
                          <p className="text-xs font-medium text-[var(--accent)] mb-1">
                            {labels.join(' · ')}
                          </p>
                        )}
                        <h3 className="font-display text-xl font-semibold">{h.name}</h3>
                        <p className="text-xs text-[var(--text-secondary)] font-normal mt-0.5">
                          {h.city} · {h.category}
                        </p>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                <tr>
                  <td className="p-4 font-medium text-[var(--text-secondary)]">Starting Price</td>
                  {compared.map((h) => (
                    <td key={h.id} className="p-4 border-s border-[var(--border)] font-mono-tabular font-bold text-base">
                      {formatPkr(h.startingPricePkr, locale)} {copy.actions.perNight}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-medium text-[var(--text-secondary)]">Star Rating</td>
                  {compared.map((h) => (
                    <td key={h.id} className="p-4 border-s border-[var(--border)] font-mono-tabular">
                      {h.starRating}-Star
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-medium text-[var(--text-secondary)]">Guest Rating</td>
                  {compared.map((h) => (
                    <td key={h.id} className="p-4 border-s border-[var(--border)] font-mono-tabular">
                      {h.guestRating.toFixed(1)} / 5.0 ({h.reviewCount} reviews)
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-medium text-[var(--text-secondary)]">Food Rating</td>
                  {compared.map((h) => (
                    <td key={h.id} className="p-4 border-s border-[var(--border)] font-mono-tabular">
                      {h.foodRating.toFixed(1)} / 5.0
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-medium text-[var(--text-secondary)]">Room Options</td>
                  {compared.map((h) => (
                    <td key={h.id} className="p-4 border-s border-[var(--border)] text-xs">
                      {h.rooms.map((r) => `${r.name} (${formatPkr(r.basePricePkr, locale)})`).join(' · ')}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-medium text-[var(--text-secondary)]">Breakfast & Halal</td>
                  {compared.map((h) => (
                    <td key={h.id} className="p-4 border-s border-[var(--border)] text-xs">
                      {h.breakfastIncluded ? 'Breakfast Included' : 'Room Only'} ·{' '}
                      {h.halalFoodAvailable ? 'Halal Certified' : 'Ask Desk'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-medium text-[var(--text-secondary)]">Facilities</td>
                  {compared.map((h) => (
                    <td key={h.id} className="p-4 border-s border-[var(--border)] text-xs text-[var(--text-secondary)]">
                      {h.amenities.map((c) => AMENITY_LABELS[c]?.[locale] ?? c).join(' · ')}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-medium text-[var(--text-secondary)]">Cancellation Policy</td>
                  {compared.map((h) => (
                    <td key={h.id} className="p-4 border-s border-[var(--border)] text-xs">
                      {h.cancellationPolicy}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-medium text-[var(--text-secondary)]">Direct Action</td>
                  {compared.map((h) => (
                    <td key={h.id} className="p-4 border-s border-[var(--border)]">
                      <button
                        type="button"
                        onClick={() => navigate(`/hotels/${h.slug}`)}
                        className="btn-serenaire btn-serenaire-primary !py-2 !px-4 text-xs"
                      >
                        <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{copy.actions.viewAndContact}</span>
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
    </section>
  );
}
