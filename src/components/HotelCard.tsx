import { useState } from 'react';
import { Bookmark, Check, PhoneCall, Scale, Star } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AMENITY_LABELS, UI_COPY } from '../i18n/translations';
import { formatPkr } from '../lib/api';
import { getHotelGallery } from '../lib/hotelMedia';
import type { HotelDto } from '../types/api';

export function HotelCard({ hotel }: { hotel: HotelDto }) {
  const { navigate, locale, compareList, toggleCompare, savedIds, toggleSaved } = useApp();
  const [imgError, setImgError] = useState(false);
  const copy = UI_COPY[locale];

  const gallery = getHotelGallery(hotel.slug, hotel.images);
  const coverSrc = gallery[0];
  const inCompare = compareList.some((h) => h.id === hotel.id);
  const isSaved = savedIds.includes(hotel.id);

  const displayName = locale === 'ur' && hotel.nameUr ? hotel.nameUr : hotel.name;
  const topAmenities = hotel.amenities
    .slice(0, 3)
    .map((code) => AMENITY_LABELS[code]?.[locale] ?? code)
    .join(' · ');

  return (
    <article className="surface-card overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5">
      <div
        onClick={() => navigate(`/hotels/${hotel.slug}`)}
        className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--surface-sage)] cursor-pointer"
      >
        {!imgError && coverSrc ? (
          <img
            src={coverSrc}
            alt={hotel.name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-500 hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[var(--surface-sage)] to-[var(--surface-elevated)]">
            <span className="font-display text-xl font-semibold text-[var(--text-primary)]">
              {displayName}
            </span>
            <span className="text-xs text-[var(--text-secondary)] mt-1">{hotel.city}</span>
          </div>
        )}
      </div>

      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
        <div>
          {/* Unboxed clean metadata with typographic separators */}
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span className="truncate">
              {hotel.city} · {hotel.category} · {hotel.starRating}-Star
            </span>
            <button
              type="button"
              onClick={() => toggleSaved(hotel.id)}
              aria-label={isSaved ? 'Remove from saved hotels' : 'Save hotel'}
              className="p-1.5 rounded-full hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer shrink-0"
            >
              <Bookmark
                className={`w-4 h-4 ${
                  isSaved ? 'fill-[var(--accent)] text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                }`}
              />
            </button>
          </div>

          <h3
            onClick={() => navigate(`/hotels/${hotel.slug}`)}
            className="font-display text-xl font-semibold mt-1.5 cursor-pointer hover:text-[var(--accent)] transition-colors"
          >
            {displayName}
          </h3>

          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)] font-mono-tabular">
              <Star className="w-3.5 h-3.5 fill-[var(--gold)] text-[var(--gold)]" aria-hidden="true" />
              {hotel.guestRating.toFixed(1)}
            </span>
            <span aria-hidden="true">·</span>
            <span>Food {hotel.foodRating.toFixed(1)}</span>
            <span aria-hidden="true">·</span>
            <span>{hotel.reviewCount} reviews</span>
          </div>

          <p className="mt-2.5 text-xs text-[var(--text-secondary)] line-clamp-1">
            {topAmenities || hotel.address}
          </p>
        </div>

        <div className="pt-4 border-t border-[var(--border)] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <span className="font-mono-tabular text-lg font-bold text-[var(--text-primary)]">
              {formatPkr(hotel.startingPricePkr, locale)}
            </span>
            <span className="text-xs text-[var(--text-secondary)] ms-1">
              {copy.actions.perNight}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => toggleCompare(hotel)}
              className={`btn-serenaire !py-2 !px-3 text-xs justify-center ${
                inCompare ? 'btn-serenaire-primary' : 'btn-serenaire-ghost'
              }`}
              title="Add to hotel comparison"
            >
              {inCompare ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Scale className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span className="truncate">
                {inCompare ? copy.actions.compareAdded : copy.actions.compareAdd}
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate(`/hotels/${hotel.slug}`)}
              className="btn-serenaire btn-serenaire-primary !py-2 !px-3.5 text-xs justify-center"
            >
              <PhoneCall className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{copy.actions.viewAndContact}</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
