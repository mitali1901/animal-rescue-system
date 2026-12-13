import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';
import { syncDataToMongo } from './mongodb.js';
import { INDIAN_VERIFIED_HELPERS } from './seedIndianHelpers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_FILE = path.join(__dirname, 'data.json');

function withGeoPoint(item) {
  const lat = parseFloat(item.lat);
  const lng = parseFloat(item.lng);
  const hasValidCoords = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
  return {
    ...item,
    location: hasValidCoords
      ? { type: 'Point', coordinates: [lng, lat] }
      : { type: 'Point', coordinates: [0, 0] }
  };
}

const SEEDED_INDIAN_HELPERS = INDIAN_VERIFIED_HELPERS.map(withGeoPoint);

const INITIAL_DATA = {
  rescues: [],
  rescueTracking: [],
  adoptions: [
    {
      id: 'pet-1',
      name: 'Bella',
      species: 'Dog',
      breed: 'Golden Retriever Mix',
      age: '1.5 Years',
      gender: 'Female',
      size: 'Medium',
      vaccinated: true,
      neutered: true,
      urgency: 'Normal',
      location: 'Haven Shelter, Downtown',
      description: 'Bella is an incredibly affectionate and cheerful girl who loves fetch and gentle belly rubs. Great with children and other pets!',
      imageUrl: 'https://images.unsplash.com/photo-1552053831-71594a27632d?auto=format&fit=crop&w=600&q=80',
      tags: ['Friendly', 'House-Trained', 'Playful', 'Good with Kids']
    },
    {
      id: 'pet-2',
      name: 'Oliver',
      species: 'Cat',
      breed: 'British Shorthair Mix',
      age: '8 Months',
      gender: 'Male',
      size: 'Small',
      vaccinated: true,
      neutered: true,
      urgency: 'Urgent Foster',
      location: 'Purr Haven Rescue',
      description: 'Oliver was rescued from a rainy alleyway. He is a purring machine who loves window spots and feather toys.',
      imageUrl: 'https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?auto=format&fit=crop&w=600&q=80',
      tags: ['Cuddle Bug', 'Litter-Trained', 'Calm', 'Indoor Only']
    },
    {
      id: 'pet-3',
      name: 'Milo & Otis',
      species: 'Dog',
      breed: 'Beagle Puppies',
      age: '4 Months',
      gender: 'Male',
      size: 'Small',
      vaccinated: true,
      neutered: false,
      urgency: 'Normal',
      location: 'Sunny Meadows Rescue',
      description: 'Inseparable energetic duo! Looking for a loving household with a yard where they can explore together.',
      imageUrl: 'https://images.unsplash.com/photo-1537151608828-ea2b11777ee8?auto=format&fit=crop&w=600&q=80',
      tags: ['Bonded Pair', 'Energetic', 'Puppy', 'Needs Yard']
    },
    {
      id: 'pet-4',
      name: 'Cleo',
      species: 'Cat',
      breed: 'Siamese Mix',
      age: '2 Years',
      gender: 'Female',
      size: 'Medium',
      vaccinated: true,
      neutered: true,
      urgency: 'Normal',
      location: 'City Animal Care',
      description: 'Vocal, intelligent, and highly affectionate companion. Cleo greets you at the door every time you return home.',
      imageUrl: 'https://images.unsplash.com/photo-1573865526739-10659fec78a5?auto=format&fit=crop&w=600&q=80',
      tags: ['Vocal', 'Smart', 'Lap Cat', 'Single Pet Preferred']
    },
    {
      id: 'pet-5',
      name: 'Sunny',
      species: 'Bird',
      category: 'Cockatiel',
      breed: 'Yellow-Crested Cockatiel',
      age: '1 Year',
      gender: 'Male',
      size: 'Small',
      vaccinated: true,
      neutered: false,
      urgency: 'Normal',
      location: 'Feathered Friends Rescue',
      description: 'Sunny is a cheerful hand-tame Cockatiel who whistles happy tunes and bows for gentle head scratches. Loves seeds and gentle company.',
      imageUrl: '/images/birds/cockatiel.jpg',
      tags: ['Whistler', 'Hand-Tame', 'Gentle', 'Quiet', 'Cockatiel']
    },
    {
      id: 'pet-7',
      name: 'Rio',
      species: 'Bird',
      category: 'Parrot & Macaw',
      breed: 'Scarlet Macaw',
      age: '4 Years',
      gender: 'Male',
      size: 'Large',
      vaccinated: true,
      neutered: false,
      urgency: 'Urgent Foster',
      location: 'Tropical Wings Sanctuary',
      description: 'Rio is a magnificent, highly intelligent Scarlet Macaw who knows 15+ words and phrases. Looking for an experienced bird lover with ample space.',
      imageUrl: '/images/birds/macaw.jpg',
      tags: ['Vocal Talker', 'Intelligent', 'Urgent Foster', 'Experienced', 'Macaw']
    },
    {
      id: 'pet-8',
      name: 'Kiwi & Pip',
      species: 'Bird',
      category: 'Budgie & Parakeet',
      breed: 'Bonded Budgies (Parakeets)',
      age: '8 Months',
      gender: 'Pair',
      size: 'Small',
      vaccinated: true,
      neutered: false,
      urgency: 'Normal',
      location: 'Sunny Meadow Avian Haven',
      description: 'Inseparable cheerful budgie pair with vibrant turquoise and emerald plumage! They chirp melodies, eat greens, and are beginner-friendly.',
      imageUrl: '/images/birds/budgies.jpg',
      tags: ['Bonded Pair', 'Beginner Friendly', 'Playful', 'Chirpy', 'Budgie']
    },
    {
      id: 'pet-9',
      name: 'Mango & Peaches',
      species: 'Bird',
      category: 'Lovebird',
      breed: 'Peach-Faced Lovebirds',
      age: '1.5 Years',
      gender: 'Pair',
      size: 'Small',
      vaccinated: true,
      neutered: false,
      urgency: 'Urgent Foster',
      location: 'Small Wings Sanctuary',
      description: 'Deeply bonded peach-faced lovebird pair who groom each other constantly. Very active and curious, they love climbing and foraging toys.',
      imageUrl: '/images/birds/lovebirds.jpg',
      tags: ['Bonded Pair', 'Cuddle Bugs', 'Curious', 'Colorful', 'Lovebird']
    },
    {
      id: 'pet-10',
      name: 'Casper',
      species: 'Bird',
      category: 'Cockatoo',
      breed: 'Sulphur-Crested Cockatoo',
      age: '3 Years',
      gender: 'Male',
      size: 'Large',
      vaccinated: true,
      neutered: false,
      urgency: 'Normal',
      location: 'Haven Avian Sanctuary',
      description: 'Casper is an energetic, affectionate white Cockatoo who dances to music, bobs his head, and raises his golden crest when happy. Loves interactive attention.',
      imageUrl: '/images/birds/cockatoo.jpg',
      tags: ['Dancer', 'Loves Music', 'Affectionate', 'Playful', 'Cockatoo']
    },
    {
      id: 'pet-11',
      name: 'Chirpy',
      species: 'Bird',
      category: 'Canary & Finch',
      breed: 'Yellow Song Canary',
      age: '1 Year',
      gender: 'Male',
      size: 'Small',
      vaccinated: true,
      neutered: false,
      urgency: 'Normal',
      location: 'City Songbird Rescue',
      description: 'Chirpy has a bright golden coat and fills the room with melodic, soothing songs every sunrise. Independent, gentle, and perfect for peaceful apartment living.',
      imageUrl: '/images/birds/canary.jpg',
      tags: ['Melodic Singer', 'Calm', 'Apartment Friendly', 'Gentle', 'Canary']
    },
    {
      id: 'pet-12',
      name: 'Skye',
      species: 'Bird',
      category: 'Conure & Lorikeet',
      breed: 'Rainbow Lorikeet',
      age: '2 Years',
      gender: 'Female',
      size: 'Medium',
      vaccinated: true,
      neutered: false,
      urgency: 'Normal',
      location: 'Avian Care Center',
      description: 'Skye is a dazzling, colorful acrobat with a huge personality! She loves hanging upside down, playing with bells, and splashing in shallow bird baths.',
      imageUrl: '/images/birds/lorikeet.jpg',
      tags: ['Acrobatic', 'Colorful', 'Playful', 'Energetic', 'Lorikeet']
    },
    {
      id: 'pet-6',
      name: 'Barnaby',
      species: 'Bunny',
      breed: 'Holland Lop',
      age: '1 Year',
      gender: 'Male',
      size: 'Small',
      vaccinated: true,
      neutered: true,
      urgency: 'Urgent Foster',
      location: 'Small Paws Sanctuary',
      description: 'Soft floppy-eared bunny who loves fresh parsley and carrot treats. Litter box trained!',
      imageUrl: 'https://images.unsplash.com/photo-1585110396000-c9ffd4e4b308?auto=format&fit=crop&w=600&q=80',
      tags: ['Litter-Trained', 'Soft', 'Gentle', 'Quiet Home']
    }
  ],
  petCareGuides: [
    // FIRST AID (4 guides)
    {
      id: 'guide-1',
      title: 'First Aid for Injured Paw or Wound',
      category: 'First Aid',
      targetAnimal: 'Dog / Cat',
      symptoms: ['Limping', 'Bleeding paw', 'Crying on step', 'Cut paw pad'],
      steps: [
        'Muzzle gently if in pain to prevent accidental biting.',
        'Flush wound gently with sterile saline or lukewarm clean water.',
        'Apply pressure with clean gauze to stop minor bleeding.',
        'Wrap loosely with self-adhesive bandage (do not restrict circulation).',
        'Contact a vet immediately if wound is deep or bleeding persists.'
      ],
      warningSign: 'Severe swelling, bone visibility, or continuous bleeding over 10 minutes.'
    },
    {
      id: 'guide-5',
      title: 'Minor Burns & Hot Pavement Paw Blisters',
      category: 'First Aid',
      targetAnimal: 'Dog / Cat',
      symptoms: ['Blistered paw pads', 'Licking paws excessively', 'Redness', 'Sensitive walking'],
      steps: [
        'Move your pet onto cool grass or indoors onto a clean soft mat.',
        'Cool the affected paw or skin gently with cool (not ice-cold) running water for 10 minutes.',
        'Do NOT pop blisters or apply butter, toothpaste, or human ointments.',
        'Protect the paw with a clean breathable cotton sock or loose sterile dressing.',
        'Prevent licking with an e-collar and schedule a veterinary check for pain relief.'
      ],
      warningSign: 'Deep peeling skin, charred tissue, or signs of severe pain or infection.'
    },
    {
      id: 'guide-6',
      title: 'Safe Tick Removal & Bite Site Care',
      category: 'First Aid',
      targetAnimal: 'All Animals',
      symptoms: ['Attached tick', 'Localized skin bump', 'Scratching one spot'],
      steps: [
        'Part the fur gently and grasp the tick as close to the skin as possible using fine-tipped tweezers or a tick hook.',
        'Pull upward with steady, even pressure—do NOT twist, crush, or burn the tick.',
        'Clean the bite site and your hands thoroughly with mild antiseptic or soap and water.',
        'Dispose of the tick in rubbing alcohol inside a sealed container.',
        'Monitor the area for redness over the next 2 weeks.'
      ],
      warningSign: 'Fever, lethargy, loss of appetite, or pale gums (signs of tick fever).'
    },
    {
      id: 'guide-7',
      title: 'First Aid for Injured Wing or Shock in Birds',
      category: 'First Aid',
      targetAnimal: 'Bird',
      symptoms: ['Drooping wing', 'Unable to fly', 'Fluffed feathers', 'Heavy breathing'],
      steps: [
        'Place the bird gently in a dark, quiet, ventilated cardboard box lined with a soft towel.',
        'Keep the box warm and away from pets, bright lights, and loud noises to reduce shock.',
        'Do NOT force food or water into the beak of a shocked or injured bird.',
        'Avoid pulling feathers or attempting to set bones yourself.',
        'Transport promptly to an avian veterinarian or local wildlife rescue centre.'
      ],
      warningSign: 'Open fracture, active bleeding, or unresponsiveness.'
    },
    {
      id: 'guide-14',
      title: 'Stopping Nosebleeds & Facial Trauma Care',
      category: 'First Aid',
      targetAnimal: 'Dog / Cat',
      symptoms: ['Bleeding nostrils', 'Sneezing blood', 'Swollen muzzle', 'Facial bump'],
      steps: [
        'Keep the animal calm and still—excitement raises blood pressure and worsens bleeding.',
        'Apply a clean cold compress wrapped in a soft cloth gently over the bridge of the nose for 5–10 minutes.',
        'Keep the head slightly elevated or level so blood does not pool down the throat.',
        'Do NOT pack tissue or cotton deep inside the nostrils.',
        'Have a veterinarian check for foreign objects, clotting issues, or nasal fractures.'
      ],
      warningSign: 'Bleeding lasting longer than 15 minutes, pale gums, or labored breathing.'
    },
    {
      id: 'guide-15',
      title: 'Bee, Wasp & Insect Sting Swelling Relief',
      category: 'First Aid',
      targetAnimal: 'Dog / Cat',
      symptoms: ['Sudden pawing at face', 'Swollen muzzle', 'Localized welt', 'Yelping outdoors'],
      steps: [
        'Inspect the muzzle, paws, and mouth gently for a visible stinger.',
        'Scrape a stinger sideways off the skin using a flat card edge—avoid squeezing any venom sac with tweezers.',
        'Apply a cool damp cloth or wrapped ice pack to the swollen spot for 5–10 minutes.',
        'Keep the pet quiet and monitor breathing closely for the next 2 hours.',
        'Ask a veterinarian before giving any antihistamine—never give human painkillers.'
      ],
      warningSign: 'Facial hives spreading rapidly, vomiting, weakness, or noisy/difficult breathing (anaphylaxis).'
    },
    {
      id: 'guide-16',
      title: 'Stabilizing Suspected Limb Sprains & Strains',
      category: 'First Aid',
      targetAnimal: 'Dog / Cat',
      symptoms: ['Sudden limping', 'Favoring one leg', 'Tender joint', 'Reluctance to jump'],
      steps: [
        'Restrict movement immediately—keep the pet in a quiet crate or small room and use a short leash for bathroom breaks.',
        'Apply a cloth-wrapped cool pack gently on the tender joint for 10 minutes to reduce swelling.',
        'Do NOT force-stretch the leg or give human anti-inflammatory pills (ibuprofen/paracetamol are toxic to pets).',
        'Support heavy dogs with a towel sling under the belly or chest when walking.',
        'Arrange a veterinary exam if weight-bearing does not improve within 24 hours.'
      ],
      warningSign: 'Leg held completely off the ground, abnormal angle, bone grating, or swelling.'
    },
    {
      id: 'guide-17',
      title: 'Cleaning Dog & Cat Bite or Scratch Wounds',
      category: 'First Aid',
      targetAnimal: 'Dog / Cat',
      symptoms: ['Puncture mark', 'Matted bloody fur', 'Swollen bite area', 'Wincing on touch'],
      steps: [
        'Carefully clip or part hair around the puncture so dirt does not trap inside the wound.',
        'Flush thoroughly with sterile saline or lukewarm clean water for several minutes.',
        'Pat dry with clean gauze and prevent licking with an e-collar.',
        'Do NOT seal deep puncture wounds with thick creams or tight tape, as bite bacteria cause abscesses.',
        'Visit a veterinarian within 12–24 hours for proper antibiotics and rabies booster check.'
      ],
      warningSign: 'Pus drainage, foul odor, warm painful lump, fever, or bite from an unknown stray.'
    },

    // EMERGENCY (4 guides)
    {
      id: 'guide-2',
      title: 'Dealing with Heatstroke & Dehydration',
      category: 'Emergency',
      targetAnimal: 'All Animals',
      symptoms: ['Excessive panting', 'Drooling', 'Lethargy', 'Bright red gums'],
      steps: [
        'Move pet immediately into cool shade or air-conditioned space.',
        'Offer small sips of cool (not ice cold) drinking water.',
        'Wipe paws, belly, and ears with cool damp towels.',
        'Turn on a fan to increase airflow across the body.',
        'Transport immediately to nearest emergency vet clinic.'
      ],
      warningSign: 'Vomiting, collapse, or loss of consciousness.'
    },
    {
      id: 'guide-8',
      title: 'Suspected Poisoning or Toxic Food Ingestion',
      category: 'Emergency',
      targetAnimal: 'Dog / Cat',
      symptoms: ['Sudden vomiting', 'Chocolate/grape/onion eaten', 'Tremors', 'Foaming mouth'],
      steps: [
        'Remove any remaining toxic substance or packaging immediately so no more is swallowed.',
        'Take a photo of the packaging, plant, or food label to show the veterinarian.',
        'Do NOT induce vomiting unless specifically instructed by a veterinarian.',
        'Rinse the mouth gently with water only if your pet is fully alert and swallowing normally.',
        'Rush to the nearest emergency veterinary hospital immediately.'
      ],
      warningSign: 'Seizures, difficulty breathing, collapse, or ingestion of rat poison, xylitol, or human medicines.'
    },
    {
      id: 'guide-9',
      title: 'Choking & Airway Obstruction Response',
      category: 'Emergency',
      targetAnimal: 'Dog / Cat',
      symptoms: ['Pawing at mouth', 'Gagging silently', 'Blue/pale gums', 'Panic'],
      steps: [
        'Stay calm and gently open the mouth to look for a visible object—only sweep it out if clearly reachable.',
        'Do NOT push an object deeper into the throat with blind fingers.',
        'For small pets, hold firmly against your chest head-down and give 4–5 gentle back blows between shoulder blades.',
        'For larger dogs, perform careful upward abdominal thrusts just behind the ribcage.',
        'Even after clearing the object, have a vet check for throat swelling or injury.'
      ],
      warningSign: 'Loss of consciousness, blue tongue/gums, or inability to breathe.'
    },
    {
      id: 'guide-10',
      title: 'Seizures & Convulsions Emergency Protocol',
      category: 'Emergency',
      targetAnimal: 'Dog / Cat',
      symptoms: ['Uncontrolled shaking', 'Paddling legs', 'Stiff body', 'Temporary disorientation'],
      steps: [
        'Clear away furniture, stairs, and hard objects so the pet cannot hurt itself.',
        'Do NOT put your hands near the mouth or try to hold the tongue.',
        'Dim the lights, turn off loud sounds, and time the seizure on your phone.',
        'Keep the pet cool with gentle airflow after convulsions stop, as body temperature can spike.',
        'Contact an emergency veterinarian right away, especially for a first-time seizure.'
      ],
      warningSign: 'Seizure lasting over 3 minutes, repeated seizures back-to-back, or non-recovery.'
    },
    {
      id: 'guide-18',
      title: 'Road Accident & Internal Bleeding Shock Care',
      category: 'Emergency',
      targetAnimal: 'All Animals',
      symptoms: ['Hit by vehicle', 'Pale white gums', 'Cold paws', 'Rapid shallow breathing'],
      steps: [
        'Approach cautiously—an injured animal may bite out of fear; use a thick blanket to gently wrap or lift.',
        'Slide the animal flat onto a rigid board, cardboard, or sturdy blanket stretcher to keep the spine aligned.',
        'Apply direct clean gauze pressure to any active external bleeding without twisting limbs.',
        'Cover lightly with a clean sheet to conserve body heat and prevent shock.',
        'Transport immediately to the nearest 24/7 emergency veterinary hospital.'
      ],
      warningSign: 'White/gray gums, distended belly, unresponsiveness, or coughing blood.'
    },
    {
      id: 'guide-19',
      title: 'Bloat (GDV) & Severe Abdominal Swelling Alert',
      category: 'Emergency',
      targetAnimal: 'Dog',
      symptoms: ['Swollen tight belly', 'Unproductive retching', 'Restlessness', 'Heavy drooling'],
      steps: [
        'Treat unproductive gagging with a tight, drum-like belly as a life-threatening emergency.',
        'Do NOT give water, food, or anti-gas tablets.',
        'Keep the dog calm and avoid pressing hard on the abdomen.',
        'Call the nearest emergency veterinary clinic while heading straight there so surgery prep can start.'
      ],
      warningSign: 'Sudden collapse, pale gums, rapid heart rate, and repeated failed attempts to vomit.'
    },
    {
      id: 'guide-20',
      title: 'Snakebite or Venomous Bite Emergency Steps',
      category: 'Emergency',
      targetAnimal: 'All Animals',
      symptoms: ['Two puncture marks', 'Rapid limb swelling', 'Sudden weakness', 'Excessive salivation'],
      steps: [
        'Move the animal safely away from the snake or brush—do NOT attempt to catch or kill the snake.',
        'Keep the bitten animal completely still; carry small pets so venom does not spread faster through muscle movement.',
        'Remove tight collars or harnesses near the head/neck before swelling increases.',
        'Do NOT cut the wound, apply a tight tourniquet, or try to suck out venom.',
        'Rush immediately to an emergency veterinary hospital equipped with antivenom.'
      ],
      warningSign: 'Swelling around face/throat, paralysis, bleeding gums, or collapse.'
    },
    {
      id: 'guide-21',
      title: 'Hypothermia & Cold Exposure Warming Protocol',
      category: 'Emergency',
      targetAnimal: 'All Animals',
      symptoms: ['Violent shivering', 'Ice-cold ears/paws', 'Slow breathing', 'Extreme drowsiness'],
      steps: [
        'Bring the animal immediately into a warm, draft-free indoor room.',
        'Dry wet fur thoroughly using warm dry towels.',
        'Wrap in pre-warmed blankets and place towel-wrapped warm (not hot) water bottles near the chest and belly.',
        'Offer lukewarm water or honey-water rubbed gently on gums ONLY if conscious and able to swallow.',
        'Seek veterinary care to monitor core temperature and prevent organ shock.'
      ],
      warningSign: 'Shivering stops suddenly, stiff muscles, fixed pupils, or unconsciousness.'
    },

    // GENERAL REMEDY (4 guides)
    {
      id: 'guide-3',
      title: 'Treating Mild Eye Irritation / Discharge',
      category: 'General Remedy',
      targetAnimal: 'Cat / Dog',
      symptoms: ['Squinting', 'Watery eye discharge', 'Red eyelid', 'Dust irritation'],
      steps: [
        'Clean surrounding fur gently with a warm, damp cotton ball (use separate ball for each eye).',
        'Check for loose eyelash or dust.',
        'Do NOT use human eye drops, as they can cause severe injury to pet eyes.',
        'If discharge turns yellow/green, schedule a vet check for antibiotic eye drops.'
      ],
      warningSign: 'Cloudy cornea, eye held completely shut, or visible scratches.'
    },
    {
      id: 'guide-11',
      title: 'Soothing Mild Upset Stomach & Loose Stools',
      category: 'General Remedy',
      targetAnimal: 'Dog / Cat',
      symptoms: ['Mild diarrhea', 'Gurgling stomach', 'Skipped one meal', 'Soft stool'],
      steps: [
        'Ensure constant access to fresh, clean drinking water in small frequent bowls.',
        'Rest the stomach briefly (4–6 hours for adult dogs only; never fast puppies, kittens, or small pets).',
        'Offer a small bland meal such as plain boiled rice with plain boiled boneless chicken.',
        'Avoid dairy, spicy scraps, oily human food, and sudden treat changes.',
        'Gradually transition back to regular food over 2–3 days once stools firm up.'
      ],
      warningSign: 'Bloody stool, repeated vomiting, extreme lethargy, or diarrhea lasting over 24 hours.'
    },
    {
      id: 'guide-12',
      title: 'Calming Itchy Skin, Allergies & Flea Irritation',
      category: 'General Remedy',
      targetAnimal: 'Dog / Cat',
      symptoms: ['Constant scratching', 'Red itchy belly', 'Chewing paws', 'Flaky coat'],
      steps: [
        'Wipe paws and belly with a clean damp cloth after outdoor walks to remove pollen and dust.',
        'Give a gentle lukewarm bath with a vet-approved oatmeal or hypoallergenic pet shampoo.',
        'Check fur base near the tail and neck for fleas or flea dirt using a fine comb.',
        'Keep bedding washed in mild unscented detergent and dried in sunlight.',
        'Book a vet check for safe parasite prevention or allergy relief.'
      ],
      warningSign: 'Raw oozing hot spots, hair loss patches, foul skin odor, or facial swelling.'
    },
    {
      id: 'guide-13',
      title: 'Gentle Outer Ear Cleaning & Odor Prevention',
      category: 'General Remedy',
      targetAnimal: 'Dog / Cat',
      symptoms: ['Head shaking', 'Mild ear wax', 'Scratching ears', 'Slight ear odor'],
      steps: [
        'Inspect the outer ear flap for redness, swelling, or trapped grass seeds before cleaning.',
        'Use ONLY a veterinary ear-cleaning solution applied onto a soft cotton pad or gauze.',
        'Gently wipe only the visible outer folds of the ear canal.',
        'NEVER insert cotton swabs (Q-tips) deep into the ear canal.',
        'Dry the outer ear gently with clean soft tissue afterward.'
      ],
      warningSign: 'Dark coffee-ground debris, thick pus, head tilt, or yelping when the ear is touched.'
    },
    {
      id: 'guide-22',
      title: 'Relieving Hairballs & Mild Constipation in Cats',
      category: 'General Remedy',
      targetAnimal: 'Cat',
      symptoms: ['Dry hacking', 'Straining in litter box', 'Small hard stools', 'Grooming fur clumps'],
      steps: [
        'Brush your cat daily with a soft grooming brush to remove loose shedding fur before it is swallowed.',
        'Encourage hydration using a pet water fountain or adding a spoon of warm water to wet food.',
        'Offer a vet-approved hairball gel or a small teaspoon of plain unsweetened pumpkin puree (if accepted).',
        'Keep the litter box spotless and easily accessible to prevent stool holding.'
      ],
      warningSign: 'Straining without passing stool for > 24 hours, repeated vomiting, or crying in the litter box.'
    },
    {
      id: 'guide-23',
      title: 'Dry Cracked Nose & Paw Pad Moisturizing Care',
      category: 'General Remedy',
      targetAnimal: 'Dog',
      symptoms: ['Rough cracked paw pads', 'Dry flaky nose', 'Mild chapping after walks'],
      steps: [
        'Wipe paws clean with lukewarm water after walks on dusty roads or salted/treated floors.',
        'Pat paws and nose gently dry with a soft towel.',
        'Apply a thin layer of pet-safe paw balm, coconut oil, or shea butter—avoid zinc oxide or medicated human creams.',
        'Distract your dog for 5–10 minutes with a chew or meal so the balm absorbs before licking.'
      ],
      warningSign: 'Deep bleeding fissures, crusted sores, or oozing cracks on the nose or paws.'
    },
    {
      id: 'guide-24',
      title: 'Mild Kennel Cough & Throat Soothing Care',
      category: 'General Remedy',
      targetAnimal: 'Dog',
      symptoms: ['Dry honking cough', 'Throat clearing', 'Mild gagging after excitement'],
      steps: [
        'Switch from a neck collar to a chest harness during walks so there is zero pressure on the windpipe.',
        'Run a cool-mist humidifier or sit with your dog in a steamy bathroom for 10 minutes to soothe airways.',
        'Offer lukewarm water and moistened kibble or soft food that slides down easily.',
        'Isolate from other dogs and rest indoors until cleared by a veterinarian.'
      ],
      warningSign: 'Thick green nasal discharge, fever, refusal to eat, or heavy chest breathing.'
    },
    {
      id: 'guide-25',
      title: 'Managing Stress, Fireworks Anxiety & Motion Sickness',
      category: 'General Remedy',
      targetAnimal: 'Dog / Cat',
      symptoms: ['Trembling during thunder', 'Pacing', 'Car drooling', 'Hiding under bed'],
      steps: [
        'Create a quiet, cozy den away from windows with curtains drawn and calming background white noise or soft music.',
        'Provide familiar-scented bedding and interactive lick mats or puzzle toys.',
        'For car travel, withhold heavy meals 2–3 hours prior and keep the car well ventilated.',
        'Never punish fearful behavior—stay calm and let your pet choose their safe resting spot.'
      ],
      warningSign: 'Self-injury trying to escape, prolonged refusal to eat, or panic episodes.'
    }
  ],
  helpers: SEEDED_INDIAN_HELPERS,
  hospitals: SEEDED_INDIAN_HELPERS.filter(h => (h.categories || []).includes('Hospital')),
  adoptionApplications: [
    {
      id: 'app-seed-1',
      petId: 'pet-1',
      petName: 'Bella',
      applicantName: 'Sophia Martinez',
      email: 'sophia@example.com',
      phone: '+1 (555) 321-9876',
      housingType: 'Single Family House with Fenced Yard',
      hasOtherPets: 'Yes, 1 friendly Golden Retriever',
      message: 'We are a loving family looking for a playmate for our dog Cooper. Bella will have a huge yard and constant love!',
      submittedAt: '2026-08-28T16:20:00Z',
      status: 'Approved & Schedule Visit'
    },
    {
      id: 'app-seed-2',
      petId: 'pet-2',
      petName: 'Oliver',
      applicantName: 'Lucas Vance',
      email: 'lucas.v@example.com',
      phone: '+1 (555) 432-1098',
      housingType: 'Sunny Apartment',
      hasOtherPets: 'No, looking for first cat',
      message: 'I work remotely and have a cozy apartment with sunlit window perches perfect for Oliver.',
      submittedAt: '2026-08-29T08:10:00Z',
      status: 'Pending Review'
    }
  ],
  consultationRequests: [
    {
      id: 'consult-seed-1',
      petOwnerName: 'Daniel Kim',
      petName: 'Rocky (German Shepherd)',
      animalType: 'Dog',
      symptomDescription: 'Slight limping on right front paw after park run. No bleeding visible, but whimpers when touched.',
      preferredTime: 'Today Evening (6:00 PM)',
      phone: '+1 (555) 654-3210',
      createdAt: '2026-08-29T10:45:00Z',
      status: 'Assigned to Dr. Emily Watson'
    }
  ]
};

