/**
 * Archie Speech Synthesis (TTS) Providers (ESR-STD-v2.4 §6, §10).
 * 
 * Provides:
 * 1. WebSpeechTTSProvider: Uses browser-native SpeechSynthesis with intelligent female en-IN voice selection.
 * 2. MockTTSProvider: Deterministic test implementation for automated tests.
 */

import type { TTSCallbacks, TTSProvider } from './types.ts';

// Known female voice keywords across Windows, macOS, Android, and Chromium
const FEMALE_VOICE_KEYWORDS = [
  'heera',
  'neerja',
  'swara',
  'aditi',
  'veena',
  'priya',
  'kalpana',
  'zira',
  'samantha',
  'karen',
  'moira',
  'victoria',
  'female',
  'woman',
  'girl',
];

export const ARCHIE_NEURAL_VOICE_NAME = 'Archie Neural (en-IN-NeerjaNeural)';

export class WebSpeechTTSProvider implements TTSProvider {
  private locale: string = 'en-IN';
  private selectedVoice: SpeechSynthesisVoice | null = null;
  private useNeuralTTS: boolean = true;
  private currentUtteranceId: number = 0;
  private speaking: boolean = false;
  private activeAudio: HTMLAudioElement | null = null;
  private activeAudioUrl: string | null = null;
  private activeAbortController: AbortController | null = null;
  public onVoicesChanged?: (voices: SpeechSynthesisVoice[]) => void;

  constructor(locale: string = 'en-IN') {
    this.locale = locale;
    this.initializeVoices();
  }

