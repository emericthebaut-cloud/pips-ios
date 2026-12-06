const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

// Comprehensive FR/EN profanity, hate speech, slurs, explicit sexual terms, and spam/scam keywords.
// Matching uses word boundaries against normalized text to avoid false positives.
const BLOCKLIST: string[] = [
  // --- French profanity & insults ---
  "pute", "putain", "putes", "putains", "salope", "salopes", "salope",
  "connard", "connards", "conasse", "conasses", "connasse", "connasses",
  "encule", "enculer", "enculee", "encules", "enculer", "nique", "niquer",
  "nique ta mere", "ntm", "baise", "baiser", "baisent", "baisee",
  "merde", "merdes", "emmerde", "emmerder", "chiote", "chier",
  "mince", "con", "cons", "conne", "connes", "abruti", "abrutis",
  "debile", "debiles", "idiot", "idiots", "cretin", "cretins",
  "tarlouze", "tapette", "pd", "pds", "pedale", "pedales",
  "fiotte", "fiottes", "trou du cul", "trouducul",
  "bouffon", "bouffons", "cassecouille", "casse_couille",
  "emmerdeur", "emmerdeurs", "salaud", "salauds", "salopard", "salopards",

  // --- French hate speech & slurs ---
  "negre", "negres", "negresse", "negresses", "negr",
  "bougnoule", "bougnoules", "bicot", "bicots",
  "youpin", "youpins", "feuj", "feujes",
  "raton", "ratons", "arabe de merde",
  "finlandais", "finlandaise",
  "travailleur arabe",

  // --- French sexual / explicit ---
  "sucer", "suce", "suces", "pipe", "pipes", "geule",
  "sodomie", "sodomiser", "sodomisee",
  "partouze", "partouzes", "orgie", "orgies",
  "ejacul", "ejaculation", "ejacule",
  "vagin", "vagins", "vulve", "vulves",
  "phallus", "phallus",
  "foutre", "foutres",
  "chatte", "chattes", "minou", "minous",
  "bite", "bites", "queue", "bites",
  "nichon", "nichons", "nichel", "nichons",
  "branler", "branle", "branles", "branlette", "branlettes",
  "cunnilingus", "felation", "fellation", "felations",

  // --- English profanity & insults ---
  "fuck", "fucker", "fuckers", "fucking", "fucked", "fucks",
  "shit", "shitty", "shite", "shits",
  "bitch", "bitches", "bitching",
  "asshole", "assholes", "arsehole", "arseholes",
  "bastard", "bastards",
  "dick", "dicks", "dickhead", "dickheads",
  "piss", "pissed", "pissing",
  "crap", "crappy",
  "wanker", "wankers",
  "prick", "pricks",
  "twat", "twats",
  "slut", "sluts", "slutty",
  "whore", "whores",
  "cunt", "cunts",
  "bollocks", "bullshit",
  "motherfucker", "motherfucking",

  // --- English hate speech & slurs ---
  "nigger", "niggers", "nigga", "niggas", "niggr",
  "faggot", "faggots", "fag", "fags",
  "retard", "retards", "retarded",
  "spic", "spics",
  "kike", "kikes",
  "chink", "chinks",
  "wetback", "wetbacks",
  "tranny", "trannies",
  "shemale", "shemales",
  "gook", "gooks",

  // --- English sexual / explicit ---
  "cock", "cocks", "cocksucker", "cocksuckers",
  "pussy", "pussies",
  "boobs", "boob", "tits", "tit",
  "porn", "porno", "pornography",
  "handjob", "handjobs", "blowjob", "blowjobs",
  "rimjob", "rimjobs",
  "dildo", "dildos",
  "masturbat", "masturbation",
  "orgasm", "orgasms",
  "cum", "cumming",
  "anal", "creampie", "creampies",
  "gangbang", "gangbangs",
  "threesome", "threesomes",

  // --- Spam / scam keywords (both languages) ---
  "click here to win",
  "free money",
  "argent gratuit",
  "argent facile",
  "gagne de l'argent",
  "gagner de l'argent",
  "travail a domicile",
  "travail chez soi",
  "crypto giveaway",
  "bitcoin giveaway",
  "send me your nudes",
  "envoie tes nudes",
  "envoie ta photo",
  "buy followers",
  "acheter des abonnes",
  "dm me for promo",
  "promo gratis",
  "cliquez ici pour gagner",
  "remunere",
  "remuneration",
  "pyramid scheme",
  "scheme pyramide",
];

// Leet-speak and special character substitutions to normalize bypass attempts
const LEET_MAP: Record<string, string> = {
  "@": "a",
  "4": "a",
  "8": "b",
  "(": "c",
  "3": "e",
  "6": "g",
  "9": "g",
  "1": "i",
  "!": "i",
  "0": "o",
  "5": "s",
  "$": "s",
  "7": "t",
  "+": "t",
  "2": "z",
};

function normalizeText(text: string): string {
  // 1. Lowercase
  let result = text.toLowerCase();

  // 2. Remove accents/diacritics
  result = result.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  // 3. Apply leet-speak substitutions (only for single chars that map to letters)
  result = result.replace(/[a-z0-9@!$()+]/g, (char) => LEET_MAP[char] ?? char);

  // 4. Replace any remaining non-alphanumeric (except spaces and apostrophes) with spaces
  result = result.replace(/[^a-z\s']/g, " ");

  // 5. Collapse multiple spaces
  result = result.replace(/\s+/g, " ").trim();

  return result;
}

function checkProfanity(text: string): boolean {
  const normalized = normalizeText(text);

  for (const word of BLOCKLIST) {
    const normalizedWord = normalizeText(word);
    if (!normalizedWord) continue;

    // Use word boundary matching. For phrases (multi-word), match as substring
    // with word boundaries on both ends.
    const escaped = normalizedWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`(^|\\s)${escaped}($|\\s)`, "i");

    if (pattern.test(normalized)) {
      return true;
    }
  }

  return false;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const { text } = await req.json();

    if (typeof text !== "string") {
      return new Response(
        JSON.stringify({ approved: false, reason: "No text provided" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (text.trim().length === 0) {
      return new Response(
        JSON.stringify({ approved: true }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (checkProfanity(text)) {
      return new Response(
        JSON.stringify({ approved: false, reason: "Text contains inappropriate language" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ approved: true }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});

