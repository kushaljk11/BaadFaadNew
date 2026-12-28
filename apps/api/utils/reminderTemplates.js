/**
 * @file utils/reminderTemplates.js
 * @description Ready-made reminder messages: four personalities, three moods.
 * They tease the money, never the person. Placeholders are filled on the server.
 */
export const PERSONALITIES = ['COMEDIAN', 'COOL_FRIEND', 'POLITE_ONE', 'MOTIVATOR'];
export const REMINDER_TYPES = ['FUNNY', 'FRIENDLY', 'POLITE', 'CUSTOM'];

const row = (id, personality, type, en, ne) => ({ id, personality, type, en, ne });

export const REMINDER_TEMPLATES = [
  row('comedian-wallet', 'COMEDIAN', 'FUNNY', 'Your wallet misses NPR {amount}! 😂', 'तपाईंको वालेटले रु {amount} लाई सम्झिरहेको छ! 😂'),
  row('comedian-calculator', 'COMEDIAN', 'FUNNY', 'Bro, even my calculator is tired of waiting! NPR {amount} for {expense} 🧮', 'साथी, मेरो क्याल्कुलेटर पनि कुर्दाकुर्दै थाकिसक्यो! {expense} को रु {amount} 🧮'),
  row('comedian-lonely', 'COMEDIAN', 'FUNNY', 'Your debt is getting lonely! It is NPR {amount} and wants to come home 🥲', 'तपाईंको उधारो एक्लो भयो! रु {amount} घर फर्कन चाहन्छ 🥲'),
  row('comedian-momo', 'COMEDIAN', 'FRIENDLY', 'Hey {name}, NPR {amount} from {group} is on a long holiday. Can it come back now? 🏖️', 'ए {name}, {group} को रु {amount} लामो बिदामा गएको छ। अब फर्किन मिल्छ? 🏖️'),
  row('comedian-breaking', 'COMEDIAN', 'FRIENDLY', 'Breaking news: {name} is about to pay NPR {amount}. Sources say it is easy! 📺', 'ताजा खबर: {name} ले रु {amount} तिर्दै हुनुहुन्छ। स्रोत भन्छ, सजिलो छ! 📺'),
  row('comedian-court', 'COMEDIAN', 'POLITE', 'Dear {name}, with great respect and a small giggle: NPR {amount} is still waiting for you.', 'आदरणीय {name}, धेरै आदर र थोरै हाँसोसहित: रु {amount} तपाईंलाई कुरिरहेको छ।'),
  row('comedian-tea', 'COMEDIAN', 'POLITE', 'Hello {name}, the NPR {amount} for {expense} politely asks for a minute of your time ☕', 'नमस्ते {name}, {expense} को रु {amount} ले तपाईंको एक मिनेट मागेको छ ☕'),

  row('cool-waiting', 'COOL_FRIEND', 'FUNNY', 'Your payment is still waiting for you! NPR {amount}, no drama 😎', 'तपाईंको भुक्तानी अझै कुरिरहेको छ! रु {amount}, कुनै टेन्सन छैन 😎'),
  row('cool-memory', 'COOL_FRIEND', 'FUNNY', 'Great time, great food, tiny NPR {amount} left over 😄', 'रमाइलो भयो, खाना मिठो थियो, सानो रु {amount} बाँकी छ 😄'),
  row('cool-friendly', 'COOL_FRIEND', 'FRIENDLY', 'Hey {name}, just a friendly reminder about your pending NPR {amount}.', 'ए {name}, बाँकी रु {amount} को सानो सम्झना है।'),
  row('cool-whenever', 'COOL_FRIEND', 'FRIENDLY', 'Whenever you get a chance, please settle our expense. NPR {amount} for {expense} 🙌', 'समय मिलेको बेला हाम्रो हिसाब मिलाउनुहोस् है। {expense} को रु {amount} 🙌'),
  row('cool-noworries', 'COOL_FRIEND', 'POLITE', 'Hi {name}, no rush at all. NPR {amount} is left in {group}. Thanks!', 'नमस्ते {name}, हतार छैन। {group} मा रु {amount} बाँकी छ। धन्यवाद!'),
  row('cool-heads-up', 'COOL_FRIEND', 'POLITE', 'Hi {name}, a small heads-up: NPR {amount} for {expense} is still open.', 'नमस्ते {name}, सानो जानकारी: {expense} को रु {amount} अझै बाँकी छ।'),

  row('polite-smile', 'POLITE_ONE', 'FUNNY', 'Kindly allow NPR {amount} to complete its journey home. It has packed its bags 🧳', 'कृपया रु {amount} लाई घर फर्कन दिनुहोस्। झोला मिलाइसक्यो 🧳'),
  row('polite-tie', 'POLITE_ONE', 'FUNNY', 'This reminder wore a tie for you, {name}. NPR {amount}, if you please 👔', 'यो सन्देश टाई लगाएर आएको छ, {name}। रु {amount} है 👔'),
  row('polite-warm', 'POLITE_ONE', 'FRIENDLY', 'Hello {name}, I hope you are well. NPR {amount} is left for {expense}.', 'नमस्ते {name}, सन्चै हुनुहुन्छ होला। {expense} को रु {amount} बाँकी छ।'),
  row('polite-group', 'POLITE_ONE', 'FRIENDLY', 'Hello {name}, could you look at our bill in {group}? NPR {amount} is left. Thank you!', 'नमस्ते {name}, {group} को बिल हेरिदिनुहुन्छ? रु {amount} बाँकी छ। धन्यवाद!'),
  row('polite-convenient', 'POLITE_ONE', 'POLITE', 'Hi {name}, please settle the outstanding NPR {amount} when convenient. Thank you!', 'नमस्ते {name}, अनुकूल हुँदा बाँकी रु {amount} तिरिदिनुहोला। धन्यवाद!'),
  row('polite-gentle', 'POLITE_ONE', 'POLITE', 'This is a gentle reminder regarding your pending payment of NPR {amount}.', 'तपाईंको बाँकी रु {amount} भुक्तानीबारे यो नम्र सम्झना हो।'),

  row('motivator-champion', 'MOTIVATOR', 'FUNNY', 'You are one tap away from legend status. NPR {amount}, go go go! 🏆', 'महान बन्न एक थिचाइ मात्र बाँकी! रु {amount}, अगाडि बढ्नुहोस्! 🏆'),
  row('motivator-final', 'MOTIVATOR', 'FUNNY', 'Final round, {name}! Knock out that NPR {amount} 🥊', 'अन्तिम राउन्ड, {name}! त्यो रु {amount} लाई हराउनुहोस् 🥊'),
  row('motivator-together', 'MOTIVATOR', 'FRIENDLY', 'We are so close, {name}! NPR {amount} and {group} gets nearer to zero 🚀', 'हामी नजिक पुग्यौं, {name}! रु {amount} तिरेपछि {group} को हिसाब सकिन लाग्छ 🚀'),
  row('motivator-youcan', 'MOTIVATOR', 'FRIENDLY', 'You can do it, {name}! NPR {amount} for {expense} and you are free 💪', 'तपाईं सक्नुहुन्छ, {name}! {expense} को रु {amount}, अनि ढुक्क 💪'),
  row('motivator-step', 'MOTIVATOR', 'POLITE', 'One small step, {name}: NPR {amount} for {expense}. Thank you for being great!', 'एउटा सानो पाइला, {name}: {expense} को रु {amount}। धन्यवाद!'),
  row('motivator-finish', 'MOTIVATOR', 'POLITE', 'Hi {name}, NPR {amount} is all that is left to the finish line. Thank you!', 'नमस्ते {name}, अब रु {amount} मात्र बाँकी छ। धन्यवाद!'),
];

const byId = new Map(REMINDER_TEMPLATES.map((template) => [template.id, template]));
export const templateById = (id) => byId.get(id) || null;

/** What one tap sends: the chosen favourite, else the first message of the chosen personality. */
export const defaultTemplate = ({ personality, defaultTemplateId } = {}) =>
  templateById(defaultTemplateId)
  || REMINDER_TEMPLATES.find((row) => row.personality === personality && row.type === 'FRIENDLY')
  || templateById('cool-friendly');
