/**
 * What Rani and Ustaad say (ui/guide.js), in every language Rani and Ustaad talk
 * in (progress/talkLang.js). Every language in its own script, except Hinglish
 * (Roman, as Delhi texts it). Written by Claude, 10 Dec 2026: each wants a native
 * speaker's read before it is called done.
 *
 * In a line: {N2O} is the nitro's badge (lit up, as on the HUD), {key} the key or
 * button for it (SPACE, N₂O, X…), {press} the word for pressing it (a tap on a
 * touch screen).
 *
 * A talk is one panel or two, each one character's. who: 'rani' | 'ustaad'.
 * face: Rani's expression (her picture). focus: what on the screen the line is
 * about, lit up where it is: 'meter' the N₂O meter, 'nitro' the nitro's key or
 * button, 'fire' the fire's, 'prey' the rival a lesson after it uses (race/Lessons.js),
 * 'upgrade' the home's upgrade button, 'missions' the home's missions.
 */

export const LANGS_WRITTEN = ['en', 'hi', 'ta', 'te', 'kn', 'mr', 'id'];

export const TALKS = {
  // the first drift (Game: a drift of 12 m or more)
  drift: [
    {
      who: 'rani',
      face: 'whoa',
      focus: 'meter',
      say: {
        en: 'Whoa, you drifted! See that {N2O}? Your slide just filled some of it.',
        hi: 'Arre wah, drift! Yeh {N2O} dekha? Tumhari slide ne isse thoda bhar diya.',
        ta: 'அடடா, டிரிஃப்ட்! இந்த {N2O} பார்த்தியா? உன் ஸ்லைடு அதை கொஞ்சம் நிரப்பிடுச்சு.',
        te: 'అరె వాహ్, డ్రిఫ్ట్! ఈ {N2O} చూశావా? నీ స్లైడ్ దాన్ని కొంచెం నింపింది.',
        kn: 'ಅಬ್ಬಾ, ಡ್ರಿಫ್ಟ್! ಈ {N2O} ನೋಡಿದ್ಯಾ? ನಿನ್ನ ಸ್ಲೈಡ್ ಅದನ್ನ ಸ್ವಲ್ಪ ತುಂಬಿಸ್ತು.',
        mr: 'अरे वा, ड्रिफ्ट! हा {N2O} बघ, तुझ्या स्लाइडने तो थोडा भरला.',
        id: 'Wah, kamu nge-drift! Lihat {N2O} itu? Drift-mu barusan mengisinya sedikit.',
      },
    },
    {
      who: 'rani',
      face: 'point',
      focus: 'nitro',
      say: {
        en: 'Drift more and the tank fills. Full? {press} {key} on a straight, and fly!',
        hi: 'Aur drift karo, tank bharega. Full? Seedhi sadak pe {key} {press} aur udd jao!',
        ta: 'இன்னும் டிரிஃப்ட் பண்ணு, டேங்க் நிறையும். ஃபுல் ஆச்சா? நேர் ரோட்டில் {key} {press}, பறந்து போ!',
        te: 'ఇంకా డ్రిఫ్ట్ చెయ్, ట్యాంక్ నిండుతుంది. ఫుల్ అయిందా? నేరుగా ఉన్న రోడ్డుపై {key} {press}, ఎగిరిపో!',
        kn: 'ಇನ್ನೂ ಡ್ರಿಫ್ಟ್ ಮಾಡು, ಟ್ಯಾಂಕ್ ತುಂಬುತ್ತೆ. ಫುಲ್ ಆಯ್ತಾ? ನೇರ ರಸ್ತೆಯಲ್ಲಿ {key} {press}, ಹಾರಿ ಹೋಗು!',
        mr: 'अजून ड्रिफ्ट कर, टाकी भरेल. फुल झाली? सरळ रस्त्यावर {key} {press} आणि उडून जा!',
        id: 'Drift terus, tangkinya terisi. Penuh? {press} {key} di jalan lurus, lalu terbang!',
      },
    },
  ],
  near: [
    {
      who: 'rani',
      face: 'point',
      focus: 'meter',
      say: {
        en: 'Close one! Near misses fill your {N2O} too.',
        hi: 'Bal-bal bache! Near miss se bhi {N2O} bharta hai.',
        ta: 'நூலிழையில் தப்பிச்ச! நியர் மிஸ்ஸும் {N2O} நிரப்பும்.',
        te: 'త్రుటిలో తప్పించుకున్నావ్! నియర్ మిస్‌లు కూడా {N2O} నింపుతాయి.',
        kn: 'ಸ್ವಲ್ಪದರಲ್ಲಿ ಬಚಾವ್! ನಿಯರ್ ಮಿಸ್ ಕೂಡ {N2O} ತುಂಬಿಸುತ್ತೆ.',
        mr: 'थोडक्यात बचाव! निअर मिसनेही {N2O} भरतो.',
        id: 'Nyaris kena! Lewat tipis juga mengisi {N2O}.',
      },
    },
  ],
  // the tank full (or a can's worth) for the first time: Rani on the nitro, then on ramming
  // (a rival ahead is lit up, and plays along after: race/Lessons.js 'ram')
  nitro: [
    {
      who: 'rani',
      face: 'point',
      focus: 'nitro',
      say: {
        en: 'Nitro ready! {press} {key} to use it, and fly!',
        hi: 'Nitro ready! {key} {press} aur udd jao!',
        ta: 'நைட்ரோ ரெடி! {key} {press}, பறந்து போ!',
        te: 'నైట్రో రెడీ! {key} {press}, ఎగిరిపో!',
        kn: 'ನೈಟ್ರೋ ರೆಡಿ! {key} {press}, ಹಾರಿ ಹೋಗು!',
        mr: 'नायट्रो तयार! {key} {press} आणि उडून जा!',
        id: 'Nitro siap! {press} {key}, lalu terbang!',
      },
    },
    {
      who: 'rani',
      face: 'sure',
      focus: 'prey',
      need: 'prey',
      say: {
        en: 'And see that auto? Ram it from behind, fast or on nitro, and it is wrecked!',
        hi: 'Woh auto dikha? Peeche se tez ya nitro pe thok do, wreck ho jayega!',
        ta: 'அந்த ஆட்டோ தெரியுதா? பின்னாடியிருந்து வேகமா, இல்ல நைட்ரோல மோது, நொறுங்கிடும்!',
        te: 'ఆ ఆటో కనిపిస్తోందా? వెనకనుంచి వేగంగా, లేదా నైట్రోతో గుద్దు, తుక్కుతుక్కవుతుంది!',
        kn: 'ಆ ಆಟೋ ಕಾಣ್ತಿದ್ಯಾ? ಹಿಂದಿನಿಂದ ಜೋರಾಗಿ, ಇಲ್ಲ ನೈಟ್ರೋದಲ್ಲಿ ಗುದ್ದು, ಪುಡಿಪುಡಿ ಆಗುತ್ತೆ!',
        mr: 'ती रिक्षा दिसली? मागून वेगात, किंवा नायट्रोवर धडक दे, तिचा चुराडा होईल!',
        id: 'Lihat bajaj itu? Tabrak dari belakang, kencang atau pakai nitro, hancur dia!',
      },
    },
  ],
  jump: [
    {
      who: 'ustaad',
      say: {
        en: 'Airborne! Land straight and you keep your speed.',
        hi: 'Udd gaye! Seedha land karo, speed bani rahegi.',
        ta: 'பறந்துட்ட! நேரா இறங்கு, வேகம் குறையாது.',
        te: 'ఎగిరావ్! నేరుగా దిగు, స్పీడ్ తగ్గదు.',
        kn: 'ಸೂಪರ್ ಜಂಪ್! ನೇರವಾಗಿ ಇಳಿ, ಸ್ಪೀಡ್ ಕಡಿಮೆ ಆಗಲ್ಲ.',
        mr: 'भारी उडी! सरळ उतर, वेग टिकून राहील.',
        id: 'Terbang! Mendarat lurus, kecepatanmu tetap terjaga.',
      },
    },
  ],
  // a weapon picked up for the first time (Ustaad, the user's ask, 10 Dec): one that fires
  // ahead, grenades, mines; each time a rival plays along after (race/Lessons.js)
  weapon: [
    {
      who: 'ustaad',
      focus: 'fire',
      say: {
        en: 'A weapon! It fires ahead: aim at an auto in front and {press} {key}.',
        hi: 'Hathiyar mila! Yeh aage chalta hai: aage wale auto pe nishana lagao aur {key} {press}.',
        ta: 'ஆயுதம் கிடைச்சிருக்கு! இது முன்னாடி சுடும்: முன்னாடி இருக்கிற ஆட்டோவை குறி வெச்சு {key} {press}.',
        te: 'ఆయుధం దొరికింది! ఇది ముందుకి కాలుస్తుంది: ముందున్న ఆటోకి గురిపెట్టి {key} {press}.',
        kn: 'ಆಯುಧ ಸಿಕ್ತು! ಇದು ಮುಂದಕ್ಕೆ ಹಾರಿಸುತ್ತೆ: ಮುಂದಿರೋ ಆಟೋಗೆ ಗುರಿ ಇಟ್ಟು {key} {press}.',
        mr: 'शस्त्र मिळालं! हे पुढे चालतं: पुढच्या रिक्षावर नेम धर आणि {key} {press}.',
        id: 'Dapat senjata! Ini menembak ke depan: bidik bajaj di depanmu, lalu {press} {key}.',
      },
    },
    {
      who: 'ustaad',
      focus: 'prey',
      say: {
        en: 'Keep hitting the same auto and it is wrecked!',
        hi: 'Usi auto pe maarte raho, wreck ho jayega!',
        ta: 'அதே ஆட்டோவை அடிச்சுக்கிட்டே இரு, நொறுங்கிடும்!',
        te: 'అదే ఆటోని కొడుతూ ఉండు, తుక్కుతుక్కవుతుంది!',
        kn: 'ಅದೇ ಆಟೋಗೆ ಹೊಡೀತಾ ಇರು, ಪುಡಿಪುಡಿ ಆಗುತ್ತೆ!',
        mr: 'त्याच रिक्षाला मारत राहा, तिचा चुराडा होईल!',
        id: 'Terus serang bajaj yang sama, pasti hancur!',
      },
    },
  ],
  grenade: [
    {
      who: 'ustaad',
      focus: 'fire',
      say: {
        en: 'Grenades! These are for the autos BEHIND you: {press} {key} when one is on your tail.',
        hi: 'Grenade! Yeh PEECHE wale autos ke liye hain: koi peeche lage to {key} {press}.',
        ta: 'கையெறி குண்டு! இது உனக்குப் பின்னாடி வர்ற ஆட்டோக்களுக்கு: ஒண்ணு துரத்தினா {key} {press}.',
        te: 'గ్రెనేడ్లు! ఇవి నీ వెనక ఉన్న ఆటోల కోసం: ఎవరైనా వెంటపడితే {key} {press}.',
        kn: 'ಗ್ರೆನೇಡ್! ಇವು ನಿನ್ನ ಹಿಂದೆ ಇರೋ ಆಟೋಗಳಿಗೆ: ಯಾರಾದ್ರೂ ಬೆನ್ನಟ್ಟಿದ್ರೆ {key} {press}.',
        mr: 'ग्रेनेड! हे तुझ्या मागच्या रिक्षांसाठी: कोणी मागे लागलं की {key} {press}.',
        id: 'Granat! Ini untuk bajaj di BELAKANGMU: {press} {key} kalau ada yang menempel.',
      },
    },
    {
      who: 'ustaad',
      need: 'prey',
      say: {
        en: "One's right on your tail now! Hit it again and again and it's wrecked.",
        hi: 'Ek auto theek tumhare peeche hai! Baar baar maaro, wreck ho jayega.',
        ta: 'ஒரு ஆட்டோ உன் பின்னாடியே வருது! திரும்பத் திரும்ப அடி, நொறுங்கிடும்.',
        te: 'ఒక ఆటో సరిగ్గా నీ వెనకే ఉంది! మళ్ళీ మళ్ళీ కొట్టు, తుక్కుతుక్కవుతుంది.',
        kn: 'ಒಂದು ಆಟೋ ನಿನ್ನ ಹಿಂದೆಯೇ ಇದೆ! ಮತ್ತೆ ಮತ್ತೆ ಹೊಡಿ, ಪುಡಿಪುಡಿ ಆಗುತ್ತೆ.',
        mr: 'एक रिक्षा अगदी तुझ्या मागे आहे! पुन्हा पुन्हा मार, तिचा चुराडा होईल.',
        id: 'Ada bajaj tepat di belakangmu! Hajar terus sampai hancur.',
      },
    },
    {
      who: 'ustaad',
      need: 'alone',
      say: {
        en: 'Keep hitting the same auto and it is wrecked!',
        hi: 'Usi auto pe maarte raho, wreck ho jayega!',
        ta: 'அதே ஆட்டோவை அடிச்சுக்கிட்டே இரு, நொறுங்கிடும்!',
        te: 'అదే ఆటోని కొడుతూ ఉండు, తుక్కుతుక్కవుతుంది!',
        kn: 'ಅದೇ ಆಟೋಗೆ ಹೊಡೀತಾ ಇರು, ಪುಡಿಪುಡಿ ಆಗುತ್ತೆ!',
        mr: 'त्याच रिक्षाला मारत राहा, तिचा चुराडा होईल!',
        id: 'Terus serang bajaj yang sama, pasti hancur!',
      },
    },
  ],
  mine: [
    {
      who: 'ustaad',
      focus: 'fire',
      say: {
        en: 'Mines! Drop them for the autos BEHIND you: {press} {key} and they drive right over them.',
        hi: 'Mines! PEECHE wale autos ke liye girao: {key} {press}, woh seedha unpe chadh jayenge.',
        ta: 'கண்ணிவெடி! பின்னாடி வர்ற ஆட்டோக்களுக்கு போடு: {key} {press}, அவங்க நேரா அதுமேல ஏறுவாங்க.',
        te: 'మైన్లు! వెనక ఉన్న ఆటోల కోసం వదులు: {key} {press}, వాళ్ళు నేరుగా వాటిపైకి ఎక్కుతారు.',
        kn: 'ಮೈನ್! ಹಿಂದೆ ಇರೋ ಆಟೋಗಳಿಗೆ ಹಾಕು: {key} {press}, ಅವರು ನೇರವಾಗಿ ಅದರ ಮೇಲೆ ಹತ್ತುತ್ತಾರೆ.',
        mr: 'माइन! मागच्या रिक्षांसाठी टाक: {key} {press}, त्या थेट त्यावरून जातील.',
        id: 'Ranjau! Jatuhkan untuk bajaj di BELAKANGMU: {press} {key}, mereka langsung melindasnya.',
      },
    },
    {
      who: 'ustaad',
      need: 'prey',
      say: {
        en: "One's right on your tail now! Hit it again and again and it's wrecked.",
        hi: 'Ek auto theek tumhare peeche hai! Baar baar maaro, wreck ho jayega.',
        ta: 'ஒரு ஆட்டோ உன் பின்னாடியே வருது! திரும்பத் திரும்ப அடி, நொறுங்கிடும்.',
        te: 'ఒక ఆటో సరిగ్గా నీ వెనకే ఉంది! మళ్ళీ మళ్ళీ కొట్టు, తుక్కుతుక్కవుతుంది.',
        kn: 'ಒಂದು ಆಟೋ ನಿನ್ನ ಹಿಂದೆಯೇ ಇದೆ! ಮತ್ತೆ ಮತ್ತೆ ಹೊಡಿ, ಪುಡಿಪುಡಿ ಆಗುತ್ತೆ.',
        mr: 'एक रिक्षा अगदी तुझ्या मागे आहे! पुन्हा पुन्हा मार, तिचा चुराडा होईल.',
        id: 'Ada bajaj tepat di belakangmu! Hajar terus sampai hancur.',
      },
    },
    {
      who: 'ustaad',
      need: 'alone',
      say: {
        en: 'Keep hitting the same auto and it is wrecked!',
        hi: 'Usi auto pe maarte raho, wreck ho jayega!',
        ta: 'அதே ஆட்டோவை அடிச்சுக்கிட்டே இரு, நொறுங்கிடும்!',
        te: 'అదే ఆటోని కొడుతూ ఉండు, తుక్కుతుక్కవుతుంది!',
        kn: 'ಅದೇ ಆಟೋಗೆ ಹೊಡೀತಾ ಇರು, ಪುಡಿಪುಡಿ ಆಗುತ್ತೆ!',
        mr: 'त्याच रिक्षाला मारत राहा, तिचा चुराडा होईल!',
        id: 'Terus serang bajaj yang sama, pasti hancur!',
      },
    },
  ],
  // the home screen: an auto bought, a track bought
  unlock: [
    {
      who: 'rani',
      face: 'cheer',
      focus: 'upgrade',
      say: {
        en: 'New auto! Upgrade it in the garage and it gets even faster.',
        hi: 'Naya auto! Garage mein upgrade karo, aur tez chalega.',
        ta: 'புது ஆட்டோ! கேரேஜ்ல அப்கிரேட் பண்ணு, இன்னும் வேகமா போகும்.',
        te: 'కొత్త ఆటో! గ్యారేజ్‌లో అప్‌గ్రేడ్ చెయ్, ఇంకా వేగంగా వెళ్తుంది.',
        kn: 'ಹೊಸ ಆಟೋ! ಗ್ಯಾರೇಜ್‌ನಲ್ಲಿ ಅಪ್‌ಗ್ರೇಡ್ ಮಾಡು, ಇನ್ನೂ ವೇಗವಾಗಿ ಓಡುತ್ತೆ.',
        mr: 'नवी रिक्षा! गॅरेजमध्ये अपग्रेड कर, अजून वेगाने धावेल.',
        id: 'Bajaj baru! Upgrade di garasi biar makin kencang.',
      },
    },
  ],
  track: [
    {
      who: 'ustaad',
      say: {
        en: 'New road! Three stars to win on every difficulty: Easy, Normal and Hard.',
        hi: 'Nayi sadak! Har level pe teen star jeetne hain: Easy, Normal aur Hard.',
        ta: 'புது ரோடு! ஒவ்வொரு லெவலிலும் மூணு ஸ்டார் ஜெயிக்கலாம்: Easy, Normal, Hard.',
        te: 'కొత్త రోడ్డు! ప్రతి లెవెల్‌లో మూడు స్టార్లు గెలవొచ్చు: Easy, Normal, Hard.',
        kn: 'ಹೊಸ ರಸ್ತೆ! ಪ್ರತಿ ಲೆವೆಲ್‌ನಲ್ಲೂ ಮೂರು ಸ್ಟಾರ್ ಗೆಲ್ಲಬಹುದು: Easy, Normal, Hard.',
        mr: 'नवा रस्ता! प्रत्येक लेव्हलवर तीन स्टार जिंकायचे आहेत: Easy, Normal आणि Hard.',
        id: 'Jalan baru! Tiga bintang untuk direbut di tiap tingkat: Easy, Normal, Hard.',
      },
    },
  ],
};

