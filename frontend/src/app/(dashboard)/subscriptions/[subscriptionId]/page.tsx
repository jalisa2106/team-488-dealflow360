import ClientPage from './ClientPage';

export function generateStaticParams() {
  return [{ subscriptionId: "sub_3001" }, { subscriptionId: "sub_3002" }, { subscriptionId: "sub_3003" }];
}

export default function Page() {
  return <ClientPage />;
}

