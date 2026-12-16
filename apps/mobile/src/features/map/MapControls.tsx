import { radii } from '@montaro/tokens';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTranslations } from 'use-intl';

import { Text } from '@/components/ui/Text';
import { usePreferences } from '@/providers/preferences';

import { TOUCH_MIN } from './TrailSheet';
import type { TrackingMode } from './tracking';

/** Size of the map buttons: square with slightly rounded corners, as on the web (#1354). */
export const BUTTON_SIZE = 48;

type IconName = 'layers' | 'compass' | 'locate' | 'follow' | 'heading';

/** The web's map icons (apps/web/src/features/map/icons.tsx), drawn with react-native-svg. */
function MapIcon({ name, color }: { name: IconName; color: string }): ReactNode {
  const shapes: Record<IconName, ReactNode> = {
    layers: (
      <>
        <Path d="m12 3 9 5-9 5-9-5 9-5Z" />
        <Path d="m3 13 9 5 9-5" />
      </>
    ),
    compass: (
      <>
        <Path d="M12 3l4 9h-8z" fill={color} />
        <Path d="M8 12h8l-4 9z" />
      </>
    ),
    locate: (
      <>
        <Circle cx="12" cy="12" r="7" />
        <Circle cx="12" cy="12" r="2" />
        <Path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
      </>
    ),
    follow: (
      <>
        <Circle cx="12" cy="12" r="7" />
        <Circle cx="12" cy="12" r="3" fill={color} />
        <Path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
      </>
    ),
    heading: <Path d="M12 3 19 20l-7-4-7 4z" fill={color} />,
  };
  return (
    <Svg
      width={22}
      height={22}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {shapes[name]}
    </Svg>
  );
}

function MapButton({
  icon,
  text,
  label,
  onPress,
  active = false,
  state,
  rotate = 0,
}: {
  icon?: IconName;
  /** Turns only the icon (the compass needle), not the square button. */
  rotate?: number;
  text?: string;
  label: string;
  onPress(): void;
  active?: boolean;
  state?: string;
}): ReactNode {
  const { palette } = usePreferences();
  const color = active ? palette['on-brand'] : palette.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      accessibilityValue={state ? { text: state } : undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: active ? palette.brand : pressed ? palette['surface-muted'] : palette.surface,
          borderColor: palette.border,
        },
      ]}
    >
      {icon ? (
        <View style={rotate ? { transform: [{ rotate: `${rotate}deg` }] } : undefined}>
          <MapIcon name={icon} color={color} />
        </View>
      ) : null}
      {text ? (
        <Text accessible={false} style={[styles.text, { color }]}>
          {text}
        </Text>
      ) : null}
    </Pressable>
  );
}

const LOCATE_ICON: Record<TrackingMode, IconName> = {
  free: 'locate',
  follow: 'follow',
  heading: 'heading',
};

/** Locate, compass and layers buttons; they sit bottom-right, within thumb reach. */
export function MapControls({
  mode,
  bearing,
  onLocate,
  onCompass,
  onLayers,
  layersOpen,
  terrain3d,
  onTerrain,
}: {
  mode: TrackingMode;
  bearing: number;
  onLocate(): void;
  onCompass(): void;
  onLayers(): void;
  layersOpen: boolean;
  terrain3d: boolean;
  onTerrain(): void;
}): ReactNode {
  const t = useTranslations('mobile-map');
  const labelFor: Record<TrackingMode, string> = {
    free: t('controls.locate'),
    follow: t('controls.locateHeading'),
    heading: t('controls.locateFree'),
  };
  const northUp = Math.abs(bearing) < 1;
  return (
    <View style={styles.column} accessibilityLabel={t('controls.label')}>
      <MapButton icon="layers" label={t('controls.layers')} onPress={onLayers} active={layersOpen} />
      <MapButton
        text="3D"
        label={terrain3d ? t('controls.terrainOff') : t('controls.terrainOn')}
        onPress={onTerrain}
        active={terrain3d}
      />
      {northUp ? null : (
        <MapButton
          icon="compass"
          rotate={-bearing}
          label={t('controls.compass')}
          onPress={onCompass}
        />
      )}
      <MapButton
        icon={LOCATE_ICON[mode]}
        label={labelFor[mode]}
        state={t(`tracking.${mode === 'free' ? 'free' : mode}`)}
        active={mode !== 'free'}
        onPress={onLocate}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  column: { gap: 8, alignItems: 'center' },
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: radii.control,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  text: { fontSize: 15, fontWeight: '700' },
});
