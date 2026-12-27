import type { AmenityKey, PropertyKind } from '@easybook/contracts'

/** Fictional owners and properties for local development. Prices are rupees per night, before tax. */
export interface DemoRoom {
  name: string
  description: string
  count: number
  base: number
  weekend?: number
  adults: number
  maxAdults: number
  maxChildren: number
}
export interface DemoProperty {
  slug: string
  name: string
  kind: PropertyKind
  cover: { file: string; alt: string }
  description: string
  amenities: AmenityKey[]
  rooms: DemoRoom[]
  /** Homestays only: the price of taking every room together. */
  whole?: { name: string; base: number; weekend?: number }
}
export interface DemoOwner {
  name: string
  city: string
  state: string
  properties: [DemoProperty, DemoProperty]
}

const room = (
  name: string,
  description: string,
  count: number,
  base: number,
  weekend: number | undefined,
  maxAdults = 3,
  maxChildren = 1,
): DemoRoom => ({ name, description, count, base, weekend, adults: 2, maxAdults, maxChildren })

/** Percent off the cheapest room every night for the next 60 days. */
export const DEMO_OFFERS: Record<string, number> = {
  'kabani-hill-resort': 20,
  'laterite-point': 15,
  'silver-oak-retreat': 25,
  'stillwater-cottages': 18,
  'palm-grove-house': 15,
  'green-window-house': 10,
}
/**
 * Made-up bookings, counted in days from the day of seeding, so a search by dates leaves some places
 * out. `cheapest` takes only the cheapest room.
 */
export const DEMO_BOOKED: Record<string, { from: number; nights: number; cheapest?: true }> = {
  'palm-grove-house': { from: 7, nights: 3 },
  'laterite-point': { from: 7, nights: 2 },
  'jal-bagh': { from: 7, nights: 4 },
  'chitra-haveli': { from: 7, nights: 3 },
  'hotel-ochre': { from: 5, nights: 3 },
  'kabani-hill-resort': { from: 8, nights: 2 },
  'stillwater-cottages': { from: 7, nights: 3, cheapest: true },
}
/** Made-up page views, so the demo has something trending. */
export const DEMO_VIEWS: Record<string, number> = {
  'jal-bagh': 184,
  'chitra-haveli': 141,
  'painted-huts': 96,
  'hammock-hill-home': 63,
}

