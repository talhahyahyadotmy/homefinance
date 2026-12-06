import type { Metadata } from "next";
import DemoWorkspace from "./demo-workspace";

export const metadata: Metadata = {
  title: "Zaimu — Demo Awam (Data Contoh)",
  description:
    "Paparan demo interaktif Zaimu menggunakan data contoh palsu sepenuhnya. Tiada sambungan ke pangkalan data sebenar.",
  robots: { index: false, follow: false },
};

export default function DemoPage() {
  return <DemoWorkspace />;
}
