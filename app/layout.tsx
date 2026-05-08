import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "카카오톡 채팅 분석기 | 내 손 안의 대화 인사이트",
  description:
    "카카오톡 대화 CSV를 업로드하면 시간대·사용자·세션·단어 분포를 시각화합니다. 데이터는 모두 브라우저에서만 처리되며 서버로 전송되지 않습니다.",
  openGraph: {
    title: "카카오톡 채팅 분석기",
    description:
      "내 카톡, 내 브라우저 안에서만. 30초만에 보는 대화 패턴 분석.",
    locale: "ko_KR",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "카카오톡 채팅 분석기",
    description: "내 카톡, 내 브라우저 안에서만.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
