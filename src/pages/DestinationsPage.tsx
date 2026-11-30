import { useEffect, useState } from 'react';
import { ArrowLeft, Compass, MapPin, Mountain } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest, formatPkr } from '../lib/api';
import { getDestinationImage } from '../lib/hotelMedia';
import { HotelCard } from '../components/HotelCard';
import type { AttractionDto, DestinationDto, HotelDto } from '../types/api';

export function DestinationsPage({ slug }: { slug?: string }) {
  const { navigate, locale } = useApp();
  const [destinations, setDestinations] = useState<DestinationDto[]>([]);
  const [detail, setDetail] = useState<{
    destination: DestinationDto;
    attractions: AttractionDto[];
    hotels: HotelDto[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    if (slug) {
      apiRequest<{
        destination: DestinationDto;
        attractions: AttractionDto[];
        hotels: HotelDto[];
      }>(`/api/destinations/${encodeURIComponent(slug)}`)
        .then((res) => {
          if (active) setDetail(res);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      setDetail(null);
      apiRequest<{ destinations: DestinationDto[] }>('/api/destinations')
        .then((res) => {
          if (active) setDestinations(res.destinations);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <section className="pt-28 pb-20 container-serenaire">
        <div className="h-72 surface-card animate-pulse" />
      </section>
    );
  }

  if (slug && detail) {
    const dest = detail.destination;
    return (
      <section className="pt-24 pb-20">
        <div className="container-serenaire">
          <button
            type="button"
            onClick={() => navigate('/destinations')}
            className="btn-serenaire btn-serenaire-ghost !py-2 !px-4 text-xs mb-6"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>All Destinations</span>
          </button>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 aspect-[16/10] surface-card overflow-hidden">
              <img
                src={getDestinationImage(dest.slug)}
                alt={dest.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="lg:col-span-5 surface-card p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {dest.region} · Best season: {dest.bestSeason}
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-semibold mt-2">
                  {locale === 'ur' ? dest.nameUr : dest.name}
                </h1>
                <p className="text-sm text-[var(--text-secondary)] mt-3 leading-relaxed">
                  {locale === 'ur' ? dest.descriptionUr : dest.description}
                </p>
                <p className="text-sm text-[var(--text-secondary)] mt-4 pt-4 border-t border-[var(--border)]">
                  <strong className="text-[var(--text-primary)]">Getting there:</strong>{' '}
                  {dest.travelInfo}
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-[var(--border)] grid grid-cols-3 gap-2 sm:gap-3 text-center">
                <div className="min-w-0">
                  <span className="font-mono-tabular text-base sm:text-lg font-bold block truncate">
                    {dest.hotelCount}
                  </span>
                  <span className="text-[11px] sm:text-xs text-[var(--text-secondary)]">Stays</span>
                </div>
                <div className="min-w-0">
                  <span className="font-mono-tabular text-sm sm:text-lg font-bold block truncate">
                    {dest.averagePricePkr ? formatPkr(dest.averagePricePkr, locale) : '—'}
                  </span>
                  <span className="text-[11px] sm:text-xs text-[var(--text-secondary)]">Avg / night</span>
                </div>
                <div className="min-w-0">
                  <span className="font-mono-tabular text-base sm:text-lg font-bold block truncate">
                    {dest.elevationMeters ? `${dest.elevationMeters} m` : '—'}
                  </span>
                  <span className="text-[11px] sm:text-xs text-[var(--text-secondary)]">Elevation</span>
                </div>
              </div>
            </div>
          </div>

          {detail.attractions.length > 0 && (
            <div className="mt-14 border-t border-[var(--border)] pt-10">
              <h2 className="font-display text-2xl font-semibold mb-6">
                Nearby Tourist Attractions
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {detail.attractions.map((attr) => (
                  <div key={attr.id} className="surface-card p-5">
                    <p className="text-xs text-[var(--accent)] font-medium">
                      {attr.category}
                      {attr.distanceKm ? ` · ${attr.distanceKm} km away` : ''}
                    </p>
                    <h3 className="font-semibold text-lg font-sans mt-1">{attr.name}</h3>
                    <p className="text-sm text-[var(--text-secondary)] mt-1.5">
                      {attr.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-14 border-t border-[var(--border)] pt-10">
            <h2 className="font-display text-2xl font-semibold mb-6">
              Available Hotels in {dest.name}
            </h2>
            {detail.hotels.length === 0 ? (
              <div className="surface-sage p-8 text-center">
                <p className="text-sm text-[var(--text-secondary)]">
                  Properties in {dest.name} are currently onboarding. Hotel owners in this region can list directly via the Partner Portal.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/owner')}
                  className="btn-serenaire btn-serenaire-primary mt-4 text-xs"
                >
                  List a Property in {dest.name}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {detail.hotels.map((hotel) => (
                  <HotelCard key={hotel.id} hotel={hotel} />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="pt-24 pb-20">
      <div className="container-serenaire">
        <div className="max-w-2xl pb-8 border-b border-[var(--border)]">
          <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight">
            Destinations Across Pakistan
          </h1>
          <p className="text-[var(--text-secondary)] mt-2">
            Explore twelve signature valleys and heritage cities with live property counts, travel seasons, and attractions.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {destinations.map((dest) => (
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
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {dest.region} · {dest.bestSeason}
                    </span>
                  </p>
                  <h2 className="font-display text-2xl font-semibold mt-1.5">
                    {locale === 'ur' ? dest.nameUr : dest.name}
                  </h2>
                  <p className="text-sm text-[var(--text-secondary)] mt-2 line-clamp-2">
                    {locale === 'ur' ? dest.descriptionUr : dest.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-[var(--border)] flex items-center justify-between text-xs font-mono-tabular">
                  <span className="inline-flex items-center gap-1">
                    <Compass className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                    {dest.hotelCount} stays
                  </span>
                  <span>
                    {dest.averagePricePkr
                      ? `Avg ${formatPkr(dest.averagePricePkr, locale)}`
                      : 'Onboarding'}
                  </span>
                  {dest.elevationMeters && (
                    <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                      <Mountain className="w-3.5 h-3.5" aria-hidden="true" />
                      {dest.elevationMeters}m
                    </span>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
