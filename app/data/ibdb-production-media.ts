export type IbdbProductionMedia = {
  productionUrl: string;
  imageUrl: string;
  alt: string;
};

// Only add a record when its IBDB production page, dates, theatre, and media have
// been checked together. Title-only matching can silently select the wrong revival.
export const ibdbProductionMedia: Record<string, IbdbProductionMedia> = {
  "studio-54--brief-encounter": {
    productionUrl: "https://www.ibdb.com/broadway-production/brief-encounter-488164",
    imageUrl: "https://www.broadway.org/assets/shows/brief_01.jpg",
    alt: "Brief Encounter, Studio 54, 2010",
  },
};
