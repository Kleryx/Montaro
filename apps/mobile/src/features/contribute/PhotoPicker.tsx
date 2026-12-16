import { type ReactNode, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { ActionButton, Notice } from '@/features/trail/ui';
import { usePreferences } from '@/providers/preferences';

import { MAX_CAPTION } from './constants';
import { Choice, Field, styles as fieldStyles } from './fields';
import { removeLocalPhoto, type LocalPhoto } from './photos';
import { chooseFromGallery, takePhoto, type PickResult } from './pick';

/** Camera, gallery and the list of chosen photos. Photos are copied to the phone when chosen. */
export function PhotoPicker({
  photos,
  onChange,
  max,
  withLocationChoice,
  attachLocation,
  onAttachLocation,
  withDetails = false,
}: {
  photos: LocalPhoto[];
  onChange(photos: LocalPhoto[]): void;
  max: number;
  withLocationChoice: boolean;
  attachLocation: boolean;
  onAttachLocation(value: boolean): void;
  withDetails?: boolean;
}): ReactNode {
  const t = useTranslations('mobile-contribute');
  const { palette } = usePreferences();
  const [error, setError] = useState<string | null>(null);
  const room = max - photos.length;

  const add = async (pick: (room: number) => Promise<PickResult>): Promise<void> => {
    setError(null);
    if (room <= 0) {
      setError(t('photo.tooMany', { max }));
      return;
    }
    const result = await pick(room);
    if (result.photos.length > 0) onChange([...photos, ...result.photos]);
    if (result.error) setError(t(`photo.${result.error}`));
  };

  const remove = (index: number): void => {
    const photo = photos[index];
    if (photo) removeLocalPhoto(photo.uri);
    onChange(photos.filter((_, i) => i !== index));
  };

  const update = (index: number, patch: Partial<LocalPhoto>): void =>
    onChange(photos.map((photo, i) => (i === index ? { ...photo, ...patch } : photo)));

  return (
    <View style={localStyles.wrap}>
      <Text accessibilityRole="header" style={[fieldStyles.label, { color: palette.text }]}>
        {t('fields.photos')}
      </Text>
      <Text style={{ color: palette['text-muted'] }}>{t('photo.count', { count: photos.length, max })}</Text>
      <View style={fieldStyles.wrap}>
        <ActionButton label={t('photo.camera')} onPress={() => void add(takePhoto)} />
        <ActionButton label={t('photo.gallery')} onPress={() => void add(chooseFromGallery)} />
      </View>
      {error ? <Notice alert>{error}</Notice> : null}
      {photos.map((photo, index) => (
        <View key={photo.uri} style={[localStyles.item, { borderColor: palette.border }]}>
          <View style={localStyles.row}>
            <Image
              source={{ uri: photo.uri }}
              accessibilityLabel={t('photo.preview', { index: index + 1 })}
              style={localStyles.thumb}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('photo.remove', { index: index + 1 })}
              onPress={() => remove(index)}
              style={[localStyles.remove, { borderColor: palette.brand }]}
            >
              <Text style={{ color: palette.text, fontSize: 18 }}>✕</Text>
            </Pressable>
          </View>
          {withDetails ? (
            <>
              <Field
                label={t('fields.caption')}
                value={photo.caption ?? ''}
                max={MAX_CAPTION}
                onChange={(value) => update(index, { caption: value === '' ? null : value.slice(0, MAX_CAPTION) })}
              />
              <Field
                label={t('fields.altText')}
                value={photo.altText ?? ''}
                max={MAX_CAPTION}
                onChange={(value) => update(index, { altText: value === '' ? null : value.slice(0, MAX_CAPTION) })}
              />
            </>
          ) : null}
        </View>
      ))}
      {withLocationChoice ? (
        <View style={localStyles.wrap}>
          <Choice
            role="checkbox"
            label={t('fields.attachLocation')}
            selected={attachLocation}
            onPress={() => onAttachLocation(!attachLocation)}
          />
          <Text style={{ color: palette['text-muted'] }}>{t('fields.attachLocationHint')}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Drops the position of every photo unless the user ticked „Attach location”. */
export function withLocationChoice(photos: LocalPhoto[], attach: boolean): LocalPhoto[] {
  return photos.map((photo) => ({ ...photo, location: attach ? photo.location : null }));
}

const localStyles = StyleSheet.create({
  wrap: { gap: 8 },
  item: { borderWidth: 1, borderRadius: 12, padding: 8, gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  thumb: { width: 96, height: 96, borderRadius: 8 },
  remove: {
    minWidth: 48,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