export const DEMO_OWNERS: DemoOwner[] = [
  {
    name: 'Kabani Stays',
    city: 'Wayanad',
    state: 'Kerala',
    properties: [
      {
        slug: 'kabani-hill-resort',
        name: 'Kabani Hill Resort',
        kind: 'resort',
        cover: {
          file: 'wayanad-hill-pool',
          alt: 'Tiled-roof cottages beside a green pool under cloudy hills',
        },
        description:
          'Tiled-roof cottages on a slope above coffee and pepper. Clouds usually reach the pool before breakfast does. Staff can arrange an early walk to the ridge and a packed lunch for the caves.',
        amenities: [
          'pool',
          'breakfast',
          'restaurant',
          'parking',
          'mountain_view',
          'bonfire',
          'wifi',
        ],
        rooms: [
          room(
            'Hill Cottage',
            'One king bed and a covered sit-out facing the valley.',
            8,
            5200,
            6400,
          ),
          room('Family Cottage', 'Two bedrooms sharing one veranda.', 3, 8600, 9900, 5, 2),
        ],
      },
      {
        slug: 'the-blue-house-wayanad',
        name: 'The Blue House',
        kind: 'homestay',
        cover: {
          file: 'wayanad-blue-house',
          alt: 'Small blue house with a tiled roof among trees',
        },
        description:
          'A two-room house at the edge of a spice farm. Your hosts live next door, cook on request and will show you which leaves are cardamom. The last 200 metres are a mud road.',
        amenities: ['kitchen', 'garden', 'hot_water', 'parking', 'bonfire'],
        rooms: [
          room('Garden Room', 'Double bed, with a window onto the pepper vines.', 1, 1800, 2200),
          room('Back Room', 'Two single beds. Quietest side of the house.', 1, 1500, 1800, 2),
        ],
        whole: { name: 'Whole house', base: 3000, weekend: 3600 },
      },
    ],
  },
  {
    name: 'High Range Hospitality',
    city: 'Munnar',
    state: 'Kerala',
    properties: [
      {
        slug: 'seventh-bend-resort',
        name: 'Seventh Bend Resort',
        kind: 'resort',
        cover: {
          file: 'munnar-infinity-pool',
          alt: 'Long turquoise pool in front of a cottage and forested hill',
        },
        description:
          'Named after the hairpin where you turn off the main road. Rooms look across the valley, and the pool is heated from November to February. Tea factory visits leave at 10.',
        amenities: [
          'pool',
          'breakfast',
          'restaurant',
          'mountain_view',
          'parking',
          'wifi',
          'hot_water',
        ],
        rooms: [
          room('Valley Room', 'King bed and a private balcony over the valley.', 12, 6100, 7500),
          room('Pool Villa', 'Separate cottage a few steps from the water.', 4, 9800, 11500, 4, 2),
        ],
      },
      {
        slug: 'two-leaves-homestay',
        name: 'Two Leaves Homestay',
        kind: 'homestay',
        cover: { file: 'munnar-tea-slope', alt: 'White house alone on a wide green tea slope' },
        description:
          'The only house on its hillside. Mornings are cold enough for a blanket on the porch, and dinner is whatever is fresh at the market. Phone signal comes and goes.',
        amenities: ['breakfast', 'mountain_view', 'hot_water', 'bonfire', 'parking'],
        rooms: [
          room('Slope Room', 'Double bed facing the tea.', 1, 2400, 2900),
          room('Attic Room', 'Low ceiling, big window, two single beds.', 1, 1900, 2300, 2),
          room('Family Room', 'One double and one single bed.', 1, 2800, 3300, 3, 2),
        ],
        whole: { name: 'Whole house', base: 6500, weekend: 7800 },
      },
    ],
  },
  {
    name: 'Harbour Lane Stays',
    city: 'Fort Kochi',
    state: 'Kerala',
    properties: [
      {
        slug: 'courtyard-on-rose-lane',
        name: 'Courtyard on Rose Lane',
        kind: 'hotel',
        cover: {
          file: 'kochi-courtyard',
          alt: 'Old tiled mansion with a long upper veranda around a lawn',
        },
        description:
          'A merchant’s house turned into a small hotel, with a lawn where the warehouse yard used to be. The fishing nets are nine minutes away on foot.',
        amenities: [
          'heritage',
          'breakfast',
          'air_conditioning',
          'wifi',
          'garden',
          'restaurant',
          'workspace',
        ],
        rooms: [
          room('Veranda Room', 'Upstairs, opening onto the shared veranda.', 6, 4400, 5000),
          room(
            'Merchant Suite',
            'High ceiling, sitting area and a writing desk.',
            2,
            7200,
            8200,
            3,
            2,
          ),
        ],
      },
      {
        slug: 'blue-door-kochi',
        name: 'Blue Door',
        kind: 'homestay',
        cover: { file: 'kochi-blue-doors', alt: 'White house with bright blue doors and shutters' },
        description:
          'Two rooms behind blue shutters on a lane too narrow for cars. The host paints and leaves the good coffee out. Cafes and galleries start at the corner.',
        amenities: ['wifi', 'air_conditioning', 'kitchen', 'hot_water', 'workspace'],
        rooms: [
          room('Shutter Room', 'Double bed and a street-side window.', 1, 2600, 3000, 2),
          room('Courtyard Room', 'Ground floor, with two single beds.', 1, 2300, 2600, 2),
        ],
        whole: { name: 'Whole house', base: 4600, weekend: 5300 },
      },
    ],
  },
  {
    name: 'Cliffside Kerala',
    city: 'Varkala',
    state: 'Kerala',
    properties: [
      {
        slug: 'laterite-point',
        name: 'Laterite Point',
        kind: 'resort',
        cover: {
          file: 'varkala-sea-pool',
          alt: 'Pool edge meeting the open sea, framed by leaves',
        },
        description:
          'Built into the red cliff, with a pool that seems to end in the sea. A staircase of 112 steps goes down to a quiet stretch of beach.',
        amenities: [
          'pool',
          'sea_view',
          'ayurveda',
          'restaurant',
          'breakfast',
          'air_conditioning',
          'wifi',
        ],
        rooms: [
          room('Sea Room', 'King bed facing the water.', 10, 7400, 8800),
          room('Cliff Suite', 'Corner suite with a private terrace.', 2, 12500, 14500, 3, 2),
        ],
      },
      {
        slug: 'hotel-long-evening',
        name: 'Hotel Long Evening',
        kind: 'hotel',
        cover: {
          file: 'varkala-terrace',
          alt: 'Wooden terrace with low chairs above treetops at dusk',
        },
        description:
          'A small hotel set back from the busy cliff path. The roof terrace gets the sunset, and stays open until the last guest leaves it.',
        amenities: ['breakfast', 'wifi', 'air_conditioning', 'workspace', 'parking'],
        rooms: [
          room('Terrace Room', 'Queen bed, one floor below the roof.', 7, 3200, 3800),
          room('Garden Twin', 'Two single beds on the ground floor.', 4, 2700, 3100, 2),
        ],
      },
    ],
  },
  {
    name: 'Backwater Families',
    city: 'Alappuzha',
    state: 'Kerala',
    properties: [
      {
        slug: 'stillwater-cottages',
        name: 'Stillwater Cottages',
        kind: 'resort',
        cover: {
          file: 'alappuzha-water-cottages',
          alt: 'Glass-fronted cottages with red roofs standing over water',
        },
        description:
          'Cottages on stilts over a quiet channel. Boats pick you up from your own deck. Kingfishers are more punctual than the ferry.',
        amenities: [
          'water_view',
          'breakfast',
          'restaurant',
          'air_conditioning',
          'ayurveda',
          'hot_water',
        ],
        rooms: [
          room('Water Cottage', 'King bed, glass front and a private deck.', 6, 8200, 9600),
          room('Lagoon Twin', 'Two single beds and a shared deck.', 4, 5900, 6800, 2),
        ],
      },
      {
        slug: 'canal-bank-house',
        name: 'Canal Bank House',
        kind: 'homestay',
        cover: {
          file: 'alappuzha-canal-house',
          alt: 'House under tall trees on a canal bank with boats moored',
        },
        description:
          'A family house reached by a two-minute boat ride. Lunch is karimeen from the canal. Bring a book: evenings here are about watching the water.',
        amenities: ['water_view', 'breakfast', 'garden', 'hot_water', 'kitchen'],
        rooms: [
          room('Jetty Room', 'Nearest the water, with a double bed.', 1, 2100, 2500),
          room('Mango Room', 'Shaded by the old tree. Two single beds.', 1, 1700, 2000, 2),
        ],
        whole: { name: 'Whole house', base: 3500, weekend: 4200 },
      },
    ],
  },
  {
    name: 'Silver Oak Estates',
    city: 'Coorg',
    state: 'Karnataka',
    properties: [
      {
        slug: 'silver-oak-retreat',
        name: 'Silver Oak Retreat',
        kind: 'resort',
        cover: {
          file: 'coorg-garden-pool',
          alt: 'Blue pool with shaded loungers under palms and tall trees',
        },
        description:
          'Eleven rooms inside a working coffee estate. Come in March for the blossom, or December for the picking. The estate walk ends at the roasting shed.',
        amenities: ['pool', 'garden', 'breakfast', 'restaurant', 'parking', 'wifi', 'bonfire'],
        rooms: [
          room('Estate Room', 'King bed, looking into the coffee.', 8, 5600, 6900),
          room('Planter Suite', 'Two rooms and a deep veranda.', 3, 9200, 10800, 4, 2),
        ],
      },
      {
        slug: 'hammock-hill-home',
        name: 'Hammock Hill Home',
        kind: 'homestay',
        cover: { file: 'coorg-hammock-view', alt: 'Hammock on a porch facing green hills' },
        description:
          'One hammock, three rooms and a view that explains the name. Pandi curry on request, vegetarian dinner by default.',
        amenities: ['mountain_view', 'breakfast', 'garden', 'parking', 'hot_water', 'power_backup'],
        rooms: [
          room('Porch Room', 'Double bed beside the hammock.', 1, 2500, 3100),
          room('Orange Room', 'Double bed, morning sun.', 1, 2200, 2700),
          room('Bunk Room', 'Two bunk beds for children or friends.', 1, 2400, 2900, 4, 2),
        ],
        whole: { name: 'Whole house', base: 6400, weekend: 7700 },
      },
    ],
  },
  {
    name: 'White Town Rooms',
    city: 'Puducherry',
    state: 'Puducherry',
    properties: [
      {
        slug: 'hotel-ochre',
        name: 'Hotel Ochre',
        kind: 'hotel',
        cover: {
          file: 'puducherry-yellow-hotel',
          alt: 'Yellow colonial building with white-framed arched doors',
        },
        description:
          'Ochre walls, tall shutters and a bakery two doors down. The promenade is a five-minute walk and closes to traffic every evening.',
        amenities: ['heritage', 'breakfast', 'wifi', 'air_conditioning', 'restaurant', 'workspace'],
        rooms: [
          room('Balcony Room', 'Queen bed and a narrow balcony over the street.', 6, 4100, 4900),
          room('Courtyard Room', 'Quieter, facing the inner court.', 5, 3500, 4100),
        ],
      },
      {
        slug: 'thatch-and-tamarind',
        name: 'Thatch & Tamarind',
        kind: 'homestay',
        cover: {
          file: 'puducherry-thatched-roof',
          alt: 'Yellow house with white pillars and a thatched roof level',
        },
        description:
          'A yellow house with a thatched top floor that catches the sea breeze. Bicycles are free to borrow. Your host bakes on Sundays.',
        amenities: ['wifi', 'kitchen', 'air_conditioning', 'hot_water', 'garden'],
        rooms: [
          room('Thatch Room', 'Top floor, double bed, best breeze.', 1, 2700, 3300, 2),
          room('Pillar Room', 'Ground floor, two single beds.', 1, 2200, 2600, 2),
        ],
        whole: { name: 'Whole house', base: 4500, weekend: 5400 },
      },
    ],
  },
  {
    name: 'South Goa Stays',
    city: 'Goa',
    state: 'Goa',
    properties: [
      {
        slug: 'painted-huts',
        name: 'The Painted Huts',
        kind: 'resort',
        cover: {
          file: 'goa-beach-huts',
          alt: 'Row of blue and orange huts under palms on a beach',
        },
        description:
          'Bright two-storey huts straight on the sand. You hear the sea all night, so light sleepers should ask for the back row.',
        amenities: ['sea_view', 'restaurant', 'wifi', 'hot_water', 'breakfast'],
        rooms: [
          room('Front Hut', 'Upper floor, with a balcony over the beach.', 9, 4800, 5900),
          room('Back Hut', 'Second row, quieter and shaded.', 8, 3400, 4200),
        ],
      },
      {
        slug: 'palm-grove-house',
        name: 'Palm Grove House',
        kind: 'homestay',
        cover: { file: 'goa-palm-house', alt: 'Red-roofed house in an open field of tall palms' },
        description:
          'A red-roofed house on its own in the palms, ten minutes by scooter from the beach. Good for one family or one group of friends.',
        amenities: ['kitchen', 'garden', 'parking', 'air_conditioning', 'wifi'],
        rooms: [
          room('Palm Room', 'King bed with an attached bathroom.', 1, 3200, 4000),
          room('Field Room', 'Double bed facing the open side.', 1, 2800, 3500),
          room('Small Room', 'Two single beds.', 1, 2000, 2500, 2),
        ],
        whole: { name: 'Whole house', base: 7200, weekend: 9000 },
      },
    ],
  },
  {
    name: 'Mewar House Hotels',
    city: 'Udaipur',
    state: 'Rajasthan',
    properties: [
      {
        slug: 'jal-bagh',
        name: 'Jal Bagh',
        kind: 'resort',
        cover: {
          file: 'udaipur-lake-court',
          alt: 'Domed pink pavilions reflected in a still pool at sunset',
        },
        description:
          'Pavilions, still water and long evenings. Dinner is served in the open court from October to March, with a folk trio on Saturdays.',
        amenities: [
          'pool',
          'water_view',
          'restaurant',
          'breakfast',
          'air_conditioning',
          'wifi',
          'parking',
        ],
        rooms: [
          room('Pavilion Room', 'King bed opening onto the water court.', 14, 11800, 13900),
          room('Lake Suite', 'Two rooms with a private step-down pool.', 4, 19500, 22500, 4, 2),
        ],
      },
      {
        slug: 'neela-jharokha',
        name: 'Neela Jharokha',
        kind: 'hotel',
        cover: { file: 'udaipur-blue-balcony', alt: 'Ornate pale-blue balcony with painted walls' },
        description:
          'Nine rooms around a painted blue balcony in the old city. Autos stop at the gate; the last stretch is for walking.',
        amenities: ['heritage', 'breakfast', 'air_conditioning', 'wifi', 'restaurant', 'hot_water'],
        rooms: [
          room('Jharokha Room', 'Window seat over the lane.', 5, 3900, 4600),
          room('Rooftop Room', 'Next to the terrace restaurant.', 4, 4700, 5500),
        ],
      },
    ],
  },
  {
    name: 'Old City Hotels',
    city: 'Jaipur',
    state: 'Rajasthan',
    properties: [
      {
        slug: 'chitra-haveli',
        name: 'Chitra Haveli',
        kind: 'hotel',
        cover: {
          file: 'jaipur-painted-courtyard',
          alt: 'Haveli courtyard with arches and painted walls on two floors',
        },
        description:
          'Every wall of the inner court is painted, and the family who own it can tell you who painted what. Rooms open onto the upper gallery.',
        amenities: ['heritage', 'breakfast', 'air_conditioning', 'wifi', 'parking', 'restaurant'],
        rooms: [
          room('Gallery Room', 'King bed, opening onto the painted court.', 8, 5400, 6300),
          room('Mural Suite', 'The original painted ceiling, restored.', 2, 9400, 10900, 3, 2),
        ],
      },
      {
        slug: 'sandstone-hotel',
        name: 'The Sandstone',
        kind: 'hotel',
        cover: {
          file: 'jaipur-sandstone-windows',
          alt: 'Carved red sandstone facade with rows of windows',
        },
        description:
          'Carved windows outside, plain and calm inside. The rooftop opens at 6:30 for tea before the bazaar wakes up.',
        amenities: [
          'heritage',
          'wifi',
          'air_conditioning',
          'breakfast',
          'workspace',
          'power_backup',
        ],
        rooms: [
          room('Carved Window Room', 'Queen bed behind the stone screen.', 10, 3300, 3900),
          room('Inner Twin', 'Two single beds, away from the street.', 6, 2600, 3000, 2),
        ],
      },
    ],
  },
  {
    name: 'Upper Ganga Retreats',
    city: 'Rishikesh',
    state: 'Uttarakhand',
    properties: [
      {
        slug: 'sal-forest-retreat',
        name: 'Sal Forest Retreat',
        kind: 'resort',
        cover: {
          file: 'rishikesh-forest-pool',
          alt: 'Bright blue pool with a wooden pergola against dense trees',
        },
        description:
          'A forest retreat with morning yoga at 6:30 and no obligation to attend. Meals are vegetarian. The river is a 15-minute walk downhill.',
        amenities: [
          'pool',
          'garden',
          'ayurveda',
          'breakfast',
          'restaurant',
          'parking',
          'hot_water',
        ],
        rooms: [
          room('Forest Room', 'Queen bed and a wall of green outside.', 10, 4900, 5800),
          room('Pergola Cottage', 'Set apart, beside the pool.', 3, 7600, 8900, 4, 1),
        ],
      },
      {
        slug: 'ghat-road-hotel',
        name: 'Ghat Road Hotel',
        kind: 'hotel',
        cover: {
          file: 'rishikesh-gazebo',
          alt: 'Garden walkway leading to a white gazebo and pool',
        },
        description:
          'A practical base for rafting and treks, with a garden to recover in. Early breakfast boxes are ready from 5:30 if you ask the night before.',
        amenities: ['garden', 'pool', 'wifi', 'parking', 'breakfast', 'power_backup'],
        rooms: [
          room('Garden Room', 'Queen bed on the garden side.', 9, 2900, 3500),
          room('Trek Triple', 'Three single beds and space for gear.', 5, 3400, 4000, 3, 0),
        ],
      },
    ],
  },
  {
    name: 'Deodar Mountain Stays',
    city: 'Manali',
    state: 'Himachal Pradesh',
    properties: [
      {
        slug: 'green-window-house',
        name: 'Green Window House',
        kind: 'homestay',
        cover: {
          file: 'manali-green-windows',
          alt: 'Small house with green windows under a misty mountainside',
        },
        description:
          'Wood stove, green windows and a cloud that usually sits right on the roof. Reached by a 300-metre footpath, so pack light.',
        amenities: ['mountain_view', 'kitchen', 'hot_water', 'bonfire', 'breakfast'],
        rooms: [
          room('Stove Room', 'Double bed beside the wood stove.', 1, 2300, 2800),
          room('Window Room', 'Two single beds and the best view.', 1, 2100, 2600, 2),
        ],
        whole: { name: 'Whole house', base: 4100, weekend: 5000 },
      },
      {
        slug: 'deodar-timber-hotel',
        name: 'Deodar Timber Hotel',
        kind: 'hotel',
        cover: {
          file: 'manali-timber-balcony',
          alt: 'Two-storey timber building with a long carved balcony',
        },
        description:
          'An old timber house with a balcony along its whole front. Rooms are heated, floors creak, and apple trees start at the fence.',
        amenities: ['mountain_view', 'restaurant', 'breakfast', 'hot_water', 'parking', 'wifi'],
        rooms: [
          room('Balcony Room', 'Queen bed, opening onto the long balcony.', 6, 3700, 4500),
          room('Orchard Room', 'Ground floor, beside the apple trees.', 4, 3000, 3600),
        ],
      },
    ],
  },
]