const NY_DUMMY_HELPER_IDS = new Set(['hlp-1', 'hlp-2', 'hlp-3', 'hlp-4', 'hlp-5']);
const NY_DUMMY_RESCUE_IDS = new Set(['res-101', 'res-102', 'res-103']);

function isLegacyNyDefaultCoords(lat, lng) {
  return Math.abs(Number(lat) - 40.758) < 0.02 && Math.abs(Number(lng) - (-73.9855)) < 0.02;
}

// Ensure data file exists and incorporates verified Indian helper & tracking structures
export function initDb() {
  if (!fs.existsSync(DATA_FILE)) {
    const adminPass = process.env.ADMIN_SEED_PASSWORD || 'Admin@PawsCare2026';
    const seed = {
      ...INITIAL_DATA,
      users: [
        {
          id: 'user-admin-seed',
          fullName: 'PawsCare Operations Admin',
          email: (process.env.ADMIN_EMAIL || 'admin@pawsrescue.org').toLowerCase(),
          password: bcrypt.hashSync(adminPass, 10),
          role: 'admin',
          isVerified: true,
          createdAt: new Date().toISOString()
        }
      ]
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(seed, null, 2), 'utf-8');
    console.log('Database initialized with verified Indian animal healthcare data.');
  } else {
    try {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const data = JSON.parse(raw);
      let updated = false;

      if (!data.adoptionApplications) {
        data.adoptionApplications = INITIAL_DATA.adoptionApplications;
        updated = true;
      }
      if (!data.consultationRequests) {
        data.consultationRequests = INITIAL_DATA.consultationRequests;
        updated = true;
      }
      if (!Array.isArray(data.rescueTracking)) {
        data.rescueTracking = [];
        updated = true;
      }

      // Remove Orphan Care guides and ensure all First Aid, Emergency & General Remedy guides are present
      const existingGuides = Array.isArray(data.petCareGuides) ? data.petCareGuides : [];
      const hasOrphanGuides = existingGuides.some(
        g => (g.category || '').toLowerCase() === 'orphan care' || g.id === 'guide-4'
      );
      const hasAllSeedGuides = INITIAL_DATA.petCareGuides.every(sg =>
        existingGuides.some(eg => eg.id === sg.id)
      );
      if (hasOrphanGuides || !hasAllSeedGuides) {
        const customNonOrphanGuides = existingGuides.filter(
          g =>
            (g.category || '').toLowerCase() !== 'orphan care' &&
            g.id !== 'guide-4' &&
            !INITIAL_DATA.petCareGuides.some(sg => sg.id === g.id)
        );
        data.petCareGuides = [...INITIAL_DATA.petCareGuides, ...customNonOrphanGuides];
        updated = true;
      }

      // Migrate out fictional New York helpers and ensure verified Indian helpers are present
      const existingHelpers = Array.isArray(data.helpers) ? data.helpers : [];
      const customNonNyHelpers = existingHelpers
        .filter(h => !NY_DUMMY_HELPER_IDS.has(h.id) && !isLegacyNyDefaultCoords(h.lat, h.lng))
        .filter(h => !SEEDED_INDIAN_HELPERS.some(s => s.id === h.id))
        .map(withGeoPoint);

      const hasAllSeeded = SEEDED_INDIAN_HELPERS.every(s => existingHelpers.some(h => h.id === s.id));
      const hasLegacyNyHelpers = existingHelpers.some(h => NY_DUMMY_HELPER_IDS.has(h.id) || isLegacyNyDefaultCoords(h.lat, h.lng));

      if (hasLegacyNyHelpers || !hasAllSeeded) {
        const preservedSeedEdits = existingHelpers.filter(h => SEEDED_INDIAN_HELPERS.some(s => s.id === h.id));
        const mergedSeed = SEEDED_INDIAN_HELPERS.map(seedHelper => {
          const existing = preservedSeedEdits.find(e => e.id === seedHelper.id);
          return existing ? withGeoPoint({ ...seedHelper, ...existing }) : seedHelper;
        });
        data.helpers = [...mergedSeed, ...customNonNyHelpers];
        data.hospitals = data.helpers.filter(h => (h.categories || []).includes('Hospital') || h.type === 'Hospital');
        updated = true;
      }

      if (!Array.isArray(data.hospitals)) {
        data.hospitals = (data.helpers || []).filter(h => (h.categories || []).includes('Hospital') || h.type === 'Hospital');
        updated = true;
      }

      // Remove fictional New York seed rescues (res-101..103) and clear invalid NY defaults from rescues
      const existingRescues = Array.isArray(data.rescues) ? data.rescues : [];
      const cleanedRescues = existingRescues
        .filter(r => !NY_DUMMY_RESCUE_IDS.has(r.id))
        .map(r => {
          if (isLegacyNyDefaultCoords(r.lat, r.lng)) {
            return {
              ...r,
              lat: null,
              lng: null,
              location: { type: 'Point', coordinates: [0, 0] },
              matchedRescuer: null
            };
          }
          return withGeoPoint(r);
        });

      if (cleanedRescues.length !== existingRescues.length || existingRescues.some(r => isLegacyNyDefaultCoords(r.lat, r.lng))) {
        data.rescues = cleanedRescues;
        updated = true;
      }

      // Ensure at least one admin user exists so admin helper management can be tested
      if (!Array.isArray(data.users)) data.users = [];
      const hasAdmin = data.users.some(u => u.role === 'admin');
      if (!hasAdmin) {
        const adminEmail = (process.env.ADMIN_EMAIL || 'admin@pawsrescue.org').toLowerCase();
        const existingAdminEmailUser = data.users.find(u => u.email?.toLowerCase() === adminEmail);
        if (existingAdminEmailUser) {
          existingAdminEmailUser.role = 'admin';
        } else {
          const adminPass = process.env.ADMIN_SEED_PASSWORD || 'Admin@PawsCare2026';
          data.users.push({
            id: 'user-admin-seed',
            fullName: 'PawsCare Operations Admin',
            email: adminEmail,
            password: bcrypt.hashSync(adminPass, 10),
            role: 'admin',
            isVerified: true,
            createdAt: new Date().toISOString()
          });
        }
        updated = true;
      }

      if (updated) {
        fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
      }
    } catch (err) {
      console.error('Error migrating DB:', err);
    }
  }
}

export function readDb() {
  try {
    initDb();
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Error reading DB:', err);
    return INITIAL_DATA;
  }
}

export function writeDb(data) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
    // Asynchronously synchronize changes to MongoDB
    syncDataToMongo(data).catch(() => {});
  } catch (err) {
    console.error('Error writing DB:', err);
  }
}
