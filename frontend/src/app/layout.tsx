/**
 * Layout raiz da aplicação.
 * Carrega fontes, estilos globais e os providers partilhados por todas as rotas.
 */
import type { Metadata } from "next";
import { Space_Grotesk, IBM_Plex_Mono } from "next/font/google";
import { AuthProvider } from "@/components/auth-provider";
import { BackendHealthProvider } from "@/components/backend-health-provider";
import { AuthGate } from "@/components/auth-gate";
import { ToastProvider } from "@/components/toast";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-ibm-plex-mono",
  weight: ["400", "500", "600"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "VMP - VPN Management Platform",
  description: "Painel de gestão ",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-PT"
      className={`${spaceGrotesk.variable} ${ibmPlexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ToastProvider>
          <BackendHealthProvider>
            <AuthProvider>
              <AuthGate>{children}</AuthGate>
            </AuthProvider>
          </BackendHealthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
