import Link from 'next/link';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main>
      <p className="muted">
        <Link href="/">← На главную</Link>
      </p>
      {children}
    </main>
  );
}
