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

// The most natural English voice the device has: an Enhanced / Premium
// download (iPhone, Mac) beats the compact default; then Australian, then
// British, then any English. Else the device's default.
const LANG_ORDER = ["en-AU", "en-GB", "en-US", "en-IE", "en-NZ"];
export function pickVoice(voices) {
  const list = (voices || []).filter((v) => /^en[-_]/i.test(v.lang || ""));
  if (!list.length) return null;
  const quality = (v) => (/premium/i.test(v.name) ? 2 : /enhanced|neural|natural/i.test(v.name) ? 1 : 0);
  const lang = (v) => {
    const i = LANG_ORDER.indexOf((v.lang || "").replace("_", "-"));
    return i === -1 ? LANG_ORDER.length : i;
  };
  return list.slice().sort((a, b) => quality(b) - quality(a) || lang(a) - lang(b))[0];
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
    u.rate = 1.02;
    u.pitch = 0.95;
    u.onstart = () => id === run && onLine?.(i);
    if (i === lines.length - 1) u.onend = () => id === run && onEnd?.();
    window.speechSynthesis.speak(u);
  });
  return true;
}
