import ClientPage from './ClientPage';

export function generateStaticParams() {
  return [{ quotationId: "q_1001" }, { quotationId: "q_1002" }, { quotationId: "q_1003" }, { quotationId: "q_1004" }, { quotationId: "q_1005" }];
}

export default function Page() {
  return <ClientPage />;
}