/**
 * Rani's notes on the home (the user's ask, 9 Dec: on the daily gift, now and
 * then to upgrade, all the day's missions done), each with its own face.
 */
export const NOTES = {
  daily: {
    face: 'cheer',
    say: {
      en: 'Your gift is here! Come back tomorrow for a bigger one.',
      hi: 'Tumhara gift aa gaya! Kal aana, aur bada milega.',
      ta: 'உன் பரிசு வந்தாச்சு! நாளைக்கு வா, இன்னும் பெருசு கிடைக்கும்.',
      te: 'నీ గిఫ్ట్ వచ్చేసింది! రేపు రా, ఇంకా పెద్దది దొరుకుతుంది.',
      kn: 'ನಿನ್ನ ಗಿಫ್ಟ್ ಬಂತು! ನಾಳೆ ಬಾ, ಇನ್ನೂ ದೊಡ್ಡದು ಸಿಗುತ್ತೆ.',
      mr: 'तुझं गिफ्ट आलं! उद्या ये, अजून मोठं मिळेल.',
      id: 'Hadiahmu datang! Besok balik lagi, hadiahnya lebih besar.',
    },
  },
  // the last of the seven: a free auto
  dailyAuto: {
    face: 'whoa',
    say: {
      en: 'Day seven: a whole auto, free! You earned it.',
      hi: 'Saatvaan din: poora auto, free! Tumne kamaaya hai.',
      ta: 'ஏழாவது நாள்: ஒரு முழு ஆட்டோ, இலவசம்! நீ சம்பாதிச்சது.',
      te: 'ఏడో రోజు: ఒక ఆటో, ఫ్రీగా! నువ్వు సంపాదించావ్.',
      kn: 'ಏಳನೇ ದಿನ: ಒಂದು ಆಟೋ, ಫ್ರೀ! ನೀನು ಗಳಿಸಿದ್ದು.',
      mr: 'सातवा दिवस: अख्खी रिक्षा, फुकट! तू कमावलीस.',
      id: 'Hari ketujuh: satu bajaj, gratis! Kamu pantas dapat.',
    },
  },
  upgrade: {
    face: 'think',
    focus: 'upgrade',
    say: {
      en: 'You have the coins for an upgrade. Make your auto faster!',
      hi: 'Upgrade ke coins hain tumhare paas. Auto ko tez karo!',
      ta: 'அப்கிரேடுக்கு காயின்ஸ் இருக்கு. உன் ஆட்டோவை வேகமாக்கு!',
      te: 'అప్‌గ్రేడ్‌కి కాయిన్స్ ఉన్నాయి. నీ ఆటోని వేగంగా చెయ్!',
      kn: 'ಅಪ್‌ಗ್ರೇಡ್‌ಗೆ ಕಾಯಿನ್ಸ್ ಇದೆ. ನಿನ್ನ ಆಟೋನ ವೇಗ ಮಾಡು!',
      mr: 'अपग्रेडसाठी कॉइन्स आहेत. तुझी रिक्षा वेगवान कर!',
      id: 'Koinmu cukup buat upgrade. Bikin bajajmu makin kencang!',
    },
  },
  missions: {
    face: 'cheer',
    focus: 'missions',
    say: {
      en: 'All three missions done! New ones come tomorrow.',
      hi: 'Teeno missions poore! Kal naye aayenge.',
      ta: 'மூணு மிஷனும் முடிஞ்சது! நாளைக்கு புதுசு வரும்.',
      te: 'మూడు మిషన్లూ పూర్తి! రేపు కొత్తవి వస్తాయి.',
      kn: 'ಮೂರೂ ಮಿಷನ್ ಮುಗೀತು! ನಾಳೆ ಹೊಸದು ಬರುತ್ತೆ.',
      mr: 'तिन्ही मिशन पूर्ण! उद्या नवी येतील.',
      id: 'Tiga misi beres! Besok ada misi baru.',
    },
  },
};

