import hunzaHeroImg from '../assets/images/hero_hunza_sanctuary_1795969547831.jpg';
import skarduLakeImg from '../assets/images/hotel_skardu_lake_1795969548751.jpg';
import islamabadCrestImg from '../assets/images/hotel_islamabad_crest_1795969548869.jpg';
import lahoreHaveliImg from '../assets/images/hotel_lahore_haveli_1795969551416.jpg';
import swatRiverImg from '../assets/images/hotel_swat_river_1795969550437.jpg';
import neelumChaletImg from '../assets/images/hotel_neelum_chalet_1795969550408.jpg';

export const HERO_PAKISTAN_IMAGE = hunzaHeroImg;

const HOTEL_MEDIA_BY_SLUG: Record<string, string[]> = {
  'rakaposhi-stone-terrace-hunza': [hunzaHeroImg, skarduLakeImg],
  'kachura-pine-pavilion-skardu': [skarduLakeImg, hunzaHeroImg],
  'margalla-crest-house-islamabad': [islamabadCrestImg, lahoreHaveliImg],
  'diwan-courtyard-haveli-lahore': [lahoreHaveliImg, islamabadCrestImg],
  'mingora-cedar-river-lodge-swat': [swatRiverImg, neelumChaletImg],
  'keran-mist-chalets-neelum': [neelumChaletImg, swatRiverImg],
};

const DESTINATION_MEDIA_BY_SLUG: Record<string, string> = {
  hunza: hunzaHeroImg,
  skardu: skarduLakeImg,
  gilgit: hunzaHeroImg,
  islamabad: islamabadCrestImg,
  lahore: lahoreHaveliImg,
  murree: islamabadCrestImg,
  swat: swatRiverImg,
  naran: swatRiverImg,
  kaghan: neelumChaletImg,
  chitral: hunzaHeroImg,
  'fairy-meadows': skarduLakeImg,
  'neelum-valley': neelumChaletImg,
};

export function getHotelGallery(slug: string, customImages: string[] = []): string[] {
  if (customImages.length > 0) return customImages;
  return HOTEL_MEDIA_BY_SLUG[slug] ?? [hunzaHeroImg];
}

export function getDestinationImage(slug: string): string {
  return DESTINATION_MEDIA_BY_SLUG[slug] ?? hunzaHeroImg;
}
