import './petSpeech.css';

export function showPetSpeech(bubble: HTMLElement, text = ''): void {
  if (bubble.textContent !== text) bubble.textContent = text;
  bubble.hidden = !text;
}
