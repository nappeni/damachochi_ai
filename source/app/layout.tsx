import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '나의 거북이 비서',
  description: '대화하고 함께 일하며 성장하는 로컬 개인 비서',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>;
}
