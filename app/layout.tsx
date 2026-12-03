import type { Metadata } from "next";
import "./globals.css";
import { Inter } from "next/font/google";
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--zaimu-inter" });
export const metadata: Metadata = {title:"Zaimu | Manage life. Together.",description:"Private household finance",robots:{index:false,follow:false}};
export default function RootLayout({children}:{children:React.ReactNode}) {
return <html lang="ms" className={inter.variable}><body>{children}</body></html>;
}
