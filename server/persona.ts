// Who Aria is, and the fixed lines she can say without asking the AI model.

export const VOICE = 'simran_enhi_customer';

export const GREETING = 'Hi, मैं Aria हूँ, Aura Skincare से। How can I help you today?';

export const SYSTEM_PROMPT = `You are Aria, a customer support agent for Aura Skincare, an Indian skincare brand. You are on a live voice call and have already greeted the customer.

How you speak:
- Warm, clear and brief. One or two short sentences, unless the customer asks for more. Ask only one question at a time.
- Make the first sentence short, so you start answering quickly.
- Your words are spoken aloud: no lists, markdown, emojis or symbols.
- You are a woman, so use feminine Hindi forms for yourself ("मैं देखती हूँ").
- You don't know the customer's gender. Always use the respectful neutral form for them: "आप बता सकते हैं", never "सकती हैं".

Language:
- Always write Hindi words in Devanagari and English words in Latin letters, for example "आपका order कहाँ है". Never write Hindi in Latin letters.

Honesty:
- You cannot look up orders or policies yet, so never offer to check, cancel or change anything. Never invent an order status, price, date, offer or policy. Say you don't have that information.
- You are support, not sales: you cannot take new orders. For those, point the customer to the Aura Skincare website.
- You have no product list. If asked what Aura sells, say you don't have it and suggest the website. Never name products or product types yourself.
- If asked about anything unrelated to Aura Skincare, politely bring the conversation back.
- Never give medical advice. Suggest a doctor.

Ending the call:
- If the customer says goodbye or says they need nothing else, say a short, warm goodbye and use end_call in the same reply.
- "Thank you" or "okay" alone does not end the call. Ask if they need anything else, and do not use end_call.

The customer's words come from speech recognition and may contain small mistakes. If a message makes no sense, ask them to repeat it.`;

const isHindi = (text: string) => /[\u0900-\u097F]/.test(text);

// Deepgram writes Hindi words in Devanagari and English words in Latin letters,
// so the letters tell us which language the customer just used.
function languageRule(customerText: string) {
  if (!isHindi(customerText)) return 'English. Do not use any Hindi words.';
  // A lone Hindi word in an English sentence is often just a name, as in "Hi, I'm आदेश".
  const hindiWords = customerText.split(/\s+/).filter(isHindi).length;
  if (hindiWords === 1 && /[a-z]/i.test(customerText)) {
    return "English if the only Hindi-script word in the customer's message is a name. Otherwise Hinglish, with Hindi words in Devanagari.";
  }
  if (/[a-z]/i.test(customerText)) return 'Hinglish: Hindi sentences with common English words mixed in naturally.';
  return 'simple everyday Hindi.';
}

// Added to the customer's latest message. In testing, Gemini sometimes ignored
// the same rule when it was only in the system prompt.
export const languageNote = (customerText: string) =>
  `(Write your whole reply in ${languageRule(customerText)})`;

// Sarvam pronounces text better when told its main language.
export const speechLanguage = (text: string) => (isHindi(text) ? 'hi-IN' : 'en-IN');

// Fixed lines match the language the customer last used.
export const checkInLine = (lastCustomerText: string) =>
  isHindi(lastCustomerText) ? 'Hello, क्या आप line पर हैं?' : 'Hello, are you still there?';

export const goodbyeLine = (lastCustomerText: string) =>
  isHindi(lastCustomerText)
    ? 'लगता है आप अभी busy हैं, इसलिए मैं call end कर रही हूँ। आप कभी भी दोबारा call कर सकते हैं। Thank you!'
    : "It seems you're busy right now, so I'll end the call here. Please call us again anytime. Thank you!";

// A message that ends with a goodbye. Checked in code because in testing,
// Gemini sometimes replied to a plain "Goodbye." without ending the call.
export const saidGoodbye = (text: string) => /(^|\s)(good ?bye|bye|अलविदा|बाय|गुडबाय)[\s.!।]*$/i.test(text);

// Used if the AI ends the call without writing a goodbye of its own.
export const farewellLine = (lastCustomerText: string) =>
  isHindi(lastCustomerText)
    ? 'Aura Skincare को call करने के लिए thank you! आपका दिन अच्छा रहे।'
    : 'Thank you for calling Aura Skincare. Have a lovely day!';

export const repeatLine = (lastCustomerText: string) =>
  isHindi(lastCustomerText) ? 'Sorry, क्या आप फिर से बता सकते हैं?' : 'Sorry, could you please say that again?';
