// Reads the coach's briefing aloud (#332) with the device's own speech
// (Web Speech API — Safari / WKWebView, Chrome, Edge). Nothing leaves the
// device. `speakBriefing` must be called straight from the tap that opens
// the briefing: iOS only lets a page start speech from a user gesture.

export const VOICE_PREF_KEY = "apexBriefingVoice";

export function voiceSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
}

export function voiceEnabled() {
  try {
    return localStorage.getItem(VOICE_PREF_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setVoiceEnabled(on) {
  try {
    localStorage.setItem(VOICE_PREF_KEY, on ? "on" : "off");
  } catch {
    // private mode — the choice just isn't remembered
  }
}

// A soft, clear female voice (#337, owner: "soft female and clear, not
// robotic" — replaces #336's British male). Natural-sounding quality matters
// most: Premium > Enhanced / Neural / Natural / Google > compact (compact
// voices are the robotic ones). Then a female voice, then Australian >
// British > other English. The device's own voices only.
const LANG_ORDER = ["en-AU", "en-GB", "en-IE", "en-NZ", "en-US"];
const FEMALE = /\b(karen|catherine|matilda|natasha|annette|carly|elsie|freya|joanne|kim|tina|serena|kate|stephanie|martha|sonia|libby|maisie|hollie|abbie|bella|olivia|moira|emily|fiona|tessa|samantha|ava|zoe|allison|susan|victoria|nicky|joelle|jenny|aria|michelle|female)\b/i;
export function pickVoice(voices) {
  const list = (voices || []).filter((v) => /^en[-_]/i.test(v.lang || ""));
  if (!list.length) return null;
  const lang = (v) => {
    const i = LANG_ORDER.indexOf((v.lang || "").replace("_", "-"));
    return i === -1 ? LANG_ORDER.length : i;
  };
  const female = (v) => (FEMALE.test(v.name || "") ? 1 : 0);
  const quality = (v) => (/premium/i.test(v.name) ? 3 : /enhanced|neural|natural|online/i.test(v.name) ? 2 : /google/i.test(v.name) ? 1 : 0);
  return list.slice().sort((a, b) => female(b) - female(a) || quality(b) - quality(a) || lang(a) - lang(b))[0];
}

// Browsers load their voice list in the background; asking once early means
// the list is there by the time the coach taps Briefing.
export function warmVoices() {
  if (voiceSupported()) window.speechSynthesis.getVoices?.();
}

let run = 0;

export function stopBriefing() {
  run += 1;
  if (voiceSupported()) window.speechSynthesis.cancel();
}

// Queues one utterance per line. onLine(i) as each line starts, onEnd()
// once the last has finished (not after a stop).
export function speakBriefing(lines, { onLine, onEnd } = {}) {
  if (!voiceSupported() || !lines?.length) return false;
  stopBriefing();
  const id = run;
  const voice = pickVoice(window.speechSynthesis.getVoices?.());
  lines.forEach((text, i) => {
    const u = new window.SpeechSynthesisUtterance(text);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    } else u.lang = "en-AU";
    u.rate = 0.96; // calm, unhurried
    u.pitch = 1.0; // natural — shifting pitch makes voices sound synthetic
    u.onstart = () => id === run && onLine?.(i);
    if (i === lines.length - 1) u.onend = () => id === run && onEnd?.();
    window.speechSynthesis.speak(u);
  });
  return true;
}
