import type { ReactNode } from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

/** Line icons for the hub rows, in the web's style (24 px grid, 2 px stroke, round ends). */
function make(children: ReactNode) {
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
