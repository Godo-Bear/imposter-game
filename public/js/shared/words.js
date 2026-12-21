// Word bank (English). Each entry: "Word|Imposter hint|Undercover word"
// Hints are deliberately loose: they point the imposter in the right
// direction without giving the word away.
// A leading "!" marks a word that the Family filter leaves out.
// Categories with adult: true only appear with the Spicy 18+ pack.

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
      'Hot Chocolate|Mug|Milkshake', 'Fried Rice|Wok|Paella', 'Pretzel|Twist|Breadstick', 'Omelette|Flip|Scrambled Eggs', 'Lemonade|Sour|Iced Tea', 'Fish and Chips|Seaside|Fish Fingers', 'Noodle Soup|Slurp|Broth', 'Sandwich|Lunchbox|Wrap',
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
      'Hedgehog|Spiky|Porcupine', 'Flamingo|One leg|Heron', 'Jellyfish|Sting|Sea Anemone', 'Gorilla|Chest|Chimpanzee', 'Hamster|Wheel|Guinea Pig', 'Eagle|Soar|Hawk', 'Skunk|Smell|Raccoon', 'Camel|Hump|Llama',
    ],
  },
  {
    id: 'places', name: 'Places', icon: '🏛️', words: [
      'Airport|Departures|Train Station', 'Hospital|Emergency|Pharmacy', 'Library|Quiet|Bookshop',
      'Beach|Towel|Swimming Pool', 'Museum|Exhibit|Art Gallery', '!Casino|Luck|Arcade',
      'Zoo|Enclosure|Aquarium', 'Cinema|Screen|Theatre', 'Gym|Sweat|Yoga Studio',
      'Supermarket|Trolley|Market', '!Prison|Bars|Police Station', 'Haunted House|Creaky|Graveyard',
      'Space Station|Orbit|Submarine', 'Castle|Tower|Palace', 'Campsite|Outdoors|Cabin',
      'Theme Park|Queue|Water Park', 'Restaurant|Menu|Café', 'School|Bell|University',
      'Farm|Barn|Ranch', 'Lighthouse|Coast|Windmill', 'Hotel|Check-in|Hostel', 'Stadium|Crowd|Arena', 'Laundromat|Spin|Car Wash', 'Bakery|Fresh|Butcher', 'Bowling Alley|Lanes|Ice Rink', 'Petrol Station|Fill up|Car Park',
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
      'Nurse|Ward|Carer', 'Architect|Blueprint|Builder', 'Postal Worker|Round|Courier', '!Waiter|Tray|Bartender', 'Actor|Stage|Comedian', 'Taxi Driver|Fare|Bus Driver', 'Soldier|Uniform|Sailor', 'Librarian|Shelves|Archivist',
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
      'Gymnastics|Flexible|Trampolining', 'Fencing|Mask|Kendo', 'Horse Racing|Jockey|Show Jumping', 'Sumo|Heavy|Wrestling', 'Rowing|Oars|Kayaking', 'Baseball|Diamond|Softball', 'Water Polo|Pool|Handball', 'Sprinting|Fast|Hurdles',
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
      'Kettle|Boil|Coffee Machine', 'Iron|Creases|Hair Straightener', 'Rubbish Bin|Smelly|Recycling Box', 'Doorbell|Ding|Knocker', 'Light Bulb|Bright|Lamp', 'Hairdryer|Hot air|Fan', 'Curtains|Drawn|Blinds', 'Bunk Bed|Top|Hammock',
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
      'Tank|Armour|Armoured Van', 'Gondola|Venice|Punt', 'Jet Ski|Spray|Speedboat', 'Monster Truck|Crush|Pickup Truck', 'Unicycle|Wobble|Pogo Stick', 'Double-Decker Bus|Upstairs|Coach', 'Golf Cart|Course|Buggy', 'Fire Engine|Hose|Police Car',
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
      'Bow Tie|Fancy|Cravat', 'Flip-Flops|Beach|Sandals', 'Beanie|Winter|Cap', 'Kilt|Tartan|Skirt', 'Onesie|Cosy|Jumpsuit', 'High Heels|Tall|Platform Shoes', 'Uniform|Matching|Costume', 'Leather Jacket|Cool|Denim Jacket',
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
      'Quicksand|Sink|Mud', 'Avalanche|Rumble|Rockfall', 'Swamp|Murky|Marsh', 'Rock Pool|Crabs|Puddle', 'Oak Tree|Ancient|Pine Tree', 'Lightning|Flash|Spark', 'Hot Spring|Steam|Hot Tub', 'Meadow|Wildflowers|Lawn',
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
      'Hologram|3D|Projector', 'Microphone|Speak|Loudspeaker', 'Calculator|Sums|Abacus', 'GPS|Directions|Map', 'Touchscreen|Swipe|Trackpad', 'Livestream|Live|Video Call', 'QR Code|Scan|Barcode', 'Robot Vacuum|Bump|Lawn Mower',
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
      'Centaur|Half|Minotaur', 'Phoenix|Rebirth|Firebird', 'Leprechaun|Gold|Pixie', 'Kraken|Tentacles|Sea Serpent', 'Flying Carpet|Ride|Flying Broom', 'Invisibility Cloak|Vanish|Magic Ring', 'Goblin|Sneaky|Imp', 'Enchanted Forest|Glowing|Fairy Garden',
    ],
  },
  {
    id: 'music', name: 'Music', icon: '🎸', words: [
      'Guitar|Strings|Ukulele', 'Piano|Keys|Accordion', 'Drums|Beat|Tambourine',
      'Violin|Bow|Cello', 'Trumpet|Brass|Saxophone', 'Karaoke|Singalong|Talent Show',
      'Opera|Dramatic|Musical', 'Rap|Rhymes|Poetry', 'Lullaby|Sleep|Nursery Rhyme',
      'Orchestra|Conductor|Choir', '!Disco|Glitter|Nightclub', 'Flute|Breath|Recorder',
      'Harmonica|Pocket|Kazoo', 'Music Festival|Crowd|Concert', 'Vinyl Record|Spin|Cassette',
      'Xylophone|Mallet|Triangle', 'Rock Band|Loud|Boy Band', 'Metronome|Tempo|Stopwatch',
      'Bagpipes|Drone|Accordion', 'Harp|Angel|Lyre', 'Beatbox|Mouth|Whistling', 'Banjo|Twang|Mandolin', 'Lyrics|Words|Poem', 'Jukebox|Coins|Record Player', 'Encore|More|Applause', 'Lead Singer|Spotlight|Backing Singer',
    ],
  },
  {
    id: 'events', name: 'Holidays & Events', icon: '🎉', words: [
      'Christmas|December|New Year\'s Eve', 'Halloween|Costume|Fancy Dress Party', 'Birthday|Candles|Anniversary',
      'Wedding|Vows|Engagement Party', 'Easter|Hunt|Treasure Hunt', 'Valentine\'s Day|Romance|Date Night',
      'Graduation|Gown|Prom', 'Fireworks|Bang|Sparklers', 'Sleepover|Midnight|Movie Night',
      'Road Trip|Playlist|Cruise', 'Baby Shower|Gifts|Gender Reveal', 'Talent Show|Judges|Award Ceremony',
      'Barbecue|Smoke|Picnic', '!Surprise Party|Shh|Murder Mystery Party', 'Carnival|Parade|Circus',
      'Job Interview|Nervous|First Date', 'Sports Day|Medals|Olympics', 'Garage Sale|Bargain|Auction',
      'Bonfire|Marshmallows|Campfire', 'Parade|March|Procession', 'Quiz Night|Questions|Bingo', 'Housewarming|New home|Dinner Party', 'Fun Run|Charity|Fun Day', 'School Play|Stage|School Concert', 'Family Reunion|Relatives|Family Holiday', 'Pool Party|Splash|Beach Party',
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
      'Germany|Sausages|Austria', 'Jamaica|Reggae|Cuba', 'Norway|Fjords|Denmark', 'South Africa|Rainbow|Botswana', 'Thailand|Temples|Cambodia', 'Portugal|Tiles|Spain', 'Scotland|Kilts|Wales', 'Antarctica|Penguins|Arctic',
    ],
  },
  {
    id: 'crime', name: 'Crime Scene', icon: '🔎', words: [
      'Fingerprint|Smudge|Footprint', 'Magnifying Glass|Zoom|Microscope', 'Handcuffs|Arrest|Rope',
      'Alibi|Excuse|Witness', 'Mugshot|Photo|Wanted Poster', 'Getaway Car|Speed|Motorbike',
      'Safe|Combination|Vault', 'Ransom Note|Demand|Blackmail Letter', 'Disguise|Fake|Mask',
      '!Poison|Deadly|Venom', 'Secret Passage|Hidden|Trapdoor', 'Crowbar|Pry|Hammer',
      'Stakeout|Waiting|Patrol', 'Interrogation|Questions|Interview', '!Jewel Heist|Diamonds|Bank Robbery',
      'Trench Coat|Collar|Raincoat', 'Lie Detector|Nervous|Truth Serum', 'Crime Lab|Samples|Evidence Locker',
      'Evidence Bag|Sealed|Envelope', 'Search Warrant|Permission|Court Order', 'Escape Tunnel|Dig|Sewer', 'Forgery|Fake|Counterfeit Money', '!Pickpocket|Wallet|Shoplifter', 'Cold Case|Unsolved|Mystery Novel', 'Police Sketch|Drawing|Photofit', 'Prime Suspect|Motive|Accomplice',
    ],
  },
  {
    id: 'space', name: 'Space', icon: '🚀', words: [
      'Black Hole|Pull|Wormhole', 'Mars|Red|Venus', 'Saturn|Rings|Jupiter',
      'Comet|Tail|Asteroid', 'Galaxy|Spiral|Nebula', 'Spacesuit|Oxygen|Diving Suit',
      'Moon Landing|Small step|Mars Landing', 'UFO|Sighting|Satellite', 'Telescope|Lens|Observatory',
      'Shooting Star|Wish|Firework', 'Solar Eclipse|Darkness|Sunset', 'Gravity|Fall|Magnetism',
      'Milky Way|Stars|Constellation', 'Launch Pad|Countdown|Runway', 'Zero Gravity|Float|Trampoline',
      'Sun|Burn|Campfire', 'Moon Buggy|Wheels|Quad Bike', 'Meteor Shower|Night sky|Fireworks',
    ],
  },
  {
    id: 'ocean', name: 'Under the Sea', icon: '🐠', words: [
      'Seahorse|Curly|Pipefish', 'Starfish|Five|Sea Urchin', 'Whale|Huge|Dolphin',
      'Shipwreck|Sunken|Submarine', 'Clownfish|Stripes|Goldfish', 'Pearl|Shiny|Seashell',
      'Lobster|Claws|Crab', 'Sea Turtle|Ancient|Tortoise', 'Stingray|Flat|Flounder',
      'Scuba Diver|Bubbles|Snorkeller', 'Anglerfish|Lure|Lanternfish', 'Seaweed|Slimy|Kelp',
      'Sea Lion|Bark|Walrus', 'Pufferfish|Inflate|Balloon', 'Narwhal|Tusk|Swordfish',
      'Eel|Slippery|Sea Snake', 'Plankton|Tiny|Krill', 'Tsunami|Wave|Flood',
    ],
  },
  {
    id: 'games', name: 'Games & Toys', icon: '🎲', words: [
      'Jigsaw Puzzle|Pieces|Crossword', 'Teddy Bear|Cuddle|Doll', 'Yo-Yo|String|Spinning Top',
      'Hide and Seek|Count|Tag', 'Kite|Wind|Paper Plane', 'Building Blocks|Stack|Dominoes',
      'Marbles|Roll|Bouncy Ball', 'Trampoline|Bounce|Bouncy Castle', 'Playing Cards|Deck|Dice',
      'Water Pistol|Squirt|Water Balloon', 'Hopscotch|Chalk|Skipping Rope', 'Snakes and Ladders|Climb|Ludo',
      'Rocking Horse|Rock|Swing', 'Doll\'s House|Tiny|Toy Castle', 'Slime|Squishy|Play Dough',
      'Toy Train|Track|Racing Car Set', 'Musical Chairs|Music stops|Pass the Parcel', 'Treasure Hunt Map|X marks|Scavenger Hunt',
    ],
  },
  {
    id: 'fruitveg', name: 'Fruit & Veg', icon: '🍎', words: [
      'Banana|Peel|Plantain', 'Watermelon|Seeds|Melon', 'Strawberry|Cream|Raspberry',
      'Pineapple|Spiky|Mango', 'Carrot|Crunchy|Parsnip', 'Broccoli|Trees|Cauliflower',
      'Onion|Tears|Garlic', 'Potato|Mashed|Sweet Potato', 'Lemon|Sour|Lime',
      'Coconut|Hairy|Walnut', 'Corn|Cob|Peas', 'Pumpkin|Carve|Squash',
      'Grapes|Bunch|Cherries', 'Chilli|Hot|Pepper', 'Cucumber|Cool|Courgette',
      'Apple|Teacher|Pear', 'Tomato|Sauce|Red Pepper', 'Peach|Fuzzy|Apricot',
    ],
  },
  {
    id: 'sweets', name: 'Sweets & Desserts', icon: '🍰', words: [
      'Brownie|Gooey|Cookie', 'Candy Floss|Fluffy|Marshmallow', 'Lollipop|Stick|Candy Cane',
      'Jelly|Wobbly|Custard', 'Cheesecake|Creamy|Trifle', 'Apple Pie|Crust|Crumble',
      'Gingerbread Man|Spice|Shortbread', 'Macaron|Colourful|Meringue', 'Churros|Cinnamon|Fritters',
      'Fudge|Chewy|Toffee', 'Chewing Gum|Bubble|Mints', 'Sundae|Cherry on top|Banana Split',
      'Ice Lolly|Drips|Slushie', 'Tiramisu|Coffee|Mousse', 'Jelly Beans|Flavours|Gummy Bears',
      'Waffle Cone|Crunchy|Wafer', 'Chocolate Fountain|Dip|Fondue', 'Pavlova|Crispy|Eton Mess',
    ],
  },
  {
    id: 'science', name: 'Science', icon: '🔬', words: [
      'Magnet|Attract|Compass', 'Test Tube|Glass|Beaker', 'DNA|Spiral|Chromosome',
      'Atom|Tiny|Molecule', 'Fossil|Bones|Amber', 'Lab Coat|White|Overalls',
      'Electricity|Spark|Static', 'Experiment|Goggles|Science Fair', 'Periodic Table|Elements|Spreadsheet',
      'Brain|Think|Heart', 'Germs|Sneeze|Virus', 'Thermometer|Fever|Barometer',
      'Solar Panel|Sunlight|Wind Turbine', 'Prism|Light|Mirror', 'Explosion|Boom|Fizz',
      'Evolution|Ancestors|Family Tree', 'Laser|Beam|Torch', 'Petri Dish|Bacteria|Saucer',
    ],
  },
  {
    id: 'history', name: 'History', icon: '🏺', words: [
      'Pyramids|Triangle|Sphinx', 'Viking|Longship|Pirate', 'Gladiator|Arena|Knight',
      'Caveman|Club|Neanderthal', 'Dinosaur|Extinct|Mammoth', 'Samurai|Sword|Ninja',
      'Cowboy|Lasso|Sheriff', 'Pirate|Eyepatch|Smuggler', 'Roman Empire|Toga|Ancient Greece',
      'Stone Age|Flint|Bronze Age', 'Telegraph|Morse|Letter', 'Steam Train|Smoke|Horse and Cart',
      'Queen|Throne|Princess', 'Time Capsule|Buried|Message in a Bottle', 'Hieroglyphics|Symbols|Emoji',
      'Explorer|Map|Adventurer', 'Printing Press|Pages|Typewriter', 'Castle Siege|Catapult|Battle',
    ],
  },
  {
    id: 'spooky', name: 'Spooky', icon: '👻', words: [
      'Werewolf|Full moon|Wolf', 'Black Cat|Unlucky|Raven', 'Cobweb|Sticky|Dust',
      'Coffin|Lid|Crypt', 'Witch\'s Hat|Pointy|Wizard\'s Hat', 'Jack-o\'-Lantern|Glow|Candle',
      'Graveyard|Headstones|Church', 'Creepy Doll|Staring|Puppet', 'Scarecrow|Straw|Mannequin',
      'Frankenstein|Bolts|Robot', 'Spider|Eight|Scorpion', 'Trick or Treat|Doorstep|Carol Singing',
      'Monster Under the Bed|Dark|Bogeyman', 'Séance|Spirits|Fortune Teller', 'Haunted Mirror|Reflection|Portrait',
      'Creaky Door|Squeak|Floorboard', 'Cauldron|Bubble|Pot', 'Full Moon|Howl|Eclipse',
    ],
  },
  {
    id: 'hobbies', name: 'Hobbies', icon: '🎨', words: [
      'Painting|Brush|Drawing', 'Knitting|Wool|Crochet', 'Fishing|Bait|Sailing',
      'Gardening|Weeds|Farming', 'Photography|Shutter|Filming', 'Baking|Flour|Cooking',
      'Hiking|Trail|Camping', 'Reading|Chapters|Writing', 'Pottery|Clay|Sculpture',
      'Juggling|Balls|Magic Tricks', 'Birdwatching|Patience|Stargazing', 'Dancing|Moves|Aerobics',
      'Origami|Fold|Paper Planes', 'Board Games|Turn|Card Games', 'Stamp Collecting|Album|Coin Collecting',
      'Yoga|Stretch|Pilates', 'Singing|Voice|Humming', 'Scrapbooking|Glue|Journaling',
    ],
  },
  // ---------------- Spicy 18+ pack (party humour, nothing explicit)
  {
    id: 'date', adult: true, name: 'Date Night', icon: '💋', words: [
      'First Date|Nervous|Blind Date', 'Kiss|Lips|Hug', 'Love Letter|Ink|Valentine Card', 'Candlelit Dinner|Romantic|Picnic',
      'Dating App|Swipe|Social Media', 'Ex|Past|Crush', 'Engagement Ring|Diamond|Wedding Ring', 'Honeymoon|Trip|Holiday',
      'Love Bite|Neck|Bruise', 'Flirting|Wink|Compliment', 'Speed Dating|Timer|Job Interview', 'Long-Distance|Miles|Pen Pal',
      'Breakup|Tears|Divorce', 'Red Roses|Thorns|Tulips', 'Slow Dance|Sway|Waltz', 'Walk of Shame|Morning|Commute',
      'Third Wheel|Extra|Chaperone', 'Netflix and Chill|Sofa|Movie Night',
    ],
  },
  {
    id: 'party', adult: true, name: 'Party Night', icon: '🍻', words: [
      'Hangover|Regret|Headache', 'Tequila|Salt|Vodka', 'Beer Pong|Cups|Flip Cup', 'Bouncer|Door|Security Guard',
      'Nightclub|Queue|Bar', 'Cocktail|Umbrella|Mocktail', 'Afterparty|Late|House Party', 'Kebab|3am|Pizza Slice',
      'Hen Party|Sash|Stag Do', 'Bartender|Tips|Waiter', 'Drinking Game|Rules|Truth or Dare', 'Champagne|Bubbles|Prosecco',
      'Taxi Home|Meter|Night Bus', 'Dance Floor|Lights|Stage', 'Fake ID|Lie|Passport', 'Pub Crawl|Route|Road Trip',
      'Karaoke Bar|Mic|Pub Quiz', 'Shots|Tiny|Jelly Shots',
    ],
  },
  {
    id: 'awkward', adult: true, name: 'Awkward Moments', icon: '😳', words: [
      'Wedgie|Pants|Wardrobe Malfunction', 'Fart|Smell|Burp', 'Spinach in Teeth|Smile|Lipstick on Teeth', 'Wrong Name|Oops|Wrong Number',
      'Reply All|Email|Group Chat', 'Open Fly|Zip|Untied Shoelaces', 'Walking into a Glass Door|Bump|Tripping on Stairs', 'Waving at a Stranger|Hand|Missed High Five',
      'Sweaty Palms|Nervous|Blushing', 'Forgetting the Lyrics|Song|Forgetting a Speech', 'Meeting the Parents|Dinner|Job Interview', 'Bumping into an Ex|Small talk|Bumping into a Teacher',
      'Stomach Rumble|Quiet|Hiccups', 'Butt Dial|Pocket|Accidental Video Call', 'Liking an Old Photo|Scroll|Typing Then Deleting', 'Silent Lift|Floors|Waiting Room',
      'Laughing at the Wrong Moment|Giggle|Laughing in Class', 'Sleep Talking|Night|Sleepwalking',
    ],
  },
  {
    id: 'guilty', adult: true, name: 'Guilty Pleasures', icon: '😈', words: [
      'Reality TV|Drama|Soap Opera', 'Stalking an Ex Online|Scroll|Googling Yourself', 'Midnight Snack|Fridge|Breakfast in Bed', 'Lying About Your Age|Number|Lying About Your Height',
      'Calling in Sick|Cough|Skipping Class', 'Gossip|Whisper|Rumour', 'Eating in the Car|Crumbs|Eating in Bed', 'Binge-Watching|Episodes|Gaming Marathon',
      'Singing in the Shower|Echo|Singing in the Car', 'Regifting|Wrap|Re-using a Card', 'Skipping the Gym|Excuse|Skipping Breakfast', 'Sneaking Snacks into the Cinema|Pockets|Smuggling',
      'Fast Food at 2am|Drive-thru|Cereal for Dinner', 'Online Shopping at Night|Basket|Impulse Buy', 'Pretending to Be Busy|Phone|Fake Laughing', 'Reading Their Messages|Peek|Eavesdropping',
      'Napping at Work|Desk|Napping in Class', 'Eating Out of the Tub|Spoon|Drinking from the Carton',
    ],
  },
];

/** Turns raw "Word|Hint|Undercover" lists into category objects. */
export function parseBank(raw) {
  return raw.map((c) => ({
    id: c.id,
    name: c.name,
    icon: c.icon,
    adult: !!c.adult,
    words: c.words.map((s) => {
      const mature = s.startsWith('!');
      const [word, hint, alt] = (mature ? s.slice(1) : s).split('|');
      return { word, hint, alt, mature };
    }),
  }));
}

export const CATEGORIES = parseBank(RAW);
export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
