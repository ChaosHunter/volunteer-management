import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '活动组织管理系统 · 星辰活动',
  description: '专业活动组织管理平台：活动发布、报名审核、实名认证、地图围栏签到、行前提醒与参与统计。',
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