/**
 * Rani's tour (ui/tour.js; the user's ask, 10 Dec 2026): after a new player's
 * first race she says who she is, goes through the results, then takes them
 * round the home and into each section and out again, and ends on START RACE.
 * {tap}/{Tap}: the word for clicking (a mouse) or tapping (a touch screen) a
 * button, {Tap} starting a sentence.
 */
export const TOUR = {
  hello: {
    en: "Your first race, done! I'm Rani. I'll show you round Auto Rush, step by step.",
    hi: 'Pehli race poori! Main Rani hoon. Chalo, Auto Rush step by step dikhati hoon.',
    ta: 'முதல் ரேஸ் முடிஞ்சது! நான் ராணி. Auto Rush-ஐ ஒவ்வொண்ணா காட்டுறேன்.',
    te: 'మొదటి రేస్ పూర్తి! నేను రాణి. Auto Rush ని ఒక్కొక్కటిగా చూపిస్తా.',
    kn: 'ಮೊದಲ ರೇಸ್ ಮುಗೀತು! ನಾನು ರಾಣಿ. Auto Rush ಅನ್ನು ಒಂದೊಂದಾಗಿ ತೋರಿಸ್ತೀನಿ.',
    mr: 'पहिली शर्यत पूर्ण! मी राणी. चल, Auto Rush एकेक करून दाखवते.',
    id: 'Balapan pertama selesai! Aku Rani. Ayo, kutunjukkan Auto Rush selangkah demi selangkah.',
  },
  helloWin: {
    en: "You WON your first race! I'm Rani. I'll show you round Auto Rush, step by step.",
    hi: 'Pehli race mein hi jeet! Main Rani hoon. Chalo, Auto Rush step by step dikhati hoon.',
    ta: 'முதல் ரேஸிலேயே வெற்றி! நான் ராணி. Auto Rush-ஐ ஒவ்வொண்ணா காட்டுறேன்.',
    te: 'మొదటి రేస్‌లోనే గెలుపు! నేను రాణి. Auto Rush ని ఒక్కొక్కటిగా చూపిస్తా.',
    kn: 'ಮೊದಲ ರೇಸ್‌ನಲ್ಲೇ ಗೆಲುವು! ನಾನು ರಾಣಿ. Auto Rush ಅನ್ನು ಒಂದೊಂದಾಗಿ ತೋರಿಸ್ತೀನಿ.',
    mr: 'पहिल्याच शर्यतीत विजय! मी राणी. चल, Auto Rush एकेक करून दाखवते.',
    id: 'Langsung menang di balapan pertama! Aku Rani. Ayo, kutunjukkan Auto Rush selangkah demi selangkah.',
  },
  // a player back for another visit (the user's ask, 10 Dec 2026: "make Rani show up for old
  // users too"): her hello on the home as the game loads, by their Google name when they're
  // signed in ({who}), then who she is; the tour of the new home follows
  welcome: {
    en: 'Hi {who}! Welcome back to Auto Rush!',
    hi: 'Hi {who}! Auto Rush mein phir se swagat hai!',
    ta: 'ஹாய் {who}! Auto Rush-க்கு மறுபடியும் வரவேற்கிறேன்!',
    te: 'హాయ్ {who}! Auto Rush కి మళ్ళీ స్వాగతం!',
    kn: 'ಹಾಯ್ {who}! Auto Rush ಗೆ ಮತ್ತೆ ಸ್ವಾಗತ!',
    mr: 'हाय {who}! Auto Rush मध्ये पुन्हा स्वागत!',
    id: 'Hai {who}! Selamat datang kembali di Auto Rush!',
  },
  welcomeAnon: {
    en: 'Hi! Welcome back to Auto Rush!',
    hi: 'Hi! Auto Rush mein phir se swagat hai!',
    ta: 'ஹாய்! Auto Rush-க்கு மறுபடியும் வரவேற்கிறேன்!',
    te: 'హాయ్! Auto Rush కి మళ్ళీ స్వాగతం!',
    kn: 'ಹಾಯ್! Auto Rush ಗೆ ಮತ್ತೆ ಸ್ವಾಗತ!',
    mr: 'हाय! Auto Rush मध्ये पुन्हा स्वागत!',
    id: 'Hai! Selamat datang kembali di Auto Rush!',
  },
  welcomeNew: {
    en: "I'm Rani. Auto Rush has a whole new look! Let me show you round the new home, step by step, before your next race.",
    hi: 'Main Rani hoon. Auto Rush ka naya look aa gaya hai! Agli race se pehle naya home step by step dikhati hoon.',
    ta: 'நான் ராணி. Auto Rush-க்கு புது லுக் வந்திருக்கு! அடுத்த ரேஸுக்கு முன்னாடி புது ஹோம்-ஐ ஒவ்வொண்ணா காட்டுறேன்.',
    te: 'నేను రాణి. Auto Rush కి కొత్త లుక్ వచ్చింది! తర్వాతి రేస్ ముందు కొత్త హోమ్‌ని ఒక్కొక్కటిగా చూపిస్తా.',
    kn: 'ನಾನು ರಾಣಿ. Auto Rush ಗೆ ಹೊಸ ಲುಕ್ ಬಂದಿದೆ! ಮುಂದಿನ ರೇಸ್‌ಗೆ ಮುಂಚೆ ಹೊಸ ಹೋಮ್ ಅನ್ನು ಒಂದೊಂದಾಗಿ ತೋರಿಸ್ತೀನಿ.',
    mr: 'मी राणी. Auto Rush ला नवा लूक आलाय! पुढच्या शर्यतीआधी नवं होम एकेक करून दाखवते.',
    id: 'Aku Rani. Auto Rush punya tampilan baru! Sebelum balapan berikutnya, kutunjukkan layar utama yang baru, selangkah demi selangkah.',
  },
  // (… to a player who started with the new look: no news in it for them)
  welcomeTour: {
    en: "I'm Rani. Let me show you round Auto Rush, step by step, before your next race.",
    hi: 'Main Rani hoon. Agli race se pehle Auto Rush step by step dikhati hoon.',
    ta: 'நான் ராணி. அடுத்த ரேஸுக்கு முன்னாடி Auto Rush-ஐ ஒவ்வொண்ணா காட்டுறேன்.',
    te: 'నేను రాణి. తర్వాతి రేస్ ముందు Auto Rush ని ఒక్కొక్కటిగా చూపిస్తా.',
    kn: 'ನಾನು ರಾಣಿ. ಮುಂದಿನ ರೇಸ್‌ಗೆ ಮುಂಚೆ Auto Rush ಅನ್ನು ಒಂದೊಂದಾಗಿ ತೋರಿಸ್ತೀನಿ.',
    mr: 'मी राणी. पुढच्या शर्यतीआधी Auto Rush एकेक करून दाखवते.',
    id: 'Aku Rani. Sebelum balapan berikutnya, kutunjukkan Auto Rush selangkah demi selangkah.',
  },
  table: {
    en: "Here's where everyone finished. A city's races make a Cup, and the CUP points add up.",
    hi: 'Yahan sabki position hai. Sheher ki races ek Cup hain, CUP points judte jaate hain.',
    ta: 'எல்லாரும் எந்த இடத்துல முடிச்சாங்கன்னு இங்கே. ஒரு நகரத்து ரேஸ்கள் ஒரு கப், CUP புள்ளிகள் கூடிக்கிட்டே போகும்.',
    te: 'అందరూ ఎక్కడ ముగించారో ఇక్కడ. ఒక సిటీ రేసులు ఒక కప్, CUP పాయింట్లు కలుస్తూ ఉంటాయి.',
    kn: 'ಎಲ್ಲರೂ ಎಲ್ಲಿ ಮುಗಿಸಿದ್ರು ಅಂತ ಇಲ್ಲಿ. ಒಂದು ನಗರದ ರೇಸ್‌ಗಳು ಒಂದು ಕಪ್, CUP ಪಾಯಿಂಟ್ ಕೂಡ್ತಾ ಹೋಗುತ್ತೆ.',
    mr: 'इथे सगळ्यांचा क्रमांक आहे. एका शहराच्या शर्यती म्हणजे एक कप, CUP गुण जमा होत जातात.',
    id: 'Ini urutan finis semua pembalap. Balapan satu kota jadi satu Piala, poin CUP terus bertambah.',
  },
  coins: {
    en: 'Your coins from this race: your place, stars, takedowns, clean driving…',
    hi: 'Is race ke coins: position, stars, takedowns, saaf driving…',
    ta: 'இந்த ரேஸ்ல கிடைச்ச காயின்ஸ்: இடம், ஸ்டார்ஸ், டேக்டவுன், சுத்தமான டிரைவிங்…',
    te: 'ఈ రేస్‌లో వచ్చిన కాయిన్స్: ప్లేస్, స్టార్లు, టేక్‌డౌన్లు, క్లీన్ డ్రైవింగ్…',
    kn: 'ಈ ರೇಸ್‌ನ ಕಾಯಿನ್ಸ್: ಸ್ಥಾನ, ಸ್ಟಾರ್, ಟೇಕ್‌ಡೌನ್, ಕ್ಲೀನ್ ಡ್ರೈವಿಂಗ್…',
    mr: 'या शर्यतीचे कॉइन्स: क्रमांक, स्टार, टेकडाउन, स्वच्छ ड्रायव्हिंग…',
    id: 'Koin dari balapan ini: posisi, bintang, takedown, menyetir rapi…',
  },
  stars: {
    en: 'Three star goals on each difficulty, harder from Easy to Hard. Each star pays coins, once.',
    hi: 'Har level ke teen star goals, Easy se Hard tak mushkil. Har star ek baar coins deta hai.',
    ta: 'ஒவ்வொரு லெவலுக்கும் மூணு ஸ்டார் இலக்கு, Easy-ல இருந்து Hard வரை கஷ்டம். ஒவ்வொரு ஸ்டாரும் ஒருமுறை காயின்ஸ் தரும்.',
    te: 'ప్రతి లెవెల్‌కి మూడు స్టార్ గోల్స్, Easy నుంచి Hard వరకు కష్టం పెరుగుతుంది. ప్రతి స్టార్ ఒకసారి కాయిన్స్ ఇస్తుంది.',
    kn: 'ಪ್ರತಿ ಲೆವೆಲ್‌ಗೆ ಮೂರು ಸ್ಟಾರ್ ಗುರಿ, Easy ಇಂದ Hard ವರೆಗೆ ಕಷ್ಟ. ಪ್ರತಿ ಸ್ಟಾರ್ ಒಮ್ಮೆ ಕಾಯಿನ್ಸ್ ಕೊಡುತ್ತೆ.',
    mr: 'प्रत्येक लेव्हलची तीन स्टार ध्येयं, Easy पासून Hard पर्यंत अवघड. प्रत्येक स्टार एकदा कॉइन्स देतो.',
    id: 'Tiga target bintang di tiap tingkat, makin sulit dari Easy ke Hard. Tiap bintang memberi koin, sekali.',
  },
  route: {
    en: 'Your next track. Enough coins? BUY & RACE opens it and starts the race.',
    hi: 'Tumhara agla track. Coins poore? BUY & RACE se khulega aur race shuru.',
    ta: 'உன் அடுத்த டிராக். காயின்ஸ் போதுமா? BUY & RACE அதை திறந்து ரேஸை ஆரம்பிக்கும்.',
    te: 'నీ తర్వాతి ట్రాక్. కాయిన్స్ సరిపోతాయా? BUY & RACE దాన్ని తెరిచి రేస్ మొదలుపెడుతుంది.',
    kn: 'ನಿನ್ನ ಮುಂದಿನ ಟ್ರ್ಯಾಕ್. ಕಾಯಿನ್ಸ್ ಸಾಕಾ? BUY & RACE ಅದನ್ನ ತೆರೆದು ರೇಸ್ ಶುರು ಮಾಡುತ್ತೆ.',
    mr: 'तुझा पुढचा ट्रॅक. कॉइन्स पुरेसे? BUY & RACE तो उघडून शर्यत सुरू करतो.',
    id: 'Lintasan berikutnya. Koin cukup? BUY & RACE membukanya dan langsung balapan.',
  },
  again: {
    en: "NEXT RACE: straight on to the Cup's next race.",
    hi: 'NEXT RACE: seedha Cup ki agli race.',
    ta: 'NEXT RACE: நேரா கப்போட அடுத்த ரேஸ்.',
    te: 'NEXT RACE: నేరుగా కప్‌లోని తర్వాతి రేస్.',
    kn: 'NEXT RACE: ನೇರವಾಗಿ ಕಪ್‌ನ ಮುಂದಿನ ರೇಸ್.',
    mr: 'NEXT RACE: थेट कपची पुढची शर्यत.',
    id: 'NEXT RACE: langsung ke balapan Piala berikutnya.',
  },
  garage: {
    en: 'GARAGE: spend your coins on upgrades.',
    hi: 'GARAGE: coins se upgrades lo.',
    ta: 'GARAGE: காயின்ஸ் வெச்சு அப்கிரேட் வாங்கு.',
    te: 'GARAGE: కాయిన్స్‌తో అప్‌గ్రేడ్లు కొను.',
    kn: 'GARAGE: ಕಾಯಿನ್ಸ್‌ನಿಂದ ಅಪ್‌ಗ್ರೇಡ್ ಕೊಳ್ಳು.',
    mr: 'GARAGE: कॉइन्सनी अपग्रेड घे.',
    id: 'GARAGE: belanjakan koinmu untuk upgrade.',
  },
  menu: {
    en: "Now {tap} MENU and I'll show you the home screen.",
    hi: 'Ab MENU {tap}, home screen dikhati hoon.',
    ta: 'இப்போ MENU {tap}, ஹோம் ஸ்கிரீன் காட்டுறேன்.',
    te: 'ఇప్పుడు MENU {tap}, హోమ్ స్క్రీన్ చూపిస్తా.',
    kn: 'ಈಗ MENU {tap}, ಹೋಮ್ ಸ್ಕ್ರೀನ್ ತೋರಿಸ್ತೀನಿ.',
    mr: 'आता MENU {tap}, होम स्क्रीन दाखवते.',
    id: 'Sekarang {tap} MENU, kutunjukkan layar utama.',
  },
  coinsHome: {
    en: 'Your coins. Races, missions and free boxes bring more.',
    hi: 'Tumhare coins. Races, missions aur free box se aur milte hain.',
    ta: 'உன் காயின்ஸ். ரேஸ், மிஷன், இலவச பாக்ஸ் எல்லாம் இன்னும் தரும்.',
    te: 'నీ కాయిన్స్. రేసులు, మిషన్లు, ఫ్రీ బాక్సులు ఇంకా ఇస్తాయి.',
    kn: 'ನಿನ್ನ ಕಾಯಿನ್ಸ್. ರೇಸ್, ಮಿಷನ್, ಫ್ರೀ ಬಾಕ್ಸ್ ಇನ್ನೂ ಕೊಡುತ್ತೆ.',
    mr: 'तुझे कॉइन्स. शर्यती, मिशन आणि फ्री बॉक्समधून अजून मिळतात.',
    id: 'Koinmu. Balapan, misi, dan kotak gratis memberi lebih banyak.',
  },
  box: {
    en: 'A free box every 4 hours. When it says OPEN, {tap} it!',
    hi: 'Har 4 ghante ek free box. OPEN likha ho to {tap}!',
    ta: 'ஒவ்வொரு 4 மணி நேரத்துக்கும் ஒரு இலவச பாக்ஸ். OPEN-னு இருந்தா {tap}!',
    te: 'ప్రతి 4 గంటలకు ఒక ఫ్రీ బాక్స్. OPEN అని ఉంటే {tap}!',
    kn: 'ಪ್ರತಿ 4 ಗಂಟೆಗೆ ಒಂದು ಫ್ರೀ ಬಾಕ್ಸ್. OPEN ಅಂತ ಇದ್ರೆ {tap}!',
    mr: 'दर 4 तासांनी एक फ्री बॉक्स. OPEN दिसलं की {tap}!',
    id: 'Kotak gratis tiap 4 jam. Kalau tertulis OPEN, {tap}!',
  },
  day: {
    en: 'Your day streak. Come back every day: the gift grows, and day 7 is a free auto!',
    hi: 'Tumhara day streak. Roz aao: gift bada hota hai, aur 7ve din free auto!',
    ta: 'உன் தினத் தொடர். தினமும் வா: பரிசு பெருசாகும், 7வது நாள் இலவச ஆட்டோ!',
    te: 'నీ డే స్ట్రీక్. రోజూ రా: గిఫ్ట్ పెరుగుతుంది, 7వ రోజు ఫ్రీ ఆటో!',
    kn: 'ನಿನ್ನ ಡೇ ಸ್ಟ್ರೀಕ್. ದಿನಾ ಬಾ: ಗಿಫ್ಟ್ ದೊಡ್ಡದಾಗುತ್ತೆ, 7ನೇ ದಿನ ಫ್ರೀ ಆಟೋ!',
    mr: 'तुझी डे स्ट्रीक. रोज ये: गिफ्ट मोठं होतं, आणि 7व्या दिवशी फुकट रिक्षा!',
    id: 'Hari beruntunmu. Datang tiap hari: hadiahnya membesar, hari ke-7 bajaj gratis!',
  },
  signin: {
    en: 'SIGN IN with Google to keep your coins and autos on any phone or laptop.',
    hi: 'Google se SIGN IN karo, coins aur autos har phone-laptop pe saath rahenge.',
    ta: 'Google மூலம் SIGN IN பண்ணு, காயின்ஸும் ஆட்டோக்களும் எந்த போன்லயும் லேப்டாப்லயும் இருக்கும்.',
    te: 'Google తో SIGN IN చెయ్, కాయిన్స్, ఆటోలు ఏ ఫోన్‌లోనైనా ల్యాప్‌టాప్‌లోనైనా ఉంటాయి.',
    kn: 'Google ಮೂಲಕ SIGN IN ಮಾಡು, ಕಾಯಿನ್ಸ್, ಆಟೋಗಳು ಯಾವ ಫೋನ್, ಲ್ಯಾಪ್‌ಟಾಪ್‌ನಲ್ಲೂ ಇರುತ್ತೆ.',
    mr: 'Google ने SIGN IN कर, कॉइन्स आणि रिक्षा कुठल्याही फोन-लॅपटॉपवर राहतील.',
    id: 'SIGN IN dengan Google, koin dan bajajmu ikut ke HP atau laptop mana pun.',
  },
  // (the sign-in step for a player who's signed in already: the button is their picture)
  signedIn: {
    en: "You're signed in with Google: your coins and autos are saved, on any phone or laptop.",
    hi: 'Tum Google se signed in ho: coins aur autos save hain, har phone-laptop pe.',
    ta: 'நீ Google-ல சைன் இன் பண்ணியிருக்க: உன் காயின்ஸும் ஆட்டோக்களும் சேவ் ஆகியிருக்கு, எந்த போன்லயும் லேப்டாப்லயும்.',
    te: 'నువ్వు Google తో సైన్ ఇన్ అయ్యావు: నీ కాయిన్స్, ఆటోలు సేవ్ అయ్యాయి, ఏ ఫోన్‌లోనైనా ల్యాప్‌టాప్‌లోనైనా.',
    kn: 'ನೀನು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಆಗಿದ್ದೀಯ: ನಿನ್ನ ಕಾಯಿನ್ಸ್, ಆಟೋಗಳು ಸೇವ್ ಆಗಿವೆ, ಯಾವ ಫೋನ್, ಲ್ಯಾಪ್‌ಟಾಪ್‌ನಲ್ಲೂ.',
    mr: 'तू Google ने साइन इन केलं आहेस: तुझे कॉइन्स आणि रिक्षा सेव्ह आहेत, कुठल्याही फोन-लॅपटॉपवर.',
    id: 'Kamu sudah masuk dengan Google: koin dan bajajmu tersimpan, di HP atau laptop mana pun.',
  },
  // (the country step with Indonesia in the game, for a player whose home is India's)
  countryId: {
    en: 'Countries! Indonesia is here: Bandung is free to race. More are coming!',
    hi: 'Countries! Indonesia aa gaya: Bandung mein free race karo. Aur aa rahe hain!',
    ta: 'நாடுகள்! இந்தோனேசியா வந்தாச்சு: பாண்டுங்கில் இலவசமா ரேஸ் பண்ணு. இன்னும் வருது!',
    te: 'దేశాలు! ఇండోనేషియా వచ్చేసింది: బాండుంగ్‌లో ఫ్రీగా రేస్ చెయ్. ఇంకా వస్తున్నాయి!',
    kn: 'ದೇಶಗಳು! ಇಂಡೋನೇಷ್ಯಾ ಬಂದಿದೆ: ಬಾಂಡುಂಗ್‌ನಲ್ಲಿ ಫ್ರೀಯಾಗಿ ರೇಸ್ ಮಾಡು. ಇನ್ನೂ ಬರ್ತಿವೆ!',
    mr: 'देश! इंडोनेशिया आलाय: बांडुंगमध्ये फुकट शर्यत कर. अजून येत आहेत!',
    id: 'Negara! Indonesia sudah hadir: balapan di Bandung gratis. Masih ada yang segera hadir!',
  },
  // (… and with Thailand in it, the newest)
  countryTh: {
    en: "Countries! Thailand is here: race Bangkok's Chinatown for free. More are coming!",
    hi: 'Countries! Thailand aa gaya: Bangkok ke Chinatown mein free race karo. Aur aa rahe hain!',
    ta: 'நாடுகள்! தாய்லாந்து வந்தாச்சு: பாங்காக் சைனாடவுனில் இலவசமா ரேஸ் பண்ணு. இன்னும் வருது!',
    te: 'దేశాలు! థాయ్‌లాండ్ వచ్చేసింది: బ్యాంకాక్ చైనాటౌన్‌లో ఫ్రీగా రేస్ చెయ్. ఇంకా వస్తున్నాయి!',
    kn: 'ದೇಶಗಳು! ಥೈಲ್ಯಾಂಡ್ ಬಂದಿದೆ: ಬ್ಯಾಂಕಾಕ್ ಚೈನಾಟೌನ್‌ನಲ್ಲಿ ಫ್ರೀಯಾಗಿ ರೇಸ್ ಮಾಡು. ಇನ್ನೂ ಬರ್ತಿವೆ!',
    mr: 'देश! थायलंड आलाय: बँकॉकच्या चायनाटाउनमध्ये फुकट शर्यत कर. अजून येत आहेत!',
    id: 'Negara! Thailand sudah hadir: balapan di Pecinan Bangkok gratis. Masih ada yang segera hadir!',
  },
  country: {
    en: "Countries: race other countries' streets too. More are coming!",
    hi: 'Countries: doosre deshon ki sadkon pe bhi race karo. Aur aa rahe hain!',
    ta: 'நாடுகள்: மற்ற நாடுகளின் தெருக்களிலும் ரேஸ் பண்ணு. இன்னும் வருது!',
    te: 'దేశాలు: ఇతర దేశాల వీధుల్లోనూ రేస్ చెయ్. ఇంకా వస్తున్నాయి!',
    kn: 'ದೇಶಗಳು: ಬೇರೆ ದೇಶಗಳ ಬೀದಿಗಳಲ್ಲೂ ರೇಸ್ ಮಾಡು. ಇನ್ನೂ ಬರ್ತಿವೆ!',
    mr: 'देश: दुसऱ्या देशांच्या रस्त्यांवरही शर्यत कर. अजून येत आहेत!',
    id: 'Negara: balapan di jalanan negara lain juga. Masih ada yang segera hadir!',
  },
  city: {
    en: 'Cities: the first in each country is free; the rest open with coins.',
    hi: 'Cities: har desh ki pehli city free, baaki coins se khulti hain.',
    ta: 'நகரங்கள்: ஒவ்வொரு நாட்டிலும் முதல் நகரம் இலவசம், மற்றவை காயின்ஸால் திறக்கும்.',
    te: 'సిటీలు: ప్రతి దేశంలో మొదటిది ఫ్రీ, మిగతావి కాయిన్స్‌తో తెరుచుకుంటాయి.',
    kn: 'ನಗರಗಳು: ಪ್ರತಿ ದೇಶದ ಮೊದಲ ನಗರ ಫ್ರೀ, ಉಳಿದವು ಕಾಯಿನ್ಸ್‌ನಿಂದ ತೆರೆಯುತ್ತೆ.',
    mr: 'शहरं: प्रत्येक देशातलं पहिलं फुकट, बाकी कॉइन्सनी उघडतात.',
    id: 'Kota: yang pertama di tiap negara gratis, sisanya dibuka dengan koin.',
  },
  tracks: {
    en: "This city's tracks. {Tap} one to race it; locked ones open with coins. Scroll for more!",
    hi: 'Is city ke tracks. Race ke liye ek {tap}; locked wale coins se khulte hain. Scroll karo, aur hain!',
    ta: 'இந்த நகரத்து டிராக்குகள். ரேஸ் பண்ண ஒண்ணை {tap}; பூட்டியவை காயின்ஸால் திறக்கும். ஸ்க்ரோல் பண்ணு, இன்னும் இருக்கு!',
    te: 'ఈ సిటీ ట్రాక్‌లు. రేస్ చేయడానికి ఒకటి {tap}; లాక్ అయినవి కాయిన్స్‌తో తెరుచుకుంటాయి. స్క్రోల్ చెయ్, ఇంకా ఉన్నాయి!',
    kn: 'ಈ ನಗರದ ಟ್ರ್ಯಾಕ್‌ಗಳು. ರೇಸ್ ಮಾಡೋಕೆ ಒಂದನ್ನ {tap}; ಲಾಕ್ ಆದವು ಕಾಯಿನ್ಸ್‌ನಿಂದ ತೆರೆಯುತ್ತೆ. ಸ್ಕ್ರೋಲ್ ಮಾಡು, ಇನ್ನೂ ಇವೆ!',
    mr: 'या शहराचे ट्रॅक. शर्यतीसाठी एक {tap}; लॉक असलेले कॉइन्सनी उघडतात. स्क्रोल कर, अजून आहेत!',
    id: 'Lintasan kota ini. {Tap} salah satu untuk balapan; yang terkunci dibuka dengan koin. Geser, masih ada!',
  },
  auto: {
    en: 'Your auto. ‹ › shows the others; UPGRADE makes it faster.',
    hi: 'Tumhara auto. ‹ › se baaki dekho; UPGRADE se tez banao.',
    ta: 'உன் ஆட்டோ. ‹ › மற்றதை காட்டும்; UPGRADE வேகமாக்கும்.',
    te: 'నీ ఆటో. ‹ › మిగతావి చూపిస్తుంది; UPGRADE వేగం పెంచుతుంది.',
    kn: 'ನಿನ್ನ ಆಟೋ. ‹ › ಉಳಿದವನ್ನ ತೋರಿಸುತ್ತೆ; UPGRADE ವೇಗ ಹೆಚ್ಚಿಸುತ್ತೆ.',
    mr: 'तुझी रिक्षा. ‹ › ने बाकीच्या बघ; UPGRADE ने वेगवान कर.',
    id: 'Bajajmu. ‹ › menampilkan yang lain; UPGRADE membuatnya lebih kencang.',
  },
  online: {
    en: 'ONLINE: race real players, or your friends. {Tap} it!',
    hi: 'ONLINE: asli players ya doston ke saath race. {Tap}!',
    ta: 'ONLINE: உண்மையான பிளேயர்களோட, இல்ல நண்பர்களோட ரேஸ். {Tap}!',
    te: 'ONLINE: నిజమైన ప్లేయర్లతో, లేదా ఫ్రెండ్స్‌తో రేస్. {Tap}!',
    kn: 'ONLINE: ನಿಜವಾದ ಪ್ಲೇಯರ್ಸ್ ಅಥವಾ ಫ್ರೆಂಡ್ಸ್ ಜೊತೆ ರೇಸ್. {Tap}!',
    mr: 'ONLINE: खऱ्या खेळाडूंसोबत किंवा मित्रांसोबत शर्यत. {Tap}!',
    id: 'ONLINE: balapan dengan pemain sungguhan, atau temanmu. {Tap}!',
  },
  lobbyFind: {
    en: 'PLAY ONLINE finds you a race with players anywhere, in seconds. No sign-up.',
    hi: 'PLAY ONLINE kuch hi second mein kahin ke bhi players ke saath race dhoondhta hai. Sign-up nahi chahiye.',
    ta: 'PLAY ONLINE சில நொடிகளில் எங்கிருந்தாவது பிளேயர்களோட ரேஸ் தேடித் தரும். சைன்-அப் வேண்டாம்.',
    te: 'PLAY ONLINE కొన్ని సెకన్లలో ఎక్కడి ప్లేయర్లతోనైనా రేస్ వెతుకుతుంది. సైన్-అప్ అవసరం లేదు.',
    kn: 'PLAY ONLINE ಕೆಲವೇ ಸೆಕೆಂಡಿನಲ್ಲಿ ಎಲ್ಲಿಯದೇ ಪ್ಲೇಯರ್ಸ್ ಜೊತೆ ರೇಸ್ ಹುಡುಕುತ್ತೆ. ಸೈನ್-ಅಪ್ ಬೇಕಿಲ್ಲ.',
    mr: 'PLAY ONLINE काही सेकंदांत कुठल्याही खेळाडूंसोबत शर्यत शोधतो. साइन-अप नको.',
    id: 'PLAY ONLINE mencarikan balapan dengan pemain dari mana saja, dalam hitungan detik. Tanpa daftar.',
  },
  lobbyFriends: {
    en: "PLAY WITH FRIENDS: make a room and share its PIN, or type a friend's PIN to join.",
    hi: 'PLAY WITH FRIENDS: room banao aur PIN share karo, ya dost ka PIN daal ke join karo.',
    ta: 'PLAY WITH FRIENDS: ஒரு ரூம் உருவாக்கி PIN-ஐ பகிரு, இல்ல நண்பரோட PIN போட்டு சேரு.',
    te: 'PLAY WITH FRIENDS: రూమ్ చేసి PIN షేర్ చెయ్, లేదా ఫ్రెండ్ PIN టైప్ చేసి జాయిన్ అవ్వు.',
    kn: 'PLAY WITH FRIENDS: ರೂಮ್ ಮಾಡಿ PIN ಶೇರ್ ಮಾಡು, ಅಥವಾ ಫ್ರೆಂಡ್ PIN ಹಾಕಿ ಜಾಯಿನ್ ಆಗು.',
    mr: 'PLAY WITH FRIENDS: रूम बनव आणि PIN शेअर कर, किंवा मित्राचा PIN टाकून जॉइन हो.',
    id: 'PLAY WITH FRIENDS: buat room dan bagikan PIN-nya, atau ketik PIN temanmu untuk gabung.',
  },
  // {name}: the button that goes back (BACK, CLOSE, DONE)
  back: {
    en: '{Tap} {name} to go on.',
    hi: 'Aage ke liye {name} {tap}.',
    ta: 'தொடர {name} {tap}.',
    te: 'కొనసాగడానికి {name} {tap}.',
    kn: 'ಮುಂದುವರಿಯಲು {name} {tap}.',
    mr: 'पुढे जाण्यासाठी {name} {tap}.',
    id: '{Tap} {name} untuk lanjut.',
  },
  garageTap: {
    en: 'GARAGE: upgrades for your auto. {Tap} it!',
    hi: 'GARAGE: tumhare auto ke upgrades. {Tap}!',
    ta: 'GARAGE: உன் ஆட்டோவுக்கு அப்கிரேடுகள். {Tap}!',
    te: 'GARAGE: నీ ఆటోకి అప్‌గ్రేడ్లు. {Tap}!',
    kn: 'GARAGE: ನಿನ್ನ ಆಟೋಗೆ ಅಪ್‌ಗ್ರೇಡ್‌ಗಳು. {Tap}!',
    mr: 'GARAGE: तुझ्या रिक्षाचे अपग्रेड. {Tap}!',
    id: 'GARAGE: upgrade untuk bajajmu. {Tap}!',
  },
  garUps: {
    en: 'SPEED, ACCEL, GRIP: each level makes your auto quicker. Buy them with coins.',
    hi: 'SPEED, ACCEL, GRIP: har level se auto aur tez. Coins se khareedo.',
    ta: 'SPEED, ACCEL, GRIP: ஒவ்வொரு லெவலும் ஆட்டோவை வேகமாக்கும். காயின்ஸால் வாங்கு.',
    te: 'SPEED, ACCEL, GRIP: ప్రతి లెవల్ ఆటోని వేగంగా చేస్తుంది. కాయిన్స్‌తో కొను.',
    kn: 'SPEED, ACCEL, GRIP: ಪ್ರತಿ ಲೆವೆಲ್ ಆಟೋನ ವೇಗ ಮಾಡುತ್ತೆ. ಕಾಯಿನ್ಸ್‌ನಿಂದ ಕೊಳ್ಳು.',
    mr: 'SPEED, ACCEL, GRIP: प्रत्येक लेव्हलने रिक्षा वेगवान. कॉइन्सनी घे.',
    id: 'SPEED, ACCEL, GRIP: tiap level bikin bajajmu makin cepat. Beli pakai koin.',
  },
  garTabs: {
    en: 'WEAPONS: stronger guns and more armour for the fights.',
    hi: 'WEAPONS: ladai ke liye tagdi guns aur zyada armour.',
    ta: 'WEAPONS: சண்டைக்கு வலுவான துப்பாக்கிகள், அதிக கவசம்.',
    te: 'WEAPONS: ఫైట్లకి బలమైన గన్లు, ఎక్కువ ఆర్మర్.',
    kn: 'WEAPONS: ಫೈಟ್‌ಗೆ ಬಲವಾದ ಗನ್, ಹೆಚ್ಚು ಆರ್ಮರ್.',
    mr: 'WEAPONS: लढाईसाठी दमदार गन आणि जास्त आर्मर.',
    id: 'WEAPONS: senjata lebih kuat dan armor lebih tebal untuk bertarung.',
  },
  missionsTap: {
    en: 'MISSIONS: new ones every day. {Tap} it!',
    hi: 'MISSIONS: roz naye. {Tap}!',
    ta: 'MISSIONS: தினமும் புதுசு. {Tap}!',
    te: 'MISSIONS: రోజూ కొత్తవి. {Tap}!',
    kn: 'MISSIONS: ದಿನಾ ಹೊಸದು. {Tap}!',
    mr: 'MISSIONS: रोज नवी. {Tap}!',
    id: 'MISSIONS: tiap hari ada yang baru. {Tap}!',
  },
  missionsList: {
    en: 'Three missions a day. Each one pays coins, and all three a bonus.',
    hi: 'Roz teen missions. Har ek ke coins, teeno pe bonus.',
    ta: 'தினமும் மூணு மிஷன். ஒவ்வொண்ணுக்கும் காயின்ஸ், மூணுக்கும் போனஸ்.',
    te: 'రోజుకి మూడు మిషన్లు. ఒక్కోదానికి కాయిన్స్, మూడింటికీ బోనస్.',
    kn: 'ದಿನಕ್ಕೆ ಮೂರು ಮಿಷನ್. ಪ್ರತಿಯೊಂದಕ್ಕೂ ಕಾಯಿನ್ಸ್, ಮೂರಕ್ಕೂ ಬೋನಸ್.',
    mr: 'रोज तीन मिशन. प्रत्येकाचे कॉइन्स, तिन्हींवर बोनस.',
    id: 'Tiga misi sehari. Tiap misi memberi koin, ketiganya bonus.',
  },
  ranksTap: {
    en: "RANKS: the week's fastest laps. {Tap} it!",
    hi: 'RANKS: hafte ke sabse tez laps. {Tap}!',
    ta: 'RANKS: வாரத்தின் வேகமான லேப்ஸ். {Tap}!',
    te: 'RANKS: వారంలో వేగమైన ల్యాప్‌లు. {Tap}!',
    kn: 'RANKS: ವಾರದ ವೇಗದ ಲ್ಯಾಪ್‌ಗಳು. {Tap}!',
    mr: 'RANKS: आठवड्यातले सर्वात वेगवान लॅप. {Tap}!',
    id: 'RANKS: putaran tercepat minggu ini. {Tap}!',
  },
  ranksList: {
    en: 'Every track has its own board. Race it, and your best lap goes on it!',
    hi: 'Har track ka apna board. Race karo, tumhara best lap us pe aayega!',
    ta: 'ஒவ்வொரு டிராக்குக்கும் தனி போர்டு. ரேஸ் பண்ணு, உன் பெஸ்ட் லேப் அதுல வரும்!',
    te: 'ప్రతి ట్రాక్‌కి సొంత బోర్డు. రేస్ చెయ్, నీ బెస్ట్ ల్యాప్ అందులో వస్తుంది!',
    kn: 'ಪ್ರತಿ ಟ್ರ್ಯಾಕ್‌ಗೆ ತನ್ನದೇ ಬೋರ್ಡ್. ರೇಸ್ ಮಾಡು, ನಿನ್ನ ಬೆಸ್ಟ್ ಲ್ಯಾಪ್ ಅಲ್ಲಿ ಬರುತ್ತೆ!',
    mr: 'प्रत्येक ट्रॅकचा स्वतःचा बोर्ड. शर्यत कर, तुझा बेस्ट लॅप त्यावर येईल!',
    id: 'Tiap lintasan punya papan sendiri. Balapan di sana, putaran terbaikmu masuk papan!',
  },
  crewTap: {
    en: 'CREW: race for your office, your college or your friends. {Tap} it!',
    hi: 'CREW: apne office, college ya doston ke liye race karo. {Tap}!',
    ta: 'CREW: உன் ஆபீஸ், காலேஜ், நண்பர்களுக்காக ரேஸ் பண்ணு. {Tap}!',
    te: 'CREW: నీ ఆఫీస్, కాలేజ్, ఫ్రెండ్స్ కోసం రేస్ చెయ్. {Tap}!',
    kn: 'CREW: ನಿನ್ನ ಆಫೀಸ್, ಕಾಲೇಜ್, ಫ್ರೆಂಡ್ಸ್‌ಗಾಗಿ ರೇಸ್ ಮಾಡು. {Tap}!',
    mr: 'CREW: तुझ्या ऑफिस, कॉलेज किंवा मित्रांसाठी शर्यत कर. {Tap}!',
    id: 'CREW: balapan untuk kantor, kampus, atau teman-temanmu. {Tap}!',
  },
  crewLook: {
    en: 'Find your crew or make one, and invite your people. Make the weekly goal together and everyone who helped gets coins!',
    hi: 'Apna crew dhoondo ya naya banao, aur apne logon ko bulao. Hafte ka goal saath mein poora karo, sabko coins!',
    ta: 'உன் crew-ஐத் தேடு, இல்லனா புதுசா ஆரம்பி, உன் ஆட்களைக் கூப்பிடு. வார இலக்கைச் சேர்ந்து முடிச்சா காயின்ஸ்!',
    te: 'నీ crew ని వెతుకు, లేదా కొత్తది మొదలుపెట్టు, నీ వాళ్లని పిలువు. వారం గోల్ కలిసి పూర్తి చేస్తే కాయిన్స్!',
    kn: 'ನಿನ್ನ crew ಹುಡುಕು, ಇಲ್ಲಾ ಹೊಸದು ಶುರು ಮಾಡು, ನಿನ್ನವರನ್ನ ಕರಿ. ವಾರದ ಗುರಿ ಒಟ್ಟಿಗೆ ಮುಗಿಸಿದ್ರೆ ಕಾಯಿನ್ಸ್!',
    mr: 'तुझा crew शोध किंवा नवीन सुरू कर, आणि तुझ्या लोकांना बोलव. आठवड्याचं ध्येय एकत्र पूर्ण करा आणि कॉइन्स मिळवा!',
    id: 'Cari crew-mu atau buat yang baru, lalu ajak teman-temanmu. Capai target mingguan bersama, dan dapatkan koin!',
  },
  settingsTap: {
    en: 'SETTINGS: sound, controls, camera, graphics. {Tap} it!',
    hi: 'SETTINGS: sound, controls, camera, graphics. {Tap}!',
    ta: 'SETTINGS: சவுண்ட், கண்ட்ரோல், கேமரா, கிராபிக்ஸ். {Tap}!',
    te: 'SETTINGS: సౌండ్, కంట్రోల్స్, కెమెరా, గ్రాఫిక్స్. {Tap}!',
    kn: 'SETTINGS: ಸೌಂಡ್, ಕಂಟ್ರೋಲ್, ಕ್ಯಾಮೆರಾ, ಗ್ರಾಫಿಕ್ಸ್. {Tap}!',
    mr: 'SETTINGS: साउंड, कंट्रोल, कॅमेरा, ग्राफिक्स. {Tap}!',
    id: 'SETTINGS: suara, kontrol, kamera, grafis. {Tap}!',
  },
  settingsTalk: {
    en: 'And here: the language Ustaad and I talk to you in.',
    hi: 'Aur yahan: main aur Ustaad tumse kis bhasha mein baat karein.',
    ta: 'இங்கே: நானும் உஸ்தாதும் உன்கிட்ட பேசுற மொழி.',
    te: 'ఇక్కడ: నేనూ ఉస్తాద్ నీతో మాట్లాడే భాష.',
    kn: 'ಇಲ್ಲಿ: ನಾನು ಮತ್ತು ಉಸ್ತಾದ್ ನಿನ್ನ ಜೊತೆ ಮಾತಾಡೋ ಭಾಷೆ.',
    mr: 'आणि इथे: मी आणि उस्ताद तुझ्याशी कोणत्या भाषेत बोलायचं ते.',
    id: 'Dan di sini: bahasa yang aku dan Raka pakai untuk bicara denganmu.',
  },
  setupTap: {
    en: 'RACE SETUP: laps, rivals, time and weather. {Tap} it!',
    hi: 'RACE SETUP: laps, rivals, time aur mausam. {Tap}!',
    ta: 'RACE SETUP: லேப்ஸ், போட்டியாளர், நேரம், வானிலை. {Tap}!',
    te: 'RACE SETUP: ల్యాప్‌లు, ప్రత్యర్థులు, సమయం, వాతావరణం. {Tap}!',
    kn: 'RACE SETUP: ಲ್ಯಾಪ್, ಎದುರಾಳಿ, ಸಮಯ, ಹವಾಮಾನ. {Tap}!',
    mr: 'RACE SETUP: लॅप, प्रतिस्पर्धी, वेळ आणि हवामान. {Tap}!',
    id: 'RACE SETUP: putaran, lawan, waktu, cuaca. {Tap}!',
  },
  setupAll: {
    en: 'Tougher rivals pay more coins. And night and rain look amazing!',
    hi: 'Tagde rivals, zyada coins. Aur raat aur baarish mast lagti hai!',
    ta: 'கடினமான போட்டியாளர், அதிக காயின்ஸ். இரவும் மழையும் சூப்பரா இருக்கும்!',
    te: 'కఠినమైన ప్రత్యర్థులు, ఎక్కువ కాయిన్స్. రాత్రి, వర్షం అదిరిపోతాయి!',
    kn: 'ಕಠಿಣ ಎದುರಾಳಿ, ಹೆಚ್ಚು ಕಾಯಿನ್ಸ್. ರಾತ್ರಿ, ಮಳೆ ಸೂಪರ್ ಆಗಿರುತ್ತೆ!',
    mr: 'कठीण प्रतिस्पर्धी, जास्त कॉइन्स. आणि रात्र आणि पाऊस भारी दिसतात!',
    id: 'Lawan lebih sulit, koin lebih banyak. Malam dan hujan juga keren banget!',
  },
  // {name}: what the home's big button says (START RACE, or BUY & RACE: the next track on the route)
  start: {
    en: "That's the tour! {Tap} {name} for your next race. Ustaad and I will be around.",
    hi: 'Tour khatam! Agli race ke liye {name} {tap}. Main aur Ustaad saath hain.',
    ta: 'டூர் முடிஞ்சது! அடுத்த ரேஸுக்கு {name} {tap}. நானும் உஸ்தாதும் கூடவே இருப்போம்.',
    te: 'టూర్ అయిపోయింది! తర్వాతి రేస్‌కి {name} {tap}. నేనూ ఉస్తాద్ తోడుంటాం.',
    kn: 'ಟೂರ್ ಮುಗೀತು! ಮುಂದಿನ ರೇಸ್‌ಗೆ {name} {tap}. ನಾನು, ಉಸ್ತಾದ್ ಜೊತೆಗಿರ್ತೀವಿ.',
    mr: 'टूर संपली! पुढच्या शर्यतीसाठी {name} {tap}. मी आणि उस्ताद सोबत आहोत.',
    id: 'Tur selesai! {Tap} {name} untuk balapan berikutnya. Aku dan Raka selalu ada.',
  },
  // (Settings → Guide: Ustaad, so Rani never shows: he talks of himself alone)
  settingsTalkSolo: {
    en: 'And here: the language I talk to you in, and who guides you.',
    hi: 'Aur yahan: main tumse kis bhasha mein baat karoon, aur kaun guide kare.',
    ta: 'இங்கே: நான் உன்கிட்ட பேசுற மொழி, யார் உனக்கு வழிகாட்டணும்னு.',
    te: 'ఇక్కడ: నేను నీతో మాట్లాడే భాష, నీకు ఎవరు గైడ్ చేయాలో.',
    kn: 'ಇಲ್ಲಿ: ನಾನು ನಿನ್ನ ಜೊತೆ ಮಾತಾಡೋ ಭಾಷೆ, ಯಾರು ಗೈಡ್ ಮಾಡಬೇಕು ಅಂತ.',
    mr: 'आणि इथे: मी तुझ्याशी कोणत्या भाषेत बोलायचं, आणि कोण गाइड करणार ते.',
    id: 'Dan di sini: bahasa yang aku pakai untuk bicara denganmu, dan siapa pemandumu.',
  },
  startSolo: {
    en: "That's the tour! {Tap} {name} for your next race. I'll be around.",
    hi: 'Tour khatam! Agli race ke liye {name} {tap}. Main saath hoon.',
    ta: 'டூர் முடிஞ்சது! அடுத்த ரேஸுக்கு {name} {tap}. நான் கூடவே இருப்பேன்.',
    te: 'టూర్ అయిపోయింది! తర్వాతి రేస్‌కి {name} {tap}. నేను తోడుంటా.',
    kn: 'ಟೂರ್ ಮುಗೀತು! ಮುಂದಿನ ರೇಸ್‌ಗೆ {name} {tap}. ನಾನು ಜೊತೆಗಿರ್ತೀನಿ.',
    mr: 'टूर संपली! पुढच्या शर्यतीसाठी {name} {tap}. मी सोबत आहे.',
    id: 'Tur selesai! {Tap} {name} untuk balapan berikutnya. Aku selalu ada.',
  },
  startUnlock: {
    en: "That's the tour! This track is locked: {tap} UNLOCK, then race it.",
    hi: 'Tour khatam! Yeh track locked hai: UNLOCK {tap}, phir race karo.',
    ta: 'டூர் முடிஞ்சது! இந்த டிராக் பூட்டியிருக்கு: UNLOCK {tap}, அப்புறம் ரேஸ் பண்ணு.',
    te: 'టూర్ అయిపోయింది! ఈ ట్రాక్ లాక్ అయింది: UNLOCK {tap}, తర్వాత రేస్ చెయ్.',
    kn: 'ಟೂರ್ ಮುಗೀತು! ಈ ಟ್ರ್ಯಾಕ್ ಲಾಕ್ ಆಗಿದೆ: UNLOCK {tap}, ಆಮೇಲೆ ರೇಸ್ ಮಾಡು.',
    mr: 'टूर संपली! हा ट्रॅक लॉक आहे: UNLOCK {tap}, मग शर्यत कर.',
    id: 'Tur selesai! Lintasan ini terkunci: {tap} UNLOCK, lalu balapan.',
  },
};

