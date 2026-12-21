// One-time game asset generation. This script is never imported by Vite.
// node scripts/generate-sfx.mjs --generate [cue] consumes ElevenLabs credits.
// Existing files are skipped. No automatic retries of billable requests.
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const surroundings = {
  shoreline: [12, 'Tranquil lakeshore, lapping water washing gently against smooth pebbles, intermittent little splashes and quiet breeze, soft close natural recording.'],
  rigging: [12, 'On deck of a wooden sailboat at sea, sail cloth billows softly, ropes strain and wooden timbers creak, waves gently slosh along the hull. Calm ocean wind, subtle, no birds.'],
  excavation: [10, 'Distant working mine entrance, muted uneven pickaxe strikes against rock, light falling gravel and a wooden ore cart rolling, underground echoes, quiet outdoor stereo field recording.'],
  sawmill: [10, 'Distant busy medieval sawmill in a forest, rhythmic hand saw rasp and soft hollow knocking as logs shift, wooden mill wheel slowly creaking. No motors.'],
  bazaar: [12, 'Lively open air medieval marketplace from across the lane, warm soft indistinct crowd babble, canvas awnings flutter, coins clink, occasional light cart rattle, no distinct foreground speaker.'],
};
const cues = {
  ...surroundings,
  dimension: [1.7, 'Magical gateway folding space, airy inward whoosh, a soft resonant crystalline chime dissolves into a reverse shimmering echo.'],
  gallop: [5.4, 'Seamless close-up field recording of ONE running horse galloping steadily on firm packed dirt. Fast rolling four-beat hoofbeat clusters with a brief airborne pause each stride. Weighty low thuds, distinct sharp hollow horseshoe clops, subtle saddle leather creaking. Constant speed and distance, dry realistic foley. No neighing or music.'],
  treasure: [1.35, 'Unlocking a heavy wooden treasure chest. A crisp brass latch snaps open, short creaking oak lid and a satisfying tumble of bright gold coins jingling to a stop. Intimate detailed cinematic foley.'],
  experience: [0.85, 'Small magical reward. A quick rising glissando of three delicate plucked glass harp notes in D major, tiny sparkling crystalline decay. Soft, warm, clean game interface sound.'],
  levelUp: [2.45, 'Hero level gained, majestic short medieval orchestral stinger in D major. Fast ascending harp flourish into a warm soaring French horn chord with a single deep timpani accent and a sparkling bell resolving softly. Bright, noble, celebratory, no vocals.'],
  shoot: [0.6, 'Crisp archery bowstring snap into a swift whistling arrow flyby, taut wood, clean close transient.'],
  hit: [0.5, 'Single heavy medieval armor impact. Deep solid thump with a bright short steel clank.'],
  swing: [0.5, 'Fast airy sword slash, sharp metallic swish cuts through air.'],
  rush: [0.5, 'Close dry foley of a thick wooden pole whipping through air once. Low airy whuff, no hit or metal.'],
  sweep: [0.5, 'A huge heavy blade sweeps past the microphone. Deep rushing air with a thin singing steel edge, no impact.'],
  snarl: [0.5, 'Wild wolf lunges with a single short snarling grunt, close breathy canine growl, no barking or howl.'],
  wingbeat: [0.5, 'Single powerful flap of a huge eagle wing. Detailed rush of stiff feathers, close dry foley.'],
  blade: [
    0.5,
    'One fast sword cut through taut leather, incisive ripping slice with a very short bright steel zing. Close dry foley.',
  ],
  bladeHeavy: [
    0.6,
    'One weighty greatsword chopping impact. Thick low cutting crunch and a brief shuddering blade resonance. No windup.',
  ],
  fork: [
    0.5,
    'Rustic iron garden fork strikes a burlap sack of straw once, dry punch with a brief metallic twang of several vibrating prongs.',
  ],
  lance: [
    0.6,
    'One massive jousting collision. Sudden deep hollow punch followed by the sharp splintering crack of a thick oak shaft.',
  ],
  staff: [
    0.5,
    'Single solid hardwood staff knock. Sharp dense wooden clack and short hollow low woody resonance. Close foley.',
  ],
  whip: [0.5, 'One very sharp leather whip crack, crisp dry snap with a thin trailing hiss, no windup, no echo.'],
  scythe: [0.6, 'One vicious long curved blade cut. Sharp ripping metallic scrape dropping in pitch, raspy steel tail.'],
  claw: [
    0.5,
    'One animal claw swipe across thick leather. A tight cluster of three simultaneous ripping scratch sounds. Dry and crisp.',
  ],
  bite: [
    0.5,
    'A large canine jaw snaps shut once, teeth clack with a short crunchy muffled crunch. No growling or barking.',
  ],
  slam: [0.6, 'A massive stone fist slams down once with a deep bassy earth thump and grinding rock fragments.'],
  hoof: [0.5, 'A heavy iron shod hoof strikes a thick timber once with a powerful low clop and a short gritty scrape.'],
  cloth: [
    0.5,
    'Close foley, boxing glove lands on a heavy canvas bag once. Tight padded low thup with a tiny cloth rustle.',
  ],
  hide: [0.5, 'One punch into thick stiff leather. A meaty smack with a short leathery creak, low midrange, dry close up.'],
  rock: [
    0.5,
    'One hard sharp granite impact, dry brittle stone crack with a few small stone chips scattering. Close foley.',
  ],
  plate: [
    0.6,
    'Single glancing strike against steel plate armor. Hard bright metal clang with brief chain mail chatter. No reverb.',
  ],
  flyby: [
    0.5,
    'A single arrow passing very fast close by the ear, short high feathered whistle with Doppler pitch drop. No impact.',
  ],
  arrowHit: [0.5, 'An arrow lands in a wooden shield with one satisfying splintery thunk and brief rattle.'],
  death: [0.8, 'Heavy armored knight falling on dirt, low thud with a short cascade of chainmail clattering.'],
  charge: [0.5, 'Magical power gathering in a palm. A soft reverse shimmer and rising airy harmonic rush.'],
  haven: [
    0.8,
    'Holy knight unleashes a sweeping crescent of golden energy. Big broad whoosh with bright singing metal trailing off.',
  ],
  inferno: [0.8, 'Demonic slashing sweep of infernal flame. Guttural bass rush with a tearing fire whoosh and embers.'],
  priest: [0.7, 'Sparkling holy pulse streaks past, ringing crystal chime with a clean airy tail.'],
  succubus: [0.7, 'Wicked purple spectral dart flying past. Thin sinister swirling hiss with a wavering dark glass tone.'],
  arrow: [
    0.7,
    'A brilliant arcane ice projectile zips by. Bright pitched swoosh with a trailing cascade of crystalline tinkles.',
  ],
  bolt: [1.2, 'Instant violent lightning crack, sharp electrical snapping branches, fast rolling bass thunder decay.'],
  fireball: [
    1.2,
    'Powerful fantasy fireball explosion. Instant deep fiery blast blooming into a crackling roar and scattering embers.',
  ],
  meteor: [0.8, 'Dark magic implosion. Deep turbulent vortex sucking the air inward, pitch dives rapidly to a sudden stop.'],
  boom: [0.8, 'One compact magical shockwave, punchy bass impact and brittle crystal shattering outward.'],
  haste: [0.8, 'Enchanted speed buff, a quick rising flutter of bright tuned wind chimes and rushing wind.'],
  slow: [0.9, 'Time slowing down, an aged clock tick dissolving into a stretched pitch diving metallic drone.'],
  bless: [1.1, 'Divine blessing, bright cathedral bell harmonics with radiant high shimmering overtones.'],
  stoneskin: [
    0.9,
    'Magical stone armor forms. A rapid flurry of grinding granite chunks snapping together with weighty clicks.',
  ],
  curse: [1.0, 'Dark curse cast. Eerie dissonant spectral breath swirling downward, low hollow ominous echo.'],
  heal: [0.9, 'Gentle healing magic. Sparkling water droplets and a soft ascending pair of glass harp tones.'],
  resurrect: [1.4, 'Radiant rebirth magic. Sudden rush of large feathered wings unfurling, ethereal rising harp chord.'],
  click: [0.5, 'One very short quiet polished wood and brass button click. Tactile, crisp, dry, minimal.'],
  step: [0.5, 'One isolated solid horse hoof clop on packed earth, leathery and earthy, dry close foley.'],
  sailing: [5.5, 'Seamless nautical travel loop from aboard a fast medieval sailing boat. Continuous foaming bow wave rushing and splashing past the wooden hull, gentle timber creaking and soft taut canvas sail flutters in the breeze. Close realistic water foley, no engines, birds or music.'],
  moor: [1.25, 'A little wooden sailing boat nudges a timber dock with a hollow soft knock, rope creak, then a short splash of water lapping against the hull. Natural close foley, no engines or music.'],
  pickup: [0.7, 'Several real gold coins clink rapidly into a leather pouch, bright satisfying metallic jingle.'],
  artifact: [1.65, 'A gentle enchanted relic discovery chime. Two soft ascending plucked harp notes with a delicate shimmering crystal overtone that rings out and fades. Warm, quietly joyful, intimate and clear. No percussion, whoosh, orchestra or voices.'],
  turn: [0.8, 'A new dawn signaled by two delicate resonant bronze handbell notes.'],
  build: [0.9, 'Two quick wooden mallet knocks, clink of construction tools and timber settling.'],
  win: [1.8, 'Short triumphant medieval French horn fanfare, rising three notes resolving in a bright brass chord.'],
  victoryBrass: [
    4.5,
    'A glorious triumphant victory fanfare played by a real symphonic brass section, majestic rising trumpet melody in a major key harmonized by French horns and soaring violins. Short short long, then a big sustained final chord fading with natural concert hall reverberation. Lush grand orchestral music sting, instrumental.',
  ],
  lose: [1.6, 'Short medieval defeat sting. Mournful descending low French horns ending with a soft drum thud.'],
};

