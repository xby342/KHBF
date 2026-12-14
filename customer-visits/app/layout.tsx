import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "客户拜访记录",
  description: "记录、总结与分析客户拜访，数据云端同步，手机、平板、电脑随时查看",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#4f46e5",
};

// 在下载 JS 的同时就发起首个数据请求，避免“先下 JS、再请求数据”的串行等待。
const EARLY_FETCH = `if(location.pathname!=="/login"){window.__cvFirstList=fetch("/api/visits",{cache:"no-store"}).then(function(r){return r.json().then(function(d){return{status:r.status,data:d}},function(){return{status:r.status,data:{}}})},function(){return null});}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <head>
        <script dangerouslySetInnerHTML={{ __html: EARLY_FETCH }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