/**
 * Rani on the results of every race the player wins (the user's ask, 10 Dec 2026):
 * one of these, at random, once nothing else is up there.
 */
export const WIN_LINES = {
  en: ['First place! You drive like a true Auto Raja.', 'Number one! Those rivals never stood a chance.', 'Winner! I knew you had it in you.', 'Straight to the top of the podium. Well done!', 'First! The whole city is talking about you.'],
  hi: ['First place! Tum toh asli Auto Raja ho.', 'Number one! Rivals ke paas koi chance hi nahi tha.', 'Jeet gaye! Mujhe pata tha tum kar loge.', 'Seedha podium ke top pe. Shabaash!', 'Pehla number! Poora sheher tumhari baatein kar raha hai.'],
  ta: ['முதல் இடம்! நீ தான் உண்மையான ஆட்டோ ராஜா.', 'நம்பர் ஒன்! போட்டியாளர்களுக்கு வாய்ப்பே இல்ல.', 'ஜெயிச்சிட்ட! நீ பண்ணுவேன்னு எனக்கு தெரியும்.', 'நேரா போடியத்தின் உச்சிக்கு. சபாஷ்!', 'முதல்! ஊரே உன்னைப் பத்தி தான் பேசுது.'],
  te: ['ఫస్ట్ ప్లేస్! నువ్వే అసలైన ఆటో రాజా.', 'నంబర్ వన్! ప్రత్యర్థులకు ఛాన్సే లేదు.', 'గెలిచావ్! నువ్వు చేస్తావని నాకు తెలుసు.', 'నేరుగా పోడియం టాప్‌కి. శభాష్!', 'ఫస్ట్! ఊరంతా నీ గురించే మాట్లాడుతోంది.'],
  kn: ['ಫಸ್ಟ್ ಪ್ಲೇಸ್! ನೀನೇ ನಿಜವಾದ ಆಟೋ ರಾಜ.', 'ನಂಬರ್ ಒನ್! ಎದುರಾಳಿಗಳಿಗೆ ಚಾನ್ಸೇ ಇರಲಿಲ್ಲ.', 'ಗೆದ್ದೆ! ನೀನು ಮಾಡ್ತೀಯ ಅಂತ ನನಗೆ ಗೊತ್ತಿತ್ತು.', 'ನೇರವಾಗಿ ಪೋಡಿಯಂ ಟಾಪ್‌ಗೆ. ಶಭಾಷ್!', 'ಫಸ್ಟ್! ಇಡೀ ಊರು ನಿನ್ನ ಬಗ್ಗೆನೇ ಮಾತಾಡ್ತಿದೆ.'],
  mr: ['पहिला नंबर! तूच खरा ऑटो राजा.', 'नंबर वन! प्रतिस्पर्ध्यांना संधीच नव्हती.', 'शर्यत जिंकलीस! मला माहीत होतं तू करशील.', 'थेट पोडियमच्या टॉपवर. शाब्बास!', 'पहिला! अख्खं शहर तुझ्याबद्दल बोलतंय.'],
  id: ['Juara satu! Kamu memang Raja Bajaj sejati.', 'Nomor satu! Lawan-lawanmu nggak punya peluang.', 'Menang! Aku tahu kamu bisa.', 'Langsung ke puncak podium. Mantap!', 'Juara! Seluruh kota membicarakanmu.'],
};

