import ClientPage from './ClientPage';

export function generateStaticParams() {
  return [{ quotationId: "q_1001" }, { quotationId: "q_1002" }, { quotationId: "q_1003" }, { quotationId: "q_1004" }, { quotationId: "q_1005" }, { quotationId: "app_1001" }, { quotationId: "app_1002" }, { quotationId: "app_1003" }];
}

export default function Page({ params }: { params: Promise<{ quotationId: string }> }) {
  return <ClientPage params={params} />;
}