const root = new URL('../public/sfx/', import.meta.url);
const selected = process.argv[3];
const destination = id => id === 'victoryBrass'
  ? new URL('samples/' + id + '.mp3', import.meta.url)
  : new URL(id + '.mp3', root);
const pending = Object.entries(cues).filter(
  ([id]) => (!selected || selected === id) && !existsSync(destination(id)),
);
console.log('Missing cues:', pending.length, 'seconds:', pending.reduce((s, [, [d]]) => s + d, 0).toFixed(1));
if (process.argv[2] !== '--generate' || !pending.length) process.exit(0);
const key = (process.env.ELEVENLABS_API_KEY ?? process.env.ElevenLabs_API_KEY)?.trim();
if (!key) throw Error('Set ELEVENLABS_API_KEY in the shell environment.');
for (const [id, [duration, description]] of pending) {
  const ambient = Object.hasOwn(surroundings,id);
  const res = await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128', {
    method: 'POST',
    redirect: 'error',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({
      text: description + (ambient ? ' Seamless natural environment loop. No music or intelligible words.'
        : ' Single isolated fantasy game sound effect. Immediate onset, no dialogue, no background ambience.'),
      duration_seconds: duration,
      ...(ambient || id === 'gallop' || id === 'sailing' ? { loop: true } : {}),
      prompt_influence: 0.45,
    }),
    signal: AbortSignal.timeout(75000),
  });
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))).detail;
    const status = detail?.status ?? detail?.[0]?.type;
    const code = typeof status === 'string' && /^[a-z_]{2,48}$/.test(status) ? status : 'request_failed';
    console.error(id, res.status, code);
    process.exit(1);
  }
  const audio = new Uint8Array(await res.arrayBuffer());
  if (!res.headers.get('content-type')?.startsWith('audio/') || audio.length < 1024)
    throw Error('Invalid audio response for ' + id);
  await mkdir(new URL('.', destination(id)), { recursive: true });
  await writeFile(destination(id), audio, { flag: 'wx' });
  console.log(id, audio.length, 'bytes', res.headers.get('character-cost') ?? '', 'credits reported');
}
