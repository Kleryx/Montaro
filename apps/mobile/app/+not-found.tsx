import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';

export default function NotFound(): ReactNode {
  return <Redirect href="/" />;
}
