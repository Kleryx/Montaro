'use client';

import {
  AccessibleIcon,
  BackpackIcon,
  ChatIcon,
  CloudIcon,
  DatabaseIcon,
  FileTextIcon,
  ExitIcon,
  FlagIcon,
  LinkIcon,
  NoteIcon,
  PinIcon,
  RunnerIcon,
  ShieldIcon,
  SignpostIcon,
  SnowflakeIcon,
  TrendUpIcon,
  WarningIcon,
} from '@montaro/ui';
import { type ReactNode, type RefObject, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * The icon of each section heading in the trail's groups, by the heading's id. The sections come
 * from other features, so the icons are added here, from the one shared set, in one place: every
 * heading with a known id gets the same icon wherever it is shown. The text stays as it is.
 */
const HEADING_ICONS: Record<string, ReactNode> = {
  'trail-pois-title': <PinIcon />,
  'trail-description-title': <FileTextIcon />,
  'trail-relations-title': <SignpostIcon />,
  'trail-source-title': <DatabaseIcon />,
  'trail-profile-title': <TrendUpIcon />,
  'trail-narrative-title': <NoteIcon />,
  'trail-weather-title': <CloudIcon />,
  'week-overview-title': <CloudIcon />,
  'mountain-risks-title': <WarningIcon />,
  'trail-warnings-title': <WarningIcon />,
  'trail-avalanche-title': <SnowflakeIcon />,
  'trail-hazards-title': <WarningIcon />,
  'trail-reports-title': <FlagIcon />,
  'trail-exits-title': <ExitIcon />,
  'area-rules-title': <ShieldIcon />,
  'trail-accessibility-title': <AccessibleIcon />,
  'trail-running-title': <RunnerIcon />,
  'trail-qa-title': <ChatIcon />,
  'trail-similar-title': <LinkIcon />,
  'gear-title': <BackpackIcon />,
};

/** Headings whose id is generated: the icon follows the section's own marker instead. */
const SECTION_ICONS: Record<string, ReactNode> = {
  'trail-qa': <ChatIcon />,
};

function iconFor(heading: HTMLElement): ReactNode {
  const fixed = HEADING_ICONS[heading.id];
  if (fixed) return fixed;
  const section = heading.closest('section');
  return section?.id ? (SECTION_ICONS[section.id] ?? null) : null;
}

const MARK = 'data-heading-icon';

/**
 * Puts the icons in front of the section headings inside `root`, now and whenever a section shows
 * up later (sections load their data on their own). Each icon sits in a hidden-from-readers
 * (`aria-hidden`) span placed at the start of the heading and is drawn by a portal.
 */
export function HeadingIcons({ root }: { root: RefObject<HTMLElement | null> }) {
  const [slots, setSlots] = useState<{ host: HTMLElement; icon: ReactNode }[]>([]);

  useEffect(() => {
    const container = root.current;
    if (!container) return;
    let frame = 0;
    const scan = () => {
      frame = 0;
      const found: { host: HTMLElement; icon: ReactNode }[] = [];
      container.querySelectorAll<HTMLElement>('h2, h3').forEach((heading) => {
        let host = heading.querySelector<HTMLElement>(`:scope > [${MARK}]`);
        const icon = iconFor(heading);
        if (!icon) return;
        if (!host) {
          host = document.createElement('span');
          host.setAttribute(MARK, '');
          host.setAttribute('aria-hidden', 'true');
          host.className = 'mr-2 inline-flex translate-y-[0.15em] text-brand';
          heading.prepend(host);
        }
        found.push({ host, icon });
      });
      setSlots((previous) =>
        previous.length === found.length && previous.every((p, i) => p.host === found[i]!.host)
          ? previous
          : found,
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(scan);
    };
    scan();
    const observer = new MutationObserver((records) => {
      // Our own span is added inside headings: only react to other changes.
      if (
        records.every((r) =>
          [...r.addedNodes, ...r.removedNodes].every(
            (n) => n instanceof HTMLElement && n.hasAttribute(MARK),
          ),
        )
      )
        return;
      schedule();
    });
    observer.observe(container, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [root]);

  return (
    <>
      {slots
        .filter((slot) => slot.host.isConnected)
        .map((slot, i) => createPortal(slot.icon, slot.host, String(i)))}
    </>
  );
}
