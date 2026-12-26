import type { Metadata } from 'next';
import DemoChat from '@/components/DemoChat';

export const metadata: Metadata = {
  title: 'Dellivery NDR Rescue — Customer chat demo',
  description: 'Talk to the Dellivery NDR Rescue agent in English, Hinglish, Hindi or Tamil.',
};

export default function DemoPage() {
  return <DemoChat />;
}
