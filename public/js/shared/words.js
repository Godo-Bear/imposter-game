// Word bank. Each entry: "Word|Imposter hint|Undercover word"
// Hints are deliberately loose: they point the imposter in the right
// direction without giving the word away.

const RAW = [
  {
    id: 'food', name: 'Food & Drink', icon: '🍕', words: [
      'Pizza|Oven|Lasagne', 'Sushi|Ocean|Poke Bowl', 'Pancakes|Weekend|Waffles',
      'Taco|Crunch|Burrito', 'Ice Cream|Summer|Frozen Yogurt', 'Popcorn|Movie night|Nachos',
      'Spaghetti|Twirl|Ramen', 'Burger|Grill|Hot Dog', 'Chocolate|Melt|Caramel',
      'Coffee|Morning|Tea', 'Croissant|Flaky|Bagel', 'Curry|Spice|Stew',
      'Avocado|Toast|Kiwi', 'Honey|Sticky|Maple Syrup', 'Cheese|Aged|Butter',
      'Doughnut|Glaze|Muffin', 'Smoothie|Blender|Milkshake', 'Dumplings|Steam|Spring Rolls',
      'Popcorn Chicken|Bucket|Chicken Nuggets', 'Birthday Cake|Candles|Cupcake',
    ],
  },
  {
    id: 'animals', name: 'Animals', icon: '🦁', words: [
      'Penguin|Waddle|Puffin', 'Giraffe|Neck|Camel', 'Octopus|Arms|Squid',
      'Kangaroo|Bounce|Wallaby', 'Owl|Night|Bat', 'Shark|Fin|Dolphin',
      'Elephant|Memory|Rhino', 'Chameleon|Disguise|Gecko', 'Sloth|Slow|Koala',
      'Peacock|Show-off|Flamingo', 'Wolf|Pack|Fox', 'Bee|Buzz|Wasp',
      'Crocodile|Teeth|Lizard', 'Panda|Lazy|Polar Bear', 'Snail|Trail|Slug',
      'Lion|King|Tiger', 'Parrot|Copycat|Toucan', 'Horse|Gallop|Zebra',
    ],
  },
  {
    id: 'places', name: 'Places', icon: '🏛️', words: [
      'Airport|Departures|Train Station', 'Hospital|Emergency|Pharmacy', 'Library|Quiet|Bookshop',
      'Beach|Towel|Swimming Pool', 'Museum|Exhibit|Art Gallery', 'Casino|Luck|Arcade',
      'Zoo|Enclosure|Aquarium', 'Cinema|Screen|Theatre', 'Gym|Sweat|Yoga Studio',
      'Supermarket|Trolley|Market', 'Prison|Bars|Police Station', 'Haunted House|Creaky|Graveyard',
      'Space Station|Orbit|Submarine', 'Castle|Tower|Palace', 'Campsite|Outdoors|Cabin',
      'Theme Park|Queue|Water Park', 'Restaurant|Menu|Café', 'School|Bell|University',
    ],
  },
  {
    id: 'jobs', name: 'Jobs', icon: '👩‍🚒', words: [
      'Firefighter|Ladder|Paramedic', 'Chef|Kitchen|Baker', 'Pilot|Cockpit|Flight Attendant',
      'Dentist|Chair|Doctor', 'Astronaut|Helmet|Scientist', 'Teacher|Classroom|Librarian',
      'Detective|Clues|Police Officer', 'Magician|Trick|Clown', 'Farmer|Early riser|Gardener',
      'Lifeguard|Whistle|Coastguard', 'Hairdresser|Scissors|Barber', 'Plumber|Leak|Electrician',
      'Journalist|Story|Photographer', 'Lawyer|Court|Judge', 'Mechanic|Garage|Engineer',
      'Spy|Gadget|Bodyguard', 'Vet|Pets|Zookeeper', 'DJ|Party|Singer',
    ],
  },
  {
    id: 'sports', name: 'Sports', icon: '⚽', words: [
      'Football|Goal|Rugby', 'Basketball|Bounce|Volleyball', 'Tennis|Racket|Badminton',
      'Swimming|Lanes|Diving', 'Golf|Course|Mini Golf', 'Boxing|Gloves|Wrestling',
      'Skiing|Slope|Snowboarding', 'Surfing|Waves|Skateboarding', 'Cricket|Innings|Baseball',
      'Cycling|Pedal|Motocross', 'Bowling|Strike|Darts', 'Archery|Aim|Javelin',
      'Ice Hockey|Rink|Figure Skating', 'Karate|Belt|Judo', 'Chess|Strategy|Checkers',
      'Table Tennis|Spin|Pool', 'Marathon|Distance|Triathlon', 'Rock Climbing|Grip|Abseiling',
    ],
  },
  {
    id: 'household', name: 'Household', icon: '🛋️', words: [
      'Toothbrush|Morning|Hairbrush', 'Umbrella|Rain|Raincoat', 'Mirror|Reflection|Window',
      'Pillow|Soft|Blanket', 'Fridge|Cold|Freezer', 'Candle|Flame|Torch',
      'Scissors|Cut|Knife', 'Toaster|Crumbs|Microwave', 'Clock|Tick|Calendar',
      'Vacuum Cleaner|Noise|Broom', 'Couch|Lazy|Armchair', 'Key|Door|Padlock',
      'Bathtub|Bubbles|Shower', 'Remote Control|Channel|Game Controller', 'Suitcase|Packing|Backpack',
      'Ladder|Climb|Stairs', 'Washing Machine|Spin|Dishwasher', 'Plant Pot|Soil|Vase',
    ],
  },
  {
    id: 'vehicles', name: 'Vehicles', icon: '🚁', words: [
      'Bicycle|Pedals|Scooter', 'Helicopter|Hover|Drone', 'Submarine|Deep|Yacht',
      'Hot Air Balloon|Float|Blimp', 'Train|Tracks|Tram', 'Motorbike|Roar|Moped',
      'Rocket|Launch|Plane', 'Taxi|Meter|Bus', 'Tractor|Field|Bulldozer',
      'Skateboard|Tricks|Rollerblades', 'Ambulance|Siren|Fire Truck', 'Canoe|Paddle|Raft',
      'Limousine|Fancy|Sports Car', 'Cable Car|Mountain|Ski Lift', 'Sled|Snow|Snowmobile',
      'Ice Cream Van|Jingle|Food Truck', 'Pirate Ship|Flag|Rowing Boat', 'Segway|Balance|Hoverboard',
    ],
  },
  {
    id: 'clothing', name: 'Clothing', icon: '🎩', words: [
      'Sunglasses|Shade|Glasses', 'Tuxedo|Formal|Suit', 'Pyjamas|Bedtime|Dressing Gown',
      'Sneakers|Laces|Boots', 'Scarf|Neck|Tie', 'Crown|Royal|Tiara',
      'Wetsuit|Ocean|Swimsuit', 'Top Hat|Tall|Cowboy Hat', 'Gloves|Fingers|Mittens',
      'Hoodie|Comfy|Jumper', 'Apron|Kitchen|Overalls', 'Socks|Pairs|Slippers',
      'Wedding Dress|White|Ball Gown', 'Belt|Waist|Suspenders', 'Wig|Hair|Hat',
      'Cape|Hero|Cloak', 'Jeans|Pockets|Shorts', 'Raincoat|Wet|Poncho',
    ],
  },
  {
    id: 'nature', name: 'Nature', icon: '🌋', words: [
      'Volcano|Eruption|Geyser', 'Rainbow|Colours|Aurora', 'Waterfall|Splash|River',
      'Tornado|Spin|Hurricane', 'Desert|Dunes|Beach', 'Glacier|Slow|Iceberg',
      'Jungle|Vines|Forest', 'Cave|Dark|Tunnel', 'Thunderstorm|Loud|Blizzard',
      'Island|Palm|Lagoon', 'Moon|Tides|Star', 'Mushroom|Damp|Acorn',
      'Earthquake|Shake|Landslide', 'Coral Reef|Diving|Kelp Forest', 'Sunflower|Tall|Daisy',
      'Fog|Grey|Cloud', 'Cactus|Spiky|Aloe Vera', 'Snowflake|Unique|Hailstone',
    ],
  },
  {
    id: 'tech', name: 'Technology', icon: '📱', words: [
      'Smartphone|Pocket|Tablet', 'Robot|Beep|Cyborg', 'Headphones|Music|Earbuds',
      'Laptop|Keyboard|Desktop Computer', 'Wi-Fi|Signal|Bluetooth', 'Video Game|Level|Board Game',
      'Drone|Hover|Remote Control Car', 'Camera|Flash|Binoculars', 'Smartwatch|Wrist|Fitness Tracker',
      'Selfie|Pose|Portrait', 'Virtual Reality|Headset|3D Glasses', 'Printer|Ink|Scanner',
      'Emoji|Face|Sticker', 'Password|Secret|PIN', 'Satellite|Orbit|Telescope',
      'Podcast|Episode|Radio', 'Battery|Charge|Plug', 'Social Media|Followers|Group Chat',
    ],
  },
  {
    id: 'fantasy', name: 'Fantasy', icon: '🐉', words: [
      'Dragon|Wings|Griffin', 'Wizard|Spell|Witch', 'Unicorn|Horn|Pegasus',
      'Vampire|Night|Werewolf', 'Mermaid|Seashell|Fairy', 'Ghost|Haunt|Zombie',
      'Treasure Chest|Locked|Magic Lamp', 'Giant|Huge|Troll', 'Elf|Ears|Gnome',
      'Magic Wand|Sparkle|Broomstick', 'Knight|Sword|Prince', 'Potion|Bottle|Cauldron',
      'Genie|Wish|Fairy Godmother', 'Time Machine|Past|Portal', 'Alien|Space|Robot',
      'Mummy|Wrapped|Skeleton', 'Superhero|Powers|Villain', 'Crystal Ball|Future|Tarot Cards',
    ],
  },
  {
    id: 'music', name: 'Music', icon: '🎸', words: [
      'Guitar|Strings|Ukulele', 'Piano|Keys|Accordion', 'Drums|Beat|Tambourine',
      'Violin|Bow|Cello', 'Trumpet|Brass|Saxophone', 'Karaoke|Singalong|Talent Show',
      'Opera|Dramatic|Musical', 'Rap|Rhymes|Poetry', 'Lullaby|Sleep|Nursery Rhyme',
      'Orchestra|Conductor|Choir', 'Disco|Glitter|Nightclub', 'Flute|Breath|Recorder',
      'Harmonica|Pocket|Kazoo', 'Music Festival|Crowd|Concert', 'Vinyl Record|Spin|Cassette',
      'Xylophone|Mallet|Triangle', 'Rock Band|Loud|Boy Band', 'Metronome|Tempo|Stopwatch',
    ],
  },
  {
    id: 'events', name: 'Holidays & Events', icon: '🎉', words: [
      'Christmas|December|New Year\'s Eve', 'Halloween|Costume|Fancy Dress Party', 'Birthday|Candles|Anniversary',
      'Wedding|Vows|Engagement Party', 'Easter|Hunt|Treasure Hunt', 'Valentine\'s Day|Romance|Date Night',
      'Graduation|Gown|Prom', 'Fireworks|Bang|Sparklers', 'Sleepover|Midnight|Movie Night',
      'Road Trip|Playlist|Cruise', 'Baby Shower|Gifts|Gender Reveal', 'Talent Show|Judges|Award Ceremony',
      'Barbecue|Smoke|Picnic', 'Surprise Party|Shh|Murder Mystery Party', 'Carnival|Parade|Circus',
      'Job Interview|Nervous|First Date', 'Sports Day|Medals|Olympics', 'Garage Sale|Bargain|Auction',
    ],
  },
  {
    id: 'countries', name: 'Countries', icon: '🌍', words: [
      'Japan|Islands|South Korea', 'France|Bread|Italy', 'Egypt|Ancient|Morocco',
      'Australia|Outback|New Zealand', 'Brazil|Carnival|Argentina', 'Canada|Polite|Sweden',
      'India|Spices|Thailand', 'Mexico|Fiesta|Spain', 'China|Wall|Vietnam',
      'England|Queue|Ireland', 'USA|Big|Canada', 'Greece|Myths|Turkey',
      'Iceland|Volcano|Greenland', 'Switzerland|Mountains|Austria', 'Kenya|Safari|Tanzania',
      'Netherlands|Bikes|Belgium', 'Fiji|Reef|Samoa', 'Peru|Llamas|Chile',
    ],
  },
  {
    id: 'crime', name: 'Crime Scene', icon: '🔎', words: [
      'Fingerprint|Smudge|Footprint', 'Magnifying Glass|Zoom|Microscope', 'Handcuffs|Arrest|Rope',
      'Alibi|Excuse|Witness', 'Mugshot|Photo|Wanted Poster', 'Getaway Car|Speed|Motorbike',
      'Safe|Combination|Vault', 'Ransom Note|Demand|Blackmail Letter', 'Disguise|Fake|Mask',
      'Poison|Deadly|Venom', 'Secret Passage|Hidden|Trapdoor', 'Crowbar|Pry|Hammer',
      'Stakeout|Waiting|Patrol', 'Interrogation|Questions|Interview', 'Jewel Heist|Diamonds|Bank Robbery',
      'Trench Coat|Collar|Raincoat', 'Lie Detector|Nervous|Truth Serum', 'Crime Lab|Samples|Evidence Locker',
    ],
  },
];

export const CATEGORIES = RAW.map((c) => ({
  id: c.id,
  name: c.name,
  icon: c.icon,
  words: c.words.map((s) => {
    const [word, hint, alt] = s.split('|');
    return { word, hint, alt };
  }),
}));

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
