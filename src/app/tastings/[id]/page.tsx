import { TastingHost } from "@/components/tastings/tasting-host";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TastingHost id={id} />;
}
