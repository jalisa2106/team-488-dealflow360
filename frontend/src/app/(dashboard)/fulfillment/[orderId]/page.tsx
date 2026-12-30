import ClientPage from './ClientPage';

export function generateStaticParams() {
  return [{ orderId: "ord_2001" }, { orderId: "ord_2002" }];
}

export default function Page({ params }: { params: Promise<{ orderId: string }> }) {
  return <ClientPage params={params} />;
}

