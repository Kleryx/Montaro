'use client';

import { useLocale } from 'next-intl';
import { useState } from 'react';

import {
  embedUrl,
  TUTORIAL_CATEGORIES,
  type TutorialCategory,
  VIDEO_TUTORIALS,
  type VideoTutorial,
  youtubeId,
} from './videoTutorials';

type Lang = 'ro' | 'en';

const COPY: Record<
  Lang,
  {
    title: string;
    intro: string;
    pending: string;
    play: string;
    channel: string;
    language: string;
    verified: string;
    langName: Record<Lang, string>;
    categories: Record<TutorialCategory, string>;
  }
> = {
  ro: {
    title: 'Tutoriale video',
    intro:
      'Videoclipuri de pe YouTube grupate pe teme, despre cum se poartă și se folosește echipamentul. Un videoclip se încarcă doar după ce apeși pe el. Conținutul aparține autorilor; nu e un sfat de siguranță și nu declară niciun traseu sigur.',
    pending: 'În curs de verificare: nu am adăugat încă videoclipuri verificate.',
    play: 'Pornește videoclipul',
    channel: 'Canal',
    language: 'Limbă',
    verified: 'Verificat la',
    langName: { ro: 'română', en: 'engleză' },
    categories: {
      crampons: 'Colțari',
      boots: 'Bocanci',
      layers: 'Straturi de îmbrăcăminte',
      backpack: 'Rucsac',
      poles: 'Bețe de trekking',
      headlamp: 'Frontală',
    },
  },
  en: {
    title: 'Video tutorials',
    intro:
      'YouTube videos grouped by topic, on how to wear and use gear. A video loads only after you click it. The content belongs to its authors; it is not safety advice and does not declare any route safe.',
    pending: 'Under review: no verified videos have been added yet.',
    play: 'Play video',
    channel: 'Channel',
    language: 'Language',
    verified: 'Verified on',
    langName: { ro: 'Romanian', en: 'English' },
    categories: {
      crampons: 'Crampons',
      boots: 'Boots',
      layers: 'Clothing layers',
      backpack: 'Backpack',
      poles: 'Trekking poles',
      headlamp: 'Headlamp',
    },
  },
};

function VideoCard({ video, copy }: { video: VideoTutorial; copy: (typeof COPY)[Lang] }) {
  const [playing, setPlaying] = useState(false);
  const id = youtubeId(video.url);
  if (!id) return null;
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="aspect-video w-full overflow-hidden rounded bg-black/80">
        {playing ? (
          <iframe
            src={embedUrl(id)}
            title={video.title}
            className="h-full w-full"
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            className="flex h-full w-full items-center justify-center text-white"
            aria-label={`${copy.play}: ${video.title}`}
          >
            <span aria-hidden="true" className="text-5xl">
              ▶
            </span>
          </button>
        )}
      </div>
      <p className="font-medium">{video.title}</p>
      <p className="text-sm opacity-70">
        {copy.channel}: {video.channel} · {copy.language}: {copy.langName[video.language]} ·{' '}
        {copy.verified} {video.verifiedOn}
      </p>
    </li>
  );
}

export function TutorialsPage() {
  const locale = useLocale();
  const copy = COPY[locale === 'en' ? 'en' : 'ro'];
  return (
    <section
      className="mx-auto flex w-full max-w-page flex-col gap-4 p-4 print:hidden"
      aria-labelledby="video-tutorials-title"
    >
      <h1 id="video-tutorials-title" className="text-3xl font-semibold">
        {copy.title}
      </h1>
      <p className="text-sm opacity-80">{copy.intro}</p>
      {TUTORIAL_CATEGORIES.map((category) => {
        const videos = VIDEO_TUTORIALS.filter(
          (v) => v.category === category && youtubeId(v.url) !== null,
        );
        return (
          <div key={category} className="flex flex-col gap-2">
            <h3 className="text-lg font-medium">{copy.categories[category]}</h3>
            {videos.length === 0 ? (
              <p className="text-sm opacity-70">{copy.pending}</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {videos.map((v) => (
                  <VideoCard key={v.url} video={v} copy={copy} />
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </section>
  );
}
