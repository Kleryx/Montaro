'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// The Web Speech API is not in every TypeScript DOM lib, so only what is used is declared here.
interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: RecognitionAlternative;
}
interface RecognitionEvent {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: RecognitionResult };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

function join(base: string, spoken: string): string {
  const said = spoken.trim();
  if (!said) return base;
  return base && !/\s$/.test(base) ? `${base} ${said}` : `${base}${said}`;
}

/**
 * Dictation with the browser's own speech recognition: the text appears while one speaks.
 * Nothing is recorded or sent by Montaro; `supported` is false where the browser has none.
 */
export function useDictation(lang: string, text: string, setText: (value: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const base = useRef('');
  const finished = useRef('');

  useEffect(() => {
    setSupported(recognitionConstructor() !== null);
    return () => recognition.current?.abort();
  }, []);

  const stop = useCallback(() => recognition.current?.stop(), []);

  const start = useCallback(() => {
    const Ctor = recognitionConstructor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    base.current = text;
    finished.current = '';
    r.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const said = result?.[0]?.transcript ?? '';
        if (result?.isFinal) finished.current = join(finished.current, said);
        else interim = join(interim, said);
      }
      setText(join(join(base.current, finished.current), interim));
    };
    r.onerror = (event) => {
      if (event.error !== 'aborted' && event.error !== 'no-speech') setError(event.error);
    };
    r.onend = () => {
      setListening(false);
      recognition.current = null;
    };
    setError(null);
    recognition.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      setError('start_failed');
      recognition.current = null;
    }
  }, [lang, text, setText]);

  return { supported, listening, error, start, stop };
}