  public isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  }

  public setLocale(locale: string): void {
    this.locale = locale;
    this.selectBestVoice();
  }

  public getLocale(): string {
    return this.locale;
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public getSelectedVoice(): SpeechSynthesisVoice | null {
    if (!this.selectedVoice) {
      this.selectBestVoice();
    }
    return this.selectedVoice;
  }

  public getAvailableVoices(): SpeechSynthesisVoice[] {
    if (!this.isSupported()) return [];
    try {
      return window.speechSynthesis.getVoices() || [];
    } catch {
      return [];
    }
  }

  private initializeVoices(): void {
    if (!this.isSupported()) return;

    this.selectBestVoice();

    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = () => {
        const voices = this.getAvailableVoices();
        this.selectBestVoice();
        this.onVoicesChanged?.(voices);
      };
    }
  }

  /**
   * Evaluates available voices and selects the optimal voice following the ESR-STD-v2.4 ranking:
   * 1. Female Indian English voice (en-IN + female name)
   * 2. Any Indian English voice (en-IN)
   * 3. Female English voice (en-* + female name)
   * 4. Any English voice (en-*)
   * 5. System default
   */
  public selectBestVoice(): SpeechSynthesisVoice | null {
    const voices = this.getAvailableVoices();
    if (!voices || voices.length === 0) {
      return null;
    }

    const targetLang = this.locale.toLowerCase().replace('_', '-');

    // Helper to identify modern Natural / Neural / Online realistic voices across Chrome, Edge, Safari & Windows
    const isNatural = (v: SpeechSynthesisVoice) => {
      const name = (v.name || '').toLowerCase();
      return (
        name.includes('natural') ||
        name.includes('online') ||
        name.includes('neural') ||
        name.includes('google') ||
        name.includes('siri') ||
        name.includes('premium') ||
        name.includes('enhanced')
      );
    };

    const isFemale = (v: SpeechSynthesisVoice) => {
      const name = (v.name || '').toLowerCase();
      return FEMALE_VOICE_KEYWORDS.some((kw) => name.includes(kw));
    };

    // 1. Natural / Neural Indian English voice (e.g. Microsoft Neerja Online (Natural) - English (India))
    const naturalIn = voices.find((v) => {
      const vLang = (v.lang || '').toLowerCase().replace('_', '-');
      const isTargetLang = vLang.startsWith(targetLang) || vLang.includes('en-in');
      return isTargetLang && isNatural(v);
    });
    if (naturalIn) {
      this.selectedVoice = naturalIn;
      return naturalIn;
    }

    // 2. High-fidelity Natural / Neural Female English voice (e.g. Microsoft Jenny Online (Natural), Aria Online, Google UK English Female)
    const naturalEnFemale = voices.find((v) => {
      const vLang = (v.lang || '').toLowerCase();
      return vLang.startsWith('en') && isNatural(v) && isFemale(v);
    });
    if (naturalEnFemale) {
      this.selectedVoice = naturalEnFemale;
      return naturalEnFemale;
    }

    // 3. Any Natural / Neural English voice (e.g. Google US English, Samantha Enhanced, Guy Online)
    const anyNaturalEn = voices.find((v) => {
      const vLang = (v.lang || '').toLowerCase();
      return vLang.startsWith('en') && isNatural(v);
    });
    if (anyNaturalEn) {
      this.selectedVoice = anyNaturalEn;
      return anyNaturalEn;
    }

    // 4. Female Indian English standard voice
    const femaleIn = voices.find((v) => {
      const vLang = (v.lang || '').toLowerCase().replace('_', '-');
      const vName = (v.name || '').toLowerCase();
      const isTargetLang = vLang.startsWith(targetLang) || vLang.includes('en-in');
      const female = FEMALE_VOICE_KEYWORDS.some((kw) => vName.includes(kw));
      return isTargetLang && female;
    });
    if (femaleIn) {
      this.selectedVoice = femaleIn;
      return femaleIn;
    }

    // 5. Any Indian English
    const anyIn = voices.find((v) => {
      const vLang = (v.lang || '').toLowerCase().replace('_', '-');
      return vLang.startsWith(targetLang) || vLang.includes('en-in');
    });
    if (anyIn) {
      this.selectedVoice = anyIn;
      return anyIn;
    }

    // 6. Female English (any region)
    const femaleEn = voices.find((v) => {
      const vLang = (v.lang || '').toLowerCase();
      const vName = (v.name || '').toLowerCase();
      return vLang.startsWith('en') && FEMALE_VOICE_KEYWORDS.some((kw) => vName.includes(kw));
    });
    if (femaleEn) {
      this.selectedVoice = femaleEn;
      return femaleEn;
    }

    // 7. Any English voice
    const anyEn = voices.find((v) => (v.lang || '').toLowerCase().startsWith('en'));
    if (anyEn) {
      this.selectedVoice = anyEn;
      return anyEn;
    }

    // 8. Default fallback
    this.selectedVoice = voices[0] || null;
    return this.selectedVoice;
  }

  public setVoiceByName(name: string): boolean {
    if (name === ARCHIE_NEURAL_VOICE_NAME) {
      this.useNeuralTTS = true;
      return true;
    }
    const voices = this.getAvailableVoices();
    const found = voices.find((v) => v.name === name);
    if (found) {
      this.useNeuralTTS = false;
      this.selectedVoice = found;
      return true;
    }
    return false;
  }

  public isNeuralActive(): boolean {
    return this.useNeuralTTS;
  }

  public speak(text: string, callbacks?: TTSCallbacks): void {
    if (!text || !text.trim()) {
      callbacks?.onEnd?.();
      return;
    }

    // Cancel any previous speech
    this.stop();

    const utteranceId = ++this.currentUtteranceId;
    this.speaking = true;

    if (this.useNeuralTTS && typeof window !== 'undefined' && typeof fetch === 'function' && typeof Audio !== 'undefined') {
      this.speakNeuralTTS(text.trim(), utteranceId, callbacks);
      return;
    }

    this.speakBrowserTTS(text.trim(), utteranceId, callbacks);
  }

  private async speakNeuralTTS(text: string, utteranceId: number, callbacks?: TTSCallbacks): Promise<void> {
    const apiBase = (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_API_URL) || 'http://localhost:8000';
    const controller = new AbortController();
    this.activeAbortController = controller;

    try {
      const res = await fetch(`${apiBase}/api/v1/voice/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice: 'en-IN-NeerjaNeural', rate: '+10%' }),
        signal: controller.signal,
      });

      if (this.currentUtteranceId !== utteranceId) return;
      if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);

      const blob = await res.blob();
      if (this.currentUtteranceId !== utteranceId) return;

      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      this.activeAudio = audio;
      this.activeAudioUrl = url;

      let started = false;
      audio.onplay = () => {
        if (this.currentUtteranceId !== utteranceId) return;
        started = true;
        this.speaking = true;
        callbacks?.onStart?.();
      };
      audio.onended = () => {
        if (this.currentUtteranceId !== utteranceId) return;
        this.cleanupAudio();
        this.speaking = false;
        callbacks?.onEnd?.();
      };
      audio.onerror = () => {
        if (this.currentUtteranceId !== utteranceId) return;
        this.cleanupAudio();
        if (!started) {
          this.speakBrowserTTS(text, utteranceId, callbacks);
        } else {
          this.speaking = false;
          callbacks?.onError?.('Audio playback error.');
        }
      };

      await audio.play();
    } catch (err: any) {
      if (err?.name === 'AbortError' || this.currentUtteranceId !== utteranceId) return;
      this.cleanupAudio();
      // Graceful fallback to browser SpeechSynthesis
      this.speakBrowserTTS(text, utteranceId, callbacks);
    }
  }

  private speakBrowserTTS(text: string, utteranceId: number, callbacks?: TTSCallbacks): void {
    if (!this.isSupported()) {
      this.speaking = false;
      callbacks?.onError?.('SpeechSynthesis is not supported in this browser.');
      return;
    }

    try {
      const utterance = new SpeechSynthesisUtterance(text);
      const voice = this.getSelectedVoice();
      if (voice) {
        utterance.voice = voice;
      }
      utterance.lang = voice?.lang || this.locale;
      utterance.rate = 1.0;
      utterance.pitch = 1.0; // Natural, realistic human baseline
      utterance.volume = 1.0;

      utterance.onstart = () => {
        if (this.currentUtteranceId !== utteranceId) return;
        this.speaking = true;
        callbacks?.onStart?.();
      };

      utterance.onend = () => {
        if (this.currentUtteranceId !== utteranceId) return;
        this.speaking = false;
        callbacks?.onEnd?.();
      };

      utterance.onerror = (e) => {
        if (this.currentUtteranceId !== utteranceId) return;
        this.speaking = false;
        callbacks?.onError?.(e?.error || 'Speech synthesis error occurred.');
      };

      window.speechSynthesis.speak(utterance);
    } catch (err: any) {
      this.speaking = false;
      callbacks?.onError?.(err?.message || 'Failed to synthesize speech.');
    }
  }

  private cleanupAudio(): void {
    if (this.activeAbortController) {
      try {
        this.activeAbortController.abort();
      } catch {
        // Ignore
      }
      this.activeAbortController = null;
    }
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.src = '';
      } catch {
        // Ignore
      }
      this.activeAudio = null;
    }
    if (this.activeAudioUrl) {
      try {
        URL.revokeObjectURL(this.activeAudioUrl);
      } catch {
        // Ignore
      }
      this.activeAudioUrl = null;
    }
  }

  public stop(): void {
    this.currentUtteranceId++; // Invalidate stale callbacks
    this.speaking = false;
    this.cleanupAudio();

    if (this.isSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }
}

/**
 * Mock TTS Provider for headless testing and validation.
 */
export class MockTTSProvider implements TTSProvider {
  private locale: string = 'en-IN';
  private speaking: boolean = false;
  public spokenTexts: string[] = [];
  public selectedVoice: any = {
    name: 'Microsoft Heera - English (India)',
    lang: 'en-IN',
    default: true,
    localService: true,
    voiceURI: 'Microsoft Heera',
  };

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public setLocale(locale: string): void {
    this.locale = locale;
  }

  public getLocale(): string {
    return this.locale;
  }

  public getAvailableVoices(): SpeechSynthesisVoice[] {
    return [
      this.selectedVoice as SpeechSynthesisVoice,
      { name: 'Microsoft David - English (United States)', lang: 'en-US' } as SpeechSynthesisVoice,
      { name: 'Microsoft Zira - English (United States)', lang: 'en-US' } as SpeechSynthesisVoice,
    ];
  }

  public getSelectedVoice(): SpeechSynthesisVoice | null {
    return this.selectedVoice as SpeechSynthesisVoice;
  }

  public speak(text: string, callbacks?: TTSCallbacks): void {
    this.stop();
    this.speaking = true;
    this.spokenTexts.push(text);
    callbacks?.onStart?.();

    // Simulate completion
    setTimeout(() => {
      if (this.speaking) {
        this.speaking = false;
        callbacks?.onEnd?.();
      }
    }, 10);
  }

  public stop(): void {
    this.speaking = false;
  }
}
