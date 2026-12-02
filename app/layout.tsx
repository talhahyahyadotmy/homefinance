import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {title:"Zaimu | Manage life. Together.",description:"Private household finance",robots:{index:false,follow:false}};
export default function RootLayout({children}:{children:React.ReactNode}) {
return <html lang="ms"><body>{children}</body></html>;
}
