// Geographic coordinates [longitude, latitude] for procedural 3D globe & interactive African map
// All coordinates are simplified real-world coastline & regional polygons (no external GeoJSON fetches required).

export type LonLat = [number, number];

export const AFRICA_OUTLINE: LonLat[] = [
  [-5.8, 35.8], [3.0, 36.8], [10.2, 37.1], [11.5, 33.2], [20.1, 32.1], [25.2, 31.6],
  [32.3, 31.3], [34.9, 29.5], [37.2, 22.0], [41.0, 15.6], [43.4, 12.6], [51.3, 11.9],
  [49.1, 6.5], [45.3, 2.0], [41.5, -1.7], [39.7, -4.1], [40.5, -10.5], [40.7, -15.1],
  [35.4, -19.8], [35.5, -24.0], [32.9, -26.0], [31.0, -29.9], [27.9, -33.0], [22.5, -34.2],
  [18.4, -34.4], [17.9, -32.7], [15.1, -26.6], [14.5, -22.9], [11.8, -17.2], [13.2, -8.8],
  [12.3, -6.0], [9.4, 0.4], [9.7, 4.0], [7.0, 4.4], [3.4, 6.4], [-1.7, 4.9], [-4.0, 5.3],
  [-7.5, 4.4], [-10.8, 6.3], [-13.7, 9.5], [-16.7, 12.3], [-17.5, 14.7], [-16.0, 18.1],
  [-17.0, 20.9], [-13.2, 27.1], [-9.6, 30.4], [-7.6, 33.6], [-5.8, 35.8]
];

export const MADAGASCAR_OUTLINE: LonLat[] = [
  [49.3, -12.0], [50.4, -15.4], [47.5, -25.0], [44.2, -25.2], [43.3, -21.8], [44.5, -17.0],
  [47.8, -13.6], [49.3, -12.0]
];

export const WORLD_CONTINENTS: LonLat[][] = [
  // Europe
  [
    [-9.5, 37.0], [-9.0, 43.0], [-2.0, 43.4], [-4.6, 48.4], [2.0, 51.0], [8.5, 54.0],
    [8.2, 57.1], [5.0, 60.4], [10.0, 64.0], [20.0, 70.0], [28.0, 71.0], [32.0, 69.0],
    [40.0, 66.0], [58.0, 69.0], [60.0, 56.0], [45.0, 44.0], [38.0, 45.0], [29.0, 41.0],
    [24.0, 38.0], [20.0, 39.5], [16.0, 38.0], [12.5, 41.9], [8.0, 44.4], [3.0, 43.3],
    [-0.5, 38.5], [-5.5, 36.0], [-9.5, 37.0]
  ],
  // UK & Ireland
  [[-5.5, 50.1], [-3.0, 51.5], [-5.0, 55.0], [-5.8, 58.6], [-2.0, 57.7], [1.7, 52.5], [1.3, 51.1], [-5.5, 50.1]],
  // Asia + Middle East
  [
    [26.2, 40.0], [36.0, 41.5], [41.5, 41.6], [50.0, 40.5], [53.0, 36.8], [60.0, 68.0],
    [72.0, 73.0], [104.0, 77.0], [140.0, 73.0], [178.0, 66.0], [162.0, 55.0], [142.0, 53.0],
    [135.0, 44.0], [129.0, 35.1], [126.5, 37.5], [121.5, 39.0], [121.9, 31.2], [114.2, 22.3],
    [108.0, 16.0], [109.2, 12.0], [103.8, 1.3], [100.2, 5.4], [96.0, 16.5], [90.0, 22.0],
    [80.2, 13.0], [77.5, 8.1], [72.8, 19.0], [67.0, 24.8], [56.3, 25.3], [51.5, 25.3],
    [48.5, 29.9], [59.8, 22.6], [54.0, 17.0], [43.5, 12.6], [39.2, 21.5], [34.9, 29.5],
    [35.5, 33.8], [32.0, 36.5], [26.2, 40.0]
  ],
  // Japan
  [[130.5, 31.5], [133.0, 34.0], [139.8, 35.6], [141.5, 41.0], [145.0, 44.0], [140.0, 40.5], [136.8, 37.0], [130.5, 31.5]],
  // North America
  [
    [-168.0, 65.6], [-161.0, 59.0], [-150.0, 60.5], [-136.0, 58.0], [-125.0, 49.0],
    [-122.4, 37.8], [-117.1, 32.5], [-105.0, 20.0], [-92.0, 15.0], [-83.0, 10.0],
    [-79.5, 9.0], [-83.5, 15.0], [-87.0, 21.5], [-97.0, 26.0], [-89.0, 30.0],
    [-81.0, 25.2], [-80.2, 32.0], [-74.0, 40.7], [-70.0, 42.0], [-60.0, 46.5],
    [-55.5, 52.0], [-65.0, 60.0], [-82.0, 68.0], [-105.0, 71.0], [-135.0, 70.0],
    [-156.5, 71.3], [-168.0, 65.6]
  ],
  // Greenland
  [[-51.0, 60.5], [-43.0, 60.0], [-22.0, 70.0], [-18.0, 81.5], [-45.0, 83.0], [-70.0, 77.0], [-55.0, 68.0], [-51.0, 60.5]],
  // South America
  [
    [-79.5, 9.0], [-75.5, 10.8], [-62.0, 10.6], [-50.0, 1.5], [-35.0, -5.8], [-38.5, -13.0],
    [-43.2, -22.9], [-48.5, -28.0], [-58.4, -34.6], [-65.0, -43.0], [-68.0, -54.5],
    [-73.5, -52.5], [-73.0, -42.0], [-71.6, -33.0], [-70.5, -18.5], [-77.0, -12.0],
    [-81.3, -4.5], [-79.8, -2.2], [-77.5, 4.0], [-79.5, 9.0]
  ],
  // Australia
  [
    [114.0, -22.0], [122.0, -17.0], [131.0, -12.0], [136.5, -12.5], [142.5, -10.8],
    [149.0, -20.5], [153.5, -28.0], [151.2, -33.9], [145.0, -38.4], [138.5, -35.0],
    [129.0, -31.8], [115.8, -32.0], [114.0, -22.0]
  ]
];