/** The spaces that the photos of every demo property are sorted into, in the order shown. */
export const DEMO_SPACES = {
  bedroom: { name: 'Bedrooms', details: 'Bed linen · Extra pillows · Reading lamps' },
  sitting: { name: 'Sitting corner', details: 'Armchair · Reading lamp' },
  veranda: { name: 'Veranda', details: 'Outdoor chairs and table · Shade all day' },
  garden: { name: 'Garden', details: 'Hammock · Places to sit' },
  outside: { name: 'Outside', details: '' },
}
interface DemoPhoto {
  file: string
  alt: string
  space?: keyof typeof DEMO_SPACES
}
export const DEMO_ROOM_PHOTOS: DemoPhoto[] = [
  { file: 'room-warm-lamps', alt: 'Bedroom with a large bed and two warm lamps', space: 'bedroom' },
  { file: 'room-white-oak', alt: 'White bedroom with an oak bedside table', space: 'bedroom' },
  {
    file: 'room-patterned-wall',
    alt: 'Bed in front of a patterned wall beside a bright window',
    space: 'bedroom',
  },
  {
    file: 'room-globe-light',
    alt: 'Bed with white pillows under a round hanging light',
    space: 'bedroom',
  },
  {
    file: 'room-cane-headboard',
    alt: 'Bed with a cane headboard and dark cushions',
    space: 'bedroom',
  },
  {
    file: 'room-bright-window',
    alt: 'Simple bedroom with a wooden headboard and daylight',
    space: 'bedroom',
  },
  {
    file: 'room-dark-wall',
    alt: 'Bed against a dark wall with full-length curtains',
    space: 'bedroom',
  },
  {
    file: 'room-tall-window',
    alt: 'Bed with a tall buttoned headboard beside a window',
    space: 'bedroom',
  },
]
export const DEMO_SHARED_PHOTOS: DemoPhoto[] = [
  { file: 'common-reading-chair', alt: 'Armchair and reading lamp in a corner', space: 'sitting' },
  {
    file: 'common-wicker-balcony',
    alt: 'Two wicker chairs on a balcony facing trees',
    space: 'veranda',
  },
  {
    file: 'common-carved-door',
    alt: 'Long wooden table on a veranda with a carved door',
    space: 'veranda',
  },
  { file: 'common-bamboo-garden', alt: 'Bamboo railing and potted plants beside a room' },
  { file: 'common-wicker-porch', alt: 'Wicker chairs on a shaded porch', space: 'veranda' },
  { file: 'common-palm-hammock', alt: 'Hammock among palm leaves on a terrace', space: 'garden' },
  {
    file: 'common-patio-swing',
    alt: 'Garden patio with cushioned chairs and a hammock',
    space: 'garden',
  },
  { file: 'common-garden-walk', alt: 'Covered timber walkway beside a garden', space: 'garden' },
]