/**
 * The Doomsday fight (race/doomsday.js; the user, 12 Dec): what it's for, as it starts (the first
 * fight; later ones a banner says it), and the word on beating him (the results, as WIN_LINES).
 * Removed with the event.
 */
export const DOOM_INTRO = [
  {
    who: 'rani',
    face: 'whoa',
    say: {
      en: 'Dr. D has torn our world apart! Wreck his armoured auto before the clock runs out, and save the world.',
      hi: 'Dr. D ne hamari duniya tod daali hai! Time khatam hone se pehle uska armoured auto tabaah karo, aur duniya bachao.',
      ta: 'Dr. D நம்ம உலகத்தையே உடைச்சிட்டான்! நேரம் முடியறதுக்குள்ள அவனோட கவச ஆட்டோவை நொறுக்கு, உலகத்தைக் காப்பாத்து.',
      te: 'Dr. D మన ప్రపంచాన్నే ముక్కలు చేశాడు! టైమ్ అయిపోయేలోపు వాడి కవచ ఆటోని ధ్వంసం చేసి, ప్రపంచాన్ని కాపాడు.',
      kn: 'Dr. D ನಮ್ಮ ಜಗತ್ತನ್ನೇ ಒಡೆದು ಹಾಕಿದ್ದಾನೆ! ಸಮಯ ಮುಗಿಯೋದ್ರೊಳಗೆ ಅವನ ಕವಚದ ಆಟೋವನ್ನ ಪುಡಿ ಮಾಡು, ಜಗತ್ತನ್ನ ಉಳಿಸು.',
      mr: 'Dr. D ने आपलं जगच फोडलंय! वेळ संपायच्या आत त्याची चिलखती रिक्षा उद्ध्वस्त कर आणि जग वाचव.',
      id: 'Dr. D sudah mengoyak dunia kita! Hancurkan bajaj lapis bajanya sebelum waktunya habis, dan selamatkan dunia.',
    },
  },
  {
    who: 'ustaad',
    say: {
      en: 'Rifles, rockets and shotguns lie on the road. Hit him hard, and follow him through his portals!',
      hi: 'Sadak pe rifle, rocket aur shotgun pade hain. Usse zor se maaro, aur uske portal mein uske peeche jao!',
      ta: 'ரோட்டில் ரைஃபிள், ராக்கெட், ஷாட்கன் கிடக்குது. அவனை பலமா அடி, அவன் போர்டல் வழியா அவனைத் துரத்து!',
      te: 'రోడ్డు మీద రైఫిల్, రాకెట్, షాట్‌గన్ ఉన్నాయి. వాడిని గట్టిగా కొట్టు, వాడి పోర్టల్ గుండా వెంటాడు!',
      kn: 'ರಸ್ತೆಯಲ್ಲಿ ರೈಫಲ್, ರಾಕೆಟ್, ಶಾಟ್‌ಗನ್ ಬಿದ್ದಿವೆ. ಅವನಿಗೆ ಜೋರಾಗಿ ಹೊಡಿ, ಅವನ ಪೋರ್ಟಲ್ ಮೂಲಕ ಅವನನ್ನ ಹಿಂಬಾಲಿಸು!',
      mr: 'रस्त्यावर रायफल, रॉकेट आणि शॉटगन पडल्यात. त्याला जोरात मार आणि त्याच्या पोर्टलमधून त्याचा पाठलाग कर!',
      id: 'Senapan, roket dan shotgun tergeletak di jalan. Hajar dia, dan kejar dia lewat portalnya!',
    },
  },
];