export interface HubLocation {
  id: string;
  name: string;
  country: string;
  region: 'North Africa' | 'West Africa' | 'East Africa' | 'Central Africa' | 'Southern Africa' | 'Global';
  lon: number;
  lat: number;
  languages: string;
  culturalContext: string;
  commercialFocus: string;
}

export const AFRICAN_HUBS: HubLocation[] = [
  {
    id: 'nigeria',
    name: 'Lagos · Abuja',
    country: 'Nigeria',
    region: 'West Africa',
    lon: 3.38,
    lat: 6.52,
    languages: 'English · Nigerian Pidgin · Yoruba · Igbo · Hausa',
    culturalContext: 'High-context commercial cadence where trust, rhythmic expression, and regional linguistic framing shape brand credibility across northern and southern markets.',
    commercialFocus: 'Fintech, telecoms, consumer commerce & media'
  },
  {
    id: 'kenya',
    name: 'Nairobi · Mombasa',
    country: 'Kenya',
    region: 'East Africa',
    lon: 36.82,
    lat: -1.29,
    languages: 'Swahili · English · Sheng · Kikuyu · Luo',
    culturalContext: 'Warm relational tone in Swahili paired with mobile-first clarity and urban Sheng code-switching for youth and digital-native audiences.',
    commercialFocus: 'Mobile finance, agritech & regional enterprise'
  },
  {
    id: 'south-africa',
    name: 'Johannesburg · Cape Town',
    country: 'South Africa',
    region: 'Southern Africa',
    lon: 28.04,
    lat: -26.20,
    languages: 'Zulu · Xhosa · Afrikaans · Sotho · English',
    culturalContext: 'Eleven official languages with deeply rooted Ubuntu-oriented messaging where formal corporate clarity meets culturally grounded warmth.',
    commercialFocus: 'Banking, enterprise infrastructure & logistics'
  },
  {
    id: 'angola',
    name: 'Luanda',
    country: 'Angola',
    region: 'Southern Africa',
    lon: 13.23,
    lat: -8.84,
    languages: 'Portuguese · Umbundu · Kimbundu · Kikongo',
    culturalContext: 'Angolan Portuguese carries distinct idioms, formal respect markers, and local rhythms that differ sharply from European or Brazilian Portuguese.',
    commercialFocus: 'Energy, financial services & infrastructure'
  },
  {
    id: 'egypt',
    name: 'Cairo · Alexandria',
    country: 'Egypt',
    region: 'North Africa',
    lon: 31.24,
    lat: 30.04,
    languages: 'Egyptian Arabic · Modern Standard Arabic',
    culturalContext: 'Egyptian Arabic dominates regional cultural media while Modern Standard Arabic anchors institutional, legal, and formal enterprise communications.',
    commercialFocus: 'Trade corridors, digital banking & public sector'
  },
  {
    id: 'morocco',
    name: 'Casablanca · Rabat',
    country: 'Morocco',
    region: 'North Africa',
    lon: -7.59,
    lat: 33.57,
    languages: 'Moroccan Darija · Amazigh · French · Arabic',
    culturalContext: 'Multilingual code-switching between Darija, French, and Arabic shapes everyday commerce, customer service, and cross-Mediterranean enterprise ties.',
    commercialFocus: 'Manufacturing, fintech & Francophone hubs'
  },
  {
    id: 'ghana',
    name: 'Accra · Kumasi',
    country: 'Ghana',
    region: 'West Africa',
    lon: -0.19,
    lat: 5.60,
    languages: 'Akan (Twi) · Ga · Ewe · English',
    culturalContext: 'Proverbial richness and respectful greeting protocols establish trust before commercial propositions are introduced.',
    commercialFocus: 'Digital commerce, diaspora trade & telecoms'
  },
  {
    id: 'ethiopia',
    name: 'Addis Ababa',
    country: 'Ethiopia',
    region: 'East Africa',
    lon: 38.74,
    lat: 9.03,
    languages: 'Amharic · Oromo · Tigrinya · Somali',
    culturalContext: 'Ge\'ez script systems, honorific verb morphology, and diplomatic register make context-aware localization essential for institutional engagement.',
    commercialFocus: 'Aviation, diplomatic institutions & telecoms'
  },
  {
    id: 'drc',
    name: 'Kinshasa',
    country: 'DR Congo',
    region: 'Central Africa',
    lon: 15.31,
    lat: -4.32,
    languages: 'Lingala · Kituba · Swahili · French',
    culturalContext: 'Urban Lingala shapes cultural and commercial vitality in Kinshasa alongside Congolese French in institutional and enterprise environments.',
    commercialFocus: 'Mobile payments, telecoms & resource logistics'
  },
  {
    id: 'senegal',
    name: 'Dakar',
    country: 'Senegal',
    region: 'West Africa',
    lon: -17.44,
    lat: 14.69,
    languages: 'Wolof · French · Pulaar · Serer',
    culturalContext: 'Teranga (hospitality) ethos informs customer engagement, blending Wolof idioms seamlessly with West African French.',
    commercialFocus: 'Francophone West Africa fintech & commerce'
  }
];

