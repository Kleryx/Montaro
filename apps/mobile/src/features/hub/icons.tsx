import type { ReactNode } from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/** Line icons for the hub rows, in the web's style (24 px grid, 2 px stroke, round ends). */
export function make(children: ReactNode) {
  return (color: string): ReactNode => (
    <Svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </Svg>
  );
}

export const recordIcon = make(
  <>
    <Circle cx="12" cy="12" r="8.5" />
    <Circle cx="12" cy="12" r="3.5" />
  </>,
);
export const listIcon = make(<Path d="M3 12h4l3-8 4 16 3-8h4" />);
export const savedIcon = make(<Path d="M6 3h12v18l-6-4-6 4z" />);
export const offlineIcon = make(
  <>
    <Path d="M12 4v11M7 10l5 5 5-5" />
    <Path d="M5 20h14" />
  </>,
);
export const signalIcon = make(
  <>
    <Path d="M5 12a7 7 0 0 1 14 0M8.5 12a3.5 3.5 0 0 1 7 0" />
    <Circle cx="12" cy="12" r="1" />
    <Path d="M12 13v8" />
  </>,
);
export const groupIcon = make(
  <>
    <Circle cx="9" cy="8" r="3.5" />
    <Path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
    <Path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.5a6.5 6.5 0 0 1 3 5.5" />
  </>,
);
export const shareIcon = make(
  <>
    <Path d="M12 21s-7-6.5-7-11.5a7 7 0 0 1 14 0C19 14.5 12 21 12 21z" />
    <Circle cx="12" cy="9.5" r="2.5" />
  </>,
);
export const cardIcon = make(
  <>
    <Path d="M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    <Path d="M12 9v6M9 12h6" />
  </>,
);
export const planIcon = make(
  <>
    <Path d="M4 5h16v15H4z" />
    <Path d="M4 10h16M9 3v4M15 3v4" />
  </>,
);

// #1483: the rows that lead to the pages the web has.
export const dashboardIcon = make(<Path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />);
export const heartIcon = make(
  <Path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
);
export const toursIcon = make(
  <>
    <Circle cx="9" cy="8" r="3" />
    <Path d="M3 20a6 6 0 0 1 12 0M16 4v9M16 4l4 2-4 2" />
  </>,
);
export const plannerIcon = make(
  <>
    <Circle cx="6" cy="18" r="2" />
    <Path d="M18 9a3 3 0 1 0-6 0c0 2.2 3 5 3 5s3-2.8 3-5z" />
    <Path d="M8 18h4a3 3 0 0 0 3-3" />
  </>,
);
export const alertIcon = make(
  <>
    <Path d="M10.3 4.3 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z" />
    <Path d="M12 9v4M12 17h.01" />
  </>,
);
export const newsIcon = make(
  <>
    <Rect x="3" y="4" width="14" height="16" rx="2" />
    <Path d="M17 8h3v10a2 2 0 0 1-2 2M7 8h6M7 12h6M7 16h4" />
  </>,
);
export const communityIcon = make(
  <>
    <Path d="M4 15V6a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H8z" />
    <Path d="M20 9v10l-3-2h-6a2 2 0 0 1-2-2" />
  </>,
);
export const learnIcon = make(
  <>
    <Path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3z" />
    <Path d="M21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z" />
  </>,
);
export const playIcon = make(
  <>
    <Rect x="3" y="5" width="18" height="14" rx="3" />
    <Path d="m10 9 5 3-5 3z" />
  </>,
);
export const guideIcon = make(
  <>
    <Circle cx="12" cy="7" r="3" />
    <Path d="M6 21v-2a6 6 0 0 1 12 0v2M12 14l1.5 3h-3z" />
  </>,
);
export const helpIcon = make(
  <>
    <Circle cx="12" cy="12" r="9" />
    <Path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" />
  </>,
);
export const startIcon = make(
  <>
    <Circle cx="12" cy="12" r="9" />
    <Path d="m15.5 8.5-2 5-5 2 2-5z" />
  </>,
);
export const eventsIcon = make(
  <>
    <Rect x="3" y="5" width="18" height="16" rx="2" />
    <Path d="M3 10h18M8 3v4M16 3v4" />
  </>,
);
export const gearIcon = make(
  <>
    <Path d="M7 8V6a5 5 0 0 1 10 0v2" />
    <Rect x="5" y="8" width="14" height="13" rx="3" />
    <Path d="M9 14h6" />
  </>,
);
export const bellIcon = make(
  <>
    <Path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" />
    <Path d="M10 21h4" />
  </>,
);
export const accountIcon = make(
  <>
    <Circle cx="12" cy="8" r="4" />
    <Path d="M4 21a8 8 0 0 1 16 0" />
  </>,
);
export const adminIcon = make(
  <>
    <Path d="M12 3 4 6v6c0 4.4 3.4 8 8 9 4.6-1 8-4.6 8-9V6z" />
    <Path d="m9 12 2 2 4-4" />
  </>,
);
export const peakIcon = make(<Path d="M3 20 10 7l4 7 2-3 5 9z" />);
export const sunIcon = make(
  <>
    <Circle cx="12" cy="12" r="4" />
    <Path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </>,
);
export const moonIcon = make(<Path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />);
export const systemIcon = make(
  <>
    <Rect x="6" y="2" width="12" height="20" rx="3" />
    <Path d="M11 18h2" />
  </>,
);
export const searchIcon = make(
  <>
    <Circle cx="11" cy="11" r="7" />
    <Path d="m20 20-4-4" />
  </>,
);
export const externalIcon = make(<Path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />);
export const flagIcon = make(<Path d="M5 21V4M5 4h11l-2 4 2 4H5" />);
export const shareOutIcon = make(
  <>
    <Circle cx="18" cy="5" r="2.5" />
    <Circle cx="6" cy="12" r="2.5" />
    <Circle cx="18" cy="19" r="2.5" />
    <Path d="m8.2 10.8 7.6-4.6M8.2 13.2l7.6 4.6" />
  </>,
);
export const navigateIcon = make(<Path d="M3 11 21 3l-8 18-2-8z" />);
export const downloadIcon = make(<Path d="M12 4v11M7 10l5 5 5-5M5 20h14" />);
export const moreIcon = make(
  <>
    <Circle cx="5" cy="12" r="1" />
    <Circle cx="12" cy="12" r="1" />
    <Circle cx="19" cy="12" r="1" />
  </>,
);