export const DOOM_WIN_LINES = {
  en: ['You did it! Dr. D is wrecked and the world is safe. What a hero!', 'The Iron King has fallen! The whole world owes you one.', 'Three worlds, one auto, and you beat him! Dr. D never stood a chance.'],
  hi: ['Kar dikhaya! Dr. D tabaah, aur duniya surakshit. Kya hero ho tum!', 'Iron King gir gaya! Poori duniya tumhari ehsaanmand hai.', 'Teen duniya, ek auto, aur tumne use hara diya! Dr. D ke paas koi chance hi nahi tha.'],
  ta: ['செஞ்சிட்ட! Dr. D நொறுங்கிட்டான், உலகம் பாதுகாப்பா இருக்கு. நீ தான் ஹீரோ!', 'இரும்பு ராஜா விழுந்துட்டான்! உலகமே உனக்கு கடன்பட்டிருக்கு.', 'மூணு உலகம், ஒரு ஆட்டோ, நீ அவனை ஜெயிச்சிட்ட! Dr. D-க்கு வாய்ப்பே இல்ல.'],
  te: ['చేసి చూపించావ్! Dr. D ధ్వంసం, ప్రపంచం సురక్షితం. నువ్వే హీరో!', 'ఐరన్ కింగ్ పడిపోయాడు! ప్రపంచమంతా నీకు రుణపడి ఉంది.', 'మూడు ప్రపంచాలు, ఒక ఆటో, నువ్వు వాడిని ఓడించావ్! Dr. Dకి ఛాన్సే లేదు.'],
  kn: ['ಮಾಡಿ ತೋರಿಸಿದೆ! Dr. D ಪುಡಿ ಪುಡಿ, ಜಗತ್ತು ಸುರಕ್ಷಿತ. ನೀನೇ ಹೀರೋ!', 'ಐರನ್ ಕಿಂಗ್ ಬಿದ್ದ! ಇಡೀ ಜಗತ್ತು ನಿನಗೆ ಋಣಿ.', 'ಮೂರು ಜಗತ್ತು, ಒಂದು ಆಟೋ, ನೀನು ಅವನನ್ನ ಸೋಲಿಸಿದೆ! Dr. Dಗೆ ಚಾನ್ಸೇ ಇರಲಿಲ್ಲ.'],
  mr: ['करून दाखवलंस! Dr. D उद्ध्वस्त, जग सुरक्षित. काय हीरो आहेस तू!', 'आयर्न किंग पडला! अख्खं जग तुझं ऋणी आहे.', 'तीन जग, एक रिक्षा, आणि तू त्याला हरवलंस! Dr. D ला संधीच नव्हती.'],
  id: ['Kamu berhasil! Dr. D hancur dan dunia selamat. Benar-benar pahlawan!', 'Raja Besi sudah jatuh! Seluruh dunia berutang padamu.', 'Tiga dunia, satu bajaj, dan kamu mengalahkannya! Dr. D tak punya peluang.'],
};

