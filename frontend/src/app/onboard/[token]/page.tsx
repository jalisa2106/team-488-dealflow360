import ClientPage from './ClientPage';

export function generateStaticParams() {
  return [{ token: "demo-invite" }];
}

export default function Page() {
  return <ClientPage />;
}