export const GLOBAL_HUBS: HubLocation[] = [
  { id: 'london', name: 'London', country: 'UK', region: 'Global', lon: -0.13, lat: 51.51, languages: '', culturalContext: '', commercialFocus: '' },
  { id: 'new-york', name: 'New York', country: 'USA', region: 'Global', lon: -74.01, lat: 40.71, languages: '', culturalContext: '', commercialFocus: '' },
  { id: 'dubai', name: 'Dubai', country: 'UAE', region: 'Global', lon: 55.27, lat: 25.20, languages: '', culturalContext: '', commercialFocus: '' },
  { id: 'singapore', name: 'Singapore', country: 'Singapore', region: 'Global', lon: 103.82, lat: 1.35, languages: '', culturalContext: '', commercialFocus: '' },
  { id: 'sao-paulo', name: 'São Paulo', country: 'Brazil', region: 'Global', lon: -46.63, lat: -23.55, languages: '', culturalContext: '', commercialFocus: '' },
  { id: 'paris', name: 'Paris', country: 'France', region: 'Global', lon: 2.35, lat: 48.86, languages: '', culturalContext: '', commercialFocus: '' },
];

// Project [lon, lat] to SVG map coordinates for Africa-focused viewport
export function projectAfricaSVG([lon, lat]: LonLat): [number, number] {
  // Africa bounds: lon -18.5 to 52.5, lat -35.5 to 38.0
  const x = ((lon + 20) / 74) * 660 + 70;
  const y = ((38 - lat) / 76) * 720 + 45;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

export function polygonToSvgPath(coords: LonLat[]): string {
  if (!coords.length) return '';
  return coords
    .map((pt, idx) => {
      const [x, y] = projectAfricaSVG(pt);
      return `${idx === 0 ? 'M' : 'L'}${x},${y}`;
    })
    .join(' ') + ' Z';
}