/** {tap}: clicking a button with a mouse (key), or tapping it on a touch screen. */
export const TAP = {
  en: { key: 'click', tap: 'tap' },
  hi: { key: 'click karo', tap: 'tap karo' },
  ta: { key: 'கிளிக் பண்ணு', tap: 'தட்டு' },
  te: { key: 'క్లిక్ చెయ్', tap: 'నొక్కు' },
  kn: { key: 'ಕ್ಲಿಕ್ ಮಾಡು', tap: 'ಒತ್ತು' },
  mr: { key: 'क्लिक कर', tap: 'टॅप कर' },
  id: { key: 'klik', tap: 'ketuk' },
};

/** {press}: pressing a key or a controller's button, or tapping a touch button. */
export const PRESS = {
  en: { key: 'Press', tap: 'Tap' },
  hi: { key: 'dabao', tap: 'tap karo' },
  ta: { key: 'அழுத்து', tap: 'தட்டு' },
  te: { key: 'నొక్కు', tap: 'నొక్కు' },
  kn: { key: 'ಒತ್ತು', tap: 'ಒತ್ತು' },
  mr: { key: 'दाब', tap: 'टॅप कर' },
  id: { key: 'Tekan', tap: 'Ketuk' },
};

/** The panel's own words: the line along its foot, and the close button's name. */
export const CHROME = {
  en: { more: 'TAP TO CONTINUE', moreKey: 'CLICK TO CONTINUE', close: 'Close', tapIt: 'TAP IT', clickIt: 'CLICK IT', skip: 'SKIP TOUR' },
  hi: { more: 'TAP KARO, AAGE CHALO', moreKey: 'CLICK KARO, AAGE CHALO', close: 'Band karo', tapIt: 'TAP KARO', clickIt: 'CLICK KARO', skip: 'TOUR SKIP KARO' },
  ta: { more: 'தொடர தட்டவும்', moreKey: 'தொடர கிளிக் செய்யவும்', close: 'மூடு', tapIt: 'அதைத் தட்டவும்', clickIt: 'அதைக் கிளிக் செய்யவும்', skip: 'டூரைத் தவிர்' },
  te: { more: 'కొనసాగడానికి తట్టండి', moreKey: 'కొనసాగడానికి క్లిక్ చేయండి', close: 'మూసివేయి', tapIt: 'దాన్ని నొక్కండి', clickIt: 'దాన్ని క్లిక్ చేయండి', skip: 'టూర్ వదిలేయి' },
  kn: { more: 'ಮುಂದುವರಿಯಲು ತಟ್ಟಿ', moreKey: 'ಮುಂದುವರಿಯಲು ಕ್ಲಿಕ್ ಮಾಡಿ', close: 'ಮುಚ್ಚು', tapIt: 'ಅದನ್ನು ಒತ್ತಿ', clickIt: 'ಅದನ್ನು ಕ್ಲಿಕ್ ಮಾಡಿ', skip: 'ಟೂರ್ ಬಿಡು' },
  mr: { more: 'पुढे जाण्यासाठी टॅप करा', moreKey: 'पुढे जाण्यासाठी क्लिक करा', close: 'बंद करा', tapIt: 'त्यावर टॅप करा', clickIt: 'त्यावर क्लिक करा', skip: 'टूर वगळा' },
  id: { more: 'KETUK UNTUK LANJUT', moreKey: 'KLIK UNTUK LANJUT', close: 'Tutup', tapIt: 'KETUK ITU', clickIt: 'KLIK ITU', skip: 'LEWATI TUR' },
};

