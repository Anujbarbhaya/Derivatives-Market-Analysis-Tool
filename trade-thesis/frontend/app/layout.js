// frontend/app/layout.js
import "./globals.css";

export const metadata = {
  title: "Futures Trade Alert System",
  description: "Why waste mental capital and stare at your screen for hours at a time? (;",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
