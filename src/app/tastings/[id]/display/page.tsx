import { TastingDisplay } from "@/components/tastings/tasting-display";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TastingDisplay id={id} />;
}
