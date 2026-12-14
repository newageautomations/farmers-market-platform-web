/** Canonical dependency-free table of the text a theme shows when a stored website field is empty. The API keeps a byte-identical copy
 * (platform-identity/website-display-defaults.ts) for the AI Assistant's website reads (P09-C); its suite checks the copy. */

/** Vendor homepage copy (`vendor.text.<key>`). `aboutHeading` shows "Meet <business name>" instead. */
export const vendorTextDefaults = {
  headerShopLabel: 'Shop the collection',
  headerAboutLabel: 'About',
  heroPrimaryLabel: 'Shop the collection',
  heroSecondaryLabel: 'Our story',
  relatedHeading: 'You might also like',
  featuredHeading: 'Find your next favorite',
  featuredLinkLabel: 'Explore all products',
  aboutHeading: '',
  aboutLinkLabel: 'Read our story',
  closingHeading: 'Bring a little\ngoodness home.',
  closingText:
    'Take a closer look at our collection. Find the details, explore your options, and choose something for your table.',
  closingLabel: 'Explore the collection',
  footerTagline: 'Something good to bring home.',
  footerShopLabel: 'Explore the collection',
  footerAboutLabel: 'Our story',
} as const;

/** Market homepage copy (`market.text.<key>`). */
export const marketTextDefaults = {
  heroPrimaryLabel: 'Find your next market day',
  heroSecondaryLabel: 'Meet the vendors',
  marketsHeading: 'A good day starts at the market.',
  marketsText: 'Pick a date. Meet the makers. Find something wonderful.',
  marketsLinkLabel: 'See every market date',
  vendorsHeading: 'Get to know your local favorites.',
  vendorsText: 'Meet the growers and makers coming to our next market day.',
  vendorsLinkLabel: 'Meet every vendor',
  categoriesHeading: 'Shop by category',
  categoriesText: "Browse what's coming to the next market day.",
  closingHeading: 'Come for the market.\nStay for the community.',
  closingText: 'Fresh food, good neighbors and something new every week.',
  closingLabel: 'Find your next market day',
  footerTagline: 'Make a little room for local.',
} as const;

/** The homepage hero introduction (`homepage.introduction`) on vendor Harvest, Bloom and legacy Modern Farmhouse. */
export const vendorHeroIntroduction =
  'Good things, thoughtfully made. Explore our collection and find something to bring home.';

/** The homepage hero introduction on each market theme that draws `homepage.introduction`. */
export const marketHeroIntroductions = {
  harvest:
    'A little closer to the people who grow, make, and bring good things to your community. Find your next market day.',
  meadow:
    'Fresh from the field, the hive and the oven. Meet the people who grow and make your food.',
  hearth:
    'Warm loaves, small-batch preserves and fresh-roasted coffee from the people who make them.',
  pasture:
    'Fresh vegetables, fruit and farm goods, grown close to home and sold by the people who raise them.',
} as const;

/** The heading of a derived page hero when the page's own heading is empty. */
export const pageHeroHeadingDefaults = {
  about: 'Our story',
  contact: 'Get in touch',
  'find-us': 'Find us at the market',
  faq: 'Frequently asked questions',
  policies: 'Our policies',
} as const;

/** Modern Farmhouse Premium navigation labels when empty (the story label shows the About title first). */
export const farmhouseNavigationDefaults = {
  shopLabel: 'The shop',
  storyLabel: 'Our story',
} as const;

/** Market homepage text Meadow, Hearth and Pasture do not show: their sections use their headings alone. */
export const headingOnlyMarketTextKeys = [
  'marketsText',
  'vendorsText',
  'categoriesText',
  'closingText',
] as const;

/** Market homepage text Editorial Market does not show: its dates and vendor sections use their headings alone. */
export const editorialMarketHiddenTextKeys = [
  'marketsText',
  'vendorsText',
] as const;
