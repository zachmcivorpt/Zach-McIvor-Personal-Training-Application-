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

// An Australian / British English voice if the device has one, else its default.
function pickVoice() {
  const voices = window.speechSynthesis.getVoices?.() || [];
  return (
    voices.find((v) => v.lang === "en-AU") ||
    voices.find((v) => v.lang === "en-GB") ||
    voices.find((v) => (v.lang || "").startsWith("en")) ||
    null
  );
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
  const voice = pickVoice();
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
