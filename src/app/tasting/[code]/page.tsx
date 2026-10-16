import { TastingParticipant } from "@/components/tasting-participant";
export default async function Page({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <TastingParticipant code={code.toUpperCase()} />;
}
