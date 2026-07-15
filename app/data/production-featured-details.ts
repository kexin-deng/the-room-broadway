export type ProductionFeature = {
  productionUrl: string;
  classification: string;
  officialOpening: string;
  officialClosing: string;
  officialPerformances: number;
  featuredArtist?: string;
  credits: Array<{ label: string; value: string }>;
  awards: string[];
  songs: string[];
};

// These are hand-checked production records, not generated summaries. Keep an
// entry scoped to a specific production ID so revivals with the same title do
// not inherit the wrong people, dates, or song list.
export const productionFeaturedDetails: Record<string, ProductionFeature> = {
  "palace--liza-s-at-the-palace": {
    productionUrl: "https://www.ibdb.com/broadway-production/lizas-at-the-palace-481625",
    classification: "Original Broadway special / concert / solo",
    officialOpening: "2008-12-03",
    officialClosing: "2009-01-04",
    officialPerformances: 22,
    featuredArtist: "Liza Minnelli",
    credits: [
      { label: "Direction & choreography", value: "Ron Lewis" },
      { label: "Musical producer", value: "Phil Ramone" },
      { label: "Musical supervisor & piano", value: "Billy Stritch" },
    ],
    awards: [
      "2009 Tony Award - Best Special Theatrical Event (winner)",
      "2009 Drama Desk Award - Outstanding Musical (nominee)",
    ],
    songs: [
      "Teach Me Tonight",
      "I Would Never Leave You",
      "Maybe This Time",
      "Cabaret",
      "Theme from New York, New York",
      "I'll Be Seeing You",
    ],
  },
};
