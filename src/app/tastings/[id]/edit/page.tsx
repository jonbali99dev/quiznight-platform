import { TastingBuilder } from "@/components/tastings/tasting-builder";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TastingBuilder id={id} />;
}
