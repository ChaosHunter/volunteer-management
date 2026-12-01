import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '志愿者管理系统 · 星辰公益',
  description: '面向公益组织的志愿者管理系统：志愿者、活动、报名、签到、时长、公告与报表。',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