/** The script each language is written in (its font: ui/guide.css). */
export const SCRIPT = { en: 'latin', hi: 'latin', id: 'latin', ta: 'tamil', te: 'telugu', kn: 'kannada', mr: 'devanagari' };

/**
 * The guides' names as the player sees them. In Bahasa, Ustaad is Raka: in
 * Indonesia an ustadz is a Muslim religious teacher (the user's call, 11 Dec).
 * Rani is a common Indonesian name too, so she keeps hers.
 */
const NAMES = { rani: { all: 'Rani' }, ustaad: { all: 'Ustaad', id: 'Raka' } };

/** A guide's name in `lang` ('rani' | 'ustaad'). */
export function guideName(who, lang) {
  const n = NAMES[who === 'ustaad' ? 'ustaad' : 'rani'];
  return n[lang] || n.all;
}

/**
 * Settings → Guide: Ustaad in every place Rani would be (the user's ask, 11 Dec).
 * Her lines are his then, said as a man: her name for his, and the few words that
 * are a woman's own (Hindi "dikhati hoon", Marathi "दाखवते"). Tamil, Telugu,
 * Kannada and Bahasa say "I" the same for both.
 */
const AS_USTAAD = {
  en: [['Rani', 'Ustaad']],
  hi: [['Rani', 'Ustaad'], ['dikhati hoon', 'dikhata hoon']],
  ta: [['ராணி', 'உஸ்தாத்']],
  te: [['రాణి', 'ఉస్తాద్']],
  kn: [['ರಾಣಿ', 'ಉಸ್ತಾದ್']],
  mr: [['राणी', 'उस्ताद'], ['दाखवते', 'दाखवतो']],
  id: [['Rani', 'Raka']],
};

/** A line of Rani's as `host` says it: hers as it is, or Ustaad's (AS_USTAAD). */
export function asHost(text, lang, host = 'rani') {
  if (host !== 'ustaad') return text;
  return (AS_USTAAD[lang] || AS_USTAAD.en).reduce((t, [from, to]) => t.split(from).join(to), text);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * The line in `lang` (English if it has none), as HTML: its badges and key lit up.
 * key: the key's or button's name; tap: a touch screen; name: a button's name for {name};
 * who: the player's own name for {who} (Rani's hello: their Google name).
 * host: 'ustaad' when he says a line of Rani's (asHost).
 */
export function lineHtml(say, lang, { key = 'SPACE', tap = false, name = '', who = '', host = 'rani' } = {}) {
  const text = asHost(typeof say === 'string' ? say : (say[lang] ?? say.en), lang, host);
  const how = tap ? 'tap' : 'key';
  const press = (PRESS[lang] || PRESS.en)[how];
  const word = (TAP[lang] || TAP.en)[how];
  return esc(text)
    .replace('{N2O}', '<mark class="gl-chip gl-n2o">N<sub>2</sub>O</mark>')
    .replace('{key}', `<kbd class="gl-chip gl-key">${esc(key).replace('₂', '<sub>2</sub>')}</kbd>`)
    .replace('{press}', esc(press))
    .replace('{name}', `<b class="gl-btn">${esc(name)}</b>`)
    .replace('{Tap}', esc(word.charAt(0).toUpperCase() + word.slice(1)))
    .replace('{tap}', esc(word))
    // (last, and as a function: a name is the player's own words, never read for "{…}" or "$&")
    .replace('{who}', () => `<b class="gl-who">${esc(who)}</b>`);
}
