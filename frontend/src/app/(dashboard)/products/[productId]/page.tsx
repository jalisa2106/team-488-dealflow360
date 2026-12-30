import ClientPage from './ClientPage';

export function generateStaticParams() {
  return [{ productId: "prod_core" }, { productId: "prod_ai" }, { productId: "prod_edge" }, { productId: "prod_onboard" }, { productId: "prod_sla" }];
}

export default function Page() {
  return <ClientPage />;
}

