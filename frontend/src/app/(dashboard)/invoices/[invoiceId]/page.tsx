import ClientPage from './ClientPage';

export function generateStaticParams() {
  return [{ invoiceId: "inv_4001" }, { invoiceId: "inv_4002" }, { invoiceId: "inv_4003" }];
}

export default function Page({ params }: { params: Promise<{ invoiceId: string }> }) {
  return <ClientPage params={params} />;
}

