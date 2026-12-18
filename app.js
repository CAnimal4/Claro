/*
  ============================================================
  Vocab complexity-weighted scheduling (REQUIRED SPEC)
  ============================================================
  For each vocab entry compute a complexity score S:

    S = L_sp + L_en + (W_multi * num_words_sp) + (W_accent * has_accent) + (W_len_threshold * long_word_bonus)

  Where:
    - L_sp = length (characters) of Spanish text
    - L_en = length (characters) of English text
    - num_words_sp = number of words in Spanish
    - has_accent = 1 if Spanish contains any diacritic (á,é,í,ó,ú,ñ,ü), else 0
    - long_word_bonus = 1 if L_sp >= 8 else 0

  Weights:
    - W_multi = 4
    - W_accent = 5
    - W_len_threshold = 3

  Normalize S across the vocab pool to [0,1]:
    normS = (S - S_min) / (S_max - S_min)

  Selection:
    - default: weighted random sampling using normS (higher = more frequent)
    - small jitter + recency penalty are applied to avoid repeating the top items too often
*/

/*
  ============================================================
  Storage wrapper notes
  ============================================================
  - Primary persistence key:
      spanish_app_v2_state
  - Legacy fallback key:
      spanishPracticeApp_v1
  - getState() performs versioning + defensive schema validation/migration.
  - saveState() writes the entire state in one JSON blob with memory fallback.
*/

(() => {
window.LearningAppShared?.registerUpdate({id:'claro-2-release-2026-12',app:'claro',action:'claro-2-release',title:'Claro 2.0 is here',copy:'Choose your class, study with flexible activities, customize your space, and follow new module requests from the improved Claro dashboard.',createdAt:Date.parse('2026-12-02T00:00:00Z')});
window.LearningAppShared?.registerUpdate({id:'claro-test2-review-2026-09',app:'claro',classId:'spanish2',title:'New: Test 2 Review',copy:'A new study set for past tense forms, time words, irregular verbs, and Rogelio scenes.',tourSteps:[{title:'Find Test 2 Review',copy:'Open Spanish 2 Honors Modules and choose Test 2 Review.',target:'test2'},{title:'Choose a focused set',copy:'Practice regular preterite and imperfect forms, irregular preterites, and past-time vocabulary.',target:'modules'},{title:'Reason through each scene',copy:'Work through two or three Rogelio boxes at a time and use the explanation to compare the choices.',target:'practice'}]});
  window.LearningAppShared?.registerUpdate({id:'claro-guadalupe-test3-2026-10',app:'claro',classId:'spanish2',title:'New: Guadalupe & Test 3 Practice',copy:'Study the Guadalupe cuento, its vocabulary, and irregular preterite verbs.',tourSteps:[{title:'Choose a Guadalupe module',copy:'Open Spanish 2 Honors Modules for vocabulary, easier or harder story questions, or Test 3 Review.',target:'modules'},{title:'Practice the story',copy:'Answer Spanish multiple-choice questions about Juan Diego and the Virgen de Guadalupe.',target:'practice'},{title:'Review Test 3 topics',copy:'Mix story comprehension, vocabulary, Group 1 and Group 2 preterite forms, and tense meanings.',target:'practice'}]});
window.LearningAppShared?.registerUpdate({id:'claro-test4-review-groups-2026-10',app:'claro',classId:'spanish2',title:'Updated: Test 4 Review',copy:'Focused practice with Group 1 and Group 2 irregular verbs, conjugations, and meaning changes.',tourSteps:[{title:'Open Test 4 Review',copy:'Find it in Spanish 2 Honors Modules.',target:'modules'},{title:'Choose a mode',copy:'Easy uses multiple choice; Hard uses typing.',target:'practice'},{title:'Practice the two verb groups',copy:'Conjugate the irregular verbs, use them in context, and compare their meanings.',target:'practice'}]});
  'use strict';

  const STORAGE_KEY = 'spanish_app_v2_state';
  const LEGACY_STORAGE_KEY = 'spanishPracticeApp_v1';
  const PROFILE_COOKIE_KEY = 'claro_profile_id';
  const APP_VERSION = 2;
  const ANALYTICS_VERSION = 2;
  const APP_ID = 'claro';
  // Paste the public Tally form URLs here after creating the two forms.
  // Example: https://tally.so/r/xxxxxx
  const TALLY_FEEDBACK_URL = 'https://tally.so/r/68grLO';

  function openTallyForm(baseUrl, fields) {
    const url = new URL(baseUrl);
    Object.entries(fields).forEach(([key, value]) => {
      if (value != null && String(value)) url.searchParams.set(key, String(value));
    });
    window.open(url.toString(), '_blank', 'noopener,noreferrer');
  }

  function tallyReturnUrl(notice) {
    const url = new URL(window.location.href);
    url.searchParams.set('atlas_notice', notice);
    return url.toString();
  }


  function showTallyReturnNotice(message) {
    document.getElementById('tallyReturnNotice')?.remove();
    const notice = document.createElement('div');
    notice.id = 'tallyReturnNotice';
    notice.className = 'tally-return-notice';
    notice.setAttribute('role', 'status');
    notice.innerHTML = `<strong>${message}</strong><button type="button" aria-label="Dismiss confirmation">×</button>`;
    document.body.appendChild(notice);
    notice.querySelector('button').addEventListener('click', () => notice.remove());
  }

  function tallyFeedbackType(value) {
    return ({ bug: 'Report Bug', feature_request: 'Feature Request', module_request: 'Module Request' })[value] || 'Feature Request';
  }

  window.APP_DEBUG = false;

  const MODULES = [
    { key: 'numbers',   name: 'Numbers' },
    { key: 'commands',  name: 'Command tone' },
    { key: 'vocab',     name: 'Honors Vocab' },
    { key: 'mayo_madness_1', name: 'Mayo Madness Level 1 Vocab' },
    { key: 'mayo_madness_2', name: 'Mayo Madness Level 2 Vocab' },
    { key: 'rapid_translations_2', name: 'Mayo Madness Level 2 Rapid Fire Translations' },
    { key: 'rapid_regular_verbs', name: 'Mayo Madness Level 2 Rapid Fire Regular Verb Conjugations' },
    { key: 'rapid_irregular_verbs', name: 'Mayo Madness Level 2 Rapid Fire Irregular Verb Conjugations' },
    { key: 'mayo_madness_3_rapid_translations', name: 'Mayo Madness Level 3: Rapid Fire Translations' },
    { key: 'reflexive', name: 'Reflexive verbs' },
    { key: 'tenses',    name: 'Tenses' },
    { key: 'days',      name: 'Days' },
    { key: 'months',    name: 'Months' },
    { key: 'seasons',   name: 'Seasons' },
    { key: 'time',      name: 'Time' },
    { key: 'colors',    name: 'Colors' },
    { key: 'prices',    name: 'Prices' },
    { key: 'weather',   name: 'Weather' },
    { key: 'clothing',  name: 'Clothing' },
    { key: 'foods',     name: 'Foods' },
    { key: 'present_progressive', name: 'Present Progressive' },
    { key: 'ser_estar', name: 'Ser / Estar' },
    { key: 'gustar',    name: 'Gustar' },
    { key: 'dates',     name: 'Dates' },
    { key: 'final_sol_vocab', name: 'Final · El Sol y la Luna', level: 2, category: 'Spanish 2 Honors' },
    { key: 'test_for_review', name: 'Test 4 Review', description: 'Group 1 and Group 2 irregular verbs: conjugations, usage, and meaning changes.', level: 2, category: 'Spanish 2 Honors' },
    { key: 'summer_time_words', name: 'Past-tense time words', level: 2, category: 'Summer Prep' },
    { key: 'summer_preterite', name: 'Preterite forms', level: 2, category: 'Summer Prep' },
    { key: 'summer_imperfect', name: 'Imperfect forms', level: 2, category: 'Summer Prep' },
    { key: 'summer_irregular_preterite', name: 'Irregular preterite', level: 2, category: 'Summer Prep' },
    { key: 'summer_irregular_imperfect', name: 'Irregular imperfect', level: 2, category: 'Summer Prep' },
    { key: 'summer_tense_choice', name: 'Preterite or imperfect?', level: 2, category: 'Summer Prep' },
    { key: 'summer_translations', name: 'Summer translation challenge', level: 2, category: 'Summer Prep' },
    { key: 'test3_review', name: 'Test 3 Review', description: 'Cuento de Guadalupe, vocabulario y pretérito irregular.', level: 2, category: 'Spanish 2 Honors' },
    { key: 'irregular_preterite_group2', name: 'Irregular Preterite · Group 2', description: 'Tener, estar, dar, ver, poner y querer en el pretérito.', level: 2, category: 'Spanish 2 Honors' },
    { key: 'guadalupe_story_hard', name: 'Guadalupe Story · Difícil', description: 'Comprensión lectora: inferencias y detalles del cuento.', level: 2, category: 'Spanish 2 Honors' },
    { key: 'guadalupe_story_easy', name: 'Guadalupe Story · Fácil', description: 'Comprensión lectora: preguntas directas sobre el cuento.', level: 2, category: 'Spanish 2 Honors' },
    { key: 'guadalupe_vocab', name: 'Guadalupe Vocab', description: 'Vocabulary and meaning distinctions from the Guadalupe story.', level: 2, category: 'Spanish 2 Honors' },
    { key: 'el_sol_y_la_luna_quiz', name: 'Practice for El Sol y La Luna Quiz', description: 'Story comprehension and vocabulary practice from the Aztec creation legend.', level: 2, category: 'Spanish 2 Honors' },
    { key: 'test2_review', name: 'Test 2 Review', description: 'Regular past-tense forms, key irregular preterites, and Rogelio scene practice.', level: 2, category: 'Spanish 2 Honors' },
    { key: 'honors_test1_review', name: 'Test 1 Review', description: 'Preterite, imperfect, past-tense vocabulary, tense choice, and verb translation.', level: 2, category: 'Spanish 2 Honors' },
    { key: 'honors_ordinal_numbers', name: 'Ordinal Numbers', description: 'First, second, third, and beyond — ordinal numbers, gender agreement, and real sentence practice.', level: 2, category: 'Spanish 2 Honors' }
  ];

  for (const [key, name] of Object.entries({final_time:'Final · Time expressions',final_reflexive:'Final · Reflexive vocabulary',final_words:'Final · Question words and connectors',final_guadalupe:'Final · Guadalupe vocabulary',final_irregular:'Final · Irregular preterite',final_meanings:'Final · Past-tense meanings in context',final_meaning_words:'Final · Special past-tense meanings',final_special_verbs:'Final · Vestirse and dormirse'})) MODULES.push({key,name,level:2,category:'Spanish 2 Honors'});

  for (const [key,name] of Object.entries({"final_reflexive_context": "Final · Reflexive use and pronouns", "final_activities": "Final · Activities and tenses", "final_pictures": "Final · Picture practice", "final_grammar": "Final · Optional grammar application", "final_mixed": "Final · Mixed review"})) MODULES.push({key,name,level:2,category:"Spanish 2 Honors"});

  function syncFinalMaster(app) {
    const master=document.getElementById('toggle_final_master');
    if(master) master.checked=MODULES.some(module=>module.key.startsWith('final_') && app.state.settings.modulesEnabled[module.key]);
  }

  // A shared module URL is an explicit selection snapshot; ordinary visits
  // continue to use the learner's saved settings.
  function installModuleSharing(app) {
    const settings = document.getElementById('settingsOverlay');
    if (!settings || settings.querySelector('#shareModulesBtn')) return;
    const bar = document.createElement('div');
    bar.className = 'module-share-tools';
    bar.innerHTML = '<button type="button" class="btn small" id="shareModulesBtn">🔗 Share selected modules</button><span class="module-share-status" id="moduleShareStatus" role="status" aria-live="polite"></span>';
    const anchor = settings.querySelector('.settings-quick-toggle') || settings.querySelector('#moduleSettingsSection');
    anchor?.after(bar);
    const keys = new Set(MODULES.map((m) => m.key));
    const currentLevelModules = () => MODULES.filter((module) => app.currentLevel === 'spanish2' ? module.level === 2 : module.level !== 2);
    const applyUrl = () => {
      const params = new URLSearchParams(location.search);
      const encoded = params.get('modules');
      if (encoded === null) return;
      const chosen = new Set(encoded.split(',').filter((key) => keys.has(key)));
      for (const module of MODULES) app.state.settings.modulesEnabled[module.key] = chosen.has(module.key);
      if (!chosen.size && MODULES.length) app.state.settings.modulesEnabled[MODULES[0].key] = true;
      app.saveSoon(); app.refreshSettingsUI();
    };
    applyUrl();
    document.getElementById('shareModulesBtn').addEventListener('click', async () => {
      const selected = currentLevelModules().filter((m) => app.state.settings.modulesEnabled[m.key]).map((m) => m.key);
      const params = new URLSearchParams(location.search); params.set('class', app.currentLevel); params.set('modules', selected.join(','));
      const url = `${location.origin}${location.pathname}?${params.toString()}${location.hash}`;
      history.replaceState(null, '', url);
      try { await navigator.clipboard.writeText(url); document.getElementById('moduleShareStatus').textContent = 'Link copied. Selected modules update the URL.'; }
      catch (_) { window.prompt('Copy this module link:', url); }
    });
    settings.addEventListener('change', (event) => {
      if (event.target.matches('input[type="checkbox"]')) {
        const params = new URLSearchParams(location.search); params.delete('modules');
        const query = params.toString(); history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);
      }
    });
  }

  const MAYO_MADNESS_KEY = 'mayo_madness';
  const MAYO_MADNESS_SUBMODULE_KEYS = [
    'mayo_madness_1',
    'mayo_madness_2',
    'rapid_translations_2',
    'rapid_regular_verbs',
    'rapid_irregular_verbs',
    'mayo_madness_3_rapid_translations'
  ];

  function isMayoMadnessKey(key) {
    return MAYO_MADNESS_SUBMODULE_KEYS.includes(key);
  }

  const PERSONS = [
    { code: '1s', label: 'yo', display: 'yo (I)' },
    { code: '2s', label: 'tú', display: 'tú (you)' },
    { code: '3s', label: 'él/ella/usted', display: 'él/ella/usted (he/she/you formal)' },
    { code: '1p', label: 'nosotros', display: 'nosotros/nosotras (we)' },
    { code: '3p', label: 'ellos/ellas/ustedes', display: 'ellos/ellas/ustedes (they/you all)' }
  ];

  const HONORS_PERSONS = [
    { code: '1s', label: 'yo', display: 'yo (I)' },
    { code: '2s', label: 'tú', display: 'tú (you)' },
    { code: '3s', label: 'él/ella/usted', display: 'él/ella/usted (he/she/you formal)' },
    { code: '1p', label: 'nosotros', display: 'nosotros/nosotras (we)' },
    { code: '2p', label: 'vosotros', display: 'vosotros/vosotras (you all)' },
    { code: '3p', label: 'ellos/ellas/ustedes', display: 'ellos/ellas/ustedes (they/you all)' }
  ];

  // Normalized lists for tolerant matching.
  const LEADING_ARTICLES = ['el','la','los','las','un','una','unos','unas'];
  const LEADING_SUBJECTS = ['yo','tu','el','ella','usted','nosotros','nosotras','ellos','ellas','ustedes'];

  // "Pure numbers" filter lists (used ONLY to exclude *pure number* vocab cards; phrases that contain numbers are kept).
  const EN_NUMERIC = new Set([
    'one','two','three','four','five','six','seven','eight','nine','ten',
    'eleven','twelve','thirteen','fourteen','fifteen',
    'twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety',
    'hundred','thousand',
    // hyphenated cases are tokenized into parts (one-hundred → one + hundred)
    'twenty','one','thirty','one','forty','one'
  ]);
  const ES_NUMERIC = new Set([
    'uno','dos','tres','cuatro','cinco','seis','siete','ocho','nueve','diez',
    'once','doce','trece','catorce','quince',
    'veinte','veintiuno','treinta','cuarenta','cincuenta','sesenta','setenta','ochenta','noventa',
    'cien','ciento',
    'doscientos','trescientos','cuatrocientos','quinientos','seiscientos','setecientos','ochocientos','novecientos',
    'mil'
  ]);

  // --------------------------------------------
  // Quizlet vocab source (user-provided block)
  // --------------------------------------------
  // Replace this string to update vocab. Format: Spanish line, then English line, blank line between entries.
  // Pure-number cards are filtered out automatically.
  const QUIZLET_VOCAB_BLOCK = `
La Pared
The Wall


La Bandera
The Flag


El Piso
The Floor


El Suelo
The Ground/Floor


La Puerta
The Door


La Ventana
The Window


El Lápiz
The Pencil


La Pluma
The Pen


El Bolígrafo
The Pen


El Escritorio
The Desk


La Mesa
The Table


El Pupitre
The Desk


Las Manos
Hands


Los Ojos
Eyes


La Nariz
Nose


La Boca
Mouth


Las Orejas
Ears


El Hombro
Shoulder


El Estomágo
Stomach


Las Rodillas
Knees


Las Piernas
Legs


Los Dedos
Fingers


La Cara
Face


Hace Frío
It's Cold


Hace Calor
It's hot


El Tiempo
The Weather


Hace Sol
It's Sunny


¿Qué tiempo hace hoy?
How is the weather today


Hace Buen Tiempo
The Weather's Nice


Hace Mal Tiempo
The Weather's Bad


Hace Fresco
It's Cool Out


Está Nublado
It's Cloudy


Es la una
It's one o'clock


Media
half/thirty


Cuarto
fifteen/quarter


Mediodía
Noon


Medianoche
Midnight


Son las cinco
It's five o'clock


La Mochila
Backpack


El Cuaderno
Notebook


La Regla
Ruler


El Reloj
Clock


Las Tijeras
Scissors


El Borrador
Eraser


La Silla
Chair


El Maestro
Teacher


La Maestra
Female teacher


La Secundaria
High-school


La Preparatoria
High-school


La Escuela
School


El Colegio
School


La Biblioteca
Library


La Oficina
Office


El Baño
Bathroom


La Clase
Class


La Luz
Light


El Hermano
Brother


La Hermana
Sister


El Padre
Father


La Madre
Mother


El Abuelo
Grandpa


La Abuela
Grandma


El Primo
Cousin


La Prima
Female Cousin


Joven
Young


Viejo/a
Old


Mayor
Older


Menor
Younger


El Tío
Uncle


La Tía
Aunt


El Sobrino
Nephew


La Sobrina
Niece


La Casa
House


La Calle
Street


El Vecino
Neighbor


El Carro
Car


El Coche
Car


El Chico
Boy


La Chica
Girl


El Niño
Young boy


La Niña
Young girl


El Muchacho
Boy


La Muchacha
Girl


La Ciudad
City


El Pueblo
Town


El Otoño
Fall


La Primavera
Spring


El Verano
Summer


El Invierno
Winter


El Mes
Month


El Día
Day


La Semana
Week


La Hora
Hour


La Fecha
Date


Enero
January


El Lunes
Monday


El Mártes
Tuesday


El Miércoles
Wednesday


El Jueves
Thursday


El Viernes
Friday


El Sábado
Saturday


El Domingo
Sunday


El Fin de Semana
Weekend


Ser
To Be


Yo Soy
I am


Tú Eres
You are


él/Ella/Usted es
He/she/it is


Ellos/Ellas/Ustedes Son
They/you guys are


Nosotros/Nosotras Somos
We are


Estar
To be


Yo Estoy
I am


Tú Estás
You are


él/ella/usted está
He/she/it is


Ellos/Ellas/Ustedes Están
They/you guys are


Nosotros/Nosotros Estamos
We are


Ir
To go


Yo Fui
I went


Tú Fuiste
You went


él/Ella/Usted Fue
He/she/it went


Ellos/Ellas/Ustedes Fueron
They/you guys went


Nosotros/Nosotras Fuimos
We went


Hacer
To do/make


Yo Hice
I did


Tú Hiciste
You did


él/Ella/Usted Hizo
He/she/it did


Ellos/Ellas/Ustedes Hicieron
They/you guys did


Nosotros/Nosotras Hicimos
We did


Yo
I


Tú
You


él
He


Ella
She


Usted
You (formal)


Nosotros
We


Nosotras
We (feminine)


Ellos
They


Ellas
They (Feminine)


Ustedes
You guys/girls


El Infinitivo
Present tense, infinitive


El Preterito
Past tense, preterite


El Imperfecto
Imperfect, past tense


Veinte
Twenty


Veintiuno
Twenty-one


Treinta
Thirty


Cuarenta
Forty


Cincuenta
Fifty


Sesenta
Sixty


Setenta
Seventy


Ochenta
Eighty


Noventa
Ninety


Cien
One-hundred


Ciento uno
One hundred and one


Doscientos
200


Trescientos
300


Cuatrocientos
400


Quinientos
500


Seiscientos
600


Setecientos
700


Ochocientos
800


Novecientos
900


Mil
1000


Rojo/a
Red


Amarillo/a
Yellow


Blanco/a
White


Azul
Blue


Negro/a
Black


Verde
Green


Anaranjado/a
Orange


Púrpura
Purple


Morado/a
Purple


Rosado/a
Pink


Gris
Grey


Café
Brown


Castaño
Brown (hair, eyes)


Rubio/a
Blond


Pelirrojo/a
Red hair


Moreno/a
Dark hair/skin


El libro
Book


El Novio
Boyfriend


La novia
Girlfriend


Esposo
Husband


Esposa
Wife


Ganar
To win/earn


El Pie
Foot


El Caballo
Horse


La Vaca
Cow


Encantar
To love (like the verb gustar)


Gustar
To like


La Prueba
Quiz


Pues
Well..


Hasta Luego
Until later


La palabra
Word


El Camarero
Waiter


El Hijo
Son


La hija
Daughter


Comenzar
To start/begin


Vender
To sell


Llegar
To arrive


Poner
To put/place


Poder
Can/be able to


Salir
To leave/go out


Llevar
To take, carry, bring, wear


Hacer
to do, to make


Hice
I did/made


Hiciste
you did/made


Hizo
he/she did/made


Hicimos
we did/made


Hicieron
they did/made


Saber
to know (facts)


Supe
I knew/found out


Supiste
you knew (found out)


Supo
he/she knew


Supieron
they knew/found out


Supimos
we knew/found out


Poder
to be able, can


Pude
I could/ was able to


Pudiste
you could/were able to


Pudo
he/she could/was able to


Pudieron
they could/was able to


pudimos
we could/were able to


Ir
to go


Voy
I go/am going


Vas
you go/you are going


Va
he/she goes/is going


Van
They go/are going


Vamos
We go/are going


la primavera
spring


el verano
summer


el otoño
fall, autumn


el invierno
winter


enero
January


alto/a
tall


bajo/a
short (height)


present progressive: estar + ando (ar)
estoy hablando


present progressive: estar + iendo (er/ir)
estoy comiendo


amable
kind


antipatico/simpatico
mean/nice
`;

  // --------------------------------------------
  // Numbers module (original behavior preserved)
  // --------------------------------------------
  function clampNumberBound(value, fallback = 1) {
    const n = parseInt(value, 10);
    return Number.isFinite(n) ? Math.max(1, Math.min(1000, n)) : fallback;
  }

  function clampNumberMax(value) {
    return clampNumberBound(value, 1000);
  }

  function normalizeNumberRange(minValue, maxValue) {
    const min = clampNumberBound(minValue, 1);
    const max = clampNumberBound(maxValue, 1000);
    return min <= max ? { min, max } : { min: max, max: min };
  }

  function rand(min = 1, max = 1000) {
    const range = normalizeNumberRange(min, max);
    return Math.floor(Math.random() * (range.max - range.min + 1)) + range.min;
  }

  // Arrays from the original numbers app:
  const upto29 = [
    "", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve",
    "diez", "once", "doce", "trece", "catorce", "quince",
    "dieciséis", "diecisiete", "dieciocho", "diecinueve",
    "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco",
    "veintiséis", "veintisiete", "veintiocho", "veintinueve"
  ];

  const tens = {
    30: "treinta",
    40: "cuarenta",
    50: "cincuenta",
    60: "sesenta",
    70: "setenta",
    80: "ochenta",
    90: "noventa"
  };

  const hundreds = {
    100: "cien",
    200: "doscientos",
    300: "trescientos",
    400: "cuatrocientos",
    500: "quinientos",
    600: "seiscientos",
    700: "setecientos",
    800: "ochocientos",
    900: "novecientos"
  };

  function numberToSpanish(n) {
    if (n === 1000) return "mil";
    if (n <= 29) return upto29[n];
    if (n < 100) {
      const t = Math.floor(n / 10) * 10;
      const r = n % 10;
      return r === 0 ? tens[t] : tens[t] + " y " + upto29[r];
    }
    if (n < 200) {
      if (n === 100) return "cien";
      return "ciento " + numberToSpanish(n - 100);
    }
    const h = Math.floor(n / 100) * 100;
    const r = n % 100;
    return r === 0 ? hundreds[h] : hundreds[h] + " " + numberToSpanish(r);
  }

  // Generate a "similar" number (original behavior) to practice tough ranges.
  function generateSimilar(n, min = 1, max = 1000) {
    const range = normalizeNumberRange(min, max);
    const clampToRange = (candidate) => Math.max(range.min, Math.min(range.max, candidate));
    if (n >= range.max) return range.max;
    if (n <= 29) {
      const offset = Math.floor(Math.random() * 5) - 2;
      const similar = n + offset;
      return clampToRange(similar);
    }
    if (n < 100) {
      const t = Math.floor(n / 10) * 10;
      const r = n % 10;
      const newR = Math.max(0, Math.min(9, r + (Math.floor(Math.random() * 5) - 2)));
      const candidate = t + newR;
      return clampToRange(candidate < 30 ? 30 : candidate);
    }
    if (n < 1000) {
      const h = Math.floor(n / 100) * 100;
      let r = n % 100;
      r += Math.floor(Math.random() * 21) - 10;
      r = Math.max(0, Math.min(99, r));
      let candidate = h + r;
      if (candidate === 0) candidate = 100;
      return clampToRange(candidate);
    }
    return rand(range.min, range.max);
  }

  // --------------------------------------------
  // New module pools + helpers
  // --------------------------------------------
  const DAYS_POOL = [
    { id: 'days-lunes', sp: 'el lunes', en: 'Monday' },
    { id: 'days-martes', sp: 'el martes', en: 'Tuesday' },
    { id: 'days-miercoles', sp: 'el miércoles', en: 'Wednesday' },
    { id: 'days-jueves', sp: 'el jueves', en: 'Thursday' },
    { id: 'days-viernes', sp: 'el viernes', en: 'Friday' },
    { id: 'days-sabado', sp: 'el sábado', en: 'Saturday' },
    { id: 'days-domingo', sp: 'el domingo', en: 'Sunday' }
  ];

  const MONTHS_POOL = [
    { id: 'months-enero', sp: 'enero', en: 'January' },
    { id: 'months-febrero', sp: 'febrero', en: 'February' },
    { id: 'months-marzo', sp: 'marzo', en: 'March' },
    { id: 'months-abril', sp: 'abril', en: 'April' },
    { id: 'months-mayo', sp: 'mayo', en: 'May' },
    { id: 'months-junio', sp: 'junio', en: 'June' },
    { id: 'months-julio', sp: 'julio', en: 'July' },
    { id: 'months-agosto', sp: 'agosto', en: 'August' },
    { id: 'months-septiembre', sp: 'septiembre', en: 'September' },
    { id: 'months-octubre', sp: 'octubre', en: 'October' },
    { id: 'months-noviembre', sp: 'noviembre', en: 'November' },
    { id: 'months-diciembre', sp: 'diciembre', en: 'December' }
  ];

  const SEASONS_POOL = [
    { id: 'seasons-primavera', sp: 'la primavera', en: 'spring' },
    { id: 'seasons-verano', sp: 'el verano', en: 'summer' },
    { id: 'seasons-otono', sp: 'el otoño', en: 'fall' },
    { id: 'seasons-invierno', sp: 'el invierno', en: 'winter' }
  ];

  const COLORS_POOL = [
    { id: 'colors-rojo', sp: 'rojo', en: 'red' },
    { id: 'colors-azul', sp: 'azul', en: 'blue' },
    { id: 'colors-verde', sp: 'verde', en: 'green' },
    { id: 'colors-amarillo', sp: 'amarillo', en: 'yellow' },
    { id: 'colors-negro', sp: 'negro', en: 'black' },
    { id: 'colors-blanco', sp: 'blanco', en: 'white' },
    { id: 'colors-gris', sp: 'gris', en: 'gray' },
    { id: 'colors-morado', sp: 'morado', en: 'purple', acceptable: ['morado', 'violeta'] },
    { id: 'colors-rosado', sp: 'rosado', en: 'pink', acceptable: ['rosado', 'rosa'] },
    { id: 'colors-anaranjado', sp: 'anaranjado', en: 'orange', acceptable: ['anaranjado', 'naranja'] },
    { id: 'colors-cafe', sp: 'café', en: 'brown', acceptable: ['café', 'marrón'] },
    { id: 'colors-plateado', sp: 'plateado', en: 'silver' },
    { id: 'colors-dorado', sp: 'dorado', en: 'gold' },
    { id: 'colors-beige', sp: 'beige', en: 'beige' },
    { id: 'colors-turquesa', sp: 'turquesa', en: 'turquoise' },
    { id: 'colors-violeta', sp: 'violeta', en: 'violet' }
  ];

  const MAYO_MADNESS_LEVEL_1_POOL = [
    { id: 'mayo1-lapiz', sp: 'el lápiz', en: 'the pencil' },
    { id: 'mayo1-silla', sp: 'la silla', en: 'the chair' },
    { id: 'mayo1-escritorio', sp: 'el escritorio', en: 'the desk', acceptable: ['el escritorio', 'el pupitre'] },
    { id: 'mayo1-suelo', sp: 'el suelo / el piso', en: 'the floor', acceptable: ['el suelo', 'el piso'] },
    { id: 'mayo1-reloj', sp: 'el reloj', en: 'the clock' },
    { id: 'mayo1-cuaderno', sp: 'el cuaderno', en: 'the notebook' },
    { id: 'mayo1-papel', sp: 'el papel', en: 'the paper' },
    { id: 'mayo1-mochila', sp: 'la mochila', en: 'the backpack' },
    { id: 'mayo1-maestro', sp: 'el maestro / la maestra', en: 'the teacher', acceptable: ['el maestro', 'la maestra'] }
  ];

  const MAYO_MADNESS_LEVEL_2_POOL = [
    { id: 'mayo2-libro', sp: 'el libro', en: 'book' },
    { id: 'mayo2-puerta', sp: 'la puerta', en: 'door' },
    { id: 'mayo2-ventana', sp: 'la ventana', en: 'window' },
    { id: 'mayo2-computadora', sp: 'la computadora / el ordenador', en: 'computer', acceptable: ['la computadora', 'el ordenador'] },
    { id: 'mayo2-bandera', sp: 'la bandera', en: 'flag' },
    { id: 'mayo2-pizarra', sp: 'la pizarra / la pizarra blanca', en: 'whiteboard', acceptable: ['la pizarra', 'la pizarra blanca'] },
    { id: 'mayo2-mochila', sp: 'la mochila', en: 'backpack' }
  ];

  const RAPID_TRANSLATIONS_LEVEL_2_POOL = [
    {
      id: 'rapid2-sisters',
      en: 'I have 5 tall sisters with blue eyes',
      sp: 'Tengo cinco hermanas altas con ojos azules',
      acceptable: [
        'Tengo cinco hermanas altas con ojos azules',
        'Yo tengo cinco hermanas altas con ojos azules',
        'Tengo 5 hermanas altas con ojos azules',
        'Yo tengo 5 hermanas altas con ojos azules'
      ]
    },
    {
      id: 'rapid2-live-beach',
      en: 'We live at the beach',
      sp: 'Vivimos en la playa',
      acceptable: ['Vivimos en la playa', 'Nosotros vivimos en la playa', 'Nosotras vivimos en la playa']
    },
    {
      id: 'rapid2-friends-beach',
      en: 'My friends go to the beach every day',
      sp: 'Mis amigos van a la playa todos los días',
      acceptable: [
        'Mis amigos van a la playa todos los días',
        'Mis amigas van a la playa todos los días',
        'Mis amigos van a la playa cada día',
        'Mis amigas van a la playa cada día'
      ]
    },
    {
      id: 'rapid2-eat-food',
      en: 'You need to eat more food',
      sp: 'Necesitas comer más comida',
      acceptable: [
        'Necesitas comer más comida',
        'Tú necesitas comer más comida',
        'Usted necesita comer más comida',
        'Necesita comer más comida'
      ]
    },
    {
      id: 'rapid2-store',
      en: 'I am going to go to the store',
      sp: 'Voy a ir a la tienda',
      acceptable: ['Voy a ir a la tienda', 'Yo voy a ir a la tienda']
    }
  ];

  const RAPID_REGULAR_VERB_POOL = [
    { id: 'rapid-reg-work', en: 'We work', sp: 'Trabajamos', acceptable: ['Trabajamos', 'Nosotros trabajamos', 'Nosotras trabajamos'] },
    { id: 'rapid-reg-play', en: 'We play', sp: 'Jugamos', acceptable: ['Jugamos', 'Nosotros jugamos', 'Nosotras jugamos'] },
    { id: 'rapid-reg-talk', en: 'We talk', sp: 'Hablamos', acceptable: ['Hablamos', 'Nosotros hablamos', 'Nosotras hablamos'] },
    { id: 'rapid-reg-watch', en: 'We watch', sp: 'Miramos / Vemos', acceptable: ['Miramos', 'Vemos', 'Nosotros miramos', 'Nosotras miramos', 'Nosotros vemos', 'Nosotras vemos'] },
    { id: 'rapid-reg-see', en: 'We see', sp: 'Vemos', acceptable: ['Vemos', 'Nosotros vemos', 'Nosotras vemos'] },
    { id: 'rapid-reg-run', en: 'We run', sp: 'Corremos', acceptable: ['Corremos', 'Nosotros corremos', 'Nosotras corremos'] },
    { id: 'rapid-reg-clean', en: 'We clean', sp: 'Limpiamos', acceptable: ['Limpiamos', 'Nosotros limpiamos', 'Nosotras limpiamos'] },
    { id: 'rapid-reg-dance', en: 'We dance', sp: 'Bailamos', acceptable: ['Bailamos', 'Nosotros bailamos', 'Nosotras bailamos'] }
  ];

  const RAPID_IRREGULAR_VERB_POOL = [
    { id: 'rapid-irreg-have', en: 'We have', sp: 'Tenemos', acceptable: ['Tenemos', 'Nosotros tenemos', 'Nosotras tenemos'] },
    { id: 'rapid-irreg-can', en: 'We can', sp: 'Podemos', acceptable: ['Podemos', 'Nosotros podemos', 'Nosotras podemos'] },
    { id: 'rapid-irreg-know', en: 'I know', sp: 'Sé / Conozco', acceptable: ['Sé', 'Se', 'Yo sé', 'Yo se', 'Conozco', 'Yo conozco'], note: 'Sé is for facts; conozco is for people or places.' },
    { id: 'rapid-irreg-say', en: 'I say/tell', sp: 'Digo', acceptable: ['Digo', 'Yo digo'] },
    { id: 'rapid-irreg-leave', en: 'I leave/go out', sp: 'Salgo', acceptable: ['Salgo', 'Yo salgo'] },
    { id: 'rapid-irreg-do', en: 'I do/make', sp: 'Hago', acceptable: ['Hago', 'Yo hago'] },
    { id: 'rapid-irreg-go', en: 'They go', sp: 'Van', acceptable: ['Van', 'Ellos van', 'Ellas van', 'Ustedes van'] },
    { id: 'rapid-irreg-ser', en: 'We are (ser)', sp: 'Somos', acceptable: ['Somos', 'Nosotros somos', 'Nosotras somos'] },
    { id: 'rapid-irreg-estar', en: 'We are (estar)', sp: 'Estamos', acceptable: ['Estamos', 'Nosotros estamos', 'Nosotras estamos'] }
  ];

  const MAYO_MADNESS_LEVEL_3_RAPID_TRANSLATIONS_POOL = [
    {
      id: 'mayo3-hurry-hungry',
      en: 'We are in a hurry and we are hungry',
      sp: 'Estamos apurados y tenemos hambre',
      acceptable: [
        'Estamos apurados y tenemos hambre',
        'Estamos apuradas y tenemos hambre',
        'Nosotros estamos apurados y tenemos hambre',
        'Nosotras estamos apuradas y tenemos hambre',
        'Estamos con prisa y tenemos hambre',
        'Nosotros estamos con prisa y tenemos hambre',
        'Nosotras estamos con prisa y tenemos hambre'
      ]
    },
    {
      id: 'mayo3-close-beach',
      en: 'I am close to the beach',
      sp: 'Estoy cerca de la playa',
      acceptable: ['Estoy cerca de la playa', 'Yo estoy cerca de la playa']
    },
    {
      id: 'mayo3-live-far-school',
      en: 'They live far from the school',
      sp: 'Ellos viven lejos de la escuela',
      acceptable: [
        'Ellos viven lejos de la escuela',
        'Ellas viven lejos de la escuela',
        'Viven lejos de la escuela',
        'Ellos viven lejos del colegio',
        'Ellas viven lejos del colegio',
        'Viven lejos del colegio'
      ]
    },
    {
      id: 'mayo3-play-game',
      en: 'She has to play in a game today',
      sp: 'Ella tiene que jugar en un partido hoy',
      acceptable: [
        'Ella tiene que jugar en un partido hoy',
        'Tiene que jugar en un partido hoy',
        'Ella debe jugar en un juego hoy',
        'Debe jugar en un juego hoy',
        'Ella tiene que jugar en un juego hoy',
        'Tiene que jugar en un juego hoy'
      ]
    },
    {
      id: 'mayo3-we-had',
      en: 'We had',
      sp: 'Tuvimos / Teníamos',
      acceptable: ['Tuvimos', 'Teníamos', 'Nosotros tuvimos', 'Nosotras tuvimos', 'Nosotros teníamos', 'Nosotras teníamos'],
      note: 'Tuvimos is completed action; teníamos is ongoing or habitual past.'
    },
    {
      id: 'mayo3-we-could',
      en: 'We could',
      sp: 'Pudimos / Podíamos',
      acceptable: ['Pudimos', 'Podíamos', 'Nosotros pudimos', 'Nosotras pudimos', 'Nosotros podíamos', 'Nosotras podíamos'],
      note: 'Pudimos means managed to; podíamos means could in general or used to be able to.'
    },
    {
      id: 'mayo3-i-knew',
      en: 'I knew',
      sp: 'Supe / Sabía',
      acceptable: ['Supe', 'Sabía', 'Yo supe', 'Yo sabía'],
      note: 'Supe means found out; sabía means already knew.'
    },
    {
      id: 'mayo3-i-said',
      en: 'I said / told',
      sp: 'Dije',
      acceptable: ['Dije', 'Yo dije']
    },
    {
      id: 'mayo3-i-was-place',
      en: 'I was (in a place)',
      sp: 'Estuve / Estaba',
      acceptable: ['Estuve', 'Estaba', 'Yo estuve', 'Yo estaba'],
      note: 'Estuve is temporary/completed; estaba is ongoing.'
    },
    {
      id: 'mayo3-i-did-made',
      en: 'I did / made',
      sp: 'Hice',
      acceptable: ['Hice', 'Yo hice']
    },
    {
      id: 'mayo3-bed-late',
      en: 'They go to bed very late',
      sp: 'Ellos se acuestan muy tarde',
      acceptable: ['Ellos se acuestan muy tarde', 'Ellas se acuestan muy tarde', 'Se acuestan muy tarde']
    },
    {
      id: 'mayo3-they-went',
      en: 'They went',
      sp: 'Fueron',
      acceptable: ['Fueron', 'Ellos fueron', 'Ellas fueron']
    },
    {
      id: 'mayo3-we-were-estar',
      en: 'We were (estar)',
      sp: 'Estuvimos / Estábamos',
      acceptable: ['Estuvimos', 'Estábamos', 'Nosotros estuvimos', 'Nosotras estuvimos', 'Nosotros estábamos', 'Nosotras estábamos'],
      note: 'Estuvimos is completed; estábamos is ongoing.'
    }
  ];

  const COLOR_CONFUSABLES = {
    rojo: ['rosado','anaranjado','morado'],
    azul: ['morado','verde','gris'],
    verde: ['azul','amarillo','gris'],
    amarillo: ['anaranjado','verde','blanco'],
    negro: ['gris','morado','azul'],
    blanco: ['gris','amarillo','rosado'],
    gris: ['blanco','negro','azul'],
    morado: ['azul','rosado','rojo'],
    rosado: ['rojo','morado','blanco'],
    anaranjado: ['rojo','amarillo','rosado'],
    cafe: ['anaranjado','morado','negro']
  };

  const TIME_POOL = [
    { id: 'time-0000', display: 'Medianoche', hour24: 0, minute: 0 },
    { id: 'time-0030', display: 'Son las doce y media', hour24: 0, minute: 30 },
    { id: 'time-0100', display: 'Es la una', hour24: 1, minute: 0 },
    { id: 'time-0115', display: 'Es la una y cuarto', hour24: 1, minute: 15 },
    { id: 'time-0130', display: 'Es la una y media', hour24: 1, minute: 30 },
    { id: 'time-0200', display: 'Son las dos', hour24: 2, minute: 0 },
    { id: 'time-0210', display: 'Son las dos y diez', hour24: 2, minute: 10 },
    { id: 'time-0235', display: 'Son las dos y treinta y cinco', hour24: 2, minute: 35 },
    { id: 'time-0300', display: 'Son las tres', hour24: 3, minute: 0 },
    { id: 'time-0330', display: 'Son las tres y media', hour24: 3, minute: 30 },
    { id: 'time-0345', display: 'Son las cuatro menos cuarto', hour24: 3, minute: 45 },
    { id: 'time-0415', display: 'Son las cuatro y cuarto', hour24: 4, minute: 15 },
    { id: 'time-0500', display: 'Son las cinco', hour24: 5, minute: 0 },
    { id: 'time-0545', display: 'Son las seis menos cuarto', hour24: 5, minute: 45 },
    { id: 'time-0610', display: 'Son las seis y diez', hour24: 6, minute: 10 },
    { id: 'time-0700', display: 'Son las siete', hour24: 7, minute: 0 },
    { id: 'time-0710', display: 'Son las siete y diez', hour24: 7, minute: 10 },
    { id: 'time-0800', display: 'Son las ocho', hour24: 8, minute: 0 },
    { id: 'time-0830', display: 'Son las ocho y media', hour24: 8, minute: 30 },
    { id: 'time-0900', display: 'Son las nueve', hour24: 9, minute: 0 },
    { id: 'time-0915', display: 'Son las nueve y cuarto', hour24: 9, minute: 15 },
    { id: 'time-0945', display: 'Son las diez menos cuarto', hour24: 9, minute: 45 },
    { id: 'time-1000', display: 'Son las diez', hour24: 10, minute: 0 },
    { id: 'time-1035', display: 'Son las diez y treinta y cinco', hour24: 10, minute: 35 },
    { id: 'time-1100', display: 'Son las once', hour24: 11, minute: 0 },
    { id: 'time-1135', display: 'Son las once y treinta y cinco', hour24: 11, minute: 35 },
    { id: 'time-1200', display: 'Mediodía', hour24: 12, minute: 0 },
    { id: 'time-1215', display: 'Son las doce y cuarto', hour24: 12, minute: 15 },
    { id: 'time-1300', display: 'Es la una', hour24: 13, minute: 0 },
    { id: 'time-1330', display: 'Es la una y media', hour24: 13, minute: 30 },
    { id: 'time-1345', display: 'Son las dos menos cuarto', hour24: 13, minute: 45 },
    { id: 'time-1410', display: 'Son las dos y diez', hour24: 14, minute: 10 },
    { id: 'time-1500', display: 'Son las tres', hour24: 15, minute: 0 },
    { id: 'time-1610', display: 'Son las cuatro y diez', hour24: 16, minute: 10 },
    { id: 'time-1730', display: 'Son las cinco y media', hour24: 17, minute: 30 },
    { id: 'time-1815', display: 'Son las seis y cuarto', hour24: 18, minute: 15 },
    { id: 'time-1935', display: 'Son las siete y treinta y cinco', hour24: 19, minute: 35 },
    { id: 'time-2000', display: 'Son las ocho', hour24: 20, minute: 0 },
    { id: 'time-2115', display: 'Son las nueve y cuarto', hour24: 21, minute: 15 },
    { id: 'time-2230', display: 'Son las diez y media', hour24: 22, minute: 30 },
    { id: 'time-2345', display: 'Son las doce menos cuarto', hour24: 23, minute: 45 }
  ];

  const WEATHER_POOL = [
    { id: 'weather-cold', en: "it's cold", sp: 'hace frío' },
    { id: 'weather-hot', en: "it's hot", sp: 'hace calor' },
    { id: 'weather-cool', en: "it's cool", sp: 'hace fresco' },
    { id: 'weather-sunny', en: "it's sunny", sp: 'hace sol', acceptable: ['hace sol', 'está soleado'] },
    { id: 'weather-cloudy', en: "it's cloudy", sp: 'está nublado' },
    { id: 'weather-rainy', en: "it's rainy", sp: 'está lluvioso', acceptable: ['está lluvioso', 'está lloviendo', 'llueve'] },
    { id: 'weather-raining', en: "it's raining", sp: 'está lloviendo', acceptable: ['está lloviendo', 'llueve'] },
    { id: 'weather-windy', en: "it's windy", sp: 'hace viento' },
    { id: 'weather-snowing', en: "it's snowing", sp: 'está nevando' },
    { id: 'weather-foggy', en: "it's foggy", sp: 'hay niebla' },
    { id: 'weather-stormy', en: "it's stormy", sp: 'hay tormenta' },
    { id: 'weather-humid', en: "it's humid", sp: 'está húmedo' },
    { id: 'weather-dry', en: "it's dry", sp: 'está seco' },
    { id: 'weather-lightning', en: "there is lightning", sp: 'hay relámpagos' },
    { id: 'weather-thunder', en: "there is thunder", sp: 'hay truenos' },
    { id: 'weather-freezing', en: "it's freezing", sp: 'hace mucho frío' },
    { id: 'weather-perfect', en: "the weather is perfect", sp: 'hace un tiempo perfecto' },
    { id: 'weather-bad', en: "the weather is bad", sp: 'hace mal tiempo' },
    { id: 'weather-good', en: "the weather is good", sp: 'hace buen tiempo' },
    { id: 'weather-overcast', en: "it's overcast", sp: 'está cubierto' },
    { id: 'weather-drizzle', en: "it's drizzling", sp: 'está lloviznando' },
    { id: 'weather-weather-today', en: "how is the weather today?", sp: '¿qué tiempo hace hoy?' },
    { id: 'weather-temp-drops', en: "the temperature drops", sp: 'la temperatura baja' },
    { id: 'weather-temp-rises', en: "the temperature rises", sp: 'la temperatura sube' },
    { id: 'weather-clear', en: "the sky is clear", sp: 'el cielo está despejado' },
    { id: 'weather-partly-cloudy', en: "it's partly cloudy", sp: 'está parcialmente nublado' }
  ];

  const CLOTHING_POOL = [
    { id: 'clothing-shirt', en: 'shirt', sp: 'la camisa' },
    { id: 'clothing-pants', en: 'pants', sp: 'los pantalones' },
    { id: 'clothing-shoes', en: 'shoes', sp: 'los zapatos' },
    { id: 'clothing-jacket', en: 'jacket', sp: 'la chaqueta' },
    { id: 'clothing-dress', en: 'dress', sp: 'el vestido' },
    { id: 'clothing-skirt', en: 'skirt', sp: 'la falda' },
    { id: 'clothing-socks', en: 'socks', sp: 'los calcetines' },
    { id: 'clothing-hat', en: 'hat', sp: 'el sombrero' },
    { id: 'clothing-coat', en: 'coat', sp: 'el abrigo' },
    { id: 'clothing-sweater', en: 'sweater', sp: 'el suéter' },
    { id: 'clothing-shorts', en: 'shorts', sp: 'los shorts', acceptable: ['los shorts', 'los pantalones cortos'] },
    { id: 'clothing-boots', en: 'boots', sp: 'las botas' },
    { id: 'clothing-belt', en: 'belt', sp: 'el cinturón' },
    { id: 'clothing-gloves', en: 'gloves', sp: 'los guantes' },
    { id: 'clothing-scarf', en: 'scarf', sp: 'la bufanda' },
    { id: 'clothing-tie', en: 'tie', sp: 'la corbata' },
    { id: 'clothing-hoodie', en: 'hoodie', sp: 'la sudadera' },
    { id: 'clothing-jeans', en: 'jeans', sp: 'los jeans' },
    { id: 'clothing-sandals', en: 'sandals', sp: 'las sandalias' },
    { id: 'clothing-sneakers', en: 'sneakers', sp: 'los tenis', acceptable: ['los tenis', 'las zapatillas', 'los zapatos deportivos'] },
    { id: 'clothing-shirt-f', en: 'blouse', sp: 'la blusa' },
    { id: 'clothing-underwear', en: 'underwear', sp: 'la ropa interior' },
    { id: 'clothing-pajamas', en: 'pajamas', sp: 'la pijama', acceptable: ['la pijama', 'el pijama'] },
    { id: 'clothing-bathingsuit', en: 'swimsuit', sp: 'el traje de baño' },
    { id: 'clothing-shirt-long', en: 'long-sleeve shirt', sp: 'la camisa de manga larga' }
  ];

  const FOODS_POOL = [
    { id: 'foods-bread', en: 'bread', sp: 'el pan' },
    { id: 'foods-rice', en: 'rice', sp: 'el arroz' },
    { id: 'foods-chicken', en: 'chicken', sp: 'el pollo' },
    { id: 'foods-fish', en: 'fish', sp: 'el pescado' },
    { id: 'foods-egg', en: 'egg', sp: 'el huevo' },
    { id: 'foods-cheese', en: 'cheese', sp: 'el queso' },
    { id: 'foods-apple', en: 'apple', sp: 'la manzana' },
    { id: 'foods-banana', en: 'banana', sp: 'el plátano' },
    { id: 'foods-orange', en: 'orange', sp: 'la naranja' },
    { id: 'foods-milk', en: 'milk', sp: 'la leche' },
    { id: 'foods-water', en: 'water', sp: 'el agua' },
    { id: 'foods-beans', en: 'beans', sp: 'los frijoles' },
    { id: 'foods-beef', en: 'beef', sp: 'la carne de res' },
    { id: 'foods-pork', en: 'pork', sp: 'la carne de cerdo', acceptable: ['la carne de cerdo', 'el cerdo'] },
    { id: 'foods-turkey', en: 'turkey', sp: 'el pavo' },
    { id: 'foods-soup', en: 'soup', sp: 'la sopa' },
    { id: 'foods-salad', en: 'salad', sp: 'la ensalada' },
    { id: 'foods-potato', en: 'potato', sp: 'la papa' },
    { id: 'foods-tomato', en: 'tomato', sp: 'el tomate' },
    { id: 'foods-onion', en: 'onion', sp: 'la cebolla' },
    { id: 'foods-carrot', en: 'carrot', sp: 'la zanahoria' },
    { id: 'foods-strawberry', en: 'strawberry', sp: 'la fresa' },
    { id: 'foods-grapes', en: 'grapes', sp: 'las uvas' },
    { id: 'foods-breakfast', en: 'breakfast', sp: 'el desayuno' },
    { id: 'foods-lunch', en: 'lunch', sp: 'el almuerzo' },
    { id: 'foods-dinner', en: 'dinner', sp: 'la cena' },
    { id: 'foods-snack', en: 'snack', sp: 'la merienda' },
    { id: 'foods-juice', en: 'juice', sp: 'el jugo' },
    { id: 'foods-soda', en: 'soda', sp: 'el refresco' },
    { id: 'foods-tea', en: 'tea', sp: 'el té' },
    { id: 'foods-coffee', en: 'coffee', sp: 'el café' }
  ];

  const PRICES_POOL = [
    0.50, 0.75, 0.99, 1.00, 1.25, 1.50, 1.99, 2.08, 2.50, 2.75,
    3.40, 3.99, 4.25, 4.80, 5.00, 5.60, 6.60, 7.00, 7.45, 8.43,
    9.99, 10.00, 11.35, 12.50, 13.75, 14.20, 15.20, 16.99, 18.15, 19.50,
    20.00, 22.40, 25.99, 30.30, 33.80, 40.00, 47.30, 55.55, 68.90, 99.99
  ].map((amount, i) => ({ id: `price-${String(i + 1).padStart(2, '0')}`, amount }));

  const DATE_MONTHS = [
    { en: 'January', sp: 'enero' }, { en: 'February', sp: 'febrero' }, { en: 'March', sp: 'marzo' },
    { en: 'April', sp: 'abril' }, { en: 'May', sp: 'mayo' }, { en: 'June', sp: 'junio' },
    { en: 'July', sp: 'julio' }, { en: 'August', sp: 'agosto' }, { en: 'September', sp: 'septiembre' },
    { en: 'October', sp: 'octubre' }, { en: 'November', sp: 'noviembre' }, { en: 'December', sp: 'diciembre' }
  ];

  const DATES_POOL = [
    { id: 'date-jan-1', monthEn: 'January', monthSp: 'enero', day: 1 },
    { id: 'date-jan-9', monthEn: 'January', monthSp: 'enero', day: 9 },
    { id: 'date-feb-14', monthEn: 'February', monthSp: 'febrero', day: 14 },
    { id: 'date-feb-27', monthEn: 'February', monthSp: 'febrero', day: 27 },
    { id: 'date-mar-3', monthEn: 'March', monthSp: 'marzo', day: 3 },
    { id: 'date-mar-14', monthEn: 'March', monthSp: 'marzo', day: 14 },
    { id: 'date-apr-5', monthEn: 'April', monthSp: 'abril', day: 5 },
    { id: 'date-apr-18', monthEn: 'April', monthSp: 'abril', day: 18 },
    { id: 'date-may-2', monthEn: 'May', monthSp: 'mayo', day: 2 },
    { id: 'date-may-22', monthEn: 'May', monthSp: 'mayo', day: 22 },
    { id: 'date-jun-11', monthEn: 'June', monthSp: 'junio', day: 11 },
    { id: 'date-jun-30', monthEn: 'June', monthSp: 'junio', day: 30 },
    { id: 'date-jul-4', monthEn: 'July', monthSp: 'julio', day: 4 },
    { id: 'date-jul-16', monthEn: 'July', monthSp: 'julio', day: 16 },
    { id: 'date-aug-8', monthEn: 'August', monthSp: 'agosto', day: 8 },
    { id: 'date-aug-19', monthEn: 'August', monthSp: 'agosto', day: 19 },
    { id: 'date-sep-10', monthEn: 'September', monthSp: 'septiembre', day: 10 },
    { id: 'date-sep-28', monthEn: 'September', monthSp: 'septiembre', day: 28 },
    { id: 'date-oct-7', monthEn: 'October', monthSp: 'octubre', day: 7 },
    { id: 'date-oct-31', monthEn: 'October', monthSp: 'octubre', day: 31 },
    { id: 'date-nov-2', monthEn: 'November', monthSp: 'noviembre', day: 2 },
    { id: 'date-nov-15', monthEn: 'November', monthSp: 'noviembre', day: 15 },
    { id: 'date-dec-6', monthEn: 'December', monthSp: 'diciembre', day: 6 },
    { id: 'date-dec-25', monthEn: 'December', monthSp: 'diciembre', day: 25 }
  ];

  const SER_ESTAR_POOL = [
    { id: 'serestar-1', prompt: 'Ella ___ estudiante nueva.', expected: 'es', hint: 'She is a new student.' },
    { id: 'serestar-2', prompt: 'Nosotros ___ en la biblioteca ahora.', expected: 'estamos', hint: 'We are in the library now.' },
    { id: 'serestar-3', prompt: 'Tú ___ muy inteligente.', expected: 'eres', hint: 'You are very intelligent.' },
    { id: 'serestar-4', prompt: 'Mis amigos ___ cansados hoy.', expected: 'están', hint: 'My friends are tired today.' },
    { id: 'serestar-5', prompt: 'Yo ___ de California.', expected: 'soy', hint: 'I am from California.' },
    { id: 'serestar-6', prompt: 'La puerta ___ cerrada.', expected: 'está', hint: 'The door is closed.' },
    { id: 'serestar-7', prompt: 'Ustedes ___ muy puntuales.', expected: 'son', hint: 'You all are very punctual.' },
    { id: 'serestar-8', prompt: 'El examen ___ difícil.', expected: 'es', hint: 'The exam is difficult.' },
    { id: 'serestar-9', prompt: 'Nosotras ___ listas para salir.', expected: 'estamos', hint: 'We are ready to leave.' },
    { id: 'serestar-10', prompt: 'Mi hermano ___ en el gimnasio.', expected: 'está', hint: 'My brother is at the gym.' },
    { id: 'serestar-11', prompt: 'Ayer ellos ___ en casa.', expected: 'estuvieron', hint: 'Yesterday they were at home.' },
    { id: 'serestar-12', prompt: 'La clase de ayer ___ interesante.', expected: 'fue', hint: 'Yesterday’s class was interesting.' },
    { id: 'serestar-13', prompt: 'Cuando era niño, yo ___ muy tímido.', expected: 'era', hint: 'When I was a child, I was shy.' },
    { id: 'serestar-14', prompt: 'De pequeño, mi abuelo ___ fuerte.', expected: 'era', hint: 'As a child, my grandpa was strong.' },
    { id: 'serestar-15', prompt: 'Anoche tú ___ enfermo.', expected: 'estuviste', hint: 'Last night you were sick.' },
    { id: 'serestar-16', prompt: 'Ellas ___ de México.', expected: 'son', hint: 'They are from Mexico.' },
    { id: 'serestar-17', prompt: 'Mañana yo ___ en la oficina.', expected: 'estaré', hint: 'Tomorrow I will be in the office.' },
    { id: 'serestar-18', prompt: 'La película ___ aburrida.', expected: 'es', hint: 'The movie is boring.' },
    { id: 'serestar-19', prompt: 'Los libros ___ en la mesa.', expected: 'están', hint: 'The books are on the table.' },
    { id: 'serestar-20', prompt: 'Usted ___ muy amable.', expected: 'es', hint: 'You are very kind.' },
    { id: 'serestar-21', prompt: 'Nosotros ___ felices ayer.', expected: 'estuvimos', hint: 'We were happy yesterday.' },
    { id: 'serestar-22', prompt: 'Mi ciudad ___ grande.', expected: 'es', hint: 'My city is big.' },
    { id: 'serestar-23', prompt: 'En 2020, yo ___ estudiante.', expected: 'era', hint: 'In 2020, I was a student.' },
    { id: 'serestar-24', prompt: 'Ahora mismo ellos ___ ocupados.', expected: 'están', hint: 'Right now they are busy.' }
  ];

  const GUSTAR_POOL = [
    { id: 'gustar-1', prompt: 'I like apples.', expected: 'me gustan las manzanas' },
    { id: 'gustar-2', prompt: 'You like pizza.', expected: 'te gusta la pizza' },
    { id: 'gustar-3', prompt: 'She likes coffee.', expected: 'le gusta el café' },
    { id: 'gustar-4', prompt: 'We like to read.', expected: 'nos gusta leer' },
    { id: 'gustar-5', prompt: 'They like the classes.', expected: 'les gustan las clases' },
    { id: 'gustar-6', prompt: 'I like the blue shirt.', expected: 'me gusta la camisa azul' },
    { id: 'gustar-7', prompt: 'You all like soccer.', expected: 'les gusta el fútbol' },
    { id: 'gustar-8', prompt: 'He likes movies.', expected: 'le gustan las películas' },
    { id: 'gustar-9', prompt: 'We like math.', expected: 'nos gustan las matemáticas' },
    { id: 'gustar-10', prompt: 'I like to study Spanish.', expected: 'me gusta estudiar español' },
    { id: 'gustar-11', prompt: 'You like tacos.', expected: 'te gustan los tacos' },
    { id: 'gustar-12', prompt: 'She likes winter.', expected: 'le gusta el invierno' },
    { id: 'gustar-13', prompt: 'They like weekends.', expected: 'les gustan los fines de semana' },
    { id: 'gustar-14', prompt: 'We like our class.', expected: 'nos gusta nuestra clase' },
    { id: 'gustar-15', prompt: 'I like your shoes.', expected: 'me gustan tus zapatos' },
    { id: 'gustar-16', prompt: 'You (formal) like music.', expected: 'le gusta la música' },
    { id: 'gustar-17', prompt: 'My friends like history.', expected: 'les gusta la historia' },
    { id: 'gustar-18', prompt: 'I like books.', expected: 'me gustan los libros' },
    { id: 'gustar-19', prompt: 'We like to write.', expected: 'nos gusta escribir' },
    { id: 'gustar-20', prompt: 'They like the red backpacks.', expected: 'les gustan las mochilas rojas' }
  ];

  const PRESENT_PROGRESSIVE_POOL = [
    { id: 'prog-hablar-1s', subject: 'yo', infinitive: 'hablar', en: 'I am speaking' },
    { id: 'prog-comer-2s', subject: 'tú', infinitive: 'comer', en: 'You are eating' },
    { id: 'prog-vivir-3s', subject: 'él', infinitive: 'vivir', en: 'He is living' },
    { id: 'prog-estudiar-1p', subject: 'nosotros', infinitive: 'estudiar', en: 'We are studying' },
    { id: 'prog-correr-3p', subject: 'ellos', infinitive: 'correr', en: 'They are running' },
    { id: 'prog-leer-1s', subject: 'yo', infinitive: 'leer', en: 'I am reading' },
    { id: 'prog-oir-2s', subject: 'tú', infinitive: 'oír', en: 'You are hearing' },
    { id: 'prog-caer-3s', subject: 'ella', infinitive: 'caer', en: 'She is falling' },
    { id: 'prog-traer-1p', subject: 'nosotros', infinitive: 'traer', en: 'We are bringing' },
    { id: 'prog-construir-3p', subject: 'ellos', infinitive: 'construir', en: 'They are building' },
    { id: 'prog-dormir-1s', subject: 'yo', infinitive: 'dormir', en: 'I am sleeping' },
    { id: 'prog-pedir-2s', subject: 'tú', infinitive: 'pedir', en: 'You are asking for' },
    { id: 'prog-servir-3s', subject: 'usted', infinitive: 'servir', en: 'You are serving' },
    { id: 'prog-repetir-1p', subject: 'nosotros', infinitive: 'repetir', en: 'We are repeating' },
    { id: 'prog-decir-3p', subject: 'ellos', infinitive: 'decir', en: 'They are saying' },
    { id: 'prog-escribir-1s', subject: 'yo', infinitive: 'escribir', en: 'I am writing' },
    { id: 'prog-hacer-2s', subject: 'tú', infinitive: 'hacer', en: 'You are doing' },
    { id: 'prog-abrir-3s', subject: 'ella', infinitive: 'abrir', en: 'She is opening' },
    { id: 'prog-beber-1p', subject: 'nosotros', infinitive: 'beber', en: 'We are drinking' },
    { id: 'prog-salir-3p', subject: 'ellos', infinitive: 'salir', en: 'They are going out' }
  ];

  // --------------------------------------------
  // Conjugation helpers (Reflexive + Tenses)
  // --------------------------------------------
  const PRESENT_ENDINGS = {
    ar: ['o','as','a','amos','an'],
    er: ['o','es','e','emos','en'],
    ir: ['o','es','e','imos','en']
  };
  const PRETERITE_ENDINGS = {
    ar: ['é','aste','ó','amos','aron'],
    er: ['í','iste','ió','imos','ieron'],
    ir: ['í','iste','ió','imos','ieron']
  };
  const IMPERFECT_ENDINGS = {
    ar: ['aba','abas','aba','ábamos','aban'],
    er: ['ía','ías','ía','íamos','ían'],
    ir: ['ía','ías','ía','íamos','ían']
  };

  // Irregular full conjugation tables for reliability.
  const IRREGULAR = {
    present: {
      ser:    ['soy','eres','es','somos','son'],
      estar:  ['estoy','estás','está','estamos','están'],
      ir:     ['voy','vas','va','vamos','van'],
      tener:  ['tengo','tienes','tiene','tenemos','tienen'],
      venir:  ['vengo','vienes','viene','venimos','vienen'],
      decir:  ['digo','dices','dice','decimos','dicen'],
      hacer:  ['hago','haces','hace','hacemos','hacen'],
      poder:  ['puedo','puedes','puede','podemos','pueden'],
      poner:  ['pongo','pones','pone','ponemos','ponen'],
      saber:  ['sé','sabes','sabe','sabemos','saben'],
      ver:    ['veo','ves','ve','vemos','ven'],
      dar:    ['doy','das','da','damos','dan'],
      salir:  ['salgo','sales','sale','salimos','salen'],
      traer:  ['traigo','traes','trae','traemos','traen'],
      conocer:['conozco','conoces','conoce','conocemos','conocen'],
      conducir:['conduzco','conduces','conduce','conducimos','conducen'],
      traducir:['traduzco','traduces','traduce','traducimos','traducen'],
      producir:['produzco','produces','produce','producimos','producen'],
      caer:   ['caigo','caes','cae','caemos','caen'],
      oir:    ['oigo','oyes','oye','oímos','oyen'],
      haber:  ['he','has','ha','hemos','han'],
      caber:  ['quepo','cabes','cabe','cabemos','caben'],
      seguir: ['sigo','sigues','sigue','seguimos','siguen']
    },
    preterite: {
      ser:    ['fui','fuiste','fue','fuimos','fueron'],
      ir:     ['fui','fuiste','fue','fuimos','fueron'],
      tener:  ['tuve','tuviste','tuvo','tuvimos','tuvieron'],
      venir:  ['vine','viniste','vino','vinimos','vinieron'],
      estar:  ['estuve','estuviste','estuvo','estuvimos','estuvieron'],
      poder:  ['pude','pudiste','pudo','pudimos','pudieron'],
      poner:  ['puse','pusiste','puso','pusimos','pusieron'],
      saber:  ['supe','supiste','supo','supimos','supieron'],
      hacer:  ['hice','hiciste','hizo','hicimos','hicieron'],
      decir:  ['dije','dijiste','dijo','dijimos','dijeron'],
      traer:  ['traje','trajiste','trajo','trajimos','trajeron'],
      querer: ['quise','quisiste','quiso','quisimos','quisieron'],
      dar:    ['di','diste','dio','dimos','dieron'],
      ver:    ['vi','viste','vio','vimos','vieron'],
      andar:  ['anduve','anduviste','anduvo','anduvimos','anduvieron'],
      caber:  ['cupe','cupiste','cupo','cupimos','cupieron'],
      haber:  ['hube','hubiste','hubo','hubimos','hubieron'],
      conocer:['conocí','conociste','conoció','conocimos','conocieron'],
      conducir:['conduje','condujiste','condujo','condujimos','condujeron'],
      traducir:['traduje','tradujiste','tradujo','tradujimos','tradujeron'],
      producir:['produje','produjiste','produjo','produjimos','produjeron'],
      caer:   ['caí','caíste','cayó','caímos','cayeron'],
      oir:    ['oí','oíste','oyó','oímos','oyeron'],
      leer:   ['leí','leíste','leyó','leímos','leyeron']
    },
    imperfect: {
      ser: ['era','eras','era','éramos','eran'],
      ir:  ['iba','ibas','iba','íbamos','iban'],
      ver: ['veía','veías','veía','veíamos','veían']
    }
  };

  // Present stem-change patterns for regular-ish verbs (applies to 1s,2s,3s,3p).
  const STEM_CHANGE_PRESENT = {
    pensar: 'e>ie',
    querer: 'e>ie',
    empezar: 'e>ie',
    preferir: 'e>ie',
    sentir: 'e>ie',
    dormir: 'o>ue',
    acostar: 'o>ue',
    jugar: 'u>ue',
    pedir: 'e>i',
    repetir: 'e>i',
    servir: 'e>i',
    vestir: 'e>i',
    despertar: 'e>ie',
    cerrar: 'e>ie',
    comenzar: 'e>ie',
    entender: 'e>ie',
    volver: 'o>ue',
    encontrar: 'o>ue',
    poder: 'o>ue',
    mostrar: 'o>ue',
    almorzar: 'o>ue',
    seguir: 'e>i',
    conseguir: 'e>i'
  };

  // Preterite stem-change for some -ir verbs (only 3s and 3p).
  const STEM_CHANGE_PRETERITE_IR = {
    pedir: 'e>i',
    sentir: 'e>i',
    dormir: 'o>u',
    preferir: 'e>i',
    repetir: 'e>i',
    servir: 'e>i',
    seguir: 'e>i',
    vestir: 'e>i'
  };

  function stripDiacritics(str) {
    return (str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function cleanText(str) {
    const s = (str || '').trim();
    return s
      .replace(/^[\s\-–—•*()\[\]{}"'“”‘’.,;:!?¡¿]+/g, '')
      .replace(/[\s\-–—•*()\[\]{}"'“”‘’.,;:!?¡¿]+$/g, '')
      .trim();
  }

  function normalizeLoose(str) {
    // accent-insensitive, case-insensitive, trims, collapses whitespace
    const cleaned = cleanText(str).toLowerCase();
    const noDia = stripDiacritics(cleaned);
    return noDia.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function lenientSolLunaVocabMatch(userAnswer, acceptedAnswers) {
    const ignoreArticles = value => normalizeLoose(value).split(' ').filter(word => !['el','la','los','las','un','una','unos','unas'].includes(word));
    const distance = (left, right) => {
      if (Math.abs(left.length - right.length) > 2) return 3;
      let previous = Array.from({ length: right.length + 1 }, (_, i) => i);
      for (let i = 1; i <= left.length; i++) {
        const current = [i];
        for (let j = 1; j <= right.length; j++) current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1));
        if (Math.min(...current) > 2) return 3;
        previous = current;
      }
      return previous[right.length];
    };
    const user = ignoreArticles(userAnswer);
    if (!user.length) return false;
    return acceptedAnswers.some(answer => {
      const target = ignoreArticles(answer);
      if (user.length !== target.length) return false;
      return user.every((word, index) => {
        if (word === target[index]) return true;
        const longest = Math.max(word.length, target[index].length);
        const allowedErrors = longest >= 8 ? 2 : longest >= 4 ? 1 : 0;
        return allowedErrors > 0 && distance(word, target[index]) <= allowedErrors;
      });
    });
  }

  function lenientSpellingMatch(userAnswer, acceptedAnswers) {
    const user = normalizeLoose(userAnswer).split(' ').filter(Boolean);
    if (!user.length) return false;
    const distance = (left, right) => {
      if (Math.abs(left.length - right.length) > 2) return 3;
      let previous = Array.from({ length: right.length + 1 }, (_, i) => i);
      for (let i = 1; i <= left.length; i++) {
        const current = [i];
        for (let j = 1; j <= right.length; j++) current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1));
        previous = current;
      }
      return previous[right.length];
    };
    return acceptedAnswers.some(answer => {
      const target = normalizeLoose(answer).split(' ').filter(Boolean);
      if (user.length !== target.length) return false;
      let misspelledWords = 0;
      for (let i = 0; i < user.length; i++) {
        if (user[i] === target[i]) continue;
        const longer = user[i].length > target[i].length ? user[i] : target[i];
        const shorter = user[i].length > target[i].length ? target[i] : user[i];
        if (longer === `${shorter}s` || longer === `${shorter}es`) return false;
        const longest = Math.max(user[i].length, target[i].length);
        const allowedErrors = longest >= 8 ? 2 : longest >= 4 ? 1 : 0;
        if (!allowedErrors || distance(user[i], target[i]) > allowedErrors || ++misspelledWords > 1) return false;
      }
      return true;
    });
  }

  function matchesGenderSlashAnswer(expected, response) {
    const match = String(expected || '').trim().match(/^(.*?)([oa])\/([oa])([.!?]*)$/i);
    if (!match) return null;
    const exact = (value) => cleanText(value).toLocaleLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    return [match[1] + match[2] + match[4], match[1] + match[3] + match[4]].some((form) => exact(form) === exact(response));
  }

  function normalizeLooseWithTime(str) {
    return normalizeLoose(String(str || '').replace(/\bhrs?\b/g, '').replace(/\bh\b/g, ':'));
  }

  function removeLeadingArticles(norm) {
    const words = (norm || '').split(' ').filter(Boolean);
    while (words.length && LEADING_ARTICLES.includes(words[0])) words.shift();
    return words.join(' ');
  }

  function normalizeTimeToCanonical(input) {
    const raw = normalizeLooseWithTime(input);
    if (!raw) return null;
    if (raw === 'mediodia') return 'mediodia';
    if (raw === 'medianoche') return 'medianoche';

    const numeric = raw.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
    if (numeric) {
      let h = parseInt(numeric[1], 10);
      let m = parseInt(numeric[2] || '0', 10);
      if (Number.isNaN(h) || Number.isNaN(m) || m < 0 || m > 59) return null;
      if (h === 24) h = 0;
      if (h > 12) h = h % 12;
      if (h === 0) h = 12;
      return `h${h}m${m}`;
    }

    let s = raw.replace(/^es la /, '').replace(/^son las /, '');
    s = s.replace(/^la /, '').replace(/^las /, '');
    s = s.replace(/^una$/, '1').replace(/^un$/, '1');
    s = s.replace(/\s+/g, ' ').trim();

    const wordToNum = {
      una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6,
      siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
      cuarto: 15, media: 30
    };
    if (/^\d+$/.test(s)) return `h${parseInt(s, 10)}m0`;

    const minusQuarter = s.match(/^(\w+)\s+menos\s+cuarto$/);
    if (minusQuarter && wordToNum[minusQuarter[1]]) {
      let h = wordToNum[minusQuarter[1]] - 1;
      if (h <= 0) h = 12;
      return `h${h}m45`;
    }

    const andPart = s.match(/^(\w+)\s+y\s+(\w+)(?:\s+y\s+(\w+))?$/);
    if (andPart && wordToNum[andPart[1]]) {
      const h = wordToNum[andPart[1]];
      if (andPart[2] === 'cuarto') return `h${h}m15`;
      if (andPart[2] === 'media') return `h${h}m30`;
      if (wordToNum[andPart[2]]) return `h${h}m${wordToNum[andPart[2]]}`;
      if (andPart[2] === 'treinta' && andPart[3] === 'cinco') return `h${h}m35`;
    }

    if (wordToNum[s]) return `h${wordToNum[s]}m0`;
    return null;
  }

  function buildTimeAcceptableSet(item) {
    const set = new Set();
    const hour12 = ((item.hour24 % 12) || 12);
    const minute = item.minute;
    const canonicalKey = normalizeTimeToCanonical(`${hour12}:${String(minute).padStart(2, '0')}`);
    if (canonicalKey) set.add(canonicalKey);

    if (item.hour24 === 12 && minute === 0) set.add('mediodia');
    if (item.hour24 === 0 && minute === 0) set.add('medianoche');

    set.add(normalizeTimeToCanonical(item.display));
    set.add(normalizeTimeToCanonical(removeLeadingArticles(normalizeLoose(item.display))));
    set.add(normalizeTimeToCanonical(`${hour12}:${String(minute).padStart(2, '0')}`));
    if (item.hour24 > 12) set.add(normalizeTimeToCanonical(`${item.hour24}:${String(minute).padStart(2, '0')}`));
    return new Set(Array.from(set).filter(Boolean));
  }

  function semanticDistractors(groupItems, correct, count = 3, mapper = (x) => x) {
    const out = [];
    for (const item of shuffle(groupItems)) {
      const value = mapper(item);
      if (value === correct) continue;
      if (out.includes(value)) continue;
      out.push(value);
      if (out.length >= count) break;
    }
    return out;
  }

  function generateRapidFireQuestion(app, moduleKey, pool) {
    const hidden = app.state.hiddenItems;
    const recent = new Set((app.recentByModule[moduleKey] || []).slice(-3));
    const available = pool.filter(x => !hidden[x.id] && !recent.has(x.id));
    const fallback = pool.filter(x => !hidden[x.id]);
    const item = pickByWeakScore(available.length ? available : fallback, app.state.itemScores, recent);
    if (!item) return null;
    return {
      module: moduleKey,
      id: item.id,
      mode: 'text',
      prompt: `Translate to Spanish: <strong>${escapeHtml(item.en)}</strong>`,
      expectedDisplay: item.sp,
      acceptable: buildAcceptableAnswerSet(item.acceptable || [item.sp]),
      explanation: item.note || 'Common subject-pronoun and classroom-context variants are accepted.'
    };
  }

  function apocopateUno(nStr) {
    return String(nStr || '')
      .replace(/\bveintiuno\b/g, 'veintiún')
      .replace(/\by uno\b/g, 'y un')
      .replace(/\bciento uno\b/g, 'ciento un')
      .replace(/\buno\b/g, 'un');
  }

  function priceToSpanish(amount) {
    const dollars = Math.floor(amount);
    const cents = Math.round((amount - dollars) * 100);
    let dPart = '';
    let cPart = '';
    if (dollars > 0) {
      dPart = dollars === 1 ? 'un dólar' : `${apocopateUno(numberToSpanish(dollars))} dólares`;
    }
    if (cents > 0) {
      cPart = cents === 1 ? 'un centavo' : `${numberToSpanish(cents)} centavos`;
    }
    if (dPart && cPart) return `${dPart} con ${cPart}`;
    if (dPart) return dPart;
    if (cPart) return cPart;
    return 'cero dólares';
  }

  function buildPriceAcceptableSet(amount) {
    const canonical = priceToSpanish(amount);
    const set = buildAcceptableAnswerSet([canonical]);
    const dollars = Math.floor(amount);
    const cents = Math.round((amount - dollars) * 100);
    if (dollars > 0 && cents > 0) {
      const dPart = dollars === 1 ? 'un dólar' : `${apocopateUno(numberToSpanish(dollars))} dólares`;
      const cPart = cents === 1 ? 'un centavo' : `${numberToSpanish(cents)} centavos`;
      set.add(normalizeLoose(`${dPart} ${cPart}`));
    }
    return set;
  }

  function englishOrdinal(n) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return `${n}st`;
    if (mod10 === 2 && mod100 !== 12) return `${n}nd`;
    if (mod10 === 3 && mod100 !== 13) return `${n}rd`;
    return `${n}th`;
  }

  function dateDayToSpanish(day) {
    return day === 1 ? 'primero' : numberToSpanish(day);
  }

  function fnv1a32(str) {
    // small, fast checksum for list versioning (NOT cryptographic)
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      // 32-bit FNV-1a
      h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  function slugify(str) {
    const s = stripDiacritics((str || '').toLowerCase());
    const slug = s
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '');
    return slug || 'item';
  }

  function pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function pickByWeakScore(arr, scoreMap, recencySet = new Set()) {
    if (!arr.length) return null;
    const practiceApp = scoreMap?.__practiceApp;
    if (practiceApp?.state?.settings?.prioritizeWeakQuestions) {
      const stats = practiceApp.state.userStats || {};
      const weights = arr.map((item) => {
        const itemId = item.progressId || item.id;
        const history = stats[itemId];
        const attempts = Number(history?.attempts) || 0;
        const correct = Math.min(attempts, Number(history?.correct) || 0);
        const missRate = attempts ? (attempts - correct) / attempts : 0;
        const unseenBoost = attempts ? 0 : 2.4;
        const missedBoost = attempts ? missRate * 2.2 + (correct === 0 ? 0.35 : 0) : 0;
        const masteredReduction = attempts >= 4 && correct === attempts ? 0.72 : 0;
        const recentPenalty = recencySet.has(itemId) ? 0.38 : 1;
        return Math.max(0.12, 1 + unseenBoost + missedBoost - masteredReduction) * recentPenalty;
      });
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      let random = Math.random() * total;
      for (let i = 0; i < arr.length; i++) {
        random -= weights[i];
        if (random <= 0) return arr[i];
      }
      return arr[arr.length - 1];
    }
    const weights = arr.map((item) => {
      const s = scoreMap[item.id] ?? 2;
      const weak = 1 + (5 - s);
      const recentPenalty = recencySet.has(item.id) ? 0.45 : 1;
      return weak * recentPenalty;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (let i = 0; i < arr.length; i++) {
      r -= weights[i];
      if (r <= 0) return arr[i];
    }
    return arr[arr.length - 1];
  }


  function personIndex(code) {
    return PERSONS.findIndex(p => p.code === code);
  }

  function applyStemChange(stem, pattern) {
    // Replace last occurrence of the "from" vowel in the stem.
    // This is a working heuristic for common Spanish stem-changers.
    if (!pattern) return stem;
    const [from, to] = pattern.split('>');
    const idx = stem.lastIndexOf(from);
    if (idx === -1) return stem;
    return stem.slice(0, idx) + to + stem.slice(idx + from.length);
  }

  function verbType(verb) {
    const v = stripDiacritics(verb.toLowerCase());
    if (v.endsWith('ar')) return 'ar';
    if (v.endsWith('er')) return 'er';
    if (v.endsWith('ir')) return 'ir';
    return null;
  }

  function conjugate(verb, tense, personCode) {
    const v = stripDiacritics(verb.toLowerCase());
    const idx = personIndex(personCode);
    if (idx < 0) return '';

    // Full irregular table wins.
    if (IRREGULAR[tense] && IRREGULAR[tense][v]) {
      return IRREGULAR[tense][v][idx];
    }

    const type = verbType(v);
    if (!type) return '';

    let stem = v.slice(0, -2);

    if (tense === 'present') {
      // present stem changes (except nosotros)
      const pattern = STEM_CHANGE_PRESENT[v];
      if (pattern && idx !== 3) stem = applyStemChange(stem, pattern);
      return stem + PRESENT_ENDINGS[type][idx];
    }

    if (tense === 'preterite') {
      // -car/-gar/-zar spelling changes in yo form
      if (idx === 0) {
        if (v.endsWith('car')) stem = stem.slice(0, -1) + 'qu';
        else if (v.endsWith('gar')) stem = stem.slice(0, -1) + 'gu';
        else if (v.endsWith('zar')) stem = stem.slice(0, -1) + 'c';
      }

      // i->y in 3rd person for verbs with vowel+er/ir (leer, oír, construir)
      const vPlain = stripDiacritics(v);
      const needsY = (idx === 2 || idx === 4) && (
        vPlain.endsWith('eer') || vPlain.endsWith('oir') || (vPlain.endsWith('uir') && !vPlain.endsWith('guir'))
      );

      // -ir stem changes in 3rd person (pidió, durmieron)
      if ((idx === 2 || idx === 4) && type === 'ir' && STEM_CHANGE_PRETERITE_IR[v]) {
        stem = applyStemChange(stem, STEM_CHANGE_PRETERITE_IR[v]);
      }

      const ending = PRETERITE_ENDINGS[type][idx];
      if (needsY) {
        // replace initial i in ending with y (ió → yó, ieron → yeron)
        if (idx === 2) return stem + 'yó';
        if (idx === 4) return stem + 'yeron';
      }
      return stem + ending;
    }

    if (tense === 'imperfect') {
      return stem + IMPERFECT_ENDINGS[type][idx];
    }

    return '';
  }

  function toSpanishGerund(infinitive) {
    const v = stripDiacritics(String(infinitive || '').toLowerCase());
    const irregular = {
      ir: 'yendo',
      poder: 'pudiendo',
      dormir: 'durmiendo',
      pedir: 'pidiendo',
      repetir: 'repitiendo',
      servir: 'sirviendo',
      decir: 'diciendo',
      venir: 'viniendo'
    };
    if (irregular[v]) return irregular[v];

    if (v.endsWith('ar')) return v.slice(0, -2) + 'ando';
    if (v.endsWith('er') || v.endsWith('ir')) {
      const stem = v.slice(0, -2);
      const endsWithVowel = /[aeiou]$/.test(stem);
      return stem + (endsWithVowel ? 'yendo' : 'iendo');
    }
    return v;
  }

  function subjectToPersonCode(subject) {
    const s = normalizeLoose(subject);
    if (s === 'yo') return '1s';
    if (s === 'tu') return '2s';
    if (s === 'el' || s === 'ella' || s === 'usted') return '3s';
    if (s === 'nosotros' || s === 'nosotras') return '1p';
    if (s === 'ellos' || s === 'ellas' || s === 'ustedes') return '3p';
    return '3s';
  }

  function isIrregularForTense(verb, tense) {
    const v = stripDiacritics(String(verb || '').toLowerCase());
    if (IRREGULAR[tense] && IRREGULAR[tense][v]) return true;
    if (tense === 'present' && STEM_CHANGE_PRESENT[v]) return true;
    if (tense === 'preterite' && STEM_CHANGE_PRETERITE_IR[v]) return true;
    return false;
  }

  // Reflexive pronouns for present tense.
  const REFLEXIVE_PRONOUN = {
    '1s': 'me',
    '2s': 'te',
    '3s': 'se',
    '1p': 'nos',
    '3p': 'se'
  };

  // --------------------------------------------
  // Command tone helpers
  // --------------------------------------------
  const COMMAND_IRREGULAR = {
    ser:    { usted: 'sea',      nosotros: 'seamos' },
    ir:     { usted: 'vaya',     nosotros: 'vayamos' },
    estar:  { usted: 'esté',     nosotros: 'estemos' },
    dar:    { usted: 'dé',       nosotros: 'demos' },
    saber:  { usted: 'sepa',     nosotros: 'sepamos' },
    tener:  { usted: 'tenga',    nosotros: 'tengamos' },
    venir:  { usted: 'venga',    nosotros: 'vengamos' },
    decir:  { usted: 'diga',     nosotros: 'digamos' },
    hacer:  { usted: 'haga',     nosotros: 'hagamos' },
    poner:  { usted: 'ponga',    nosotros: 'pongamos' },
    salir:  { usted: 'salga',    nosotros: 'salgamos' },
    traer:  { usted: 'traiga',   nosotros: 'traigamos' }
  };

  function commandForm(verb, form /* 'usted'|'nosotros' */) {
    const v = stripDiacritics(verb.toLowerCase());
    if (COMMAND_IRREGULAR[v]) return COMMAND_IRREGULAR[v][form];

    const type = verbType(v);
    if (!type) return '';

    let stem = v.slice(0, -2);

    // orthographic changes to keep pronunciation
    if (type === 'ar') {
      if (v.endsWith('car')) stem = stem.slice(0, -1) + 'qu';
      else if (v.endsWith('gar')) stem = stem.slice(0, -1) + 'gu';
      else if (v.endsWith('zar')) stem = stem.slice(0, -1) + 'c';
    } else {
      if (v.endsWith('ger') || v.endsWith('gir')) stem = stem.slice(0, -1) + 'j';
      if (v.endsWith('guir')) stem = stem.slice(0, -1); // drop the u (distinguIR → distinga)
    }

    // "flip the vowel" rule:
    // -ar → -e / -emos
    // -er/-ir → -a / -amos
    if (form === 'usted') {
      return stem + (type === 'ar' ? 'e' : 'a');
    }
    // nosotros
    return stem + (type === 'ar' ? 'emos' : 'amos');
  }

  // --------------------------------------------
  // Vocab parsing
  // --------------------------------------------
  function tokenizeEnglish(enNorm) {
    // Split punctuation; treat hyphen as separator (one-hundred → one, hundred)
    const cleaned = enNorm.replace(/[^a-z0-9\-\s]/g, ' ');
    const raw = cleaned.split(/\s+/).filter(Boolean);
    const out = [];
    for (const t of raw) {
      if (t.includes('-')) out.push(...t.split('-').filter(Boolean));
      else out.push(t);
    }
    return out;
  }

  function isPureNumberVocab(sp, en) {
    // Exclude only cards that are essentially "just a number" (digits or number words) on BOTH sides.
    // This intentionally keeps phrases like "Es la una" / "It's one o'clock".
    const spC = cleanText(sp);
    const enC = cleanText(en);

    if (/^\d+$/.test(spC) || /^\d+$/.test(enC)) return true;

    const spNorm = stripDiacritics(spC.toLowerCase());
    const enNorm = stripDiacritics(enC.toLowerCase());

    const spTokens = spNorm.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean).filter(t => t !== 'y');
    const enTokens = tokenizeEnglish(enNorm).filter(t => t !== 'and');

    if (!spTokens.length || !enTokens.length) return false;

    const spIsNumeric = spTokens.every(t => ES_NUMERIC.has(t) || /^\d+$/.test(t));
    const enIsNumeric = enTokens.every(t => EN_NUMERIC.has(t) || /^\d+$/.test(t));

    return spIsNumeric && enIsNumeric;
  }

  function expandSlashVariants(spanish) {
    // Expands tokens like "él/Ella/Usted es" into ["él es", "Ella es", "Usted es"]
    const tokens = spanish.split(/\s+/).filter(Boolean);
    let variants = [''];

    for (const tok of tokens) {
      let options = [tok];

      if (tok.includes('/')) {
        // Gender shorthand: rojo/a -> rojo, roja
        if (/o\/?a$/i.test(tok)) {
          options = [tok.replace(/o\/?a$/i, 'o'), tok.replace(/o\/?a$/i, 'a')];
        } else {
          options = tok.split('/').filter(Boolean);
        }
      }

      const next = [];
      for (const prefix of variants) {
        for (const opt of options) {
          next.push((prefix ? prefix + ' ' : '') + opt);
        }
      }
      variants = next;
    }

    return Array.from(new Set(variants.map(v => v.trim()).filter(Boolean)));
  }

  function buildAcceptableAnswerSet(baseAnswers) {
    // Build a set of normalized acceptable answers, with optional stripping of leading articles/subjects
    // ONLY for multi-word answers (prevents pronouns like "Yo" from becoming empty).
    const set = new Set();

    for (const ans of (baseAnswers instanceof Set || Array.isArray(baseAnswers) ? baseAnswers : [])) {
      const cleaned = cleanText(ans);
      if (!cleaned) continue;

      const norm = normalizeLoose(cleaned);
      if (norm) set.add(norm);

      const words = norm.split(' ').filter(Boolean);
      if (words.length >= 2) {
        // Strip leading articles
        let w = [...words];
        while (w.length && LEADING_ARTICLES.includes(w[0])) w.shift();
        const normNoArt = w.join(' ').trim();
        if (normNoArt) set.add(normNoArt);

        // Strip leading subject pronouns
        w = [...words];
        while (w.length && LEADING_SUBJECTS.includes(w[0])) w.shift();
        const normNoSubj = w.join(' ').trim();
        if (normNoSubj) set.add(normNoSubj);

        // Strip both (subject then article)
        w = [...words];
        while (w.length && LEADING_SUBJECTS.includes(w[0])) w.shift();
        while (w.length && LEADING_ARTICLES.includes(w[0])) w.shift();
        const normNoBoth = w.join(' ').trim();
        if (normNoBoth) set.add(normNoBoth);
      }
    }

    return set;
  }

  function parseQuizletBlock(block) {
    const entries = [];
    const usedIds = new Map(); // slug -> count for stable de-duping
    const lines = String(block || '')
      .split(/\n/)
      .map((l) => cleanText(l))
      .filter(Boolean);
    const overlapSet = buildVocabDomainOverlapSet();

    for (let i = 0; i < lines.length - 1; i += 2) {
      const sp = lines[i];
      const en = lines[i + 1];

      try {
        // Filter only "pure number" entries (see user clarification).
        if (isPureNumberVocab(sp, en)) continue;
        const variants = expandSlashVariants(sp);
        if (isDedicatedModuleOverlap(sp, variants, overlapSet)) continue;

        const baseSlug = slugify(sp);
        const count = (usedIds.get(baseSlug) || 0) + 1;
        usedIds.set(baseSlug, count);

        const idSlug = count === 1 ? baseSlug : (baseSlug + '-' + count);
        const id = 'vocab-' + idSlug;

        const acceptable = buildAcceptableAnswerSet(variants);

        const L_sp = sp.length;
        const L_en = en.length;
        const numWords = sp.trim().split(/\s+/).filter(Boolean).length;
        const hasAccent = /[áéíóúñüÁÉÍÓÚÑÜ]/.test(sp) ? 1 : 0;
        const longWordBonus = (L_sp >= 8) ? 1 : 0;

        const S = L_sp + L_en + (4 * numWords) + (5 * hasAccent) + (3 * longWordBonus);

        entries.push({
          id,
          sp,
          en,
          variants,
          acceptable, // Set of normalized acceptable answers
          complexityRaw: S,
          complexityNorm: 0 // computed later
        });
      } catch (err) {
        // Required defensive behavior: log raw lines and skip.
        console.warn('Failed parsing vocab pair.', { sp, en }, 'Error:', err);
      }
    }

    // Normalize complexity
    const scores = entries.map(e => e.complexityRaw);
    const minS = Math.min(...scores);
    const maxS = Math.max(...scores);
    for (const e of entries) {
      if (maxS === minS) e.complexityNorm = 0.5;
      else e.complexityNorm = (e.complexityRaw - minS) / (maxS - minS);
    }

    return entries;
  }

  function buildVocabDomainOverlapSet() {
    const set = new Set();
    const add = (value) => {
      const norm = normalizeLoose(value);
      if (norm) set.add(norm);
    };
    const addPool = (pool, key = 'sp') => {
      for (const item of pool) {
        const raw = item && item[key] ? cleanText(item[key]) : '';
        if (!raw) continue;
        add(raw);
        const noArticle = removeLeadingArticles(normalizeLoose(raw));
        if (noArticle) set.add(noArticle);
        for (const v of expandSlashVariants(raw)) {
          add(v);
          const vNoArt = removeLeadingArticles(normalizeLoose(v));
          if (vNoArt) set.add(vNoArt);
        }
      }
    };

    addPool(DAYS_POOL);
    addPool(MONTHS_POOL);
    addPool(SEASONS_POOL);
    addPool(COLORS_POOL);
    addPool(WEATHER_POOL);
    addPool(CLOTHING_POOL);
    addPool(FOODS_POOL);

    for (const t of TIME_POOL) {
      add(t.display);
      const canon = normalizeTimeToCanonical(t.display);
      if (canon) set.add(canon);
    }
    for (const d of DATES_POOL) {
      add(`el ${dateDayToSpanish(d.day)} de ${d.monthSp}`);
      if (d.day === 1) add(`el uno de ${d.monthSp}`);
    }

    // Common time/date tokens covered by dedicated modules.
    ['media', 'cuarto', 'mediodia', 'medianoche', 'el dia', 'el mes', 'la semana', 'la hora', 'la fecha'].forEach(add);

    return set;
  }

  function isDedicatedModuleOverlap(sp, variants, overlapSet) {
    const forms = [sp, ...(variants || [])];
    for (const form of forms) {
      const norm = normalizeLoose(form);
      if (!norm) continue;
      const noArt = removeLeadingArticles(norm);

      if (overlapSet.has(norm) || (noArt && overlapSet.has(noArt))) return true;

      // Time phrases are handled by the dedicated Time module.
      if (normalizeTimeToCanonical(form) != null) return true;
    }
    return false;
  }

  // --------------------------------------------
  // App state + persistence
  // --------------------------------------------
  function defaultState() {
    return {
      version: APP_VERSION,
      settings: {
        modulesEnabled: {
          numbers: true,
          commands: false,
          vocab: false,
          mayo_madness_1: false,
          mayo_madness_2: false,
          rapid_translations_2: false,
          rapid_regular_verbs: false,
          rapid_irregular_verbs: false,
          mayo_madness_3_rapid_translations: false,
          reflexive: false,
          tenses: false,
          days: true,
          months: true,
          seasons: true,
          time: true,
          colors: true,
          prices: false,
          weather: false,
          clothing: false,
          foods: false,
          present_progressive: false,
          ser_estar: false,
          gustar: false,
          dates: false,
          final_sol_vocab: false, final_reflexive_context:false, final_activities:false, final_pictures:false, final_grammar:false, final_mixed:false,
          final_time:false, final_reflexive:false, final_words:false, final_guadalupe:false, final_irregular:false, final_meanings:false, final_meaning_words:false, final_special_verbs:false,
          test_for_review: true,
          summer_time_words: false,
          summer_preterite: false,
          summer_imperfect: false,
          summer_irregular_preterite: false,
          summer_irregular_imperfect: false,
          summer_tense_choice: false,
          summer_translations: false,
          honors_ordinal_numbers: false,
          honors_test1_review: false,
          test2_review: false,
          guadalupe_vocab: false,
          el_sol_y_la_luna_quiz: true,
          guadalupe_story_easy: false,
          guadalupe_story_hard: false,
          irregular_preterite_group2: false,
          test3_review: false
        },
        testForReviewMode: 'easy',
        mayoMadnessEnabled: true,
        tensesEnabled: { present: true, preterite: false, imperfect: false },
        tensesIrregularOnly: false,
        numbersMin: 1,
        numbersMax: 1000,
        numbersRequireTyping: false,
        numbersSequential: false,
        vocabMode: 'weighted',
        prioritizeWeakQuestions: true,
        masterAfterTwoPerfect: false,
        firstRunSeen: false,
        showKeyHintStrip: false
      },
      hiddenItems: {},
      hiddenQuestions: {},
      itemScores: {},
      answerHistory: {},
      moduleChoices: { practiceMix: 50, showKeyHintStrip: false, newModulesAnswerMode: 'spelling', elSolYLunaContentMode: 'mixed' },
      vocabChecksum: '',
      userStats: {},
      finalProgress: {clock:0,items:{}},
      profileId: '',
      analyticsVersion: ANALYTICS_VERSION,
      practiceSessions: [],
      activeSessionDrafts: {},
      pausedPracticeSessions: [],
      lifetimeStats: { answered: 0, correct: 0, currentStreak: 0, bestStreak: 0 }
      ,lastLevel: 'spanish1'
      ,lastModule: null
    };
  }

  function isPlainObject(x) {
    return !!x && typeof x === 'object' && !Array.isArray(x);
  }


  function serializeFinalStudy(study) {
    if (!study?.cycles) return null;
    return {topicCounts:{...study.topicCounts},cycles:Object.fromEntries(Object.entries(study.cycles).map(([key,cycle])=>[key,{seen:[...cycle.seen],failed:[...cycle.failed],retried:[...cycle.retried]}]))};
  }
  function restoreFinalStudy(study) {
    if (!study || !isPlainObject(study.cycles)) return null;
    const counts=isPlainObject(study.topicCounts)?Object.fromEntries(Object.entries(study.topicCounts).slice(0,20).map(([key,n])=>[String(key).slice(0,80),Math.max(0,Math.min(100000,Number(n)||0))])):{};
    const ids=value=>new Set(Array.isArray(value)?value.slice(0,1500).map(x=>String(x).slice(0,160)):[]);
    const cycles=Object.fromEntries(Object.entries(study.cycles).slice(0,30).filter(([,v])=>isPlainObject(v)).map(([key,v])=>[String(key).slice(0,100),{seen:ids(v.seen),failed:ids(v.failed),retried:ids(v.retried)}]));
    return {topicCounts:counts,cycles};
  }
  function sanitizeSessionDraft(draft, classIdHint) {
    if (!isPlainObject(draft) || !isPlainObject(draft.session) || !isPlainObject(draft.question)) return null;
    const session = draft.session;
    const question = draft.question;
    const classId = ['spanish1a','spanish1b','spanish2'].includes(classIdHint) ? classIdHint : session.classId;
    if (!['spanish1a','spanish1b','spanish2'].includes(classId) || !question.id || !question.module || !question.prompt) return null;
    return {
      session: {
        id: String(session.id || '').slice(0, 80),
        level: classId === 'spanish2' ? 'spanish2' : 'spanish1',
        classId,
        startedAt: String(session.startedAt || '').slice(0, 40),
        answered: Math.max(0, Number(session.answered) || 0),
        correct: Math.max(0, Number(session.correct) || 0),
        incorrect: Math.max(0, Number(session.incorrect) || 0),
        currentStreak: Math.max(0, Number(session.currentStreak) || 0),
        bestStreak: Math.max(0, Number(session.bestStreak) || 0),
        masteredItems: Array.isArray(session.masteredItems) ? session.masteredItems.map(x => String(x).slice(0, 160)).slice(0, 500) : [],
        perfectByItem: isPlainObject(session.perfectByItem) ? Object.fromEntries(Object.entries(session.perfectByItem).slice(0, 500).map(([k,v]) => [String(k).slice(0,160), Math.max(0, Math.min(2, Number(v)||0))])) : {},
        modules: Array.isArray(session.modules) ? session.modules.map(x => String(x).slice(0, 80)).slice(-30) : [],
        sectionCounts: isPlainObject(session.sectionCounts) ? session.sectionCounts : {},
        finalStudy: serializeFinalStudy(restoreFinalStudy(session.finalStudy)),
        target: session.target != null && Number.isFinite(Number(session.target)) ? Number(session.target) : null
      },
      question: {
        id: String(question.id).slice(0, 120), module: String(question.module).slice(0, 80),
        mode: String(question.mode || 'text').slice(0, 20), prompt: String(question.prompt).slice(0, 6000),
        expectedDisplay: String(question.expectedDisplay || '').slice(0, 1000),
        acceptable: Array.isArray(question.acceptable) ? question.acceptable.map(x => String(x).slice(0, 1000)).slice(0, 40) : [],
        options: Array.isArray(question.options) ? question.options.map(x => String(x).slice(0, 1000)).slice(0, 20) : [],
        correctIndex: Number.isInteger(question.correctIndex) ? question.correctIndex : null,
        explanation: String(question.explanation || '').slice(0, 3000),
        hint: String(question.hint || '').slice(0, 1000),
        answerVariants: Array.isArray(question.answerVariants) ? question.answerVariants.map(x => String(x).slice(0, 1000)).slice(0, 20) : [],
        acceptableTime: Array.isArray(question.acceptableTime) ? question.acceptableTime.map(x => String(x).slice(0, 80)).slice(0, 40) : [],
        studyMode: !!question.studyMode,
        number: question.number != null && Number.isFinite(Number(question.number)) ? Number(question.number) : null,
        requireAccentExact: !!question.requireAccentExact,
        finalAnswers: Array.isArray(question.finalAnswers) ? question.finalAnswers.map(x=>String(x).slice(0,1000)).slice(0,40) : null, subjects: Array.isArray(question.subjects) ? question.subjects.map(x=>String(x).slice(0,40)).slice(0,8) : [], allowArticleDrop: ['english','spanish'].includes(question.allowArticleDrop) ? question.allowArticleDrop : null, accentSensitive: !!question.accentSensitive, finalCoverageKey: String(question.finalCoverageKey || '').slice(0,100), finalTopic: String(question.finalTopic || '').slice(0,100),
        differentTarget: !!question.differentTarget,
        targetAnswerNorm: String(question.targetAnswerNorm || '').slice(0, 1000),
        targetAnswerDisplay: String(question.targetAnswerDisplay || '').slice(0, 1000),
        studyItem: isPlainObject(question.studyItem) ? question.studyItem : null
      },
      answered: !!draft.answered,
      lastAnswerCorrect: !!draft.lastAnswerCorrect,
      questionHadWrong: !!draft.questionHadWrong,
      sessionQuestionRecorded: !!draft.sessionQuestionRecorded,
      soloMode: typeof draft.soloMode === 'string' ? draft.soloMode.slice(0, 80) : null,
      savedAt: String(draft.savedAt || '').slice(0, 40),
      inputValue: String(draft.inputValue || '').slice(0, 1000),
      selectedOptionIndex: Number.isInteger(draft.selectedOptionIndex) ? draft.selectedOptionIndex : null,
      activity: ['standard', 'flashcards', 'typing', 'multiple_choice', 'mix'].includes(draft.activity) ? draft.activity : 'standard'
    };
  }

  function sanitizeState(raw) {
    const base = defaultState();
    if (!isPlainObject(raw)) return base;

    const out = { ...base };

    out.version = APP_VERSION;

    // Settings
    if (isPlainObject(raw.settings)) {
      const s = raw.settings;

      if (isPlainObject(s.modulesEnabled)) {
        for (const m of Object.keys(base.settings.modulesEnabled)) {
          if (Object.prototype.hasOwnProperty.call(s.modulesEnabled, m)) out.settings.modulesEnabled[m] = !!s.modulesEnabled[m];
        }
        if (s.modulesEnabled.ser_estar_gustar === true) {
          if (!('ser_estar' in s.modulesEnabled)) out.settings.modulesEnabled.ser_estar = true;
          if (!('gustar' in s.modulesEnabled)) out.settings.modulesEnabled.gustar = true;
        }
      }
      if (typeof s.mayoMadnessEnabled === 'boolean') {
        out.settings.mayoMadnessEnabled = s.mayoMadnessEnabled;
      }
      if (isPlainObject(s.tensesEnabled)) {
        for (const t of Object.keys(base.settings.tensesEnabled)) {
          out.settings.tensesEnabled[t] = !!s.tensesEnabled[t];
        }
      }
      if (typeof s.tensesIrregularOnly === 'boolean') out.settings.tensesIrregularOnly = s.tensesIrregularOnly;
      const numberRange = normalizeNumberRange(s.numbersMin ?? base.settings.numbersMin, s.numbersMax ?? base.settings.numbersMax);
      out.settings.numbersMin = numberRange.min;
      out.settings.numbersMax = numberRange.max;
      if (typeof s.numbersRequireTyping === 'boolean') out.settings.numbersRequireTyping = s.numbersRequireTyping;
      if (typeof s.numbersSequential === 'boolean') out.settings.numbersSequential = s.numbersSequential;
      if (s.vocabMode === 'uniform' || s.vocabMode === 'weighted') out.settings.vocabMode = s.vocabMode;
      if (typeof s.prioritizeWeakQuestions === 'boolean') out.settings.prioritizeWeakQuestions = s.prioritizeWeakQuestions;
      if (typeof s.masterAfterTwoPerfect === 'boolean') out.settings.masterAfterTwoPerfect = s.masterAfterTwoPerfect;
      if (s.testForReviewMode === 'easy' || s.testForReviewMode === 'hard') out.settings.testForReviewMode = s.testForReviewMode;
      if (typeof s.firstRunSeen === 'boolean') out.settings.firstRunSeen = s.firstRunSeen;
      if (typeof s.showKeyHintStrip === 'boolean') out.settings.showKeyHintStrip = s.showKeyHintStrip;
    }

    // Hidden questions/items
    const hiddenRaw = isPlainObject(raw.hiddenItems) ? raw.hiddenItems : raw.hiddenQuestions;
    if (isPlainObject(hiddenRaw)) {
      out.hiddenItems = {};
      for (const [k, v] of Object.entries(hiddenRaw)) {
        if (typeof k === 'string' && v) out.hiddenItems[k] = true;
      }
    }
    out.hiddenQuestions = { ...out.hiddenItems };

    if (isPlainObject(raw.itemScores)) {
      out.itemScores = {};
      for (const [k, v] of Object.entries(raw.itemScores)) {
        const n = Number(v);
        if (typeof k === 'string' && Number.isFinite(n)) out.itemScores[k] = Math.max(0, Math.min(5, Math.round(n)));
      }
    }

    if (isPlainObject(raw.finalProgress)) {
      const progress=raw.finalProgress;
      out.finalProgress.clock=Math.max(0,Math.min(1000000000,Math.floor(Number(progress.clock)||0)));
      if (isPlainObject(progress.items)) for (const [id,item] of Object.entries(progress.items).slice(0,10000)) {
        if (!id.startsWith('final-') || !isPlainObject(item)) continue;
        out.finalProgress.items[id.slice(0,160)]={
          streak:Math.max(0,Math.min(2,Math.floor(Number(item.streak)||0))),
          due:Math.max(0,Math.min(1000000060,Math.floor(Number(item.due)||0))),
          missed:!!item.missed
        };
      }
    }

    if (isPlainObject(raw.answerHistory)) {
      out.answerHistory = {};
      for (const [id, history] of Object.entries(raw.answerHistory)) {
        if (!isPlainObject(history)) continue;
        out.answerHistory[id] = {
          recent: Array.isArray(history.recent) ? history.recent.filter(x => typeof x === 'string').slice(-8) : [],
          answers: isPlainObject(history.answers) ? history.answers : {}
        };
      }
    }

    if (isPlainObject(raw.moduleChoices)) {
      const p = Number(raw.moduleChoices.practiceMix);
      if (Number.isFinite(p)) out.moduleChoices.practiceMix = Math.max(0, Math.min(100, Math.round(p)));
      if (typeof raw.moduleChoices.showKeyHintStrip === 'boolean') out.moduleChoices.showKeyHintStrip = raw.moduleChoices.showKeyHintStrip;
      if (raw.moduleChoices.newModulesAnswerMode === 'spelling' || raw.moduleChoices.newModulesAnswerMode === 'mixed') {
        out.moduleChoices.newModulesAnswerMode = raw.moduleChoices.newModulesAnswerMode;
      }
      if (['mixed', 'vocabulary', 'comprehension'].includes(raw.moduleChoices.elSolYLunaContentMode)) out.moduleChoices.elSolYLunaContentMode = raw.moduleChoices.elSolYLunaContentMode;
    }

    // Checksum + stats (optional)
    if (typeof raw.vocabChecksum === 'string') out.vocabChecksum = raw.vocabChecksum;

    if (isPlainObject(raw.userStats)) {
      out.userStats = {};
      for (const [id, st] of Object.entries(raw.userStats)) {
        if (!isPlainObject(st)) continue;
        const attempts = Number.isFinite(st.attempts) ? st.attempts : parseInt(st.attempts, 10);
        const correct = Number.isFinite(st.correct) ? st.correct : parseInt(st.correct, 10);
        out.userStats[id] = {
          attempts: Number.isFinite(attempts) ? attempts : 0,
          correct: Number.isFinite(correct) ? correct : 0
        };
      }
    }

    if (typeof raw.profileId === 'string') out.profileId = raw.profileId.slice(0, 120);
    if (raw.lastLevel === 'spanish1' || raw.lastLevel === 'spanish2') out.lastLevel = raw.lastLevel;
    if (typeof raw.lastModule === 'string' && raw.lastModule.length <= 80) out.lastModule = raw.lastModule;
    if (Number(raw.analyticsVersion) === ANALYTICS_VERSION && Array.isArray(raw.practiceSessions)) {
      out.practiceSessions = raw.practiceSessions.slice(-50).map((session) => ({
        id: String(session?.id || '').slice(0, 80),
        level: session?.level === 'spanish2' ? 'spanish2' : 'spanish1',
        startedAt: String(session?.startedAt || '').slice(0, 40),
        endedAt: String(session?.endedAt || '').slice(0, 40),
        durationSeconds: Math.max(0, Number(session?.durationSeconds) || 0),
        answered: Math.max(0, Number(session?.answered) || 0),
        correct: Math.max(0, Number(session?.correct) || 0),
        incorrect: Math.max(0, Number(session?.incorrect) || 0),
        bestStreak: Math.max(0, Number(session?.bestStreak) || 0),
        modules: Array.isArray(session?.modules) ? session.modules.map((m) => String(m).slice(0, 80)).slice(0, 30) : []
      })).filter((session) => session.id && session.startedAt);
    }
    if (isPlainObject(raw.activeSessionDrafts)) {
      out.activeSessionDrafts = {};
      for (const classId of ['spanish1a', 'spanish1b', 'spanish2']) {
        const draft = sanitizeSessionDraft(raw.activeSessionDrafts[classId], classId);
        if (draft) out.activeSessionDrafts[classId] = draft;
      }
    }
    if (Array.isArray(raw.pausedPracticeSessions)) {
      out.pausedPracticeSessions = raw.pausedPracticeSessions
        .map(draft => sanitizeSessionDraft(draft, draft?.session?.classId))
        .filter(Boolean)
        .slice(-20);
    }
    if (Number(raw.analyticsVersion) === ANALYTICS_VERSION && isPlainObject(raw.lifetimeStats)) {
      out.lifetimeStats = {
        answered: Math.max(0, Number(raw.lifetimeStats.answered) || 0),
        correct: Math.max(0, Number(raw.lifetimeStats.correct) || 0),
        currentStreak: Math.max(0, Number(raw.lifetimeStats.currentStreak) || 0),
        bestStreak: Math.max(0, Number(raw.lifetimeStats.bestStreak) || 0)
      };
    }

    // Analytics intentionally start fresh after the first implementation and
    // remain independent from older per-item learning statistics.
    if (Number(raw.analyticsVersion) !== ANALYTICS_VERSION) {
      out.analyticsVersion = ANALYTICS_VERSION;
      out.practiceSessions = [];
      out.lifetimeStats = { answered: 0, correct: 0, currentStreak: 0, bestStreak: 0 };
    }

    return out;
  }

  let memoryState = defaultState();
  let storageBlocked = false;

  function getState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return sanitizeState(JSON.parse(raw));
      const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacy) return sanitizeState(JSON.parse(legacy));
      return defaultState();
    } catch (err) {
      storageBlocked = true;
      console.warn('Failed to load state; using memory fallback.', err);
      return sanitizeState(memoryState);
    }
  }

  function saveState(state) {
    try {
      const payload = { ...state, hiddenItems: state.hiddenItems || state.hiddenQuestions || {} };
      payload.hiddenQuestions = { ...payload.hiddenItems };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      memoryState = sanitizeState(payload);
      storageBlocked = false;
    } catch (err) {
      storageBlocked = true;
      memoryState = sanitizeState(state);
      console.error('Failed to save state; using memory fallback:', err);
    }
  }

  function createProfileId() {
    if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
    return `profile-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function readProfileId() {
    try {
      const stored = localStorage.getItem('claro_profile_id');
      if (stored) return stored;
    } catch (_) {}
    try {
      const cookie = document.cookie.split('; ').find((part) => part.startsWith(`${PROFILE_COOKIE_KEY}=`));
      if (cookie) return decodeURIComponent(cookie.slice(PROFILE_COOKIE_KEY.length + 1));
    } catch (_) {}
    return '';
  }

  function persistProfileId(profileId) {
    try { localStorage.setItem('claro_profile_id', profileId); } catch (_) {}
    try { document.cookie = `${PROFILE_COOKIE_KEY}=${encodeURIComponent(profileId)}; max-age=31536000; path=/; SameSite=Lax`; } catch (_) {}
  }

  function readLastViewCookie() {
    try {
      const part = document.cookie.split('; ').find((item) => item.startsWith('claro_last_view='));
      return part ? JSON.parse(decodeURIComponent(part.slice('claro_last_view='.length))) : null;
    } catch (_) { return null; }
  }

  function persistLastView(view) {
    try {
      document.cookie = `claro_last_view=${encodeURIComponent(JSON.stringify(view))}; max-age=31536000; path=/; SameSite=Lax`;
    } catch (_) {}
  }

  // --------------------------------------------
  // Pools for modules (finite IDs for hiding)
  // --------------------------------------------
  const COMMAND_VERBS = [
    // regular-ish
    'hablar','comer','vivir','mirar','escuchar','leer','correr','vender','llegar','buscar','trabajar',
    'caminar','estudiar','aprender','abrir','escribir','beber','compartir','preguntar','explicar','practicar',
    // irregular/common
    'tener','venir','decir','hacer','poner','salir','ir','ser','estar','dar','saber','traer','pedir','dormir'
  ];

  const DIRECT_OBJECT_PRONOUNS = ['lo','la','los','las','me','te','nos'];

  const REFLEXIVE_VERBS = [
    'llamarse','levantarse','acostarse','ducharse','peinarse','lavarse','vestirse','sentirse','ponerse','irse','despertarse',
    'maquillarse','afeitarse','prepararse','cepillarse','quitarse','sentarse','dormirse','divertirse','bañarse','secarse',
    'relajarse','reunirse','enojarse','quedarse','moverse'
  ];

  const TENSE_VERBS = [
    // Mix of common regular + irregular (engine supports these)
    'hablar','comer','vivir',
    'ser','estar','ir',
    'tener','venir','decir','hacer','poner','poder','saber','ver','dar','salir','traer','querer',
    'andar','caber','haber','conducir','traducir','producir','conocer','caer','oír','leer',
    'llegar','buscar','jugar','dormir','pedir','sentir','preferir','repetir','servir','vestir',
    'pensar','empezar','acostar','despertar','seguir'
  ];

  // Spanish 2 Honors summer-prep content from the supplied summer assignment.
  const SUMMER_TIME_WORDS_POOL = [
    ['ayer','yesterday'], ['anoche','last night'], ['la semana pasada','last week'], ['el mes pasado','last month'],
    ['esta mañana','this morning'], ['siempre','always'], ['casi siempre','almost always'], ['normalmente','normally'],
    ['de vez en cuando','every now and then'], ['frecuentemente','frequently'], ['el verano pasado','last summer'],
    ['cuando era un niño','when I was a kid'], ['cuando tenía quince años','when I was 15 years old'], ['cuando vivía en…','when I lived in…'],
    ['anteayer','the day before yesterday'], ['anteanoche','the night before last'], ['hace tres días','three days ago'],
    ['por lo general','normally, generally'], ['era costumbre que…','it was normal for…'], ['ayer por la tarde','yesterday afternoon'],
    ['una vez','one time'], ['el otro día','the other day'], ['en febrero','in February'], ['por fin','finally'],
    ['un día por mes','one day per month'], ['constantemente','constantly'], ['todos los días','every day'],
    ['cada día','each day'], ['de costumbre','normally'], ['a menudo','often'], ['a veces','sometimes'],
    ['con frecuencia','frequently'], ['de repente','all of a sudden']
  ].map(([sp, en], index) => ({ id: `summer-time-${index + 1}`, sp, en }));

  const SUMMER_PRETERITE_VERBS = ['hablar','comer','vivir','trabajar','estudiar','beber','escribir','mirar','correr','vender'];
  const SUMMER_IMPERFECT_VERBS = ['hablar','comer','vivir','trabajar','estudiar','beber','escribir','mirar','correr','vender'];
  const SUMMER_IRREGULAR_VERBS = [
    ['saber','to know / find out'], ['tener','to have'], ['estar','to be'], ['dar','to give'], ['ver','to see'],
    ['poder','to be able to'], ['ser','to be'], ['ir','to go'], ['decir','to say / tell'], ['querer','to want / love'],
    ['hacer','to do / make'], ['venir','to come'], ['traer','to bring'], ['leer','to read'], ['oír','to hear'],
    ['sacar','to take out'], ['llegar','to arrive'], ['comenzar','to start']
  ];

  function buildSummerConjugationPool(prefix, verbs, tense) {
    return verbs.flatMap((verb) => PERSONS.map((person) => ({
      id: `${prefix}-${verb}-${person.code}`,
      verb,
      person: person.code,
      tense
    })));
  }

  const SUMMER_PRETERITE_POOL = buildSummerConjugationPool('summer-preterite', SUMMER_PRETERITE_VERBS, 'preterite');
  const SUMMER_IMPERFECT_POOL = buildSummerConjugationPool('summer-imperfect', SUMMER_IMPERFECT_VERBS, 'imperfect');
  const SUMMER_IRREGULAR_PRETERITE_POOL = SUMMER_IRREGULAR_VERBS.flatMap(([verb, en]) => PERSONS.map((person) => ({
    id: `summer-irregular-${verb}-${person.code}`,
    verb,
    en,
    person: person.code,
    tense: 'preterite'
  }))).concat(
    ['poder', 'querer'].flatMap((verb) => PERSONS.map((person) => ({
      id: `summer-irregular-no-${verb}-${person.code}`,
      verb,
      displayVerb: `no ${verb}`,
      prefix: 'no ',
      en: `not to ${verb === 'poder' ? 'be able to' : 'want'}`,
      person: person.code,
      tense: 'preterite'
    })))
  );
  const SUMMER_IRREGULAR_IMPERFECT_POOL = buildSummerConjugationPool('summer-irregular-imperfect', ['ser', 'ir', 'ver'], 'imperfect');

  // Spanish 2 Honors content stays isolated from Spanish 1 and the existing
  // Summer Prep modules, but uses the same hidden-item and scoring framework.
  const ORDINALS = [
    [1, 'primero', 'primera', 'first'], [2, 'segundo', 'segunda', 'second'],
    [3, 'tercero', 'tercera', 'third'], [4, 'cuarto', 'cuarta', 'fourth'],
    [5, 'quinto', 'quinta', 'fifth'], [6, 'sexto', 'sexta', 'sixth'],
    [7, 'séptimo', 'séptima', 'seventh'], [8, 'octavo', 'octava', 'eighth'],
    [9, 'noveno', 'novena', 'ninth'], [10, 'décimo', 'décima', 'tenth']
  ];
  const ORDINAL_EN = { first: ['first'], second: ['second'], third: ['third'], fourth: ['fourth'], fifth: ['fifth'], sixth: ['sixth'], seventh: ['seventh'], eighth: ['eighth', '8th'], ninth: ['ninth'], tenth: ['tenth'] };
  const ORDINAL_POOL = ORDINALS.flatMap(([number, masc, fem, en]) => [
    { id: `ordinal-en-${number}`, prompt: `Translate <strong>“${en}”</strong> into Spanish.`, expectedDisplay: masc, acceptable: [masc, fem], explanation: 'With no noun, the masculine form is the default. A feminine form is also accepted when appropriate.' },
    { id: `ordinal-number-${number}`, prompt: `Translate <strong>“${number}th”</strong> into Spanish.`, expectedDisplay: masc, acceptable: [masc, fem] },
    { id: `ordinal-context-f-${number}`, prompt: `Translate <strong>“the ${en} page”</strong>. Complete: <strong>la ___ página</strong>`, expectedDisplay: fem, acceptable: [fem], explanation: 'La página is feminine, so the ordinal must be feminine.' },
    { id: `ordinal-context-m-${number}`, prompt: `Translate <strong>“the ${en} chapter”</strong>. Complete: <strong>el ___ capítulo</strong>`, expectedDisplay: number === 1 ? 'primer' : number === 3 ? 'tercer' : masc, acceptable: [number === 1 ? 'primer' : number === 3 ? 'tercer' : masc], explanation: number === 1 || number === 3 ? 'Primero becomes primer and tercero becomes tercer before a masculine singular noun.' : 'El capítulo is masculine, so the ordinal must be masculine.' }
  ]);
  const HONORS_TIME_WORDS = [
    ['ayer', ['yesterday']], ['anoche', ['last night']], ['la semana pasada', ['last week']], ['el mes pasado', ['last month']],
    ['esta mañana', ['this morning']], ['siempre', ['always']], ['casi siempre', ['almost always']], ['normalmente', ['normally', 'usually']],
    ['de vez en cuando', ['every now and then', 'from time to time']], ['frecuentemente', ['frequently', 'often']], ['el verano pasado', ['last summer']],
    ['cuando era un niño', ['when I was a kid', 'when I was a child']], ['cuando tenía quince años', ['when I was 15 years old', 'when I was fifteen years old']],
    ['cuando vivía en…', ['when I lived in']], ['anteayer', ['the day before yesterday']], ['anteanoche', ['the night before last']],
    ['hace tres días', ['three days ago']], ['por lo general', ['normally', 'generally']], ['era costumbre que…', ['it was customary for', 'it was normal for']],
    ['ayer por la tarde', ['yesterday afternoon']], ['ayer por la noche', ['yesterday evening', 'last night']], ['ayer por la mañana', ['yesterday morning']],
    ['una vez', ['once', 'one time']], ['el otro día', ['the other day']], ['en febrero', ['in February']], ['por fin', ['finally']],
    ['un día por mes', ['one day per month']], ['constantemente', ['constantly']], ['todos los días', ['every day']], ['cada día', ['every day', 'each day']],
    ['de costumbre', ['normally', 'as usual']], ['a menudo', ['often']], ['a veces', ['sometimes']], ['con frecuencia', ['frequently', 'often']],
    ['de repente', ['suddenly', 'all of a sudden']]
  ].map(([sp, en], index) => ({ id: `honors-time-${index + 1}`, sp, en }));
  const HONORS_PERSONS_BY_CODE = Object.fromEntries(HONORS_PERSONS.map((person) => [person.code, person]));
  const HONORS_PRETERITE_VERBS = ['hablar','estudiar','trabajar','caminar','mirar','bailar','comprar','comer','beber','aprender','correr','vender','vivir','escribir','recibir','decidir','abrir','asistir'];
  const HONORS_IMPERFECT_VERBS = [...HONORS_PRETERITE_VERBS];
  const HONORS_CHOICE_POOL = [
    ['Cuando era niño, ___ al parque todos los días.', 'caminar', '1s', 'imperfect', 'habitual past action'],
    ['Ayer ___ mi tarea después de cenar.', 'terminar', '1s', 'preterite', 'completed action with ayer'],
    ['Mientras estudiábamos, ___ la música.', 'escuchar', '1p', 'imperfect', 'background action'],
    ['De repente, ___ la puerta.', 'abrir', '3s', 'preterite', 'sudden completed action'],
    ['El verano pasado ___ en México.', 'vivir', '1p', 'preterite', 'completed time period'],
    ['Normalmente ___ a las siete.', 'trabajar', '1s', 'imperfect', 'habitual action']
  ].map(([sentence, verb, person, tense, clue], index) => ({ id: `honors-choice-${index + 1}`, sentence, verb, person, tense, clue }));

  // El Sol y La Luna quiz prep: questions are sourced from the supplied class
  // packet. Stable IDs keep progress and hidden-item state consistent.
  const EL_SOL_Y_LA_LUNA_COMPREHENSION = [
    ['¿Qué es Teotihuacán?', 'La ciudad donde se reunieron los dioses.', ['Un templo junto al mar.', 'El hogar de Nanahuatzin.', 'Una montaña donde vivía el conejo.']],
    ['¿Cuál fue la gran tarea de los dioses?', 'Dar luz al mundo.', ['Construir una ciudad.', 'Encontrar un conejo.', 'Elegir al dios más rico.']],
    ['¿Quiénes son los dos personajes principales?', 'Tecuciztécatl y Nanahuatzin.', ['Quetzalcóatl y Tezcatlipoca.', 'El Sol y el conejo.', 'Dos dioses jóvenes sin nombre.'], ['Tecu y Nano.', 'Nano y Tecu.', 'Tecu y Nanahuatzin.', 'Tecuciztécatl y Nano.']],
    ['¿Quién entró en la hoguera primero?', 'Nanahuatzin.', ['Tecuciztécatl.', 'El dios del conejo.', 'Los dos entraron al mismo tiempo.'], ['Nano.', 'Nano', 'Nanahuatzin']],
    ['¿Quién entró en la hoguera segundo?', 'Tecuciztécatl.', ['Nanahuatzin.', 'El dios más viejo.', 'Ningún otro dios entró.'], ['Tecu.', 'Tecu', 'Tecuciztecatl']],
    ['¿Quién era el viejito humilde?', 'Nanahuatzin.', ['Tecuciztécatl.', 'El dios que lanzó el conejo.', 'El dios del fuego.'], ['Nano.', 'Nano', 'Nanahuatzin']],
    ['¿Quién era el dios arrogante que se burlaba de otros?', 'Tecuciztécatl.', ['Nanahuatzin.', 'El dios del conejo.', 'Un joven de Teotihuacán.'], ['Tecu.', 'Tecu', 'Tecuciztecatl']],
    ['¿Quién dijo primero que estaba dispuesto a echarse al fuego?', 'Tecuciztécatl.', ['Nanahuatzin.', 'El dios del Sol.', 'Todos los dioses a la vez.'], ['Tecu.', 'Tecu', 'Tecuciztecatl']],
    ['¿Quién entró en la hoguera después de intentarlo cuatro veces?', 'Tecuciztécatl.', ['Nanahuatzin.', 'El dios que lanzó el conejo.', 'Ninguno de los dos.'], ['Tecu.', 'Tecu', 'Tecuciztecatl']],
    ['¿Qué pasó cuando Nanahuatzin entró en la hoguera?', 'Se convirtió en el Sol.', ['Se convirtió en la Luna.', 'La hoguera se apagó.', 'Se convirtió en un conejo.']],
    ['¿Qué dios es representado por la Luna?', 'Tecuciztécatl.', ['Nanahuatzin.', 'El dios del fuego.', 'El dios que organizó la ceremonia.'], ['Tecu.', 'Tecu', 'Tecuciztecatl']],
    ['¿Por qué un dios lanzó un conejo hacia la Luna?', 'Para hacerla menos brillante que el Sol.', ['Para ayudarla a entrar en la hoguera.', 'Para convertirla en el Sol.', 'Para alimentar a los dioses.']],
    ['¿Qué quedó visible en la Luna después de que lanzaron el conejo?', 'Las huellas del conejo.', ['Una hoguera.', 'La ciudad de Teotihuacán.', 'Las manos de Nanahuatzin.']],
    ['¿Por qué no querían dos luces iguales?', 'El Sol y la Luna debían tener diferente brillo.', ['Los dioses necesitaban cuatro luces.', 'La Luna tenía que desaparecer.', 'La hoguera no podía producir luz.']],
    ['¿Cuántos dioses necesitaban sacrificarse para dar luz al mundo?', 'Dos dioses.', ['Un dios.', 'Cuatro dioses.', 'Todos los dioses.']],
    ['¿Quién recibió las felicitaciones mayores?', 'Nanahuatzin.', ['Tecuciztécatl.', 'El dios que lanzó el conejo.', 'Los dos recibieron las mismas.']],
    ['¿Dónde discutían y se movían los dioses?', 'En Teotihuacán.', ['En la Luna.', 'En una casa de algodón.', 'En el mar.']],
    ['¿Qué hizo Tecuciztécatl cuando llegó el momento de entrar?', 'Se acercó a la hoguera, pero retrocedió cuatro veces.', ['Entró de inmediato sin dudar.', 'Apagó el fuego.', 'Lanzó un conejo a Nanahuatzin.']],
    ['¿Qué hicieron los dioses durante la semana de preparación?', 'Esperaron y se prepararon para la ceremonia.', ['Entraron todos en el fuego.', 'Se fueron de Teotihuacán.', 'Construyeron la Luna.']],
    ['¿Qué idea central enseña la historia?', 'El valor y la humildad de Nanahuatzin dieron luz al mundo.', ['La riqueza siempre da más valor.', 'El conejo creó el Sol.', 'Los dioses no necesitaban luz.']]
  ].map(([prompt, answer, distractors, acceptedAnswers = []], index) => ({ id: `sol-luna-comp-${String(index + 1).padStart(2, '0')}`, prompt, answer, distractors, acceptedAnswers, category: 'comprehension' }));

  const EL_SOL_Y_LA_LUNA_VOCAB = [
    ['el cuerpo', 'body'], ['celestial', 'celestial; heavenly'], ['las huellas', 'footprints; tracks'], ['un salón', 'a hall; a room'], ['un zorro', 'a fox'],
    ['dar luz', 'to give light'], ['costar la vida', 'to cost a life'], ['echarse', 'to throw oneself; to jump in'], ['la hoguera', 'bonfire'], ['los jóvenes', 'young people'],
    ['el dios', 'god'], ['felicitar', 'to congratulate'], ['había', 'there was; there were (imperfect)'], ['hubo', 'there was; there were (preterite event)'], ['habría', 'there would be (conditional)'],
    ['burlarse', 'to make fun of someone'], ['tan valiente como', 'as brave as'], ['atreverse', 'to dare'], ['ofrecer', 'to offer; yo ofrezco = I offer', ['ofrecer', 'yo ofrezco', 'ofrezco']], ['discutir', 'to discuss; to argue'],
    ['entre sí', 'among themselves'], ['dijeron', 'they said (ellos/ellas, preterite)', ['dijeron']], ['quisieron', 'they wanted (ellos/ellas, preterite)', ['quisieron']], ['se había levantado', 'he/she had gotten up (past perfect)', ['se había levantado']], ['los viejitos', 'the little old people; the elderly'],
    ['gritar', 'to shout; to yell'], ['pedir', 'to ask for; él/ella pide (present), él/ella pidió (preterite), que él/ella pida (present subjunctive), si él/ella pidiera (imperfect subjunctive), pidiendo (gerund)', ['pedir', 'pide', 'pidió', 'pida', 'pidiera', 'pidiendo']], ['la mano', 'hand'], ['lo que', 'what; that which'], ['quedar', 'to remain; to be left; queda = it remains (present)', ['quedar', 'queda']],
    ['dar', 'to give; dadas = given (feminine plural)', ['dar', 'dadas']], ['ponerse', 'to put on; to become; se pusieron = they put on/became (preterite)', ['ponerse', 'se pusieron', 'se pusieron a']], ['mayores', 'older; bigger'], ['menores', 'younger; smaller'], ['el algodón', 'cotton'],
    ['el oro', 'gold'], ['la plata', 'silver'], ['el fuego', 'fire'], ['acercarse', 'to approach; se acercó = he/she approached (preterite)', ['acercarse', 'se acercó']], ['encender', 'to light; to ignite'],
    ['retirarse', 'to withdraw; se retiró = he/she withdrew (preterite)', ['retirarse', 'se retiró']], ['tratar de entrar', 'to try to enter; trató de entrar = he/she tried (preterite)', ['tratar de entrar', 'trató de entrar']], ['hacia', 'toward'], ['acostarse', 'to lie down; se acostó = he/she lay down (preterite)', ['acostarse', 'se acostó']],
    ['tranquilamente', 'calmly; in a calm manner'], ['tocarle a uno', 'for it to be someone’s turn; le tocó a Tecuciztécatl = it was Tecu’s turn', ['tocarle a uno', 'le tocó a Tecuciztécatl']], ['tener vergüenza', 'to feel ashamed; tenía vergüenza = he/she felt ashamed (imperfect)', ['tener vergüenza', 'tenía vergüenza']], ['esperar', 'to wait; esperaron = they waited (preterite)', ['esperar', 'esperaron']], ['no había fuego', 'there was no fire (imperfect)'],
    ['las luces', 'the lights'], ['obscurecer', 'to darken'], ['agarrar', 'to grab; agarró = he/she grabbed (preterite)', ['agarrar', 'agarró']], ['un conejo', 'a rabbit; conejito = little rabbit; liebre = hare', ['un conejo', 'conejo', 'un conejito', 'conejito', 'una liebre', 'liebre']], ['arrojar', 'to throw; arrojó = he/she threw (preterite)', ['arrojar', 'arrojó']],
    ['tirar', 'to throw; listed synonyms lanzar and aventar', ['tirar', 'lanzar', 'aventar']], ['pegar', 'to hit/stick; pegándole = hitting/sticking it (gerund)', ['pegar', 'pegándole']], ['fijarse', 'to notice; se fija = he/she notices (present)', ['fijarse', 'se fija']]
  ].map(([term, answer, forms = [term]], index, all) => {
    const wrong = all.filter(([spanish]) => spanish !== term).map(([spanish]) => spanish);
    const offset = (index * 7) % wrong.length;
    const acceptedAnswers = [...new Set([term, ...forms, ...(['el cuerpo','un salón','un zorro','la hoguera','el dios','la mano','el algodón','el oro','la plata','el fuego','un conejo','los jóvenes','los viejitos','las luces'].includes(term) ? [term.replace(/^(?:el|la|los|las|un|una)\s+/i, '')] : [])])];
    return { id: `sol-luna-vocab-es-${String(index + 1).padStart(2, '0')}`, prompt: `Translate into Spanish: <strong>${answer}</strong>`, answer: term, acceptedAnswers, distractors: [wrong[offset], wrong[(offset + 1) % wrong.length], wrong[(offset + 2) % wrong.length]], category: 'vocabulary' };
  });
  const EL_SOL_Y_LA_LUNA_POOL = [...EL_SOL_Y_LA_LUNA_COMPREHENSION, ...EL_SOL_Y_LA_LUNA_VOCAB];
  function getElSolYLunaPool(mode = 'mixed') {
    return mode === 'vocabulary' ? EL_SOL_Y_LA_LUNA_VOCAB : mode === 'comprehension' ? EL_SOL_Y_LA_LUNA_COMPREHENSION : EL_SOL_Y_LA_LUNA_POOL;
  }

  function generateElSolYLunaQuestion(app) {
    const mode = app.state.moduleChoices?.elSolYLunaContentMode || 'mixed';
    return generateGuadalupeComprehension(app, 'el_sol_y_la_luna_quiz', getElSolYLunaPool(mode));
  }

  // Guadalupe story vocabulary. Every row is intentionally its own card,
  // including pairs whose English meanings overlap but whose Spanish form or
  // word order carries a different meaning.
  const GUADALUPE_VOCAB_POOL = [
    ['a plena vista', 'in plain sight'], ['por encima', 'above; on top of', null, ['encima de', 'sobre']],
    ['una capilla', 'a shrine; an altar; a chapel', null, ['un santuario', 'un altar']], ['el mismo sitio', 'the same place; the same site', 'Same = the identical place.'],
    ['el sitio mismo', 'the place itself', 'Mismo follows the noun to emphasize the place itself.'],
    ['le traigo', 'I will bring you; I will bring him/her', null, ['te lo traeré', 'se lo traeré', 'voy a traerte', 'voy a traerle']], ['la prueba', 'evidence; proof; test; quiz', null, ['la evidencia', 'el examen', 'el cuestionario']],
    ['su tilma', 'his/her blanket; his/her poncho', null, ['su manta', 'su poncho']], ['un ramo (de flores)', 'a bouquet (of flowers)', null, ['un ramo', 'un ramo de flores']],
    ['nopales, cactos', 'cactus; cacti', null, ['nopal', 'nopales', 'cacto', 'cactos', 'cactus']], ['sólo, solamente', 'only', null, ['sólo', 'solo', 'solamente']],
    ['la sorpresa', 'surprise; astonishment'], ['cuidar', 'to take care of'], ['los pies', 'feet'],
    ['crecer', 'to grow; to grow up'], ['coger', 'to pick; to take', null, ['recoger', 'tomar']], ['la bendición', 'blessing; benediction; closing prayer', null, ['la bendición', 'la oración final']],
    ['siguiente', 'next; following'], ['morirse', 'to die', 'Infinitive/reflexive form: to die.'],
    ['se murió', 'he/she died', 'Completed past event: he/she died.'], ['el cura', 'priest'],
    ['supo', 'he/she found out; learned', null, ['se enteró', 'descubrió']], ['confundido', 'confused'],
    ['gran', 'great (before a singular noun)', 'Gran is the shortened form before a singular noun.'],
    ['grande', 'big; large', 'Grande means big/large; before a singular noun it is not shortened here.'],
    ['un gran hombre', 'a great man', 'Gran describes the man as great.'],
    ['un hombre grande', 'a big man', 'Grande describes the man as big/large.'],
    ['mal hombre', 'bad man', 'Mal comes before the noun: a bad man.'],
    ['hombre malo', 'bad man', 'Malo follows the noun and emphasizes bad character.'],
    ['un día', 'one day'], ['un buen hombre', 'a good man'], ['le contó', 'he/she told him/her'],
    ['edificar', 'to edify; to construct; to build', null, ['construir', 'levantar']], ['el obispo', 'bishop; priest', null, ['el sacerdote']], ['dile', 'tell him/her', null, ['dile a él', 'dile a ella']],
    ['ve', 'go!', 'The command ve means go!'], ['que vayas', 'Go!; that you go', 'Subjunctive form in a phrase: that you go.'],
    ['humilde', 'humble'], ['pedir', 'to ask for; to order'], ['no tengas miedo', "don't be afraid", null, ['no te asustes', 'no tengas temor']],
    ['ni que decir', 'even what to say'], ['no sabía ni qué decir', 'I did not even know what to say'], ['el sendero', 'trail; path'], ['una parada', 'a stop'],
    ['una nube', 'a cloud'], ['pobre indio', 'poor Indian; unfortunate Indian', 'Pobre before the noun means unfortunate or poor in a sympathetic sense.'],
    ['indio pobre', 'poor Indian; an Indian who is poor ($)', 'Pobre after the noun describes economic condition.'],
    ['desde', 'from; since'], ['una basílica', 'a basilica'], ['la gente', 'people (singular)'], ['la santa patrona', 'patron saint'],
    ['la Virgen', 'the Virgin'], ['la aparición', 'the apparition; appearance']
  ].map(([sp, en, explanation, variants], index) => ({ id: `guadalupe-${index + 1}`, sp, en, explanation, variants:variants || [] }));

  const GUADALUPE_SPANISH_DEFINITIONS = {
    'a plena vista':'En un lugar donde todos pueden verlo.', 'por encima':'En una posición más alta que otra cosa.',
    'una capilla':'Un lugar pequeño para rezar o celebrar servicios religiosos.', 'el mismo sitio':'Exactamente el lugar mencionado antes.',
    'el sitio mismo':'El lugar en sí, con énfasis en el lugar.', 'le traigo':'Voy a llevar algo a usted, a él o a ella.',
    'la prueba':'Evidencia que demuestra algo; también puede ser un examen o cuestionario.', 'su tilma':'La manta o el poncho tradicional que le pertenece.',
    'un ramo (de flores)':'Un conjunto de flores atadas o sostenidas juntas.', 'nopales, cactos':'Plantas con espinas que crecen en zonas secas.',
    'sólo, solamente':'Nada más; únicamente.', 'la sorpresa':'La emoción de descubrir algo inesperado.', 'cuidar':'Proteger o atender a alguien o algo.',
    'los pies':'Las partes del cuerpo que usamos para caminar.', 'crecer':'Aumentar de tamaño o desarrollarse al pasar el tiempo.',
    'coger':'Tomar algo con la mano; recoger algo.', 'la bendición':'Una oración o deseo de bienestar; también una oración final.',
    'siguiente':'Que viene después.', 'morirse':'Dejar de vivir.', 'se murió':'Dejó de vivir; falleció.', 'el cura':'Un sacerdote de la Iglesia católica.',
    'supo':'Se enteró de algo o lo descubrió.', 'confundido':'Que no entiende bien una situación.', 'gran':'Forma corta de grande antes de un sustantivo singular; significa excelente o importante.',
    'grande':'De tamaño considerable.', 'un gran hombre':'Un hombre excelente o admirable.', 'un hombre grande':'Un hombre de gran tamaño.',
    'mal hombre':'Un hombre malo; mal aparece antes del sustantivo.', 'hombre malo':'Un hombre de mal carácter; malo aparece después del sustantivo.',
    'un día':'En un día; en cierta ocasión.', 'un buen hombre':'Un hombre bondadoso.', 'le contó':'Le narró algo a él o a ella.',
    'edificar':'Construir un edificio o una estructura.', 'el obispo':'Un líder religioso de alto rango; en el cuento, quien recibe a Juan Diego.',
    'dile':'Da el mensaje a él o a ella.', 've':'Forma de mandato de ir: dirígete a un lugar.', 'que vayas':'Que tú te dirijas a un lugar.',
    'humilde':'Modesto; que no presume de su importancia.', 'pedir':'Solicitar algo o hacer un pedido.', 'no tengas miedo':'No sientas temor.',
    'ni que decir':'Ni siquiera saber qué decir.', 'no sabía ni qué decir':'No sabía qué palabras usar; no tenía nada que decir.',
    'el sendero':'Un camino estrecho para caminar.', 'una parada':'El acto o lugar donde alguien se detiene.', 'una nube':'Una masa visible de gotas de agua en el cielo.',
    'pobre indio':'Un hombre indígena desafortunado o digno de compasión.', 'indio pobre':'Un hombre indígena que tiene poco dinero.',
    'desde':'A partir de un momento o lugar.', 'una basílica':'Una iglesia grande e importante.', 'la gente':'Las personas; este sustantivo se usa en singular.',
    'la santa patrona':'La santa que protege o representa a un lugar.', 'la Virgen':'María, la madre de Jesús.', 'la aparición':'La visión o manifestación inesperada de alguien o algo.'
  };

  const GUADALUPE_STORY_EASY = [
    ['¿En qué mes comienza el cuento de Juan Diego?', 'En diciembre.', ['En junio.', 'En marzo.', 'En agosto.']],
    ['¿Adónde caminaba Juan Diego?', 'Hacia la ciudad.', ['Hacia una basílica en la capital.', 'Hacia la casa del obispo.', 'Hacia el pueblo de su tío.']],
    ['¿Qué oyó Juan Diego de repente?', 'Música divina.', ['La voz del cura.', 'A la gente de la ciudad.', 'El sonido de las campanas.']],
    ['¿Qué olió Juan Diego?', 'Un perfume más fragante.', ['El olor de los nopales.', 'El olor del pan.', 'El perfume del obispo.']],
    ['¿Dónde vio a la mujer?', 'En la colina de Tepeyac.', ['En la ciudad de México.', 'En la casa del cura.', 'En la basílica.']],
    ['¿Cómo estaba la mujer en el sendero?', 'Estaba parada delante de él.', ['Estaba caminando detrás de él.', 'Estaba sentada junto al obispo.', 'Estaba recogiendo nopales.']],
    ['¿Cómo responde Juan Diego cuando la Virgen le pregunta cómo puede ayudar?', 'Dice que es un indio pobre y humilde y le pregunta cómo puede ayudarla.', ['Dice que ya es obispo.', 'Dice que va a edificar una basílica en la ciudad.', 'Dice que llevará a su tío al sendero.']],
    ['¿Qué pidió la Virgen que edificara el obispo?', 'Una iglesia allí.', ['Una casa para Juan Diego.', 'Una parada en el sendero.', 'Una capilla en la capital.']],
    ['¿Qué necesitaba el tío de Juan Diego?', 'La bendición del cura.', ['Una tilma nueva.', 'Un ramo de cactos.', 'La prueba del obispo.']],
    ['¿Qué había en la colina al final del cuento?', 'Una pequeña capilla.', ['Una casa para el cura.', 'Un pueblo de cuatro millas.', 'Una iglesia en la capital.']]
  ].map(([prompt, answer, distractors], index) => ({ id:`guadalupe-easy-${index+1}`, prompt, answer, distractors }));

  const GUADALUPE_STORY_HARD = [
    ['¿Por qué Juan Diego le pide ayuda a la Virgen?', 'Porque no sabe qué hacer y quiere servir a la Santa Madre.', ['Porque quiere ser obispo.', 'Porque el cura le pidió que buscara una tilma.', 'Porque quiere ir a la capital.']],
    ['¿Qué demuestra que la primera visita de Juan Diego no convenció al obispo?', 'El obispo no creyó su cuento y pidió una prueba.', ['El obispo le dio una bendición.', 'El obispo fue a llamar al cura.', 'El obispo recogió rosas en la colina.']],
    ['¿Qué encontró Juan Diego al llegar a casa?', 'Su tío estaba muy enfermo y quería la bendición del cura.', ['El cura estaba esperando con rosas.', 'El obispo había edificado una iglesia.', 'La Virgen estaba en su casa.']],
    ['¿Por qué Juan Diego tomó otro camino a la mañana siguiente?', 'Iba a llamar al cura para su tío enfermo.', ['Quería evitar volver a ver al obispo.', 'Buscaba una basílica.', 'Quería recoger nopales para la Virgen.']],
    ['¿Qué le aseguró la Virgen acerca de su tío?', 'Que desde ese momento estaría perfectamente bien.', ['Que el obispo le daría una prueba.', 'Que tenía que ir a la capital.', 'Que necesitaba una nueva tilma.']],
    ['¿Qué pidió la Virgen que hiciera Juan Diego con las rosas?', 'Que las recogiera y las llevara al obispo.', ['Que las llevara al cura para la bendición.', 'Que las pusiera encima de la capilla.', 'Que se las diera a su tío.']],
    ['¿Por qué era sorprendente encontrar rosas en esa región?', 'Allí sólo había cactos.', ['Allí sólo había capillas.', 'Era diciembre y no había colinas.', 'La gente no conocía las flores.']],
    ['¿Qué vio el obispo cuando Juan Diego abrió la tilma?', 'Cayeron las rosas y apareció el retrato de la Virgen.', ['Cayeron nopales y apareció una nube.', 'El ramo se quedó en el sendero.', 'La tilma estaba vacía.']],
    ['¿Por qué el obispo ya no necesitaba más prueba?', 'El retrato de la Virgen estaba pintado en la tilma.', ['Juan Diego le contó otra vez el cuento.', 'El cura confirmó que su tío estaba enfermo.', 'La gente construyó la capilla.']],
    ['¿Dónde se construyó la pequeña capilla?', 'En el mismo sitio donde Juan Diego cogió las rosas.', ['En la casa del cura.', 'En el lugar donde vivía el obispo.', 'En la capital de México.']]
  ].map(([prompt, answer, distractors], index) => ({ id:`guadalupe-hard-${index+1}`, prompt, answer, distractors }));

  const GROUP2_FORMS = {
    tener: ['tuve','tuviste','tuvo','tuvimos','tuvisteis','tuvieron'],
    estar: ['estuve','estuviste','estuvo','estuvimos','estuvisteis','estuvieron'],
    dar: ['di','diste','dio','dimos','disteis','dieron'],
    ver: ['vi','viste','vio','vimos','visteis','vieron'],
    poner: ['puse','pusiste','puso','pusimos','pusisteis','pusieron'],
    querer: ['quise','quisiste','quiso','quisimos','quisisteis','quisieron']
  };
  const GROUP2_PERSONS = ['yo','tú','él/ella','nosotros','vosotros','ellos/ellas'];
  const GROUP2_ITEMS = Object.entries(GROUP2_FORMS).flatMap(([verb, forms]) => forms.map((answer, i) => ({ id:`group2-${verb}-${i}`, verb, person:GROUP2_PERSONS[i], answer })));
  const TEST_FOR_REVIEW_GROUP1_FORMS = {
    saber:['supe','supiste','supo','supimos','supisteis','supieron'],
    poder:['pude','pudiste','pudo','pudimos','pudisteis','pudieron'],
    ser:['fui','fuiste','fue','fuimos','fuisteis','fueron'],
    ir:['fui','fuiste','fue','fuimos','fuisteis','fueron'],
    decir:['dije','dijiste','dijo','dijimos','dijisteis','dijeron'],
    hacer:['hice','hiciste','hizo','hicimos','hicisteis','hicieron']
  };
  const TEST_FOR_REVIEW_IMPERFECT_FORMS = {
    saber:['sabía','sabías','sabía','sabíamos','sabíais','sabían'], poder:['podía','podías','podía','podíamos','podíais','podían'],
    ser:['era','eras','era','éramos','erais','eran'], ir:['iba','ibas','iba','íbamos','ibais','iban'],
    decir:['decía','decías','decía','decíamos','decíais','decían'], hacer:['hacía','hacías','hacía','hacíamos','hacíais','hacían'],
    tener:['tenía','tenías','tenía','teníamos','teníais','tenían'], estar:['estaba','estabas','estaba','estábamos','estabais','estaban'],
    dar:['daba','dabas','daba','dábamos','dabais','daban'], ver:['veía','veías','veía','veíamos','veíais','veían'],
    poner:['ponía','ponías','ponía','poníamos','poníais','ponían'], querer:['quería','querías','quería','queríamos','queríais','querían']
  };
  const TEST_FOR_REVIEW_GROUP1_ITEMS = [
    ...Object.entries(TEST_FOR_REVIEW_GROUP1_FORMS).flatMap(([verb,forms])=>forms.map((answer,i)=>({id:`tfr-group1-${verb}-pret-${i}`,verb,person:GROUP2_PERSONS[i],answer,tense:'preterite'}))),
    ...Object.entries(TEST_FOR_REVIEW_IMPERFECT_FORMS).slice(0,6).flatMap(([verb,forms])=>forms.map((answer,i)=>({id:`tfr-group1-${verb}-imp-${i}`,verb,person:GROUP2_PERSONS[i],answer,tense:'imperfect'})))
  ];
  const TEST_FOR_REVIEW_GROUP2_ITEMS = [
    ...GROUP2_ITEMS.map(item=>({...item,tense:'preterite'})),
    ...Object.entries(TEST_FOR_REVIEW_IMPERFECT_FORMS).slice(6).flatMap(([verb,forms])=>forms.map((answer,i)=>({id:`tfr-group2-${verb}-imp-${i}`,verb,person:GROUP2_PERSONS[i],answer,tense:'imperfect'})))
  ];
  const TEST_FOR_REVIEW_MEANINGS = [
    {id:'tfr-meaning-saber-preterite',verb:'saber',person:'yo',tense:'preterite',context:'Supe la noticia anoche.',answer:'I found out the news last night.',wrong:'I knew the news last night.',wrong2:'I told the news last night.',explain:'Supe marks the moment of finding out; sabía means I knew / was aware.'},
    {id:'tfr-meaning-saber-imperfect',verb:'saber',person:'yo',tense:'imperfect',context:'Sabía la respuesta.',answer:'I knew the answer.',wrong:'I found out the answer.',wrong2:'I gave the answer.',explain:'Sabía describes knowledge that existed over time; supe means I found out.'},
    {id:'tfr-meaning-poder-pret',verb:'poder',person:'yo',tense:'preterite',context:'Pude terminar la tarea anoche.',answer:'I managed to finish the homework last night.',wrong:'I was able to finish the homework (ongoing ability).',wrong2:'I wanted to finish the homework last night.',explain:'Pude often emphasizes that the attempt succeeded; podía describes ability or possibility.'},
    {id:'tfr-meaning-querer-pret',verb:'querer',person:'él/ella',tense:'preterite',context:'Quiso salir temprano.',answer:'He/she wanted to leave early (at that point).',wrong:'He/she used to want to leave early.',wrong2:'He/she refused to leave early.',explain:'Quiso presents a specific desire or decision. No quiso often means refused.'},
    {id:'tfr-meaning-querer-try',verb:'querer',person:'yo',tense:'preterite',context:'Quise abrir la puerta, pero no pude.',answer:'I tried to open the door, but I could not.',wrong:'I used to want to open the door, but I could not.',wrong2:'I refused to open the door, but I could not.',explain:'Querer + infinitive in the preterite can mean “tried to”; the following clause shows the attempt did not succeed. Quise can also mean “wanted to,” depending on context.'},
    {id:'tfr-meaning-no-querer-pret',verb:'querer',person:'él/ella',tense:'preterite',context:'No quiso aceptar la invitación.',answer:'He/she refused to accept the invitation.',wrong:'He/she did not want to (as a continuing state).',wrong2:'He/she could not accept the invitation.',explain:'No quiso often means refused; no quería describes a continuing lack of desire.'},
    {id:'tfr-meaning-querer-imperfect',verb:'querer',person:'él/ella',tense:'imperfect',context:'Quería ir al parque.',answer:'He/she wanted to go to the park (over time).',wrong:'He/she refused to go to the park.',wrong2:'He/she managed to go to the park.',explain:'Quería describes an ongoing desire; no quiso often means refused.'},
    {id:'tfr-meaning-tener-imperfect',verb:'tener',person:'yo',tense:'imperfect',context:'Tenía tres años durante el viaje.',answer:'I was three years old during the trip.',wrong:'I turned three during the trip.',wrong2:'I received three years during the trip.',explain:'Tenía describes an ongoing age/state; tuve presents a bounded event or period.'},
    {id:'tfr-meaning-tener-pret',verb:'tener',person:'yo',tense:'preterite',context:'Tuve un resfriado por una semana.',answer:'I had a cold for one week (a completed period).',wrong:'I used to have a cold every week.',wrong2:'I was having a cold when something happened.',explain:'Tuve presents a bounded period of having something; tenía often describes an ongoing state or background.'},
    {id:'tfr-meaning-estar-pret',verb:'estar',person:'ella',tense:'preterite',context:'Estuvo enferma tres días.',answer:'She was sick for three days (a completed period).',wrong:'She used to be sick for three days.',wrong2:'She was being sick at that moment.',explain:'Estuvo presents a state over a completed period; estaba describes background or an ongoing state.'},
    {id:'tfr-meaning-ver-contrast',verb:'ver',person:'yo',tense:'preterite',context:'Vi la película anoche.',answer:'I watched/saw the movie last night (one completed viewing).',wrong:'I used to watch the movie every night.',wrong2:'I was watching the movie when…',explain:'Vi presents a completed viewing; veía can describe repeated viewing or an ongoing background action.'},
    {id:'tfr-meaning-dar-imp',verb:'dar',person:'yo',tense:'imperfect',context:'Daba un paseo cada tarde.',answer:'I used to take a walk every afternoon.',wrong:'I took one walk yesterday.',wrong2:'I gave a walk to someone.',explain:'Daba is a repeated/habitual action; di presents one completed event.'},
    {id:'tfr-meaning-ser-pret',verb:'ser',person:'yo',tense:'preterite',context:'Fui estudiante el año pasado.',answer:'I was a student last year.',wrong:'I went to be a student last year.',wrong2:'I used to be a student last year.',explain:'Fui is the preterite of both ser and ir; with a role or identity it means “I was.”'},
    {id:'tfr-meaning-ir-pret',verb:'ir',person:'yo',tense:'preterite',context:'Fui al parque ayer.',answer:'I went to the park yesterday.',wrong:'I was the park yesterday.',wrong2:'I used to go to the park yesterday.',explain:'Fui is also the preterite of ser. With a destination introduced by a, it is the ir form “I went.”'},
    {id:'tfr-meaning-dar-pret',verb:'dar',person:'él/ella',tense:'preterite',context:'El maestro dio una tarea difícil ayer.',answer:'The teacher gave a difficult assignment yesterday.',wrong:'The teacher used to give a difficult assignment.',wrong2:'The teacher took a difficult assignment yesterday.',explain:'Dio is a completed event; daba can describe a habit or background.'}
  ];
  const TEST_FOR_REVIEW_USAGE_ITEMS = [
    {id:'tfr-use-saber-pret',verb:'saber',tense:'preterite',prompt:'Anoche, yo ___ la respuesta (saber).',answer:'supe',why:'Supe means “found out” at that moment.'},
    {id:'tfr-use-saber-imp',verb:'saber',tense:'imperfect',prompt:'Yo ya ___ la respuesta (saber) antes del examen.',answer:'sabía',why:'Sabía describes knowledge that already existed.'},
    {id:'tfr-use-poder-pret',verb:'poder',tense:'preterite',prompt:'Por fin, yo ___ terminar el proyecto anoche (poder).',answer:'pude',why:'Pude often means the attempt succeeded: “managed to.”'},
    {id:'tfr-use-poder-imp',verb:'poder',tense:'imperfect',prompt:'Cuando era niño, yo ___ correr muy rápido (poder).',answer:'podía',why:'Podía describes ability over time.'},
    {id:'tfr-use-ser-pret',verb:'ser',tense:'preterite',prompt:'La película ___ muy interesante (ser).',answer:'fue',why:'Fue gives a completed judgment about the movie.'},
    {id:'tfr-use-ser-imp',verb:'ser',tense:'imperfect',prompt:'La calle ___ estrecha y tranquila (ser).',answer:'era',why:'Era describes a setting or ongoing quality.'},
    {id:'tfr-use-ir-pret',verb:'ir',tense:'preterite',prompt:'Ayer nosotros ___ al museo (ir).',answer:'fuimos',why:'Fuimos with a destination means “we went.”'},
    {id:'tfr-use-ir-imp',verb:'ir',tense:'imperfect',prompt:'Cada verano, nosotros ___ a la playa (ir).',answer:'íbamos',why:'Íbamos describes a repeated past trip.'},
    {id:'tfr-use-decir-pret',verb:'decir',tense:'preterite',prompt:'Durante la reunión, ellos ___ la verdad (decir).',answer:'dijeron',why:'Dijeron presents one completed act of telling.'},
    {id:'tfr-use-decir-imp',verb:'decir',tense:'imperfect',prompt:'Mi abuelo siempre ___ cuentos interesantes (decir).',answer:'decía',why:'Decía describes what he used to say.'},
    {id:'tfr-use-hacer-pret',verb:'hacer',tense:'preterite',prompt:'Anoche, yo ___ la cena (hacer).',answer:'hice',why:'Hice presents one completed action.'},
    {id:'tfr-use-hacer-imp',verb:'hacer',tense:'imperfect',prompt:'Todos los sábados, yo ___ ejercicio (hacer).',answer:'hacía',why:'Hacía describes a repeated past habit.'},
    {id:'tfr-use-tener-pret',verb:'tener',tense:'preterite',prompt:'El año pasado, yo ___ un resfriado por una semana (tener).',answer:'tuve',why:'Tuve presents a bounded period of having something.'},
    {id:'tfr-use-tener-imp',verb:'tener',tense:'imperfect',prompt:'Cuando era pequeño, yo ___ ocho años (tener).',answer:'tenía',why:'Tenía is used for age and ongoing states.'},
    {id:'tfr-use-estar-pret',verb:'estar',tense:'preterite',prompt:'Ayer, Marta ___ en casa todo el día (estar).',answer:'estuvo',why:'Estuvo presents a completed period in a state or place.'},
    {id:'tfr-use-estar-imp',verb:'estar',tense:'imperfect',prompt:'Marta ___ en casa cuando empezó a llover (estar).',answer:'estaba',why:'Estaba describes the ongoing background situation.'},
    {id:'tfr-use-dar-pret',verb:'dar',tense:'preterite',prompt:'El profesor ___ una explicación ayer (dar).',answer:'dio',why:'Dio presents one completed act of giving.'},
    {id:'tfr-use-dar-imp',verb:'dar',tense:'imperfect',prompt:'El profesor siempre ___ ejemplos claros (dar).',answer:'daba',why:'Daba describes what the teacher used to do.'},
    {id:'tfr-use-ver-pret',verb:'ver',tense:'preterite',prompt:'Anoche, nosotros ___ una película (ver).',answer:'vimos',why:'Vimos presents one completed viewing.'},
    {id:'tfr-use-ver-imp',verb:'ver',tense:'imperfect',prompt:'De niños, nosotros ___ esa película cada invierno (ver).',answer:'veíamos',why:'Veíamos describes repeated viewings.'},
    {id:'tfr-use-poner-pret',verb:'poner',tense:'preterite',prompt:'Ayer, ellos ___ los libros sobre la mesa (poner).',answer:'pusieron',why:'Pusieron presents one completed placement.'},
    {id:'tfr-use-poner-imp',verb:'poner',tense:'imperfect',prompt:'Cada tarde, ellos ___ los libros en su lugar (poner).',answer:'ponían',why:'Ponían describes a repeated past action.'},
    {id:'tfr-use-querer-pret',verb:'querer',tense:'preterite',prompt:'Yo ___ abrir la puerta, pero no pude (querer).',answer:'quise',why:'Quise + infinitive can mean “I tried to”; the context shows the attempt failed.'},
    {id:'tfr-use-querer-imp',verb:'querer',tense:'imperfect',prompt:'Durante ese año, yo ___ aprender español (querer).',answer:'quería',why:'Quería describes an ongoing desire.'}
  ];
  const TEST_FOR_REVIEW_POOLS = {
    irregularPreterite:[...TEST_FOR_REVIEW_GROUP1_ITEMS,...TEST_FOR_REVIEW_GROUP2_ITEMS].filter(x=>x.tense==='preterite'),
    irregularImperfect:[...TEST_FOR_REVIEW_GROUP1_ITEMS,...TEST_FOR_REVIEW_GROUP2_ITEMS].filter(x=>x.tense==='imperfect')
  };

  function generateTestForReviewQuestion(app) {
    const moduleKey='test_for_review';
    const hard=app.testForReviewMode==='hard';
    const recent=new Set((app.recentByModule[moduleKey]||[]).slice(-7));
    const buckets=['conjugate','use','meaning'];
    const bucket=buckets[Math.floor(Math.random()*buckets.length)];
    let item=null, prompt='', answer='', explanation='', id='';
    if(bucket==='conjugate'){
      const pool=Math.random()<.67?TEST_FOR_REVIEW_POOLS.irregularPreterite:TEST_FOR_REVIEW_POOLS.irregularImperfect;
      let available=pool.filter(x=>!app.state.hiddenItems[x.id]&&!recent.has(x.id));
      if(!available.length) available=pool.filter(x=>!app.state.hiddenItems[x.id]);
      item=pickByWeakScore(available, app.state.itemScores, recent);
      if(!item)return null;
      answer=item.answer;
      const person=HONORS_PERSONS_BY_CODE[item.person]?.display || personLabel(item.person);
      prompt=`Conjugate <strong>${escapeHtml(item.verb)}</strong> for <strong>${escapeHtml(person)}</strong> in the ${item.tense}.`;
      explanation=`${item.verb} for ${person} in the ${item.tense} is <strong>${answer}</strong>.`;
      id=item.id;
      if(!hard){const all=[...TEST_FOR_REVIEW_POOLS.irregularPreterite,...TEST_FOR_REVIEW_POOLS.irregularImperfect].map(x=>x.answer);const options=shuffle([answer,...shuffle([...new Set(all.filter(x=>x!==answer))]).slice(0,3)]);return {module:moduleKey,id,mode:'mcq',prompt,options,correctIndex:options.indexOf(answer),expectedDisplay:answer,explanation};}
    } else if(bucket==='meaning'){
      let pool=TEST_FOR_REVIEW_MEANINGS.filter(x=>!app.state.hiddenItems[x.id]&&!recent.has(x.id));
      if(!pool.length) pool=TEST_FOR_REVIEW_MEANINGS.filter(x=>!app.state.hiddenItems[x.id]);
      item=pickByWeakScore(pool, app.state.itemScores, recent)||TEST_FOR_REVIEW_MEANINGS[0];
      id=item.id; answer=item.answer;
      prompt=`What does <strong>${escapeHtml(item.context)}</strong> mean? (${item.verb}, ${item.tense})`;
      explanation=item.explain;
      if(!hard){const options=shuffle([item.answer,item.wrong,item.wrong2].filter(Boolean));return {module:moduleKey,id,mode:'mcq',prompt,options,correctIndex:options.indexOf(answer),expectedDisplay:answer,explanation};}
    } else {
      let pool=TEST_FOR_REVIEW_USAGE_ITEMS.filter(x=>!app.state.hiddenItems[x.id]&&!recent.has(x.id));
      if(!pool.length) pool=TEST_FOR_REVIEW_USAGE_ITEMS.filter(x=>!app.state.hiddenItems[x.id]);
      item=pickByWeakScore(pool, app.state.itemScores, recent)||TEST_FOR_REVIEW_USAGE_ITEMS[0];
      id=item.id; answer=item.answer; prompt=`Complete the sentence with the correct ${item.tense} form of <strong>${escapeHtml(item.verb)}</strong>: ${escapeHtml(item.prompt)}`; explanation=item.why;
    }
    const acceptable=buildAcceptableAnswerSet([answer,...(item.alts||[])]);
    if(!hard){
      const otherAnswers=[...TEST_FOR_REVIEW_USAGE_ITEMS.map(x=>x.answer),...TEST_FOR_REVIEW_MEANINGS.map(x=>x.answer)].filter(x=>x!==answer);
      const options=shuffle([answer,...shuffle([...new Set(otherAnswers)]).slice(0,3)]);
      return {module:moduleKey,id,mode:'mcq',prompt,options,correctIndex:options.indexOf(answer),expectedDisplay:answer,explanation};
    }
    return {module:moduleKey,id,mode:'text',prompt,expectedDisplay:answer,acceptable,answerVariants:[answer,...(item.alts||[])],requireAccentExact:false,explanation};
  }
  const TEST3_MEANINGS = [
    {id:'test3-poder',prompt:'En el pretérito, “pude” normalmente significa…',answer:'logré; tuve éxito en hacerlo',distractors:['tenía la capacidad habitualmente','era capaz de hacerlo, sin indicar resultado','estaba en un lugar']},
    {id:'test3-saber',prompt:'En el pretérito, “supe” normalmente significa…',answer:'me enteré; descubrí',distractors:['sabía desde hacía tiempo','conocía a una persona','quería saber']},
    {id:'test3-tener',prompt:'En el pretérito, “tuve” presenta normalmente…',answer:'un hecho o periodo completado de tener',distractors:['una posesión habitual o descripción','una acción que ocurría siempre','un mandato']},
    {id:'test3-querer',prompt:'En el pretérito, “no quiso” normalmente significa…',answer:'se negó',distractors:['no quería habitualmente','no sabía','no pudo ver']}
  ];

  function honorsRegularConjugate(verb, tense, code) {
    const type = verbType(verb);
    const stem = stripDiacritics(verb).slice(0, -2);
    const endings = {
      preterite: { ar: ['é','aste','ó','amos','asteis','aron'], er: ['í','iste','ió','imos','isteis','ieron'], ir: ['í','iste','ió','imos','isteis','ieron'] },
      imperfect: { ar: ['aba','abas','aba','ábamos','abais','aban'], er: ['ía','ías','ía','íamos','íais','ían'], ir: ['ía','ías','ía','íamos','íais','ían'] }
    };
    const idx = ['1s','2s','3s','1p','2p','3p'].indexOf(code);
    return type && idx >= 0 ? stem + endings[tense][type][idx] : '';
  }

  function buildHonorsConjugationPool(prefix, verbs, tense) {
    return verbs.flatMap((verb) => HONORS_PERSONS.map((person) => ({ id: `${prefix}-${verb}-${person.code}`, verb, person: person.code, tense })));
  }
  const HONORS_PRETERITE_POOL = buildHonorsConjugationPool('honors-preterite', HONORS_PRETERITE_VERBS, 'preterite');
  const HONORS_IMPERFECT_POOL = buildHonorsConjugationPool('honors-imperfect', HONORS_IMPERFECT_VERBS, 'imperfect');
  const HONORS_ENGLISH_VERBS = { hablar: ['speak', 'talk'], estudiar: ['study'], trabajar: ['work'], caminar: ['walk'], mirar: ['watch', 'look at'], bailar: ['dance'], comprar: ['buy'], comer: ['eat'], beber: ['drink'], aprender: ['learn'], correr: ['run'], vender: ['sell'], vivir: ['live'], escribir: ['write'], recibir: ['receive', 'get'], decidir: ['decide'], abrir: ['open'], asistir: ['attend'] };

  function honorsEnglishTranslation(verb, tense, person) {
    const pronoun = { '1s': 'I', '2s': 'you', '3s': 'he/she/you', '1p': 'we', '2p': 'you all', '3p': 'they' }[person] || 'they';
    const roots = HONORS_ENGLISH_VERBS[verb] || [verb];
    const past = { buy: 'bought', eat: 'ate', write: 'wrote', run: 'ran', drink: 'drank', speak: 'spoke', talk: 'talked', live: 'lived', sell: 'sold', work: 'worked', study: 'studied', walk: 'walked', dance: 'danced', watch: 'watched', 'look at': 'looked at', learn: 'learned', receive: 'received', get: 'got', decide: 'decided', open: 'opened', attend: 'attended' };
    const answers = [];
    for (const root of roots) {
      if (tense === 'preterite') answers.push(`${pronoun} ${past[root] || `${root}ed`}`);
      else answers.push(`${pronoun} ${root}`, `${pronoun} used to ${root}`, `${pronoun} ${['I', 'he/she/you'].includes(pronoun) ? 'was' : 'were'} ${root}ing`);
    }
    return answers;
  }

  const SUMMER_TENSE_CHOICE_POOL = [
    { id:'summer-choice-younger', en:'When I was younger, I would always play with my friends.', verb:'jugar', person:'1s', tense:'imperfect', clue:'habitual action' },
    { id:'summer-choice-beach', en:'We went to the beach yesterday.', verb:'ir', person:'1p', tense:'preterite', clue:'completed action with ayer' },
    { id:'summer-choice-love', en:'I loved her very much.', verb:'querer', person:'1s', tense:'imperfect', clue:'ongoing feeling' },
    { id:'summer-choice-called', en:'I called her once yesterday.', verb:'llamar', person:'1s', tense:'preterite', clue:'single completed action' },
    { id:'summer-choice-chocolate', en:'I liked to eat chocolate every day.', verb:'gustar', person:'3s', tense:'imperfect', clue:'repeated habit' },
    { id:'summer-choice-tv', en:'My friends and I would watch television together.', verb:'ver', person:'1p', tense:'imperfect', clue:'repeated habit' },
    { id:'summer-choice-teachers', en:'I had very nice teachers.', verb:'tener', person:'1s', tense:'imperfect', clue:'description / background' },
    { id:'summer-choice-found-out', en:'I found out yesterday.', verb:'saber', person:'1s', tense:'preterite', clue:'a moment of discovery' },
    { id:'summer-choice-met', en:'He met her last week.', verb:'conocer', person:'3s', tense:'preterite', clue:'completed action with last week' },
    { id:'summer-choice-church', en:'We would go to church every Sunday.', verb:'ir', person:'1p', tense:'imperfect', clue:'repeated habit' }
  ];

  const SUMMER_TRANSLATIONS_POOL = [
    ['When I was younger, I would always play with my friends.', 'Cuando era más joven, siempre jugaba con mis amigos.', ['Cuando era más joven siempre jugaba con mis amigos.']],
    ['We would always go to the beach.', 'Siempre íbamos a la playa.', ['Siempre íbamos a la playa.']],
    ['I loved her very much.', 'La quería mucho.', ['Yo la quería mucho.','La amaba mucho.']],
    ['I called her once yesterday.', 'La llamé una vez ayer.', ['Ayer la llamé una vez.']],
    ['I liked to eat chocolate every day.', 'Me gustaba comer chocolate todos los días.', ['Me gustaba comer chocolate cada día.']],
    ['My friends and I would watch television together.', 'Mis amigos y yo veíamos la televisión juntos.', ['Mis amigos y yo mirábamos la televisión juntos.']],
    ['I had very nice teachers.', 'Tenía maestros muy buenos.', ['Yo tenía maestros muy buenos.','Tenía profesores muy buenos.']],
    ['I found out yesterday.', 'Supe ayer.', ['Me enteré ayer.','Me enteré el día de ayer.']],
    ['He met her last week.', 'La conoció la semana pasada.', ['Él la conoció la semana pasada.']],
    ['We would go to church every Sunday.', 'Íbamos a la iglesia todos los domingos.', ['Nosotros íbamos a la iglesia todos los domingos.']],
    ['Did you do it?', '¿Lo hiciste?', ['¿Tú lo hiciste?']],
    ['He had long brown hair when he was fifteen.', 'Tenía el pelo castaño y largo cuando tenía quince años.', ['Él tenía el pelo largo y castaño cuando tenía quince años.']],
    ['Were you going to the store when I saw you?', '¿Ibas a la tienda cuando te vi?', ['¿Tú ibas a la tienda cuando te vi?']],
    ['No, I could not go without my grandmother.', 'No, no pude ir sin mi abuela.', []],
    ['What did you say? I was saying…', '¿Qué dijiste? Estaba diciendo…', ['¿Qué dijiste? Yo estaba diciendo…']]
  ].map(([en, sp, acceptable], index) => ({ id:`summer-translation-${index + 1}`, en, sp, acceptable:[sp, ...acceptable] }));

  const TEST2_IRREGULARS = {
    saber: { yo:'supe', tú:'supiste', él:'supo', nosotros:'supimos', ellos:'supieron' },
    poder: { yo:'pude', tú:'pudiste', él:'pudo', nosotros:'pudimos', ellos:'pudieron' },
    ser: { yo:'fui', tú:'fuiste', él:'fue', nosotros:'fuimos', ellos:'fueron' },
    ir: { yo:'fui', tú:'fuiste', él:'fue', nosotros:'fuimos', ellos:'fueron' },
    decir: { yo:'dije', tú:'dijiste', él:'dijo', nosotros:'dijimos', ellos:'dijeron' },
    hacer: { yo:'hice', tú:'hiciste', él:'hizo', nosotros:'hicimos', ellos:'hicieron' }
  };
  const TEST2_PERSONS = ['yo','tú','él','nosotros','ellos'];
  const TEST2_REGULAR = ['preterite','imperfect'].flatMap((tense) => {
    const verbs = tense === 'preterite' ? SUMMER_PRETERITE_VERBS : SUMMER_IMPERFECT_VERBS;
    return verbs.flatMap((verb) => HONORS_PERSONS.map((person) => ({ id:`test2-${verb}-${person.code}-${tense}`, verb, person:person.label, personCode:person.code, tense, answer:honorsRegularConjugate(verb, tense, person.code) })));
  });
  const TEST2_SCENE_CUES = [
    { id:'rogelio-scene-sleep', cue:'Dormir', context:'Use the action shown in the sleep scenes as the background activity.', answer:'estaba haciendo', why:'The imperfect progressive describes an action underway in the scene.' },
    { id:'rogelio-scene-breakfast', cue:'Desayunando', context:'Use the breakfast activity shown in the sequence.', answer:'estaba haciendo', why:'The imperfect progressive describes an activity in progress.' },
    { id:'rogelio-scene-work', cue:'Trabajo', context:'Use the work-related scene where the narration presents a completed event.', answer:'hizo', why:'The preterite presents a completed action that moves the narration forward.' },
    { id:'rogelio-scene-library', cue:'Biblioteca', context:'Use the library scene when the narration describes movement toward that place.', answer:'hacia', why:'Hacia indicates direction or movement toward a destination.' }
  ];
  const TEST2_SCENES = Array.from({length:16},(_,index)=>{
    const group=TEST2_SCENE_CUES[index%TEST2_SCENE_CUES.length];
    return {id:`rogelio-box-${String(index+1).padStart(2,'0')}`,cue:`Box ${index+1} · ${group.cue}`,context:group.context,answer:group.answer,why:group.why};
  });
  const TEST2_SCENE_BATCHES = [];
  for(let start=0;start<TEST2_SCENES.length;start++) for(let size=2;size<=3;size++) if(start+size<=TEST2_SCENES.length){const items=TEST2_SCENES.slice(start,start+size);TEST2_SCENE_BATCHES.push({id:items.map((item)=>item.id).join('+'),items});}
  const TEST2_IRREGULAR_ITEMS = Object.entries(TEST2_IRREGULARS).flatMap(([verb, forms]) => Object.entries(forms).map(([person, answer]) => ({ id:`test2-irregular-${verb}-${person}`, verb, person, answer })));

  const FINAL_SOL_POOL = [["el cuerpo", "the body"], ["celestial", "heavenly; celestial"], ["las huellas", "footprints; tracks"], ["un salón", "a large room; a hall; a ballroom"], ["un zorro", "a fox"], ["dar luz", "to give light; to give birth"], ["costar la vida", "to cost one's life"], ["echarse", "to throw oneself; to lie down"], ["la hoguera", "the bonfire"], ["los jóvenes", "the young people"], ["el dios", "the god"], ["felicitar", "to congratulate"], ["había", "there was; there were"], ["hubo", "there was; there were; there occurred"], ["habría", "there would be; there could be"], ["burlarse", "to make fun of"], ["tan...como", "as...as"], ["atreverse", "to dare"], ["ofrecer", "to offer"], ["discutir", "to discuss; to argue"], ["entre sí", "among themselves; with one another"], ["dijeron", "they said"], ["quisieron", "they wanted; they tried"], ["se había levantado", "he or she had gotten up; he had lifted himself"], ["los viejitos", "the little old people; the elderly people"], ["gritar", "to shout; to yell"], ["pedir", "to ask for; to request"], ["la mano", "the hand"], ["lo que", "what; that which"], ["quedar", "to remain; to stay"], ["dar/dadas", "to give; given"], ["ponerse a", "to begin to"], ["mayores", "older; greater"], ["menores", "younger; smaller"], ["el algodón", "cotton"], ["el oro", "gold"], ["la plata", "silver"], ["el fuego", "fire"], ["acercarse", "to approach; to come closer"], ["encender", "to light; to ignite"], ["retirarse", "to withdraw; to move away"], ["tratar de", "to try to"], ["hacia", "toward"], ["acostarse", "to lie down; to go to bed"], ["tranquilamente", "calmly; peacefully"], ["tocarle a uno", "to be one's turn"], ["tener vergüenza", "to be ashamed; to be embarrassed"], ["esperar", "to wait; to hope; to expect; to wish"], ["no había fuego", "there was no fire"], ["las luces", "the lights"], ["oscurecer", "to darken; to grow dark"], ["agarrar", "to grab"], ["un conejo/un conejito/una liebre", "a rabbit; a bunny; a hare"], ["arrojar", "to throw; to hurl"], ["tirar/lanzar/aventar", "to throw; to toss; to hurl"], ["pegar", "to hit; to strike; to stick; to give"], ["fijarse", "to notice; to pay attention; to pay close attention"]] .map(([sp,en], i) => ({id:`final-sol-${i+1}`, sp, en}));

  // Final-only banks use stable IDs so they share Claro's progress and history.
  const FINAL_BANKS = {};
  const finalCards = (key, pairs) => { FINAL_BANKS[key] = pairs.map(([prompt, answer, variants=[]], i) => ({id:`${key}-${i+1}`, prompt, answer, variants})); };
  finalCards('final_time', [...SUMMER_TIME_WORDS_POOL.map(x=>[x.sp,x.en, ({'cuando tenía quince años':['when I was fifteen','when I was fifteen years old'], 'cuando era un niño':['when I was a kid','when I was a child'], 'una vez':['once','one time'], 'de vez en cuando':['occasionally','sometimes'], 'era costumbre que…':['it was customary for'], 'todos los días':['every day'], 'cada día':['every day'], 'por fin':['at last'], 'de repente':['suddenly'], 'por lo general':['generally','normally'], 'de costumbre':['usually']})[x.sp] || []]), ['ayer por la mañana','yesterday morning'], ['ayer por la noche','yesterday evening; last night']]);
  finalCards('final_reflexive', [
    ['lavarse','to wash oneself'],['peinarse',"to comb one's hair"],['mirarse','to look at oneself'],['quedarse','to stay; to remain'],['quitarse','to take off'],['ducharse','to shower'],['vestirse','to get dressed'],['sentarse','to sit down'],['cortarse','to cut oneself'],['perderse','to get lost'],['romperse','to break; to fracture'],['maquillarse','to put on makeup'],['acostarse','to lie down; to go to bed'],['levantarse','to get up; to stand up'],['afeitarse','to shave'],['llamarse','to be called'],['despertarse','to wake up'],['ponerse','to put on'],['relajarse','to relax'],['bañarse','to bathe'],['irse','to leave; to go away'],['dormirse','to fall asleep'],['divertirse','to have fun'],['secarse','to dry oneself; to dry off'],['cepillarse','to brush']
  ]);
  finalCards('final_words', [
    ['qué','what'],['quién','who'],['quiénes','who (plural)',['who']],['cuál','which; what'],['cuáles','which ones',['which']],['cuándo','when'],['dónde','where'],['adónde','where to'],['de dónde','where from'],['cómo','how'],['cuánto','how much'],['cuánta','how much (feminine)',['how much']],['cuántos','how many (masculine)',['how many']],['cuántas','how many (feminine)',['how many']],['por qué','why'],['porque','because'],['primeramente','first; firstly'],['luego','then'],['más tarde','later'],['después','afterward; then'],['finalmente','finally'],['por fin','finally; at last']
  ]);
  finalCards('final_guadalupe', [
    ['la santa','the saint'],['patrona','patron'],['la gente','the people'],['basílica','basilica'],['desde','from; since'],['indio pobre','a financially poor Indian'],['pobre indio','an unfortunate Indian'],['la colina','the hill'],['la misa','Mass'],['de repente','suddenly'],['oler','to smell'],['una nube','a cloud'],['parada','stopped'],['el sendero','the trail; the path'],['ni qué decir','not even what to say'],['no tengas miedo',"don't be afraid"],['pedir','to ask for; to request'],['humilde','humble'],['ve/vaya','go'],['di/dile','say; tell him or her'],['el obispo','the bishop'],['edificar','to build'],['contar','to count; to tell'],['buen hombre','good man'],['uno/un','one; a'],['primero/primer','first'],['tercero/tercer','third'],['malo/mal','bad'],['grande/gran','big; great'],['confundido/a','confused'],['supo/saber','found out; to know'],['el cura','the priest'],['la cura','the cure'],['morirse','to die'],['siguiente','next; following'],['la bendición','the blessing'],['coger','to pick; to gather'],['crecer','to grow'],['los pies','the feet'],['cuidar','to take care of'],['la sorpresa','the surprise'],['sólo/solamente','only'],['cactos/nopales','cactus'],['un ramo','a bouquet'],['su tilma','his or her poncho'],['traer','to bring'],['prueba','evidence; proof'],['le traigo','I bring him or her'],['el retrato','the portrait'],['el mismo sitio','the same place'],['una capilla','a chapel; an altar'],['por encima/sobre','on top of; above'],['a plena vista','in plain sight'],['sorprendida/o','surprised']
  ]);
  for (const item of FINAL_BANKS.final_guadalupe) item.explanation = GUADALUPE_VOCAB_POOL.find(existing=>existing.sp===item.prompt)?.explanation || '';
  FINAL_BANKS.final_irregular = [...Object.entries(TEST_FOR_REVIEW_GROUP1_FORMS),...Object.entries(GROUP2_FORMS)].flatMap(([verb,forms])=>[0,1,2,3,5].map(i=>({id:`final-irregular-${verb}-${i}`,prompt:`Conjugate ${verb} for ${GROUP2_PERSONS[i]} in the preterite.`,answer:forms[i],variants:[],direct:true,subjects:GROUP2_PERSONS[i].split('/').concat(i===2?['usted']:i===5?['ustedes']:[])})));
  FINAL_BANKS.final_meanings = TEST_FOR_REVIEW_USAGE_ITEMS.filter(x=>['saber','poder','tener','querer'].includes(x.verb)).map(x=>({id:`final-${x.id}`,prompt:x.id==='tfr-use-saber-pret'?'Anoche, yo ___ la respuesta por primera vez (saber).':x.prompt,answer:x.answer,variants:[],direct:true,explanation:x.why}));
  finalCards('final_meaning_words', [['sabía','knew (ongoing knowledge)'],['supe','found out (when the answer became known)'],['tenía','had (ongoing possession or state)'],['tuve','got; had (as a completed event)'],['podía','could; was able to (ongoing ability)'],['pude','managed to; succeeded in (one attempt)'],['no pude','failed to; could not (one attempt)'],['quería','wanted (ongoing desire)'],['quise','tried; wanted (one attempt)'],['no quise','refused; did not want to (a decision)']]);
  const finalPronouns=['me','te','se','nos','se'];
  const finalSubjects=['yo','tú','él/ella/usted','nosotros','ellos/ellas/ustedes'];
  const finalVerbForms={vestirse:{present:['visto','vistes','viste','vestimos','visten'],preterite:['vestí','vestiste','vistió','vestimos','vistieron'],imperfect:['vestía','vestías','vestía','vestíamos','vestían'],gerund:'vistiendo'},dormirse:{present:['duermo','duermes','duerme','dormimos','duermen'],preterite:['dormí','dormiste','durmió','dormimos','durmieron'],imperfect:['dormía','dormías','dormía','dormíamos','dormían'],gerund:'durmiendo'}};
  FINAL_BANKS.final_special_verbs=[];
  for (const [verb,forms] of Object.entries(finalVerbForms)) for(let i=0;i<5;i++) for(const tense of ['present','preterite','imperfect','present progressive','past progressive']) {
    let answer,variants=[]; const pronoun=finalPronouns[i];
    if(tense.includes('progressive')) { const estar=(tense==='present progressive'?['estoy','estás','está','estamos','están']:['estaba','estabas','estaba','estábamos','estaban'])[i]; answer=`${pronoun} ${estar} ${forms.gerund}`; const attached=forms.gerund.replace(/iendo$/,'iéndo')+pronoun; variants=[`${estar} ${attached}`]; }
    else answer=`${pronoun} ${forms[tense][i]}`;
    FINAL_BANKS.final_special_verbs.push({id:`final-special-${verb}-${i}-${tense}`,prompt:`Conjugate ${verb} for ${finalSubjects[i]} in the ${tense}. Include the reflexive pronoun.`,answer,variants,direct:true,subjects:finalSubjects[i].split('/')});
  }
  // Reverse recall uses explicit alternative answers where the class meanings overlap.
  const finalTimeReverse = [
    ['yesterday','ayer'],['last night','anoche',['ayer por la noche']],['last week','la semana pasada'],['last month','el mes pasado'],['this morning','esta mañana'],['always','siempre'],['almost always','casi siempre'],['normally','normalmente',['por lo general','de costumbre']],['occasionally','de vez en cuando',['a veces']],['frequently','frecuentemente',['con frecuencia']],['last summer','el verano pasado'],['when I was a kid','cuando era un niño',['cuando era una niña']],['when I was fifteen','cuando tenía quince años'],['when I lived in','cuando vivía en'],['the day before yesterday','anteayer'],['the night before last','anteanoche'],['three days ago','hace tres días'],['it was customary for','era costumbre que'],['yesterday afternoon','ayer por la tarde'],['yesterday morning','ayer por la mañana'],['once','una vez'],['the other day','el otro día'],['in February','en febrero'],['finally','por fin',['finalmente']],['one day per month','un día por mes'],['constantly','constantemente'],['every day','todos los días',['cada día']],['usually','de costumbre',['normalmente','por lo general']],['often','a menudo'],['sometimes','a veces',['de vez en cuando']],['suddenly','de repente']
  ];
  FINAL_BANKS.final_time.push(...finalTimeReverse.map(([en,answer,variants=[]],i)=>({id:`final-time-reverse-${i}`,prompt:`Translate into Spanish: ${en}.`,answer,variants,direct:true})));
  FINAL_BANKS.final_grammar = FINAL_BANKS.final_grammar || [];
  FINAL_BANKS.final_reflexive_context = [
    ['Ana ___ lava las manos. (herself)','se'],['Yo ___ peino antes de salir.','me'],['Tú ___ despiertas temprano.','te'],['Nosotros ___ sentamos aquí.','nos'],['Ellos ___ visten para la fiesta.','se'],
    ['Complete: ¡___ las manos! (wash your hands, tú affirmative)','lávate'],['Complete: No ___ las manos ahora. (wash your hands, tú negative)','te laves'],
    ['Translate: I am going to get up early. Give the verb phrase.','voy a levantarme',['me voy a levantar']],['Translate: I am getting dressed. Give the verb phrase.','estoy vistiéndome',['me estoy vistiendo']],
    ['In "Ana se lava", what function does se show?','action reflects back on the doer',['reflexive action']],['In "Ana se va", what can the pronoun signal?','a change in meaning',['meaning change']],['In "ellos se abrazan", what function does se show?','reciprocal action',['reciprocal']],['In "se venden libros", what function does se show?','passive se',['passive']],['In "se arrepiente", what kind of verb is arrepentirse?','inherently pronominal',['pronominal']],['Where can pronouns attach in the class MIP shortcut?','affirmative commands, infinitives and present participles',['commands infinitives participles','affirmative commands infinitives and gerunds']]
  ].map(([prompt,answer,variants=[]],i)=>({id:`final-reflex-context-${i}`,prompt,answer,variants,direct:true}));
  // Concept questions need plausible choices from the same lesson.
  const finalConceptChoices = {
    'final-reflex-context-9':['action reflects back on the doer','reciprocal action','passive se','a change in meaning'],
    'final-reflex-context-10':['a change in meaning','reciprocal action','passive se','action reflects back on the doer'],
    'final-reflex-context-11':['reciprocal action','passive se','a change in meaning','action reflects back on the doer'],
    'final-reflex-context-12':['passive se','reciprocal action','a change in meaning','action reflects back on the doer'],
    'final-reflex-context-13':['inherently pronominal','reciprocal','passive','negative command'],
    'final-reflex-context-14':['affirmative commands, infinitives and present participles','negative commands only','all conjugated verbs','imperfect forms only']
  };
  for (const item of FINAL_BANKS.final_reflexive_context) if(finalConceptChoices[item.id]) item.choices=finalConceptChoices[item.id];
  const finalReflexivePresent = {
    lavarse:['lavo','lavas','lava','lavamos','lavan'],peinarse:['peino','peinas','peina','peinamos','peinan'],mirarse:['miro','miras','mira','miramos','miran'],quedarse:['quedo','quedas','queda','quedamos','quedan'],quitarse:['quito','quitas','quita','quitamos','quitan'],ducharse:['ducho','duchas','ducha','duchamos','duchan'],vestirse:['visto','vistes','viste','vestimos','visten'],sentarse:['siento','sientas','sienta','sentamos','sientan'],cortarse:['corto','cortas','corta','cortamos','cortan'],perderse:['pierdo','pierdes','pierde','perdemos','pierden'],romperse:['rompo','rompes','rompe','rompemos','rompen'],maquillarse:['maquillo','maquillas','maquilla','maquillamos','maquillan'],acostarse:['acuesto','acuestas','acuesta','acostamos','acuestan'],levantarse:['levanto','levantas','levanta','levantamos','levantan'],afeitarse:['afeito','afeitas','afeita','afeitamos','afeitan'],llamarse:['llamo','llamas','llama','llamamos','llaman'],despertarse:['despierto','despiertas','despierta','despertamos','despiertan'],ponerse:['pongo','pones','pone','ponemos','ponen'],relajarse:['relajo','relajas','relaja','relajamos','relajan'],bañarse:['baño','bañas','baña','bañamos','bañan'],irse:['voy','vas','va','vamos','van'],dormirse:['duermo','duermes','duerme','dormimos','duermen'],divertirse:['divierto','diviertes','divierte','divertimos','divierten'],secarse:['seco','secas','seca','secamos','secan'],cepillarse:['cepillo','cepillas','cepilla','cepillamos','cepillan']
  };
  for (const [verb,forms] of Object.entries(finalReflexivePresent)) forms.forEach((form,i)=>FINAL_BANKS.final_reflexive_context.push({id:`final-reflex-conjugation-${verb}-${i}`,prompt:`Complete in the present: ${finalSubjects[i]} ___ (${verb}). Include the pronoun.`,answer:`${finalPronouns[i]} ${form}`,variants:[],direct:true,subjects:finalSubjects[i].split('/')}));
  const finalActivityClues=['sleeping','eating breakfast','jogging','diving','taking photos','bathing','showering','getting ready','relaxing','listening to music','lifting weights','studying','spending time with friends','reading the newspaper','playing the guitar','watching television','staying in bed','thinking about someone','cooking','walking','swimming','sweeping'];
  const finalActivities = [
    ['dormir','sleeps','duerme','durmió','dormía','durmiendo'],['desayunar','eats breakfast','desayuna','desayunó','desayunaba','desayunando'],['trotar','jogs','trota','trotó','trotaba','trotando'],['bucear','dives','bucea','buceó','buceaba','buceando'],['sacar fotos','takes photos','saca fotos','sacó fotos','sacaba fotos','sacando fotos'],['bañarse','bathes','se baña','se bañó','se bañaba','bañándose'],['ducharse','showers','se ducha','se duchó','se duchaba','duchándose'],['prepararse','gets ready','se prepara','se preparó','se preparaba','preparándose'],['relajarse','relaxes','se relaja','se relajó','se relajaba','relajándose'],['escuchar música','listens to music','escucha música','escuchó música','escuchaba música','escuchando música'],['levantar pesas','lifts weights','levanta pesas','levantó pesas','levantaba pesas','levantando pesas'],['estudiar','studies','estudia','estudió','estudiaba','estudiando'],['pasar tiempo con amigos','spends time with friends','pasa tiempo con amigos','pasó tiempo con amigos','pasaba tiempo con amigos','pasando tiempo con amigos'],['leer el periódico','reads the newspaper','lee el periódico','leyó el periódico','leía el periódico','leyendo el periódico'],['tocar la guitarra','plays guitar','toca la guitarra','tocó la guitarra','tocaba la guitarra','tocando la guitarra'],['mirar la televisión','watches television','mira la televisión','miró la televisión','miraba la televisión','mirando la televisión'],['quedarse en la cama','stays in bed','se queda en la cama','se quedó en la cama','se quedaba en la cama','quedándose en la cama'],['pensar en alguien','thinks about someone','piensa en alguien','pensó en alguien','pensaba en alguien','pensando en alguien'],['cocinar','cooks','cocina','cocinó','cocinaba','cocinando'],['caminar','walks','camina','caminó','caminaba','caminando'],['nadar','swims','nada','nadó','nadaba','nadando'],['barrer','sweeps','barre','barrió','barría','barriendo']
  ];
  FINAL_BANKS.final_activities=finalActivities.flatMap(([verb,english,pres,pret,imp,ger],i)=>[
    ['¿Qué hace?',pres],['¿Qué hizo?',pret],['¿Qué hacía?',imp],['¿Qué estaba haciendo?',`estaba ${ger}`],['¿Qué está haciendo?',`está ${ger}`]
  ].map(([question,answer],j)=>({id:`final-activity-${i}-${j}`,prompt:`${question} Subject: ${["ella","él","usted"][i%3]}. Activity: ${finalActivityClues[i]}. Use ${verb} and the tense in the question.`,answer,variants:(j>=3 && ger.endsWith('se'))?[`se ${j===3?'estaba':'está'} ${ger.replace('ándose','ando').replace('iéndose','iendo')}`]:[],direct:true,subjects:[['ella','él','usted'][i%3]],accentSensitive:j===1 && verb.split(' ')[0].replace(/se$/,'').endsWith('ar')})));
  const finalPluralForms = [
    ['duermen','durmieron','dormían'],['desayunan','desayunaron','desayunaban'],['trotan','trotaron','trotaban'],['bucean','bucearon','buceaban'],['sacan fotos','sacaron fotos','sacaban fotos'],['se bañan','se bañaron','se bañaban'],['se duchan','se ducharon','se duchaban'],['se preparan','se prepararon','se preparaban'],['se relajan','se relajaron','se relajaban'],['escuchan música','escucharon música','escuchaban música'],['levantan pesas','levantaron pesas','levantaban pesas'],['estudian','estudiaron','estudiaban'],['pasan tiempo con amigos','pasaron tiempo con amigos','pasaban tiempo con amigos'],['leen el periódico','leyeron el periódico','leían el periódico'],['tocan la guitarra','tocaron la guitarra','tocaban la guitarra'],['miran la televisión','miraron la televisión','miraban la televisión'],['se quedan en la cama','se quedaron en la cama','se quedaban en la cama'],['piensan en alguien','pensaron en alguien','pensaban en alguien'],['cocinan','cocinaron','cocinaban'],['caminan','caminaron','caminaban'],['nadan','nadaron','nadaban'],['barren','barrieron','barrían']
  ];
  finalActivities.forEach(([verb,english,pres,pret,imp,ger],i)=>{
    const forms=[...finalPluralForms[i],`estaban ${ger}`,`están ${ger}`];
    ['¿Qué hacen?','¿Qué hicieron?','¿Qué hacían?','¿Qué estaban haciendo?','¿Qué están haciendo?'].forEach((question,j)=>{
      const variants=j>=3&&ger.endsWith('se')?[`se ${j===3?'estaban':'están'} ${ger.replace('ándose','ando').replace('iéndose','iendo')}`]:[];
      FINAL_BANKS.final_activities.push({id:`final-activity-plural-${i}-${j}`,prompt:`${question} Subject: ${["ellos","ellas","ustedes"][i%3]}. Activity: ${finalActivityClues[i]}. Use ${verb} and the tense in the question.`,answer:forms[j],variants,direct:true,subjects:[['ellos','ellas','ustedes'][i%3]]});
    });
  });
  // Equivalent descriptions keep the requested subject and tense.
  const finalActivitySynonyms={
    4:[['toma fotos','tomó fotos','tomaba fotos','estaba tomando fotos','está tomando fotos'],['toman fotos','tomaron fotos','tomaban fotos','estaban tomando fotos','están tomando fotos']],
    15:[['ve la televisión','vio la televisión','veía la televisión','estaba viendo la televisión','está viendo la televisión'],['ven la televisión','vieron la televisión','veían la televisión','estaban viendo la televisión','están viendo la televisión']]
  };
  for (const [index,forms] of Object.entries(finalActivitySynonyms)) for (let plural=0;plural<2;plural++) for(let j=0;j<5;j++) {
    const id=plural?`final-activity-plural-${index}-${j}`:`final-activity-${index}-${j}`;
    const item=FINAL_BANKS.final_activities.find(x=>x.id===id); item.variants.push(forms[plural][j]);
  }
  // Each frame is independent of its position on the old class worksheet.
  const FINAL_PICTURE_ACTIVITIES=[0,1,2,3,4,11,13,14,10];
  FINAL_BANKS.final_pictures=FINAL_PICTURE_ACTIVITIES.flatMap((activity,frame)=>FINAL_BANKS.final_activities.filter(item=>new RegExp(`^final-activity-${activity}-[0-4]$`).test(item.id)).map(item=>({
    ...item, id:item.id.replace('final-activity-','final-picture-'),
    prompt:item.prompt.split(' Activity:')[0].replace(/Subject: (ella|él|usted)/,'Subject: él')+' Describe the pictured activity using the tense in the question.',
    subjects:['él'], visual:{frame,description:finalActivityClues[activity]}, variants:[...item.variants]
  })));
  FINAL_BANKS.final_reflexive_context.push(...[
    ['Complete the negative command: No ___ (irse, tú). Include the pronoun.','te vayas'],
    ['María and Juan hug one another: Ellos ___ abrazan.','se'],
    ['The books are sold here: Aquí ___ venden libros.','se'],
    ['I put on my jacket: Yo ___ pongo la chaqueta.','me'],
    ['We get dressed: Nosotros ___ vestimos.','nos']
  ].map(([prompt,answer],i)=>({id:`final-reflex-more-${i}`,prompt,answer,variants:[],direct:true})));
  FINAL_BANKS.final_guadalupe.push(...[
    ['An Indian with little money: indio ___','pobre'],['An unfortunate Indian: ___ indio','pobre'],
    ['The priest: el ___','cura'],['The cure: la ___','cura'],
    ['A great man: un ___ hombre','gran'],['A large house: una casa ___','grande'],
    ['The first boy: el ___ chico','primer'],['The first girl: la ___ chica','primera'],
    ['The third boy: el ___ chico','tercer'],['The third girl: la ___ chica','tercera'],
    ['A bad man: un ___ hombre','mal'],['A bad man: un hombre ___','malo']
  ].map(([prompt,answer],i)=>({id:`final-guadalupe-context-${i}`,prompt,answer,variants:[],direct:true})));
  const guadalupeChoiceGroups=[['pobre','rico','grande','siguiente'],['pobre','rico','grande','siguiente'],['cura','obispo','médico','joven'],['cura','misa','capilla','iglesia'],['gran','grande','primer','tercera'],['grande','gran','primer','tercer'],['primer','primero','primera','tercer'],['primera','primer','primero','tercer'],['tercer','tercero','tercera','primer'],['tercera','tercer','tercero','primer'],['mal','malo','bueno','gran'],['malo','mal','gran','primer']];
  for(let i=0;i<guadalupeChoiceGroups.length;i++) FINAL_BANKS.final_guadalupe.find(x=>x.id===`final-guadalupe-context-${i}`).choices=guadalupeChoiceGroups[i];
  FINAL_BANKS.final_reflexive_context.find(x=>x.id==='final-reflex-context-5').choices=['lávate','te lavas','lavarte','te laves'];
  FINAL_BANKS.final_reflexive_context.find(x=>x.id==='final-reflex-context-6').choices=['te laves','lávate','te lavas','lavarte'];
  FINAL_BANKS.final_reflexive_context.find(x=>x.id==='final-reflex-more-0').choices=['te vayas','vete','se va','vayamos'];
  FINAL_BANKS.final_grammar = [
    ...SUMMER_PRETERITE_POOL.slice(0,50).map(x=>({id:`final-grammar-${x.id}`,prompt:`Conjugate ${x.verb} for ${personLabel(x.person)} in the preterite.`,answer:conjugate(x.verb,'preterite',x.person),variants:[],direct:true,subjects:(PERSONS.find(p=>p.code===x.person)?.label||'').split('/'),accentSensitive:x.verb.endsWith('ar') && ['1s','3s'].includes(x.person)})),
    ...SUMMER_IMPERFECT_POOL.slice(0,50).map(x=>({id:`final-grammar-${x.id}`,prompt:`Conjugate ${x.verb} for ${personLabel(x.person)} in the imperfect.`,answer:conjugate(x.verb,'imperfect',x.person),variants:[],direct:true,subjects:(PERSONS.find(p=>p.code===x.person)?.label||'').split('/')})),
    ...SUMMER_TENSE_CHOICE_POOL.map(x=>({id:`final-grammar-${x.id}`,prompt:`Which tense fits? ${x.en} Clue: ${x.clue}`,answer:x.tense,variants:[],direct:true})),
    ...['ser','ir','ver'].flatMap(verb=>PERSONS.map(person=>({id:`final-grammar-${verb}-${person.code}`,prompt:`Conjugate ${verb} for ${personLabel(person.code)} in the imperfect.`,answer:conjugate(verb,'imperfect',person.code),variants:[],direct:true,subjects:person.label.split('/')})))
  ];

  FINAL_BANKS.final_grammar.push(...[
    ['Which past tense does the class Segment model represent?','preterite'],['Which past tense does the class Ray model represent?','imperfect'],['In WET, what does W stand for?','weather'],['In WET, what does E stand for?','emotion'],['In WET, what does T stand for?','time'],['Background description in the past generally uses which tense?','imperfect'],['A completed past event generally uses which tense?','preterite'],['Complete: Mientras yo ___ (estudiar), sonó el teléfono.','estudiaba'],['Complete: Ayer ella ___ (llegar) a casa a las ocho.','llegó'],['Weather in the past: It was sunny. Give the Spanish phrase.','hacía sol'],['Emotion in the past: We were happy. Give the Spanish phrase.','estábamos contentos'],['Time in the past: It was four thirty. Give the Spanish phrase.','eran las cuatro y media'],['Background thought: Yo ___ (pensar) en mi familia cuando sonó el teléfono.','pensaba']
  ].map(([prompt,answer],i)=>({id:`final-grammar-concept-${i}`,prompt,answer,direct:true,accentSensitive:answer==='llegó',variants:answer==='estábamos contentos'?['estábamos contentas','estábamos felices']:answer==='eran las cuatro y media'?['eran las 4 y media','eran las 4:30']:[]})));
  const FINAL_NAMES={final_time:'Final · Time expressions',final_reflexive:'Final · Reflexive vocabulary',final_words:'Final · Question words and connectors',final_guadalupe:'Final · Guadalupe vocabulary',final_irregular:'Final · Irregular preterite',final_meanings:'Final · Past-tense meanings in context',final_meaning_words:'Final · Special past-tense meanings',final_special_verbs:'Final · Vestirse and dormirse'};
  Object.assign(FINAL_NAMES, {"final_reflexive_context": "Final · Reflexive use and pronouns", "final_activities": "Final · Activities and tenses", "final_pictures": "Final · Picture practice", "final_grammar": "Final · Optional grammar application", "final_mixed": "Final · Mixed review"});
  FINAL_BANKS.final_sol_vocab = FINAL_SOL_POOL.map(item=>({id:item.id,prompt:item.sp,answer:item.en,variants:[]}));
  FINAL_BANKS.final_sol_vocab.push(...[
    ['In the story, the gods hablaron entre sí. What does entre sí mean here?','among themselves',['with one another']],
    ['The gods se pusieron a hacer la ropa. What does se pusieron a mean here?','they began to',['they started to']],
    ['Tecuciztécatl se retiró from the fire. What happened?','he withdrew',['he moved back','he retreated']],
    ['Le tocó a Tecuciztécatl. What does le tocó mean here?','it was his turn'],
    ['The god agarró un conejo. What did he do to the rabbit?','he grabbed it',['he grabbed the rabbit']],
    ['The god arrojó the rabbit al cielo. What did he do?','he threw it',['he threw the rabbit']],
    ['In lo que quedaba de mi vida, what does quedaba mean?','remained',['was left']],
    ['In las felicitaciones dadas a Nanoatzin, what does dadas mean?','given']
  ].map(([prompt,answer,variants=[]],i)=>({id:`final-sol-context-${i}`,prompt,answer,variants,direct:true})));
  const solContextChoices=[
    ['among themselves','before the ceremony','toward the fire','afterward'],
    ['they began to','they stopped','they refused to','they finished'],
    ['he withdrew','he entered','he fell asleep','he shouted'],
    ['it was his turn','he was afraid','he offered his life','he went away'],
    ['he grabbed it','he released it','he threw it','he followed it'],
    ['he threw it','he caught it','he hid it','he followed it'],
    ['remained','began','disappeared','arrived'],
    ['given','taken','forgotten','hidden']
  ];
  for(let i=0;i<solContextChoices.length;i++) FINAL_BANKS.final_sol_vocab.find(x=>x.id===`final-sol-context-${i}`).choices=solContextChoices[i];
  FINAL_BANKS.final_words.push(...[
    ['Complete the question: ¿___ llegaste tarde? (why)','por qué'],['Complete the answer: Llegué tarde ___ perdí el autobús. (because)','porque'],['Complete: ¿___ vive Ana? (where)','dónde'],['Complete: ¿___ vas? (where to)','adónde'],['Complete: ¿___ eres? (where from)','de dónde']
  ].map(([prompt,answer],i)=>({id:`final-question-context-${i}`,prompt,answer,variants:[],direct:true})));
  // Final vocabulary is recalled from English into Spanish.
  const FINAL_SPANISH_ALTERNATIVES = {
    'todos los días':['cada día'], 'cada día':['todos los días'],
    'normalmente':['por lo general','de costumbre'], 'por lo general':['normalmente','de costumbre'], 'de costumbre':['normalmente','por lo general'],
    'frecuentemente':['con frecuencia'], 'con frecuencia':['frecuentemente'],
    'edificar':['construir'], 'gritar':['dar gritos'], 'acercarse':['aproximarse'],
    'retirarse':['alejarse'], 'perderse':['extraviarse'], 'vestirse':['ponerse la ropa'],
    'felicitar':['congratular'], 'tranquilamente':['calmadamente'],
    'de vez en cuando':['a veces'], 'a veces':['de vez en cuando'],
    'por fin':['finalmente'], 'finalmente':['por fin'], 'basílica':['la basílica','una basílica'], 'patrona':['la patrona','una patrona'], 'prueba':['la prueba','una prueba'], 'arrojar':['tirar','lanzar','aventar'], 'luego':['después'], 'después':['luego'], 'anoche':['ayer por la noche'], 'ayer por la noche':['anoche'], 'acostarse':['echarse'], 'echarse':['acostarse'],
    'cuando era un niño':['cuando era una niña'],
    've/vaya':['ve','vaya'], 'di/dile':['dile'], 'uno/un':['uno','un'],
    'primero/primer':['primero','primer'], 'tercero/tercer':['tercero','tercer'],
    'malo/mal':['malo','mal'], 'grande/gran':['grande','gran'],
    'confundido/a':['confundido','confundida'], 'sorprendida/o':['sorprendida','sorprendido'],
    'supo/saber':['supo'], 'sólo/solamente':['sólo','solamente'],
    'cactos/nopales':['cactos','nopales','cacto','nopal'], 'por encima/sobre':['por encima','sobre'],
    'un conejo/un conejito/una liebre':['un conejo','un conejito','una liebre'],
    'tirar/lanzar/aventar':['tirar','lanzar','aventar','arrojar'], 'dar/dadas':['dar']
  };
  const translationBanks=['final_time','final_reflexive','final_words','final_guadalupe','final_meaning_words','final_sol_vocab'];
  for (const key of translationBanks) for (const item of FINAL_BANKS[key]) {
    if(item.direct) continue;
    const spanish=item.prompt; const mapped=FINAL_SPANISH_ALTERNATIVES[spanish] || []; const alternatives=spanish.includes('/') ? (mapped.length?mapped:[spanish]) : [spanish,...mapped];
    const cues={
      'cuál':'which / what (selecting from options)', 'di/dile':'tell him or her! (tú command)', 'supo/saber':'he or she found out', 'dar/dadas':'to give (infinitive)',
      'había':'there was / there were (ongoing background, imperfect)', 'hubo':'there was / there occurred (completed event, preterite)',
      'quedar':'to remain (non-pronominal infinitive)', 'quedarse':'to stay or remain (pronominal infinitive)',
      'sabía':'knew (ongoing knowledge)', 'supe':'found out (when the answer became known)', 'tenía':'had (ongoing possession or state)', 'tuve':'got; had (as a completed event)',
      'podía':'could; was able to (ongoing ability)', 'pude':'managed to; succeeded in (one attempt)', 'no pude':'failed to; could not (one attempt)', 'quería':'wanted (ongoing desire)', 'quise':'tried; wanted (one attempt)', 'no quise':'refused; did not want to (a decision)'
    };
    const english=cues[spanish] || item.answer;
    item.sourceSpanish=spanish; item.sourceEnglish=english; item.prompt=`Translate into Spanish: ${english}.`;
    item.answer=alternatives[0]; item.variants=alternatives.slice(1); item.direct=true; item.translation=true;
    item.allowArticleDrop=true;
  }
  // These overlapping expressions are all present in the class time-word list.
  // Apply them only to translation questions, not grammar or sentence completion.
  const finalTimeSynonyms = [
    ['frecuentemente','con frecuencia','a menudo'],
    ['de vez en cuando','a veces'],
    ['normalmente','por lo general','de costumbre'],
    ['por fin','finalmente'],
    ['todos los días','cada día'],
    ['anoche','ayer por la noche']
  ];
  for (const item of FINAL_BANKS.final_time) {
    if (!item.translation && !item.id.startsWith('final-time-reverse-')) continue;
    const group=finalTimeSynonyms.find(words=>words.includes(item.answer));
    if (group) item.variants=[...new Set([...item.variants,...group.filter(word=>word!==item.answer)])];
  }
  const solSpanishContexts=[
    ['The gods spoke among themselves. Complete: Hablaron ___.','entre sí'],
    ['They began to make the clothes. Complete: ___ hacer la ropa.','se pusieron a'],
    ['He withdrew from the fire. Complete: Él ___ del fuego.','se retiró'],
    ['It was his turn. Complete: ___ a Tecuciztécatl.','le tocó'],
    ['He grabbed a rabbit. Complete: Él ___ un conejo.','agarró'],
    ['He threw the rabbit. Complete: Él ___ el conejo.','arrojó'],
    ['What remained of my life. Complete: Lo que ___ de mi vida.','quedaba'],
    ['The congratulations given to Nanoatzin. Complete: Las felicitaciones ___ a Nanoatzin.','dadas']
  ];
  for(let i=0;i<solSpanishContexts.length;i++) {
    const item=FINAL_BANKS.final_sol_vocab.find(x=>x.id===`final-sol-context-${i}`);
    [item.prompt,item.answer]=solSpanishContexts[i]; item.variants=[]; delete item.choices;
    item.accentSensitive=[2,3,4,5].includes(i);
  }
  FINAL_BANKS.final_guadalupe.push({id:'final-guadalupe-command-di',prompt:'Translate into Spanish: say! (tú command).',answer:'di',variants:[],direct:true,translation:true},{id:'final-guadalupe-saber',prompt:'Translate into Spanish: to know (infinitive).',answer:'saber',variants:[],direct:true,translation:true});
  // These are adjustable study proportions, not counts supplied by the teacher.
  const FINAL_MIX_TOPICS = [
    {key:'time',weight:10,banks:['final_time']},
    {key:'reflexive',weight:16,banks:['final_reflexive','final_reflexive_context']},
    {key:'irregular',weight:14,banks:['final_irregular','final_meanings','final_meaning_words']},
    {key:'special_verbs',weight:10,banks:['final_special_verbs']},
    {key:'words',weight:10,banks:['final_words']},
    {key:'activities',weight:12,banks:['final_activities','final_pictures']},
    {key:'sol',weight:14,banks:['final_sol_vocab']},
    {key:'guadalupe',weight:14,banks:['final_guadalupe']}
  ];
  const FINAL_GRAMMAR_TOPIC = {key:'grammar',weight:10,banks:['final_grammar']};
  FINAL_BANKS.final_mixed = FINAL_MIX_TOPICS.flatMap(topic => topic.banks.flatMap(key => FINAL_BANKS[key].map(item => ({...item, variants:[...item.variants], finalTopic:topic.key})))).reduce((result,item)=>{
    const prior=result.find(other=>other.prompt===item.prompt && !!other.direct===!!item.direct && (!item.direct || other.answer===item.answer));
    if (prior && !item.direct) prior.variants=[...new Set([...prior.variants,...item.answer.split(';').map(x=>x.trim()),...item.variants])];
    else if (!prior) result.push(item);
    return result;
  },[]);

  function recordFinalProgress(state,id,correct) {
    if (!id) return;
    const progress=state.finalProgress ||= {clock:0,items:{}};
    progress.items ||= {};
    progress.clock=(Number(progress.clock)||0)+1;
    const previous=progress.items[id]||{streak:0};
    const streak=correct?Math.min(2,(previous.streak||0)+1):0;
    // Intervals count answered Final questions, so breaks and reloads do not age cards.
    progress.items[id]={streak,missed:!correct,due:progress.clock+(correct?(streak>=2?60:8):3)};
  }
  function finalPickItem(app,key) {
    const hidden=app.state.hiddenItems||{};
    const session=app.activeSession;
    const study=session ? (session.finalStudy ||= {topicCounts:{},cycles:{}}) : {topicCounts:{},cycles:{}};
    let pool=FINAL_BANKS[key], scope=key;
    if (key==='final_mixed') {
      const topics=[...FINAL_MIX_TOPICS];
      if (app.state.settings.modulesEnabled.final_grammar) topics.push(FINAL_GRAMMAR_TOPIC);
      const candidates=topics.map(topic=>({topic,items:(topic.key==='grammar'?FINAL_BANKS.final_grammar:FINAL_BANKS.final_mixed.filter(x=>x.finalTopic===topic.key)).filter(item=>!hidden[item.id])})).filter(x=>x.items.length);
      if (!candidates.length) return null;
      // Weighted fair selection keeps short sessions balanced without making a large bank dominate.
      const min=Math.min(...candidates.map(x=>(study.topicCounts[x.topic.key]||0)/x.topic.weight));
      const tied=candidates.filter(x=>(study.topicCounts[x.topic.key]||0)/x.topic.weight===min);
      const choice=tied[Math.floor(Math.random()*tied.length)];
      study.topicCounts[choice.topic.key]=(study.topicCounts[choice.topic.key]||0)+1;
      pool=choice.items; scope=`mixed:${choice.topic.key}`;
    }
    const available=pool.filter(item=>!hidden[item.id]); if (!available.length) return null;
    const cycle=study.cycles[scope] ||= {seen:new Set(),failed:new Set(),retried:new Set()};
    const progress=app.state.finalProgress || {clock:0,items:{}};
    const records=progress.items||{}, clock=progress.clock||0;
    let eligible=available.filter(item=>!cycle.seen.has(item.id) || (cycle.failed.has(item.id)&&!cycle.retried.has(item.id)) || (records[item.id]?.missed && records[item.id].due<=clock));
    if (!eligible.length) {cycle.seen.clear();cycle.failed.clear();cycle.retried.clear();eligible=available;}
    const recent=new Set((app.finalRecentIds||[]).slice(-3));
    const fresh=eligible.filter(item=>!recent.has(item.id)); if(fresh.length) eligible=fresh;
    const scores=app.state.itemScores||{}, stats=app.state.userStats||{};
    // Misses return after a short gap; never-seen items come before familiar ones.
    const missed=eligible.filter(item=>records[item.id]?.missed && records[item.id].due<=clock || (!records[item.id] && stats[item.id]?.attempts>stats[item.id]?.correct && (scores[item.id]??2)<=2));
    const unseen=eligible.filter(item=>!records[item.id] && !(stats[item.id]?.attempts>0));
    const ready=eligible.filter(item=>!records[item.id] || records[item.id].due<=clock);
    if (missed.length) eligible=missed;
    else if (unseen.length) eligible=unseen;
    else if (ready.length) eligible=ready;
    else { const earliest=Math.min(...eligible.map(item=>records[item.id].due)); eligible=eligible.filter(item=>records[item.id].due===earliest); }
    const weights=eligible.map(item=>{
      const prior=stats[item.id]; const score=scores[item.id];
      if(cycle.failed.has(item.id)&&!cycle.retried.has(item.id)) return 6;
      if(!prior || !prior.attempts) return 4;
      return Math.max(1,6-(Number.isFinite(score)?score:2));
    });
    let draw=Math.random()*weights.reduce((a,b)=>a+b,0), chosen=eligible[eligible.length-1];
    for(let i=0;i<eligible.length;i++){draw-=weights[i];if(draw<0){chosen=eligible[i];break;}}
    if(cycle.seen.has(chosen.id)) cycle.retried.add(chosen.id);
    cycle.seen.add(chosen.id);
    return {item:chosen,scope};
  }
  function finalNormalize(value) {
    // Accept common spelling slips in frecuencia without changing grammar or meaning.
    return String(value||'').toLocaleLowerCase().normalize('NFD').replace(/[\u0300\u0301\u0308]/g,'').normalize('NFC').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\bfrequencia\b/g,'frecuencia').replace(/\bfrequentemente\b/g,'frecuentemente').replace(/\s+/g,' ').trim();
  }
  // Allow a missing tilde on ñ only in the direction of the expected answer.
  function finalKeyboardMatch(entered, expected) {
    return entered.length===expected.length && [...expected].every((letter,i)=>letter===entered[i] || (letter==='ñ' && entered[i]==='n'));
  }
  function finalAlternativesNote(question, response, matchedAnswer) {
    if (!Array.isArray(question.finalAnswers)) return '';
    const entered=finalNormalize(response), seen=new Set([entered, finalNormalize(matchedAnswer)]);
    const alternatives=question.finalAnswers.filter(answer=>{
      const normalized=finalNormalize(answer);
      if (!normalized || seen.has(normalized)) return false;
      seen.add(normalized); return true;
    });
    return alternatives.length ? `<br><small>Also accepted: ${alternatives.map(escapeHtml).join('; ')}</small>` : '';
  }
  function finalQuestion(app,key) {
    const picked=finalPickItem(app,key); if(!picked)return null; const {item,scope}=picked;
    const answers=item.direct?[item.answer,...item.variants]:[...item.answer.split(';').map(x=>x.trim()),...item.variants];
    // Curated spelling variants apply only to English vocabulary responses.
    if (!item.direct) for (const answer of [...answers]) {
      const aliases={yesterday:['yesturday'],frequently:['frecuently','frequenty'],occasionally:['ocasionally','ocassionally'],normally:['normaly'],finally:['finaly'],suddenly:['sudddenly']};
      answers.push(...(aliases[answer.toLowerCase()]||[]));
    }
    const source=key==='final_mixed' ? (scope==='mixed:grammar'?FINAL_BANKS.final_grammar:FINAL_BANKS.final_mixed.filter(other=>other.finalTopic===item.finalTopic)) : FINAL_BANKS[key];
    // Draw conjugation distractors from comparable forms so choices practice the intended skill.
    let comparable=source;
    const activity=item.id.match(/^final-(activity|picture)-(plural-)?(\d+)-(\d+)$/);
    const reflex=item.id.match(/^final-reflex-conjugation-(.+)-(\d)$/);
    const special=item.id.match(/^final-special-(.+)-(\d)-(.*)$/);
    const irregular=item.id.match(/^final-irregular-(.+)-(\d)$/);
    const regular=item.id.match(/^final-grammar-summer-(preterite|imperfect)-(.+)-(1s|2s|3s|1p|3p)$/);
    if(activity) comparable=source.filter(x=>x.id.startsWith(`final-${activity[1]}-${activity[2]||''}${activity[3]}-`));
    else if(reflex) comparable=source.filter(x=>x.id.startsWith(`final-reflex-conjugation-${reflex[1]}-`));
    else if(special) comparable=source.filter(x=>x.id.startsWith(`final-special-${special[1]}-${special[2]}-`));
    else if(irregular) comparable=source.filter(x=>x.id.startsWith(`final-irregular-${irregular[1]}-`));
    else if(regular) comparable=source.filter(x=>x.id.startsWith(`final-grammar-summer-${regular[1]}-${regular[2]}-`));
    else if(item.id.startsWith('final-time-reverse-')) comparable=source.filter(x=>x.id.startsWith('final-time-reverse-'));
    const exclusions=new Set(answers.map(finalNormalize));
    const possible=pool=>[...new Set(pool.filter(other=>other.id!==item.id && !!other.direct===!!item.direct && (!item.translation || !!other.translation) && !other.answer.split(';').some(part=>exclusions.has(finalNormalize(part)))).map(other=>other.answer))];
    const distractors=shuffle(possible(comparable)).slice(0,activity?.[1]==='picture'?1:3);
    if(activity?.[1]==='picture') {
      const sameTense=source.filter(other=>{const match=other.id.match(/^final-picture-(\d+)-(\d+)$/);return match && match[1]!==activity[3] && match[2]===activity[4];});
      for(const answer of shuffle(possible(sameTense))) if(distractors.length<3 && !distractors.includes(answer))distractors.push(answer);
    }
    // Some forms coincide; use other questions in the section if more choices are needed.
    for(const answer of shuffle(possible(source))) if(distractors.length<3 && !distractors.includes(answer))distractors.push(answer);
    let options=item.choices ? [...item.choices] : [item.answer,...distractors];
    if (/^final-reflex-context-[0-4]$/.test(item.id) || /^final-reflex-more-[1-4]$/.test(item.id)) options=['me','te','se','nos'];
    if (['final-grammar-concept-2','final-grammar-concept-3','final-grammar-concept-4'].includes(item.id)) options=['weather','emotion','time'];
    if(item.id.startsWith('final-question-context-')) options=[item.answer,...shuffle(['por qué','porque','dónde','adónde','de dónde'].filter(x=>x!==item.answer)).slice(0,3)];
    if(item.id.startsWith('final-grammar-summer-choice-') || ['final-grammar-concept-0','final-grammar-concept-1','final-grammar-concept-5','final-grammar-concept-6'].includes(item.id)) options=['preterite','imperfect'];
    options=shuffle(options);
    const picture=item.visual ? `<div class="final-activity-picture" role="img" aria-label="Picture: ${escapeHtml(item.visual.description)}" style="background-position:${(item.visual.frame%3)*50}% ${Math.floor(item.visual.frame/3)*50}%"></div>` : '';
    return {module:key,id:item.id,finalCoverageKey:scope,finalTopic:item.finalTopic||null,mode:'text',prompt:item.direct?`${escapeHtml(item.prompt)}${picture}`:`What does <strong>${escapeHtml(item.prompt)}</strong> mean?`,expectedDisplay:item.answer,acceptable:buildAcceptableAnswerSet(answers),finalAnswers:answers,subjects:item.subjects||[],allowArticleDrop:item.allowArticleDrop || item.id.startsWith('final-time-reverse-')?'spanish':null,accentSensitive:item.accentSensitive,options,correctIndex:options.indexOf(item.answer),explanation:item.explanation||''};
  }

  const modules = {
    test2_review: {
      generateQuestion(app) {
        const roll = Math.random();
        const timeItems=SUMMER_TIME_WORDS_POOL.map((item)=>({...item,id:`test2-${item.id}`}));
        const hidden=app.state.hiddenItems||{};
        const recent=new Set((app.recentByModule.test2_review||[]).slice(-5));
        const choose=(pool)=>{const available=pool.filter((item)=>!hidden[item.id]);const fresh=available.filter((item)=>!recent.has(item.id));return pickByWeakScore(fresh.length?fresh:available,app.state.itemScores,recent)||null;};
        if (roll < 0.18) {
          const item=choose(timeItems); if(!item)return null;
          return { module:'test2_review', id:`test2-${item.id}`, mode:'text', prompt:`Past-tense time words: translate <strong>${escapeHtml(item.en)}</strong>.`, expectedDisplay:item.sp, acceptable:buildAcceptableAnswerSet([item.sp]), explanation:'Time words provide clues: a single completed event often uses the preterite; habits and background often use the imperfect.', requireAccentExact:true };
        }
        if (roll < 0.38) {
          const size=2+(Math.random()<0.4?1:0);
          const available=TEST2_SCENE_BATCHES.filter((batch)=>batch.items.length===size&&!hidden[batch.id]&&batch.items.every((item)=>!hidden[item.id]));
          const batch=choose(available); if(!batch)return null; const selected=batch.items;
          const answer=selected.map(item=>item.answer).join(' → ');
          let patterns=['']; for(let i=0;i<selected.length;i++) patterns=patterns.flatMap(prefix=>['hacia','hizo','estaba haciendo'].map(form=>prefix?`${prefix} → ${form}`:form));
          const options=shuffle([answer,...shuffle([...new Set(patterns.filter(pattern=>pattern!==answer))]).slice(0,2)]);
          return { module:'test2_review', id:batch.id, mode:'mcq', prompt:`Rogelio narration · choose the form for each box in order:<br>${selected.map((item)=>`<strong>${item.cue}:</strong> ${item.context}`).join('<br>')}<br><small>Practice 2–3 boxes at a time. <a href="assets/test2-rogelio-source.pdf" target="_blank" rel="noopener">Open the original 16-box sheet</a>.</small>`, options, correctIndex:options.indexOf(answer), expectedDisplay:answer, explanation:selected.map(item=>`${item.cue}: ${item.why}`).join(' ') };
        }
        let item, prompt, answer, id, explanation;
        if (roll < 0.58) {
          item=choose(TEST2_REGULAR); if(!item)return null;
          ({verb:prompt,answer,id,explanation}= {verb:item.verb,answer:item.answer,id:`test2-${item.verb}-${item.personCode}-${item.tense}`,explanation:`${item.tense==='preterite'?'Preterite: a completed event.':'Imperfect: an ongoing or habitual past action.'} Use the ${item.person} form of ${item.verb}.`});
          prompt=`Conjugate ${item.verb} (${item.person}) in the ${item.tense}.`;
        } else {
          const item=choose(TEST2_IRREGULAR_ITEMS); if(!item)return null; const {verb,person}=item; answer=item.answer; id=item.id; prompt=`Conjugate ${verb} (${person}) in the preterite.`; explanation=`${verb} has an irregular preterite stem/form; learn ${answer} as a complete form.`;
        }
        return { module:'test2_review', id, mode:'text', prompt, expectedDisplay:answer, acceptable:new Set([normalizeLoose(answer)]), explanation, requireAccentExact:true };
      }
    },
    // === MODULE: DAYS ===
    days: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.days.slice(-3));
        const pool = DAYS_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = DAYS_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        const useMcq = !app.isNewModulesSpellingOnly() && Math.random() < 0.55;
        if (useMcq) {
          const correct = item.sp;
          const options = shuffle([correct, ...semanticDistractors(DAYS_POOL, correct, 3, (x) => x.sp)]);
          return {
            module: 'days',
            id: item.id,
            mode: 'mcq',
            prompt: `Choose the Spanish for <strong>${escapeHtml(item.en)}</strong>.`,
            options,
            correctIndex: options.indexOf(correct),
            expectedDisplay: item.sp,
            explanation: 'Days use same-category distractors.'
          };
        }
        return {
          module: 'days',
          id: item.id,
          mode: 'text',
          prompt: `Translate to Spanish: <strong>${escapeHtml(item.en)}</strong>`,
          expectedDisplay: item.sp,
          acceptable: buildAcceptableAnswerSet([item.sp, item.sp.replace(/^el\s+/, '')])
        };
      }
    },

    // === MODULE: MONTHS ===
    months: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.months.slice(-3));
        const pool = MONTHS_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = MONTHS_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        if (app.isNewModulesSpellingOnly()) {
          return {
            module: 'months',
            id: item.id,
            mode: 'text',
            prompt: `Translate to Spanish: <strong>${escapeHtml(item.en)}</strong>`,
            expectedDisplay: item.sp,
            acceptable: buildAcceptableAnswerSet(item.acceptable || [item.sp])
          };
        }
        const correct = item.sp;
        const options = shuffle([correct, ...semanticDistractors(MONTHS_POOL, correct, 3, (x) => x.sp)]);
        return {
          module: 'months',
          id: item.id,
          mode: 'mcq',
          prompt: `Choose the Spanish for <strong>${escapeHtml(item.en)}</strong>.`,
          options,
          correctIndex: options.indexOf(correct),
          expectedDisplay: item.sp,
          explanation: 'Months use same-category distractors.'
        };
      }
    },

    // === MODULE: SEASONS ===
    seasons: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.seasons.slice(-2));
        const pool = SEASONS_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = SEASONS_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        if (app.isNewModulesSpellingOnly()) {
          return {
            module: 'seasons',
            id: item.id,
            mode: 'text',
            prompt: `Translate to Spanish: <strong>${escapeHtml(item.en)}</strong>`,
            expectedDisplay: item.sp,
            acceptable: buildAcceptableAnswerSet([item.sp])
          };
        }
        const correct = item.sp;
        const options = shuffle([correct, ...semanticDistractors(SEASONS_POOL, correct, 3, (x) => x.sp)]);
        return {
          module: 'seasons',
          id: item.id,
          mode: 'mcq',
          prompt: `Choose the Spanish for <strong>${escapeHtml(item.en)}</strong>.`,
          options,
          correctIndex: options.indexOf(correct),
          expectedDisplay: item.sp,
          explanation: 'Seasons use same-category distractors.'
        };
      }
    },

    // === MODULE: TIME ===
    time: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.time.slice(-3));
        const pool = TIME_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = TIME_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        const useMcq = !app.isNewModulesSpellingOnly() && Math.random() < 0.3; // typing-first
        const expected = item.display;
        if (useMcq) {
          const near = TIME_POOL
            .filter(x => x.id !== item.id)
            .sort((a, b) => Math.abs((a.hour24 * 60 + a.minute) - (item.hour24 * 60 + item.minute)) - Math.abs((b.hour24 * 60 + b.minute) - (item.hour24 * 60 + item.minute)))
            .slice(0, 6);
          const distractors = semanticDistractors(near, expected, 3, (x) => x.display);
          const options = shuffle([expected, ...distractors]);
          return {
            module: 'time',
            id: item.id,
            mode: 'mcq',
            prompt: `Choose the best Spanish time phrase for <strong>${String(item.hour24).padStart(2, '0')}:${String(item.minute).padStart(2, '0')}</strong>.`,
            options,
            correctIndex: options.indexOf(expected),
            expectedDisplay: expected,
            explanation: 'Time distractors are plausible nearby variants.'
          };
        }
        return {
          module: 'time',
          id: item.id,
          mode: 'text',
          prompt: `Write this time in Spanish: <strong>${String(item.hour24).padStart(2, '0')}:${String(item.minute).padStart(2, '0')}</strong>`,
          expectedDisplay: expected,
          acceptableTime: buildTimeAcceptableSet(item),
          explanation: 'Accepts spelled and numeric variants (including 24h inputs).'
        };
      }
    },

    // === MODULE: COLORS ===
    colors: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.colors.slice(-3));
        const pool = COLORS_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = COLORS_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        if (app.isNewModulesSpellingOnly()) {
          return {
            module: 'colors',
            id: item.id,
            mode: 'text',
            prompt: `Translate to Spanish: <strong>${escapeHtml(item.en)}</strong>`,
            expectedDisplay: item.sp,
            acceptable: buildAcceptableAnswerSet([item.sp])
          };
        }
        const correct = item.sp;
        const conf = (COLOR_CONFUSABLES[normalizeLoose(item.sp)] || []).map((slug) => COLORS_POOL.find(c => normalizeLoose(c.sp) === slug)?.sp).filter(Boolean);
        const distractors = [];
        for (const d of conf) {
          if (d !== correct && !distractors.includes(d)) distractors.push(d);
          if (distractors.length >= 3) break;
        }
        if (distractors.length < 3) {
          for (const d of semanticDistractors(COLORS_POOL, correct, 5, (x) => x.sp)) {
            if (!distractors.includes(d)) distractors.push(d);
            if (distractors.length >= 3) break;
          }
        }
        const options = shuffle([correct, ...distractors.slice(0, 3)]);
        return {
          module: 'colors',
          id: item.id,
          mode: 'mcq',
          prompt: `Choose the Spanish for <strong>${escapeHtml(item.en)}</strong>.`,
          options,
          correctIndex: options.indexOf(correct),
          expectedDisplay: item.sp,
          explanation: 'Color distractors prioritize confusable colors.'
        };
      }
    },

    // === MODULE: MAYO MADNESS LEVEL 1 VOCAB ===
    mayo_madness_1: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.mayo_madness_1.slice(-3));
        const pool = MAYO_MADNESS_LEVEL_1_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = MAYO_MADNESS_LEVEL_1_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        const answers = item.acceptable || [item.sp];
        return {
          module: 'mayo_madness_1',
          id: item.id,
          mode: 'text',
          prompt: `Translate to Spanish: <strong>${escapeHtml(item.en)}</strong>`,
          expectedDisplay: item.sp,
          acceptable: buildAcceptableAnswerSet(answers)
        };
      }
    },

    // === MODULE: MAYO MADNESS LEVEL 2 VOCAB ===
    mayo_madness_2: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.mayo_madness_2.slice(-3));
        const pool = MAYO_MADNESS_LEVEL_2_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = MAYO_MADNESS_LEVEL_2_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        const answers = item.acceptable || [item.sp];
        return {
          module: 'mayo_madness_2',
          id: item.id,
          mode: 'text',
          prompt: `Translate to Spanish: <strong>${escapeHtml(item.en)}</strong>`,
          expectedDisplay: item.sp,
          acceptable: buildAcceptableAnswerSet(answers)
        };
      }
    },

    // === MODULE: MAYO MADNESS LEVEL 2 RAPID FIRE TRANSLATIONS ===
    rapid_translations_2: {
      generateQuestion(app) {
        return generateRapidFireQuestion(app, 'rapid_translations_2', RAPID_TRANSLATIONS_LEVEL_2_POOL);
      }
    },

    // === MODULE: RAPID FIRE REGULAR VERB CONJUGATIONS ===
    rapid_regular_verbs: {
      generateQuestion(app) {
        return generateRapidFireQuestion(app, 'rapid_regular_verbs', RAPID_REGULAR_VERB_POOL);
      }
    },

    // === MODULE: RAPID FIRE IRREGULAR VERB CONJUGATIONS ===
    rapid_irregular_verbs: {
      generateQuestion(app) {
        return generateRapidFireQuestion(app, 'rapid_irregular_verbs', RAPID_IRREGULAR_VERB_POOL);
      }
    },

    // === MODULE: MAYO MADNESS LEVEL 3 RAPID FIRE TRANSLATIONS ===
    mayo_madness_3_rapid_translations: {
      generateQuestion(app) {
        return generateRapidFireQuestion(app, 'mayo_madness_3_rapid_translations', MAYO_MADNESS_LEVEL_3_RAPID_TRANSLATIONS_POOL);
      }
    },

    // === MODULE: PRICES ===
    prices: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.prices.slice(-3));
        const pool = PRICES_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = PRICES_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        const amountLabel = `$${item.amount.toFixed(2)}`;
        return {
          module: 'prices',
          id: item.id,
          mode: 'text',
          prompt: `Write this price in Spanish words: <strong>${amountLabel}</strong>`,
          expectedDisplay: priceToSpanish(item.amount),
          acceptable: buildPriceAcceptableSet(item.amount),
          explanation: 'Write full Spanish words for dollars and centavos.'
        };
      }
    },

    // === MODULE: WEATHER ===
    weather: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.weather.slice(-3));
        const pool = WEATHER_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = WEATHER_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        return {
          module: 'weather',
          id: item.id,
          mode: 'text',
          prompt: `Translate to Spanish: <strong>${escapeHtml(item.en)}</strong>`,
          expectedDisplay: item.sp,
          acceptable: buildAcceptableAnswerSet(item.acceptable || [item.sp])
        };
      }
    },

    // === MODULE: CLOTHING ===
    clothing: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.clothing.slice(-3));
        const pool = CLOTHING_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = CLOTHING_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        return {
          module: 'clothing',
          id: item.id,
          mode: 'text',
          prompt: `Translate to Spanish: <strong>${escapeHtml(item.en)}</strong>`,
          expectedDisplay: item.sp,
          acceptable: buildAcceptableAnswerSet(item.acceptable || [item.sp])
        };
      }
    },

    // === MODULE: FOODS ===
    foods: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.foods.slice(-3));
        const pool = FOODS_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = FOODS_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        return {
          module: 'foods',
          id: item.id,
          mode: 'text',
          prompt: `Translate to Spanish: <strong>${escapeHtml(item.en)}</strong>`,
          expectedDisplay: item.sp,
          acceptable: buildAcceptableAnswerSet(item.acceptable || [item.sp])
        };
      }
    },

    // === MODULE: PRESENT_PROGRESSIVE ===
    present_progressive: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.present_progressive.slice(-4));
        const pool = PRESENT_PROGRESSIVE_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = PRESENT_PROGRESSIVE_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        const personCode = subjectToPersonCode(item.subject);
        const estar = conjugate('estar', 'present', personCode);
        const gerund = toSpanishGerund(item.infinitive);
        const expected = `${estar} ${gerund}`;
        return {
          module: 'present_progressive',
          id: item.id,
          mode: 'text',
          prompt: `Write in Spanish using present progressive: <strong>${escapeHtml(item.en)}</strong><br><small>Use <em>estar + gerundio</em>.</small>`,
          expectedDisplay: expected,
          acceptable: buildAcceptableAnswerSet([expected]),
          explanation: `Subject: ${escapeHtml(item.subject)} • Infinitive: ${escapeHtml(item.infinitive)}`
        };
      }
    },

    // === MODULE: SER_ESTAR ===
    ser_estar: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.ser_estar.slice(-4));
        const pool = SER_ESTAR_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = SER_ESTAR_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        return {
          module: 'ser_estar',
          id: item.id,
          mode: 'text',
          prompt: `Complete the blank with the correct conjugation:<br><strong>${escapeHtml(item.prompt)}</strong>${item.hint ? `<br><small>Hint: ${escapeHtml(item.hint)}</small>` : ''}`,
          expectedDisplay: item.expected,
          acceptable: buildAcceptableAnswerSet([item.expected]),
          explanation: 'Use the correctly conjugated form of ser/estar for this scenario.'
        };
      }
    },

    // === MODULE: GUSTAR ===
    gustar: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.gustar.slice(-4));
        const pool = GUSTAR_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = GUSTAR_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        return {
          module: 'gustar',
          id: item.id,
          mode: 'text',
          prompt: `Write in Spanish: <strong>${escapeHtml(item.prompt)}</strong>`,
          expectedDisplay: item.expected,
          acceptable: buildAcceptableAnswerSet([item.expected]),
          explanation: 'Match indirect object pronoun and gusta/gustan agreement.'
        };
      }
    },

    // === MODULE: DATES ===
    dates: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.dates.slice(-3));
        const pool = DATES_POOL.filter(x => !hidden[x.id] && !recent.has(x.id));
        const fallback = DATES_POOL.filter(x => !hidden[x.id]);
        const item = pickByWeakScore(pool.length ? pool : fallback, app.state.itemScores, recent);
        if (!item) return null;
        const promptDate = `${item.monthEn} ${englishOrdinal(item.day)}`;
        const expected = `el ${dateDayToSpanish(item.day)} de ${item.monthSp}`;
        const acceptedDates = item.day === 1 ? [expected, `el uno de ${item.monthSp}`] : [expected];
        return {
          module: 'dates',
          id: item.id,
          mode: 'text',
          prompt: `Write this date in full Spanish (not shorthand): <strong>${escapeHtml(promptDate)}</strong>`,
          expectedDisplay: expected,
          acceptable: buildAcceptableAnswerSet(acceptedDates),
          explanation: 'Use full written Spanish date format.'
        };
      }
    },

    summer_time_words: {
      generateQuestion(app) { return generateSummerTimeWordQuestion(app); }
    },

    summer_preterite: {
      generateQuestion(app) { return generateSummerConjugationQuestion(app, 'summer_preterite', SUMMER_PRETERITE_POOL, 'preterite'); }
    },

    summer_imperfect: {
      generateQuestion(app) { return generateSummerConjugationQuestion(app, 'summer_imperfect', SUMMER_IMPERFECT_POOL, 'imperfect'); }
    },

    summer_irregular_preterite: {
      generateQuestion(app) { return generateSummerConjugationQuestion(app, 'summer_irregular_preterite', SUMMER_IRREGULAR_PRETERITE_POOL, 'preterite', true); }
    },

    summer_irregular_imperfect: {
      generateQuestion(app) { return generateSummerConjugationQuestion(app, 'summer_irregular_imperfect', SUMMER_IRREGULAR_IMPERFECT_POOL, 'imperfect', true); }
    },

    summer_tense_choice: {
      generateQuestion(app) { return generateSummerTenseChoiceQuestion(app); }
    },

    summer_translations: {
      generateQuestion(app) { return generateSummerTranslationQuestion(app); }
    },

    honors_ordinal_numbers: {
      generateQuestion(app) { return generateOrdinalQuestion(app); }
    },

    honors_test1_review: {
      generateQuestion(app) { return generateHonorsTest1Question(app); }
    },

    guadalupe_vocab: {
      generateQuestion(app) {
        const hidden = app.state.hiddenItems;
        const recent = new Set(app.recentByModule.guadalupe_vocab.slice(-4));
        const candidates = GUADALUPE_VOCAB_POOL.filter(item => !hidden[item.id] && !recent.has(item.id));
        const pool = candidates.length ? candidates : GUADALUPE_VOCAB_POOL.filter(item => !hidden[item.id]);
        const item = pickByWeakScore(pool, app.state.itemScores, recent);
        if (!item) return null;
        return {
          module: 'guadalupe_vocab',
          id: item.id,
          mode: 'text',
          prompt: `Translate to Spanish: <strong>${escapeHtml(item.en)}</strong>`,
          expectedDisplay: item.sp,
          acceptable: buildAcceptableAnswerSet([item.sp, ...item.variants]),
          answerVariants: [item.sp, ...item.variants],
          hasAccent: /[áéíóúñüÁÉÍÓÚÑÜ]/.test(item.sp),
          explanation: item.explanation || 'Keep this card distinct from similar-looking words in the story.'
        };
      }
    },
    el_sol_y_la_luna_quiz: {
      generateQuestion(app) { return generateElSolYLunaQuestion(app); }
    },
    guadalupe_story_easy: {
      generateQuestion(app) { return generateGuadalupeComprehension(app, 'guadalupe_story_easy', GUADALUPE_STORY_EASY); }
    },
    guadalupe_story_hard: {
      generateQuestion(app) { return generateGuadalupeComprehension(app, 'guadalupe_story_hard', GUADALUPE_STORY_HARD); }
    },
    test_for_review: {
      generateQuestion(app) { return generateTestForReviewQuestion(app); }
    },
    irregular_preterite_group2: {
      generateQuestion(app) {
        const item = pickByWeakScore(GROUP2_ITEMS.filter(x => !app.state.hiddenItems[x.id]), app.state.itemScores, new Set((app.recentByModule.irregular_preterite_group2 || []).slice(-5)));
        if (!item) return null;
        const prompt = `Conjuga <strong>${item.verb}</strong> para <strong>${item.person}</strong> en el pretérito.`;
        if (!app.isNewModulesSpellingOnly() && Math.random() < 0.55) {
          const options = shuffle([item.answer, ...shuffle(GROUP2_ITEMS.filter(x => x.verb !== item.verb).map(x => x.answer)).slice(0, 3)]);
          return { module:'irregular_preterite_group2', id:item.id, mode:'mcq', prompt, options, correctIndex:options.indexOf(item.answer), expectedDisplay:item.answer, explanation:`${item.verb} es irregular en el pretérito. Memoriza la forma completa: ${item.answer}.` };
        }
        return { module:'irregular_preterite_group2', id:item.id, mode:'text', prompt, expectedDisplay:item.answer, acceptable:buildAcceptableAnswerSet([item.answer]), requireAccentExact:false, explanation:`${item.verb} es irregular en el pretérito. Forma correcta: ${item.answer}.` };
      }
    },
    test3_review: {
      generateQuestion(app) {
        const roll = Math.random();
        if (roll < 0.40) return generateGuadalupeComprehension(app, 'test3_review', [...GUADALUPE_STORY_EASY, ...GUADALUPE_STORY_HARD]);
        if (roll < 0.60) {
          const pool = GUADALUPE_VOCAB_POOL.filter(x => !app.state.hiddenItems[x.id]).map(x => ({ ...x, sourceId: x.id, progressId: `test3-${x.id}` }));
          const item = pickByWeakScore(pool, app.state.itemScores, new Set(app.recentByModule.test3_review || []));
          if (!item) return null;
          const definition = GUADALUPE_SPANISH_DEFINITIONS[item.sp];
          const otherDefinitions = GUADALUPE_VOCAB_POOL.filter(x => x.id !== item.id).map(x => GUADALUPE_SPANISH_DEFINITIONS[x.sp]).filter(Boolean);
          const options = shuffle([definition, ...shuffle(otherDefinitions).slice(0, 3)]);
          return { module:'test3_review', id:`test3-${item.id}`, mode:'mcq', prompt:`¿Qué expresión del vocabulario corresponde a esta descripción?<br><strong>${escapeHtml(definition)}</strong>`, options, correctIndex:options.indexOf(definition), expectedDisplay:definition, explanation:`La expresión correcta es “${item.sp}”. ${item.explanation || ''}` };
        }
        if (roll < 0.86) {
          const pool = Math.random() < 0.78 ? GROUP2_ITEMS : SUMMER_IRREGULAR_PRETERITE_POOL;
          const available = pool.filter(x => !app.state.hiddenItems[x.id]).map(x => ({ ...x, sourceId: x.id, progressId: `test3-${x.id}` }));
          const item = pickByWeakScore(available, app.state.itemScores, new Set(app.recentByModule.test3_review || []));
          if (!item) return null;
          const answer = item.answer || conjugate(item.verb, 'preterite', item.person);
          const options = shuffle([answer, ...shuffle([...new Set(pool.map(x => x.answer || conjugate(x.verb, 'preterite', x.person)).filter(x => x !== answer))]).slice(0, 3)]);
          return { module:'test3_review', id:`test3-${item.sourceId || item.id}`, mode:'mcq', prompt:`Conjuga <strong>${item.verb}</strong> para <strong>${personLabel(item.person)}</strong> en el pretérito.`, options, correctIndex:options.indexOf(answer), expectedDisplay:answer, explanation:`Forma correcta: ${answer}. El Grupo 2 incluye tener, estar, dar, ver, poner y querer.` };
        }
        const item = pickByWeakScore(TEST3_MEANINGS, app.state.itemScores, new Set(app.recentByModule.test3_review || []));
        const options = shuffle([item.answer, ...item.distractors]);
        return { module:'test3_review', id:item.id, mode:'mcq', prompt:item.prompt, options, correctIndex:options.indexOf(item.answer), expectedDisplay:item.answer, explanation:'El pretérito presenta el resultado o el momento completado; el imperfecto suele describir estados, hábitos o situaciones en curso.' };
      }
    }
  };

  function generateGuadalupeComprehension(app, moduleKey, pool) {
    const hidden = app.state.hiddenItems || {};
    const recent = new Set((app.recentByModule[moduleKey] || []).slice(-4));
    const available = pool.filter(item => !hidden[item.id] && !recent.has(item.id));
    const fallback = pool.filter(item => !hidden[item.id]);
    const item = pickByWeakScore(available.length ? available : fallback, app.state.itemScores, recent);
    if (!item) return null;
    const options = shuffle([item.answer, ...item.distractors]);
    return { module:moduleKey, id:item.id, mode:'mcq', prompt:item.prompt, options, correctIndex:options.indexOf(item.answer), expectedDisplay:item.answer, acceptedAnswers:item.acceptedAnswers || [], explanation:`La respuesta correcta es: ${item.answer}.` };
  }

  function chooseSummerItem(app, moduleKey, pool, recentLimit = 4) {
    const hidden = app.state.hiddenItems;
    const recent = new Set((app.recentByModule[moduleKey] || []).slice(-recentLimit));
    const available = pool.filter(item => !hidden[item.id] && !recent.has(item.id));
    const fallback = pool.filter(item => !hidden[item.id]);
    return pickByWeakScore(available.length ? available : fallback, app.state.itemScores, recent);
  }

  function generateSummerTimeWordQuestion(app) {
    const item = chooseSummerItem(app, 'summer_time_words', SUMMER_TIME_WORDS_POOL, 5);
    if (!item) return null;
    return {
      module: 'summer_time_words', id: item.id, mode: 'text',
      prompt: `Translate this past-tense time phrase: <strong>${escapeHtml(item.en)}</strong>`,
      expectedDisplay: item.sp,
      acceptable: buildAcceptableAnswerSet([item.sp])
    };
  }

  function generateSummerConjugationQuestion(app, moduleKey, pool, tense, irregular = false) {
    const item = chooseSummerItem(app, moduleKey, pool, 5);
    if (!item) return null;
    const expected = `${item.prefix || ''}${conjugate(item.verb, tense, item.person)}`;
    const verbLabel = item.displayVerb || item.verb;
    return {
      module: moduleKey, id: item.id, mode: 'text', tense,
      prompt: `${irregular ? 'Conjugate this irregular verb' : 'Conjugate'}: <strong>${escapeHtml(verbLabel)}</strong> — <strong>${escapeHtml(personLabel(item.person))}</strong><br><small>${tense} tense${item.en ? ` • ${escapeHtml(item.en)}` : ''}</small>`,
      expectedDisplay: expected,
      acceptable: buildAcceptableAnswerSet([expected]),
      explanation: irregular
        ? (tense === 'imperfect' ? 'This is one of the packet’s three irregular imperfect verbs: ser, ir, or ver.' : 'This verb appears in the irregular preterite list from the summer packet.')
        : `${capitalize(tense)} endings are the focus of this drill.`
    };
  }

  function generateSummerTenseChoiceQuestion(app) {
    const item = chooseSummerItem(app, 'summer_tense_choice', SUMMER_TENSE_CHOICE_POOL, 4);
    if (!item) return null;
    const expected = conjugate(item.verb, item.tense, item.person);
    const options = shuffle(['preterite', 'imperfect']);
    return {
      module: 'summer_tense_choice', id: item.id, mode: 'mcq',
      prompt: `Which past tense fits this sentence?<br><strong>${escapeHtml(item.en)}</strong><br><small>Clue: ${escapeHtml(item.clue)}</small>`,
      options,
      correctIndex: options.indexOf(item.tense),
      expectedDisplay: expected,
      explanation: `The expected verb form is <strong>${escapeHtml(expected)}</strong>.`
    };
  }

  function generateSummerTranslationQuestion(app) {
    const item = chooseSummerItem(app, 'summer_translations', SUMMER_TRANSLATIONS_POOL, 3);
    if (!item) return null;
    return {
      module: 'summer_translations', id: item.id, mode: 'text',
      prompt: `Translate to Spanish:<br><strong>${escapeHtml(item.en)}</strong>`,
      expectedDisplay: item.sp,
      acceptable: buildAcceptableAnswerSet(item.acceptable)
    };
  }

  function chooseHonorsItem(app, moduleKey, pool, recentLimit = 6) {
    const hidden = app.state.hiddenItems;
    const recent = new Set((app.recentByModule[moduleKey] || []).slice(-recentLimit));
    const available = pool.filter((item) => !hidden[item.id] && !recent.has(item.id));
    const fallback = pool.filter((item) => !hidden[item.id]);
    return pickByWeakScore(available.length ? available : fallback, app.state.itemScores, recent);
  }

  function generateOrdinalQuestion(app) {
    const pool = ORDINAL_POOL;
    const item = chooseHonorsItem(app, 'honors_ordinal_numbers', pool, 5);
    if (!item) return null;
    return { module: 'honors_ordinal_numbers', id: item.id, mode: 'text', prompt: item.prompt, expectedDisplay: item.expectedDisplay, acceptable: buildAcceptableAnswerSet(item.acceptable), explanation: item.explanation || 'Ordinal numbers agree with the noun they describe.' };
  }

  function honorsQuota(app, section) {
    const quotas = { preterite: 6, imperfect: 6, vocabulary: 5, translation: 4, choice: 3 };
    return { target: Object.values(quotas).reduce((sum, value) => sum + value, 0), used: app.activeSession?.sectionCounts?.[section] || 0, max: quotas[section] };
  }

  function generateHonorsTest1Question(app) {
    const sections = ['preterite', 'imperfect', 'vocabulary', 'translation', 'choice'];
    const open = sections.filter((section) => honorsQuota(app, section).used < honorsQuota(app, section).max);
    // Quotas shape the beginning of a session; they never end practice.
    const section = pickRandom(open.length ? open : sections);
    let q;
    if (section === 'vocabulary') {
      const item = chooseHonorsItem(app, 'honors_test1_review', HONORS_TIME_WORDS, 5);
      if (!item) return null;
      q = { id: item.id, prompt: `Translate into Spanish: <strong>“${escapeHtml(item.en[0])}”</strong>`, expectedDisplay: item.sp, acceptable: [item.sp], explanation: 'Write the Spanish time expression. Accents are optional for correctness.' };
    } else if (section === 'translation') {
      const sourcePool = HONORS_PRETERITE_POOL.concat(HONORS_IMPERFECT_POOL);
      const item = chooseHonorsItem(app, 'honors_test1_review', sourcePool, 5);
      if (!item) return null;
      const form = honorsRegularConjugate(item.verb, item.tense, item.person);
      const person = HONORS_PERSONS_BY_CODE[item.person];
      const english = honorsEnglishTranslation(item.verb, item.tense, item.person);
      q = { id: `honors-translation-${item.id}`, prompt: `Translate to English: <strong>${escapeHtml(form)}</strong><br><small>Regular ${item.tense} form of ${escapeHtml(item.verb)}</small>`, expectedDisplay: english[0], acceptable: english, explanation: 'Acceptable English depends on the past-tense meaning; natural wording is welcome.' };
    } else if (section === 'choice') {
      const item = chooseHonorsItem(app, 'honors_test1_review', HONORS_CHOICE_POOL, 3);
      if (!item) return null;
      const options = shuffle(['preterite', 'imperfect']);
      q = { id: item.id, mode: 'mcq', prompt: `Choose the correct past tense:<br><strong>${escapeHtml(item.sentence)}</strong><br><small>Context: ${escapeHtml(item.clue)}</small>`, options, correctIndex: options.indexOf(item.tense), expectedDisplay: honorsRegularConjugate(item.verb, item.tense, item.person), explanation: `The expected form is <strong>${escapeHtml(honorsRegularConjugate(item.verb, item.tense, item.person))}</strong>.` };
    } else {
      const tense = section === 'preterite' ? 'preterite' : 'imperfect';
      const pool = tense === 'preterite' ? HONORS_PRETERITE_POOL : HONORS_IMPERFECT_POOL;
      const item = chooseHonorsItem(app, 'honors_test1_review', pool, 5);
      if (!item) return null;
      const form = honorsRegularConjugate(item.verb, tense, item.person);
      const person = HONORS_PERSONS_BY_CODE[item.person];
      const sentence = (item.person === '1s' && item.verb === 'hablar') ? 'Ayer, yo ___ con mi profesora.' : (item.person === '1p' && item.verb === 'comer') ? 'Después de clase, nosotros ___ juntos.' : null;
      const identifyInfinitive = !sentence && Math.random() < 0.18;
      q = { id: item.id, prompt: identifyInfinitive ? `Identify the infinitive: <strong>${escapeHtml(form)}</strong> (${tense})` : sentence ? `Complete the sentence (${tense}): <strong>${sentence}</strong>` : `Conjugate <strong>${escapeHtml(item.verb)}</strong> for <strong>${escapeHtml(person.display)}</strong> in the <strong>${tense}</strong>.`, expectedDisplay: identifyInfinitive ? item.verb : form, acceptable: [identifyInfinitive ? item.verb : form], explanation: identifyInfinitive ? 'Look past the ending to identify the regular infinitive.' : `${capitalize(tense)} regular ${verbType(item.verb).toUpperCase()} endings are the focus.` };
    }
    if (app.activeSession?.sectionCounts) app.activeSession.sectionCounts[section] = (app.activeSession.sectionCounts[section] || 0) + 1;
    const accepted = q.acceptable || [q.mode === 'mcq' ? q.options?.[q.correctIndex] : q.expectedDisplay].filter(Boolean);
    return { module: 'honors_test1_review', mode: q.mode || 'text', ...q, acceptable: q.acceptable instanceof Set ? q.acceptable : buildAcceptableAnswerSet(accepted) };
  }

  // --------------------------------------------
  // App
  // --------------------------------------------
  const App = {
    state: null,

    vocab: [],
    vocabById: new Map(),

    commandPool: [],
    reflexivePool: [],
    tensesPool: [],
    reflexiveIdSet: new Set(),
    tensesIdSet: new Set(),

    currentQuestion: null,
    answered: false,
    activeSession: null,
    sessionQuestionRecorded: false,

    // Numbers module (original behavior)
    currentNumber: null,
    practiceRequested: false,
    numbersStatus: '',

    // Rotation
    soloMode: null, // moduleKey or null
    recentByModule: {
      numbers: [],
      commands: [],
      vocab: [],
      mayo_madness_1: [],
      mayo_madness_2: [],
      rapid_translations_2: [],
      rapid_regular_verbs: [],
      rapid_irregular_verbs: [],
      mayo_madness_3_rapid_translations: [],
      reflexive: [],
      tenses: [],
      days: [],
      months: [],
      seasons: [],
      time: [],
      colors: [],
      prices: [],
      weather: [],
      clothing: [],
      foods: [],
      present_progressive: [],
      ser_estar: [],
      gustar: [],
      dates: [],
      summer_time_words: [],
      summer_preterite: [],
      summer_imperfect: [],
      summer_irregular_preterite: [],
      summer_irregular_imperfect: [],
      summer_tense_choice: [],
      summer_translations: [],
      guadalupe_vocab: [],
      el_sol_y_la_luna_quiz: [],
      guadalupe_story_easy: [],
      guadalupe_story_hard: [],
      irregular_preterite_group2: [],
      test3_review: [],
      test_for_review: []
    },

    saveTimer: null,
    lastFocus: null,
    isComposing: false,
    revealStage: 0,
    undoResetSnapshot: null,
    undoTimer: null,

    $: {},

    init() {
      try {
        this.cacheDom();
        for (const key of Object.keys(FINAL_NAMES)) this.$[`toggle_${key}`] = document.getElementById(`toggle_${key}`);
        this.organizeModuleSettings();
        this.ensureAriaLabels();
      // Load state
      this.state = getState();
      this.state.activeSessionDrafts = this.state.activeSessionDrafts || {};
      // One-time rollout migration: the quiz was initially released disabled,
      // so some returning learners already have an explicit false value saved.
      // Make the new class quiz available once, without overriding later choices.
      const solLunaMigrationKey = 'claro_migration_sol_luna_quiz_enabled_v1';
      try {
        if (localStorage.getItem(solLunaMigrationKey) !== 'done') {
          this.state.settings.modulesEnabled.el_sol_y_la_luna_quiz = true;
          saveState(this.state);
          localStorage.setItem(solLunaMigrationKey, 'done');
        }
      } catch (_) {}
      this.testForReviewMode = this.state.settings.testForReviewMode || 'easy';
      this.state.hiddenItems = this.state.hiddenItems || this.state.hiddenQuestions || {};
      this.state.hiddenQuestions = this.state.hiddenItems;
      this.state.moduleChoices = this.state.moduleChoices || { practiceMix: 50, showKeyHintStrip: false, newModulesAnswerMode: 'spelling', elSolYLunaContentMode: 'mixed' };
      this.state.itemScores = this.state.itemScores || {};
      this.state.answerHistory = this.state.answerHistory || {};
      Object.defineProperty(this.state.itemScores, '__practiceApp', { value: this, enumerable: false, configurable: true });
      this.ensureProfileAndAnalytics();
      const lastView = readLastViewCookie() || {};
      const requestedLevel = new URLSearchParams(window.location.search).get('class');
      const savedClass = this.state.lastClass;
      this.currentClass = ['spanish1a','spanish1b','spanish2'].includes(requestedLevel) ? requestedLevel : (['spanish1a','spanish1b','spanish2'].includes(savedClass) ? savedClass : (requestedLevel === 'spanish2' || this.state.lastLevel === 'spanish2' || lastView.level === 'spanish2' ? 'spanish2' : 'spanish1b'));
      this.currentLevel = this.currentClass === 'spanish2' ? 'spanish2' : 'spanish1';
      this.soloMode = this.state.lastModule || lastView.module || null;
      this.setLevel(this.currentClass, { historyMode: 'replace' });

      // Parse vocab
      this.vocab = parseQuizletBlock(QUIZLET_VOCAB_BLOCK);
      this.vocabById = new Map(this.vocab.map(v => [v.id, v]));

      // Checksum for list versioning
      const checksum = fnv1a32(QUIZLET_VOCAB_BLOCK);
      if (!this.state.vocabChecksum) this.state.vocabChecksum = checksum;
      // If list changed, we keep hiddenQuestions as-is (user intent), but we update checksum for export clarity.
      if (this.state.vocabChecksum !== checksum) {
        this.state.vocabChecksum = checksum;
        this.saveSoon();
      }

      this.buildPools();
      this.refreshSettingsUI();
      installModuleSharing(this);
      this.renderKeyHintStrip();

      // Auto-disable empty modules (edge case handling)
      this.ensureModuleAvailability();

      this.wireEvents();
      this.updateCountsRow();
      this.updateHiddenCountLabel();
      this.returnHome();

      // First-run overlay
      if (!this.state.settings.firstRunSeen && document.body.dataset.appId !== 'claro') {
        this.openModal(this.$.firstRunOverlay, this.$.firstRunGotItBtn);
      } else if (document.body.dataset.appId === 'claro') {
        this.state.settings.firstRunSeen = true;
        this.saveSoon();
      }

        // Questions are created when the user enters a dashboard. This keeps
        // dashboard state from leaking into the next practice session.
        this.runAutomatedChecks({ startup: true });
      } catch (err) {
        console.error('App init failed', err);
        try {
          if (this.$ && this.$.banner && this.$.bannerText) {
            this.showBanner('<strong>Startup error.</strong> Check console for details and reload.');
          }
        } catch (_) {}
      }
    },

    ensureAriaLabels() {
      const nodes = document.querySelectorAll('button, input, select, textarea');
      for (const el of nodes) {
        if (el.getAttribute('aria-label')) continue;
        const text = (el.textContent || el.value || '').trim();
        if (text) el.setAttribute('aria-label', text);
        else if (el.id) el.setAttribute('aria-label', el.id);
      }
    },

    organizeModuleSettings() {
      const section = document.querySelector('#moduleSettingsSection > .accordion-inner');
      if (!section || section.dataset.organized === 'true') return;
      const groups = [
        { title: 'Essentials', keys: ['numbers', 'commands', 'vocab'] },
        { title: 'Everyday topics', keys: ['days', 'months', 'seasons', 'time', 'colors'] },
        { title: 'Grammar', keys: ['reflexive', 'tenses', 'present_progressive', 'ser_estar', 'gustar'] },
        { title: 'Situations', keys: ['prices', 'weather', 'clothing', 'foods', 'dates'] },
        { title: 'Challenges', keys: ['mayo'] }
      ];
      const nodes = new Map();
      for (const key of ['numbers', 'commands', 'vocab', 'reflexive', 'tenses', 'days', 'months', 'seasons', 'time', 'colors', 'prices', 'weather', 'clothing', 'foods', 'present_progressive', 'ser_estar', 'gustar', 'dates']) {
        const node = section.querySelector(`#toggle_${key}`)?.closest('.toggle');
        if (node) nodes.set(key, node);
      }
      const mayo = section.querySelector('#mayoMadnessDetails');
      for (const groupInfo of groups) {
        const group = document.createElement('details');
        group.className = 'module-group';
        group.open = ['Essentials', 'Everyday topics', 'Grammar', 'Situations'].includes(groupInfo.title);
        const summary = document.createElement('summary');
        summary.textContent = groupInfo.title;
        const content = document.createElement('div');
        content.className = 'module-group-content';
        for (const key of groupInfo.keys) {
          const node = key === 'mayo' ? mayo : nodes.get(key);
          if (node) content.appendChild(node);
        }
        group.append(summary, content);
        section.appendChild(group);
      }
      section.dataset.organized = 'true';
    },

    cacheDom() {
      const $ = (id) => document.getElementById(id);
      this.$ = {
        subtitle: $('subtitle'),
        brandName: $('brandName'),
        headerLevel: $('headerLevel'),
        activeModuleLabel: $('activeModuleLabel'),
        activeModuleMeta: $('activeModuleMeta'),

        banner: $('banner'),
        bannerText: $('bannerText'),
        bannerRestoreBtn: $('bannerRestoreBtn'),
        bannerDismissBtn: $('bannerDismissBtn'),

        homeCard: $('homeCard'),
        homeModuleSummary: $('homeModuleSummary'),
        enterPracticeBtn: $('enterPracticeBtn'),
        resumeSessionNote: $('resumeSessionNote'),
        homeSettingsBtn: $('homeSettingsBtn'),
        allTimeAccuracy: $('allTimeAccuracy'),
        allTimeCorrect: $('allTimeCorrect'),
        allTimeAnsweredLabel: $('allTimeAnsweredLabel'),
        allTimeCurrentStreak: $('allTimeCurrentStreak'),
        allTimeBestStreak: $('allTimeBestStreak'),
        allTimeSessions: $('allTimeSessions'),
        profileNote: $('profileNote'),
        sessionHistory: $('sessionHistory'),
        sessionHistoryEmpty: $('sessionHistoryEmpty'),
        spanish1Tab: $('spanish1Tab'),
        spanish2Tab: $('spanish2Tab'),
        spanish1Panel: $('spanish1Panel'),
        spanish2Panel: $('spanish2Panel'),
        spanish2ModuleSummary: $('spanish2ModuleSummary'),
        backHomeBtn: $('backHomeBtn'),
        mainCard: $('mainCard'),
        sessionStats: $('sessionStats'),
        sessionCorrect: $('sessionCorrect'),
        sessionIncorrect: $('sessionIncorrect'),
        sessionAnswered: $('sessionAnswered'),
        sessionAccuracy: $('sessionAccuracy'),
        sessionStreak: $('sessionStreak'),
        endSessionBtn: $('endSessionBtn'),

        countsRow: $('countsRow'),

        // practice only
        soloNumbersBtn: $('soloNumbersBtn'),
        soloCommandsBtn: $('soloCommandsBtn'),
        soloVocabBtn: $('soloVocabBtn'),
        soloMayoMadnessBtn: $('soloMayoMadnessBtn'),
        soloMayoMadness1Btn: $('soloMayoMadness1Btn'),
        soloMayoMadness2Btn: $('soloMayoMadness2Btn'),
        soloRapidTranslations2Btn: $('soloRapidTranslations2Btn'),
        soloRapidRegularVerbsBtn: $('soloRapidRegularVerbsBtn'),
        soloRapidIrregularVerbsBtn: $('soloRapidIrregularVerbsBtn'),
        soloMayoMadness3RapidTranslationsBtn: $('soloMayoMadness3RapidTranslationsBtn'),
        soloReflexiveBtn: $('soloReflexiveBtn'),
        soloTensesBtn: $('soloTensesBtn'),
        soloDaysBtn: $('soloDaysBtn'),
        soloMonthsBtn: $('soloMonthsBtn'),
        soloSeasonsBtn: $('soloSeasonsBtn'),
        soloTimeBtn: $('soloTimeBtn'),
        soloColorsBtn: $('soloColorsBtn'),
        soloPricesBtn: $('soloPricesBtn'),
        soloWeatherBtn: $('soloWeatherBtn'),
        soloClothingBtn: $('soloClothingBtn'),
        soloFoodsBtn: $('soloFoodsBtn'),
        soloPresentProgressiveBtn: $('soloPresentProgressiveBtn'),
        soloSerEstarBtn: $('soloSerEstarBtn'),
        soloGustarBtn: $('soloGustarBtn'),
        soloDatesBtn: $('soloDatesBtn'),
        soloHonorsOrdinalBtn: $('soloHonorsOrdinalBtn'),
        soloHonorsTest1Btn: $('soloHonorsTest1Btn'),
        soloGuadalupeVocabBtn: $('soloGuadalupeVocabBtn'),
        soloOffBtn: $('soloOffBtn'),
        soloSelect: $('soloSelect'),
        soloOffMobileBtn: $('soloOffMobileBtn'),
        keyHintStrip: $('keyHintStrip'),

        neverBtn: $('neverBtn'),

        // numbers
        numbersSection: $('numbersSection'),
        numbersTitle: $('numbersTitle'),
        numbersLead: $('numbersLead'),
        numberDisplay: $('numberDisplay'),
        numberSpanish: $('numberSpanish'),
        numberTypingBlock: $('numberTypingBlock'),
        numberAnswerInput: $('numberAnswerInput'),
        numberFeedback: $('numberFeedback'),
        revealBtn: $('revealBtn'),
        submitNumberBtn: $('submitNumberBtn'),
        nextNumbersBtn: $('nextNumbersBtn'),
        practiceBtn: $('practiceBtn'),
        practiceIndicator: $('practiceIndicator'),
        numbersHint: $('numbersHint'),
        numbersGuideBtn: $('numbersGuideBtn'),

        // qa
        qaSection: $('qaSection'),
        qaTitle: $('qaTitle'),
        qaPrompt: $('qaPrompt'),
        mcqBlock: $('mcqBlock'),
        mcqList: $('mcqList'),
        textBlock: $('textBlock'),
        accentToolbar: $('accentToolbar'),
        answerInput: $('answerInput'),
        submitBtn: $('submitBtn'),
        nextQBtn: $('nextQBtn'),
        feedback: $('feedback'),

        // settings modal
        settingsBtn: $('settingsBtn'),
        settingsOverlay: $('settingsOverlay'),
        settingsCloseBtn: $('settingsCloseBtn'),
        settingsIntro: $('settingsIntro'),

        toggle_numbers: $('toggle_numbers'),
        toggle_commands: $('toggle_commands'),
        toggle_vocab: $('toggle_vocab'),
        mayoMadnessDetails: $('mayoMadnessDetails'),
        mayoSubmoduleList: $('mayoSubmoduleList'),
        toggle_mayo_madness: $('toggle_mayo_madness'),
        toggle_mayo_madness_1: $('toggle_mayo_madness_1'),
        toggle_mayo_madness_2: $('toggle_mayo_madness_2'),
        toggle_rapid_translations_2: $('toggle_rapid_translations_2'),
        toggle_rapid_regular_verbs: $('toggle_rapid_regular_verbs'),
        toggle_rapid_irregular_verbs: $('toggle_rapid_irregular_verbs'),
        toggle_mayo_madness_3_rapid_translations: $('toggle_mayo_madness_3_rapid_translations'),
        toggle_reflexive: $('toggle_reflexive'),
        toggle_tenses: $('toggle_tenses'),
        toggle_days: $('toggle_days'),
        toggle_months: $('toggle_months'),
        toggle_seasons: $('toggle_seasons'),
        toggle_time: $('toggle_time'),
        toggle_colors: $('toggle_colors'),
        toggle_prices: $('toggle_prices'),
        toggle_weather: $('toggle_weather'),
        toggle_clothing: $('toggle_clothing'),
        toggle_foods: $('toggle_foods'),
        toggle_present_progressive: $('toggle_present_progressive'),
        toggle_ser_estar: $('toggle_ser_estar'),
        toggle_gustar: $('toggle_gustar'),
        toggle_dates: $('toggle_dates'),
        toggle_final_sol_vocab: $('toggle_final_sol_vocab'),
        toggle_summer_time_words: $('toggle_summer_time_words'),
        toggle_summer_preterite: $('toggle_summer_preterite'),
        toggle_summer_imperfect: $('toggle_summer_imperfect'),
        toggle_summer_irregular_preterite: $('toggle_summer_irregular_preterite'),
        toggle_summer_irregular_imperfect: $('toggle_summer_irregular_imperfect'),
        toggle_summer_tense_choice: $('toggle_summer_tense_choice'),
        toggle_summer_translations: $('toggle_summer_translations'),
        toggle_honors_ordinal_numbers: $('toggle_honors_ordinal_numbers'),
        toggle_honors_test1_review: $('toggle_honors_test1_review'),
        toggle_test2_review: $('toggle_test2_review'),
        toggle_guadalupe_vocab: $('toggle_guadalupe_vocab'),
        toggle_el_sol_y_la_luna_quiz: $('toggle_el_sol_y_la_luna_quiz'),
        elSolYLunaContentMode: $('elSolYLunaContentMode'),
        toggle_guadalupe_story_easy: $('toggle_guadalupe_story_easy'),
        toggle_guadalupe_story_hard: $('toggle_guadalupe_story_hard'),
        toggle_irregular_preterite_group2: $('toggle_irregular_preterite_group2'),
        toggle_test_for_review: $('toggle_test_for_review'),
        toggle_test3_review: $('toggle_test3_review'),
        testForReviewMode: $('testForReviewMode'),

        tense_present: $('tense_present'),
        tense_preterite: $('tense_preterite'),
        tense_imperfect: $('tense_imperfect'),
        tense_irregular_only: $('tense_irregular_only'),

        vocab_weighted: $('vocab_weighted'),
        vocab_uniform: $('vocab_uniform'),
        numbersMinRange: $('numbersMinRange'),
        numbersMinInput: $('numbersMinInput'),
        numbersMinValue: $('numbersMinValue'),
        numbersMaxRange: $('numbersMaxRange'),
        numbersMaxInput: $('numbersMaxInput'),
        numbersMaxValue: $('numbersMaxValue'),
        numbersRequireTyping: $('numbersRequireTyping'),
        numbersSequential: $('numbersSequential'),

        manageHiddenBtn: $('manageHiddenBtn'),
        hiddenCountLabel: $('hiddenCountLabel'),

        exportAllBtn: $('exportAllBtn'),
        importAllBtn: $('importAllBtn'),
        importAllFile: $('importAllFile'),
        resetBtn: $('resetBtn'),
        undoToast: $('undoToast'),
        undoToastText: $('undoToastText'),
        undoResetBtn: $('undoResetBtn'),
        practiceMixRange: $('practiceMixRange'),
        practiceMixValue: $('practiceMixValue'),
        prioritizeWeakQuestions: $('prioritizeWeakQuestions'),
        masterAfterTwoPerfect: $('masterAfterTwoPerfect'),
        newModulesMode_spelling: $('newModulesMode_spelling'),
        newModulesMode_mixed: $('newModulesMode_mixed'),
        toggleKeyHintStrip: $('toggleKeyHintStrip'),
        toggleDebugMode: $('toggleDebugMode'),
        runChecksBtn: $('runChecksBtn'),
        checksOutput: $('checksOutput'),


        // feedback
        feedbackBtn: $('feedbackBtn'),
        feedbackOverlay: $('feedbackOverlay'),
        feedbackCloseBtn: $('feedbackCloseBtn'),
        feedbackCancelBtn: $('feedbackCancelBtn'),
        feedbackForm: $('feedbackForm'),
        feedbackType: $('feedbackType'),
        feedbackModuleRequestField: $('feedbackModuleRequestField'),
        feedbackModuleRequest: $('feedbackModuleRequest'),
        feedbackMessage: $('feedbackMessage'),
        feedbackEmail: $('feedbackEmail'),
        feedbackWebsite: $('feedbackWebsite'),
        feedbackSubmitBtn: $('feedbackSubmitBtn'),
        feedbackStatus: $('feedbackStatus'),

        // end-session confirmation
        endSessionOverlay: $('endSessionOverlay'),
        endSessionCloseBtn: $('endSessionCloseBtn'),
        continueSessionBtn: $('continueSessionBtn'),
        pauseSessionBtn: $('pauseSessionBtn'),
        confirmEndSessionBtn: $('confirmEndSessionBtn'),
        endSessionSummary: $('endSessionSummary'),

        // numbers guide modal
        numbersGuideOverlay: $('numbersGuideOverlay'),
        numbersGuideCloseBtn: $('numbersGuideCloseBtn'),

        // hidden modal
        hiddenOverlay: $('hiddenOverlay'),
        hiddenCloseBtn: $('hiddenCloseBtn'),
        restoreSelectedBtn: $('restoreSelectedBtn'),
        restoreAllBtn: $('restoreAllBtn'),
        exportHiddenBtn: $('exportHiddenBtn'),
        importHiddenBtn: $('importHiddenBtn'),
        importHiddenFile: $('importHiddenFile'),
        importHiddenReplace: $('importHiddenReplace'),
        hiddenSummary: $('hiddenSummary'),
        hiddenList: $('hiddenList'),
        hiddenEmptyNote: $('hiddenEmptyNote'),

        // first run
        firstRunOverlay: $('firstRunOverlay'),
        firstRunCloseBtn: $('firstRunCloseBtn'),
        firstRunSkipBtn: $('firstRunSkipBtn'),
        firstRunGotItBtn: $('firstRunGotItBtn')
      };
    },

    wireEvents() {
      // Settings open/close
      this.$.settingsBtn.addEventListener('click', () => this.openSettings());
      this.$.enterPracticeBtn.addEventListener('click', () => this.enterPractice());
      this.$.homeSettingsBtn.addEventListener('click', () => this.openSettings());
      this.$.backHomeBtn.addEventListener('click', () => this.requestEndSession());
      this.$.spanish1Tab.addEventListener('click', () => this.setLevel('spanish1', { historyMode: 'push' }));
      this.$.spanish2Tab.addEventListener('click', () => this.setLevel('spanish2', { historyMode: 'push' }));
      this.$.settingsCloseBtn.addEventListener('click', () => this.closeModal(this.$.settingsOverlay));
      this.$.settingsOverlay.addEventListener('click', (e) => {
        if (e.target === this.$.settingsOverlay) this.closeModal(this.$.settingsOverlay);
      });


      // Feedback
      this.$.feedbackBtn.addEventListener('click', () => this.openFeedback());
      this.$.feedbackCloseBtn.addEventListener('click', () => this.closeModal(this.$.feedbackOverlay));
      this.$.feedbackCancelBtn.addEventListener('click', () => this.closeModal(this.$.feedbackOverlay));
      this.$.feedbackOverlay.addEventListener('click', (e) => {
        if (e.target === this.$.feedbackOverlay) this.closeModal(this.$.feedbackOverlay);
      });
      this.$.feedbackForm.addEventListener('submit', (e) => this.submitFeedback(e));
      this.$.feedbackType.addEventListener('change', () => this.updateFeedbackTypeUI());
      window.addEventListener('popstate', () => {
        const level = new URLSearchParams(window.location.search).get('class');
        this.setLevel(level, { historyMode: 'none' });
      });

      // Session lifecycle
      this.$.endSessionBtn.addEventListener('click', () => this.requestEndSession());
      this.$.endSessionCloseBtn.addEventListener('click', () => this.resumePracticeSession());
      this.$.continueSessionBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.resumePracticeSession();
      });
      this.$.confirmEndSessionBtn.addEventListener('click', () => this.finishPracticeSession());
      this.$.pauseSessionBtn.addEventListener('click', () => this.pausePracticeSession());
      this.$.endSessionOverlay.addEventListener('click', (e) => {
        if (e.target === this.$.endSessionOverlay) this.closeModal(this.$.endSessionOverlay);
      });
      window.addEventListener('pagehide', () => {
        if (!this.activeSession) return;
        this.syncActiveSessionDraft();
        saveState(this.state);
      });
      this.$.toggle_mayo_madness.addEventListener('click', (e) => e.stopPropagation());
      this.$.toggle_mayo_madness.addEventListener('change', () => {
        this.state.settings.mayoMadnessEnabled = !!this.$.toggle_mayo_madness.checked;
        if (!this.state.settings.mayoMadnessEnabled && this.currentQuestion && isMayoMadnessKey(this.currentQuestion.module)) {
          this.soloMode = null;
          this.nextQuestion({ keepFeedback: false });
        }
        this.saveSoon();
        this.refreshSettingsUI();
        this.updateCountsRow();
      });

      // Numbers guide
      this.$.numbersGuideBtn.addEventListener('click', () => this.openModal(this.$.numbersGuideOverlay, this.$.numbersGuideCloseBtn));
      this.$.numbersGuideCloseBtn.addEventListener('click', () => this.closeModal(this.$.numbersGuideOverlay));
      this.$.numbersGuideOverlay.addEventListener('click', (e) => {
        if (e.target === this.$.numbersGuideOverlay) this.closeModal(this.$.numbersGuideOverlay);
      });

      // Hidden manager
      this.$.manageHiddenBtn.addEventListener('click', () => this.openHiddenManager());
      this.$.hiddenCloseBtn.addEventListener('click', () => this.closeModal(this.$.hiddenOverlay));
      this.$.hiddenOverlay.addEventListener('click', (e) => {
        if (e.target === this.$.hiddenOverlay) this.closeModal(this.$.hiddenOverlay);
      });

      this.$.restoreSelectedBtn.addEventListener('click', () => this.restoreSelectedHidden());
      this.$.restoreAllBtn.addEventListener('click', () => this.restoreAllHidden());
      this.$.exportHiddenBtn.addEventListener('click', () => this.exportHidden());
      this.$.importHiddenBtn.addEventListener('click', () => this.$.importHiddenFile.click());
      this.$.importHiddenFile.addEventListener('change', (e) => this.importHiddenFile(e));

      // Banner
      this.$.bannerDismissBtn.addEventListener('click', () => this.hideBanner());
      this.$.bannerRestoreBtn.addEventListener('click', () => this.openHiddenManager());

      // Practice-only
      const soloButtons = [
        this.$.soloNumbersBtn,
        this.$.soloCommandsBtn,
        this.$.soloVocabBtn,
        this.$.soloMayoMadnessBtn,
        this.$.soloMayoMadness1Btn,
        this.$.soloMayoMadness2Btn,
        this.$.soloRapidTranslations2Btn,
        this.$.soloRapidRegularVerbsBtn,
        this.$.soloRapidIrregularVerbsBtn,
        this.$.soloMayoMadness3RapidTranslationsBtn,
        this.$.soloReflexiveBtn,
        this.$.soloTensesBtn,
        this.$.soloDaysBtn,
        this.$.soloMonthsBtn,
        this.$.soloSeasonsBtn,
        this.$.soloTimeBtn,
        this.$.soloColorsBtn,
        this.$.soloPricesBtn,
        this.$.soloWeatherBtn,
        this.$.soloClothingBtn,
        this.$.soloFoodsBtn,
        this.$.soloPresentProgressiveBtn,
        this.$.soloSerEstarBtn,
        this.$.soloGustarBtn,
        this.$.soloDatesBtn,
        this.$.soloHonorsOrdinalBtn,
        this.$.soloHonorsTest1Btn,
        this.$.soloGuadalupeVocabBtn
      ];
      for (const btn of soloButtons) {
        btn.addEventListener('click', () => {
          const moduleKey = btn.dataset.solo;
          this.setSoloMode(moduleKey);
        });
      }
      this.$.soloOffBtn.addEventListener('click', () => this.clearSoloMode());
      this.$.soloOffMobileBtn.addEventListener('click', () => this.clearSoloMode());
      this.$.soloSelect.addEventListener('change', () => {
        if (!this.$.soloSelect.value) this.clearSoloMode();
        else this.setSoloMode(this.$.soloSelect.value);
      });

      // "Never show again"
      this.$.neverBtn.addEventListener('click', () => this.hideCurrentQuestion());

      // Numbers buttons
      this.$.revealBtn.addEventListener('click', () => this.revealSpanishNumber());
      this.$.submitNumberBtn.addEventListener('click', () => this.submitNumberAnswer());
      this.$.nextNumbersBtn.addEventListener('click', () => this.nextQuestion({ keepFeedback: false }));
      this.$.practiceBtn.addEventListener('click', () => this.markNeedPractice());
      this.$.numberAnswerInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (this.answered) this.nextQuestion({ keepFeedback: false });
          else this.submitNumberAnswer();
        }
      });

      // Accent buttons
      this.$.accentToolbar.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-accent]');
        if (!btn) return;
        this.insertAccent(btn.dataset.accent);
      });

      // Submit/Next
      this.$.submitBtn.addEventListener('click', () => this.submitAnswer());
      this.$.nextQBtn.addEventListener('click', () => this.nextQuestion({ keepFeedback: false }));

      // Enter submits; if already answered, Enter moves Next.
      this.$.answerInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (this.answered) this.nextQuestion({ keepFeedback: false });
          else this.submitAnswer();
        }
      });
      this.$.answerInput.addEventListener('compositionstart', () => { this.isComposing = true; });
      this.$.answerInput.addEventListener('compositionend', () => { this.isComposing = false; });
      window.addEventListener('compositionstart', () => { this.isComposing = true; });
      window.addEventListener('compositionend', () => { this.isComposing = false; });

      // Settings toggles
      const moduleToggle = (key) => {
        const el = this.$['toggle_' + key];
        if (!el) {
          if (window.APP_DEBUG) console.warn('Missing module toggle element for', key);
          return;
        }
        el.addEventListener('change', () => {
          this.state.settings.modulesEnabled[key] = !!el.checked;
          if (key.startsWith('final_') && el.checked && key !== 'final_grammar') {
            const disable = key === 'final_mixed'
              ? MODULES.filter(m=>m.key.startsWith('final_') && m.key!=='final_mixed' && m.key!=='final_grammar').map(m=>m.key)
              : ['final_mixed'];
            for(const other of disable) { this.state.settings.modulesEnabled[other]=false; if(this.$['toggle_'+other])this.$['toggle_'+other].checked=false; }
            if(disable.includes(this.soloMode)) this.soloMode=null;
          }
          syncFinalMaster(this);
          // If user disables current solo module, clear solo
          if (!this.state.settings.modulesEnabled[key] && this.soloMode === key) this.soloMode = null;
          this.ensureModuleAvailability();
          this.saveSoon();
          this.updateCountsRow();
          this.updateHiddenCountLabel();

          // If everything got disabled, re-enable numbers as a sane default (unless it's empty too).
          if (!this.anyModuleEnabled()) {
            this.state.settings.modulesEnabled.numbers = true;
            this.ensureModuleAvailability();
            this.saveSoon();
          }

          // If current module just got disabled, move to next available question
          if (this.currentQuestion && !this.state.settings.modulesEnabled[this.currentQuestion.module]) {
            this.nextQuestion({ keepFeedback: false });
          }
        });
      };
      for (const m of MODULES) moduleToggle(m.key);
      document.getElementById('toggle_final_master')?.addEventListener('change', e=>{
        const keys=MODULES.filter(m=>m.key.startsWith('final_')).map(m=>m.key);
        if(e.target.checked) {
          if(!keys.some(key=>this.state.settings.modulesEnabled[key])) this.state.settings.modulesEnabled.final_mixed=true;
        } else {
          for(const key of keys) this.state.settings.modulesEnabled[key]=false;
          if(keys.includes(this.soloMode))this.soloMode=null;
        }
        this.ensureModuleAvailability(); this.refreshSettingsUI(); this.saveSoon();
        this.updateCountsRow(); this.updateHiddenCountLabel(); this.updateHomeSummary();
        if(this.currentQuestion?.module.startsWith('final_') && !this.state.settings.modulesEnabled[this.currentQuestion.module]) this.nextQuestion({keepFeedback:false});
      });
      this.$.testForReviewMode?.addEventListener('change', () => {
        this.testForReviewMode = this.$.testForReviewMode.value;
        this.state.settings.testForReviewMode = this.testForReviewMode;
        this.saveSoon();
        if (this.currentQuestion?.module === 'test_for_review') this.nextQuestion({ keepFeedback: false });
      });
      this.$.elSolYLunaContentMode?.addEventListener('change', () => {
        this.state.moduleChoices.elSolYLunaContentMode = ['vocabulary', 'comprehension'].includes(this.$.elSolYLunaContentMode.value) ? this.$.elSolYLunaContentMode.value : 'mixed';
        this.saveSoon();
        this.updateHomeSummary();
        if (this.currentQuestion?.module === 'el_sol_y_la_luna_quiz') this.nextQuestion({ keepFeedback: false });
      });

      // Tense checkboxes
      const tenseToggle = (tenseKey) => {
        const el = this.$['tense_' + tenseKey];
        el.addEventListener('change', () => {
          this.state.settings.tensesEnabled[tenseKey] = !!el.checked;
          // If tenses module enabled but none selected, restore present.
          if (this.state.settings.modulesEnabled.tenses && !this.anyTenseEnabled()) {
            this.state.settings.tensesEnabled.present = true;
            this.$.tense_present.checked = true;
            this.showBanner('No tenses selected. Present was re-enabled automatically.');
          }
          this.saveSoon();
          this.updateCountsRow();

          // If currently on a tenses question that is now disallowed, move on.
          if (this.currentQuestion && this.currentQuestion.module === 'tenses') {
            const t = this.currentQuestion.tense;
            if (!this.state.settings.tensesEnabled[t]) this.nextQuestion({ keepFeedback: false });
          }
        });
      };
      tenseToggle('present');
      tenseToggle('preterite');
      tenseToggle('imperfect');
      this.$.tense_irregular_only.addEventListener('change', () => {
        this.state.settings.tensesIrregularOnly = !!this.$.tense_irregular_only.checked;
        this.saveSoon();
        this.updateCountsRow();
        if (this.currentQuestion && this.currentQuestion.module === 'tenses' && !this.isTenseItemAllowed(this.currentQuestion)) {
          this.nextQuestion({ keepFeedback: false });
        }
      });

      this.$.numbersMinRange.addEventListener('input', () => this.applyNumbersRangeFromControls('minRange'));
      this.$.numbersMaxRange.addEventListener('input', () => this.applyNumbersRangeFromControls('maxRange'));
      this.$.numbersMinRange.addEventListener('change', () => this.ensureCurrentNumberInRange());
      this.$.numbersMaxRange.addEventListener('change', () => this.ensureCurrentNumberInRange());
      this.$.numbersMinInput.addEventListener('input', () => this.applyNumbersRangeFromControls('minInput'));
      this.$.numbersMaxInput.addEventListener('input', () => this.applyNumbersRangeFromControls('maxInput'));
      this.$.numbersMinInput.addEventListener('change', () => {
        this.refreshSettingsUI();
        this.ensureCurrentNumberInRange();
      });
      this.$.numbersMaxInput.addEventListener('change', () => {
        this.refreshSettingsUI();
        this.ensureCurrentNumberInRange();
      });
      this.$.numbersRequireTyping.addEventListener('change', () => {
        this.state.settings.numbersRequireTyping = !!this.$.numbersRequireTyping.checked;
        this.saveSoon();
        if (this.currentQuestion && this.currentQuestion.module === 'numbers') {
          this.renderQuestion(this.currentQuestion, { keepFeedback: false });
        }
      });
      this.$.numbersSequential.addEventListener('change', () => {
        this.state.settings.numbersSequential = !!this.$.numbersSequential.checked;
        this.practiceRequested = false;
        this.numbersStatus = this.state.settings.numbersSequential
          ? 'Order mode: next Numbers question will move through the range.'
          : '';
        this.saveSoon();
        if (this.currentQuestion && this.currentQuestion.module === 'numbers') {
          this.$.practiceIndicator.textContent = this.numbersStatus;
        }
      });

      // Vocab mode
      const modeRadios = [this.$.vocab_weighted, this.$.vocab_uniform];
      for (const r of modeRadios) {
        r.addEventListener('change', () => {
          if (r.checked) {
            this.state.settings.vocabMode = r.value;
            this.saveSoon();
          }
        });
      }

      this.$.practiceMixRange.addEventListener('input', () => {
        const v = Math.max(0, Math.min(100, parseInt(this.$.practiceMixRange.value, 10) || 50));
        this.state.moduleChoices.practiceMix = v;
        this.$.practiceMixValue.textContent = String(v);
        this.saveSoon();
      });
      this.$.prioritizeWeakQuestions.addEventListener('change', () => {
        this.state.settings.prioritizeWeakQuestions = this.$.prioritizeWeakQuestions.checked;
        this.saveSoon();
      });
      this.$.masterAfterTwoPerfect?.addEventListener('change', () => {
        this.state.settings.masterAfterTwoPerfect = this.$.masterAfterTwoPerfect.checked;
        this.saveSoon();
      });
      const newModulesModeRadios = [this.$.newModulesMode_spelling, this.$.newModulesMode_mixed];
      for (const r of newModulesModeRadios) {
        if (!r) continue;
        r.addEventListener('change', () => {
          if (!r.checked) return;
          this.state.moduleChoices.newModulesAnswerMode = r.value === 'mixed' ? 'mixed' : 'spelling';
          this.saveSoon();
        });
      }

      this.$.toggleKeyHintStrip.addEventListener('change', () => {
        const on = !!this.$.toggleKeyHintStrip.checked;
        this.state.moduleChoices.showKeyHintStrip = on;
        this.state.settings.showKeyHintStrip = on;
        this.renderKeyHintStrip();
        this.saveSoon();
      });

      this.$.toggleDebugMode.addEventListener('change', () => {
        window.APP_DEBUG = !!this.$.toggleDebugMode.checked;
      });

      this.$.runChecksBtn.addEventListener('click', () => this.runAutomatedChecks({ startup: false }));
      this.$.undoResetBtn.addEventListener('click', () => this.undoReset());

      // Export / Import / Reset
      this.$.exportAllBtn.addEventListener('click', () => this.exportAll());
      this.$.importAllBtn.addEventListener('click', () => this.$.importAllFile.click());
      this.$.importAllFile.addEventListener('change', (e) => this.importAllFile(e));
      this.$.resetBtn.addEventListener('click', () => this.resetAll());

      // First run close
      const closeFirstRun = () => {
        this.state.settings.firstRunSeen = true;
        this.saveSoon();
        this.closeModal(this.$.firstRunOverlay);
      };
      this.$.firstRunGotItBtn.addEventListener('click', closeFirstRun);
      this.$.firstRunSkipBtn.addEventListener('click', closeFirstRun);
      this.$.firstRunCloseBtn.addEventListener('click', closeFirstRun);
      this.$.firstRunOverlay.addEventListener('click', (e) => {
        if (e.target === this.$.firstRunOverlay) closeFirstRun();
      });

      // Global keyboard with IME + input-aware behavior.
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (this.closeTopModal()) e.preventDefault();
          return;
        }

        if (this.isComposing || e.isComposing) return;

        const ae = document.activeElement;
        const visibleFocus = ae && (ae.offsetWidth || ae.offsetHeight || ae.getClientRects().length);
        const typing = ae && visibleFocus && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable);
        if (typing) return;

        if (e.key === ' ') {
          e.preventDefault();
          this.handleRevealKey();
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          this.handleAdvanceKey();
          return;
        }
        if (e.key === 'ArrowLeft' && this.currentQuestion && this.currentQuestion.module === 'numbers') {
          e.preventDefault();
          this.markNeedPractice();
          return;
        }
        if (e.key === '?') {
          e.preventDefault();
          const help = document.querySelector('.help-details');
          if (help) help.open = !help.open;
          return;
        }
        if (e.key.toLowerCase() === 'n') {
          e.preventDefault();
          this.nextQuestion({ keepFeedback: false });
          return;
        }
        if (e.key.toLowerCase() === 'p') {
          e.preventDefault();
          if (this.currentQuestion?.module === 'numbers') this.markNeedPractice();
        }
      });
    },

    buildPools() {
      // Commands pool: one stable ID per (verb, form, pos/neg) as required schema.
      this.commandPool = [];
      for (const verb of COMMAND_VERBS) {
        for (const form of ['usted','nosotros']) {
          for (const pol of ['pos','neg']) {
            const id = `cmd-${slugify(verb)}-${form}-${pol}`;
            this.commandPool.push({ id, verb, form, pol });
          }
        }
      }

      // Reflexive pool: stable IDs conj-<verb>-present-<person>
      this.reflexivePool = [];
      this.reflexiveIdSet = new Set();
      for (const v of REFLEXIVE_VERBS) {
        for (const p of PERSONS) {
          const id = `conj-${slugify(v)}-present-${p.code}`;
          this.reflexivePool.push({ id, verb: v, tense: 'present', person: p.code });
          this.reflexiveIdSet.add(id);
        }
      }

      // Tenses pool: stable IDs conj-<verb>-<tense>-<person>
      this.tensesPool = [];
      this.tensesIdSet = new Set();
      for (const v of TENSE_VERBS) {
        for (const tense of ['present','preterite','imperfect']) {
          for (const p of PERSONS) {
            const id = `conj-${slugify(v)}-${tense}-${p.code}`;
            this.tensesPool.push({ id, verb: v, tense, person: p.code });
            this.tensesIdSet.add(id);
          }
        }
      }
    },

    refreshSettingsUI() {
      const honorsSection = document.getElementById('summerPrepSettings');
      const generalSection = document.getElementById('moduleSettingsSection');
      if (honorsSection) honorsSection.open = this.currentLevel === 'spanish2';
      if (generalSection && this.currentLevel !== 'spanish2') generalSection.open = true;
      // Module toggles
      for (const m of MODULES) {
        const el = this.$['toggle_' + m.key];
        if (!el) continue;
        el.checked = !!this.state.settings.modulesEnabled[m.key];
      }
      syncFinalMaster(this);
      if (this.$.testForReviewMode) this.$.testForReviewMode.value = this.testForReviewMode || 'easy';
      if (this.$.elSolYLunaContentMode) this.$.elSolYLunaContentMode.value = this.state.moduleChoices.elSolYLunaContentMode || 'mixed';
      if (this.$.toggle_mayo_madness) this.$.toggle_mayo_madness.checked = !!this.state.settings.mayoMadnessEnabled;

      // Tense toggles
      this.$.tense_present.checked = !!this.state.settings.tensesEnabled.present;
      this.$.tense_preterite.checked = !!this.state.settings.tensesEnabled.preterite;
      this.$.tense_imperfect.checked = !!this.state.settings.tensesEnabled.imperfect;
      this.$.tense_irregular_only.checked = !!this.state.settings.tensesIrregularOnly;

      const numbersRange = this.getNumbersRange();
      this.state.settings.numbersMin = numbersRange.min;
      this.state.settings.numbersMax = numbersRange.max;
      this.$.numbersMinRange.value = String(numbersRange.min);
      this.$.numbersMinInput.value = String(numbersRange.min);
      this.$.numbersMinValue.textContent = String(numbersRange.min);
      this.$.numbersMaxRange.value = String(numbersRange.max);
      this.$.numbersMaxInput.value = String(numbersRange.max);
      this.$.numbersMaxValue.textContent = String(numbersRange.max);
      this.$.numbersRequireTyping.checked = !!this.state.settings.numbersRequireTyping;
      this.$.numbersSequential.checked = !!this.state.settings.numbersSequential;
      this.updateNumbersRangeText();

      // Vocab mode
      if (this.state.settings.vocabMode === 'uniform') this.$.vocab_uniform.checked = true;
      else this.$.vocab_weighted.checked = true;
      this.$.prioritizeWeakQuestions.checked = this.state.settings.prioritizeWeakQuestions !== false;
      if (this.$.masterAfterTwoPerfect) this.$.masterAfterTwoPerfect.checked = !!this.state.settings.masterAfterTwoPerfect;

      this.$.practiceMixRange.value = String(this.state.moduleChoices.practiceMix ?? 50);
      this.$.practiceMixValue.textContent = String(this.state.moduleChoices.practiceMix ?? 50);
      const newMode = this.state.moduleChoices.newModulesAnswerMode === 'mixed' ? 'mixed' : 'spelling';
      if (newMode === 'mixed') this.$.newModulesMode_mixed.checked = true;
      else this.$.newModulesMode_spelling.checked = true;
      this.$.toggleKeyHintStrip.checked = !!this.state.moduleChoices.showKeyHintStrip;
      this.$.toggleDebugMode.checked = !!window.APP_DEBUG;

      // Enable/disable solo buttons based on enabled modules
      this.updateSoloButtonsDisabled();
    },

    updateSoloButtonsDisabled() {
      this.$.soloNumbersBtn.disabled = !this.isModulePracticeEnabled('numbers');
      this.$.soloCommandsBtn.disabled = !this.isModulePracticeEnabled('commands');
      this.$.soloVocabBtn.disabled = !this.isModulePracticeEnabled('vocab');
      this.$.soloMayoMadnessBtn.disabled = !this.isModulePracticeEnabled(MAYO_MADNESS_KEY);
      this.$.soloMayoMadness1Btn.disabled = !this.isModulePracticeEnabled('mayo_madness_1');
      this.$.soloMayoMadness2Btn.disabled = !this.isModulePracticeEnabled('mayo_madness_2');
      this.$.soloRapidTranslations2Btn.disabled = !this.isModulePracticeEnabled('rapid_translations_2');
      this.$.soloRapidRegularVerbsBtn.disabled = !this.isModulePracticeEnabled('rapid_regular_verbs');
      this.$.soloRapidIrregularVerbsBtn.disabled = !this.isModulePracticeEnabled('rapid_irregular_verbs');
      this.$.soloMayoMadness3RapidTranslationsBtn.disabled = !this.isModulePracticeEnabled('mayo_madness_3_rapid_translations');
      this.$.soloReflexiveBtn.disabled = !this.isModulePracticeEnabled('reflexive');
      this.$.soloTensesBtn.disabled = !this.isModulePracticeEnabled('tenses');
      this.$.soloDaysBtn.disabled = !this.isModulePracticeEnabled('days');
      this.$.soloMonthsBtn.disabled = !this.isModulePracticeEnabled('months');
      this.$.soloSeasonsBtn.disabled = !this.isModulePracticeEnabled('seasons');
      this.$.soloTimeBtn.disabled = !this.isModulePracticeEnabled('time');
      this.$.soloColorsBtn.disabled = !this.isModulePracticeEnabled('colors');
      this.$.soloPricesBtn.disabled = !this.isModulePracticeEnabled('prices');
      this.$.soloWeatherBtn.disabled = !this.isModulePracticeEnabled('weather');
      this.$.soloClothingBtn.disabled = !this.isModulePracticeEnabled('clothing');
      this.$.soloFoodsBtn.disabled = !this.isModulePracticeEnabled('foods');
      this.$.soloPresentProgressiveBtn.disabled = !this.isModulePracticeEnabled('present_progressive');
      this.$.soloSerEstarBtn.disabled = !this.isModulePracticeEnabled('ser_estar');
      this.$.soloGustarBtn.disabled = !this.isModulePracticeEnabled('gustar');
      this.$.soloDatesBtn.disabled = !this.isModulePracticeEnabled('dates');
      this.$.soloHonorsOrdinalBtn.disabled = !this.isModulePracticeEnabled('honors_ordinal_numbers');
      this.$.soloHonorsTest1Btn.disabled = !this.isModulePracticeEnabled('honors_test1_review');
      if(this.$.soloHonorsTest1Btn){const badge=this.$.soloHonorsTest1Btn.dataset.freeCount||'';this.$.soloHonorsTest1Btn.setAttribute('aria-label',`Practice Test 1 Review${badge?`, free session ${badge} questions`:''}`);}
      this.$.soloGuadalupeVocabBtn.disabled = !this.isModulePracticeEnabled('guadalupe_vocab');
    },

    renderKeyHintStrip() {
      const visible = !!this.state.moduleChoices.showKeyHintStrip;
      this.$.keyHintStrip.style.display = visible ? '' : 'none';
    },

    isNewModulesSpellingOnly() {
      return (this.state.moduleChoices.newModulesAnswerMode || 'spelling') === 'spelling';
    },

    getNumbersRange() {
      return normalizeNumberRange(this.state.settings.numbersMin, this.state.settings.numbersMax);
    },

    applyNumbersRangeFromControls(source) {
      const readValue = (rangeEl, inputEl, fallback, preferInput) => {
        const raw = preferInput ? inputEl.value : rangeEl.value;
        if (preferInput && raw.trim() === '') return null;
        return clampNumberBound(raw, fallback);
      };
      const minFromInput = source === 'minInput';
      const maxFromInput = source === 'maxInput';
      const min = readValue(this.$.numbersMinRange, this.$.numbersMinInput, 1, minFromInput);
      const max = readValue(this.$.numbersMaxRange, this.$.numbersMaxInput, 1000, maxFromInput);
      if (min == null || max == null) return;

      this.state.settings.numbersMin = min;
      this.state.settings.numbersMax = max;
      const range = this.getNumbersRange();
      this.$.numbersMinRange.value = String(min);
      this.$.numbersMaxRange.value = String(max);
      if (source !== 'minInput') this.$.numbersMinInput.value = String(min);
      if (source !== 'maxInput') this.$.numbersMaxInput.value = String(max);
      this.$.numbersMinValue.textContent = String(range.min);
      this.$.numbersMaxValue.textContent = String(range.max);
      this.updateNumbersRangeText();
      this.saveSoon();
      this.updateCountsRow();
    },

    ensureCurrentNumberInRange() {
      const range = this.getNumbersRange();
      if (this.currentQuestion && this.currentQuestion.module === 'numbers' && (this.currentQuestion.number < range.min || this.currentQuestion.number > range.max)) {
        this.nextQuestion({ forceModule: 'numbers', keepFeedback: false });
      }
    },

    updateNumbersRangeText() {
      const { min, max } = this.getNumbersRange();
      const rangeText = `${min}-${max}`;
      if (this.$.numbersTitle) this.$.numbersTitle.textContent = `Random Number (${rangeText})`;
      if (this.$.numbersLead) {
        this.$.numbersLead.innerHTML = this.state.settings.numbersRequireTyping
          ? `Type the Spanish spelling for numbers from <strong>${rangeText}</strong>${this.state.settings.numbersSequential ? ', in order' : ''}.`
          : `Reveal the Spanish spelling for <strong>${rangeText}</strong>${this.state.settings.numbersSequential ? ', in order' : ''}.`;
      }
    },

    openSettings() {
      this.refreshSettingsUI();
      this.updateHiddenCountLabel();
      this.openModal(this.$.settingsOverlay, this.$.toggle_numbers || this.$.settingsCloseBtn);
    },

    openHiddenManager() {
      this.rebuildHiddenList();
      this.openModal(this.$.hiddenOverlay, this.$.hiddenCloseBtn);
    },

    openModal(overlay, focusEl) {
      this.lastFocus = document.activeElement;
      overlay.hidden = false;
      overlay.style.display = 'flex';
      // Basic focus management
      setTimeout(() => {
        (focusEl || overlay.querySelector('button, input, [tabindex]:not([tabindex="-1"])'))?.focus?.();
      }, 0);
    },

    closeModal(overlay) {
      overlay.hidden = true;
      overlay.style.display = 'none';
      // Return focus
      if (this.lastFocus && this.lastFocus.focus) {
        setTimeout(() => this.lastFocus.focus(), 0);
      }
    },

    closeTopModal() {
      // Close in priority order
      const modals = [
        this.$.hiddenOverlay,
        this.$.endSessionOverlay,
        this.$.feedbackOverlay,
        this.$.settingsOverlay,
        this.$.numbersGuideOverlay,
        this.$.firstRunOverlay
      ];
      for (const m of modals) {
        if (m.style.display === 'flex') {
          this.closeModal(m);
          return true;
        }
      }
      return false;
    },

    isModulePracticeEnabled(moduleKey) {
      if (moduleKey === MAYO_MADNESS_KEY) return this.getEnabledMayoMadnessModules().length > 0;
      return !!this.state.settings.modulesEnabled[moduleKey] && (!isMayoMadnessKey(moduleKey) || !!this.state.settings.mayoMadnessEnabled);
    },

    getEnabledMayoMadnessModules() {
      if (!this.state.settings.mayoMadnessEnabled) return [];
      return MAYO_MADNESS_SUBMODULE_KEYS.filter((key) => this.state.settings.modulesEnabled[key] && this.getModuleCounts(key).available > 0);
    },












    openFeedback() {
      this.$.feedbackForm.reset();
      this.updateFeedbackTypeUI();
      this.setFeedbackStatus('Your feedback will be sent securely.', 'neutral');
      this.openModal(this.$.feedbackOverlay, this.$.feedbackMessage);
    },

    updateFeedbackTypeUI() {
      const requestingModule = this.$.feedbackType.value === 'module_request';
      this.$.feedbackModuleRequestField.hidden = !requestingModule;
      this.$.feedbackModuleRequest.required = requestingModule;
      this.$.feedbackMessage.placeholder = requestingModule
        ? 'What would you want to practice in this module, and what would make it useful?'
        : 'What should be improved?';
    },

    setFeedbackStatus(message, tone = 'neutral') {
      this.$.feedbackStatus.className = `feedback ${tone}`;
      this.$.feedbackStatus.textContent = message;
    },

    async submitFeedback(event) {
      event.preventDefault();
      const message = this.$.feedbackMessage.value.trim();
      const email = this.$.feedbackEmail.value.trim();
      const feedbackType = this.$.feedbackType.value;
      const requestedModule = this.$.feedbackModuleRequest.value.trim();
      if (!message) {
        this.setFeedbackStatus('Please write a little feedback first.', 'bad');
        this.$.feedbackMessage.focus();
        return;
      }
      if (!TALLY_FEEDBACK_URL) {
        this.setFeedbackStatus('Tally is not connected yet. Add the feedback form URL in app.js.', 'bad');
        return;
      }
      const tallyType = tallyFeedbackType(feedbackType);
      const tallyMessage = `Feedback type: ${tallyType}\n\n${feedbackType === 'module_request' ? `Requested module: ${requestedModule}\n\n` : ''}${message}`;
      openTallyForm(TALLY_FEEDBACK_URL, {
        form_type: 'feedback',
        app_name: APP_ID,
        feedback_type: tallyType,
        requested_module: requestedModule,
        message: tallyMessage,
        email,
        level: this.currentClass === 'spanish2' ? 'Spanish 2 Honors' : this.currentClass === 'spanish1a' ? 'Spanish 1A' : 'Spanish 1B',
        module: this.currentQuestion?.module || 'dashboard',
        source: 'feedback_button',
        dashboard: this.currentClass === 'spanish2' ? 'Spanish 2 Honors' : this.currentClass === 'spanish1a' ? 'Spanish 1A' : 'Spanish 1B',
        page_url: tallyReturnUrl('feedback_submitted')
      });
      this.setFeedbackStatus('Tally opened in a new tab. Submit your feedback there.', 'good');
      return;
      const submit = this.$.feedbackSubmitBtn;
      submit.disabled = true;
      submit.textContent = 'Sending…';
      this.setFeedbackStatus('Sending feedback…', 'neutral');
      try {
        const formData = new FormData(this.$.feedbackForm);
        formData.append('_subject', `Claro feedback · ${this.currentLevel || 'Spanish 1'}`);
        formData.append('level', this.currentLevel || 'spanish1');
        formData.append('module', this.currentQuestion?.module || 'dashboard');
        formData.append('url', window.location.href);
        const response = await fetch(this.$.feedbackForm.action, {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: formData
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Unable to send feedback.');
        this.$.feedbackForm.reset();
        this.setFeedbackStatus('Thanks — your feedback was sent.', 'good');
      } catch (error) {
        this.setFeedbackStatus(error.message || 'Could not send feedback. Please try again.', 'bad');
      } finally {
        submit.disabled = false;
        submit.textContent = 'Send feedback';
      }
    },

    // --------------------------------------------
    // Availability / edge-case auto-disable
    // --------------------------------------------
    anyTenseEnabled() {
      const t = this.state.settings.tensesEnabled;
      return !!(t.present || t.preterite || t.imperfect);
    },

    isTenseItemAllowed(item) {
      if (!item) return false;
      if (!this.state.settings.tensesEnabled[item.tense]) return false;
      if (!this.state.settings.tensesIrregularOnly) return true;
      return isIrregularForTense(item.verb, item.tense);
    },

    anyModuleEnabled() {
      return this.getEnabledModules().length > 0;
    },

    isModuleInCurrentLevel(module) {
      if (module.classId) return module.classId === this.currentClass;
      if (this.currentClass === 'spanish1a') return false;
      return this.currentLevel === 'spanish2' ? module.level === 2 : module.level !== 2;
    },

    getEnabledModules() {
      const list = MODULES.filter(m => this.isModuleInCurrentLevel(m)).map(m => m.key).filter(k => this.isModulePracticeEnabled(k));

      if (list.includes('final_mixed') && list.includes('final_grammar')) list.splice(list.indexOf('final_grammar'),1);

      if (this.soloMode === MAYO_MADNESS_KEY) {
        const mayoList = this.getEnabledMayoMadnessModules();
        if (mayoList.length) return mayoList;
        this.soloMode = null;
      }
      if (this.soloMode && this.isModulePracticeEnabled(this.soloMode)) return [this.soloMode];
      if (this.soloMode && !this.isModulePracticeEnabled(this.soloMode)) this.soloMode = null;

      return list;
    },

    ensureModuleAvailability() {
      // If a module has 0 available items, auto-disable it and notify.
      const messages = [];

      // Vocab can be empty if parsing/filtering removes everything.
      const counts = Object.fromEntries(MODULES.map((m) => [m.key, this.getModuleCounts(m.key)]));

      for (const m of MODULES) {
        const key = m.key;
        if (!this.state.settings.modulesEnabled[key]) continue;

        if (key === 'tenses' && !this.anyTenseEnabled()) {
          this.state.settings.tensesEnabled.present = true;
          this.$.tense_present.checked = true;
          messages.push('Tenses module had no tenses selected. Present was re-enabled.');
          continue;
        }

        if (counts[key].available === 0) {
          this.state.settings.modulesEnabled[key] = false;
          if (key === 'vocab' && counts[key].total === 0) {
            messages.push('Honors Vocab was auto-disabled because all entries overlap with dedicated modules or were filtered out.');
          } else {
            messages.push(`${m.name} was auto-disabled because it has 0 available items (all hidden, filtered out, or not configured).`);
          }
        }
      }

      this.updateSoloButtonsDisabled();
      this.refreshSettingsUI();
      this.updateCountsRow();
      this.updateHiddenCountLabel();
      this.saveSoon();

      if (messages.length) {
        this.showBanner(`<strong>Heads up:</strong><br>${messages.map(m => '• ' + m).join('<br>')}<br><small>Use “Restore hidden” to bring items back.</small>`);
      }

      // If everything is disabled, re-enable Numbers if possible.
      if (!this.anyModuleEnabled()) {
        if (counts.numbers.available > 0) {
          this.state.settings.modulesEnabled.numbers = true;
          this.saveSoon();
          const { min, max } = this.getNumbersRange();
          this.showBanner(`All modules were disabled. Numbers (${min}-${max}) was re-enabled.`);
        } else {
          this.showBanner('<strong>No practice items available.</strong> You appear to have hidden everything. Restore some hidden questions.');
        }
      }
    },

    registerContentModule(content) {
      if (!content || !['spanish1a','spanish1b','spanish2'].includes(content.class_id) || !Array.isArray(content.items) || !content.items.length) return false;
      const sourceSlug = String(content.slug || content.id || '').toLowerCase().replace(/[^a-z0-9_-]/g,'-').slice(0,80); const slug = `class-${content.class_id}-${sourceSlug}`; if (!sourceSlug || modules[slug]) return false;
      const items = content.items.filter(item => item && item.id && item.prompt && item.answer).map(item => ({...item,id:`${slug}:${item.id}`})); if (!items.length) return false;
      this.remoteModuleItems=this.remoteModuleItems||{};this.remoteModuleItems[slug]=items;
      const level=content.class_id==='spanish2'?2:1; MODULES.push({key:slug,name:String(content.title||'New module'),level,classId:content.class_id,category:'Class modules'});
      modules[slug]={generateQuestion:(app)=>{const all=app.remoteModuleItems?.[slug]||[];const difficulty=app.__claroStudyDifficulty;const subset=all.filter(x=>!difficulty||difficulty==='standard'||!x.difficulty||x.difficulty===difficulty);const pool=(subset.length?subset:all).filter(x=>!app.state.hiddenItems[x.id]);const item=pool[Math.floor(Math.random()*pool.length)];if(!item)return null;const acceptable=new Set([item.answer,...(item.acceptedAnswers||[]),...(item.accepted_answers||[])].map(x=>String(x).toLocaleLowerCase().trim()));return {module:slug,id:item.id,mode:'text',prompt:item.prompt,expectedDisplay:item.answer,acceptable,options:item.choices||item.options,correctIndex:item.correctIndex,explanation:item.explanation||'',difficulty:item.difficulty||'standard',hint:item.hint||''};}};
      this.state.settings.modulesEnabled[slug]=true;
      const section=document.querySelector('#moduleSettingsSection > .accordion-inner');if(section){const row=document.createElement('div');row.className='toggle remote-class-module';row.dataset.class=content.class_id;row.dataset.slug=sourceSlug;row.innerHTML='<div><div class="label"></div><div class="desc"></div></div><label><input type="checkbox"><span class="switch"></span></label>';row.querySelector('.label').textContent=String(content.title||'New module');row.querySelector('.desc').textContent=String(content.summary||'Class module · flashcards, typing, and multiple choice');const input=row.querySelector('input');input.id=`toggle_${slug}`;input.checked=true;input.setAttribute('aria-label',`Toggle ${content.title||'class module'}`);input.onchange=()=>{this.state.settings.modulesEnabled[slug]=input.checked;this.saveSoon();this.updateHomeSummary();};section.append(row);}
      this.refreshSettingsUI();this.updateHomeSummary();this.saveSoon();return true;
    },

    getModuleCounts(moduleKey) {
      const hidden = this.state.hiddenItems;
      if (FINAL_BANKS[moduleKey]) { const pool=FINAL_BANKS[moduleKey]; return {total:pool.length,available:pool.filter(item=>!hidden[item.id]).length}; }
      if (moduleKey === "final_sol_vocab") { const available = FINAL_SOL_POOL.filter(item => !hidden[item.id]).length; return {total: FINAL_SOL_POOL.length, available}; }

      if (moduleKey === 'numbers') {
        const { min, max } = this.getNumbersRange();
        const total = max - min + 1;
        const hiddenCount = Object.keys(hidden).filter((k) => {
          if (!k.startsWith('number-')) return false;
          const n = parseInt(k.replace('number-', ''), 10);
          return Number.isFinite(n) && n >= min && n <= max;
        }).length;
        return { total, available: Math.max(0, total - hiddenCount) };
      }

      if (moduleKey === 'vocab') {
        const total = this.vocab.length;
        let hiddenCount = 0;
        for (const v of this.vocab) if (hidden[v.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }

      if (moduleKey === 'commands') {
        const total = this.commandPool.length;
        let hiddenCount = 0;
        for (const c of this.commandPool) if (hidden[c.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }

      if (moduleKey === 'reflexive') {
        const total = this.reflexivePool.length;
        let hiddenCount = 0;
        for (const q of this.reflexivePool) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }

      if (moduleKey === 'tenses') {
        // Only count tenses currently enabled
        const totalAll = this.tensesPool.filter(q => this.isTenseItemAllowed(q)).length;
        let hiddenCount = 0;
        for (const q of this.tensesPool) {
          if (!this.isTenseItemAllowed(q)) continue;
          if (hidden[q.id]) hiddenCount++;
        }
        return { total: totalAll, available: Math.max(0, totalAll - hiddenCount) };
      }

      if (moduleKey === 'days') {
        const total = DAYS_POOL.length;
        let hiddenCount = 0;
        for (const q of DAYS_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }

      if (moduleKey === 'mayo_madness_1') {
        const total = MAYO_MADNESS_LEVEL_1_POOL.length;
        let hiddenCount = 0;
        for (const q of MAYO_MADNESS_LEVEL_1_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'mayo_madness_2') {
        const total = MAYO_MADNESS_LEVEL_2_POOL.length;
        let hiddenCount = 0;
        for (const q of MAYO_MADNESS_LEVEL_2_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'rapid_translations_2') {
        const total = RAPID_TRANSLATIONS_LEVEL_2_POOL.length;
        let hiddenCount = 0;
        for (const q of RAPID_TRANSLATIONS_LEVEL_2_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'rapid_regular_verbs') {
        const total = RAPID_REGULAR_VERB_POOL.length;
        let hiddenCount = 0;
        for (const q of RAPID_REGULAR_VERB_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'rapid_irregular_verbs') {
        const total = RAPID_IRREGULAR_VERB_POOL.length;
        let hiddenCount = 0;
        for (const q of RAPID_IRREGULAR_VERB_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'mayo_madness_3_rapid_translations') {
        const total = MAYO_MADNESS_LEVEL_3_RAPID_TRANSLATIONS_POOL.length;
        let hiddenCount = 0;
        for (const q of MAYO_MADNESS_LEVEL_3_RAPID_TRANSLATIONS_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'months') {
        const total = MONTHS_POOL.length;
        let hiddenCount = 0;
        for (const q of MONTHS_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'seasons') {
        const total = SEASONS_POOL.length;
        let hiddenCount = 0;
        for (const q of SEASONS_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'time') {
        const total = TIME_POOL.length;
        let hiddenCount = 0;
        for (const q of TIME_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'colors') {
        const total = COLORS_POOL.length;
        let hiddenCount = 0;
        for (const q of COLORS_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'prices') {
        const total = PRICES_POOL.length;
        let hiddenCount = 0;
        for (const q of PRICES_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'weather') {
        const total = WEATHER_POOL.length;
        let hiddenCount = 0;
        for (const q of WEATHER_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'clothing') {
        const total = CLOTHING_POOL.length;
        let hiddenCount = 0;
        for (const q of CLOTHING_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'foods') {
        const total = FOODS_POOL.length;
        let hiddenCount = 0;
        for (const q of FOODS_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'present_progressive') {
        const total = PRESENT_PROGRESSIVE_POOL.length;
        let hiddenCount = 0;
        for (const q of PRESENT_PROGRESSIVE_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'ser_estar') {
        const total = SER_ESTAR_POOL.length;
        let hiddenCount = 0;
        for (const q of SER_ESTAR_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'gustar') {
        const total = GUSTAR_POOL.length;
        let hiddenCount = 0;
        for (const q of GUSTAR_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }
      if (moduleKey === 'dates') {
        const total = DATES_POOL.length;
        let hiddenCount = 0;
        for (const q of DATES_POOL) if (hidden[q.id]) hiddenCount++;
        return { total, available: Math.max(0, total - hiddenCount) };
      }

      if (moduleKey === 'guadalupe_vocab') {
        const total = GUADALUPE_VOCAB_POOL.length;
        const hiddenCount = GUADALUPE_VOCAB_POOL.filter(item => hidden[item.id]).length;
        return { total, available: Math.max(0, total - hiddenCount) };
      }

      if (moduleKey === 'el_sol_y_la_luna_quiz') {
        const pool = getElSolYLunaPool(this.state.moduleChoices.elSolYLunaContentMode || 'mixed');
        const hiddenCount = pool.filter(item => hidden[item.id]).length;
        return { total: pool.length, available: Math.max(0, pool.length - hiddenCount) };
      }

      const extraPools = {
        guadalupe_story_easy: GUADALUPE_STORY_EASY,
        guadalupe_story_hard: GUADALUPE_STORY_HARD,
        test_for_review: [...TEST_FOR_REVIEW_POOLS.irregularPreterite,...TEST_FOR_REVIEW_POOLS.irregularImperfect,...TEST_FOR_REVIEW_USAGE_ITEMS,...TEST_FOR_REVIEW_MEANINGS],
        irregular_preterite_group2: GROUP2_ITEMS,
        test3_review: [...GUADALUPE_STORY_EASY, ...GUADALUPE_STORY_HARD, ...GUADALUPE_VOCAB_POOL.map(x => ({id:`test3-${x.id}`})), ...GROUP2_ITEMS.map(x => ({id:`test3-${x.id}`})), ...SUMMER_IRREGULAR_PRETERITE_POOL.map(x => ({id:`test3-${x.id}`})), ...TEST3_MEANINGS]
      }[moduleKey];
      if (extraPools) {
        const hiddenCount = extraPools.filter(item => hidden[item.id]).length;
        return { total:extraPools.length, available:Math.max(0, extraPools.length-hiddenCount) };
      }

      if (moduleKey === 'test2_review') {
        const pool = [...TEST2_REGULAR, ...TEST2_SCENES, ...TEST2_SCENE_BATCHES, ...TEST2_IRREGULAR_ITEMS, ...SUMMER_TIME_WORDS_POOL.map((item)=>({id:`test2-${item.id}`}))];
        const hiddenCount = pool.filter(item => hidden[item.id]).length;
        return { total: pool.length, available: Math.max(0, pool.length - hiddenCount) };
      }
      if (moduleKey === 'honors_ordinal_numbers' || moduleKey === 'honors_test1_review') {
        const pool = moduleKey === 'honors_ordinal_numbers'
          ? ORDINAL_POOL
          : HONORS_PRETERITE_POOL.concat(HONORS_IMPERFECT_POOL, HONORS_TIME_WORDS, HONORS_CHOICE_POOL);
        const hiddenCount = pool.filter(item => hidden[item.id]).length;
        return { total: pool.length, available: Math.max(0, pool.length - hiddenCount) };
      }

      if (this.remoteModuleItems?.[moduleKey]) { const pool=this.remoteModuleItems[moduleKey]; const hiddenCount=pool.filter(item=>hidden[item.id]).length; return {total:pool.length,available:Math.max(0,pool.length-hiddenCount)}; }
      const summerPool = {
        summer_time_words: SUMMER_TIME_WORDS_POOL,
        summer_preterite: SUMMER_PRETERITE_POOL,
        summer_imperfect: SUMMER_IMPERFECT_POOL,
        summer_irregular_preterite: SUMMER_IRREGULAR_PRETERITE_POOL,
        summer_irregular_imperfect: SUMMER_IRREGULAR_IMPERFECT_POOL,
        summer_tense_choice: SUMMER_TENSE_CHOICE_POOL,
        summer_translations: SUMMER_TRANSLATIONS_POOL
      }[moduleKey];
      if (summerPool) {
        const total = summerPool.length;
        const hiddenCount = summerPool.filter(item => hidden[item.id]).length;
        return { total, available: Math.max(0, total - hiddenCount) };
      }

      return { total: 0, available: 0 };
    },

    enterPractice() {
      // Don't start a session that cannot produce a question. Adapters can
      // filter unavailable modules or modules whose questions are hidden.
      const enabledModules = this.getEnabledModules();
      const availableModules = enabledModules.filter((key) => (this.getModuleCounts(key)?.available ?? 0) > 0);
      if (!availableModules.length) {
        this.openSettings();
        return;
      }
      this.$.homeCard.style.display = 'none';
      this.$.mainCard.style.display = 'block';
      document.body.classList.remove('home-mode');
      document.body.classList.add('practice-mode');
      this.$.mainCard.classList.add('is-entering');
      setTimeout(() => this.$.mainCard.classList.remove('is-entering'), 260);
      this.currentQuestion = null;
      this.currentNumber = null;
      this.practiceRequested = false;
      this.numbersStatus = '';
      this.startPracticeSession();
      this.nextQuestion({ keepFeedback: false });
      this.$.revealBtn?.focus?.();
    },

    setLevel(level, { historyMode = 'replace' } = {}) {
      const nextClass = ['spanish1a','spanish1b','spanish2'].includes(level) ? level : 'spanish1b';
      if (this.activeSession && this.currentClass && nextClass !== this.currentClass) {
        this.syncActiveSessionDraft();
        saveState(this.state);
        this.activeSession = null;
        this.currentQuestion = null;
        this.answered = false;
        this.lastAnswerCorrect = false;
        this.questionHadWrong = false;
        this.sessionQuestionRecorded = false;
        this.closeModal(this.$.endSessionOverlay);
        this.updateSessionStatsUI();
        this.returnHome();
      }
      this.currentClass = nextClass;
      this.currentLevel = this.currentClass === 'spanish2' ? 'spanish2' : 'spanish1';
      const url = new URL(window.location.href);
      url.searchParams.set('class', this.currentClass);
      if (historyMode === 'push') window.history.pushState({ class: this.currentLevel }, '', url);
      if (historyMode === 'replace') window.history.replaceState({ class: this.currentLevel }, '', url);
      this.updateDocumentTitle();
      if (this.state) {
        this.state.lastClass = this.currentClass;
        this.state.lastLevel = this.currentLevel;
        persistLastView({ level: this.currentLevel, module: this.state.lastModule || this.soloMode || null });
        this.saveSoon();
      }
      const spanish2 = this.currentClass === 'spanish2';
      const spanish1a = this.currentClass === 'spanish1a';
      const currentClassLabel = spanish2 ? 'Spanish 2 Honors' : spanish1a ? 'Spanish 1A' : 'Spanish 1B';
      const summerModules = MODULES.filter(m => m.level === 2);
      const enabledSummerModules = summerModules.filter(m => this.state?.settings?.modulesEnabled?.[m.key]);
      this.$.headerLevel.textContent = currentClassLabel;
      document.getElementById('appSwitcherButton')?.setAttribute('aria-label', `Claro. Current class: ${currentClassLabel}`);
      const classSwitcherLabel = document.getElementById('classSwitcherLabel');
      if (classSwitcherLabel) classSwitcherLabel.textContent = currentClassLabel;
      document.getElementById('classSwitcherButton')?.setAttribute('aria-label', `Choose class. Current class: ${currentClassLabel}`);
      document.querySelectorAll('#classSwitcherMenu [data-class]').forEach((option) => { const current = option.dataset.class === this.currentClass; option.classList.toggle('is-current', current); option.setAttribute('aria-current', current ? 'page' : 'false'); });
      this.$.spanish1Tab.classList.toggle('is-active', !spanish2);
      this.$.spanish2Tab.classList.toggle('is-active', spanish2);
      this.$.spanish1Tab.setAttribute('aria-selected', String(!spanish2));
      this.$.spanish2Tab.setAttribute('aria-selected', String(spanish2));
      this.$.spanish1Panel.hidden = spanish2 || spanish1a;
      this.$.spanish2Panel.hidden = !spanish2;
      const class1aPanel = document.getElementById('spanish1aPanel'); if (class1aPanel) class1aPanel.hidden = !spanish1a;
      document.querySelector('.dashboard-analytics')?.toggleAttribute('hidden', spanish1a);
      document.querySelector('.session-history')?.toggleAttribute('hidden', spanish1a);
      document.body.classList.toggle('level-spanish1', !spanish2);
      document.body.classList.toggle('class-spanish1a', spanish1a);
      document.body.classList.toggle('level-spanish2', spanish2);
      if (this.$.settingsIntro) {
        this.$.settingsIntro.textContent = spanish2
          ? 'Spanish 2 Honors modules. Choose only the drills you want today.'
          : spanish1a ? 'Spanish 1A starts with your teacher’s curriculum.' : 'Spanish 1B modules. Choose only the topics you want today.';
      }
      this.$.enterPracticeBtn.disabled = spanish1a || (spanish2 && enabledSummerModules.length === 0);
      this.$.enterPracticeBtn.textContent = spanish1a ? 'Modules are coming soon' : spanish2
        ? (enabledSummerModules.length ? 'Continue Spanish 2 Honors →' : 'Enable Spanish 2 Honors modules')
        : 'Continue Spanish 1B →';
      this.$.enterPracticeBtn.setAttribute('aria-label', spanish2
        ? (enabledSummerModules.length ? 'Start Spanish 2 Honors practice' : 'Enable Spanish 2 Honors modules')
        : spanish1a ? 'Modules coming soon for Spanish 1A' : 'Start Spanish 1B practice');
      if (this.$.spanish2ModuleSummary) {
        this.$.spanish2ModuleSummary.textContent = enabledSummerModules.length
          ? enabledSummerModules.map(m => m.name).join(', ')
          : 'No Spanish 2 Honors modules enabled yet';
      }
      if (document.body.classList.contains('home-mode')) this.updateHomeSummary();
    },

    updateDocumentTitle() {
      document.title = this.currentClass === 'spanish2' ? 'Claro — Spanish 2 Honors' : this.currentClass === 'spanish1a' ? 'Claro — Spanish 1A' : 'Claro — Spanish 1B';
    },

    ensureProfileAndAnalytics() {
      const profileId = this.state.profileId || readProfileId() || createProfileId();
      this.state.profileId = profileId;
      persistProfileId(profileId);
      this.state.practiceSessions = Array.isArray(this.state.practiceSessions) ? this.state.practiceSessions : [];
      let migratedSessions=false;for(const session of this.state.practiceSessions){if(!session.classId){session.classId=session.level==='spanish2'?'spanish2':'spanish1b';migratedSessions=true;}}
      try{this.__classStats=JSON.parse(localStorage.getItem('claro_class_stats_v1')||'null')}catch(_){this.__classStats=null}
      if(!this.__classStats){const sessions=this.state.practiceSessions;const honors=sessions.filter(x=>x.classId==='spanish2');this.__classStats={spanish1a:{answered:0,correct:0,currentStreak:0,bestStreak:0,sessions:0},spanish1b:{...(this.state.lifetimeStats||{answered:0,correct:0,currentStreak:0,bestStreak:0}),sessions:sessions.filter(x=>x.classId==='spanish1b').length},spanish2:{answered:honors.reduce((n,x)=>n+(x.answered||0),0),correct:honors.reduce((n,x)=>n+(x.correct||0),0),currentStreak:0,bestStreak:honors.reduce((n,x)=>Math.max(n,x.bestStreak||0),0),sessions:honors.length}};try{localStorage.setItem('claro_class_stats_v1',JSON.stringify(this.__classStats))}catch(_){}}
      if(migratedSessions)this.saveSoon();
      this.state.lifetimeStats = this.state.lifetimeStats || { answered: 0, correct: 0, currentStreak: 0, bestStreak: 0 };
    },

    formatPercent(correct, total) {
      return total ? `${Math.round((correct / total) * 100)}%` : '0%';
    },

    startPracticeSession() {
      const classId = this.currentClass || 'spanish1b';
      const priorDraft = this.state.activeSessionDrafts?.[classId];
      if (priorDraft) this.archiveSessionDraft(priorDraft);
      if (this.state.activeSessionDrafts) delete this.state.activeSessionDrafts[classId];
      this.finalRecentIds = [];
      this.activeSession = {
        id: `session-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        level: this.currentLevel === 'spanish2' ? 'spanish2' : 'spanish1',
        classId: this.currentClass || (this.currentLevel==='spanish2'?'spanish2':'spanish1b'),
        startedAt: new Date().toISOString(),
        answered: 0,
        correct: 0,
        incorrect: 0,
        currentStreak: 0,
        bestStreak: 0,
        masteredItems: new Set(),
        perfectByItem: {},
        modules: new Set(),
        sectionCounts: { preterite: 0, imperfect: 0, vocabulary: 0, translation: 0, choice: 0 },
        target: this.getSessionTarget()
      };
      this.sessionQuestionRecorded = false;
      this.lastAnswerCorrect = false;
      this.questionHadWrong = false;
      this.updateSessionStatsUI();
      this.saveSoon();
    },

    syncActiveSessionDraft() {
      if (!this.state || !this.activeSession || !this.currentQuestion?.id) return null;
      const session = this.activeSession;
      const question = this.currentQuestion;
      const acceptable = question.acceptable instanceof Set ? [...question.acceptable] : Array.isArray(question.acceptable) ? question.acceptable : [];
      const selected = this.$?.mcqList?.querySelector('input[type="radio"]:checked');
      const draft = {
        session: {
          id: session.id, level: session.level, classId: session.classId, startedAt: session.startedAt,
          answered: session.answered, correct: session.correct, incorrect: session.incorrect,
          currentStreak: session.currentStreak, bestStreak: session.bestStreak,
          masteredItems: [...(session.masteredItems || [])], perfectByItem: session.perfectByItem || {},
          modules: [...(session.modules || [])], sectionCounts: session.sectionCounts || {}, finalStudy: serializeFinalStudy(session.finalStudy), target: session.target
        },
        question: {
          id: question.id, module: question.module, mode: question.mode, prompt: question.prompt,
          expectedDisplay: question.expectedDisplay, acceptable, options: question.options || [],
          correctIndex: question.correctIndex, explanation: question.explanation, hint: question.hint,
          answerVariants: question.answerVariants || [], studyMode: !!question.studyMode, number: question.number,
          acceptableTime: question.acceptableTime ? [...question.acceptableTime] : [],
          requireAccentExact: !!question.requireAccentExact, differentTarget: !!question.differentTarget,
          finalAnswers: question.finalAnswers || null, subjects: question.subjects || [], allowArticleDrop: question.allowArticleDrop || null, accentSensitive: !!question.accentSensitive, finalCoverageKey: question.finalCoverageKey || null, finalTopic: question.finalTopic || null,
          targetAnswerNorm: question.targetAnswerNorm, targetAnswerDisplay: question.targetAnswerDisplay,
          studyItem: question.studyItem || null
        },
        answered: !!this.answered,
        lastAnswerCorrect: !!this.lastAnswerCorrect,
        questionHadWrong: !!this.questionHadWrong,
        sessionQuestionRecorded: !!this.sessionQuestionRecorded,
        soloMode: this.soloMode || null,
        savedAt: new Date().toISOString(),
        inputValue: this.$?.answerInput?.value || this.$?.numberAnswerInput?.value || '',
        selectedOptionIndex: selected ? Number(selected.value) : null,
        activity: document.getElementById('studyActivity')?.value || 'standard'
      };
      this.state.activeSessionDrafts ||= {};
      this.state.activeSessionDrafts[session.classId || this.currentClass || 'spanish1b'] = draft;
      return draft;
    },

    archiveSessionDraft(draft) {
      if (!draft?.session?.id) return;
      this.state.pausedPracticeSessions ||= [];
      this.state.pausedPracticeSessions = this.state.pausedPracticeSessions.filter(item => item?.session?.id !== draft.session.id);
      this.state.pausedPracticeSessions.push(draft);
      this.state.pausedPracticeSessions = this.state.pausedPracticeSessions.slice(-30);
    },

    resumeSavedPracticeSession(sessionId) {
      const classId = this.currentClass || 'spanish1b';
      const draft = this.state.pausedPracticeSessions?.find(item => item?.session?.id === sessionId)
        || (this.state.activeSessionDrafts?.[classId]?.session?.id === sessionId ? this.state.activeSessionDrafts[classId] : null);
      if (!draft?.question || !draft?.session || (!modules[draft.question.module] && !FINAL_BANKS[draft.question.module])) return false;
      this.state.pausedPracticeSessions = (this.state.pausedPracticeSessions || []).filter(item => item?.session?.id !== sessionId);
      this.state.activeSessionDrafts ||= {};
      this.state.activeSessionDrafts[classId] = draft;
      this.activeSession = { ...draft.session, modules: new Set(draft.session.modules || []), masteredItems: new Set(draft.session.masteredItems || []), perfectByItem: { ...(draft.session.perfectByItem || {}) }, finalStudy: restoreFinalStudy(draft.session.finalStudy) };
      this.soloMode = draft.soloMode && this.isModulePracticeEnabled(draft.soloMode) ? draft.soloMode : null;
      this.currentQuestion = {
        ...draft.question,
        acceptable: new Set(draft.question.acceptable || []),
        options: Array.isArray(draft.question.options) ? [...draft.question.options] : [],
        answerVariants: Array.isArray(draft.question.answerVariants) ? [...draft.question.answerVariants] : [],
        acceptableTime: new Set(draft.question.acceptableTime || [])
      };
      this.currentNumber = this.currentQuestion.module === 'numbers' ? this.currentQuestion.number : null;
      this.answered = false;
      this.lastAnswerCorrect = false;
      this.questionHadWrong = !!draft.questionHadWrong;
      this.sessionQuestionRecorded = false;
      this.$.homeCard.style.display = 'none';
      this.$.mainCard.style.display = 'block';
      document.body.classList.remove('home-mode');
      document.body.classList.add('practice-mode');
      this.renderQuestion(this.currentQuestion, { keepFeedback: false });
      this.answered = !!draft.answered;
      this.lastAnswerCorrect = !!draft.lastAnswerCorrect;
      this.questionHadWrong = !!draft.questionHadWrong;
      this.sessionQuestionRecorded = !!draft.sessionQuestionRecorded;
      if (draft.inputValue) {
        if (this.currentQuestion.module === 'numbers') setTimeout(() => { this.$.numberAnswerInput.value = draft.inputValue; }, 0);
        else this.$.answerInput.value = draft.inputValue;
      }
      if (Number.isInteger(draft.selectedOptionIndex)) {
        const radio = this.$.mcqList?.querySelector(`input[type="radio"][value="${draft.selectedOptionIndex}"]`);
        if (radio) radio.checked = true;
      }
      if (this.answered && this.currentQuestion.module === 'numbers') this.setNumberFeedback('Correct — press Next when you’re ready.', 'good');
      else if (this.answered) this.setFeedback('Correct — press Next when you’re ready.', 'good');
      else if (this.questionHadWrong) this.setFeedback('Not quite yet. Try again; get this one right to continue.', 'bad');
      if (this.currentQuestion.module === 'numbers') this.$.nextNumbersBtn.disabled = !this.lastAnswerCorrect;
      else this.$.nextQBtn.disabled = !this.lastAnswerCorrect;
      if (draft.answered && draft.activity === 'flashcards') {
        this.nextQuestion({ keepFeedback: false });
        return true;
      }
      this.updateSessionStatsUI();
      this.saveSoon();
      return true;
    },

    pausePracticeSession() {
      if (this.activeSession) {
        const draft = this.syncActiveSessionDraft();
        this.archiveSessionDraft(draft);
        delete this.state.activeSessionDrafts?.[this.activeSession.classId || this.currentClass || 'spanish1b'];
        saveState(this.state);
      }
      this.activeSession = null;
      this.currentQuestion = null;
      this.answered = false;
      this.lastAnswerCorrect = false;
      this.questionHadWrong = false;
      this.sessionQuestionRecorded = false;
      this.closeModal(this.$.endSessionOverlay);
      this.updateSessionStatsUI();
      this.returnHome();
    },

    getSessionTarget() {
      const enabled = this.getEnabledModules();
      if (enabled.length === 1 && enabled[0] === 'honors_ordinal_numbers') return 14;
      if (enabled.includes('honors_test1_review') || enabled.includes('test2_review')) return 24;
      return null;
    },

    getHonorsTest1SessionLimit() { return 24; },

    celebrateStreak() {
      const streakCard = this.$?.sessionStreak?.closest('.session-stat-streak');
      if (!streakCard) return;
      const sessionStats = this.$?.sessionStats;
      sessionStats?.classList.remove('streak-active');
      requestAnimationFrame(() => sessionStats?.classList.add('streak-active'));
      streakCard.classList.remove('streak-flare');
      requestAnimationFrame(() => streakCard.classList.add('streak-flare'));
      setTimeout(() => {
        streakCard.classList.remove('streak-flare');
        sessionStats?.classList.remove('streak-active');
      }, 1950);
    },

    updateSessionStatsUI() {
      const session = this.activeSession;
      if (!this.$?.sessionStats) return;
      this.$.sessionStats.style.display = session ? 'grid' : 'none';
      if (!session) return;
      this.$.sessionCorrect.textContent = String(session.correct);
      this.$.sessionIncorrect.textContent = String(session.incorrect);
      this.$.sessionAnswered.textContent = String(session.answered);
      this.$.sessionAccuracy.textContent = this.formatPercent(session.correct, session.answered);
      this.$.sessionStreak.textContent = String(session.currentStreak);
    },

    requestEndSession() {
      if (!this.activeSession) {
        this.returnHome();
        return;
      }
      const session = this.activeSession;
      const accuracy = this.formatPercent(session.correct, session.answered);
      this.$.endSessionSummary.innerHTML = `<strong>${session.correct} correct</strong> · ${session.incorrect} incorrect · ${session.answered} answered · ${accuracy} accuracy`;
      this.openModal(this.$.endSessionOverlay, this.$.continueSessionBtn);
    },

    resumePracticeSession() {
      this.closeModal(this.$.endSessionOverlay);
      document.body.classList.remove('home-mode');
      document.body.classList.add('practice-mode');
      if (this.currentQuestion?.mode === 'text') this.$.answerInput?.focus?.();
      else this.$.revealBtn?.focus?.();
    },

    finishPracticeSession() {
      if (!this.activeSession) return;
      const session = this.activeSession;
      const finalDraft = this.syncActiveSessionDraft();
      if (finalDraft) this.archiveSessionDraft(finalDraft);
      const endedAt = new Date();
      const startedAt = new Date(session.startedAt);
      const completed = {
        id: session.id,
        level: session.level,
        classId: session.classId || (session.level==='spanish2'?'spanish2':'spanish1b'),
        startedAt: session.startedAt,
        endedAt: endedAt.toISOString(),
        durationSeconds: Math.max(0, Math.round((endedAt - startedAt) / 1000)),
        answered: session.answered,
        correct: session.correct,
        incorrect: session.incorrect,
        bestStreak: session.bestStreak,
        modules: Array.from(session.modules)
      };
      this.state.practiceSessions = (this.state.practiceSessions || []).filter(item => item.id !== completed.id);
      this.state.practiceSessions.push(completed);
      this.state.practiceSessions = this.state.practiceSessions.slice(-50);
      delete this.state.activeSessionDrafts?.[session.classId || this.currentClass || 'spanish1b'];
      this.activeSession = null;
      this.sessionQuestionRecorded = false;
      this.currentQuestion = null;
      this.answered = false;
      this.lastAnswerCorrect = false;
      this.questionHadWrong = false;
      this.closeModal(this.$.endSessionOverlay);
      saveState(this.state);
      this.updateSessionStatsUI();
      this.returnHome();
    },

    recordSessionAnswer(correct) {
      if(this.sessionQuestionRecorded)return;this.sessionQuestionRecorded=true;
      if(!this.activeSession)this.startPracticeSession();const session=this.activeSession;session.answered++;
      if(correct){session.correct++;session.currentStreak++;session.bestStreak=Math.max(session.bestStreak,session.currentStreak);}else{session.incorrect++;session.currentStreak=0;}
      const q=this.currentQuestion;
      if (!correct && q?.finalCoverageKey) session.finalStudy?.cycles[q.finalCoverageKey]?.failed.add(q.id);
      if (q?.module?.startsWith('final_')) recordFinalProgress(this.state,q.id,correct);
      if(this.currentQuestion?.module)session.modules.add(this.currentQuestion.module);
      const totals=this.state.lifetimeStats||(this.state.lifetimeStats={answered:0,correct:0,currentStreak:0,bestStreak:0});totals.answered++;if(correct){totals.correct++;totals.currentStreak++;totals.bestStreak=Math.max(totals.bestStreak,totals.currentStreak);}else totals.currentStreak=0;
      const cls=this.currentClass||'spanish1b',perClass=this.__classStats?.[cls]||(this.__classStats[cls]={answered:0,correct:0,currentStreak:0,bestStreak:0,sessions:0});perClass.answered++;if(correct){perClass.correct++;perClass.currentStreak++;perClass.bestStreak=Math.max(perClass.bestStreak,perClass.currentStreak);}else perClass.currentStreak=0;
      try{localStorage.setItem('claro_class_stats_v1',JSON.stringify(this.__classStats))}catch(_){}this.updateSessionStatsUI();this.saveSoon();
    },

    updateDashboardAnalyticsUI() {
      if (!this.$?.allTimeAccuracy || !this.state) return;
      const stats = this.__classStats?.[this.currentClass] || this.state.lifetimeStats || { answered: 0, correct: 0, currentStreak: 0, bestStreak: 0 };
      this.$.allTimeAccuracy.textContent = this.formatPercent(stats.correct, stats.answered);
      this.$.allTimeCorrect.textContent = String(stats.correct);
      this.$.allTimeAnsweredLabel.textContent = `of ${stats.answered} answered`;
      this.$.allTimeCurrentStreak.textContent = String(stats.currentStreak);
      this.$.allTimeBestStreak.textContent = String(stats.bestStreak);
      this.$.allTimeSessions.textContent = String((this.state.practiceSessions||[]).filter(s=>s.classId===(this.currentClass||'spanish1b')).length);
      this.$.profileNote.textContent = this.state.profileId ? 'Saved in this browser' : 'Local progress';
      this.renderSessionHistory();
    },

    renderSessionHistory() {
      const list = this.$?.sessionHistory;
      const empty = this.$?.sessionHistoryEmpty;
      if (!list || !empty || !this.state) return;
      list.innerHTML = '';
      const classId = this.currentClass || 'spanish1b';
      const completed = [...(this.state.practiceSessions || [])].filter(session=>session.classId===classId).reverse();
      const drafts = [...(this.state.pausedPracticeSessions || [])].filter(draft=>draft?.session?.classId===classId).reverse();
      const activeDraft = this.state.activeSessionDrafts?.[classId];
      if (activeDraft?.session?.id && !drafts.some(draft=>draft.session.id===activeDraft.session.id)) drafts.unshift(activeDraft);
      const draftById = new Map(drafts.map(draft=>[draft.session.id,draft]));
      const rows = [...drafts.map(draft=>({draft,session:completed.find(item=>item.id===draft.session.id)||null})), ...completed.filter(item=>!draftById.has(item.id)).map(session=>({session,draft:null}))];
      empty.style.display = rows.length ? 'none' : '';
      for (const {session,draft} of rows) {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'session-history-row session-history-resume';
        const summary = session || draft.session;
        const date = new Date(session?.endedAt || draft?.savedAt || summary.startedAt);
        const dateLabel = Number.isNaN(date.getTime()) ? 'Practice session' : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
        const levelLabel = summary.classId === 'spanish1a' ? 'Spanish 1A' : (summary.classId === 'spanish1b' || summary.level !== 'spanish2') ? 'Spanish 1B' : 'Spanish 2 · Honors';
        const modulesUsed = summary.modules?.length ? summary.modules.join(', ') : 'All enabled modules';
        const action = draft ? (session ? 'Reopen completed session' : 'Resume saved session') : 'Open session summary';
        row.innerHTML = `<span class="session-history-main"><strong>${levelLabel}</strong><small>${dateLabel} · ${action}</small><small>${modulesUsed}</small></span><span class="session-history-result"><strong>${this.formatPercent(summary.correct, summary.answered)}</strong><small>${summary.correct} correct · ${summary.incorrect} incorrect · ${summary.answered} answered</small></span>`;
        row.addEventListener('click', () => {
          if (draft) this.resumeSavedPracticeSession(summary.id);
          else this.reopenCompletedSession(summary.id);
        });
        list.appendChild(row);
      }
    },

    reopenCompletedSession(sessionId) {
      const session = (this.state.practiceSessions || []).find(item=>item.id===sessionId && item.classId===(this.currentClass||'spanish1b'));
      if (!session) return;
      this.showToast?.(`${session.correct} correct · ${session.incorrect} incorrect · ${session.answered} answered`);
    },

    returnHome() {
      if (!this.$?.homeCard || !this.$?.mainCard) return;
      this.$.homeCard.style.display = 'block';
      this.$.mainCard.style.display = 'none';
      document.body.classList.add('home-mode');
      document.body.classList.remove('practice-mode');
      this.updateHomeSummary();
      this.updateDashboardAnalyticsUI();
    },

    updateHomeSummary() {
      if (!this.$?.homeModuleSummary || !this.state) return;
      const names = MODULES
        .filter(m => this.isModuleInCurrentLevel(m) && this.isModulePracticeEnabled(m.key))
        .map(m => m.name);
      this.$.homeModuleSummary.textContent = names.length ? names.join(', ') : 'No modules selected yet';
      const classId = this.currentClass || (this.currentLevel === 'spanish2' ? 'spanish2' : 'spanish1b');
      const label = classId === 'spanish2' ? 'Spanish 2 Honors' : classId === 'spanish1a' ? 'Spanish 1A' : 'Spanish 1B';
      if (this.$.enterPracticeBtn && classId !== 'spanish1a') {
        this.$.enterPracticeBtn.innerHTML = `Start ${label} practice <span aria-hidden="true">→</span>`;
      }
      if (this.$.resumeSessionNote) {
        this.$.resumeSessionNote.hidden = false;
        this.$.resumeSessionNote.textContent = 'Start a new session here. Resume a saved one from History below.';
      }
    },

    updateCountsRow() {
      const parts = [];
      for (const m of MODULES) {
        const c = this.getModuleCounts(m.key);
        const on = this.state.settings.modulesEnabled[m.key];
        const label = `${m.name}: ${c.available}/${c.total}`;
        parts.push(on ? label : `<span style="opacity:.45">${label}</span>`);
      }
      this.$.countsRow.innerHTML = parts.join(' &nbsp;•&nbsp; ');
      if (this.currentClass) this.setLevel(this.currentClass);
      this.updateHomeSummary();
    },

    updateHiddenCountLabel() {
      const n = Object.keys(this.state.hiddenItems).length;
      this.$.hiddenCountLabel.textContent = n ? `${n} hidden` : '0 hidden';
    },

    // --------------------------------------------
    // Banner helpers
    // --------------------------------------------
    showBanner(html) {
      this.$.bannerText.innerHTML = html;
      this.$.banner.style.display = 'flex';
    },

    hideBanner() {
      this.$.banner.style.display = 'none';
    },

    // --------------------------------------------
    // Rotation / next question
    // --------------------------------------------
    prepareAnswerTarget(q) {
      q.differentTarget = false;
      q.targetAnswerNorm = '';
      if (q.mode !== 'text' || !q.acceptable || q.acceptable.size < 2 || !q.id) return q;
      const variants = Array.from(new Set([
        ...(Array.isArray(q.answerVariants) ? q.answerVariants : []),
        q.expectedDisplay,
        ...Array.from(q.acceptable)
      ].map(value => normalizeLoose(value)).filter(Boolean)));
      if (variants.length < 2) return q;
      q.answerVariants = variants;
      const history = this.state.answerHistory[q.id] || { recent: [], answers: {} };
      const practiced = variants.filter(answer => (history.answers?.[answer]?.correct || 0) > 0);
      const unpracticed = variants.filter(answer => !practiced.includes(answer));
      const last = history.recent?.[history.recent.length - 1];
      const target = last && unpracticed.find(answer => answer !== last)
        || unpracticed[0]
        || variants.find(answer => answer !== last);
      if (target && last && target !== last && practiced.length < variants.length) {
        q.targetAnswerNorm = target;
        q.differentTarget = true;
        q.targetAnswerDisplay = (q.answerVariants || []).find(answer => normalizeLoose(answer) === target) || target;
        q.expectedDisplay = q.targetAnswerDisplay;
      }
      return q;
    },

    recordAnswerVariant(q, answer) {
      if (!q?.id || !q.acceptable || !answer) return;
      const normalized = normalizeLoose(answer);
      if (!q.acceptable.has(normalized)) return;
      const history = this.state.answerHistory[q.id] || { recent: [], answers: {} };
      const entry = history.answers[normalized] || { attempts: 0, correct: 0 };
      entry.attempts += 1;
      entry.correct += 1;
      history.answers[normalized] = entry;
      history.recent = [...(history.recent || []), normalized].slice(-8);
      this.state.answerHistory[q.id] = history;
    },

    setSoloMode(moduleKey) {
      if (!this.isModulePracticeEnabled(moduleKey)) {
        this.showBanner(`Can’t enter practice-only mode: <strong>${moduleKey}</strong> is disabled in Settings.`);
        if (this.$.soloSelect) this.$.soloSelect.value = '';
        return;
      }
      this.soloMode = moduleKey;
      this.state.lastModule = moduleKey;
      persistLastView({ level: this.currentLevel, module: moduleKey });
      this.saveSoon();
      if (this.$.soloSelect) this.$.soloSelect.value = moduleKey;
      const modeName = moduleKey === MAYO_MADNESS_KEY ? 'Mayo Madness' : (MODULES.find(m => m.key===moduleKey)?.name || moduleKey);
      this.showBanner(`Practice-only mode: <strong>${modeName}</strong>. Click “All enabled modules” to return to rotation.`);
      this.nextQuestion({ forceModule: moduleKey, keepFeedback: false });
    },

    clearSoloMode() {
      this.soloMode = null;
      this.state.lastModule = null;
      persistLastView({ level: this.currentLevel, module: null });
      this.saveSoon();
      if (this.$.soloSelect) this.$.soloSelect.value = '';
      this.hideBanner();
      this.nextQuestion({ keepFeedback: false });
    },

    chooseModule(enabled) {
      // Weighted rotation among enabled modules (bias lower-score modules).
      const mix = Math.max(0, Math.min(100, this.state.moduleChoices.practiceMix ?? 50)) / 100;
      const weights = enabled.map((key) => {
        const score = this.getModuleAverageScore(key);
        const weakness = 1 + (5 - score); // 1..6
        const balanced = 1;
        return (weakness * (1 - mix)) + (balanced * mix);
      });
      const sum = weights.reduce((a, b) => a + b, 0);
      let r = Math.random() * sum;
      for (let i = 0; i < enabled.length; i++) {
        r -= weights[i];
        if (r <= 0) return enabled[i];
      }
      return enabled[enabled.length - 1];
    },

    getModuleAverageScore(moduleKey) {
      const hidden = this.state.hiddenItems || {};
      const scores = this.state.itemScores || {};
      const ids = [];
      if (moduleKey === 'numbers') return 2.5;
      if (moduleKey === 'vocab') for (const x of this.vocab) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'mayo_madness_1') for (const x of MAYO_MADNESS_LEVEL_1_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'mayo_madness_2') for (const x of MAYO_MADNESS_LEVEL_2_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'rapid_translations_2') for (const x of RAPID_TRANSLATIONS_LEVEL_2_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'rapid_regular_verbs') for (const x of RAPID_REGULAR_VERB_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'rapid_irregular_verbs') for (const x of RAPID_IRREGULAR_VERB_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'mayo_madness_3_rapid_translations') for (const x of MAYO_MADNESS_LEVEL_3_RAPID_TRANSLATIONS_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'commands') for (const x of this.commandPool) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'reflexive') for (const x of this.reflexivePool) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'tenses') for (const x of this.tensesPool) if (!hidden[x.id] && this.isTenseItemAllowed(x)) ids.push(x.id);
      else if (moduleKey === 'days') for (const x of DAYS_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'months') for (const x of MONTHS_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'seasons') for (const x of SEASONS_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'time') for (const x of TIME_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'colors') for (const x of COLORS_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'prices') for (const x of PRICES_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'weather') for (const x of WEATHER_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'clothing') for (const x of CLOTHING_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'foods') for (const x of FOODS_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'present_progressive') for (const x of PRESENT_PROGRESSIVE_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'ser_estar') for (const x of SER_ESTAR_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'gustar') for (const x of GUSTAR_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'dates') for (const x of DATES_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'honors_ordinal_numbers') for (const x of ORDINAL_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'honors_test1_review') for (const x of HONORS_PRETERITE_POOL.concat(HONORS_IMPERFECT_POOL, HONORS_TIME_WORDS, HONORS_CHOICE_POOL)) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'guadalupe_vocab') for (const x of GUADALUPE_VOCAB_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'el_sol_y_la_luna_quiz') for (const x of EL_SOL_Y_LA_LUNA_POOL) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'guadalupe_story_easy') for (const x of GUADALUPE_STORY_EASY) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'guadalupe_story_hard') for (const x of GUADALUPE_STORY_HARD) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'irregular_preterite_group2') for (const x of GROUP2_ITEMS) if (!hidden[x.id]) ids.push(x.id);
      else if (moduleKey === 'test3_review') for (const x of [...GUADALUPE_STORY_EASY, ...GUADALUPE_STORY_HARD, ...GUADALUPE_VOCAB_POOL.map(item=>({id:`test3-${item.id}`})), ...GROUP2_ITEMS.map(item=>({id:`test3-${item.id}`})), ...SUMMER_IRREGULAR_PRETERITE_POOL.map(item=>({id:`test3-${item.id}`})), ...TEST3_MEANINGS]) if (!hidden[x.id]) ids.push(x.id);
      if (!ids.length) return 2.5;
      let total = 0;
      for (const id of ids) total += (scores[id] ?? 2);
      return total / ids.length;
    },

    nextQuestion(opts = {}) {
      const { forceModule = null, keepFeedback = false } = opts;

      if (this.currentQuestion && !this.canAdvanceFromCurrentQuestion()) {
        if (this.currentQuestion.module === 'numbers' && !this.currentQuestion.studyMode) {
          this.setNumberFeedback('Get the Spanish spelling right to continue.', 'bad');
          if (this.$.numberAnswerInput && this.$.numberAnswerInput.offsetParent !== null) this.$.numberAnswerInput.focus();
        } else {
          this.setFeedback('Get this answer right to continue.', 'bad');
        }
        if (this.currentQuestion.mode === 'text' && this.$.answerInput && this.$.answerInput.offsetParent !== null) {
          this.$.answerInput.focus();
        }
        return;
      }

      this.ensureModuleAvailability();

      let enabled = this.getEnabledModules();
      if (this.activeSession && enabled.includes('honors_test1_review')) {
        const used = Object.values(this.activeSession.sectionCounts || {}).reduce((sum, count) => sum + count, 0);
        if (used >= this.getHonorsTest1SessionLimit()) enabled = enabled.filter((key) => key !== 'honors_test1_review');
        if (!enabled.length) { this.finishPracticeSession(); return; }
      }
      if (!enabled.length) {
        this.renderEmptyState();
        return;
      }

      let moduleKey = forceModule === MAYO_MADNESS_KEY ? this.chooseModule(enabled) : (forceModule || this.chooseModule(enabled));

      // If forced module is disabled/empty, fall back.
      if (!this.isModulePracticeEnabled(moduleKey)) {
        moduleKey = this.chooseModule(enabled);
      }

      // Generate question; if generator fails (empty), disable module and retry.
      let q = null;
      for (let tries = 0; tries < 8; tries++) {
        q = this.generateQuestion(moduleKey);
        if (q) break;

        if (this.moduleExhaustedByMastery(moduleKey)) {
          enabled = enabled.filter(key => key !== moduleKey);
          if (!enabled.length) { this.finishPracticeSession(); return; }
          moduleKey = this.chooseModule(enabled);
          continue;
        }

        // auto-disable and try a different module
        this.state.settings.modulesEnabled[moduleKey] = false;
        this.saveSoon();
        this.updateSoloButtonsDisabled();
        this.updateCountsRow();

        const stillEnabled = this.getEnabledModules();
        if (!stillEnabled.length) break;
        moduleKey = this.chooseModule(stillEnabled);
      }

      if (!q) {
        this.renderEmptyState();
        return;
      }

      this.currentQuestion = q;
      this.answered = false;
      this.lastAnswerCorrect = false;
      this.questionHadWrong = false;
      this.sessionQuestionRecorded = false;
      this.prepareAnswerTarget(q);

      this.updateActiveModuleChip(q.module);
      this.renderQuestion(q, { keepFeedback });

      // Recency buffer
      this.pushRecent(q.module, q.id);
      if(q.module.startsWith('final_')) { this.finalRecentIds ||= []; this.finalRecentIds.push(q.id); if(this.finalRecentIds.length>6)this.finalRecentIds.shift(); }

      this.updateSoloButtonsDisabled();
      this.updateCountsRow();
      this.updateHiddenCountLabel();
      this.saveSoon();
    },

    canAdvanceFromCurrentQuestion() {
      const q = this.currentQuestion;
      if (!q) return true;
      if (q.module === 'numbers' && !q.studyMode) return !this.state.settings.numbersRequireTyping || (!!this.answered && !!this.lastAnswerCorrect);
      if (q.mode === 'mcq' || q.mode === 'text') return !!this.answered && !!this.lastAnswerCorrect;
      return true;
    },

    pushRecent(moduleKey, id) {
      const buf = this.recentByModule[moduleKey] || [];
      buf.push(id);
      while (buf.length > 6) buf.shift();
      this.recentByModule[moduleKey] = buf;
    },

    generateQuestion(moduleKey) {
      let question = null;
      const tempHidden = [];
      if (this.state.settings.masterAfterTwoPerfect && this.activeSession?.masteredItems?.size) {
        this.state.hiddenItems ||= {};
        for (const id of this.activeSession.masteredItems) if (!this.state.hiddenItems[id]) { this.state.hiddenItems[id] = true; tempHidden.push(id); }
      }
      try {
        if (moduleKey === 'numbers') question = this.generateNumbersQuestion();
        else if (moduleKey === 'vocab') question = this.generateVocabQuestion();
        else if (moduleKey === 'commands') question = this.generateCommandQuestion();
        else if (moduleKey === 'reflexive') question = this.generateReflexiveQuestion();
        else if (moduleKey === 'tenses') question = this.generateTensesQuestion();
        else if (FINAL_BANKS[moduleKey]) question = finalQuestion(this,moduleKey);
        else if (modules[moduleKey] && typeof modules[moduleKey].generateQuestion === 'function') question = modules[moduleKey].generateQuestion(this);
      } finally {
        for (const id of tempHidden) delete this.state.hiddenItems[id];
      }
      if (!question) return null;
      return this.toStudyContentItem(moduleKey, question);
    },

    moduleExhaustedByMastery(moduleKey) {
      if (!this.state.settings.masterAfterTwoPerfect || !this.activeSession?.masteredItems?.size) return false;
      const tempHidden = [];
      this.state.hiddenItems ||= {};
      for (const id of this.activeSession.masteredItems) if (!this.state.hiddenItems[id]) { this.state.hiddenItems[id] = true; tempHidden.push(id); }
      let available = 0;
      try { available = this.getModuleCounts(moduleKey)?.available ?? 0; }
      finally { for (const id of tempHidden) delete this.state.hiddenItems[id]; }
      return available === 0;
    },

    // Every legacy generator is adapted at this boundary to the same reusable
    // learning item shape. Activities render this shape; generators can keep
    // their curriculum-specific selection and grading rules.
    toStudyContentItem(moduleKey, question) {
      const q = question;
      q.module ||= moduleKey;
      const clean = (value) => String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const answer = moduleKey === 'numbers' && Number.isFinite(q.number)
        ? numberToSpanish(q.number)
        : q.mode === 'mcq' && Array.isArray(q.options) && Number.isInteger(q.correctIndex)
          ? q.options[q.correctIndex]
          : q.expectedDisplay ?? q.answer ?? q.sp ?? '';
      const rawAccepted = q.acceptable instanceof Set ? [...q.acceptable] : Array.isArray(q.acceptable) ? q.acceptable : [];
      const acceptedAnswers = [...new Set([answer, ...rawAccepted, ...(q.acceptedAnswers || []), ...(q.accepted_answers || []), ...(q.answerVariants || [])].map(clean).filter(Boolean))];
      // The legacy typed grader reads `acceptable`, while the new activity
      // modes read `studyItem.acceptedAnswers`. Keep both paths in sync.
      q.acceptedAnswers = acceptedAnswers;
      q.acceptable = new Set(acceptedAnswers);
      const prompt = String(q.prompt || q.question || q.en || (moduleKey === 'numbers' && Number.isFinite(q.number) ? `Write <strong>${q.number}</strong> in Spanish.` : ''));
      const idSource = `${moduleKey}|${clean(prompt)}|${clean(answer)}`;
      let hash = 2166136261;
      for (let i = 0; i < idSource.length; i++) { hash ^= idSource.charCodeAt(i); hash = Math.imul(hash, 16777619); }
      const stableId = String(q.id ?? '').trim() || `${moduleKey}:item-${(hash >>> 0).toString(36)}`;
      q.id = stableId;
      if (q.expectedDisplay == null) q.expectedDisplay = answer;
      q.studyItem = {
        id: stableId,
        moduleId: moduleKey,
        prompt,
        answer: String(answer),
        acceptedAnswers,
        choices: Array.isArray(q.options) ? [...q.options] : [],
        correctIndex: Number.isInteger(q.correctIndex) ? q.correctIndex : null,
        explanation: String(q.explanation || q.note || ''),
        hint: String(q.hint || ''),
        difficulty: ['easy', 'standard', 'hard'].includes(q.difficulty) ? q.difficulty : 'standard',
        metadata: { sourceMode: q.mode || 'text', requireAccentExact: !!q.requireAccentExact, acceptableTime: q.acceptableTime || null }
      };
      this.studyContentCatalog ||= {};
      this.studyContentCatalog[moduleKey] ||= new Map();
      this.studyContentCatalog[moduleKey].set(stableId, q.studyItem);
      return q;
    },

    getStudyContent(moduleKey) {
      return [...(this.studyContentCatalog?.[moduleKey]?.values() || [])];
    },

    // ----- Numbers -----
    generateNumbersQuestion() {
      const hidden = this.state.hiddenItems;
      const { min, max } = this.getNumbersRange();
      const rangeSize = max - min + 1;

      // quick availability check
      if (this.getModuleCounts('numbers').available === 0) return null;

      let n = null;

      if (this.state.settings.numbersSequential) {
        const start = (this.currentNumber != null && this.currentNumber >= min && this.currentNumber <= max)
          ? this.currentNumber + 1
          : min;
        for (let i = 0; i < rangeSize; i++) {
          const candidate = min + ((((start - min) + i) % rangeSize) + rangeSize) % rangeSize;
          if (!hidden[`number-${candidate}`]) {
            n = candidate;
            break;
          }
        }
        if (n != null) {
          this.practiceRequested = false;
          this.numbersStatus = '';
        }
      }

      // If "Need more practice" was requested and order mode is off, generate a similar number next time Numbers appears.
      if (n == null && this.practiceRequested && this.currentNumber != null) {
        for (let i = 0; i < 20; i++) {
          const candidate = generateSimilar(this.currentNumber, min, max);
          if (!hidden[`number-${candidate}`]) {
            n = candidate;
            break;
          }
        }
        if (n != null) {
          this.practiceRequested = false;
          this.numbersStatus = 'Practice: similar number shown — next Numbers question will be random.';
        }
      }

      // Otherwise random, avoiding hidden and immediate repeats.
      if (n == null) {
        for (let i = 0; i < 2000; i++) {
          const candidate = rand(min, max);
          if (hidden[`number-${candidate}`]) continue;
          if (rangeSize > 1 && candidate === this.currentNumber) continue;
          n = candidate;
          break;
        }
        if (n == null) return null;

        // Once we successfully generate a random number, clear the "similar shown" status.
        if (!this.practiceRequested) this.numbersStatus = this.practiceRequested ? this.numbersStatus : '';
      }

      this.currentNumber = n;
      return { module: 'numbers', id: `number-${n}`, number: n };
    },

    revealSpanishNumber() {
      if (!this.currentQuestion || this.currentQuestion.module !== 'numbers') return;
      const n = this.currentQuestion.number;
      this.$.numberSpanish.textContent = numberToSpanish(n);
    },

    submitNumberAnswer() {
      const q = this.currentQuestion;
      if (!q || q.module !== 'numbers') return;
      if (!this.state.settings.numbersRequireTyping) {
        this.revealSpanishNumber();
        return;
      }
      if (this.answered) {
        this.setNumberFeedback('Already answered - press Next to continue.', 'neutral');
        return;
      }

      const user = this.$.numberAnswerInput.value;
      const expected = numberToSpanish(q.number);
      if (!normalizeLoose(user)) {
        this.setNumberFeedback('Type the Spanish spelling first, then Submit.', 'neutral');
        return;
      }

      const correct = buildAcceptableAnswerSet([expected]).has(normalizeLoose(user));
      this.bumpStats(q.id, correct);
      this.adjustItemScore(q.id, correct);
      this.recordSessionAnswer(correct);

      if (correct) {
        const accentNote = this.accentNoteIfNeeded(user, expected);
        this.answered = true;
        this.lastAnswerCorrect = true;
        this.questionHadWrong = false;
        this.$.numberSpanish.textContent = expected;
        this.setNumberFeedback(`Correct: <strong>${escapeHtml(expected)}</strong>${accentNote ? `<br><small>${accentNote}</small>` : ''}`, 'good');
      } else {
        this.answered = false;
        this.lastAnswerCorrect = false;
        this.questionHadWrong = true;
        this.sessionQuestionRecorded = false;
        this.$.numberSpanish.textContent = expected;
        this.setNumberFeedback(`Not quite. Correct answer: <strong>${escapeHtml(expected)}</strong><br>Try again to continue.`, 'bad');
      }
      this.$.nextNumbersBtn.disabled = !this.lastAnswerCorrect;
      this.saveSoon();
    },

    setNumberFeedback(html, tone) {
      this.$.numberFeedback.classList.remove('good','bad','neutral','flash-good','flash-bad');
      this.$.numberFeedback.classList.add(tone || 'neutral');
      this.$.numberFeedback.innerHTML = html;
      if (tone === 'good') this.$.numberFeedback.classList.add('flash-good');
      if (tone === 'bad') this.$.numberFeedback.classList.add('flash-bad');
    },

    markNeedPractice() {
      if (!this.currentQuestion || this.currentQuestion.module !== 'numbers') return;
      if (this.state.settings.numbersSequential) {
        this.practiceRequested = false;
        this.numbersStatus = 'Order mode is on: next Numbers question will continue in order.';
        this.$.practiceIndicator.textContent = this.numbersStatus;
        return;
      }
      this.practiceRequested = true;
      this.numbersStatus = 'Marked for practice: next Numbers question will be similar.';
      this.$.practiceIndicator.textContent = this.numbersStatus;
    },

    // ----- Vocab -----
    generateVocabQuestion() {
      if (this.getModuleCounts('vocab').available === 0) return null;

      const hidden = this.state.hiddenItems;
      const recent = new Set(this.recentByModule.vocab.slice(-3));

      const candidates = this.vocab.filter(v => !hidden[v.id] && !recent.has(v.id));
      const pool = candidates.length ? candidates : this.vocab.filter(v => !hidden[v.id]);

      if (!pool.length) return null;

      const mode = this.state.settings.vocabMode || 'weighted';

      let pick = null;
      if (this.state.settings.prioritizeWeakQuestions) {
        pick = pickByWeakScore(pool, this.state.itemScores, recent);
      } else if (mode === 'uniform') {
        pick = pickRandom(pool);
      } else {
        // Weighted by normalized complexity, with jitter and mild recency penalty.
        // Weight must be > 0.
        const weights = pool.map(v => {
          const base = 0.05 + v.complexityNorm;
          const jitter = 0.85 + Math.random() * 0.30;
          const penalty = recent.has(v.id) ? 0.25 : 1.0;
          const weak = 1 + (5 - (this.state.itemScores[v.id] ?? 2));
          return base * jitter * penalty * weak;
        });

        const sum = weights.reduce((a,b) => a+b, 0);
        let r = Math.random() * sum;
        for (let i = 0; i < pool.length; i++) {
          r -= weights[i];
          if (r <= 0) { pick = pool[i]; break; }
        }
        if (!pick) pick = pool[pool.length - 1];
      }

      return {
        module: 'vocab',
        id: pick.id,
        mode: 'text',
        prompt: `Translate to Spanish: <strong>${escapeHtml(pick.en)}</strong>`,
        expectedDisplay: pick.sp,
        acceptable: pick.acceptable,
        answerVariants: pick.variants || [pick.sp],
        hasAccent: /[áéíóúñüÁÉÍÓÚÑÜ]/.test(pick.sp)
      };
    },

    // ----- Commands -----
    generateCommandQuestion() {
      if (this.getModuleCounts('commands').available === 0) return null;

      const hidden = this.state.hiddenItems;
      const recent = new Set(this.recentByModule.commands.slice(-3));
      const pool = this.commandPool.filter(c => !hidden[c.id] && !recent.has(c.id));
      const fallback = this.commandPool.filter(c => !hidden[c.id]);
      const item = (pool.length || fallback.length) ? pickByWeakScore(pool.length ? pool : fallback, this.state.itemScores, recent) : null;
      if (!item) return null;

      const verb = item.verb;
      const form = item.form; // usted|nosotros
      const pol = item.pol;   // pos|neg
      const baseForm = commandForm(verb, form);

      // Decide question style for this *single stable id*
      const useMCQ = Math.random() < 0.35; // ~35% multiple-choice

      const pronoun = pickRandom(DIRECT_OBJECT_PRONOUNS);

      if (useMCQ) {
        const correct = pol === 'neg' ? `No ${baseForm}.` : `${capitalize(baseForm)}.`;
        const distract1 = pol === 'neg' ? `No ${wrongCommandFlip(verb, form)}.` : `${capitalize(wrongCommandFlip(verb, form))}.`;
        const distract2 = pol === 'neg' ? `No ${wrongIndicative(verb, form)}.` : `${capitalize(wrongIndicative(verb, form))}.`;
        const distract3 = pol === 'neg' ? `No ${wrongPersonCommand(verb, form)}.` : `${capitalize(wrongPersonCommand(verb, form))}.`;

        const options = shuffle([correct, distract1, distract2, distract3]);

        const prompt = pol === 'neg'
          ? `Choose the correct <strong>${form}</strong> <strong>negative</strong> command for <strong>${escapeHtml(verb)}</strong>.`
          : `Choose the correct <strong>${form}</strong> <strong>affirmative</strong> command for <strong>${escapeHtml(verb)}</strong>.`;

        return {
          module: 'commands',
          id: item.id,
          mode: 'mcq',
          prompt,
          options,
          correctIndex: options.indexOf(correct),
          explanation: commandExplanation(verb, form, pol)
        };
      }

      // Open-ended (text) with occasional pronoun placement practice
      const doPronoun = Math.random() < 0.55;

      if (pol === 'neg') {
        if (doPronoun) {
          // pronoun BEFORE the verb
          return {
            module: 'commands',
            id: item.id,
            mode: 'text',
            prompt: `Fill the blank (pronoun in negative commands goes <strong>before</strong> the verb):<br><strong>No ${pronoun} ____.</strong><br><small>Verb: ${escapeHtml(verb)} • form: ${form}</small>`,
            expectedDisplay: baseForm,
            acceptable: buildAcceptableAnswerSet([baseForm]),
            explanation: `Negative commands: <strong>pronoun before</strong> the verb (“No ${pronoun} ${baseForm}”). ${commandExplanation(verb, form, pol)}`
          };
        }
        return {
          module: 'commands',
          id: item.id,
          mode: 'text',
          prompt: `Type the full <strong>${form}</strong> <strong>negative</strong> command for <strong>${escapeHtml(verb)}</strong>.<br><small>Include <em>no</em>.</small>`,
          expectedDisplay: `no ${baseForm}`,
          acceptable: buildAcceptableAnswerSet([`no ${baseForm}`]),
          explanation: commandExplanation(verb, form, pol)
        };
      }

      // affirmative
      if (doPronoun) {
        // pronoun attached to end (we accept without accent adjustments)
        const full = baseForm + pronoun;
        return {
          module: 'commands',
          id: item.id,
          mode: 'text',
          prompt: `Affirmative commands attach the pronoun to the end.<br>Write the <strong>${form}</strong> command for <strong>${escapeHtml(verb)}</strong> with <strong>${pronoun}</strong> attached:<br><strong>_____</strong>`,
          expectedDisplay: full,
          acceptable: buildAcceptableAnswerSet([full]),
          explanation: `Affirmative commands: <strong>attach</strong> the pronoun (“${baseForm} + ${pronoun} → ${full}”).<br><small>Note: Spanish often adds an accent when attaching pronouns (e.g., <em>hágalo</em>). This app accepts answers with or without that accent shift.</small>`
        };
      }

      return {
        module: 'commands',
        id: item.id,
        mode: 'text',
        prompt: `Form the <strong>${form}</strong> <strong>affirmative</strong> command for <strong>${escapeHtml(verb)}</strong>.<br><small>Just the verb form.</small>`,
        expectedDisplay: baseForm,
        acceptable: buildAcceptableAnswerSet([baseForm]),
        explanation: commandExplanation(verb, form, pol)
      };
    },

    // ----- Reflexive -----
    generateReflexiveQuestion() {
      if (this.getModuleCounts('reflexive').available === 0) return null;

      const hidden = this.state.hiddenItems;
      const recent = new Set(this.recentByModule.reflexive.slice(-3));

      const pool = this.reflexivePool.filter(q => !hidden[q.id] && !recent.has(q.id));
      const fallback = this.reflexivePool.filter(q => !hidden[q.id]);
      const item = (pool.length || fallback.length) ? pickByWeakScore(pool.length ? pool : fallback, this.state.itemScores, recent) : null;
      if (!item) return null;

      const verb = item.verb; // e.g., llamarse
      const base = stripDiacritics(verb.toLowerCase()).endsWith('se') ? stripDiacritics(verb.toLowerCase()).slice(0, -2) : stripDiacritics(verb.toLowerCase());
      const baseInf = base; // e.g., llamar
      const p = item.person;
      const pron = REFLEXIVE_PRONOUN[p];
      const conj = conjugate(baseInf, 'present', p);

      const full = `${pron} ${conj}`;
      const acceptable = buildAcceptableAnswerSet([full, conj]); // accept both “se llama” and “llama” per spec.

      return {
        module: 'reflexive',
        id: item.id,
        mode: 'text',
        prompt: `Conjugate <strong>${escapeHtml(verb)}</strong> in the <strong>${escapeHtml(personLabel(p))}</strong> form (present).<br><small>We accept <em>${full}</em> or just <em>${conj}</em>.</small>`,
        expectedDisplay: full,
        acceptable,
        explanation: `Reflexive verbs normally include the reflexive pronoun (${pron}). In casual drills you may see the verb alone; both are accepted here.`
      };
    },

    // ----- Tenses -----
    generateTensesQuestion() {
      if (this.getModuleCounts('tenses').available === 0) return null;

      const hidden = this.state.hiddenItems;
      const enabledTenses = Object.entries(this.state.settings.tensesEnabled).filter(([k,v]) => v).map(([k]) => k);
      if (!enabledTenses.length) return null;

      // Pick a random pool item that matches enabled tenses and isn't hidden.
      const recent = new Set(this.recentByModule.tenses.slice(-3));

      const pool = this.tensesPool.filter(q => this.isTenseItemAllowed(q) && !hidden[q.id] && !recent.has(q.id));
      const fallback = this.tensesPool.filter(q => this.isTenseItemAllowed(q) && !hidden[q.id]);
      const item = (pool.length || fallback.length) ? pickByWeakScore(pool.length ? pool : fallback, this.state.itemScores, recent) : null;
      if (!item) return null;

      const expected = conjugate(item.verb, item.tense, item.person);
      const acceptable = buildAcceptableAnswerSet([expected]);

      return {
        module: 'tenses',
        id: item.id,
        mode: 'text',
        tense: item.tense,
        prompt: `Conjugate <strong>${escapeHtml(item.verb)}</strong> in the <strong>${escapeHtml(personLabel(item.person))}</strong> form — <strong>${escapeHtml(item.tense)}</strong>.`,
        expectedDisplay: expected,
        acceptable,
        explanation: tenseExplanation(item.verb, item.tense, item.person, expected)
      };
    },

    // --------------------------------------------
    // Rendering
    // --------------------------------------------
    updateActiveModuleChip(moduleKey) {
      const moduleName = MODULES.find(m => m.key === moduleKey)?.name || moduleKey;
      this.$.activeModuleLabel.textContent = moduleName;

      const counts = this.getModuleCounts(moduleKey);
      const solo = this.soloMode ? ' • solo' : '';
      this.$.activeModuleMeta.textContent = ` ${counts.available}/${counts.total}${solo}`;
    },

    renderQuestion(q, opts = {}) {
      const { keepFeedback = false } = opts;
      this.revealStage = 0;

      // Never-show button always visible
      this.$.neverBtn.disabled = !q || !q.id;
      this.$.nextQBtn.disabled = !this.lastAnswerCorrect;

      if (q.module === 'numbers' && !q.studyMode) {
        this.$.numbersSection.style.display = '';
        this.$.qaSection.style.display = 'none';
        this.updateNumbersRangeText();

        this.$.numberDisplay.textContent = String(q.number);
        this.$.numberSpanish.textContent = '';
        this.$.practiceIndicator.textContent = this.numbersStatus || '';
        const typingOn = !!this.state.settings.numbersRequireTyping;
        this.$.nextNumbersBtn.disabled = typingOn && !this.lastAnswerCorrect;
        this.$.numberTypingBlock.style.display = typingOn ? '' : 'none';
        this.$.submitNumberBtn.style.display = typingOn ? '' : 'none';
        this.$.revealBtn.textContent = typingOn ? 'Show answer' : 'Reveal in Spanish';
        this.setNumberFeedback(typingOn ? 'Type the full Spanish spelling, then press Enter or Submit. Accents are optional for correctness.' : '', 'neutral');
        if (typingOn) {
          this.$.numberAnswerInput.value = '';
          setTimeout(() => this.$.numberAnswerInput.focus(), 0);
        }

        // Button label: if only numbers enabled, it's "Next Number"; otherwise "Next"
        const enabled = this.getEnabledModules();
        const rotationOnlyNumbers = enabled.length === 1 && enabled[0] === 'numbers';
        this.$.nextNumbersBtn.textContent = rotationOnlyNumbers ? 'Next Number' : 'Next';

        // Numbers hint: show range/order/typing behavior reminder
        this.$.numbersHint.style.display = '';
        window.syncAdminQuestionControl?.();

        if (!keepFeedback) {
          // feedback area is in qa section only; no-op here
        }
        return;
      }

      // non-number modules
      this.$.numbersSection.style.display = 'none';
      this.$.qaSection.style.display = '';

      // Title and prompt
      const title = MODULES.find(m => m.key === q.module)?.name || 'Question';
      this.$.qaTitle.textContent = title;
      this.$.qaPrompt.innerHTML = q.prompt || '';
      this.$.practiceIndicator.textContent = q.differentTarget ? 'Different than last time' : '';

      // Reset UI
      this.$.mcqBlock.style.display = 'none';
      this.$.textBlock.style.display = 'none';

      if (!keepFeedback) this.setFeedback(q.mode === 'mcq' ? 'Choose an option, then Submit to see your feedback.' : 'Type your answer, then press Enter or click Submit.', 'neutral');

      if (q.mode === 'mcq') {
        this.$.mcqBlock.style.display = '';
        this.renderMcq(q);
      } else {
        this.$.textBlock.style.display = '';
        this.$.answerInput.value = '';
        setTimeout(() => this.$.answerInput.focus(), 0);
      }
      window.syncAdminQuestionControl?.();
    },

    renderMcq(q) {
      this.$.mcqList.innerHTML = '';
      const groupName = 'mcq_' + Math.random().toString(36).slice(2);

      q.options.forEach((opt, idx) => {
        const id = groupName + '_' + idx;
        const label = document.createElement('label');
        label.className = 'mcq-option';
        label.setAttribute('for', id);

        const input = document.createElement('input');
        input.type = 'radio';
        input.name = groupName;
        input.id = id;
        input.value = String(idx);

        const span = document.createElement('span');
        span.textContent = opt;

        label.appendChild(input);
        label.appendChild(span);
        this.$.mcqList.appendChild(label);
      });

      // Allow Enter to submit when focus inside mcq block
      this.$.mcqList.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (this.answered) this.nextQuestion({ keepFeedback: false });
          else this.submitAnswer();
        }
      }, { once: true });

      // Focus first option for keyboard nav
      setTimeout(() => {
        const first = this.$.mcqList.querySelector('input[type="radio"]');
        if (first) first.focus();
      }, 0);
    },

    renderEmptyState() {
      this.$.numbersSection.style.display = 'none';
      this.$.qaSection.style.display = '';
      this.$.qaTitle.textContent = 'No questions available';
      this.$.qaPrompt.textContent = 'Everything enabled appears to be empty (or hidden). Restore hidden questions or enable a module in Settings.';
      this.$.mcqBlock.style.display = 'none';
      this.$.textBlock.style.display = 'none';
      this.setFeedback('Open Settings (⚙) → Manage hidden questions, or enable a module.', 'bad');
    },

    revealHint() {
      const q = this.currentQuestion;
      if (!q) return;
      if (q.module === 'numbers' && !q.studyMode) {
        this.revealSpanishNumber();
        this.revealStage = 1;
        return;
      }
      const expected = q.expectedDisplay || '';
      if (!expected) return;
      const words = expected.split(/\s+/).filter(Boolean);
      const firstWord = words[0] || '';
      let hint = expected.charAt(0) ? `Starts with: <strong>${escapeHtml(expected.charAt(0))}</strong>` : '';
      if (/^(el|la|los|las|un|una)\b/i.test(expected)) {
        hint = `Article cue: <strong>${escapeHtml(firstWord)}</strong>`;
      } else if (words.length > 1) {
        hint = `First words cue: <strong>${escapeHtml(words.slice(0, 2).join(' '))}</strong>`;
      }
      this.setFeedback(`Hint: ${hint}`, 'neutral');
      this.revealStage = 1;
    },

    revealFull() {
      const q = this.currentQuestion;
      if (!q) return;
      if (q.module === 'numbers' && !q.studyMode) {
        this.revealSpanishNumber();
        this.revealStage = 2;
        return;
      }
      if (q.expectedDisplay) this.setFeedback(`Reveal: <strong>${escapeHtml(q.expectedDisplay)}</strong>`, 'neutral');
      this.revealStage = 2;
    },

    handleRevealKey() {
      if (!this.currentQuestion) return;
      if (this.revealStage === 0) this.revealHint();
      else this.handleAdvanceKey();
    },

    handleAdvanceKey() {
      if (!this.currentQuestion) return;
      if (this.currentQuestion.module === 'numbers' && !this.currentQuestion.studyMode) {
        this.nextQuestion({ keepFeedback: false });
        return;
      }
      if (this.revealStage < 2) {
        this.revealFull();
        return;
      }
      this.nextQuestion({ keepFeedback: false });
    },

    // --------------------------------------------
    // Answering + feedback
    // --------------------------------------------
    submitAnswer() {
      const q = this.currentQuestion;
      if (!q || (q.module === 'numbers' && !q.studyMode)) return; // legacy Numbers uses its dedicated answer flow

      if (this.answered) {
        this.setFeedback('Correct — press Next when you’re ready.', 'neutral');
        return;
      }

      let correct = false;
      let perfect = false;

      if (q.mode === 'mcq') {
        const selected = this.$.mcqList.querySelector('input[type="radio"]:checked');
        if (!selected) {
          this.setFeedback('Pick an option first (arrow keys work), then Submit.', 'neutral');
          return;
        }
        const idx = parseInt(selected.value, 10);
        correct = (idx === q.correctIndex);
        perfect = correct;

        const correctText = q.options[q.correctIndex];

        if (correct) {
          this.setFeedback(`✅ Correct.${finalAlternativesNote(q,correctText)}<br><small>${q.explanation || ''}</small>`, 'good');
        } else {
          this.setFeedback(`❌ Not quite. Correct answer: <strong>${escapeHtml(correctText)}</strong><br><small>${q.explanation || ''}</small>`, 'bad');
        }
      } else {
        const user = this.$.answerInput.value;
        const userNorm = normalizeLoose(user);

        if (!userNorm) {
          this.setFeedback('Type an answer first, then Submit.', 'neutral');
          return;
        }

        let matchedFinalAnswer='';
        if (q.finalAnswers) {
          const response=finalNormalize(user);
          correct=q.finalAnswers.some(answer=>{
            const a=finalNormalize(answer);
            const article=q.allowArticleDrop==='english'?/^(the|a|an|to) /:q.allowArticleDrop==='spanish'?/^(el|la|los|las|un|una|unos|unas) /:null;
            const subject=q.subjects.find(name=>finalKeyboardMatch(response,`${finalNormalize(name)} ${a}`));
            const matches=finalKeyboardMatch(response,a) || !!subject || !!article && finalKeyboardMatch(response,a.replace(article, ""));
            if (matches) matchedFinalAnswer=answer;
            return matches;
          });
        } else if (q.requireAccentExact && !q.module?.startsWith('final_')) {
          const exact = (value) => cleanText(value).toLocaleLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
          correct = exact(user) === exact(q.expectedDisplay);
        } else if (q.expectedDisplay && /\b[^\s/]+[oa]\/([oa])\b/i.test(q.expectedDisplay)) {
          correct = matchesGenderSlashAnswer(q.expectedDisplay, user) === true;
        } else if (q.module === 'time' && q.acceptableTime) {
          const parsed = normalizeTimeToCanonical(user);
          correct = !!parsed && q.acceptableTime.has(parsed);
        } else {
          const acceptedAnswers = [...(q.acceptable || [])];
          const isFinal = q.module?.startsWith('final_');
          if (isFinal) {
            const finalTypedNormalize=value=>String(value||'').toLocaleLowerCase().normalize('NFD').replace(/[\u0300\u0301\u0308]/g,'').normalize('NFC').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
            correct = [q.expectedDisplay,...acceptedAnswers].filter(Boolean).some(answer => finalKeyboardMatch(finalTypedNormalize(user),finalTypedNormalize(answer)));
          } else {
            correct = acceptedAnswers.some(answer => normalizeLoose(answer) === userNorm)
              || lenientSpellingMatch(user, acceptedAnswers)
              || (q.module === 'el_sol_y_la_luna_quiz' && q.id?.startsWith('sol-luna-vocab-') && lenientSolLunaVocabMatch(user, acceptedAnswers));
          }
        }
        const perfectNorm = value => cleanText(value).toLocaleLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
        const source = q.__claroBase || q;
        const sourceAcceptable = source.acceptable instanceof Set ? [...source.acceptable] : Array.isArray(source.acceptable) ? source.acceptable : [];
        const exactAnswers = [...sourceAcceptable, ...(source.acceptedAnswers || []), ...(source.answerVariants || []), ...(q.studyItem?.acceptedAnswers || []), q.studyItem?.answer, source.expectedDisplay].filter(Boolean);
        perfect = correct && exactAnswers.some(answer => perfectNorm(answer) === perfectNorm(user));

        const validAnswer = correct && q.acceptable && q.acceptable.has(userNorm);
        const targetMissed = validAnswer && q.targetAnswerNorm && userNorm !== q.targetAnswerNorm;
        if (validAnswer) this.recordAnswerVariant(q, user);

        // Stats
        this.bumpStats(q.id, correct);

        if (correct) {
          const missingEnye = matchedFinalAnswer && (finalNormalize(matchedFinalAnswer).match(/ñ/g)||[]).length > (finalNormalize(user).match(/ñ/g)||[]).length;
          const acuteCount=value=>(String(value||'').normalize('NFD').match(/\u0301/g)||[]).length;
          const missingAccent=matchedFinalAnswer && acuteCount(user)<acuteCount(matchedFinalAnswer);
          const accentNote = missingEnye ? `Spelling: <em>${escapeHtml(matchedFinalAnswer)}</em> uses ñ.` : missingAccent ? `Spelling: <em>${escapeHtml(matchedFinalAnswer)}</em> includes an accent.` : this.accentNoteIfNeeded(user, matchedFinalAnswer || q.expectedDisplay);
          const targetNote = targetMissed ? '<br><small>This was valid. This exercise was practicing a different answer.</small>' : '';
          this.setFeedback(`✅ Correct: <strong>${escapeHtml(user.trim())}</strong>${targetNote}${accentNote ? `<br><small>${accentNote}</small>` : ''}${finalAlternativesNote(q,user,matchedFinalAnswer)}<br><small>${q.explanation || ''}</small>`, 'good');
        } else {
          this.setFeedback(`❌ Not quite. Correct answer: <strong>${escapeHtml(q.expectedDisplay)}</strong><br><small>${q.explanation || ''}</small><br><small>Try again. Get it right to continue.</small>`, 'bad');
        }
      }

      // Stats for MCQ too
      if (q.mode === 'mcq') this.bumpStats(q.id, correct);
      this.adjustItemScore(q.id, correct);
      this.updatePerfectMastery(q, correct, perfect);
      this.recordSessionAnswer(correct);

      this.answered = !!correct;
      this.lastAnswerCorrect = !!correct;
      this.questionHadWrong = !correct || !!this.questionHadWrong;
      if (!correct) this.sessionQuestionRecorded = false;
      if (q.module === 'numbers' && !q.studyMode) this.$.nextNumbersBtn.disabled = !correct;
      else this.$.nextQBtn.disabled = !correct;
      this.saveSoon();
      if (correct && q.module.startsWith('final_')) {
        const completed=q;
        setTimeout(()=>{ if(this.currentQuestion===completed && this.answered) this.nextQuestion({keepFeedback:false}); }, 900);
      }
    },

    bumpStats(id, correct) {
      if (!id) return;
      const st = this.state.userStats[id] || { attempts: 0, correct: 0 };
      st.attempts = (st.attempts || 0) + 1;
      if (correct) st.correct = (st.correct || 0) + 1;
      this.state.userStats[id] = st;
    },

    updatePerfectMastery(question, correct, perfect) {
      if (!correct || !perfect || !this.state.settings.masterAfterTwoPerfect || !this.activeSession || !question?.id) return;
      this.activeSession.perfectByItem ||= {};
      this.activeSession.masteredItems ||= new Set();
      const count = Math.min(2, (Number(this.activeSession.perfectByItem[question.id]) || 0) + 1);
      this.activeSession.perfectByItem[question.id] = count;
      if (count >= 2) this.activeSession.masteredItems.add(question.id);
      this.saveSoon();
    },

    adjustItemScore(id, correct) {
      if (!id) return;
      const curr = this.state.itemScores[id] ?? 2;
      this.state.itemScores[id] = correct ? Math.min(5, curr + 1) : Math.max(0, curr - 1);
    },

    accentNoteIfNeeded(userInput, expected) {
      // If expected contains diacritics but user didn't type any, nudge gently.
      const hasExpectedDia = stripDiacritics(expected) !== expected;
      const userHasDia = stripDiacritics(userInput) !== userInput;
      if (hasExpectedDia && !userHasDia) {
        return `Spelling note: <em>${escapeHtml(expected)}</em> uses an accent/diacritic. (Accents are optional for correctness here.)`;
      }
      return '';
    },

    setFeedback(html, tone /* good|bad|neutral */) {
      this.$.feedback.classList.remove('good','bad','neutral','flash-good','flash-bad');
      this.$.feedback.classList.add(tone || 'neutral');
      this.$.feedback.innerHTML = html;
      if (tone === 'good') this.$.feedback.classList.add('flash-good');
      if (tone === 'bad') this.$.feedback.classList.add('flash-bad');
    },

    // --------------------------------------------
    // Hiding questions
    // --------------------------------------------
    hideCurrentQuestion() {
      const q = this.currentQuestion;
      if (!q || !q.id) return;

      this.state.hiddenItems[q.id] = true;
      this.saveSoon();
      this.updateCountsRow();
      this.updateHiddenCountLabel();

      this.showBanner(`Hidden: <strong>${escapeHtml(this.describeId(q.id))}</strong><br><small>You can restore it in “Manage hidden questions”.</small>`);

      // If we hid the current number, also clear its reveal text.
      if (q.module === 'numbers') {
        this.$.numberSpanish.textContent = '';
      }

      // Move on immediately
      this.answered = true;
      this.nextQuestion({ forceModule: this.soloMode || null, keepFeedback: false });
    },

    describeId(id) {
      if (id.startsWith('number-')) {
        return `Number ${id.replace('number-','')}`;
      }
      if (id.startsWith('vocab-')) {
        const v = this.vocabById.get(id);
        if (v) return `Honors Vocab: "${v.en}" → ${v.sp}`;
        return id;
      }
      if (id.startsWith('mayo1-')) {
        const v = MAYO_MADNESS_LEVEL_1_POOL.find((item) => item.id === id);
        if (v) return `Mayo Madness Level 1 Vocab: "${v.en}" -> ${v.sp}`;
        return id;
      }
      if (id.startsWith('mayo2-')) {
        const v = MAYO_MADNESS_LEVEL_2_POOL.find((item) => item.id === id);
        if (v) return `Mayo Madness Level 2 Vocab: "${v.en}" -> ${v.sp}`;
        return id;
      }
      if (id.startsWith('rapid2-')) {
        const v = RAPID_TRANSLATIONS_LEVEL_2_POOL.find((item) => item.id === id);
        if (v) return `Mayo Madness Level 2 Rapid Fire Translations: "${v.en}" -> ${v.sp}`;
        return id;
      }
      if (id.startsWith('rapid-reg-')) {
        const v = RAPID_REGULAR_VERB_POOL.find((item) => item.id === id);
        if (v) return `Mayo Madness Level 2 Rapid Fire Regular Verb Conjugations: "${v.en}" -> ${v.sp}`;
        return id;
      }
      if (id.startsWith('rapid-irreg-')) {
        const v = RAPID_IRREGULAR_VERB_POOL.find((item) => item.id === id);
        if (v) return `Mayo Madness Level 2 Rapid Fire Irregular Verb Conjugations: "${v.en}" -> ${v.sp}`;
        return id;
      }
      if (id.startsWith('mayo3-')) {
        const v = MAYO_MADNESS_LEVEL_3_RAPID_TRANSLATIONS_POOL.find((item) => item.id === id);
        if (v) return `Mayo Madness Level 3 Rapid Fire Translations: "${v.en}" -> ${v.sp}`;
        return id;
      }
      if (id.startsWith('cmd-')) {
        const parts = id.split('-');
        const form = parts[parts.length - 2];
        const pol = parts[parts.length - 1];
        const verb = parts.slice(1, parts.length - 2).join('-');
        return `Command: ${verb} • ${form} • ${pol}`;
      }
      if (id.startsWith('conj-')) {
        const parts = id.split('-');
        const person = parts[parts.length - 1];
        const tense = parts[parts.length - 2];
        const verb = parts.slice(1, parts.length - 2).join('-');
        return `Conjugation: ${verb} • ${tense} • ${person}`;
      }
      if (id.startsWith('days-') || id.startsWith('months-') || id.startsWith('seasons-') || id.startsWith('time-') || id.startsWith('colors-') || id.startsWith('price-') || id.startsWith('weather-') || id.startsWith('clothing-') || id.startsWith('foods-') || id.startsWith('prog-') || id.startsWith('serestar-') || id.startsWith('gustar-') || id.startsWith('seg-') || id.startsWith('date-')) {
        return `Module item: ${id}`;
      }
      return id;
    },

    rebuildHiddenList() {
      const hiddenIds = Object.keys(this.state.hiddenItems);
      hiddenIds.sort();

      this.$.hiddenList.innerHTML = '';
      this.$.hiddenEmptyNote.style.display = hiddenIds.length ? 'none' : '';

      this.$.hiddenSummary.textContent = hiddenIds.length
        ? `${hiddenIds.length} hidden question(s).`
        : 'Nothing is hidden.';

      for (const id of hiddenIds) {
        const row = document.createElement('div');
        row.className = 'hidden-item';

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.dataset.id = id;
        cb.ariaLabel = 'Select hidden item';

        const label = document.createElement('label');
        label.style.flex = '1';

        const desc = document.createElement('div');
        desc.textContent = this.describeId(id);

        const code = document.createElement('code');
        code.textContent = id;

        label.appendChild(desc);
        label.appendChild(code);

        row.appendChild(cb);
        row.appendChild(label);

        this.$.hiddenList.appendChild(row);
      }
    },

    restoreSelectedHidden() {
      const checks = Array.from(this.$.hiddenList.querySelectorAll('input[type="checkbox"]:checked'));
      if (!checks.length) {
        this.showBanner('Select at least one hidden item to restore.');
        return;
      }
      for (const cb of checks) {
        const id = cb.dataset.id;
        delete this.state.hiddenItems[id];
      }
      this.saveSoon();
      this.ensureModuleAvailability();
      this.rebuildHiddenList();
      this.updateCountsRow();
      this.updateHiddenCountLabel();
      this.showBanner(`Restored ${checks.length} item(s).`);
    },

    restoreAllHidden() {
      const n = Object.keys(this.state.hiddenItems).length;
      this.state.hiddenItems = {};
      this.saveSoon();
      this.ensureModuleAvailability();
      this.rebuildHiddenList();
      this.updateCountsRow();
      this.updateHiddenCountLabel();
      this.showBanner(n ? `Restored all hidden items (${n}).` : 'Nothing to restore.');
    },

    exportHidden() {
      this.debounceButton(this.$.exportHiddenBtn);

      const payload = {
        version: APP_VERSION,
        hiddenItems: this.state.hiddenItems
      };
      downloadJson('spanishPractice_hiddenQuestions.json', payload);
      this.showBanner('Exported hidden list as JSON.');
    },

    importHiddenFile(e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      e.target.value = '';

      const replace = !!this.$.importHiddenReplace.checked;

      file.text().then((txt) => {
        let parsed;
        try {
          parsed = JSON.parse(txt);
        } catch {
          this.showBanner('That file is not valid JSON.');
          return;
        }

        let hidden = null;
        if (isPlainObject(parsed) && isPlainObject(parsed.hiddenItems)) hidden = parsed.hiddenItems;
        else if (isPlainObject(parsed) && isPlainObject(parsed.hiddenQuestions)) hidden = parsed.hiddenQuestions;
        else if (isPlainObject(parsed)) hidden = parsed; // allow raw map

        if (!isPlainObject(hidden)) {
          this.showBanner('Hidden import must be an object of { "question-id": true, ... }.');
          return;
        }

        const nextHidden = replace ? {} : { ...this.state.hiddenItems };
        for (const [k, v] of Object.entries(hidden)) {
          if (typeof k === 'string' && v) nextHidden[k] = true;
        }

        this.state.hiddenItems = nextHidden;
        this.saveSoon();
        this.ensureModuleAvailability();
        this.rebuildHiddenList();
        this.updateCountsRow();
        this.updateHiddenCountLabel();
        this.showBanner(`Imported hidden list (${Object.keys(hidden).length} entries).`);
      });
    },

    // --------------------------------------------
    // Export / Import / Reset (full state)
    // --------------------------------------------
    exportAll() {
      this.debounceButton(this.$.exportAllBtn);

      const payload = {
        version: APP_VERSION,
        settings: this.state.settings,
        hiddenItems: this.state.hiddenItems,
        itemScores: this.state.itemScores,
        moduleChoices: this.state.moduleChoices,
        vocabChecksum: this.state.vocabChecksum,
        userStats: this.state.userStats,
        finalProgress: this.state.finalProgress
      };
      downloadJson('spanishPracticeApp_userData_v2.json', payload);
      this.showBanner('Exported user data as JSON.');
    },

    importAllFile(e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      e.target.value = '';

      file.text().then((txt) => {
        let parsed;
        try {
          parsed = JSON.parse(txt);
        } catch {
          this.showBanner('That file is not valid JSON.');
          return;
        }

        const next = sanitizeState(parsed);

        this.state = next;
        saveState(this.state);

        this.refreshSettingsUI();
        this.ensureModuleAvailability();
        this.updateCountsRow();
        this.updateHiddenCountLabel();

        this.state.hiddenItems = this.state.hiddenItems || {};
        this.state.hiddenQuestions = this.state.hiddenItems;
        this.state.itemScores = this.state.itemScores || {};
      this.state.moduleChoices = this.state.moduleChoices || { practiceMix: 50, showKeyHintStrip: false, newModulesAnswerMode: 'spelling', elSolYLunaContentMode: 'mixed' };
        this.showBanner('Imported user data.');
        this.nextQuestion({ keepFeedback: false });
      });
    },

    resetAll() {
      this.debounceButton(this.$.resetBtn);

      const ok = window.confirm('Reset will clear this app’s saved data (settings, hidden items, scores, stats). Continue?');
      if (!ok) return;
      this.undoResetSnapshot = JSON.parse(JSON.stringify(this.state));
      try {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch (err) {
        if (window.APP_DEBUG) console.warn('Storage clear issue:', err);
      }
      this.state = defaultState();
      this.state.hiddenQuestions = this.state.hiddenItems;
      saveState(this.state);

      this.practiceRequested = false;
      this.currentNumber = null;
      this.numbersStatus = '';

      this.refreshSettingsUI();
      this.ensureModuleAvailability();
      this.updateCountsRow();
      this.updateHiddenCountLabel();

      this.showBanner('Reset complete. Back to defaults.');
      this.showUndoToast();
      this.nextQuestion({ forceModule: 'numbers', keepFeedback: false });
    },

    showUndoToast() {
      clearTimeout(this.undoTimer);
      this.$.undoToastText.textContent = 'Progress reset. Undo available for 5 seconds.';
      this.$.undoToast.style.display = 'flex';
      this.undoTimer = setTimeout(() => {
        this.$.undoToast.style.display = 'none';
        this.undoResetSnapshot = null;
      }, 5000);
    },

    undoReset() {
      if (!this.undoResetSnapshot) return;
      clearTimeout(this.undoTimer);
      this.state = sanitizeState(this.undoResetSnapshot);
      this.state.hiddenQuestions = this.state.hiddenItems;
      saveState(this.state);
      this.$.undoToast.style.display = 'none';
      this.refreshSettingsUI();
      this.ensureModuleAvailability();
      this.updateCountsRow();
      this.updateHiddenCountLabel();
      this.renderKeyHintStrip();
      this.showBanner('Reset undone. Previous progress restored.');
      this.nextQuestion({ keepFeedback: false });
      this.undoResetSnapshot = null;
    },

    debounceButton(btn) {
      btn.disabled = true;
      setTimeout(() => { btn.disabled = false; }, 650);
    },

    // --------------------------------------------
    // Accent insertion
    // --------------------------------------------
    insertAccent(char) {
      const input = this.$.answerInput;
      if (!input || input.offsetParent === null) return; // hidden
      input.focus();

      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? input.value.length;

      const before = input.value.slice(0, start);
      const after = input.value.slice(end);

      input.value = before + char + after;

      const pos = start + char.length;
      input.setSelectionRange(pos, pos);
    },

    // --------------------------------------------
    // Persistence (debounced)
    // --------------------------------------------
    saveSoon() {
      clearTimeout(this.saveTimer);
      this.state.hiddenQuestions = this.state.hiddenItems;
      this.syncActiveSessionDraft();
      this.saveTimer = setTimeout(() => saveState(this.state), 450);
    },

    runAutomatedChecks(opts = {}) {
      const { startup = false } = opts;
      const results = [];
      const requiredModules = ['days', 'months', 'seasons', 'time', 'colors', 'mayo_madness_1', 'mayo_madness_2', 'rapid_translations_2', 'rapid_regular_verbs', 'rapid_irregular_verbs', 'mayo_madness_3_rapid_translations', 'prices', 'weather', 'clothing', 'foods', 'present_progressive', 'ser_estar', 'gustar', 'dates', 'test_for_review', 'honors_ordinal_numbers', 'honors_test1_review', 'test2_review', 'guadalupe_vocab', 'el_sol_y_la_luna_quiz', 'guadalupe_story_easy', 'guadalupe_story_hard', 'irregular_preterite_group2', 'test3_review'];
      const hasModules = requiredModules.every((key) => MODULES.some((m) => m.key === key) && modules[key]);
      results.push({ ok: hasModules, label: 'Expanded modules registered (including Mayo Madness parent submodules)' });
      const adapterState = { hidden: this.state.hiddenItems, recent: this.recentByModule, activeSession: this.activeSession, current: this.currentQuestion };
      const moduleItemsValid = [];
      try {
        this.state.hiddenItems = {}; this.recentByModule = Object.fromEntries(Object.keys(adapterState.recent || {}).map(key => [key, []])); this.activeSession = null;
        for (const module of MODULES) {
          const question = this.generateQuestion(module.key);
          const item = question?.studyItem;
          const sourceChoiceMatches = question?.mode !== 'mcq' || (Array.isArray(question.options) && Number.isInteger(question.correctIndex) && item?.answer === question.options[question.correctIndex]);
          moduleItemsValid.push(!!item && item.moduleId === module.key && !!item.id && !!item.prompt && !!item.answer && Array.isArray(item.acceptedAnswers) && Array.isArray(item.choices) && sourceChoiceMatches);
        }
      } finally {
        this.state.hiddenItems = adapterState.hidden; this.recentByModule = adapterState.recent; this.activeSession = adapterState.activeSession; this.currentQuestion = adapterState.current;
      }
      results.push({ ok: moduleItemsValid.length === MODULES.length && moduleItemsValid.every(Boolean), label: `All ${MODULES.length} existing modules produce reusable study-content items with stable IDs, prompts, answers, aliases, and choices` });
      results.push({ ok: matchesGenderSlashAnswer('cansado/a','cansado') && matchesGenderSlashAnswer('cansado/a','cansada') && matchesGenderSlashAnswer('rápido/a','rápido') && matchesGenderSlashAnswer('rápido/a','rápida') && !matchesGenderSlashAnswer('rápido/a','rapido') && matchesGenderSlashAnswer('contenta/o','contento'), label: 'Gender slash answers accept either exact accented form only' });
      results.push({ ok: lenientSpellingMatch('plta', ['la plata']) === false && lenientSpellingMatch('plta', ['plata']) && lenientSpellingMatch('conoser', ['conocer']) && !lenientSpellingMatch('perro', ['gato']) && !lenientSpellingMatch('la casas', ['la casa']), label: 'Typed answers tolerate a small spelling typo without accepting a different word or word form' });
      const test2Sample = modules.test2_review.generateQuestion(this);
      results.push({ ok: !!test2Sample && TEST2_REGULAR.some((item) => item.answer === 'hablé') && TEST2_REGULAR.some((item) => item.answer === 'hablabais') && TEST2_REGULAR.some((item) => item.answer === 'comíamos') && TEST2_IRREGULARS.ser.yo === 'fui' && TEST2_IRREGULARS.hacer.él === 'hizo' && SUMMER_TIME_WORDS_POOL.some((item) => item.id === 'summer-time-1') && TEST2_SCENES.length === 16 && TEST2_SCENE_BATCHES.length === 29 && TEST2_SCENE_BATCHES.every((batch)=>batch.items.length===2||batch.items.length===3), label: 'Test 2 Review combines regular tenses, requested irregulars, time words, and 2–3-box Rogelio scenes' });
      results.push({ ok: GUADALUPE_VOCAB_POOL.length === 53 && new Set(GUADALUPE_VOCAB_POOL.map((item) => item.id)).size === 53 && GUADALUPE_VOCAB_POOL.every(item => GUADALUPE_SPANISH_DEFINITIONS[item.sp]), label: 'Guadalupe Vocab has 53 distinct stable cards with Spanish definitions' });
      results.push({ ok: GUADALUPE_STORY_EASY.length + GUADALUPE_STORY_HARD.length === 20 && Object.keys(GROUP2_FORMS).join(',') === 'tener,estar,dar,ver,poner,querer' && GROUP2_ITEMS.length === 36, label: 'Guadalupe comprehension has 20 questions and Group 2 covers all 36 forms' });
      const newModuleKeys = ['guadalupe_story_easy','guadalupe_story_hard','irregular_preterite_group2','test3_review','el_sol_y_la_luna_quiz'];
      results.push({ ok: newModuleKeys.every((key) => MODULES.some((module) => module.key === key) && !!modules[key] && !!this.$[`toggle_${key}`]), label: 'New Spanish 2 modules have registry entries, generators, and visible settings controls' });
      const solLunaSample = modules.el_sol_y_la_luna_quiz.generateQuestion(this);
      const solLunaSilver = EL_SOL_Y_LA_LUNA_VOCAB.find((item) => item.prompt.includes('silver'));
      const solLunaLoQue = EL_SOL_Y_LA_LUNA_VOCAB.find((item) => item.answer === 'lo que');
      const packetVocab = ['el cuerpo','celestial','las huellas','un salón','un zorro','dar luz','costar la vida','echarse','la hoguera','los jóvenes','el dios','felicitar','había','hubo','habría','burlarse','tan valiente como','atreverse','ofrecer','discutir','entre sí','dijeron','quisieron','se había levantado','los viejitos','gritar','pedir','la mano','lo que','quedar','dar','ponerse','mayores','menores','el algodón','el oro','la plata','el fuego','acercarse','encender','retirarse','tratar de entrar','hacia','acostarse','tranquilamente','tocarle a uno','tener vergüenza','esperar','no había fuego','las luces','obscurecer','agarrar','un conejo','arrojar','tirar','pegar','fijarse'];
      const solLunaQ3 = EL_SOL_Y_LA_LUNA_COMPREHENSION[3];
      const tecuQ = EL_SOL_Y_LA_LUNA_COMPREHENSION[4];
      const solLunaTyped = this.toStudyContentItem('el_sol_y_la_luna_quiz', { id:'test-sol-luna-alias', mode:'text', prompt:'Who?', expectedDisplay:'Nanahuatzin.', acceptedAnswers:['Nano.'] });
      const masteryTest = { state:{settings:{masterAfterTwoPerfect:true}}, activeSession:{masteredItems:new Set(),perfectByItem:{}}, saveSoon(){} };
      App.updatePerfectMastery.call(masteryTest, {id:'sample'}, true, false);
      const imperfectNotMastered = !masteryTest.activeSession.masteredItems.has('sample');
      App.updatePerfectMastery.call(masteryTest, {id:'sample'}, true, true);
      App.updatePerfectMastery.call(masteryTest, {id:'sample'}, true, true);
      const mastersAfterTwo = masteryTest.activeSession.masteredItems.has('sample');
      results.push({ ok: EL_SOL_Y_LA_LUNA_COMPREHENSION.length === 20 && EL_SOL_Y_LA_LUNA_VOCAB.length === 57 && EL_SOL_Y_LA_LUNA_POOL.length === 77 && getElSolYLunaPool('vocabulary').length === 57 && getElSolYLunaPool('comprehension').length === 20 && getElSolYLunaPool('mixed').length === 77 && new Set(EL_SOL_Y_LA_LUNA_POOL.map(item=>item.id)).size === 77 && EL_SOL_Y_LA_LUNA_POOL.every(item=>item.prompt && item.answer && item.distractors.length === 3 && new Set([item.answer,...item.distractors]).size === 4), label:'El Sol y La Luna has 57 vocabulary and 20 comprehension items with stable IDs and valid choices' });
      results.push({ ok: packetVocab.length === 57 && packetVocab.every((term,index)=>EL_SOL_Y_LA_LUNA_VOCAB[index]?.answer===term) && !EL_SOL_Y_LA_LUNA_VOCAB.some(item=>['las luces celestiales','la luna','el sol','dispuesto','hablaron entre sí','se echó al fuego'].includes(item.answer)), label:'El Sol y La Luna vocabulary matches the packet list exactly, with no extra cards' });
      results.push({ ok: solLunaQ3.acceptedAnswers.includes('Nano.'), label:'El Sol y La Luna accepts Nano as Nanahuatzin in comprehension' });
      results.push({ ok: tecuQ.acceptedAnswers.includes('Tecu.'), label:'El Sol y La Luna accepts Tecu as Tecuciztécatl in comprehension' });
      results.push({ ok: solLunaTyped.acceptable instanceof Set && [...solLunaTyped.acceptable].some(answer=>normalizeLoose(answer)===normalizeLoose('Nano')), label:'The typed-answer grader receives aliases from the shared module adapter' });
      results.push({ ok: solLunaSilver?.answer === 'la plata' && solLunaSilver.acceptedAnswers.includes('plata') && solLunaLoQue?.prompt.includes('that which') && lenientSolLunaVocabMatch('la plta',[solLunaSilver.answer]), label:'El Sol y La Luna accepts article-free vocabulary and small spelling typos' });
      results.push({ ok: ['ofrezco','pide','pidió','pida','pidiera','pidiendo','dijeron','se acercó','se retiró','trató de entrar','le tocó a Tecuciztécatl','tenía vergüenza','esperaron','agarró','arrojó','pegándole','se fija'].every(form=>EL_SOL_Y_LA_LUNA_VOCAB.some(item=>item.acceptedAnswers.includes(form))) && !EL_SOL_Y_LA_LUNA_VOCAB.find(item=>item.answer==='pedir').prompt.includes('pido'), label:'El Sol y La Luna accepts the packet-listed verb forms with subject/tense cues' });
      results.push({ ok: imperfectNotMastered && mastersAfterTwo && !!solLunaSample && EL_SOL_Y_LA_LUNA_POOL.some(item=>item.id===solLunaSample.id), label:'Two perfect answers master an item; wrong or imperfect answers do not' });
      const storyQuestions = [...GUADALUPE_STORY_EASY, ...GUADALUPE_STORY_HARD];
      results.push({ ok: storyQuestions.every((item) => item.prompt && item.answer && item.distractors.length === 3 && new Set([item.answer,...item.distractors]).size === 4) && new Set(storyQuestions.map((item) => item.id)).size === 20, label: 'All 20 Spanish story questions have four distinct answer choices and stable IDs' });
      results.push({ ok: MODULES.find((m) => m.key === 'honors_ordinal_numbers')?.level === 2 && MODULES.find((m) => m.key === 'honors_test1_review')?.level === 2, label: 'Spanish 2 Honors modules are level 2 only' });
      const ordinalAnswers = buildAcceptableAnswerSet(['tercera']);
      results.push({ ok: ordinalAnswers.has(normalizeLoose('TERCERA')) && buildAcceptableAnswerSet(['tercer']).has(normalizeLoose('tercer')) && !buildAcceptableAnswerSet(['tercera']).has(normalizeLoose('tercero')), label: 'Ordinal gender agreement and contextual tercero/tercer forms are strict' });
      results.push({ ok: honorsRegularConjugate('hablar', 'preterite', '1s') === 'hablé' && honorsRegularConjugate('comer', 'imperfect', '1p') === 'comíamos' && honorsRegularConjugate('vivir', 'imperfect', '2p') === 'vivíais', label: 'Honors regular preterite/imperfect endings cover all six persons' });
      results.push({ ok: buildAcceptableAnswerSet(undefined).size === 0 && buildAcceptableAnswerSet(['preterite']).has(normalizeLoose('preterite')), label: 'Answer-set construction safely handles questions without a typed-answer list' });
      results.push({ ok: buildAcceptableAnswerSet(['suddenly', 'all of a sudden']).has(normalizeLoose('all of a sudden')) && buildAcceptableAnswerSet(['normally', 'generally']).has(normalizeLoose('generally')), label: 'Honors vocabulary accepts natural English synonyms' });
      const ordinalSample = modules.honors_ordinal_numbers.generateQuestion(this);
      results.push({ ok: !!ordinalSample && ORDINAL_POOL.length > 12, label: 'Honors ordinal module uses its complete question pool' });
      const priorCheckLevel = this.currentLevel;
      const priorCheckSolo = this.soloMode;
      const priorOrdinalOn = this.state.settings.modulesEnabled.honors_ordinal_numbers;
      const priorTestOn = this.state.settings.modulesEnabled.honors_test1_review;
      const priorTest2On = this.state.settings.modulesEnabled.test2_review;
      this.currentLevel = 'spanish2';
      this.soloMode = 'honors_ordinal_numbers';
      this.state.settings.modulesEnabled.honors_ordinal_numbers = true;
      this.state.settings.modulesEnabled.honors_test1_review = false;
      this.state.settings.modulesEnabled.test2_review = true;
      const fullOrdinalTarget = this.getSessionTarget();
      this.state.settings.modulesEnabled.honors_test1_review = true;
      const freeTest1Enabled = this.isModulePracticeEnabled('honors_test1_review');
      const freeTest1Limit = this.getHonorsTest1SessionLimit();
      this.state.settings.modulesEnabled.honors_test1_review = false;
      const freeTest2Enabled = this.isModulePracticeEnabled('test2_review');
      this.soloMode = 'honors_test1_review';
      this.state.settings.modulesEnabled.honors_test1_review = true;
      const freeTestTarget = this.getSessionTarget();
      this.currentLevel = priorCheckLevel;
      this.soloMode = priorCheckSolo;
      this.state.settings.modulesEnabled.honors_ordinal_numbers = priorOrdinalOn;
      this.state.settings.modulesEnabled.honors_test1_review = priorTestOn;
      this.state.settings.modulesEnabled.test2_review = priorTest2On;
      results.push({ ok: freeTest1Enabled && freeTest1Limit === 24, label: 'Test 1 Review stays available with its full 24-question session pool' });
      results.push({ ok: freeTest2Enabled && fullOrdinalTarget === 14 && freeTestTarget === 24, label: 'Honors modules use their complete session pools' });
      results.push({ ok: MAYO_MADNESS_SUBMODULE_KEYS.length === 6 && MAYO_MADNESS_SUBMODULE_KEYS.every((key) => requiredModules.includes(key)), label: 'Mayo Madness parent tracks all submodules' });
      results.push({ ok: !MODULES.some((m) => m.key === 'ser_estar_gustar'), label: 'Deprecated ser_estar_gustar module removed from registry' });
      results.push({ ok: DAYS_POOL.length >= 7, label: 'Days pool has >= 7 items' });
      results.push({ ok: MONTHS_POOL.length >= 12, label: 'Months pool has >= 12 items' });
      results.push({ ok: SEASONS_POOL.length >= 4, label: 'Seasons pool has >= 4 items' });
      results.push({ ok: TIME_POOL.length >= 30, label: 'Time pool has >= 30 items' });
      results.push({ ok: COLORS_POOL.length >= 15, label: 'Colors pool has >= 15 items' });
      results.push({ ok: MAYO_MADNESS_LEVEL_1_POOL.length === 9, label: 'Mayo Madness Level 1 Vocab pool has 9 items' });
      results.push({ ok: MAYO_MADNESS_LEVEL_2_POOL.length === 7, label: 'Mayo Madness Level 2 Vocab pool has 7 items' });
      results.push({ ok: RAPID_TRANSLATIONS_LEVEL_2_POOL.length === 5, label: 'Mayo Madness Level 2 Rapid Fire Translations pool has 5 items' });
      results.push({ ok: RAPID_REGULAR_VERB_POOL.length === 8, label: 'Mayo Madness Level 2 Rapid Fire Regular Verb Conjugations pool has 8 items' });
      results.push({ ok: RAPID_IRREGULAR_VERB_POOL.length === 9, label: 'Mayo Madness Level 2 Rapid Fire Irregular Verb Conjugations pool has 9 items' });
      results.push({ ok: MAYO_MADNESS_LEVEL_3_RAPID_TRANSLATIONS_POOL.length === 13, label: 'Mayo Madness Level 3 Rapid Fire Translations pool has 13 items' });
      results.push({ ok: PRICES_POOL.length >= 30, label: 'Prices pool has >= 30 items' });
      results.push({ ok: WEATHER_POOL.length >= 20, label: 'Weather pool has >= 20 items' });
      results.push({ ok: CLOTHING_POOL.length >= 20, label: 'Clothing pool has >= 20 items' });
      results.push({ ok: FOODS_POOL.length >= 20, label: 'Foods pool has >= 20 items' });
      results.push({ ok: PRESENT_PROGRESSIVE_POOL.length >= 16, label: 'Present Progressive pool has >= 16 items' });
      results.push({ ok: DATES_POOL.length >= 20, label: 'Dates pool has >= 20 items' });
      results.push({ ok: SER_ESTAR_POOL.length >= 20, label: 'Ser/Estar pool has >= 20 items' });
      results.push({ ok: GUSTAR_POOL.length >= 16, label: 'Gustar pool has >= 16 items' });
      results.push({ ok: this.vocab.length > 0, label: 'Vocab parsed entries > 0 after overlap filtering' });
      results.push({ ok: !this.vocab.some((v) => normalizeLoose(v.sp) === 'el lunes'), label: 'Vocab overlap exclusion removes dedicated-module entries (example: el lunes)' });
      results.push({ ok: this.vocab.some((v) => normalizeLoose(v.sp) === 'la pared'), label: 'Vocab keeps non-overlap entries (example: la pared)' });
      const vocabSample = this.vocab.find((v) => !this.state.hiddenItems[v.id]);
      results.push({ ok: !vocabSample || this.generateVocabQuestion()?.mode === 'text', label: 'Vocab generator returns text mode' });
      const mayoSample = modules.mayo_madness_1.generateQuestion(this);
      results.push({ ok: !!mayoSample && mayoSample.mode === 'text' && mayoSample.acceptable instanceof Set, label: 'Mayo Madness Level 1 Vocab generates text questions' });
      const deskItem = MAYO_MADNESS_LEVEL_1_POOL.find((x) => x.id === 'mayo1-escritorio');
      const deskAnswers = buildAcceptableAnswerSet(deskItem.acceptable || [deskItem.sp]);
      results.push({ ok: deskAnswers.has(normalizeLoose('pupitre')), label: 'Mayo Madness Level 1 desk accepts pupitre' });
      const mayo2Sample = modules.mayo_madness_2.generateQuestion(this);
      results.push({ ok: !!mayo2Sample && mayo2Sample.mode === 'text' && mayo2Sample.acceptable instanceof Set, label: 'Mayo Madness Level 2 Vocab generates text questions' });
      const rapidTranslationSample = modules.rapid_translations_2.generateQuestion(this);
      const rapidRegularSample = modules.rapid_regular_verbs.generateQuestion(this);
      const rapidIrregularSample = modules.rapid_irregular_verbs.generateQuestion(this);
      const mayo3Sample = modules.mayo_madness_3_rapid_translations.generateQuestion(this);
      results.push({ ok: !!rapidTranslationSample && rapidTranslationSample.mode === 'text' && rapidTranslationSample.acceptable instanceof Set, label: 'Mayo Madness Level 2 Rapid Fire Translations generates text questions' });
      results.push({ ok: !!rapidRegularSample && rapidRegularSample.mode === 'text' && rapidRegularSample.acceptable instanceof Set, label: 'Mayo Madness Level 2 Rapid Fire Regular Verb Conjugations generates text questions' });
      results.push({ ok: !!rapidIrregularSample && rapidIrregularSample.mode === 'text' && rapidIrregularSample.acceptable instanceof Set, label: 'Mayo Madness Level 2 Rapid Fire Irregular Verb Conjugations generates text questions' });
      results.push({ ok: !!mayo3Sample && mayo3Sample.mode === 'text' && mayo3Sample.acceptable instanceof Set, label: 'Mayo Madness Level 3 Rapid Fire Translations generates text questions' });
      const knowAnswers = buildAcceptableAnswerSet(RAPID_IRREGULAR_VERB_POOL.find((x) => x.id === 'rapid-irreg-know').acceptable);
      results.push({ ok: knowAnswers.has(normalizeLoose('yo se')) && knowAnswers.has(normalizeLoose('yo conozco')), label: 'Rapid Fire irregular I know accepts yo se/yo conozco variants' });
      const watchAnswers = buildAcceptableAnswerSet(RAPID_REGULAR_VERB_POOL.find((x) => x.id === 'rapid-reg-watch').acceptable);
      results.push({ ok: watchAnswers.has(normalizeLoose('miramos')) && watchAnswers.has(normalizeLoose('vemos')), label: 'Rapid Fire regular We watch accepts miramos and vemos' });
      const sisterAnswers = buildAcceptableAnswerSet(RAPID_TRANSLATIONS_LEVEL_2_POOL.find((x) => x.id === 'rapid2-sisters').acceptable);
      results.push({ ok: sisterAnswers.has(normalizeLoose('yo tengo 5 hermanas altas con ojos azules')), label: 'Rapid Fire sentence variants accept optional subject and digit forms' });
      const hurryAnswers = buildAcceptableAnswerSet(MAYO_MADNESS_LEVEL_3_RAPID_TRANSLATIONS_POOL.find((x) => x.id === 'mayo3-hurry-hungry').acceptable);
      results.push({ ok: hurryAnswers.has(normalizeLoose('nosotras estamos con prisa y tenemos hambre')), label: 'Mayo Madness Level 3 accepts subject and regional sentence variants' });
      const knewAnswers = buildAcceptableAnswerSet(MAYO_MADNESS_LEVEL_3_RAPID_TRANSLATIONS_POOL.find((x) => x.id === 'mayo3-i-knew').acceptable);
      results.push({ ok: knewAnswers.has(normalizeLoose('yo supe')) && knewAnswers.has(normalizeLoose('yo sabia')), label: 'Mayo Madness Level 3 accepts past-tense variation pairs' });
      const priorParentEnabled = this.state.settings.mayoMadnessEnabled;
      const priorLevel1Enabled = this.state.settings.modulesEnabled.mayo_madness_1;
      const priorMayoHidden = this.state.hiddenItems['mayo1-lapiz'];
      delete this.state.hiddenItems['mayo1-lapiz'];
      this.state.settings.mayoMadnessEnabled = true;
      this.state.settings.modulesEnabled.mayo_madness_1 = true;
      const mayoAvailable = this.isModulePracticeEnabled('mayo_madness_1');
      this.state.settings.mayoMadnessEnabled = priorParentEnabled;
      this.state.settings.modulesEnabled.mayo_madness_1 = priorLevel1Enabled;
      if (priorMayoHidden) this.state.hiddenItems['mayo1-lapiz'] = priorMayoHidden; else delete this.state.hiddenItems['mayo1-lapiz'];
      results.push({ ok: mayoAvailable, label: 'Mayo Madness modules are included in ordinary study access' });
      const priorNumbersMin = this.state.settings.numbersMin;
      const priorNumbersMax = this.state.settings.numbersMax;
      const priorNumbersSequential = this.state.settings.numbersSequential;
      const priorCurrentNumber = this.currentNumber;
      const priorHiddenItems = { ...this.state.hiddenItems };
      for (let n = 8; n <= 12; n++) delete this.state.hiddenItems[`number-${n}`];
      this.state.settings.numbersMin = 8;
      this.state.settings.numbersMax = 12;
      this.state.settings.numbersSequential = false;
      const rangedNumber = this.generateNumbersQuestion();
      results.push({ ok: !!rangedNumber && rangedNumber.number >= 8 && rangedNumber.number <= 12, label: 'Numbers range setting limits generated questions' });
      this.state.settings.numbersSequential = true;
      this.currentNumber = 10;
      const orderedNumber = this.generateNumbersQuestion();
      results.push({ ok: !!orderedNumber && orderedNumber.number === 11, label: 'Numbers order mode advances sequentially' });
      this.state.settings.numbersMin = priorNumbersMin;
      this.state.settings.numbersMax = priorNumbersMax;
      this.state.settings.numbersSequential = priorNumbersSequential;
      this.currentNumber = priorCurrentNumber;
      this.state.hiddenItems = priorHiddenItems;
      this.state.hiddenQuestions = this.state.hiddenItems;
      results.push({ ok: typeof this.handleRevealKey === 'function' && typeof this.handleAdvanceKey === 'function', label: 'Keyboard shortcuts registered' });
      const visibleHelpText = [
        this.$.numbersKeysHint?.textContent || '',
        this.$.numbersHint?.textContent || '',
        document.querySelector('#firstRunOverlay ul')?.textContent || '',
        document.querySelector('#numbersGuideOverlay ul')?.textContent || '',
        document.querySelector('details.settings-accordion .accordion-inner')?.textContent || ''
      ].join(' ');
      results.push({ ok: /range/i.test(visibleHelpText) && /order mode|go in order/i.test(visibleHelpText) && /typed Numbers|type and spell/i.test(visibleHelpText), label: 'Visible help text covers Numbers range, typed mode, and order mode' });
      const hasMayoSettings = !!document.getElementById('mayoMadnessDetails') && ['mayo_madness_1', 'mayo_madness_2'].every((key) => !!this.$[`toggle_${key}`]);
      const hasRapidSettings = ['rapid_translations_2', 'rapid_regular_verbs', 'rapid_irregular_verbs'].every((key) => !!this.$[`toggle_${key}`]);
      results.push({ ok: hasMayoSettings, label: 'Settings provides the Mayo Madness module controls' });
      results.push({ ok: hasRapidSettings, label: 'Settings provides the Rapid Fire module controls' });
      results.push({ ok: this.$.countsRow?.closest('.top-row')?.getAttribute('aria-hidden') === 'true', label: 'Main counts/data row stays hidden while counts logic remains available' });
      const missingToggles = MODULES
        .map((m) => m.key)
        .filter((k) => !this.$['toggle_' + k]);
      results.push({ ok: missingToggles.length === 0, label: `Module toggle wiring (${missingToggles.length ? 'missing: ' + missingToggles.join(', ') : 'all present'})` });
      const modeValid = this.state.moduleChoices.newModulesAnswerMode === 'spelling' || this.state.moduleChoices.newModulesAnswerMode === 'mixed';
      results.push({ ok: modeValid, label: 'newModulesAnswerMode setting is valid' });
      const prevMode = this.state.moduleChoices.newModulesAnswerMode;
      this.state.moduleChoices.newModulesAnswerMode = 'spelling';
      const sampleChecks = ['days', 'months', 'seasons', 'time', 'colors'].map((k) => {
        const q = modules[k].generateQuestion(this);
        return !!q && q.mode === 'text';
      });
      this.state.moduleChoices.newModulesAnswerMode = prevMode;
      results.push({ ok: sampleChecks.every(Boolean), label: 'New modules generate text mode in spelling-only setting' });
      const textOnlyChecks = ['mayo_madness_1', 'mayo_madness_2', 'rapid_translations_2', 'rapid_regular_verbs', 'rapid_irregular_verbs', 'mayo_madness_3_rapid_translations', 'prices', 'weather', 'clothing', 'foods', 'present_progressive', 'ser_estar', 'gustar', 'dates'].map((k) => {
        const q = modules[k].generateQuestion(this);
        return !!q && q.mode === 'text';
      });
      results.push({ ok: textOnlyChecks.every(Boolean), label: 'Newly added modules generate text mode' });
      const twelveFifteen = TIME_POOL.find((x) => x.id === 'time-1215');
      results.push({ ok: twelveFifteen && normalizeLoose(twelveFifteen.display).includes('doce') && !normalizeLoose(twelveFifteen.display).includes('una'), label: 'Translation audit: 12:15 uses doce, not una' });
      const janFirstAnswers = buildAcceptableAnswerSet(['el primero de enero', 'el uno de enero']);
      results.push({ ok: janFirstAnswers.has(normalizeLoose('el primero de enero')) && janFirstAnswers.has(normalizeLoose('el uno de enero')), label: 'Translation audit: first-of-month date accepts primero and uno' });
      const rainyAnswers = buildAcceptableAnswerSet(WEATHER_POOL.find((x) => x.id === 'weather-rainy').acceptable);
      results.push({ ok: rainyAnswers.has(normalizeLoose('llueve')), label: 'Translation audit: rainy/weather variants include llueve' });
      const pork = FOODS_POOL.find((x) => x.id === 'foods-pork');
      results.push({ ok: pork && normalizeLoose(pork.sp) === 'la carne de cerdo' && buildAcceptableAnswerSet(pork.acceptable).has(normalizeLoose('el cerdo')), label: 'Translation audit: pork uses food phrase and accepts common shortcut' });
      const serEstarSample = modules.ser_estar.generateQuestion(this);
      const serEstarConjugated = !!serEstarSample && serEstarSample.expectedDisplay && !['ser','estar'].includes(normalizeLoose(serEstarSample.expectedDisplay));
      results.push({ ok: serEstarConjugated, label: 'Ser/Estar expects conjugated form (not infinitive)' });
      results.push({ ok: typeof this.canAdvanceFromCurrentQuestion === 'function', label: 'Answered text questions can continue after correction feedback' });
      const priorQuestion = this.currentQuestion;
      const priorAnswered = this.answered;
      const priorLastCorrect = this.lastAnswerCorrect;
      const priorNumbersRequireTyping = this.state.settings.numbersRequireTyping;
      this.currentQuestion = { module: 'vocab', mode: 'text', id: 'smoke-text' };
      this.answered = false; this.lastAnswerCorrect = false;
      const blockTextAdvance = this.canAdvanceFromCurrentQuestion() === false;
      this.answered = true; this.lastAnswerCorrect = false;
      const blockWrongTextAdvance = this.canAdvanceFromCurrentQuestion() === false;
      this.lastAnswerCorrect = true;
      const allowCorrectTextAdvance = this.canAdvanceFromCurrentQuestion() === true;
      this.currentQuestion = { module: 'commands', mode: 'mcq', id: 'smoke-mcq' };
      this.answered = true; this.lastAnswerCorrect = false;
      const blockWrongMcqAdvance = this.canAdvanceFromCurrentQuestion() === false;
      this.lastAnswerCorrect = true;
      const allowCorrectMcqAdvance = this.canAdvanceFromCurrentQuestion() === true;
      this.state.settings.numbersRequireTyping = false;
      this.currentQuestion = { module: 'numbers', mode: 'numbers', id: 'smoke-num' };
      this.answered = false; this.lastAnswerCorrect = false;
      const allowNumbersRevealAdvance = this.canAdvanceFromCurrentQuestion() === true;
      this.state.settings.numbersRequireTyping = true;
      const blockWrongNumberAdvance = this.canAdvanceFromCurrentQuestion() === false;
      this.answered = true; this.lastAnswerCorrect = true;
      const allowCorrectNumberAdvance = this.canAdvanceFromCurrentQuestion() === true;
      this.state.settings.numbersRequireTyping = priorNumbersRequireTyping;
      this.currentQuestion = priorQuestion;
      this.answered = priorAnswered;
      this.lastAnswerCorrect = priorLastCorrect;
      results.push({ ok: blockTextAdvance && blockWrongTextAdvance && allowCorrectTextAdvance && blockWrongMcqAdvance && allowCorrectMcqAdvance && allowNumbersRevealAdvance && blockWrongNumberAdvance && allowCorrectNumberAdvance, label: 'Wrong answers cannot advance; correct typed, choice, and number answers can' });
      const priorityPracticeApp = { state: { settings: { prioritizeWeakQuestions: true }, userStats: { mastered: { attempts: 6, correct: 6 }, missed: { attempts: 3, correct: 0 } } } };
      const priorityScoreMap = { __practiceApp: priorityPracticeApp };
      const priorityItems = [{ id: 'new' }, { id: 'missed' }, { id: 'mastered' }];
      const priorityWeights = [0, 0, 0];
      const originalRandom = Math.random;
      try { for (let i = 0; i < 200; i++) { const chosen = pickByWeakScore(priorityItems, priorityScoreMap, new Set()); if (chosen) priorityWeights[priorityItems.indexOf(chosen)]++; } }
      finally { Math.random = originalRandom; }
      results.push({ ok: priorityWeights[0] > priorityWeights[2] && priorityWeights[1] > priorityWeights[2], label: 'New and missed items get more practice than repeatedly mastered items' });

      const pass = results.filter((r) => r.ok).length;
      const lines = results.map((r) => `${r.ok ? 'PASS' : 'FAIL'}: ${r.label}`);
      if (window.APP_DEBUG || !startup) {
        console.group('Claro automated checks');
        for (const line of lines) console.log(line);
        console.log(`Summary: ${pass}/${results.length} passed`);
        console.groupEnd();
      }
      if (this.$.checksOutput) {
        this.$.checksOutput.className = `feedback ${pass === results.length ? 'good' : 'bad'}`;
        this.$.checksOutput.innerHTML = `${lines.join('<br>')}<br><small>Summary: ${pass}/${results.length} passed</small>`;
      }
      return { pass, total: results.length, results };
    }
  };

  // --------------------------------------------
  // Misc helpers for command module
  // --------------------------------------------
  function wrongCommandFlip(verb, form) {
    // Wrong "non-flipped" vowel: -ar uses -a, -er/-ir uses -e (typical mistake)
    const v = stripDiacritics(verb.toLowerCase());
    const type = verbType(v) || 'ar';
    let stem = v.slice(0, -2);
    if (form === 'usted') return stem + (type === 'ar' ? 'a' : 'e');
    return stem + (type === 'ar' ? 'amos' : 'emos');
  }

  function wrongIndicative(verb, form) {
    // Present indicative-ish (another common mistake)
    const v = stripDiacritics(verb.toLowerCase());
    const type = verbType(v) || 'ar';
    const stem = v.slice(0, -2);
    if (form === 'usted') {
      // 3s indicative: habla/come/vive
      const end = (type === 'ar') ? 'a' : 'e';
      return stem + end;
    }
    // nosotros indicative
    const end = (type === 'ar') ? 'amos' : (type === 'er' ? 'emos' : 'imos');
    return stem + end;
  }

  function wrongPersonCommand(verb, form) {
    // Use tú command (informal) as distractor (speak!)
    const v = stripDiacritics(verb.toLowerCase());
    const type = verbType(v) || 'ar';
    const stem = v.slice(0, -2);
    if (type === 'ar') return stem + 'a';
    return stem + 'e';
  }

  function commandExplanation(verb, form, pol) {
    const v = stripDiacritics(verb.toLowerCase());
    const type = verbType(v);
    const flip = type === 'ar' ? '(-ar → -e)' : '(-er/-ir → -a)';
    const nos = type === 'ar' ? '(-ar → -emos)' : '(-er/-ir → -amos)';

    const base = form === 'usted'
      ? `Usted commands use the present subjunctive: start from the “yo” form, drop <em>-o</em>, then flip the vowel ${flip}.`
      : `Nosotros commands: same flip + <em>-mos</em> ${nos}.`;

    const pron = pol === 'neg'
      ? 'Negative commands put pronouns <strong>before</strong> the verb.'
      : 'Affirmative commands attach pronouns to the <strong>end</strong> of the verb.';

    return `${base} ${pron}`;
  }

  function tenseExplanation(verb, tense, person, expected) {
    const v = stripDiacritics(verb.toLowerCase());
    if (IRREGULAR[tense] && IRREGULAR[tense][v]) {
      return `Irregular form: <strong>${escapeHtml(expected)}</strong> (memorize this one).`;
    }
    if (tense === 'present') {
      return 'Present tense regular endings depend on -ar/-er/-ir (stem changes may apply).';
    }
    if (tense === 'preterite') {
      return 'Preterite: completed actions (many irregulars + spelling changes exist).';
    }
    if (tense === 'imperfect') {
      return 'Imperfect: ongoing/habitual past (fewer irregulars).';
    }
    return '';
  }

  function personLabel(code) {
    return PERSONS.find(p => p.code === code)?.display || code;
  }

  function capitalize(str) {
    if (!str) return str;
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function downloadJson(filename, obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Expose for debugging
  // Shared answer banks keep choices relevant when legacy vocabulary is studied in a new mode.
  App.studyAnswerBanks = { days: DAYS_POOL, months: MONTHS_POOL, seasons: SEASONS_POOL, colors: COLORS_POOL };
  // Legacy lessons already contain reusable prompts, answers, aliases and stable IDs.
  // Sample their own generator to build same-lesson choices for the Claro study modes.
  App.getStudyAnswerCandidates = function(moduleKey, excludedAnswer, limit = 30, currentQuestion = null) {
    const remote = this.remoteModuleItems?.[moduleKey];
    const answers = new Map();
    const add = value => {
      const answer = String(value ?? '').trim();
      if (!answer || answer === String(excludedAnswer ?? '').trim()) return;
      const key = answer.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      if (key) answers.set(key, answer);
    };
    (remote || []).forEach(item => { add(item.answer); (item.acceptedAnswers || item.accepted_answers || []).forEach(add); });
    (this.getStudyContent?.(moduleKey) || []).forEach(item => { add(item.answer); (item.acceptedAnswers || []).forEach(add); (item.choices || []).forEach(add); });
    if (moduleKey === 'test_for_review' && currentQuestion) {
      answers.clear();
      const prompt = String(currentQuestion.prompt || '').replace(/<[^>]*>/g, ' ').toLocaleLowerCase();
      if (prompt.includes('what does')) TEST_FOR_REVIEW_MEANINGS.forEach(item => [item.answer, item.wrong, item.wrong2].forEach(add));
      else if (prompt.includes('conjugate')) [...TEST_FOR_REVIEW_POOLS.irregularPreterite, ...TEST_FOR_REVIEW_POOLS.irregularImperfect].forEach(item => add(item.answer));
      else if (prompt.includes('complete the sentence')) TEST_FOR_REVIEW_USAGE_ITEMS.forEach(item => [item.answer, ...(item.alts || [])].forEach(add));
      return [...answers.values()].slice(0, limit);
    }
    if (moduleKey === 'test2_review' && currentQuestion) {
      answers.clear();
      const prompt = String(currentQuestion.prompt || '').replace(/<[^>]*>/g, ' ').toLocaleLowerCase();
      if (prompt.includes('time words')) SUMMER_TIME_WORDS_POOL.forEach(item => add(item.sp));
      else if (prompt.includes('conjugate')) [...TEST2_REGULAR, ...TEST2_IRREGULAR_ITEMS].forEach(item => add(item.answer));
      return [...answers.values()].slice(0, limit);
    }
    if (moduleKey === 'honors_test1_review' && currentQuestion) {
      answers.clear();
      const prompt = String(currentQuestion.prompt || '').replace(/<[^>]*>/g, ' ').toLocaleLowerCase();
      if (prompt.includes('translate into spanish')) HONORS_TIME_WORDS.forEach(item => add(item.sp));
      else if (prompt.includes('translate to english')) {
        [...HONORS_PRETERITE_POOL, ...HONORS_IMPERFECT_POOL].forEach(item => honorsEnglishTranslation(item.verb, item.tense, item.person).forEach(add));
      } else if (prompt.includes('identify the infinitive')) {
        [...HONORS_PRETERITE_POOL, ...HONORS_IMPERFECT_POOL].forEach(item => add(item.verb));
      } else if (prompt.includes('conjugate') || prompt.includes('complete the sentence')) {
        [...HONORS_PRETERITE_POOL, ...HONORS_IMPERFECT_POOL].forEach(item => add(honorsRegularConjugate(item.verb, item.tense, item.person)));
      }
      return [...answers.values()].slice(0, limit);
    }
    if (!remote?.length) {
      const generator = modules[moduleKey]?.generateQuestion;
      if (generator) {
        const originalQuestion = this.currentQuestion;
        const originalLevel = this.currentLevel;
        const originalSolo = this.soloMode;
        const originalRecent = Object.fromEntries(Object.entries(this.recentByModule || {}).map(([key, value]) => [key, Array.isArray(value) ? value.slice() : value]));
        for (let i = 0; i < limit; i++) {
          let question;
          try { question = this.generateQuestion(moduleKey); } catch (_) { question = null; }
          if (!question) continue;
          add(question.studyItem?.answer ?? question.expectedDisplay ?? question.answer ?? question.sp);
          (question.studyItem?.acceptedAnswers || []).forEach(add);
          if (question.acceptable instanceof Set) question.acceptable.forEach(add);
          else if (Array.isArray(question.acceptable)) question.acceptable.forEach(add);
          (question.acceptedAnswers || question.accepted_answers || []).forEach(add);
          (question.options || []).forEach(add);
        }
        this.currentQuestion = originalQuestion;
        this.currentLevel = originalLevel;
        this.soloMode = originalSolo;
        this.recentByModule = this.recentByModule || {};
        for (const key of Object.keys(this.recentByModule)) if (!(key in originalRecent)) delete this.recentByModule[key];
        Object.entries(originalRecent).forEach(([key, value]) => { this.recentByModule[key] = value; });
      }
    }
    return [...answers.values()];
  };
  window.SpanishPracticeApp = App;
  window.runAutomatedChecks = () => App.runAutomatedChecks({ startup: false });

  window.addEventListener('DOMContentLoaded', () => {
    App.init();
    const notice = new URLSearchParams(window.location.search).get('atlas_notice');
    const messages = {
      feedback_submitted: 'Feedback submitted — thanks for helping improve Atlas.',
    };
    if (messages[notice]) {
      showTallyReturnNotice(messages[notice]);
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('atlas_notice');
      window.history.replaceState({}, '', cleanUrl);
    }
    const switcher = document.querySelector('.brand-switcher');
    const button = document.getElementById('appSwitcherButton');
    const menu = document.getElementById('appSwitcherMenu');
    if (switcher && button && menu) {
      button.addEventListener('click', () => { menu.hidden = !menu.hidden; button.setAttribute('aria-expanded', String(!menu.hidden)); });
      document.addEventListener('click', (event) => { if (!switcher.contains(event.target)) { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); } });
      document.addEventListener('keydown', (event) => { if (event.key === 'Escape') { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); } });
    }
    const classSwitcher = document.querySelector('.top-actions .dashboard-switcher');
    const classButton = document.getElementById('classSwitcherButton');
    const classMenu = document.getElementById('classSwitcherMenu');
    const classLabel = document.getElementById('classSwitcherLabel');
    const syncClassSwitcher = () => {
      const spanish2 = App.currentClass === 'spanish2';
      const currentClassLabel = spanish2 ? 'Spanish 2 Honors' : App.currentClass === 'spanish1a' ? 'Spanish 1A' : 'Spanish 1B';
      if (classLabel) classLabel.textContent = currentClassLabel;
      classButton.setAttribute('aria-label', `Choose class. Current class: ${currentClassLabel}`);
      classMenu?.querySelectorAll('[data-class]').forEach((option) => { const current = option.dataset.class === App.currentClass; option.classList.toggle('is-current', current); option.setAttribute('aria-current', current ? 'page' : 'false'); });
    };
    if (classSwitcher && classButton && classMenu) {
      classButton.addEventListener('click', () => { classMenu.hidden = !classMenu.hidden; classButton.setAttribute('aria-expanded', String(!classMenu.hidden)); });
      classMenu.querySelectorAll('[data-class]').forEach((option) => option.addEventListener('click', () => { App.setLevel(option.dataset.class, { historyMode: 'push' }); classMenu.hidden = true; classButton.setAttribute('aria-expanded', 'false'); syncClassSwitcher(); }));
      document.addEventListener('click', (event) => { if (!classSwitcher.contains(event.target)) { classMenu.hidden = true; classButton.setAttribute('aria-expanded', 'false'); } });
      document.addEventListener('keydown', (event) => { if (event.key === 'Escape') { classMenu.hidden = true; classButton.setAttribute('aria-expanded', 'false'); } });
      syncClassSwitcher();
    }
  });
})();
